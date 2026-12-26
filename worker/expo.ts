// EXPO · marca personal (PRIVADO, solo el dueño). Como la Stark Expo: donde Roberth se muestra al público.
// - Fase 1: metas de su red de LinkedIn, calendario editorial (IA de la semana y libro del mes) y borradores con su voz.
// - Fase 2: camino a speaker (charlas con estructura y guion, ensayos medidos y escenarios donde postular).
// - Fase 3: resultados de cada publicación, que anota él (LinkedIn no entrega estadísticas sin su API de pago).
// Nada se publica solo: JARVIS redacta y él revisa, ajusta y publica. A Gemini solo van fuentes públicas (notas de
// prensa, el paquete de un libro) y su propio comentario, nunca datos de CAENE ni de sus finanzas.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { COLUMNAS, type FilaArticulo } from './inteligencia';
import { LIMITE_DIARIO, bloqueNota, gemini, sumarUso, usoDelDia } from './jarvis';
import { revisarBorrador } from './ideas';

export const TIPOS_PIEZA = ['semana_ia', 'libro_mes', 'post', 'articulo', 'infografia'] as const;
export const ESTADOS_PIEZA = ['pendiente', 'borrador', 'listo', 'publicado', 'descartado'] as const;
export const ESTADOS_CHARLA = ['idea', 'estructura', 'guion', 'ensayando', 'lista', 'dictada'] as const;
export const ESTADOS_EVENTO = ['por_explorar', 'contactado', 'postulado', 'aceptado', 'dictado', 'descartado'] as const;
export const TIPOS_EVENTO = ['gremio', 'universidad', 'empresa', 'evento', 'medio'] as const;
// Marcas con las que nunca se interactúa ni se menciona (competencia directa de CAENE; solo sirven de referencia).
export const PROHIBIDAS = [/\bcade\b/i, /gur[uú]\s+(motivaci[oó]n|empresarial)/i, /jinmy\s+espinoza/i];
const MAX_TEXTO = 6000;

const hoyLima = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const iso = () => new Date().toISOString();
const t = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : null);
const fechaOk = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
const entero = (v: unknown, max = 1e9) => (v === null || v === '' || v === undefined ? null : Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= max ? Number(v) : undefined);
const de = <T extends readonly string[]>(lista: T, v: unknown): T[number] | null => ((lista as readonly unknown[]).includes(v) ? (v as T[number]) : null);
const sumarDias = (f: string, n: number) => new Date(Date.parse(`${f}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Lunes de la semana de una fecha (AAAA-MM-DD). */
export function lunesDe(f: string) {
  const d = new Date(`${f}T12:00:00Z`);
  return sumarDias(f, -((d.getUTCDay() + 6) % 7));
}
/** Primer lunes de cada uno de los próximos `n` meses (desde el mes de `f`). */
export function primerosLunes(f: string, n: number) {
  const out: string[] = [];
  const [y, m] = f.split('-').map(Number);
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.UTC(y, m - 1 + i, 1, 12));
    const primero = d.toISOString().slice(0, 10);
    const lunes = (d.getUTCDay() + 6) % 7 === 0 ? primero : sumarDias(lunesDe(primero), 7);
    if (lunes >= f) out.push(lunes);
  }
  return out;
}

/** Deja creado el calendario fijo: «IA de la semana» cada lunes (8 semanas) y «Libro del mes» el primer lunes (3 meses). */
async function asegurarCalendario(env: Env) {
  const hoy = hoyLima();
  const lunes = lunesDe(hoy);
  const semanas = Array.from({ length: 8 }, (_, i) => sumarDias(lunes, i * 7));
  const meses = primerosLunes(hoy, 4);
  const ahora = iso();
  await env.DB.batch([
    ...semanas.map((f) =>
      env.DB.prepare("INSERT OR IGNORE INTO ex_pieza (tipo, titulo, fecha, creado, actualizado) VALUES ('semana_ia', ?1, ?2, ?3, ?3)").bind(
        `IA de la semana · ${f.slice(8, 10)}/${f.slice(5, 7)}`,
        f,
        ahora,
      ),
    ),
    ...meses.map((f) =>
      env.DB.prepare("INSERT OR IGNORE INTO ex_pieza (tipo, titulo, fecha, creado, actualizado) VALUES ('libro_mes', ?1, ?2, ?3, ?3)").bind(
        `Libro del mes · ${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'][Number(f.slice(5, 7)) - 1]}`,
        f,
        ahora,
      ),
    ),
  ]);
}

type Pieza = {
  id: number;
  tipo: string;
  titulo: string;
  fecha: string;
  estado: string;
  origen_tipo: string | null;
  origen_id: string | null;
  nota: string;
  borrador: string | null;
  enlace: string | null;
  publicado: string | null;
  impresiones: number | null;
  reacciones: number | null;
  comentarios: number | null;
  compartidos: number | null;
  seguidores: number | null;
  medido: string | null;
};

/** Avance de cada meta: último valor registrado, cuánto falta y el ritmo semanal necesario para llegar a tiempo. */
export function avanceMetas(metas: { id: string; metrica: string; objetivo: number; fecha: string }[], registros: { metrica: string; valor: number; fecha: string }[], hoy: string) {
  return metas.map((m) => {
    const propios = registros.filter((r) => r.metrica === m.metrica).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const ultimo = propios.at(-1) ?? null;
    const actual = ultimo?.valor ?? null;
    const dias = Math.max(0, Math.round((Date.parse(m.fecha) - Date.parse(hoy)) / 864e5));
    const falta = actual == null ? null : Math.max(0, m.objetivo - actual);
    const porSemana = falta == null ? null : dias > 0 ? Math.ceil((falta / dias) * 7) : falta;
    // Ritmo real: entre el primer y el último registro (si hay al menos dos, separados por días).
    const primero = propios[0];
    const diasHist = primero && ultimo ? (Date.parse(ultimo.fecha) - Date.parse(primero.fecha)) / 864e5 : 0;
    const ritmo = primero && ultimo && diasHist >= 1 ? ((ultimo.valor - primero.valor) / diasHist) * 7 : null;
    const estado = actual == null ? 'sin_datos' : actual >= m.objetivo ? 'cumplida' : ritmo == null ? 'sin_ritmo' : ritmo >= (porSemana ?? 0) ? 'a_tiempo' : 'atrasada';
    return { ...m, actual, ultima: ultimo?.fecha ?? null, falta, dias, por_semana: porSemana, ritmo_semanal: ritmo == null ? null : Math.round(ritmo), estado };
  });
}

/** Resumen de resultados: totales, tasa de interacción y lo que mejor funcionó por tipo. */
export function resumenResultados(piezas: Pieza[]) {
  const medidas = piezas.filter((p) => p.medido && p.estado === 'publicado');
  const suma = (k: 'impresiones' | 'reacciones' | 'comentarios' | 'compartidos' | 'seguidores') => medidas.reduce((n, p) => n + (p[k] ?? 0), 0);
  const tasa = (p: Pieza) => (p.impresiones ? ((p.reacciones ?? 0) + (p.comentarios ?? 0) + (p.compartidos ?? 0)) / p.impresiones : null);
  const porTipo = TIPOS_PIEZA.map((tipo) => {
    const del = medidas.filter((p) => p.tipo === tipo);
    const conTasa = del.map(tasa).filter((x): x is number => x != null);
    return {
      tipo,
      publicaciones: del.length,
      impresiones_promedio: del.length ? Math.round(del.reduce((n, p) => n + (p.impresiones ?? 0), 0) / del.length) : null,
      interaccion_promedio: conTasa.length ? Number(((conTasa.reduce((a, b) => a + b, 0) / conTasa.length) * 100).toFixed(2)) : null,
    };
  }).filter((x) => x.publicaciones);
  const mejores = medidas
    .filter((p) => tasa(p) != null)
    .sort((a, b) => (tasa(b) ?? 0) - (tasa(a) ?? 0))
    .slice(0, 3)
    .map((p) => ({ id: p.id, titulo: p.titulo, tipo: p.tipo, interaccion: Number(((tasa(p) ?? 0) * 100).toFixed(2)), impresiones: p.impresiones }));
  const impresiones = suma('impresiones');
  const interacciones = suma('reacciones') + suma('comentarios') + suma('compartidos');
  return {
    publicaciones: piezas.filter((p) => p.estado === 'publicado').length,
    medidas: medidas.length,
    impresiones,
    reacciones: suma('reacciones'),
    comentarios: suma('comentarios'),
    compartidos: suma('compartidos'),
    seguidores: suma('seguidores'),
    interaccion: impresiones ? Number(((interacciones / impresiones) * 100).toFixed(2)) : null,
    por_tipo: porTipo,
    mejores,
  };
}

async function estado(env: Env) {
  await asegurarCalendario(env);
  const hoy = hoyLima();
  const [metas, registros, piezas, charlas, ensayos, eventos, libros] = await Promise.all([
    env.DB.prepare('SELECT id, metrica, objetivo, fecha FROM ex_meta ORDER BY fecha').all<{ id: string; metrica: string; objetivo: number; fecha: string }>(),
    env.DB.prepare('SELECT metrica, valor, fecha FROM ex_registro ORDER BY fecha DESC, id DESC LIMIT 200').all<{ metrica: string; valor: number; fecha: string }>(),
    env.DB.prepare(
      `SELECT p.*, r.impresiones, r.reacciones, r.comentarios, r.compartidos, r.seguidores, r.medido
         FROM ex_pieza p LEFT JOIN ex_resultado r ON r.pieza_id = p.id
        WHERE p.fecha >= ?1 OR p.estado IN ('borrador', 'listo') OR (p.estado = 'publicado')
        ORDER BY p.fecha LIMIT 300`,
    )
      .bind(sumarDias(hoy, -120))
      .all<Pieza>(),
    env.DB.prepare('SELECT * FROM ex_charla ORDER BY creado').all(),
    env.DB.prepare('SELECT * FROM ex_ensayo ORDER BY fecha DESC, id DESC LIMIT 60').all(),
    env.DB.prepare("SELECT * FROM ex_evento ORDER BY CASE estado WHEN 'aceptado' THEN 0 WHEN 'postulado' THEN 1 WHEN 'contactado' THEN 2 WHEN 'por_explorar' THEN 3 ELSE 4 END, fecha, organizacion").all(),
    env.DB.prepare("SELECT id, titulo, autor FROM ch_libro WHERE borrado IS NULL AND paquete_id IS NOT NULL ORDER BY COALESCE(ultima_lectura, actualizado) DESC LIMIT 40").all<{ id: string; titulo: string; autor: string }>(),
  ]);
  return {
    hoy,
    metas: avanceMetas(metas.results, registros.results, hoy),
    registros: registros.results.slice(0, 30),
    piezas: piezas.results,
    resultados: resumenResultados(piezas.results),
    charlas: charlas.results,
    ensayos: ensayos.results,
    eventos: eventos.results,
    libros: libros.results,
  };
}

// ── Borradores ───────────────────────────────────────────────────────────────────────────────────────────────────
const VOZ = `Voz del autor (obligatoria):
- Español de Perú, primera persona, tono corporativo y humano a la vez, que no suene a texto hecho por IA.
- Usa más comas y menos puntos: frases que fluyen, sin telegramas.
- Sin emojis, sin rayas largas, sin negritas, sin frases de relleno («en el mundo actual», «sin duda», «en conclusión»).
- Aporta criterio propio de un ejecutivo que lidera la adopción de IA en una organización, no un resumen de prensa.
- No menciones a CAENE salvo que la fuente trate de CAENE. Nunca menciones a CADE, Gurú Motivación ni Jinmy Espinoza.
- Usa SOLO los hechos y cifras de las FUENTES y del COMENTARIO. No inventes números, nombres ni fechas, y cita el medio al usar un dato.`;

export function promptSemana(fuentes: string, nota: string, recordatorio = '') {
  return `STARK-EXPO-POST
Escribe el post semanal de LinkedIn «Lo más importante de IA de la semana».
Estructura: una primera línea con gancho concreto; luego las 3 noticias que más importan para líderes de empresa, cada una en 2 o 3 líneas con lo que pasó y por qué le importa a una organización peruana; cierra con tu lectura de la semana y una pregunta abierta. Entre 180 y 300 palabras, párrafos cortos, máximo 3 hashtags al final.
${VOZ}${recordatorio}

FUENTES:
${fuentes || '(sin notas)'}

COMENTARIO DEL AUTOR:
${nota || '(sin comentario: elige tú el ángulo más útil para gerentes)'}

Devuelve solo el texto del post.`;
}

export function promptLibro(fuente: string, nota: string, recordatorio = '') {
  return `STARK-EXPO-POST
Escribe el post mensual de LinkedIn comentando un libro que el autor leyó.
Estructura: gancho con la idea más poderosa del libro; por qué lo leyó y qué cambió en su forma de pensar o de dirigir; 2 o 3 ideas aplicables en una empresa, en sus palabras; a quién se lo recomienda; una pregunta para la conversación. Entre 150 y 260 palabras, máximo 3 hashtags.
Cita el título y el autor tal como están en la FUENTE. Si usas una cita textual, usa solo las citas de la FUENTE, entre comillas.
${VOZ}${recordatorio}

FUENTES:
${fuente}

COMENTARIO DEL AUTOR:
${nota || '(sin comentario: destaca lo más aplicable para un líder empresarial)'}

Devuelve solo el texto del post.`;
}

export function promptLibre(tipo: string, titulo: string, fuente: string, nota: string, recordatorio = '') {
  const formato =
    tipo === 'articulo'
      ? 'un artículo de LinkedIn de 600 a 900 palabras con título, introducción con gancho, 3 o 4 secciones con subtítulos simples y una conclusión con llamado a la conversación'
      : tipo === 'infografia'
        ? 'el texto de una infografía para LinkedIn: un título corto, 5 a 7 puntos de una línea cada uno, una fuente al pie, y debajo el texto del post que la acompaña (80 a 150 palabras)'
        : 'un post de LinkedIn de 120 a 220 palabras con gancho en la primera línea y una pregunta abierta al final, máximo 3 hashtags';
  return `STARK-EXPO-POST
Escribe ${formato}, sobre: «${titulo}».
${VOZ}${recordatorio}

FUENTES:
${fuente || '(sin fuente externa: apóyate solo en el comentario del autor)'}

COMENTARIO DEL AUTOR:
${nota || '(sin comentario)'}

Devuelve solo el texto.`;
}

/** Revisión adicional del borrador: marcas prohibidas y CAENE solo cuando la fuente es de CAENE. */
export function revisarMarca(texto: string, permitido: string): string[] {
  const problemas: string[] = [];
  if (PROHIBIDAS.some((re) => re.test(texto))) problemas.push('menciona a una marca que no quieres nombrar');
  if (/\bcaene\b/i.test(texto) && !/\bcaene\b/i.test(permitido)) problemas.push('menciona a CAENE sin que la fuente sea de CAENE');
  return problemas;
}

/** Las noticias de los últimos 7 días (hasta hoy, aunque la pieza sea de otro lunes): primero las que guardaste, luego las mejor puntuadas. */
async function notasDeLaSemana(env: Env, _fecha: string) {
  const fecha = hoyLima();
  const desde = sumarDias(fecha, -7);
  const r = await env.DB.prepare(
    `SELECT ${COLUMNAS},
            (SELECT MAX(puntaje) FROM edicion_articulo ea WHERE ea.articulo_id = a.id) AS p,
            EXISTS (SELECT 1 FROM guardado g WHERE g.articulo_id = a.id) AS g
       FROM articulo a
      WHERE a.publicado >= ?1 AND a.publicado < ?2 AND EXISTS (SELECT 1 FROM edicion_articulo ea WHERE ea.articulo_id = a.id)
      ORDER BY g DESC, p DESC LIMIT 5`,
  )
    .bind(desde, sumarDias(fecha, 1))
    .all<FilaArticulo & { p: number; g: number }>();
  return r.results;
}

type PaqueteLibro = {
  libro?: { titulo?: string; autor?: string };
  tesis?: string;
  para_ti?: string;
  contraintuitivo?: string;
  resumen?: string;
  recomendacion?: string;
  ideas?: { titulo?: string; que_dice?: string; usar_cuando?: string }[];
  citas?: { texto?: string; pagina?: string }[];
  linkedin?: string[];
};

async function fuenteLibro(env: Env, libroId: string | null) {
  const libro = libroId
    ? await env.DB.prepare('SELECT id, titulo, autor, paquete_id FROM ch_libro WHERE id = ? AND borrado IS NULL').bind(libroId).first<{ id: string; titulo: string; autor: string; paquete_id: string | null }>()
    : await env.DB.prepare(
        "SELECT id, titulo, autor, paquete_id FROM ch_libro WHERE borrado IS NULL AND paquete_id IS NOT NULL ORDER BY CASE estado WHEN 'leyendo' THEN 0 WHEN 'terminado' THEN 1 ELSE 2 END, COALESCE(ultima_lectura, actualizado) DESC LIMIT 1",
      ).first<{ id: string; titulo: string; autor: string; paquete_id: string | null }>();
  if (!libro) return null;
  const paq = libro.paquete_id ? await env.DB.prepare('SELECT datos FROM ch_paquete WHERE id = ?').bind(libro.paquete_id).first<{ datos: string }>() : null;
  let p: PaqueteLibro = {};
  try {
    p = paq ? (JSON.parse(paq.datos) as PaqueteLibro) : {};
  } catch {
    p = {};
  }
  const lineas = [
    `Libro: ${libro.titulo} — ${libro.autor}`,
    p.tesis ? `Tesis: ${p.tesis}` : '',
    p.para_ti ? `Por qué importa al lector: ${p.para_ti}` : '',
    p.contraintuitivo ? `Idea contraintuitiva: ${p.contraintuitivo}` : '',
    p.resumen ? `Resumen: ${p.resumen.slice(0, 1500)}` : '',
    ...(p.ideas ?? []).slice(0, 5).map((i, n) => `Idea ${n + 1}: ${i.titulo ?? ''}. ${i.que_dice ?? ''}${i.usar_cuando ? ` Úsala cuando: ${i.usar_cuando}` : ''}`),
    ...(p.citas ?? []).slice(0, 3).map((c) => `Cita textual (p. ${c.pagina ?? 's/n'}): «${c.texto ?? ''}»`),
    ...(p.linkedin ?? []).slice(0, 3).map((x) => `Ángulo sugerido para LinkedIn: ${x}`),
    p.recomendacion ? `Recomendación: ${p.recomendacion}` : '',
  ].filter(Boolean);
  return { libro, texto: lineas.join('\n') };
}

async function fuenteOrigen(env: Env, p: Pieza): Promise<string> {
  if (p.origen_tipo === 'articulo' && p.origen_id) {
    const a = await env.DB.prepare(`SELECT ${COLUMNAS} FROM articulo a WHERE a.id = ?`).bind(p.origen_id).first<FilaArticulo>();
    if (a) return bloqueNota(a, 1);
  }
  if (p.origen_tipo === 'idea' && p.origen_id) {
    const i = await env.DB.prepare('SELECT titulo, medio, nota, origen_tipo, origen_id FROM idea WHERE id = ?').bind(Number(p.origen_id)).first<{ titulo: string; medio: string | null; nota: string; origen_tipo: string; origen_id: string | null }>();
    if (i) {
      if (i.origen_tipo === 'articulo' && i.origen_id) {
        const a = await env.DB.prepare(`SELECT ${COLUMNAS} FROM articulo a WHERE a.id = ?`).bind(i.origen_id).first<FilaArticulo>();
        if (a) return `${bloqueNota(a, 1)}\nComentario guardado en Mis ideas: ${i.nota}`;
      }
      return `Idea guardada: ${i.titulo}${i.medio ? ` — ${i.medio}` : ''}\nComentario: ${i.nota}`;
    }
  }
  if (p.origen_tipo === 'libro') return (await fuenteLibro(env, p.origen_id))?.texto ?? '';
  return '';
}

async function redactar(env: Env, p: Pieza): Promise<Response> {
  if ((await usoDelDia(env)) >= LIMITE_DIARIO) return error(429, 'limite', 'private', 'JARVIS llegó a su límite de hoy. Inténtalo mañana o usa «Continuar en Claude».');
  let fuente = '';
  let origen: { tipo: string; id: string } | null = null;
  if (p.tipo === 'semana_ia') {
    const notas = await notasDeLaSemana(env, p.fecha);
    if (!notas.length) return error(400, 'sin_notas', 'private', 'Aún no hay noticias de IA de esa semana en tu radar.');
    fuente = notas.map((n, i) => bloqueNota(n, i + 1)).join('\n\n');
  } else if (p.tipo === 'libro_mes') {
    const f = await fuenteLibro(env, p.origen_tipo === 'libro' ? p.origen_id : null);
    if (!f) return error(400, 'sin_libro', 'private', 'Elige un libro de Chronos (con su paquete procesado) para este mes.');
    fuente = f.texto;
    origen = { tipo: 'libro', id: f.libro.id };
  } else {
    fuente = await fuenteOrigen(env, p);
    if (!fuente && !p.nota.trim()) return error(400, 'vacia', 'private', 'Escribe primero tu comentario o elige un origen (una nota, una idea o un libro).');
  }
  const permitido = `${fuente}\n${p.nota}`;
  const armar = (rec: string) =>
    p.tipo === 'semana_ia' ? promptSemana(fuente, p.nota, rec) : p.tipo === 'libro_mes' ? promptLibro(fuente, p.nota, rec) : promptLibre(p.tipo, p.titulo, fuente, p.nota, rec);
  let texto = '';
  let motivo = '';
  let recordatorio = '';
  for (let intento = 0; intento < 2; intento++) {
    const r = await gemini(env, armar(recordatorio), { max: p.tipo === 'articulo' ? 2200 : 1100 });
    await sumarUso(env);
    if (!r.ok) {
      const msg = r.motivo === 'sin_clave' ? 'JARVIS no tiene conexión con Gemini.' : r.motivo === 'cuota' ? 'Gemini agotó su cuota por ahora.' : 'Gemini no respondió.';
      return error(503, r.motivo, 'private', `${msg} Inténtalo más tarde.`);
    }
    const rev = revisarBorrador(r.respuesta, permitido);
    const marca = revisarMarca(rev.texto, permitido);
    if (rev.ok && !marca.length) {
      texto = rev.texto;
      break;
    }
    motivo = rev.inventadas.length ? `incluía cifras que no están en las fuentes (${rev.inventadas.slice(0, 3).join(', ')})` : marca.length ? marca.join(' y ') : 'salió incompleto';
    recordatorio = `\nIMPORTANTE: el intento anterior ${motivo}. Corrígelo.`;
  }
  if (!texto) return error(422, 'borrador_rechazado', 'private', `El borrador ${motivo}: no se guardó. Inténtalo de nuevo.`);
  await env.DB.prepare(
    "UPDATE ex_pieza SET borrador = ?1, estado = CASE WHEN estado = 'pendiente' THEN 'borrador' ELSE estado END, origen_tipo = COALESCE(?2, origen_tipo), origen_id = COALESCE(?3, origen_id), actualizado = ?4 WHERE id = ?5",
  )
    .bind(texto.slice(0, MAX_TEXTO), origen?.tipo ?? null, origen?.id ?? null, iso(), p.id)
    .run();
  return json({ ok: true, ...(await estado(env)) }, { surface: 'private' });
}

// ── Charla: estructura sugerida ──────────────────────────────────────────────────────────────────────────────────
export function promptEstructura(c: { titulo: string; objetivo: string; publico: string; duracion: number }) {
  return `STARK-EXPO-ESTRUCTURA
Diseña la estructura de una conferencia para un ejecutivo peruano que lidera la adopción de inteligencia artificial en su organización y quiere posicionarse como speaker.
Título: «${c.titulo}»
Objetivo: ${c.objetivo || '(definir)'}
Público: ${c.publico || '(líderes de empresa)'}
Duración total: ${c.duracion} minutos.
Entrega bloques numerados con: nombre del bloque, minutos (que sumen exactamente ${c.duracion}), la idea central en una frase, y qué ejemplo, historia o dato debe preparar el autor (sin inventar cifras: indica «dato a buscar» cuando haga falta). Incluye apertura con gancho, un momento de interacción con el público y un cierre con llamado a la acción.
Español de Perú, sin emojis, sin rayas largas. Devuelve solo la estructura.`;
}

// ── Rutas ────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function rutasExpo(request: Request, env: Env, path: string): Promise<Response | null> {
  if (!path.startsWith('/api/private/expo')) return null;
  const m = request.method;
  if (m !== 'GET' && !sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');
  const ok = async () => json({ ok: true, ...(await estado(env)) }, { surface: 'private' });
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const mal = (msg: string) => error(400, 'invalido', 'private', msg);

  if (path === '/api/private/expo' && m === 'GET') return ok();

  // Metas (p. ej., 1 200 contactos de LinkedIn a una fecha).
  if (path === '/api/private/expo/meta' && m === 'POST') {
    const b = await cuerpo();
    const metrica = t(b.metrica, 30) || 'contactos';
    const objetivo = entero(b.objetivo, 10_000_000);
    const fecha = fechaOk(b.fecha);
    if (!objetivo || !fecha) return mal('Indica la cifra objetivo y la fecha.');
    await env.DB.prepare('INSERT OR REPLACE INTO ex_meta (id, metrica, objetivo, fecha, creado) VALUES (?,?,?,?,?)').bind(`${metrica}-${fecha}`, metrica, objetivo, fecha, iso()).run();
    return ok();
  }
  const mt = path.match(/^\/api\/private\/expo\/meta\/([a-z0-9-]{1,60})$/);
  if (mt && m === 'DELETE') {
    await env.DB.prepare('DELETE FROM ex_meta WHERE id = ?').bind(mt[1]).run();
    return ok();
  }
  // Avance de una métrica (p. ej., contactos de LinkedIn).
  if (path === '/api/private/expo/registro' && m === 'POST') {
    const b = await cuerpo();
    const metrica = t(b.metrica, 30) || 'contactos';
    const valor = entero(b.valor, 10_000_000);
    const fecha = fechaOk(b.fecha) ?? hoyLima();
    if (valor == null) return mal('Escribe un número entero.');
    await env.DB.prepare('INSERT INTO ex_registro (metrica, valor, fecha, creado) VALUES (?,?,?,?)').bind(metrica, valor, fecha, iso()).run();
    return ok();
  }

  // Piezas del calendario.
  if (path === '/api/private/expo/pieza' && m === 'POST') {
    const b = await cuerpo();
    const tipo = de(TIPOS_PIEZA, b.tipo) ?? 'post';
    const titulo = t(b.titulo, 200);
    const fecha = fechaOk(b.fecha) ?? hoyLima();
    if (!titulo) return mal('Ponle un título.');
    const origenTipo = de(['libro', 'idea', 'articulo'] as const, b.origen_tipo);
    const origenId = origenTipo ? t(b.origen_id, 40) : null;
    const ahora = iso();
    try {
      await env.DB.prepare('INSERT INTO ex_pieza (tipo, titulo, fecha, origen_tipo, origen_id, nota, creado, actualizado) VALUES (?,?,?,?,?,?,?,?)')
        .bind(tipo, titulo, fecha, origenTipo, origenId, t(b.nota, 2000) ?? '', ahora, ahora)
        .run();
    } catch {
      return error(409, 'duplicada', 'private', 'Ya hay una pieza de ese tipo para esa fecha.');
    }
    return json({ ok: true, ...(await estado(env)) }, { status: 201, surface: 'private' });
  }
  const pz = path.match(/^\/api\/private\/expo\/pieza\/(\d{1,9})(\/borrador|\/resultado)?$/);
  if (pz) {
    const p = await env.DB.prepare(
      'SELECT p.*, r.impresiones, r.reacciones, r.comentarios, r.compartidos, r.seguidores, r.medido FROM ex_pieza p LEFT JOIN ex_resultado r ON r.pieza_id = p.id WHERE p.id = ?',
    )
      .bind(Number(pz[1]))
      .first<Pieza>();
    if (!p) return error(404, 'pieza', 'private', 'Esa pieza ya no existe.');
    if (pz[2] === '/borrador' && m === 'POST') return redactar(env, p);
    if (pz[2] === '/resultado' && m === 'PUT') {
      const b = await cuerpo();
      const v = ['impresiones', 'reacciones', 'comentarios', 'compartidos', 'seguidores'].map((k) => entero(b[k], 100_000_000));
      if (v.some((x) => x === undefined)) return mal('Las cifras deben ser números enteros.');
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO ex_resultado (pieza_id, impresiones, reacciones, comentarios, compartidos, seguidores, medido) VALUES (?,?,?,?,?,?,?)
           ON CONFLICT(pieza_id) DO UPDATE SET impresiones = excluded.impresiones, reacciones = excluded.reacciones, comentarios = excluded.comentarios,
             compartidos = excluded.compartidos, seguidores = excluded.seguidores, medido = excluded.medido`,
        ).bind(p.id, ...v, iso()),
        env.DB.prepare("UPDATE ex_pieza SET estado = 'publicado', publicado = COALESCE(publicado, ?2), actualizado = ?3 WHERE id = ?1").bind(p.id, hoyLima(), iso()),
      ]);
      return ok();
    }
    if (!pz[2] && m === 'PATCH') {
      const b = await cuerpo();
      const estadoNuevo = 'estado' in b ? de(ESTADOS_PIEZA, b.estado) : p.estado;
      if (!estadoNuevo) return mal('Estado no válido.');
      const enlace = 'enlace' in b ? t(b.enlace, 500) || null : p.enlace;
      if (enlace && !/^https:\/\//.test(enlace)) return mal('El enlace debe empezar con https://');
      const origenTipo = 'origen_tipo' in b ? de(['libro', 'idea', 'articulo'] as const, b.origen_tipo) : p.origen_tipo;
      await env.DB.prepare(
        'UPDATE ex_pieza SET titulo = ?1, fecha = ?2, estado = ?3, nota = ?4, borrador = ?5, enlace = ?6, origen_tipo = ?7, origen_id = ?8, publicado = ?9, actualizado = ?10 WHERE id = ?11',
      )
        .bind(
          t(b.titulo, 200) || p.titulo,
          fechaOk(b.fecha) ?? p.fecha,
          estadoNuevo,
          'nota' in b ? (t(b.nota, 2000) ?? '') : p.nota,
          'borrador' in b ? t(b.borrador, MAX_TEXTO) || null : p.borrador,
          enlace,
          origenTipo,
          'origen_id' in b ? t(b.origen_id, 40) : p.origen_id,
          estadoNuevo === 'publicado' ? (p.publicado ?? hoyLima()) : estadoNuevo === 'descartado' ? p.publicado : p.publicado,
          iso(),
          p.id,
        )
        .run()
        .catch(() => null);
      return ok();
    }
    if (!pz[2] && m === 'DELETE') {
      await env.DB.batch([env.DB.prepare('DELETE FROM ex_resultado WHERE pieza_id = ?').bind(p.id), env.DB.prepare('DELETE FROM ex_pieza WHERE id = ?').bind(p.id)]);
      return ok();
    }
    return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
  }

  // Charlas.
  if (path === '/api/private/expo/charla' && m === 'POST') {
    const b = await cuerpo();
    const titulo = t(b.titulo, 200);
    if (!titulo) return mal('Ponle un título a la charla.');
    const id =
      titulo
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 50) || `charla-${Date.now()}`;
    const ahora = iso();
    await env.DB.prepare('INSERT OR IGNORE INTO ex_charla (id, titulo, objetivo, publico, duracion, creado, actualizado) VALUES (?,?,?,?,?,?,?)')
      .bind(id, titulo, t(b.objetivo, 500) ?? '', t(b.publico, 200) ?? '', entero(b.duracion, 600) || 30, ahora, ahora)
      .run();
    return ok();
  }
  const ch = path.match(/^\/api\/private\/expo\/charla\/([a-z0-9-]{1,60})(\/estructura)?$/);
  if (ch) {
    const c = await env.DB.prepare('SELECT * FROM ex_charla WHERE id = ?').bind(ch[1]).first<{
      id: string;
      titulo: string;
      objetivo: string;
      publico: string;
      duracion: number;
      estado: string;
      estructura: string | null;
      guion: string | null;
    }>();
    if (!c) return error(404, 'charla', 'private', 'Esa charla ya no existe.');
    if (ch[2] && m === 'POST') {
      if ((await usoDelDia(env)) >= LIMITE_DIARIO) return error(429, 'limite', 'private', 'JARVIS llegó a su límite de hoy.');
      const r = await gemini(env, promptEstructura(c), { max: 1400 });
      await sumarUso(env);
      if (!r.ok) return error(503, r.motivo, 'private', 'JARVIS no pudo armar la estructura ahora. Inténtalo más tarde.');
      const texto = r.respuesta.replace(/^```\w*|```$/g, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\s*—\s*/g, ', ').trim().slice(0, MAX_TEXTO);
      if (revisarMarca(texto, '').some((x) => x.includes('marca'))) return error(422, 'marca', 'private', 'La estructura mencionaba una marca que no quieres nombrar: inténtalo de nuevo.');
      await env.DB.prepare("UPDATE ex_charla SET estructura = ?1, estado = CASE WHEN estado = 'idea' THEN 'estructura' ELSE estado END, actualizado = ?2 WHERE id = ?3").bind(texto, iso(), c.id).run();
      return ok();
    }
    if (!ch[2] && m === 'PATCH') {
      const b = await cuerpo();
      const est = 'estado' in b ? de(ESTADOS_CHARLA, b.estado) : c.estado;
      if (!est) return mal('Estado no válido.');
      await env.DB.prepare('UPDATE ex_charla SET titulo = ?1, objetivo = ?2, publico = ?3, duracion = ?4, estado = ?5, estructura = ?6, guion = ?7, actualizado = ?8 WHERE id = ?9')
        .bind(
          t(b.titulo, 200) || c.titulo,
          'objetivo' in b ? (t(b.objetivo, 500) ?? '') : c.objetivo,
          'publico' in b ? (t(b.publico, 200) ?? '') : c.publico,
          entero(b.duracion, 600) || c.duracion,
          est,
          'estructura' in b ? t(b.estructura, MAX_TEXTO) || null : c.estructura,
          'guion' in b ? t(b.guion, 20000) || null : c.guion,
          iso(),
          c.id,
        )
        .run();
      return ok();
    }
    if (!ch[2] && m === 'DELETE') {
      await env.DB.batch([env.DB.prepare('DELETE FROM ex_ensayo WHERE charla_id = ?').bind(c.id), env.DB.prepare('DELETE FROM ex_charla WHERE id = ?').bind(c.id)]);
      return ok();
    }
    return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
  }

  // Ensayos.
  if (path === '/api/private/expo/ensayo' && m === 'POST') {
    const b = await cuerpo();
    const charla = t(b.charla_id, 60);
    const minutos = entero(b.minutos, 600);
    const nota = entero(b.nota, 5);
    if (!charla || !(await env.DB.prepare('SELECT 1 FROM ex_charla WHERE id = ?').bind(charla).first())) return mal('Elige la charla que ensayaste.');
    if (!minutos) return mal('Indica cuántos minutos duró el ensayo.');
    if (nota === undefined || (nota != null && nota < 1)) return mal('La nota va de 1 a 5.');
    await env.DB.batch([
      env.DB.prepare('INSERT INTO ex_ensayo (charla_id, fecha, minutos, nota, aprendizaje, creado) VALUES (?,?,?,?,?,?)').bind(charla, fechaOk(b.fecha) ?? hoyLima(), minutos, nota, t(b.aprendizaje, 1000) ?? '', iso()),
      env.DB.prepare("UPDATE ex_charla SET estado = CASE WHEN estado IN ('idea', 'estructura', 'guion') THEN 'ensayando' ELSE estado END, actualizado = ?2 WHERE id = ?1").bind(charla, iso()),
    ]);
    return ok();
  }
  const en = path.match(/^\/api\/private\/expo\/ensayo\/(\d{1,9})$/);
  if (en && m === 'DELETE') {
    await env.DB.prepare('DELETE FROM ex_ensayo WHERE id = ?').bind(Number(en[1])).run();
    return ok();
  }

  // Escenarios (gremios, universidades, eventos donde postular).
  if (path === '/api/private/expo/evento' && m === 'POST') {
    const b = await cuerpo();
    const org = t(b.organizacion, 120);
    if (!org) return mal('Escribe la organización o el evento.');
    const ahora = iso();
    await env.DB.prepare('INSERT INTO ex_evento (organizacion, tipo, estado, contacto, fecha, nota, creado, actualizado) VALUES (?,?,?,?,?,?,?,?)')
      .bind(org, de(TIPOS_EVENTO, b.tipo) ?? 'evento', de(ESTADOS_EVENTO, b.estado) ?? 'por_explorar', t(b.contacto, 200) ?? '', fechaOk(b.fecha), t(b.nota, 1000) ?? '', ahora, ahora)
      .run();
    return ok();
  }
  const ev = path.match(/^\/api\/private\/expo\/evento\/(\d{1,9})$/);
  if (ev) {
    const e = await env.DB.prepare('SELECT * FROM ex_evento WHERE id = ?').bind(Number(ev[1])).first<{
      id: number;
      organizacion: string;
      tipo: string;
      estado: string;
      contacto: string;
      fecha: string | null;
      nota: string;
    }>();
    if (!e) return error(404, 'evento', 'private', 'Ese escenario ya no existe.');
    if (m === 'PATCH') {
      const b = await cuerpo();
      await env.DB.prepare('UPDATE ex_evento SET organizacion = ?1, tipo = ?2, estado = ?3, contacto = ?4, fecha = ?5, nota = ?6, actualizado = ?7 WHERE id = ?8')
        .bind(
          t(b.organizacion, 120) || e.organizacion,
          de(TIPOS_EVENTO, b.tipo) ?? e.tipo,
          de(ESTADOS_EVENTO, b.estado) ?? e.estado,
          'contacto' in b ? (t(b.contacto, 200) ?? '') : e.contacto,
          'fecha' in b ? fechaOk(b.fecha) : e.fecha,
          'nota' in b ? (t(b.nota, 1000) ?? '') : e.nota,
          iso(),
          e.id,
        )
        .run();
      return ok();
    }
    if (m === 'DELETE') {
      await env.DB.prepare('DELETE FROM ex_evento WHERE id = ?').bind(e.id).run();
      return ok();
    }
  }
  return error(404, 'not_found', 'private', 'Ruta no encontrada.');
}
