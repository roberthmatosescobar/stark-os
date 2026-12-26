// EXPO 0.50 · el método de marca personal (PRIVADO, solo el dueño), basado en lo que hacen los programas de liderazgo
// de opinión para ejecutivos: 2 o 3 pilares con una postura propia, constancia (lunes y jueves), interacción con la red,
// historias reales como evidencia, investigación propia (Índice de Adopción de IA Empresarial), escenarios y medios, y
// resultados de negocio además de las métricas. JARVIS propone; el dueño decide, publica y envía todo él mismo.
import type { Env } from './env';
import { error } from './http/headers';
import { LIMITE_DIARIO, gemini, sumarUso, usoDelDia } from './jarvis';
import { revisarBorrador } from './ideas';
import { de, entero, fechaOk, hoyLima, iso, leerJson, lunesDe, pulir, sumarDias, t, urlOk } from './expo-util';
import { botExpoListo } from './expo-bot';

export const TIPOS_PERSONA = ['referente', 'aliado', 'periodista', 'organizador'] as const;
export const TIPOS_OPORTUNIDAD = ['conversacion', 'invitacion_charla', 'cliente', 'medio', 'otro'] as const;
export const ESTADOS_CONVOCATORIA = ['abierta', 'postulada', 'aceptada', 'rechazada', 'vencida'] as const;
export const ESTADOS_MEDIO = ['por_contactar', 'propuesta_enviada', 'aceptado', 'publicado', 'descartado'] as const;
export const ESTADOS_ENCUESTA = ['diseno', 'recoleccion', 'analisis', 'publicado'] as const;
export const TIPOS_PREGUNTA = ['escala', 'opcion', 'texto'] as const;
export const META_COMENTARIOS = 10; // por semana, ajustable
const MAX = 6000;

// ── Calidad del borrador (avisos, no bloquea) ────────────────────────────────────────────────────────────────────
const GENERICAS = [
  'en el mundo actual',
  'en la era de',
  'en un mundo cada vez más',
  'sin duda',
  'cabe destacar',
  'es importante destacar',
  'en conclusión',
  'revolucionar',
  'desbloquear',
  'sumérgete',
  'potenciar al máximo',
  'llevar al siguiente nivel',
  'panorama actual',
  'game changer',
  'no es solo',
];
export function calidadBorrador(texto: string | null): string[] {
  if (!texto?.trim()) return [];
  const avisos: string[] = [];
  const primera = texto.trim().split('\n')[0];
  if (primera.length > 160) avisos.push('La primera línea es larga: el gancho debe leerse antes de «ver más» (menos de 160 caracteres).');
  const parrafos = texto.split(/\n\s*\n/).filter((p) => p.trim() && !/^#/.test(p.trim()));
  const largos = parrafos.filter((p) => (p.match(/[.!?](\s|$)/g) ?? []).length > 3).length;
  if (largos) avisos.push(`${largos} párrafo${largos > 1 ? 's tienen' : ' tiene'} más de 3 oraciones: pártelo${largos > 1 ? 's' : ''}.`);
  const bajo = texto.toLowerCase();
  const halladas = GENERICAS.filter((g) => bajo.includes(g));
  if (halladas.length) avisos.push(`Frases que suenan a IA: «${halladas.slice(0, 3).join('», «')}».`);
  if (/[—]/.test(texto)) avisos.push('Tiene rayas largas (—).');
  if (/\p{Extended_Pictographic}/u.test(texto)) avisos.push('Tiene emojis.');
  if ((texto.match(/#\w+/g) ?? []).length > 3) avisos.push('Más de 3 hashtags.');
  return avisos;
}

// ── Índice de Adopción de IA Empresarial ─────────────────────────────────────────────────────────────────────────
export type Pregunta = { texto: string; tipo: (typeof TIPOS_PREGUNTA)[number]; dimension: string; opciones: string[] };

export function limpiarPreguntas(v: unknown): Pregunta[] | null {
  if (!Array.isArray(v) || v.length > 40) return null;
  const out: Pregunta[] = [];
  for (const p of v) {
    if (!p || typeof p !== 'object') return null;
    const o = p as Record<string, unknown>;
    const texto = t(o.texto, 300);
    const tipo = de(TIPOS_PREGUNTA, o.tipo) ?? 'escala';
    if (!texto) return null;
    const opciones = Array.isArray(o.opciones) ? o.opciones.map((x) => t(x, 120)).filter((x): x is string => !!x).slice(0, 12) : [];
    out.push({ texto, tipo, dimension: t(o.dimension, 60) || 'General', opciones: tipo === 'opcion' ? opciones : [] });
  }
  return out;
}

const escala = (v: unknown) => {
  const m = String(v ?? '').match(/[1-5]/);
  return m ? Number(m[0]) : null;
};

/** Resultados del índice: por pregunta, por dimensión y el índice general (0 a 100) con las preguntas de escala 1 a 5. */
export function analizarEncuesta(preguntas: Pregunta[], respuestas: unknown[][]) {
  const porPregunta = preguntas.map((p, i) => {
    const valores = respuestas.map((r) => r[i]).filter((x) => x != null && String(x).trim() !== '');
    if (p.tipo === 'escala') {
      const nums = valores.map(escala).filter((x): x is number => x != null);
      const promedio = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
      return {
        texto: p.texto,
        tipo: p.tipo,
        dimension: p.dimension,
        n: nums.length,
        promedio: promedio == null ? null : Number(promedio.toFixed(2)),
        puntaje: promedio == null ? null : Math.round(((promedio - 1) / 4) * 100),
        distribucion: [1, 2, 3, 4, 5].map((k) => nums.filter((x) => x === k).length),
      };
    }
    if (p.tipo === 'opcion') {
      const conteo = new Map<string, number>();
      for (const v of valores) for (const parte of String(v).split(/;\s*/)) conteo.set(parte.trim(), (conteo.get(parte.trim()) ?? 0) + 1);
      return { texto: p.texto, tipo: p.tipo, dimension: p.dimension, n: valores.length, conteo: [...conteo.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12) };
    }
    return { texto: p.texto, tipo: p.tipo, dimension: p.dimension, n: valores.length, muestras: valores.slice(-8).map((x) => String(x).slice(0, 300)) };
  });
  const conPuntaje = porPregunta.filter((p): p is (typeof porPregunta)[number] & { puntaje: number } => 'puntaje' in p && p.puntaje != null);
  const dims = [...new Set(conPuntaje.map((p) => p.dimension))].map((d) => {
    const del = conPuntaje.filter((p) => p.dimension === d);
    return { dimension: d, puntaje: Math.round(del.reduce((n, p) => n + p.puntaje, 0) / del.length) };
  });
  return {
    respuestas: respuestas.length,
    indice: conPuntaje.length ? Math.round(conPuntaje.reduce((n, p) => n + p.puntaje, 0) / conPuntaje.length) : null,
    dimensiones: dims,
    preguntas: porPregunta,
  };
}

// ── Estado ───────────────────────────────────────────────────────────────────────────────────────────────────────
export type Pilar = { id: string; nombre: string; tesis: string; orden: number };

export async function estadoMarca(env: Env, hoy: string) {
  const lunes = lunesDe(hoy);
  const [pilares, historias, personas, comentarios, oportunidades, convocatorias, medios, dictados, encuestas, ajustes] = await Promise.all([
    env.DB.prepare('SELECT id, nombre, tesis, orden FROM ex_pilar ORDER BY orden, nombre').all<Pilar>(),
    env.DB.prepare('SELECT * FROM ex_historia ORDER BY usada, COALESCE(fecha, creado) DESC LIMIT 200').all(),
    env.DB.prepare("SELECT * FROM ex_persona ORDER BY CASE tipo WHEN 'referente' THEN 0 WHEN 'aliado' THEN 1 WHEN 'organizador' THEN 2 ELSE 3 END, COALESCE(ultimo_contacto, '0000'), nombre LIMIT 300").all(),
    env.DB.prepare('SELECT * FROM ex_comentario WHERE fecha >= ?1 ORDER BY fecha DESC, id DESC LIMIT 200').bind(sumarDias(lunes, -56)).all<{ id: number; persona_id: number | null; nota: string; fecha: string }>(),
    env.DB.prepare('SELECT * FROM ex_oportunidad ORDER BY fecha DESC, id DESC LIMIT 100').all(),
    env.DB.prepare("SELECT * FROM ex_convocatoria ORDER BY CASE estado WHEN 'abierta' THEN 0 WHEN 'postulada' THEN 1 WHEN 'aceptada' THEN 2 ELSE 3 END, COALESCE(fecha_limite, '9999') LIMIT 100").all(),
    env.DB.prepare("SELECT * FROM ex_medio ORDER BY CASE estado WHEN 'aceptado' THEN 0 WHEN 'propuesta_enviada' THEN 1 WHEN 'por_contactar' THEN 2 ELSE 3 END, medio LIMIT 100").all(),
    env.DB.prepare('SELECT * FROM ex_dictado ORDER BY fecha DESC, id DESC LIMIT 100').all(),
    env.DB.prepare('SELECT * FROM ex_encuesta ORDER BY creado DESC LIMIT 5').all<{ id: string; nombre: string; estado: string; preguntas: string; formulario: string | null }>(),
    env.DB.prepare('SELECT clave, valor FROM ex_ajuste').all<{ clave: string; valor: string }>(),
  ]);
  const ajuste = Object.fromEntries(ajustes.results.map((a) => [a.clave, a.valor]));
  const indices = await Promise.all(
    encuestas.results.map(async (e) => {
      const preguntas = (leerJson<Pregunta[]>(e.preguntas) ?? []) as Pregunta[];
      const resp = await env.DB.prepare('SELECT datos FROM ex_respuesta WHERE encuesta_id = ?').bind(e.id).all<{ datos: string }>();
      const filas = resp.results.map((r) => leerJson<unknown[]>(r.datos) ?? []);
      return { ...e, preguntas, resultados: analizarEncuesta(preguntas, filas), enlace: `${env.APP_URL}/indice?e=${e.id}` };
    }),
  );
  const metaComentarios = Number(ajuste.meta_comentarios) || META_COMENTARIOS;
  return {
    pilares: pilares.results,
    historias: historias.results,
    personas: personas.results,
    comentarios: comentarios.results,
    comentarios_semana: comentarios.results.filter((c) => c.fecha >= lunes).length,
    meta_comentarios: metaComentarios,
    oportunidades: oportunidades.results,
    convocatorias: convocatorias.results,
    medios: medios.results,
    dictados: dictados.results,
    encuestas: indices,
    perfil: {
      datos: ajuste.perfil_datos ?? '',
      titular: ajuste.perfil_titular ?? '',
      propuesta: leerJson<{ titulares: string[]; acerca: string; destacados: string[] }>(ajuste.perfil_propuesta ?? '') ?? null,
    },
    ficha: ajuste.ficha_speaker ?? '',
    newsletter: ajuste.newsletter_nombre ?? '',
    serie: ajuste.serie_semanal ?? '',
    indice_autor: ajuste.indice_autor ?? '',
    bot: botExpoListo(env),
  };
}

// ── Prompts ──────────────────────────────────────────────────────────────────────────────────────────────────────
const ESTILO = 'Español de Perú, sin emojis, sin rayas largas, sin negritas. Nunca menciones a CADE, Gurú Motivación ni Jinmy Espinoza. No inventes cifras, nombres ni fechas.';
const listaPilares = (p: Pilar[]) => (p.length ? p.map((x) => `- ${x.nombre}${x.tesis ? `: ${x.tesis}` : ''}`).join('\n') : '- IA aplicada a los negocios');

export function promptEncuesta(pilares: Pilar[]) {
  return `STARK-EXPO-ENCUESTA
Diseña el cuestionario del «Índice de Adopción de IA Empresarial», una encuesta anual a gerentes y directivos de empresas en el Perú, que publicará un ejecutivo que se especializa en IA aplicada a los negocios. Sus temas:
${listaPilares(pilares)}
Entre 14 y 18 preguntas, que se respondan en menos de 6 minutos:
- 4 preguntas de perfil (tipo "opcion"): sector, tamaño de la empresa por número de trabajadores, cargo del encuestado y región.
- 10 a 12 afirmaciones de escala 1 a 5 (tipo "escala", 1 = totalmente en desacuerdo, 5 = totalmente de acuerdo), repartidas en estas dimensiones: Estrategia, Uso actual, Datos, Talento, Gobernanza y Resultados.
- 1 o 2 preguntas abiertas (tipo "texto"), por ejemplo la principal barrera.
Redacción neutral, sin sesgar la respuesta. ${ESTILO}
Responde solo JSON: {"preguntas":[{"texto":"…","tipo":"opcion|escala|texto","dimension":"Perfil|Estrategia|…","opciones":["…"]}]}`;
}

export function promptPerfil(pilares: Pilar[], datos: string, titular: string) {
  return `STARK-EXPO-PERFIL
Propón mejoras para el perfil de LinkedIn de un ejecutivo peruano que quiere ser referente en IA aplicada a los negocios.
Sus pilares:
${listaPilares(pilares)}
Titular actual: ${titular || '(no indicado)'}
DATOS REALES DEL AUTOR (usa solo esto, no agregues cargos, logros ni cifras que no estén aquí):
${datos}
Entrega: 3 opciones de titular (máximo 220 caracteres cada una, que digan a quién ayuda y en qué, sin palabras vacías como "apasionado"), un "Acerca de" en primera persona de 180 a 260 palabras que cierre con a qué invita al lector, y 3 ideas de contenido para la sección Destacados.
${ESTILO}
Responde solo JSON: {"titulares":["…","…","…"],"acerca":"…","destacados":["…","…","…"]}`;
}

export function promptCarrusel(titulo: string, texto: string) {
  return `STARK-EXPO-CARRUSEL
Convierte este post de LinkedIn en un carrusel de 6 a 8 diapositivas.
La diapositiva 1 debe entregar ya la idea más valiosa (no un título genérico ni "desliza"). Cada diapositiva: un título de máximo 8 palabras y un texto de máximo 35 palabras. La última cierra con la postura del autor y una pregunta.
Usa solo lo que dice el post: no agregues cifras, nombres ni fechas. ${ESTILO}
Título: ${titulo}
POST:
${texto}
Responde solo JSON: {"diapositivas":[{"titulo":"…","texto":"…"}]}`;
}

export function promptMedio(medio: string, seccion: string, tema: string, pilares: Pilar[], indice: string) {
  return `STARK-EXPO-MEDIO
Redacta un correo breve (máximo 170 palabras) de un ejecutivo peruano especializado en IA aplicada a los negocios, proponiendo una columna de opinión a ${medio}${seccion ? `, sección ${seccion}` : ''}.
Tema propuesto: ${tema || 'elige el más oportuno de sus pilares'}
Sus pilares:
${listaPilares(pilares)}
${indice ? `Dato propio que puede ofrecer (resultados de su encuesta, úsalo tal cual): ${indice}` : 'No tiene aún datos propios publicados: no menciones encuestas ni cifras.'}
Incluye: asunto, por qué el tema importa ahora a los lectores de ese medio, el ángulo distinto que aporta y una propuesta concreta: una columna de unas 700 palabras que puede entregar en 7 días. Sin halagos exagerados. ${ESTILO}
Devuelve solo el texto del correo, empezando por "Asunto:".`;
}

export function promptFicha(charlas: string, dictados: string, testimonios: string, pilares: Pilar[]) {
  return `STARK-EXPO-FICHA
Escribe la ficha de speaker (one sheet) de un ejecutivo peruano especializado en IA aplicada a los negocios, para enviar a organizadores de eventos.
Secciones: una frase de presentación, a quién le habla, 1 a 3 charlas (título, de qué trata en 2 líneas y qué se lleva el público), dónde ha hablado y qué dijeron de él, y formatos disponibles (duraciones).
Sus pilares:
${listaPilares(pilares)}
CHARLAS: ${charlas}
DÓNDE HA HABLADO: ${dictados || '(aún ninguna)'}
TESTIMONIOS (cítalos tal cual, con su autor): ${testimonios || '(aún ninguno)'}
Usa solo estos datos. ${ESTILO}
Devuelve solo el texto de la ficha.`;
}

async function llamarJarvis(env: Env, prompt: string, opciones: { json?: boolean; max?: number }) {
  if ((await usoDelDia(env)) >= LIMITE_DIARIO) return { ok: false as const, res: error(429, 'limite', 'private', 'JARVIS llegó a su límite de hoy. Inténtalo mañana.') };
  const r = await gemini(env, prompt, opciones);
  await sumarUso(env);
  if (!r.ok) return { ok: false as const, res: error(503, r.motivo, 'private', 'JARVIS no pudo responder ahora. Inténtalo más tarde.') };
  return { ok: true as const, texto: r.respuesta };
}
const prohibida = (s: string) => /\bcade\b|gur[uú]\s+(motivaci[oó]n|empresarial)|jinmy\s+espinoza/i.test(s);
const guardarAjuste = (env: Env, clave: string, valor: string) =>
  env.DB.prepare('INSERT INTO ex_ajuste (clave, valor, actualizado) VALUES (?1, ?2, ?3) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado').bind(clave, valor, iso()).run();

/** Resumen del último índice para ofrecerlo a medios (solo si ya tiene respuestas). */
async function resumenIndice(env: Env) {
  const e = await env.DB.prepare("SELECT id, nombre, preguntas FROM ex_encuesta WHERE estado IN ('analisis', 'publicado') ORDER BY creado DESC LIMIT 1").first<{ id: string; nombre: string; preguntas: string }>();
  if (!e) return '';
  const resp = await env.DB.prepare('SELECT datos FROM ex_respuesta WHERE encuesta_id = ?').bind(e.id).all<{ datos: string }>();
  const r = analizarEncuesta(leerJson<Pregunta[]>(e.preguntas) ?? [], resp.results.map((x) => leerJson<unknown[]>(x.datos) ?? []));
  if (!r.respuestas || r.indice == null) return '';
  return `${e.nombre}: ${r.respuestas} respuestas, índice general ${r.indice} de 100; ${r.dimensiones.map((d) => `${d.dimension} ${d.puntaje}`).join(', ')}.`;
}

/** JARVIS propone el cuestionario; devuelve un error (Response) o null si salió bien. */
async function proponerEncuesta(env: Env, id: string): Promise<Response | null> {
  const pilares = (await env.DB.prepare('SELECT id, nombre, tesis, orden FROM ex_pilar ORDER BY orden').all<Pilar>()).results;
  const r = await llamarJarvis(env, promptEncuesta(pilares), { json: true, max: 2500 });
  if (!r.ok) return r.res;
  const preguntas = limpiarPreguntas(leerJson<{ preguntas?: unknown }>(r.texto)?.preguntas);
  if (!preguntas?.length || prohibida(JSON.stringify(preguntas))) return error(422, 'encuesta', 'private', 'JARVIS no devolvió un cuestionario válido: inténtalo de nuevo.');
  await env.DB.prepare('UPDATE ex_encuesta SET preguntas = ?1, actualizado = ?2 WHERE id = ?3').bind(JSON.stringify(preguntas.map((p) => ({ ...p, texto: pulir(p.texto) }))), iso(), id).run();
  return null;
}

// ── Rutas ────────────────────────────────────────────────────────────────────────────────────────────────────────
type Ok = () => Promise<Response>;
type Cuerpo = () => Promise<Record<string, unknown>>;

export async function rutasMarca(request: Request, env: Env, path: string, ok: Ok, cuerpo: Cuerpo): Promise<Response | null> {
  const m = request.method;
  const mal = (msg: string) => error(400, 'invalido', 'private', msg);
  const id = (re: RegExp) => path.match(re)?.[1];
  const ahora = iso();
  const hoy = hoyLima();

  // Pilares (2 o 3 temas con su tesis).
  if (path === '/api/private/expo/pilar' && m === 'POST') {
    const b = await cuerpo();
    const nombre = t(b.nombre, 80);
    if (!nombre) return mal('Escribe el nombre del pilar.');
    const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM ex_pilar').first<{ n: number }>())?.n ?? 0;
    if (n >= 5) return mal('Máximo 5 pilares: los referentes trabajan 2 o 3.');
    const slug = nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || `pilar-${Date.now()}`;
    await env.DB.prepare('INSERT OR IGNORE INTO ex_pilar (id, nombre, tesis, orden, creado, actualizado) VALUES (?,?,?,?,?,?)').bind(slug, nombre, t(b.tesis, 400) ?? '', n, ahora, ahora).run();
    return ok();
  }
  const pi = id(/^\/api\/private\/expo\/pilar\/([a-z0-9-]{1,60})$/);
  if (pi) {
    const p = await env.DB.prepare('SELECT * FROM ex_pilar WHERE id = ?').bind(pi).first<Pilar>();
    if (!p) return error(404, 'pilar', 'private', 'Ese pilar ya no existe.');
    if (m === 'PATCH') {
      const b = await cuerpo();
      await env.DB.prepare('UPDATE ex_pilar SET nombre = ?1, tesis = ?2, actualizado = ?3 WHERE id = ?4').bind(t(b.nombre, 80) || p.nombre, 'tesis' in b ? (t(b.tesis, 400) ?? '') : p.tesis, ahora, pi).run();
      return ok();
    }
    if (m === 'DELETE') {
      await env.DB.batch([env.DB.prepare('UPDATE ex_pieza SET pilar = NULL WHERE pilar = ?').bind(pi), env.DB.prepare('UPDATE ex_historia SET pilar = NULL WHERE pilar = ?').bind(pi), env.DB.prepare('DELETE FROM ex_pilar WHERE id = ?').bind(pi)]);
      return ok();
    }
  }

  // Banco de historias.
  if (path === '/api/private/expo/historia' && m === 'POST') {
    const b = await cuerpo();
    const titulo = t(b.titulo, 200);
    if (!titulo) return mal('Ponle un título a la historia.');
    await env.DB.prepare('INSERT INTO ex_historia (titulo, que_paso, aprendizaje, pilar, fecha, creado, actualizado) VALUES (?,?,?,?,?,?,?)')
      .bind(titulo, t(b.que_paso, 3000) ?? '', t(b.aprendizaje, 1500) ?? '', t(b.pilar, 60) || null, fechaOk(b.fecha), ahora, ahora)
      .run();
    return ok();
  }
  const hi = id(/^\/api\/private\/expo\/historia\/(\d{1,9})$/);
  if (hi) {
    const h = await env.DB.prepare('SELECT * FROM ex_historia WHERE id = ?').bind(Number(hi)).first<Record<string, unknown>>();
    if (!h) return error(404, 'historia', 'private', 'Esa historia ya no existe.');
    if (m === 'PATCH') {
      const b = await cuerpo();
      await env.DB.prepare('UPDATE ex_historia SET titulo = ?1, que_paso = ?2, aprendizaje = ?3, pilar = ?4, fecha = ?5, usada = ?6, actualizado = ?7 WHERE id = ?8')
        .bind(
          t(b.titulo, 200) || h.titulo,
          'que_paso' in b ? (t(b.que_paso, 3000) ?? '') : h.que_paso,
          'aprendizaje' in b ? (t(b.aprendizaje, 1500) ?? '') : h.aprendizaje,
          'pilar' in b ? t(b.pilar, 60) || null : h.pilar,
          'fecha' in b ? fechaOk(b.fecha) : h.fecha,
          'usada' in b ? (b.usada ? 1 : 0) : h.usada,
          ahora,
          Number(hi),
        )
        .run();
      return ok();
    }
    if (m === 'DELETE') {
      await env.DB.prepare('DELETE FROM ex_historia WHERE id = ?').bind(Number(hi)).run();
      return ok();
    }
  }

  // Red: referentes (para comentar), aliados (difusión), periodistas y organizadores.
  if (path === '/api/private/expo/persona' && m === 'POST') {
    const b = await cuerpo();
    const nombre = t(b.nombre, 120);
    if (!nombre) return mal('Escribe el nombre.');
    const enlace = 'enlace' in b && b.enlace ? urlOk(b.enlace) : null;
    if (b.enlace && !enlace) return mal('El enlace debe empezar con https://');
    await env.DB.prepare('INSERT INTO ex_persona (nombre, rol, tipo, enlace, nota, creado, actualizado) VALUES (?,?,?,?,?,?,?)')
      .bind(nombre, t(b.rol, 200) ?? '', de(TIPOS_PERSONA, b.tipo) ?? 'referente', enlace, t(b.nota, 1000) ?? '', ahora, ahora)
      .run();
    return ok();
  }
  const pe = path.match(/^\/api\/private\/expo\/persona\/(\d{1,9})(\/comentario)?$/);
  if (pe) {
    const p = await env.DB.prepare('SELECT * FROM ex_persona WHERE id = ?').bind(Number(pe[1])).first<Record<string, unknown>>();
    if (!p) return error(404, 'persona', 'private', 'Esa persona ya no está en tu red.');
    if (pe[2] && m === 'POST') {
      const b = await cuerpo();
      const fecha = fechaOk(b.fecha) ?? hoy;
      await env.DB.batch([
        env.DB.prepare('INSERT INTO ex_comentario (persona_id, nota, fecha, creado) VALUES (?,?,?,?)').bind(p.id, t(b.nota, 500) ?? '', fecha, ahora),
        env.DB.prepare('UPDATE ex_persona SET ultimo_contacto = MAX(COALESCE(ultimo_contacto, ?1), ?1), actualizado = ?2 WHERE id = ?3').bind(fecha, ahora, p.id),
      ]);
      return ok();
    }
    if (!pe[2] && m === 'PATCH') {
      const b = await cuerpo();
      const enlace = 'enlace' in b ? (b.enlace ? urlOk(b.enlace) : null) : p.enlace;
      if ('enlace' in b && b.enlace && !enlace) return mal('El enlace debe empezar con https://');
      await env.DB.prepare('UPDATE ex_persona SET nombre = ?1, rol = ?2, tipo = ?3, enlace = ?4, nota = ?5, actualizado = ?6 WHERE id = ?7')
        .bind(t(b.nombre, 120) || p.nombre, 'rol' in b ? (t(b.rol, 200) ?? '') : p.rol, de(TIPOS_PERSONA, b.tipo) ?? p.tipo, enlace, 'nota' in b ? (t(b.nota, 1000) ?? '') : p.nota, ahora, p.id)
        .run();
      return ok();
    }
    if (!pe[2] && m === 'DELETE') {
      await env.DB.batch([env.DB.prepare('UPDATE ex_comentario SET persona_id = NULL WHERE persona_id = ?').bind(p.id), env.DB.prepare('DELETE FROM ex_persona WHERE id = ?').bind(p.id)]);
      return ok();
    }
  }
  // Comentario sin persona de la lista (también cuenta para la meta semanal).
  if (path === '/api/private/expo/comentario' && m === 'POST') {
    const b = await cuerpo();
    await env.DB.prepare('INSERT INTO ex_comentario (persona_id, nota, fecha, creado) VALUES (NULL,?,?,?)').bind(t(b.nota, 500) ?? '', fechaOk(b.fecha) ?? hoy, ahora).run();
    return ok();
  }
  const co = id(/^\/api\/private\/expo\/comentario\/(\d{1,9})$/);
  if (co && m === 'DELETE') {
    await env.DB.prepare('DELETE FROM ex_comentario WHERE id = ?').bind(Number(co)).run();
    return ok();
  }
  const AJUSTES: Record<string, [string, number]> = { newsletter: ['newsletter_nombre', 80], serie: ['serie_semanal', 80], 'indice-autor': ['indice_autor', 160], 'indice-intro': ['indice_intro', 800] };
  const aj = path.match(/^\/api\/private\/expo\/ajuste\/(newsletter|serie|indice-autor|indice-intro)$/);
  if (aj && m === 'PUT') {
    const [clave, max] = AJUSTES[aj[1]];
    await guardarAjuste(env, clave, t((await cuerpo()).valor, max) ?? '');
    return ok();
  }
  if (path === '/api/private/expo/ajuste/meta-comentarios' && m === 'PUT') {
    const v = entero((await cuerpo()).valor, 200);
    if (!v) return mal('Indica cuántos comentarios por semana.');
    await guardarAjuste(env, 'meta_comentarios', String(v));
    return ok();
  }

  // Resultados de negocio (lo que de verdad importa además de las métricas).
  if (path === '/api/private/expo/oportunidad' && m === 'POST') {
    const b = await cuerpo();
    const descripcion = t(b.descripcion, 500);
    if (!descripcion) return mal('Describe la oportunidad.');
    const pieza = entero(b.pieza_id, 1e9);
    await env.DB.prepare('INSERT INTO ex_oportunidad (tipo, descripcion, pieza_id, fecha, creado) VALUES (?,?,?,?,?)')
      .bind(de(TIPOS_OPORTUNIDAD, b.tipo) ?? 'otro', descripcion, pieza || null, fechaOk(b.fecha) ?? hoy, ahora)
      .run();
    return ok();
  }
  const op = id(/^\/api\/private\/expo\/oportunidad\/(\d{1,9})$/);
  if (op && m === 'DELETE') {
    await env.DB.prepare('DELETE FROM ex_oportunidad WHERE id = ?').bind(Number(op)).run();
    return ok();
  }

  // Convocatorias para hablar (con aviso 7 días y 1 día antes del cierre).
  if (path === '/api/private/expo/convocatoria' && m === 'POST') {
    const b = await cuerpo();
    const nombre = t(b.nombre, 160);
    if (!nombre) return mal('Escribe el nombre de la convocatoria o evento.');
    const enlace = b.enlace ? urlOk(b.enlace) : null;
    if (b.enlace && !enlace) return mal('El enlace debe empezar con https://');
    await env.DB.prepare('INSERT INTO ex_convocatoria (nombre, organizador, fecha_limite, fecha_evento, enlace, nota, creado, actualizado) VALUES (?,?,?,?,?,?,?,?)')
      .bind(nombre, t(b.organizador, 160) ?? '', fechaOk(b.fecha_limite), fechaOk(b.fecha_evento), enlace, t(b.nota, 1000) ?? '', ahora, ahora)
      .run();
    return ok();
  }
  const cv = id(/^\/api\/private\/expo\/convocatoria\/(\d{1,9})$/);
  if (cv) {
    const c = await env.DB.prepare('SELECT * FROM ex_convocatoria WHERE id = ?').bind(Number(cv)).first<Record<string, unknown>>();
    if (!c) return error(404, 'convocatoria', 'private', 'Esa convocatoria ya no existe.');
    if (m === 'PATCH') {
      const b = await cuerpo();
      const enlace = 'enlace' in b ? (b.enlace ? urlOk(b.enlace) : null) : c.enlace;
      if ('enlace' in b && b.enlace && !enlace) return mal('El enlace debe empezar con https://');
      const limite = 'fecha_limite' in b ? fechaOk(b.fecha_limite) : c.fecha_limite;
      await env.DB.prepare(
        'UPDATE ex_convocatoria SET nombre = ?1, organizador = ?2, fecha_limite = ?3, fecha_evento = ?4, enlace = ?5, estado = ?6, nota = ?7, aviso7 = CASE WHEN ?3 IS NOT fecha_limite THEN NULL ELSE aviso7 END, aviso1 = CASE WHEN ?3 IS NOT fecha_limite THEN NULL ELSE aviso1 END, actualizado = ?8 WHERE id = ?9',
      )
        .bind(
          t(b.nombre, 160) || c.nombre,
          'organizador' in b ? (t(b.organizador, 160) ?? '') : c.organizador,
          limite,
          'fecha_evento' in b ? fechaOk(b.fecha_evento) : c.fecha_evento,
          enlace,
          de(ESTADOS_CONVOCATORIA, b.estado) ?? c.estado,
          'nota' in b ? (t(b.nota, 1000) ?? '') : c.nota,
          ahora,
          c.id,
        )
        .run();
      return ok();
    }
    if (m === 'DELETE') {
      await env.DB.prepare('DELETE FROM ex_convocatoria WHERE id = ?').bind(c.id).run();
      return ok();
    }
  }

  // Medios: columnas de opinión (JARVIS redacta la propuesta; la envía él).
  if (path === '/api/private/expo/medio' && m === 'POST') {
    const b = await cuerpo();
    const medio = t(b.medio, 120);
    if (!medio) return mal('Escribe el medio.');
    await env.DB.prepare('INSERT INTO ex_medio (medio, contacto, seccion, tema, fecha, creado, actualizado) VALUES (?,?,?,?,?,?,?)')
      .bind(medio, t(b.contacto, 200) ?? '', t(b.seccion, 120) ?? '', t(b.tema, 300) ?? '', fechaOk(b.fecha), ahora, ahora)
      .run();
    return ok();
  }
  const me = path.match(/^\/api\/private\/expo\/medio\/(\d{1,9})(\/propuesta)?$/);
  if (me) {
    const d = await env.DB.prepare('SELECT * FROM ex_medio WHERE id = ?').bind(Number(me[1])).first<{ id: number; medio: string; contacto: string; seccion: string; estado: string; tema: string; propuesta: string | null; fecha: string | null }>();
    if (!d) return error(404, 'medio', 'private', 'Ese medio ya no está en tu lista.');
    if (me[2] && m === 'POST') {
      const pilares = (await env.DB.prepare('SELECT id, nombre, tesis, orden FROM ex_pilar ORDER BY orden').all<Pilar>()).results;
      const indice = await resumenIndice(env);
      const r = await llamarJarvis(env, promptMedio(d.medio, d.seccion, d.tema, pilares, indice), { max: 900 });
      if (!r.ok) return r.res;
      const texto = pulir(r.texto).slice(0, MAX);
      const rev = revisarBorrador(texto, `${indice}\n${d.tema}\n${d.medio} ${d.seccion}\n700 7`);
      if (!rev.ok || prohibida(texto)) return error(422, 'propuesta', 'private', 'La propuesta incluía datos que no son tuyos o una marca que no nombras: inténtalo de nuevo.');
      await env.DB.prepare('UPDATE ex_medio SET propuesta = ?1, actualizado = ?2 WHERE id = ?3').bind(rev.texto, ahora, d.id).run();
      return ok();
    }
    if (!me[2] && m === 'PATCH') {
      const b = await cuerpo();
      await env.DB.prepare('UPDATE ex_medio SET medio = ?1, contacto = ?2, seccion = ?3, estado = ?4, tema = ?5, propuesta = ?6, fecha = ?7, actualizado = ?8 WHERE id = ?9')
        .bind(
          t(b.medio, 120) || d.medio,
          'contacto' in b ? (t(b.contacto, 200) ?? '') : d.contacto,
          'seccion' in b ? (t(b.seccion, 120) ?? '') : d.seccion,
          de(ESTADOS_MEDIO, b.estado) ?? d.estado,
          'tema' in b ? (t(b.tema, 300) ?? '') : d.tema,
          'propuesta' in b ? t(b.propuesta, MAX) || null : d.propuesta,
          'fecha' in b ? fechaOk(b.fecha) : d.fecha,
          ahora,
          d.id,
        )
        .run();
      return ok();
    }
    if (!me[2] && m === 'DELETE') {
      await env.DB.prepare('DELETE FROM ex_medio WHERE id = ?').bind(d.id).run();
      return ok();
    }
  }

  // Dictados: cada vez que da una charla (lugar, asistentes, testimonio y grabación).
  if (path === '/api/private/expo/dictado' && m === 'POST') {
    const b = await cuerpo();
    const charla = t(b.charla_id, 60);
    const lugar = t(b.lugar, 160);
    if (!charla || !(await env.DB.prepare('SELECT 1 FROM ex_charla WHERE id = ?').bind(charla).first())) return mal('Elige la charla.');
    if (!lugar) return mal('Indica dónde la diste.');
    const asistentes = entero(b.asistentes, 100000);
    if (asistentes === undefined) return mal('Los asistentes deben ser un número entero.');
    const grabacion = b.grabacion ? urlOk(b.grabacion) : null;
    if (b.grabacion && !grabacion) return mal('El enlace de la grabación debe empezar con https://');
    await env.DB.batch([
      env.DB.prepare('INSERT INTO ex_dictado (charla_id, fecha, lugar, asistentes, testimonio, testimonio_autor, grabacion, nota, creado) VALUES (?,?,?,?,?,?,?,?,?)').bind(
        charla,
        fechaOk(b.fecha) ?? hoy,
        lugar,
        asistentes,
        t(b.testimonio, 1000) ?? '',
        t(b.testimonio_autor, 160) ?? '',
        grabacion,
        t(b.nota, 1500) ?? '',
        ahora,
      ),
      env.DB.prepare("UPDATE ex_charla SET estado = 'dictada', actualizado = ?2 WHERE id = ?1").bind(charla, ahora),
    ]);
    return ok();
  }
  const di = path.match(/^\/api\/private\/expo\/dictado\/(\d{1,9})(\/piezas)?$/);
  if (di) {
    const d = await env.DB.prepare('SELECT d.*, c.titulo FROM ex_dictado d JOIN ex_charla c ON c.id = d.charla_id WHERE d.id = ?').bind(Number(di[1])).first<{ id: number; charla_id: string; lugar: string; titulo: string; fecha: string }>();
    if (!d) return error(404, 'dictado', 'private', 'Ese registro ya no existe.');
    if (di[2] && m === 'POST') {
      // Cada charla se vuelve contenido: tres posts que nacen de ella (los redacta JARVIS con la estructura, el guion y lo que anotó).
      const ideas = [
        [`Lo que aprendí dando «${d.titulo}» en ${d.lugar}`, 'Qué funcionó, qué me sorprendió del público y qué cambiaría.'],
        [`La pregunta que más me hicieron en ${d.lugar}`, 'La pregunta del público que más se repitió y mi respuesta.'],
        [`La idea central de «${d.titulo}»`, 'La idea que quiero que se lleven los líderes, en mis palabras.'],
      ];
      await env.DB.batch(
        ideas.map(([titulo, nota], i) =>
          env.DB.prepare("INSERT INTO ex_pieza (tipo, titulo, fecha, origen_tipo, origen_id, nota, creado, actualizado) VALUES ('post', ?1, ?2, 'charla', ?3, ?4, ?5, ?5)").bind(
            titulo.slice(0, 200),
            sumarDias(hoy, 2 + i * 7),
            `${d.charla_id}:${d.id}`,
            nota,
            ahora,
          ),
        ),
      );
      return ok();
    }
    if (!di[2] && m === 'DELETE') {
      await env.DB.prepare('DELETE FROM ex_dictado WHERE id = ?').bind(d.id).run();
      return ok();
    }
  }
  // Ficha de speaker con datos reales (charlas, dónde habló y testimonios).
  if (path === '/api/private/expo/ficha' && m === 'POST') {
    const [charlas, dictados, pilares] = await Promise.all([
      env.DB.prepare('SELECT titulo, objetivo, publico, duracion, versiones FROM ex_charla ORDER BY creado').all<{ titulo: string; objetivo: string; publico: string; duracion: number; versiones: string | null }>(),
      env.DB.prepare('SELECT d.*, c.titulo FROM ex_dictado d JOIN ex_charla c ON c.id = d.charla_id ORDER BY d.fecha DESC LIMIT 30').all<{ lugar: string; fecha: string; asistentes: number | null; testimonio: string; testimonio_autor: string; titulo: string }>(),
      env.DB.prepare('SELECT id, nombre, tesis, orden FROM ex_pilar ORDER BY orden').all<Pilar>(),
    ]);
    if (!charlas.results.length) return mal('Primero registra tu charla.');
    const txtCharlas = charlas.results
      .map((c) => `${c.titulo} (${[c.duracion, ...Object.keys(leerJson<Record<string, string>>(c.versiones ?? '') ?? {}).map(Number)].filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b).join(', ')} min). Objetivo: ${c.objetivo}. Público: ${c.publico}.`)
      .join('\n');
    const txtDictados = dictados.results.map((d) => `${d.titulo} en ${d.lugar}, ${d.fecha}${d.asistentes ? `, ${d.asistentes} asistentes` : ''}`).join('\n');
    const txtTest = dictados.results.filter((d) => d.testimonio).map((d) => `«${d.testimonio}» (${d.testimonio_autor || 'asistente'})`).join('\n');
    const r = await llamarJarvis(env, promptFicha(txtCharlas, txtDictados, txtTest, pilares.results), { max: 1300 });
    if (!r.ok) return r.res;
    const texto = pulir(r.texto).slice(0, MAX);
    const rev = revisarBorrador(texto, `${txtCharlas}\n${txtDictados}\n${txtTest}`);
    if (!rev.ok || prohibida(texto)) return error(422, 'ficha', 'private', 'La ficha incluía datos que no registraste: inténtalo de nuevo.');
    await guardarAjuste(env, 'ficha_speaker', rev.texto);
    return ok();
  }
  if (path === '/api/private/expo/ficha' && m === 'PUT') {
    await guardarAjuste(env, 'ficha_speaker', t((await cuerpo()).texto, MAX) ?? '');
    return ok();
  }

  // Perfil de LinkedIn alineado a los pilares.
  if (path === '/api/private/expo/perfil' && m === 'PUT') {
    const b = await cuerpo();
    await env.DB.batch([
      env.DB.prepare('INSERT INTO ex_ajuste (clave, valor, actualizado) VALUES (?1, ?2, ?3) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado').bind('perfil_datos', t(b.datos, 4000) ?? '', ahora),
      env.DB.prepare('INSERT INTO ex_ajuste (clave, valor, actualizado) VALUES (?1, ?2, ?3) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado').bind('perfil_titular', t(b.titular, 300) ?? '', ahora),
    ]);
    return ok();
  }
  if (path === '/api/private/expo/perfil/proponer' && m === 'POST') {
    const [datos, titular, pilares] = await Promise.all([
      env.DB.prepare("SELECT valor FROM ex_ajuste WHERE clave = 'perfil_datos'").first<{ valor: string }>(),
      env.DB.prepare("SELECT valor FROM ex_ajuste WHERE clave = 'perfil_titular'").first<{ valor: string }>(),
      env.DB.prepare('SELECT id, nombre, tesis, orden FROM ex_pilar ORDER BY orden').all<Pilar>(),
    ]);
    if (!datos?.valor?.trim()) return mal('Escribe primero tus datos reales (cargos, logros, lo que haces) para que JARVIS no invente nada.');
    const r = await llamarJarvis(env, promptPerfil(pilares.results, datos.valor, titular?.valor ?? ''), { json: true, max: 1500 });
    if (!r.ok) return r.res;
    const p = leerJson<{ titulares?: unknown; acerca?: unknown; destacados?: unknown }>(r.texto);
    const titulares = Array.isArray(p?.titulares) ? p.titulares.map((x) => pulir(String(x)).slice(0, 220)).slice(0, 3) : [];
    const acerca = typeof p?.acerca === 'string' ? pulir(p.acerca).slice(0, 2600) : '';
    const destacados = Array.isArray(p?.destacados) ? p.destacados.map((x) => pulir(String(x)).slice(0, 300)).slice(0, 3) : [];
    if (!titulares.length || !acerca) return error(422, 'perfil', 'private', 'JARVIS no devolvió una propuesta completa: inténtalo de nuevo.');
    const todo = [...titulares, acerca, ...destacados].join('\n');
    const rev = revisarBorrador(todo, `${datos.valor}\n${titular?.valor ?? ''}\n${pilares.results.map((x) => `${x.nombre} ${x.tesis}`).join('\n')}`);
    if (!rev.ok || prohibida(todo)) return error(422, 'perfil', 'private', `La propuesta incluía cifras que no están en tus datos${rev.inventadas.length ? ` (${rev.inventadas.slice(0, 3).join(', ')})` : ''}: inténtalo de nuevo.`);
    await guardarAjuste(env, 'perfil_propuesta', JSON.stringify({ titulares, acerca, destacados }));
    return ok();
  }

  // Índice de Adopción de IA Empresarial.
  if (path === '/api/private/expo/encuesta' && m === 'POST') {
    const anio = hoy.slice(0, 4);
    const sigue = Number(hoy.slice(5, 7)) >= 10 ? String(Number(anio) + 1) : anio;
    const idE = `indice-${sigue}`;
    await env.DB.prepare('INSERT OR IGNORE INTO ex_encuesta (id, nombre, creado, actualizado) VALUES (?,?,?,?)').bind(idE, `Índice de Adopción de IA Empresarial ${sigue}`, ahora, ahora).run();
    // Un solo toque: si aún no tiene preguntas, JARVIS propone el cuestionario de inmediato.
    const vacia = await env.DB.prepare("SELECT 1 FROM ex_encuesta WHERE id = ? AND preguntas = '[]'").bind(idE).first();
    if (vacia) {
      const r = await proponerEncuesta(env, idE);
      if (r) return r;
    }
    return ok();
  }
  const en = path.match(/^\/api\/private\/expo\/encuesta\/(indice-\d{4})(\/proponer|\/respuestas)?$/);
  if (en) {
    const e = await env.DB.prepare('SELECT * FROM ex_encuesta WHERE id = ?').bind(en[1]).first<{ id: string; nombre: string; estado: string; preguntas: string; formulario: string | null }>();
    if (!e) return error(404, 'encuesta', 'private', 'Esa encuesta no existe.');
    if (en[2] === '/proponer' && m === 'POST') return (await proponerEncuesta(env, e.id)) ?? ok();
    if (en[2] === '/respuestas' && m === 'POST') {
      // Respuestas exportadas del formulario (Google Forms o Microsoft Forms, como CSV): una fila por persona.
      const b = await cuerpo();
      const preguntas = leerJson<Pregunta[]>(e.preguntas) ?? [];
      if (!preguntas.length) return mal('Primero define las preguntas de la encuesta.');
      const encabezados = Array.isArray(b.encabezados) ? b.encabezados.map((x) => String(x ?? '')) : [];
      const filas = Array.isArray(b.filas) ? (b.filas as unknown[]).filter(Array.isArray).slice(0, 3000) as unknown[][] : [];
      if (!filas.length) return mal('El archivo no tiene respuestas.');
      const salto = /marca temporal|timestamp|hora de (inicio|finalizaci)|^id$/i.test(encabezados[0] ?? '') ? 1 : 0;
      const columnas = encabezados.length || (filas[0]?.length ?? 0);
      if (columnas - salto < preguntas.length) return mal(`El archivo tiene ${columnas - salto} columnas de respuestas y tu encuesta ${preguntas.length} preguntas: revisa que sea el mismo cuestionario.`);
      const limpias = filas.map((f) => preguntas.map((_, i) => String(f[i + salto] ?? '').slice(0, 1000))).filter((f) => f.some((x) => x.trim()));
      const ops = [
        ...(b.reemplazar ? [env.DB.prepare('DELETE FROM ex_respuesta WHERE encuesta_id = ?').bind(e.id)] : []),
        ...limpias.map((f) => env.DB.prepare('INSERT INTO ex_respuesta (encuesta_id, datos, creado) VALUES (?,?,?)').bind(e.id, JSON.stringify(f), ahora)),
        env.DB.prepare("UPDATE ex_encuesta SET estado = CASE WHEN estado IN ('diseno', 'recoleccion') THEN 'analisis' ELSE estado END, actualizado = ?2 WHERE id = ?1").bind(e.id, ahora),
      ];
      for (let i = 0; i < ops.length; i += 90) await env.DB.batch(ops.slice(i, i + 90));
      return ok();
    }
    if (en[2] === '/respuestas' && m === 'DELETE') {
      await env.DB.prepare('DELETE FROM ex_respuesta WHERE encuesta_id = ?').bind(e.id).run();
      return ok();
    }
    if (!en[2] && m === 'PATCH') {
      const b = await cuerpo();
      let preguntas = e.preguntas;
      if ('preguntas' in b) {
        const hay = await env.DB.prepare('SELECT 1 FROM ex_respuesta WHERE encuesta_id = ? LIMIT 1').bind(e.id).first();
        if (hay) return error(409, 'con_respuestas', 'private', 'Ya hay respuestas: si cambias las preguntas se mezclarían. Borra las respuestas primero o espera a la próxima edición.');
        const p = limpiarPreguntas(b.preguntas);
        if (!p) return mal('Revisa las preguntas: cada una necesita texto.');
        preguntas = JSON.stringify(p);
      }
      if (b.estado === 'recoleccion' && preguntas === '[]') return mal('Primero define las preguntas.');
      const formulario = 'formulario' in b ? (b.formulario ? urlOk(b.formulario) : null) : e.formulario;
      if ('formulario' in b && b.formulario && !formulario) return mal('El enlace del formulario debe empezar con https://');
      await env.DB.prepare('UPDATE ex_encuesta SET nombre = ?1, estado = ?2, preguntas = ?3, formulario = ?4, actualizado = ?5 WHERE id = ?6')
        .bind(t(b.nombre, 160) || e.nombre, de(ESTADOS_ENCUESTA, b.estado) ?? e.estado, preguntas, formulario, ahora, e.id)
        .run();
      return ok();
    }
  }
  return null;
}
