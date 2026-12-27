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
import { avisarExpo, botExpoListo, type AccionesBot } from './expo-bot';
import { capturar } from './captura';
import { de, diaSemana, entero, fechaOk, hoyLima, iso, leerJson, lunesDe, pulir, sumarDias, t, ultimosMartes } from './expo-util';
import { calidadBorrador, estadoMarca, promptCarrusel, rutasMarca, type Pilar } from './expo-marca';
import { leerVetados, riesgoBorrador } from './radar';

export const TIPOS_PIEZA = ['semana_ia', 'criterio', 'libro_mes', 'newsletter', 'post', 'articulo', 'infografia'] as const;
export const ESTADOS_PIEZA = ['pendiente', 'borrador', 'listo', 'publicado', 'descartado'] as const;
export const ESTADOS_CHARLA = ['idea', 'estructura', 'guion', 'ensayando', 'lista', 'dictada'] as const;
export const ESTADOS_EVENTO = ['por_explorar', 'contactado', 'postulado', 'aceptado', 'dictado', 'descartado'] as const;
export const TIPOS_EVENTO = ['gremio', 'universidad', 'empresa', 'evento', 'medio'] as const;
const ORIGENES = ['libro', 'idea', 'articulo', 'historia', 'charla'] as const;
// Marcas con las que nunca se interactúa ni se menciona (competencia directa de CAENE; solo sirven de referencia).
export const PROHIBIDAS = [/\bcade\b/i, /gur[uú]\s+(motivaci[oó]n|empresarial)/i, /jinmy\s+espinoza/i];
const MAX_TEXTO = 6000;
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];
export { lunesDe };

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

/** Deja creado el calendario fijo (2 piezas por semana, más el libro y la newsletter del mes): «IA de la semana» cada
 * lunes y «Criterio» cada jueves (8 semanas), «Libro del mes» el primer lunes y la newsletter el último martes. */
export async function asegurarCalendario(env: Env) {
  const hoy = hoyLima();
  const lunes = lunesDe(hoy);
  const semanas = Array.from({ length: 8 }, (_, i) => sumarDias(lunes, i * 7));
  const jueves = semanas.map((f) => sumarDias(f, 3)).filter((f) => f >= hoy);
  const meses = primerosLunes(hoy, 4);
  const martes = ultimosMartes(hoy, 3);
  const ahora = iso();
  const serie = (await env.DB.prepare("SELECT valor FROM ex_ajuste WHERE clave = 'serie_semanal'").first<{ valor: string }>())?.valor || SERIE_SEMANAL;
  await env.DB.batch([
    ...jueves.map((f) =>
      env.DB.prepare("INSERT OR IGNORE INTO ex_pieza (tipo, titulo, fecha, creado, actualizado) VALUES ('criterio', ?1, ?2, ?3, ?3)").bind(`Criterio · ${f.slice(8, 10)}/${f.slice(5, 7)}`, f, ahora),
    ),
    ...martes.map((f) =>
      env.DB.prepare("INSERT OR IGNORE INTO ex_pieza (tipo, titulo, fecha, creado, actualizado) VALUES ('newsletter', ?1, ?2, ?3, ?3)").bind(`Newsletter · ${MESES[Number(f.slice(5, 7)) - 1]}`, f, ahora),
    ),
    ...semanas.map((f) =>
      env.DB.prepare("INSERT OR IGNORE INTO ex_pieza (tipo, titulo, fecha, creado, actualizado) VALUES ('semana_ia', ?1, ?2, ?3, ?3)").bind(
        `${serie} · ${f.slice(8, 10)}/${f.slice(5, 7)}`,
        f,
        ahora,
      ),
    ),
    ...meses.map((f) =>
      env.DB.prepare("INSERT OR IGNORE INTO ex_pieza (tipo, titulo, fecha, creado, actualizado) VALUES ('libro_mes', ?1, ?2, ?3, ?3)").bind(
        `Libro del mes · ${MESES[Number(f.slice(5, 7)) - 1]}`,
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
  publicado_ts: string | null;
  pilar: string | null;
  carrusel: string | null;
  impresiones: number | null;
  reacciones: number | null;
  comentarios: number | null;
  compartidos: number | null;
  seguidores: number | null;
  guardados: number | null;
  envios: number | null;
  visitas_perfil: number | null;
  medido: string | null;
};
const SELECT_PIEZA = `SELECT p.*, r.impresiones, r.reacciones, r.comentarios, r.compartidos, r.seguidores, r.guardados, r.envios, r.visitas_perfil, r.medido
  FROM ex_pieza p LEFT JOIN ex_resultado r ON r.pieza_id = p.id`;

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

/** Resumen de resultados: totales, tasa de interacción (reacciones, comentarios, compartidos, guardados y envíos sobre
 * impresiones) y lo que mejor funcionó por tipo y por pilar. */
export function resumenResultados(piezas: Pieza[], pilares: { id: string; nombre: string }[] = []) {
  const medidas = piezas.filter((p) => p.medido && p.estado === 'publicado');
  type K = 'impresiones' | 'reacciones' | 'comentarios' | 'compartidos' | 'seguidores' | 'guardados' | 'envios' | 'visitas_perfil';
  const suma = (k: K) => medidas.reduce((n, p) => n + (p[k] ?? 0), 0);
  const inter = (p: Pieza) => (p.reacciones ?? 0) + (p.comentarios ?? 0) + (p.compartidos ?? 0) + (p.guardados ?? 0) + (p.envios ?? 0);
  const tasa = (p: Pieza) => (p.impresiones ? inter(p) / p.impresiones : null);
  const grupo = (del: Pieza[]) => {
    const conTasa = del.map(tasa).filter((x): x is number => x != null);
    return {
      publicaciones: del.length,
      impresiones_promedio: del.length ? Math.round(del.reduce((n, p) => n + (p.impresiones ?? 0), 0) / del.length) : null,
      interaccion_promedio: conTasa.length ? Number(((conTasa.reduce((a, b) => a + b, 0) / conTasa.length) * 100).toFixed(2)) : null,
    };
  };
  const porTipo = TIPOS_PIEZA.map((tipo) => ({ tipo, ...grupo(medidas.filter((p) => p.tipo === tipo)) })).filter((x) => x.publicaciones);
  const porPilar = pilares.map((pl) => ({ pilar: pl.id, nombre: pl.nombre, ...grupo(medidas.filter((p) => p.pilar === pl.id)) })).filter((x) => x.publicaciones);
  const mejores = medidas
    .filter((p) => tasa(p) != null)
    .sort((a, b) => (tasa(b) ?? 0) - (tasa(a) ?? 0))
    .slice(0, 3)
    .map((p) => ({ id: p.id, titulo: p.titulo, tipo: p.tipo, interaccion: Number(((tasa(p) ?? 0) * 100).toFixed(2)), impresiones: p.impresiones }));
  const impresiones = suma('impresiones');
  const interacciones = medidas.reduce((n, p) => n + inter(p), 0);
  return {
    publicaciones: piezas.filter((p) => p.estado === 'publicado').length,
    medidas: medidas.length,
    impresiones,
    reacciones: suma('reacciones'),
    comentarios: suma('comentarios'),
    compartidos: suma('compartidos'),
    guardados: suma('guardados'),
    envios: suma('envios'),
    visitas_perfil: suma('visitas_perfil'),
    seguidores: suma('seguidores'),
    interaccion: impresiones ? Number(((interacciones / impresiones) * 100).toFixed(2)) : null,
    por_tipo: porTipo,
    por_pilar: porPilar,
    mejores,
  };
}

/** Lo de esta semana, en una vista: avance de la meta, piezas, comentarios hechos y lo próximo. */
export function resumenSemana(d: {
  hoy: string;
  metas: ReturnType<typeof avanceMetas>;
  piezas: Pieza[];
  comentarios_semana: number;
  meta_comentarios: number;
  convocatorias: { nombre: string; estado: string; fecha_limite: string | null }[];
}) {
  const lunes = lunesDe(d.hoy);
  const domingo = sumarDias(lunes, 6);
  const semana = d.piezas.filter((p) => p.fecha >= lunes && p.fecha <= domingo && p.estado !== 'descartado');
  const meta = d.metas.find((m) => m.estado !== 'cumplida') ?? null;
  const conv = d.convocatorias.filter((c) => c.estado === 'abierta' && c.fecha_limite && c.fecha_limite >= d.hoy).sort((a, b) => (a.fecha_limite ?? '').localeCompare(b.fecha_limite ?? ''))[0] ?? null;
  const siguiente = d.piezas.filter((p) => p.fecha >= d.hoy && (p.estado === 'pendiente' || p.estado === 'borrador' || p.estado === 'listo')).sort((a, b) => a.fecha.localeCompare(b.fecha))[0] ?? null;
  return {
    desde: lunes,
    hasta: domingo,
    planificadas: semana.length,
    publicadas: semana.filter((p) => p.estado === 'publicado').length,
    comentarios: d.comentarios_semana,
    meta_comentarios: d.meta_comentarios,
    meta: meta ? { objetivo: meta.objetivo, fecha: meta.fecha, actual: meta.actual, por_semana: meta.por_semana, estado: meta.estado } : null,
    siguiente: siguiente ? { id: siguiente.id, titulo: siguiente.titulo, fecha: siguiente.fecha, estado: siguiente.estado } : null,
    convocatoria: conv ? { nombre: conv.nombre, fecha_limite: conv.fecha_limite } : null,
  };
}

async function estado(env: Env) {
  await asegurarCalendario(env);
  const hoy = hoyLima();
  const vetados = await leerVetados(env).catch(() => [] as string[]);
  const [metas, registros, piezas, charlas, ensayos, eventos, libros, marca] = await Promise.all([
    env.DB.prepare('SELECT id, metrica, objetivo, fecha FROM ex_meta ORDER BY fecha').all<{ id: string; metrica: string; objetivo: number; fecha: string }>(),
    env.DB.prepare('SELECT metrica, valor, fecha FROM ex_registro ORDER BY fecha DESC, id DESC LIMIT 200').all<{ metrica: string; valor: number; fecha: string }>(),
    env.DB.prepare(`${SELECT_PIEZA} WHERE p.fecha >= ?1 OR p.estado IN ('borrador', 'listo', 'publicado') ORDER BY p.fecha LIMIT 400`)
      .bind(sumarDias(hoy, -120))
      .all<Pieza>(),
    env.DB.prepare('SELECT * FROM ex_charla ORDER BY creado').all(),
    env.DB.prepare('SELECT * FROM ex_ensayo ORDER BY fecha DESC, id DESC LIMIT 60').all(),
    env.DB.prepare("SELECT * FROM ex_evento ORDER BY CASE estado WHEN 'aceptado' THEN 0 WHEN 'postulado' THEN 1 WHEN 'contactado' THEN 2 WHEN 'por_explorar' THEN 3 ELSE 4 END, fecha, organizacion").all(),
    env.DB.prepare("SELECT id, titulo, autor FROM ch_libro WHERE borrado IS NULL AND paquete_id IS NOT NULL ORDER BY COALESCE(ultima_lectura, actualizado) DESC LIMIT 40").all<{ id: string; titulo: string; autor: string }>(),
    estadoMarca(env, hoy),
  ]);
  const avance = avanceMetas(metas.results, registros.results, hoy);
  return {
    hoy,
    metas: avance,
    registros: registros.results.slice(0, 30),
    piezas: piezas.results.map((p) => ({
      ...p,
      calidad: p.estado === 'publicado' || p.estado === 'descartado' ? [] : [...calidadBorrador(p.borrador), ...riesgoBorrador(p.borrador, vetados)],
    })),
    resultados: resumenResultados(piezas.results, marca.pilares),
    semana: resumenSemana({ hoy, metas: avance, piezas: piezas.results, comentarios_semana: marca.comentarios_semana, meta_comentarios: marca.meta_comentarios, convocatorias: marca.convocatorias as never }),
    charlas: charlas.results,
    ensayos: ensayos.results,
    eventos: eventos.results,
    libros: libros.results,
    ...marca,
  };
}

// ── Borradores ───────────────────────────────────────────────────────────────────────────────────────────────────
const VOZ = `Voz del autor (obligatoria):
- Español de Perú, primera persona, tono corporativo y humano a la vez, que no suene a texto hecho por IA.
- Usa más comas y menos puntos: frases que fluyen, sin telegramas.
- Sin emojis, sin rayas largas, sin negritas, sin frases de relleno («en el mundo actual», «sin duda», «en conclusión»).
- Aporta criterio propio de un ejecutivo que lidera la adopción de IA en una organización, no un resumen de prensa.
- No menciones a CAENE salvo que la fuente trate de CAENE. Nunca menciones a CADE, Gurú Motivación ni Jinmy Espinoza.
- Usa SOLO los hechos y cifras de las FUENTES y del COMENTARIO. No inventes números, nombres ni fechas, y cita el medio al usar un dato.
- Toma postura: cierra con la lectura propia del autor (qué haría, qué recomienda o con qué no está de acuerdo), no con un resumen.
- Primera línea de menos de 150 caracteres, con una tensión o un dato concreto de las fuentes; párrafos de máximo 3 oraciones.`;

/** Contexto de marca: el pilar de la pieza y su tesis (o todos los pilares, si la pieza no tiene uno). */
export function bloquePilar(pilares: Pilar[], pilar: string | null) {
  const p = pilares.find((x) => x.id === pilar);
  if (p) return `\nPILAR DE ESTA PIEZA: ${p.nombre}.${p.tesis ? ` Postura del autor sobre este tema: «${p.tesis}». Conecta el texto con esa postura.` : ''}`;
  if (!pilares.length) return '';
  return `\nTemas que el autor lidera (conecta con el más cercano): ${pilares.map((x) => `${x.nombre}${x.tesis ? ` («${x.tesis}»)` : ''}`).join('; ')}.`;
}

export const SERIE_SEMANAL = 'La señal de la semana';

/** El formato insignia de los lunes: UNA señal traducida en una decisión, no un resumen de noticias. */
export function promptSemana(senal: string, nota: string, recordatorio = '', radar = '', serie = SERIE_SEMANAL) {
  return `STARK-EXPO-POST
Escribe el post semanal de LinkedIn «${serie}». No es un resumen de noticias: es la lectura de un ejecutivo que toma UNA señal de inteligencia artificial y la traduce en una decisión para la alta dirección de una empresa peruana. Lo que la gente debe buscar cada lunes es ese criterio, que no encuentra en ningún boletín de noticias.
Estructura, con estas etiquetas tal cual al inicio de cada bloque:
- Primera línea: el gancho, una tensión concreta de la señal, en menos de 150 caracteres.
- «La señal:» qué pasó, en 2 líneas, citando el medio.
- «Por qué importa en el Perú:» qué cambia para una empresa peruana (costos, talento, procesos, riesgos o competencia), en 2 o 3 líneas.
- «Lo que haría yo esta semana:» una acción concreta y pequeña que un gerente puede hacer en cinco días.
- «Pregunta para tu comité:» una pregunta que un gerente pueda llevar a su próxima reunión.
${radar ? '- «También en el radar:» al final, máximo 2 líneas de una frase cada una con las notas de RADAR.\n' : ''}Entre 180 y 300 palabras, máximo 3 hashtags al final.
${VOZ}${recordatorio}

LA SEÑAL (FUENTE PRINCIPAL):
${senal || '(sin nota)'}
${radar ? `\nRADAR (otras notas de la semana, solo para la última sección):\n${radar}\n` : ''}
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

export function promptCriterio(titulo: string, fuente: string, nota: string, recordatorio = '') {
  return `STARK-EXPO-POST
Escribe el post de criterio de los jueves en LinkedIn: «${titulo}». Es una opinión propia del autor, que nace de una experiencia real o de una idea suya, no de una noticia.
Estructura: primera línea con la tensión de la historia; qué pasó, contado en 2 o 3 párrafos cortos con detalles concretos de la FUENTE; qué aprendió y qué haría distinto un líder; cierra con su postura y una pregunta abierta. Entre 150 y 260 palabras, máximo 3 hashtags.
${VOZ}${recordatorio}

FUENTES:
${fuente || '(sin fuente: apóyate solo en el comentario del autor)'}

COMENTARIO DEL AUTOR:
${nota || '(sin comentario)'}

Devuelve solo el texto del post.`;
}

export function promptNewsletter(nombre: string, titulo: string, fuente: string, nota: string, recordatorio = '') {
  return `STARK-EXPO-POST
Escribe la edición mensual de la newsletter de LinkedIn del autor${nombre ? `, «${nombre}»` : ''} (${titulo}).
Estructura: título de la edición; un párrafo de apertura con la idea que une el mes; 3 secciones con subtítulo simple que retoman y profundizan lo que publicó este mes (FUENTES), con algo nuevo en cada una; un cierre con su postura y una invitación a responder. Entre 500 y 800 palabras.
${VOZ}${recordatorio}

FUENTES (lo que publicó este mes):
${fuente}

COMENTARIO DEL AUTOR:
${nota || '(sin comentario: elige el hilo que conecta el mes)'}

Devuelve solo el texto de la edición.`;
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
  if (p.origen_tipo === 'historia' && p.origen_id) {
    const h = await env.DB.prepare('SELECT titulo, que_paso, aprendizaje, fecha FROM ex_historia WHERE id = ?').bind(Number(p.origen_id)).first<{ titulo: string; que_paso: string; aprendizaje: string; fecha: string | null }>();
    if (h) return `Historia real del autor: ${h.titulo}${h.fecha ? ` (${h.fecha})` : ''}\nQué pasó: ${h.que_paso}\nQué aprendió: ${h.aprendizaje}`;
  }
  if (p.origen_tipo === 'charla' && p.origen_id) {
    const [charlaId, dictadoId] = p.origen_id.split(':');
    const c = await env.DB.prepare('SELECT titulo, objetivo, publico, estructura, guion FROM ex_charla WHERE id = ?').bind(charlaId).first<{ titulo: string; objetivo: string; publico: string; estructura: string | null; guion: string | null }>();
    const d = dictadoId ? await env.DB.prepare('SELECT lugar, fecha, asistentes, testimonio, testimonio_autor, nota FROM ex_dictado WHERE id = ?').bind(Number(dictadoId)).first<{ lugar: string; fecha: string; asistentes: number | null; testimonio: string; testimonio_autor: string; nota: string }>() : null;
    if (c)
      return [
        `Charla del autor: ${c.titulo}. Objetivo: ${c.objetivo}. Público: ${c.publico}.`,
        c.estructura ? `Estructura:\n${c.estructura.slice(0, 2000)}` : '',
        c.guion ? `Guion (extracto):\n${c.guion.slice(0, 2500)}` : '',
        d ? `La dio en ${d.lugar} el ${d.fecha}${d.asistentes ? ` ante ${d.asistentes} personas` : ''}. Notas del autor: ${d.nota}${d.testimonio ? `\nTestimonio: «${d.testimonio}» (${d.testimonio_autor || 'asistente'})` : ''}` : '',
      ]
        .filter(Boolean)
        .join('\n');
  }
  return '';
}

/** Lo que publicó en los últimos 31 días (para la newsletter). */
async function publicadoDelMes(env: Env, hasta: string) {
  const r = await env.DB.prepare("SELECT titulo, borrador, publicado FROM ex_pieza WHERE estado = 'publicado' AND tipo != 'newsletter' AND publicado >= ?1 AND publicado <= ?2 AND borrador IS NOT NULL ORDER BY publicado LIMIT 6")
    .bind(sumarDias(hasta, -31), hasta)
    .all<{ titulo: string; borrador: string; publicado: string }>();
  return r.results.map((x, i) => `[${i + 1}] ${x.titulo} (${x.publicado})\n${x.borrador.slice(0, 1500)}`).join('\n\n');
}

type Generado = { ok: true } | { ok: false; status: number; codigo: string; msg: string };

/** Redacta el borrador de una pieza con JARVIS (también lo usa el aviso de los lunes y jueves). */
export async function generarBorrador(env: Env, p: Pieza, opciones: { otra?: boolean } = {}): Promise<Generado> {
  if ((await usoDelDia(env)) >= LIMITE_DIARIO) return { ok: false, status: 429, codigo: 'limite', msg: 'JARVIS llegó a su límite de hoy. Inténtalo mañana o usa «Continuar en Claude».' };
  let fuente = '';
  let origen: { tipo: string; id: string } | null = null;
  let radar = '';
  if (p.tipo === 'semana_ia') {
    const notas = await notasDeLaSemana(env, p.fecha);
    if (!notas.length) return { ok: false, status: 400, codigo: 'sin_notas', msg: 'Aún no hay noticias de IA de esa semana en tu radar.' };
    // Una sola señal: la mejor de la semana, o la siguiente si pides «otra señal».
    const actual = p.origen_tipo === 'articulo' ? notas.findIndex((n) => n.id === p.origen_id) : -1;
    const k = opciones.otra ? (actual + 1) % notas.length : Math.max(0, actual);
    fuente = bloqueNota(notas[k], 1);
    radar = notas
      .filter((_, i) => i !== k)
      .slice(0, 2)
      .map((n, i) => bloqueNota(n, i + 2))
      .join('\n\n');
    origen = { tipo: 'articulo', id: notas[k].id };
  } else if (p.tipo === 'libro_mes') {
    const f = await fuenteLibro(env, p.origen_tipo === 'libro' ? p.origen_id : null);
    if (!f) return { ok: false, status: 400, codigo: 'sin_libro', msg: 'Elige un libro de Chronos (con su paquete procesado) para este mes.' };
    fuente = f.texto;
    origen = { tipo: 'libro', id: f.libro.id };
  } else if (p.tipo === 'newsletter') {
    fuente = await publicadoDelMes(env, hoyLima());
    if (!fuente) return { ok: false, status: 400, codigo: 'sin_mes', msg: 'Aún no publicaste piezas este mes: la newsletter retoma lo que ya publicaste.' };
  } else {
    fuente = await fuenteOrigen(env, p);
    if (!fuente && !p.nota.trim())
      return { ok: false, status: 400, codigo: 'vacia', msg: p.tipo === 'criterio' ? 'Elige una historia de tu banco o escribe tu comentario: el criterio nace de tu experiencia.' : 'Escribe primero tu comentario o elige un origen (una nota, una idea, una historia o un libro).' };
  }
  const pilares = (await env.DB.prepare('SELECT id, nombre, tesis, orden FROM ex_pilar ORDER BY orden').all<Pilar>()).results;
  const contexto = bloquePilar(pilares, p.pilar);
  const nombreNews = (await env.DB.prepare("SELECT valor FROM ex_ajuste WHERE clave = 'newsletter_nombre'").first<{ valor: string }>())?.valor ?? '';
  const permitido = `${fuente}\n${radar}\n${p.nota}\n${pilares.map((x) => x.tesis).join('\n')}`;
  const serie = (await env.DB.prepare("SELECT valor FROM ex_ajuste WHERE clave = 'serie_semanal'").first<{ valor: string }>())?.valor || SERIE_SEMANAL;
  const armar = (rec: string) =>
    p.tipo === 'semana_ia'
      ? promptSemana(fuente, p.nota, contexto + rec, radar, serie)
      : p.tipo === 'libro_mes'
        ? promptLibro(fuente, p.nota, contexto + rec)
        : p.tipo === 'criterio'
          ? promptCriterio(p.titulo, fuente, p.nota, contexto + rec)
          : p.tipo === 'newsletter'
            ? promptNewsletter(nombreNews, p.titulo, fuente, p.nota, contexto + rec)
            : promptLibre(p.tipo, p.titulo, fuente, p.nota, contexto + rec);
  let texto = '';
  let motivo = '';
  let recordatorio = '';
  for (let intento = 0; intento < 2; intento++) {
    const r = await gemini(env, armar(recordatorio), { max: p.tipo === 'articulo' || p.tipo === 'newsletter' ? 2400 : 1100 });
    await sumarUso(env);
    if (!r.ok) {
      const msg = r.motivo === 'sin_clave' ? 'JARVIS no tiene conexión con Gemini.' : r.motivo === 'cuota' ? 'Gemini agotó su cuota por ahora.' : 'Gemini no respondió.';
      return { ok: false, status: 503, codigo: r.motivo, msg: `${msg} Inténtalo más tarde.` };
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
  if (!texto) return { ok: false, status: 422, codigo: 'borrador_rechazado', msg: `El borrador ${motivo}: no se guardó. Inténtalo de nuevo.` };
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE ex_pieza SET borrador = ?1, estado = CASE WHEN estado = 'pendiente' THEN 'borrador' ELSE estado END, origen_tipo = COALESCE(?2, origen_tipo), origen_id = COALESCE(?3, origen_id), actualizado = ?4, carrusel = NULL WHERE id = ?5",
    ).bind(texto.slice(0, MAX_TEXTO), origen?.tipo ?? null, origen?.id ?? null, iso(), p.id),
    ...(p.origen_tipo === 'historia' && p.origen_id ? [env.DB.prepare('UPDATE ex_historia SET usada = 1 WHERE id = ?').bind(Number(p.origen_id))] : []),
  ]);
  return { ok: true };
}

async function redactar(env: Env, p: Pieza, otra = false): Promise<Response> {
  const r = await generarBorrador(env, p, { otra });
  if (!r.ok) return error(r.status, r.codigo, 'private', r.msg);
  return json({ ok: true, ...(await estado(env)) }, { surface: 'private' });
}

// ── Carrusel (PDF): diapositivas a partir del borrador ───────────────────────────────────────────────────────────
async function carrusel(env: Env, p: Pieza): Promise<Response> {
  if (!p.borrador || p.borrador.length < 200) return error(400, 'sin_borrador', 'private', 'Primero redacta el borrador: el carrusel sale de él.');
  if ((await usoDelDia(env)) >= LIMITE_DIARIO) return error(429, 'limite', 'private', 'JARVIS llegó a su límite de hoy.');
  const r = await gemini(env, promptCarrusel(p.titulo, p.borrador), { json: true, max: 1600 });
  await sumarUso(env);
  if (!r.ok) return error(503, r.motivo, 'private', 'JARVIS no pudo armar el carrusel ahora. Inténtalo más tarde.');
  const d = leerJson<{ diapositivas?: { titulo?: unknown; texto?: unknown }[] }>(r.respuesta);
  const diapos = (Array.isArray(d?.diapositivas) ? d.diapositivas : [])
    .map((x) => ({ titulo: pulir(String(x?.titulo ?? '')).slice(0, 90), texto: pulir(String(x?.texto ?? '')).slice(0, 320) }))
    .filter((x) => x.titulo || x.texto)
    .slice(0, 10);
  if (diapos.length < 4) return error(422, 'carrusel', 'private', 'El carrusel salió incompleto: inténtalo de nuevo.');
  const todo = diapos.map((x) => `${x.titulo} ${x.texto}`).join('\n');
  const rev = revisarBorrador(`${todo}\n${'.'.repeat(200)}`, p.borrador);
  if (!rev.ok || revisarMarca(todo, p.borrador).length) return error(422, 'carrusel', 'private', 'El carrusel agregaba datos que no están en tu post: inténtalo de nuevo.');
  await env.DB.prepare('UPDATE ex_pieza SET carrusel = ?1, actualizado = ?2 WHERE id = ?3').bind(JSON.stringify(diapos), iso(), p.id).run();
  return json({ ok: true, ...(await estado(env)) }, { surface: 'private' });
}

// ── Charla: estructura sugerida ──────────────────────────────────────────────────────────────────────────────────
export function promptEstructura(c: { titulo: string; objetivo: string; publico: string; duracion: number }, base = '') {
  return `STARK-EXPO-ESTRUCTURA
Diseña la estructura de una conferencia para un ejecutivo peruano que lidera la adopción de inteligencia artificial en su organización y quiere posicionarse como speaker.
Título: «${c.titulo}»
Objetivo: ${c.objetivo || '(definir)'}
Público: ${c.publico || '(líderes de empresa)'}
Duración total: ${c.duracion} minutos.
Entrega bloques numerados con: nombre del bloque, minutos (que sumen exactamente ${c.duracion}), la idea central en una frase, y qué ejemplo, historia o dato debe preparar el autor (sin inventar cifras: indica «dato a buscar» cuando haga falta). Incluye apertura con gancho, un momento de interacción con el público y un cierre con llamado a la acción.
${base ? `Es una versión de ${c.duracion} minutos de una charla que ya existe: conserva su idea central y sus mejores bloques, y ajusta lo demás a la nueva duración.\nESTRUCTURA ORIGINAL:\n${base}\n` : ''}Español de Perú, sin emojis, sin rayas largas. Devuelve solo la estructura.`;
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
    const origenTipo = de(ORIGENES, b.origen_tipo);
    const origenId = origenTipo ? t(b.origen_id, 80) : null;
    const ahora = iso();
    try {
      await env.DB.prepare('INSERT INTO ex_pieza (tipo, titulo, fecha, origen_tipo, origen_id, nota, pilar, creado, actualizado) VALUES (?,?,?,?,?,?,?,?,?)')
        .bind(tipo, titulo, fecha, origenTipo, origenId, t(b.nota, 2000) ?? '', t(b.pilar, 60) || null, ahora, ahora)
        .run();
    } catch {
      return error(409, 'duplicada', 'private', 'Ya hay una pieza de ese tipo para esa fecha.');
    }
    return json({ ok: true, ...(await estado(env)) }, { status: 201, surface: 'private' });
  }
  const pz = path.match(/^\/api\/private\/expo\/pieza\/(\d{1,9})(\/borrador|\/resultado|\/carrusel)?$/);
  if (pz) {
    const p = await env.DB.prepare(`${SELECT_PIEZA} WHERE p.id = ?`).bind(Number(pz[1])).first<Pieza>();
    if (!p) return error(404, 'pieza', 'private', 'Esa pieza ya no existe.');
    if (pz[2] === '/borrador' && m === 'POST') return redactar(env, p, (await cuerpo()).otra === true);
    if (pz[2] === '/carrusel' && m === 'POST') return carrusel(env, p);
    if (pz[2] === '/resultado' && m === 'PUT') {
      const b = await cuerpo();
      const v = ['impresiones', 'reacciones', 'comentarios', 'compartidos', 'seguidores', 'guardados', 'envios', 'visitas_perfil'].map((k) => entero(b[k], 100_000_000));
      if (v.some((x) => x === undefined)) return mal('Las cifras deben ser números enteros.');
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO ex_resultado (pieza_id, impresiones, reacciones, comentarios, compartidos, seguidores, guardados, envios, visitas_perfil, medido) VALUES (?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(pieza_id) DO UPDATE SET impresiones = excluded.impresiones, reacciones = excluded.reacciones, comentarios = excluded.comentarios,
             compartidos = excluded.compartidos, seguidores = excluded.seguidores, guardados = excluded.guardados, envios = excluded.envios,
             visitas_perfil = excluded.visitas_perfil, medido = excluded.medido`,
        ).bind(p.id, ...v, iso()),
        env.DB.prepare("UPDATE ex_pieza SET estado = 'publicado', publicado = COALESCE(publicado, ?2), publicado_ts = COALESCE(publicado_ts, ?3), actualizado = ?3 WHERE id = ?1").bind(p.id, hoyLima(), iso()),
      ]);
      return ok();
    }
    if (!pz[2] && m === 'PATCH') {
      const b = await cuerpo();
      const estadoNuevo = 'estado' in b ? de(ESTADOS_PIEZA, b.estado) : p.estado;
      if (!estadoNuevo) return mal('Estado no válido.');
      const enlace = 'enlace' in b ? t(b.enlace, 500) || null : p.enlace;
      if (enlace && !/^https:\/\//.test(enlace)) return mal('El enlace debe empezar con https://');
      const origenTipo = 'origen_tipo' in b ? de(ORIGENES, b.origen_tipo) : p.origen_tipo;
      const recienPublicado = estadoNuevo === 'publicado' && p.estado !== 'publicado';
      await env.DB.prepare(
        'UPDATE ex_pieza SET titulo = ?1, fecha = ?2, estado = ?3, nota = ?4, borrador = ?5, enlace = ?6, origen_tipo = ?7, origen_id = ?8, publicado = ?9, actualizado = ?10, pilar = ?12, publicado_ts = ?13, carrusel = ?14 WHERE id = ?11',
      )
        .bind(
          t(b.titulo, 200) || p.titulo,
          fechaOk(b.fecha) ?? p.fecha,
          estadoNuevo,
          'nota' in b ? (t(b.nota, 2000) ?? '') : p.nota,
          'borrador' in b ? t(b.borrador, MAX_TEXTO) || null : p.borrador,
          enlace,
          origenTipo,
          'origen_id' in b ? t(b.origen_id, 80) : p.origen_id,
          estadoNuevo === 'publicado' ? (p.publicado ?? hoyLima()) : p.publicado,
          iso(),
          p.id,
          'pilar' in b ? t(b.pilar, 60) || null : p.pilar,
          recienPublicado ? iso() : p.publicado_ts,
          'carrusel' in b && b.carrusel === null ? null : p.carrusel,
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
      versiones: string | null;
    }>();
    if (!c) return error(404, 'charla', 'private', 'Esa charla ya no existe.');
    if (ch[2] && m === 'POST') {
      // Sin duración (o la misma): la estructura principal. Con otra duración (15, 45…): una versión que parte de la principal.
      const dur = entero((await cuerpo()).duracion, 240) || c.duracion;
      const esVersion = dur !== c.duracion;
      if (esVersion && !c.estructura) return mal('Primero arma la estructura principal de la charla.');
      if ((await usoDelDia(env)) >= LIMITE_DIARIO) return error(429, 'limite', 'private', 'JARVIS llegó a su límite de hoy.');
      const r = await gemini(env, promptEstructura({ ...c, duracion: dur }, esVersion ? (c.estructura ?? '') : ''), { max: 1400 });
      await sumarUso(env);
      if (!r.ok) return error(503, r.motivo, 'private', 'JARVIS no pudo armar la estructura ahora. Inténtalo más tarde.');
      const texto = r.respuesta.replace(/^```\w*|```$/g, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\s*—\s*/g, ', ').trim().slice(0, MAX_TEXTO);
      if (revisarMarca(texto, '').some((x) => x.includes('marca'))) return error(422, 'marca', 'private', 'La estructura mencionaba una marca que no quieres nombrar: inténtalo de nuevo.');
      if (esVersion) {
        const versiones = { ...(leerJson<Record<string, string>>(c.versiones ?? '') ?? {}), [String(dur)]: texto };
        await env.DB.prepare('UPDATE ex_charla SET versiones = ?1, actualizado = ?2 WHERE id = ?3').bind(JSON.stringify(versiones), iso(), c.id).run();
      } else await env.DB.prepare("UPDATE ex_charla SET estructura = ?1, estado = CASE WHEN estado = 'idea' THEN 'estructura' ELSE estado END, actualizado = ?2 WHERE id = ?3").bind(texto, iso(), c.id).run();
      return ok();
    }
    if (!ch[2] && m === 'PATCH') {
      const b = await cuerpo();
      const est = 'estado' in b ? de(ESTADOS_CHARLA, b.estado) : c.estado;
      if (!est) return mal('Estado no válido.');
      let versiones = c.versiones;
      if ('versiones' in b && b.versiones && typeof b.versiones === 'object') {
        const v = Object.fromEntries(Object.entries(b.versiones as Record<string, unknown>).filter(([k, x]) => /^\d{1,3}$/.test(k) && typeof x === 'string' && x.trim()).map(([k, x]) => [k, String(x).slice(0, MAX_TEXTO)]));
        versiones = JSON.stringify(v);
      }
      await env.DB.prepare('UPDATE ex_charla SET titulo = ?1, objetivo = ?2, publico = ?3, duracion = ?4, estado = ?5, estructura = ?6, guion = ?7, actualizado = ?8, versiones = ?10 WHERE id = ?9')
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
          versiones,
        )
        .run();
      return ok();
    }
    if (!ch[2] && m === 'DELETE') {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM ex_ensayo WHERE charla_id = ?').bind(c.id),
        env.DB.prepare('DELETE FROM ex_dictado WHERE charla_id = ?').bind(c.id),
        env.DB.prepare('DELETE FROM ex_charla WHERE id = ?').bind(c.id),
      ]);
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
  return (await rutasMarca(request, env, path, ok, cuerpo)) ?? error(404, 'not_found', 'private', 'Ruta no encontrada.');
}

// ── Avisos (cada 30 minutos) y bot propio ───────────────────────────────────────────────────────────────────────
// Por el bot de EXPO si está configurado; si no, por ntfy. Telegram de ARC no se usa para EXPO.
const LIMA = -5 * 3600e3;
async function marcado(env: Env, clave: string, valor: string) {
  const r = await env.DB.prepare('SELECT valor FROM sistema_estado WHERE clave = ?').bind(clave).first<{ valor: string }>();
  return r?.valor === valor;
}
const marcar = (env: Env, clave: string, valor: string) =>
  env.DB.prepare('INSERT INTO sistema_estado (clave, valor, actualizado) VALUES (?1, ?2, ?3) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado').bind(clave, valor, iso()).run();

const botonesPieza = (p: Pieza) => [
  [{ text: '✅ Ya lo publiqué', callback_data: `ex:pub:${p.id}` }, { text: '📋 Solo el texto', callback_data: `ex:txt:${p.id}` }],
  ...(p.tipo === 'semana_ia' ? [[{ text: '🔄 Otra señal', callback_data: `ex:otra:${p.id}` }]] : []),
];

function textoSemana(s: ReturnType<typeof resumenSemana>) {
  return [
    s.meta?.actual != null ? `Contactos: ${s.meta.actual} de ${s.meta.objetivo} (unos ${s.meta.por_semana ?? 0} por semana para llegar).` : 'Registra tus contactos de hoy para medir tu avance.',
    `Publicaste ${s.publicadas} de ${s.planificadas} piezas y comentaste ${s.comentarios} de ${s.meta_comentarios} veces.`,
    s.siguiente ? `Lo próximo: «${s.siguiente.titulo}».` : '',
    s.convocatoria ? `Convocatoria: «${s.convocatoria.nombre}» cierra el ${s.convocatoria.fecha_limite?.slice(8, 10)}/${s.convocatoria.fecha_limite?.slice(5, 7)}.` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function avisosExpo(env: Env, ahoraMs = Date.now()): Promise<string[]> {
  const enviados: string[] = [];
  const usado = await env.DB.prepare('SELECT (SELECT COUNT(*) FROM ex_meta) + (SELECT COUNT(*) FROM ex_pieza) AS n').first<{ n: number }>();
  if (!usado?.n) return enviados;
  const lima = new Date(ahoraMs + LIMA);
  const hora = lima.getUTCHours();
  const hoy = hoyLima(ahoraMs);
  const dia = diaSemana(hoy);

  // 1) Lunes y jueves desde las 7:00: la pieza del día, con el borrador ya redactado cuando hay de dónde.
  if ((dia === 1 || dia === 4) && hora >= 7 && hora < 21 && !(await marcado(env, 'expo_pieza_dia', hoy))) {
    await asegurarCalendario(env);
    let p = await env.DB.prepare(`${SELECT_PIEZA} WHERE p.fecha = ?1 AND p.tipo IN ('semana_ia', 'criterio') AND p.estado NOT IN ('publicado', 'descartado') LIMIT 1`).bind(hoy).first<Pieza>();
    if (p) {
      if (!p.borrador && (p.tipo === 'semana_ia' || p.nota.trim() || p.origen_id) && (await generarBorrador(env, p)).ok)
        p = (await env.DB.prepare(`${SELECT_PIEZA} WHERE p.id = ?`).bind(p.id).first<Pieza>()) ?? p;
      const ok = p.borrador
        ? await avisarExpo(env, { titulo: `EXPO · ${p.titulo}`, texto: 'Tu borrador está listo: ajústalo a tu estilo y publícalo entre las 8 y las 11.', cuerpo: p.borrador, botones: botonesPieza(p), vista: 'contenido', tags: ['memo'] })
        : await avisarExpo(env, {
            titulo: 'EXPO · tu pieza de hoy',
            texto: p.tipo === 'criterio' ? 'Hoy toca tu criterio: elige una historia de tu banco o escribe tu comentario y JARVIS lo redacta.' : `Hoy toca «${p.titulo}»: ábrelo y redáctalo con JARVIS.`,
            vista: 'contenido',
            tags: ['memo'],
          });
      if (ok) enviados.push('pieza_dia');
    }
    await marcar(env, 'expo_pieza_dia', hoy);
  }

  // 2) Hora dorada: entre 20 y 50 minutos después de publicar.
  const dorada = await env.DB.prepare("SELECT id, titulo FROM ex_pieza WHERE estado = 'publicado' AND aviso_dorada IS NULL AND publicado_ts BETWEEN ?1 AND ?2 LIMIT 2")
    .bind(new Date(ahoraMs - 50 * 60e3).toISOString(), new Date(ahoraMs - 20 * 60e3).toISOString())
    .all<{ id: number; titulo: string }>();
  for (const p of dorada.results) {
    if (await avisarExpo(env, { titulo: 'EXPO · hora dorada', texto: `Responde ahora los comentarios de «${p.titulo}»: la primera hora decide cuánto se difunde.`, vista: 'contenido', tags: ['hourglass'] })) enviados.push('dorada');
    await env.DB.prepare('UPDATE ex_pieza SET aviso_dorada = ?1 WHERE id = ?2').bind(iso(), p.id).run();
  }

  // 3) Dos días después de publicar (desde las 9:00): resultados, que puedes responder en el mismo chat.
  if (hora >= 9 && hora < 21) {
    const sin = await env.DB.prepare(
      "SELECT p.id, p.titulo FROM ex_pieza p LEFT JOIN ex_resultado r ON r.pieza_id = p.id WHERE p.estado = 'publicado' AND r.pieza_id IS NULL AND p.aviso_resultado IS NULL AND p.publicado <= ?1 AND p.publicado >= ?2 LIMIT 2",
    )
      .bind(sumarDias(hoy, -2), sumarDias(hoy, -10))
      .all<{ id: number; titulo: string }>();
    for (const p of sin.results) {
      const texto = botExpoListo(env)
        ? `Ya pasaron dos días desde «${p.titulo}». Responde a este mensaje con 7 números: impresiones, reacciones, comentarios, compartidos, guardados, envíos y visitas al perfil. #P${p.id}`
        : `Ya pasaron dos días desde «${p.titulo}»: anota impresiones, comentarios, guardados y envíos.`;
      if (await avisarExpo(env, { titulo: 'EXPO · resultados', texto, vista: 'resultados', tags: ['bar_chart'] })) enviados.push('resultado');
      await env.DB.prepare('UPDATE ex_pieza SET aviso_resultado = ?1 WHERE id = ?2').bind(iso(), p.id).run();
    }
  }

  // 4) Días hábiles a las 12:00: tus 3 referentes de hoy (si aún no llegas a tu meta semanal de comentarios).
  if (dia >= 1 && dia <= 5 && hora >= 12 && hora < 20 && botExpoListo(env) && !(await marcado(env, 'expo_rutina', hoy))) {
    const meta = Number((await env.DB.prepare("SELECT valor FROM ex_ajuste WHERE clave = 'meta_comentarios'").first<{ valor: string }>())?.valor) || 10;
    const hechos = (await env.DB.prepare('SELECT COUNT(*) AS n FROM ex_comentario WHERE fecha >= ?').bind(lunesDe(hoy)).first<{ n: number }>())?.n ?? 0;
    const refs = await env.DB.prepare("SELECT id, nombre, rol, enlace FROM ex_persona WHERE tipo = 'referente' ORDER BY COALESCE(ultimo_contacto, '0000'), id LIMIT 3").all<{ id: number; nombre: string; rol: string; enlace: string | null }>();
    if (hechos < meta && refs.results.length) {
      const ok = await avisarExpo(env, {
        titulo: 'EXPO · a quién comentar hoy',
        texto: `Llevas ${hechos} de ${meta} comentarios esta semana. Un comentario con criterio vale más que diez «felicitaciones»:\n${refs.results.map((r) => `• ${r.nombre}${r.rol ? ` (${r.rol})` : ''}`).join('\n')}`,
        botones: refs.results.map((r) => [...(r.enlace ? [{ text: `Ver a ${r.nombre.split(' ')[0]}`, url: r.enlace }] : []), { text: `✅ Comenté a ${r.nombre.split(' ')[0]}`, callback_data: `ex:com:${r.id}` }]),
        vista: 'semana',
      });
      if (ok) enviados.push('rutina');
    }
    await marcar(env, 'expo_rutina', hoy);
  }

  // 5) Convocatorias: 7 días y 1 día antes de la fecha límite (desde las 8:00).
  if (hora >= 8 && hora < 21) {
    const cv = await env.DB.prepare("SELECT id, nombre, fecha_limite, aviso7, aviso1 FROM ex_convocatoria WHERE estado = 'abierta' AND fecha_limite BETWEEN ?1 AND ?2")
      .bind(hoy, sumarDias(hoy, 7))
      .all<{ id: number; nombre: string; fecha_limite: string; aviso7: string | null; aviso1: string | null }>();
    for (const c of cv.results) {
      const dias = Math.round((Date.parse(c.fecha_limite) - Date.parse(hoy)) / 864e5);
      const col = dias <= 1 ? 'aviso1' : 'aviso7';
      if ((col === 'aviso1' && c.aviso1) || (col === 'aviso7' && c.aviso7)) continue;
      const cuando = dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : `en ${dias} días`;
      if (await avisarExpo(env, { titulo: 'EXPO · convocatoria', texto: `«${c.nombre}» cierra ${cuando}. Prepara tu postulación.`, vista: 'escenario', tags: ['microphone'] })) enviados.push(col);
      await env.DB.prepare(`UPDATE ex_convocatoria SET ${col} = ?1 WHERE id = ?2`).bind(iso(), c.id).run();
    }
  }

  // 6) Domingo desde las 19:00: el resumen de la semana.
  const lunes = lunesDe(hoy);
  if (dia === 0 && hora >= 19 && !(await marcado(env, 'expo_resumen', lunes))) {
    const d = await estado(env);
    if (await avisarExpo(env, { titulo: 'EXPO · tu semana', texto: textoSemana(d.semana), vista: 'semana' })) enviados.push('resumen');
    await marcar(env, 'expo_resumen', lunes);
  }
  return enviados;
}

/** Lo que hace el bot de EXPO cuando tocas un botón o le escribes. */
export function accionesExpo(env: Env): AccionesBot {
  const pieza = (id: number) => env.DB.prepare(`${SELECT_PIEZA} WHERE p.id = ?`).bind(id).first<Pieza>();
  return {
    async capturar(texto) {
      const c = await capturar(env, texto, 'telegram');
      const nombre = { pendiente: 'pendiente', logro: 'logro', pregunta: 'pregunta de un gerente', idea: 'idea' }[c.tipo];
      return `Capturado como ${nombre}: «${c.titulo}». Confírmalo en tu bandeja: ${env.APP_URL}/capturar`;
    },
    async publicar(id) {
      const p = await pieza(id);
      if (!p) return 'Esa pieza ya no existe.';
      if (p.estado !== 'publicado')
        await env.DB.prepare("UPDATE ex_pieza SET estado = 'publicado', publicado = COALESCE(publicado, ?2), publicado_ts = COALESCE(publicado_ts, ?3), actualizado = ?3 WHERE id = ?1").bind(id, hoyLima(), iso()).run();
      return `Marcado como publicado. Empieza tu hora dorada: responde cada comentario de «${p.titulo}» durante la próxima hora.`;
    },
    async otraSenal(id) {
      const p = await pieza(id);
      if (!p || p.tipo !== 'semana_ia') return 'Solo la señal de la semana puede cambiar de señal.';
      const r = await generarBorrador(env, p, { otra: true });
      if (!r.ok) return r.msg;
      const n = await pieza(id);
      if (n?.borrador) await avisarExpo(env, { titulo: `EXPO · ${n.titulo}`, texto: 'Otra señal, otro borrador:', cuerpo: n.borrador, botones: botonesPieza(n), vista: 'contenido' });
      return 'Listo, te envié el borrador con otra señal.';
    },
    async texto(id) {
      return (await pieza(id))?.borrador ?? null;
    },
    async comentar(personaId) {
      const ahora = iso();
      const hoy = hoyLima();
      const persona = personaId ? await env.DB.prepare('SELECT id, nombre FROM ex_persona WHERE id = ?').bind(personaId).first<{ id: number; nombre: string }>() : null;
      await env.DB.batch([
        env.DB.prepare('INSERT INTO ex_comentario (persona_id, nota, fecha, creado) VALUES (?,?,?,?)').bind(persona?.id ?? null, '', hoy, ahora),
        ...(persona ? [env.DB.prepare('UPDATE ex_persona SET ultimo_contacto = ?1, actualizado = ?2 WHERE id = ?3').bind(hoy, ahora, persona.id)] : []),
      ]);
      const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM ex_comentario WHERE fecha >= ?').bind(lunesDe(hoy)).first<{ n: number }>())?.n ?? 0;
      return `Anotado${persona ? ` (${persona.nombre})` : ''}. Llevas ${n} comentario${n === 1 ? '' : 's'} esta semana.`;
    },
    async resultados(id, n) {
      const p = await pieza(id);
      if (!p) return 'Esa pieza ya no existe.';
      const v = Array.from({ length: 7 }, (_, i) => (Number.isFinite(n[i]) ? n[i] : null));
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO ex_resultado (pieza_id, impresiones, reacciones, comentarios, compartidos, guardados, envios, visitas_perfil, medido) VALUES (?,?,?,?,?,?,?,?,?)
           ON CONFLICT(pieza_id) DO UPDATE SET impresiones = excluded.impresiones, reacciones = excluded.reacciones, comentarios = excluded.comentarios, compartidos = excluded.compartidos,
             guardados = excluded.guardados, envios = excluded.envios, visitas_perfil = excluded.visitas_perfil, medido = excluded.medido`,
        ).bind(id, ...v, iso()),
        env.DB.prepare("UPDATE ex_pieza SET estado = 'publicado', publicado = COALESCE(publicado, ?2), actualizado = ?3 WHERE id = ?1").bind(id, hoyLima(), iso()),
      ]);
      const inter = [v[1], v[2], v[3], v[4], v[5]].reduce<number>((a, b) => a + (b ?? 0), 0);
      const tasa = v[0] ? ` Interacción: ${((inter / v[0]) * 100).toFixed(2)} %.` : '';
      return `Resultados de «${p.titulo}» guardados (${v.filter((x) => x != null).length} de 7 cifras).${tasa}`;
    },
    async semana() {
      return textoSemana((await estado(env)).semana);
    },
  };
}
