// STARK OS 0.58 · Radar de preguntas y control de calidad (Fase B · B2).
// Radar: las preguntas reales que te hacen gerentes y empresas sobre IA (de la bandeja o anotadas aquí), agrupadas por
// tema y ordenadas por cuántas veces se repiten. Las más repetidas son tus mejores piezas y charlas: una pregunta se
// convierte en idea del banco con un toque.
// Control de calidad: además de la huella de IA (expo-marca), revisa evidencia y riesgo antes de publicar (cifras sin
// fuente, datos privados, nombres que decidiste no mencionar, caracteres invisibles) y, si lo pides, una revisión de
// JARVIS por criterios. Los nombres vetados viven en tu base (ex_ajuste 'vetados'), nunca en el código.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { gemini, usoDelDia, sumarUso, LIMITE_DIARIO } from './jarvis';
import { esFrente } from './frentes';

const iso = () => new Date().toISOString();
const limpio = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

// ── Control de calidad: evidencia y riesgo ───────────────────────────────────────────────────────────────────────
/** Revisa evidencia y riesgo de un borrador (pura). Devuelve avisos en lenguaje simple. */
export function riesgoBorrador(texto: string | null, vetados: string[] = []): string[] {
  if (!texto?.trim()) return [];
  const avisos: string[] = [];
  const conFuente = /https?:\/\/|\bfuente\b|\bseg[uú]n\b|\bde acuerdo con\b|\binforme\b|\bestudio de\b/i.test(texto);
  if (/\d+(?:[.,]\d+)?\s?%|\b\d+(?:[.,]\d+)?\s?(?:millones|mil millones|billones)\b/i.test(texto) && !conFuente)
    avisos.push('Evidencia: hay cifras sin fuente. Di de dónde salen (informe, estudio o tu propio caso).');
  if (/[\u200B-\u200D\u2060\uFEFF\u00AD]/.test(texto)) avisos.push('Tiene caracteres invisibles: bórralos antes de publicar.');
  if (/\b(?:10|20)\d{9}\b/.test(texto)) avisos.push('Riesgo: parece incluir un RUC.');
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(texto)) avisos.push('Riesgo: incluye un correo electrónico.');
  if (/(?:\+?51[\s-]?)?\b9\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/.test(texto)) avisos.push('Riesgo: parece incluir un número de teléfono.');
  if (/(?:S\/|US\$|\$)\s?\d/.test(texto)) avisos.push('Riesgo: incluye montos de dinero; confirma que se pueden publicar.');
  const bajo = texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const hallados = vetados.filter((v) => v.trim() && bajo.includes(v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')));
  if (hallados.length) avisos.push(`Riesgo: menciona nombres que decidiste no mencionar (${hallados.join(', ')}).`);
  return avisos;
}

export async function leerVetados(env: Env): Promise<string[]> {
  const f = await env.DB.prepare("SELECT valor FROM ex_ajuste WHERE clave = 'vetados'").first<{ valor: string }>();
  try {
    const v = JSON.parse(f?.valor ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 50) : [];
  } catch {
    return [];
  }
}

export const CRITERIOS = ['Gancho claro', 'Una sola idea central', 'Evidencia o experiencia propia', 'Opinión marcada como opinión', 'Sin afirmaciones exageradas', 'Invita a conversar'] as const;
export type Evaluacion = { criterios: { nombre: string; ok: boolean; nota: string }[]; resumen: string; fecha: string };

/** Valida la revisión de JARVIS: solo los criterios conocidos, con nota corta. */
export function validarEvaluacion(crudo: unknown): Omit<Evaluacion, 'fecha'> | null {
  const o = (crudo ?? {}) as { criterios?: unknown; resumen?: unknown };
  if (!Array.isArray(o.criterios)) return null;
  const criterios = (CRITERIOS as readonly string[]).map((nombre) => {
    const c = (o.criterios as Record<string, unknown>[]).find((x) => x && typeof x.nombre === 'string' && x.nombre.toLowerCase() === nombre.toLowerCase());
    return c ? { nombre, ok: c.ok === true, nota: limpio(c.nota, 240) } : null;
  }).filter((c): c is Evaluacion['criterios'][number] => c !== null);
  if (criterios.length < 3) return null;
  return { criterios, resumen: limpio(o.resumen, 400) };
}

// ── Radar de preguntas ──────────────────────────────────────────────────────────────────────────────────────────
type FilaPregunta = { id: number; texto: string; fuente: string; tema: string | null; veces: number; estado: string; idea_id: number | null; frente: string | null; creado: string };

/** Agrupa por tema (las sin tema al final) y ordena por veces; cada grupo, de la más a la menos repetida. */
export function agrupar(preguntas: FilaPregunta[]) {
  const grupos = new Map<string, FilaPregunta[]>();
  for (const p of preguntas) {
    const k = p.tema?.trim() || 'Sin tema';
    grupos.set(k, [...(grupos.get(k) ?? []), p]);
  }
  return [...grupos.entries()]
    .map(([tema, ps]) => ({ tema, veces: ps.reduce((a, p) => a + p.veces, 0), preguntas: ps.sort((a, b) => b.veces - a.veces) }))
    .sort((a, b) => (a.tema === 'Sin tema' ? 1 : b.tema === 'Sin tema' ? -1 : b.veces - a.veces));
}

/** Registra una pregunta confirmada desde la bandeja (captura). */
export async function preguntaDesdeCaptura(env: Env, capturaId: number, texto: string, frente: string | null) {
  const ahora = iso();
  const r = await env.DB.prepare("INSERT INTO rq_pregunta (texto, fuente, captura_id, frente, creado, actualizado) VALUES (?1, 'captura', ?2, ?3, ?4, ?4) RETURNING id")
    .bind(texto.slice(0, 500), capturaId, esFrente(frente) ? frente : null, ahora)
    .first<{ id: number }>();
  return r!.id;
}

async function radar(env: Env) {
  const [abiertas, usadas, vetados] = await Promise.all([
    env.DB.prepare("SELECT * FROM rq_pregunta WHERE estado = 'abierta' ORDER BY veces DESC, id DESC LIMIT 300").all<FilaPregunta>(),
    env.DB.prepare("SELECT * FROM rq_pregunta WHERE estado <> 'abierta' ORDER BY actualizado DESC LIMIT 50").all<FilaPregunta>(),
    leerVetados(env),
  ]);
  return { grupos: agrupar(abiertas.results), usadas: usadas.results, total: abiertas.results.length, vetados };
}

export async function rutasRadar(request: Request, env: Env, path: string): Promise<Response | null> {
  const esRadar = path.startsWith('/api/private/radar');
  const calidad = path.match(/^\/api\/private\/expo\/pieza\/(\d{1,9})\/calidad$/);
  if (!esRadar && !calidad) return null;
  const m = request.method;
  if (m !== 'GET' && !sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');
  const mal = (msg: string) => error(400, 'invalido', 'private', msg);
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const ok = async (extra: Record<string, unknown> = {}) => json({ ok: true, ...(await radar(env)), ...extra }, { surface: 'private' });

  // Revisión de JARVIS por criterios (usa el límite diario de IA). Se guarda en la pieza.
  if (calidad && m === 'POST') {
    const p = await env.DB.prepare('SELECT id, borrador FROM ex_pieza WHERE id = ?').bind(Number(calidad[1])).first<{ id: number; borrador: string | null }>();
    if (!p) return error(404, 'no_existe', 'private', 'Esa pieza no existe.');
    if (!p.borrador?.trim()) return mal('La pieza aún no tiene borrador.');
    if ((await usoDelDia(env)) >= LIMITE_DIARIO) return error(429, 'limite', 'private', 'Se agotó el límite diario de JARVIS. La revisión automática de huella y riesgo sigue funcionando.');
    const r = await gemini(
      env,
      `STARK-CALIDAD
Eres un editor exigente de LinkedIn para un ejecutivo que quiere ser referente en IA aplicada a empresas. Revisa este borrador con estos criterios exactos: ${CRITERIOS.join('; ')}.
Responde solo JSON: {"criterios":[{"nombre":"<criterio tal cual>","ok":true|false,"nota":"una frase concreta, qué cambiar"}],"resumen":"una o dos frases"}.
Sé honesto: si algo no cumple, dilo. No reescribas el texto.
Borrador: """${p.borrador.slice(0, 6000)}"""`,
      { json: true, max: 900 },
    );
    if (!r.ok) return error(502, 'ia', 'private', 'JARVIS no respondió. Inténtalo de nuevo en un momento.');
    await sumarUso(env);
    let ev: Omit<Evaluacion, 'fecha'> | null = null;
    try {
      ev = validarEvaluacion(JSON.parse(r.respuesta));
    } catch {
      ev = null;
    }
    if (!ev) return error(502, 'ia', 'private', 'La revisión no llegó completa. Inténtalo de nuevo.');
    const evaluacion: Evaluacion = { ...ev, fecha: iso() };
    await env.DB.prepare('UPDATE ex_pieza SET evaluacion = ?1 WHERE id = ?2').bind(JSON.stringify(evaluacion), p.id).run();
    return json({ ok: true, evaluacion }, { surface: 'private' });
  }

  if (path === '/api/private/radar' && m === 'GET') return ok();

  if (path === '/api/private/radar' && m === 'POST') {
    const b = await cuerpo();
    const texto = limpio(b.texto, 500);
    if (texto.length < 5) return mal('Escribe la pregunta tal como te la hicieron.');
    const ahora = iso();
    await env.DB.prepare("INSERT INTO rq_pregunta (texto, fuente, tema, frente, creado, actualizado) VALUES (?1, 'manual', ?2, ?3, ?4, ?4)")
      .bind(texto, limpio(b.tema, 60) || null, esFrente(b.frente) ? b.frente : null, ahora)
      .run();
    return ok();
  }

  // Nombres que no mencionas: se revisan en cada borrador.
  if (path === '/api/private/radar/vetados' && m === 'PUT') {
    const b = await cuerpo();
    if (!Array.isArray(b.vetados)) return mal('La lista de nombres no es válida.');
    const lista = [...new Set(b.vetados.map((v) => limpio(v, 80)).filter(Boolean))].slice(0, 50);
    await env.DB.prepare("INSERT INTO ex_ajuste (clave, valor, actualizado) VALUES ('vetados', ?1, ?2) ON CONFLICT(clave) DO UPDATE SET valor = ?1, actualizado = ?2").bind(JSON.stringify(lista), iso()).run();
    return ok();
  }

  // Agrupar por tema con JARVIS: solo las abiertas; cada una recibe un tema corto.
  if (path === '/api/private/radar/agrupar' && m === 'POST') {
    const abiertas = await env.DB.prepare("SELECT id, texto FROM rq_pregunta WHERE estado = 'abierta' ORDER BY id DESC LIMIT 120").all<{ id: number; texto: string }>();
    if (abiertas.results.length < 2) return mal('Se necesitan al menos 2 preguntas para agrupar.');
    if ((await usoDelDia(env)) >= LIMITE_DIARIO) return error(429, 'limite', 'private', 'Se agotó el límite diario de JARVIS. Puedes poner el tema a mano.');
    const r = await gemini(
      env,
      `STARK-RADAR
Agrupa estas preguntas de gerentes sobre IA en 3 a 8 temas cortos en español (2 a 4 palabras cada uno). Responde solo JSON: {"temas":[{"tema":"...","ids":[1,2]}]}. Cada id va en un solo tema.
${abiertas.results.map((p) => `${p.id}: ${p.texto}`).join('\n')}`,
      { json: true, max: 900 },
    );
    if (!r.ok) return error(502, 'ia', 'private', 'JARVIS no respondió. Inténtalo de nuevo.');
    await sumarUso(env);
    const validos = new Set(abiertas.results.map((p) => p.id));
    let temas: { tema: string; ids: number[] }[] = [];
    try {
      const o = JSON.parse(r.respuesta) as { temas?: { tema?: unknown; ids?: unknown }[] };
      temas = (o.temas ?? []).map((t) => ({ tema: limpio(t.tema, 60), ids: Array.isArray(t.ids) ? t.ids.map(Number).filter((n) => validos.has(n)) : [] })).filter((t) => t.tema && t.ids.length);
    } catch {
      temas = [];
    }
    if (!temas.length) return error(502, 'ia', 'private', 'La agrupación no llegó completa. Inténtalo de nuevo.');
    const ahora = iso();
    const usados = new Set<number>();
    const stmts = [];
    for (const t of temas)
      for (const id of t.ids)
        if (!usados.has(id)) {
          usados.add(id);
          stmts.push(env.DB.prepare('UPDATE rq_pregunta SET tema = ?1, actualizado = ?2 WHERE id = ?3').bind(t.tema, ahora, id));
        }
    for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
    return ok({ agrupadas: usados.size });
  }

  const pm = path.match(/^\/api\/private\/radar\/(\d{1,9})(?:\/(repetir|idea))?$/);
  if (!pm) return null;
  const id = Number(pm[1]);
  const p = await env.DB.prepare('SELECT * FROM rq_pregunta WHERE id = ?').bind(id).first<FilaPregunta>();
  if (!p) return error(404, 'no_existe', 'private', 'Esa pregunta ya no está en el radar.');

  if (pm[2] === 'repetir' && m === 'POST') {
    await env.DB.prepare('UPDATE rq_pregunta SET veces = veces + 1, actualizado = ?1 WHERE id = ?2').bind(iso(), id).run();
    return ok();
  }
  // Convierte la pregunta en una idea del banco (de ahí a una pieza en EXPO).
  if (pm[2] === 'idea' && m === 'POST') {
    if (p.estado !== 'abierta') return mal('Esa pregunta ya se usó.');
    const ahora = iso();
    const nota = `Pregunta real de gerentes${p.veces > 1 ? ` (me la hicieron ${p.veces} veces)` : ''}${p.tema ? ` · tema: ${p.tema}` : ''}. Respóndela con tu experiencia o un caso.`;
    const r = await env.DB.prepare(
      "INSERT INTO idea (origen_tipo, origen_id, titulo, url, medio, nota, destino, creado, actualizado) VALUES ('libre', NULL, ?1, NULL, NULL, ?2, 'linkedin', ?3, ?3) ON CONFLICT DO NOTHING RETURNING id",
    )
      .bind(p.texto.slice(0, 200), nota, ahora)
      .first<{ id: number }>();
    await env.DB.prepare("UPDATE rq_pregunta SET estado = 'en_idea', idea_id = ?1, actualizado = ?2 WHERE id = ?3").bind(r?.id ?? null, ahora, id).run();
    return ok({ idea_id: r?.id ?? null });
  }
  if (!pm[2] && m === 'PATCH') {
    const b = await cuerpo();
    const campos: Record<string, unknown> = {};
    if ('texto' in b) {
      const t = limpio(b.texto, 500);
      if (t.length < 5) return mal('La pregunta es muy corta.');
      campos.texto = t;
    }
    if ('tema' in b) campos.tema = limpio(b.tema, 60) || null;
    if ('frente' in b) campos.frente = esFrente(b.frente) ? b.frente : null;
    if ('estado' in b) {
      if (b.estado !== 'abierta' && b.estado !== 'respondida') return mal('Estado no válido.');
      campos.estado = b.estado;
    }
    const k = Object.keys(campos);
    if (k.length)
      await env.DB.prepare(`UPDATE rq_pregunta SET ${k.map((c, i) => `${c} = ?${i + 1}`).join(', ')}, actualizado = ?${k.length + 1} WHERE id = ?${k.length + 2}`)
        .bind(...k.map((c) => campos[c]), iso(), id)
        .run();
    return ok();
  }
  return null;
}
