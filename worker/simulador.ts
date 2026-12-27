// STARK OS 0.61 · Simulador de preguntas difíciles (Fase C · C1).
// Ensayas el turno de preguntas de tu charla: el banco junta preguntas reales de tu radar, objeciones duras que
// JARVIS genera para ese público y las tuyas. JARVIS califica cada respuesta con cinco criterios (1 a 4), propone una
// versión mejor sin inventar datos y hace una pregunta de seguimiento. Las preguntas donde te fue mal vuelven.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { gemini, usoDelDia, sumarUso, LIMITE_DIARIO } from './jarvis';

const iso = () => new Date().toISOString();
const limpio = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const leer = <T>(s: string | null, d: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : d;
  } catch {
    return d;
  }
};

export const CRITERIOS = [
  { id: 'directo', nombre: 'Responde en la primera frase' },
  { id: 'evidencia', nombre: 'Evidencia propia o con fuente' },
  { id: 'limites', nombre: 'Reconoce límites sin inventar' },
  { id: 'claridad', nombre: 'Claro y breve' },
  { id: 'mensaje', nombre: 'Vuelve a tu mensaje central' },
] as const;
export type Criterio = (typeof CRITERIOS)[number]['id'];
export const POR_SESION = 5;

export type Evaluacion = { puntajes: Record<Criterio, number>; total: number; comentario: string; mejor: string; seguimiento: string };

/** Valida la evaluación del modelo: los cinco criterios con enteros de 1 a 4 (pura). */
export function validarEvaluacion(x: unknown): Evaluacion | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const p = (o.puntajes && typeof o.puntajes === 'object' ? o.puntajes : {}) as Record<string, unknown>;
  const puntajes = {} as Record<Criterio, number>;
  for (const c of CRITERIOS) {
    const v = p[c.id];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 4) return null;
    puntajes[c.id] = v;
  }
  const total = Math.round((Object.values(puntajes).reduce((a, b) => a + b, 0) / CRITERIOS.length) * 100) / 100;
  return { puntajes, total, comentario: limpio(o.comentario, 600), mejor: limpio(o.mejor, 900), seguimiento: limpio(o.seguimiento, 300) };
}

type FilaPregunta = { id: number; charla_id: number; texto: string; origen: string; tipo: string | null; veces: number; promedio: number | null };

/** Elige las preguntas de una sesión (pura): primero las débiles (promedio < 2,5), luego las nunca respondidas, luego las demás. */
export function elegir(banco: FilaPregunta[], n = POR_SESION, azar: () => number = Math.random): number[] {
  const mezcla = <T>(a: T[]) => a.map((x) => [azar(), x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const debiles = banco.filter((p) => p.promedio !== null && p.promedio < 2.5).sort((a, b) => (a.promedio ?? 0) - (b.promedio ?? 0));
  const nuevas = mezcla(banco.filter((p) => p.veces === 0));
  const resto = mezcla(banco.filter((p) => p.veces > 0 && !(p.promedio !== null && p.promedio < 2.5)));
  return [...debiles, ...nuevas, ...resto].slice(0, n).map((p) => p.id);
}

async function estado(env: Env) {
  const charlas = (await env.DB.prepare('SELECT * FROM sp_charla ORDER BY activa DESC, id DESC').all<{ id: number; titulo: string; publico: string; mensaje: string; activa: number }>()).results;
  const activa = charlas.find((c) => c.activa) ?? null;
  if (!activa) return { charlas, activa: null, banco: [], sesiones: [], progreso: [], criterios: CRITERIOS };
  const [banco, sesiones, resp] = await Promise.all([
    env.DB.prepare('SELECT * FROM sp_pregunta WHERE charla_id = ? ORDER BY id DESC').bind(activa.id).all<FilaPregunta>(),
    env.DB.prepare('SELECT * FROM sp_sesion WHERE charla_id = ? ORDER BY id DESC LIMIT 12').bind(activa.id).all<{ id: number; preguntas: string; promedio: number | null; terminado: string | null; creado: string }>(),
    env.DB.prepare('SELECT r.sesion_id, r.puntajes FROM sp_respuesta r JOIN sp_sesion s ON s.id = r.sesion_id WHERE s.charla_id = ? ORDER BY r.id').bind(activa.id).all<{ sesion_id: number; puntajes: string }>(),
  ]);
  // Progreso: promedio por criterio en cada sesión, de la más antigua a la más reciente.
  const porSesion = new Map<number, Record<string, number>[]>();
  for (const r of resp.results) porSesion.set(r.sesion_id, [...(porSesion.get(r.sesion_id) ?? []), leer(r.puntajes, {})]);
  const progreso = [...porSesion.entries()]
    .sort((a, b) => a[0] - b[0])
    .slice(-8)
    .map(([sesion, ps]) => ({
      sesion,
      criterios: Object.fromEntries(CRITERIOS.map((c) => [c.id, Math.round((ps.reduce((s, p) => s + (p[c.id] ?? 0), 0) / ps.length) * 10) / 10])),
    }));
  return { charlas, activa, banco: banco.results, sesiones: sesiones.results.map((s) => ({ ...s, preguntas: leer<number[]>(s.preguntas, []) })), progreso, criterios: CRITERIOS };
}

async function detalleSesion(env: Env, id: number) {
  const s = await env.DB.prepare('SELECT * FROM sp_sesion WHERE id = ?').bind(id).first<{ id: number; charla_id: number; preguntas: string; promedio: number | null; terminado: string | null; creado: string }>();
  if (!s) return null;
  const ids = leer<number[]>(s.preguntas, []);
  const [ps, rs] = await Promise.all([
    ids.length ? env.DB.prepare(`SELECT * FROM sp_pregunta WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<FilaPregunta>() : Promise.resolve({ results: [] as FilaPregunta[] }),
    env.DB.prepare('SELECT * FROM sp_respuesta WHERE sesion_id = ? ORDER BY id').bind(id).all<{ id: number; pregunta_id: number; texto: string; modo: string; segundos: number | null; puntajes: string; total: number; comentario: string | null; mejor: string | null; seguimiento: string | null }>(),
  ]);
  const respuestas = rs.results.map((r) => ({ ...r, puntajes: leer(r.puntajes, {}) }));
  return {
    ...s,
    preguntas: ids.map((pid) => ps.results.find((p) => p.id === pid)).filter((p): p is FilaPregunta => !!p),
    respuestas,
  };
}

export async function rutasSimulador(request: Request, env: Env, path: string): Promise<Response | null> {
  if (path !== '/api/private/simulador' && !path.startsWith('/api/private/simulador/')) return null;
  const m = request.method;
  if (m !== 'GET' && !sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');
  const mal = (msg: string) => error(400, 'invalido', 'private', msg);
  const noExiste = () => error(404, 'no_existe', 'private', 'No existe.');
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const ok = async (extra: Record<string, unknown> = {}, status = 200) => json({ ok: true, ...(await estado(env)), ...extra }, { surface: 'private', status });
  const ahora = iso();
  const charla = (id: number) => env.DB.prepare('SELECT * FROM sp_charla WHERE id = ?').bind(id).first<{ id: number; titulo: string; publico: string; mensaje: string }>();
  const sinLimite = async () => (await usoDelDia(env)) >= LIMITE_DIARIO;

  if (path === '/api/private/simulador' && m === 'GET') return ok();

  if (path === '/api/private/simulador/charla' && m === 'POST') {
    const b = await cuerpo();
    const titulo = limpio(b.titulo, 120);
    const publico = limpio(b.publico, 160);
    const mensaje = limpio(b.mensaje, 400);
    if (titulo.length < 3 || publico.length < 3 || mensaje.length < 10) return mal('Escribe el título, el público y tu mensaje central (en una frase).');
    await env.DB.batch([
      env.DB.prepare('UPDATE sp_charla SET activa = 0'),
      env.DB.prepare('INSERT INTO sp_charla (titulo, publico, mensaje, activa, creado, actualizado) VALUES (?,?,?,1,?,?)').bind(titulo, publico, mensaje, ahora, ahora),
    ]);
    return ok({}, 201);
  }
  const mc = path.match(/^\/api\/private\/simulador\/charla\/(\d{1,9})$/);
  if (mc && m === 'PATCH') {
    const id = Number(mc[1]);
    if (!(await charla(id))) return noExiste();
    const b = await cuerpo();
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, min, max] of [['titulo', 3, 120], ['publico', 3, 160], ['mensaje', 10, 400]] as const)
      if (k in b) {
        const v = limpio(b[k], max);
        if (v.length < min) return mal('Ese campo quedó muy corto.');
        sets.push(`${k} = ?`), vals.push(v);
      }
    const stmts = [];
    if (b.activa === true) stmts.push(env.DB.prepare('UPDATE sp_charla SET activa = 0'), env.DB.prepare('UPDATE sp_charla SET activa = 1 WHERE id = ?').bind(id));
    if (sets.length) stmts.push(env.DB.prepare(`UPDATE sp_charla SET ${sets.join(', ')}, actualizado = ? WHERE id = ?`).bind(...vals, ahora, id));
    if (!stmts.length) return mal('Nada que cambiar.');
    await env.DB.batch(stmts);
    return ok();
  }

  // Banco de preguntas
  const mp = path.match(/^\/api\/private\/simulador\/charla\/(\d{1,9})\/(preguntas|generar|radar)$/);
  if (mp && m === 'POST') {
    const id = Number(mp[1]);
    const c = await charla(id);
    if (!c) return noExiste();
    if (mp[2] === 'preguntas') {
      const texto = limpio((await cuerpo()).texto, 400);
      if (texto.length < 10) return mal('Escribe la pregunta completa, como te la harían.');
      await env.DB.prepare("INSERT INTO sp_pregunta (charla_id, texto, origen, creado) VALUES (?, ?, 'propia', ?)").bind(id, texto, ahora).run();
      return ok({}, 201);
    }
    if (mp[2] === 'radar') {
      const r = await env.DB.prepare(
        "INSERT INTO sp_pregunta (charla_id, texto, origen, tipo, radar_id, creado) SELECT ?1, q.texto, 'radar', q.tema, q.id, ?2 FROM rq_pregunta q WHERE q.estado = 'abierta' AND NOT EXISTS (SELECT 1 FROM sp_pregunta p WHERE p.charla_id = ?1 AND p.radar_id = q.id)",
      )
        .bind(id, ahora)
        .run()
        .catch(() => null);
      return ok({ agregadas: r?.meta.changes ?? 0 }, 201);
    }
    // generar con JARVIS
    if (await sinLimite()) return error(429, 'limite', 'private', 'Se agotó el límite diario de JARVIS. Puedes agregar preguntas a mano.');
    const previas = (await env.DB.prepare('SELECT texto FROM sp_pregunta WHERE charla_id = ? ORDER BY id DESC LIMIT 40').bind(id).all<{ texto: string }>()).results.map((p) => p.texto);
    const r = await gemini(
      env,
      `STARK-SIMPREG
Eres el público más exigente de una charla sobre inteligencia artificial en el Perú. Charla: «${c.titulo}». Público: ${c.publico}. Mensaje central del expositor: ${c.mensaje}.
Escribe 8 preguntas difíciles y realistas que este público haría en el turno de preguntas: escépticas, de costo y retorno, de riesgo y datos personales, de "¿y esto funciona en una empresa peruana?", de empleo, y una que pida un caso concreto. Una pregunta por idea, en español natural, sin rayas largas. No repitas estas: ${previas.slice(0, 20).join(' | ') || 'ninguna'}.
Responde solo JSON: {"preguntas":[{"texto":"…","tipo":"escéptica|costo|riesgo|contexto|empleo|caso"}]}`,
      { json: true, max: 1400 },
    );
    if (!r.ok) return error(502, 'ia', 'private', 'JARVIS no respondió. Inténtalo de nuevo en un momento.');
    await sumarUso(env);
    const lista = leer<{ preguntas?: { texto?: unknown; tipo?: unknown }[] }>(r.respuesta, {}).preguntas ?? [];
    const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, '');
    const vistas = new Set(previas.map(norm));
    const nuevas = lista
      .map((p) => ({ texto: limpio(p?.texto, 400), tipo: limpio(p?.tipo, 30) || null }))
      .filter((p) => p.texto.length >= 10 && !vistas.has(norm(p.texto)) && (vistas.add(norm(p.texto)), true))
      .slice(0, 8);
    if (nuevas.length)
      await env.DB.batch(nuevas.map((p) => env.DB.prepare("INSERT INTO sp_pregunta (charla_id, texto, origen, tipo, creado) VALUES (?, ?, 'jarvis', ?, ?)").bind(id, p.texto, p.tipo, ahora)));
    return ok({ agregadas: nuevas.length }, 201);
  }
  const mdp = path.match(/^\/api\/private\/simulador\/pregunta\/(\d{1,9})$/);
  if (mdp && m === 'DELETE') {
    await env.DB.prepare('DELETE FROM sp_pregunta WHERE id = ?').bind(Number(mdp[1])).run();
    return ok();
  }

  // Sesiones
  if (path === '/api/private/simulador/sesion' && m === 'POST') {
    const b = await cuerpo();
    const id = typeof b.charla_id === 'number' ? b.charla_id : null;
    if (id === null || !(await charla(id))) return mal('Elige la charla que vas a ensayar.');
    const banco = (await env.DB.prepare('SELECT * FROM sp_pregunta WHERE charla_id = ?').bind(id).all<FilaPregunta>()).results;
    if (banco.length < 3) return mal('El banco necesita al menos 3 preguntas: genéralas con JARVIS, tráelas de tu radar o escríbelas.');
    const ids = elegir(banco);
    const s = await env.DB.prepare('INSERT INTO sp_sesion (charla_id, preguntas, creado) VALUES (?,?,?) RETURNING id').bind(id, JSON.stringify(ids), ahora).first<{ id: number }>();
    return json({ ok: true, sesion: await detalleSesion(env, s!.id) }, { surface: 'private', status: 201 });
  }
  const ms = path.match(/^\/api\/private\/simulador\/sesion\/(\d{1,9})(?:\/(respuesta|terminar))?$/);
  if (ms) {
    const id = Number(ms[1]);
    const ses = await detalleSesion(env, id);
    if (!ses) return noExiste();
    if (!ms[2] && m === 'GET') return json({ ok: true, sesion: ses }, { surface: 'private' });
    if (ms[2] === 'terminar' && m === 'POST') {
      const prom = ses.respuestas.length ? Math.round((ses.respuestas.reduce((a, r) => a + r.total, 0) / ses.respuestas.length) * 100) / 100 : null;
      await env.DB.prepare('UPDATE sp_sesion SET promedio = ?, terminado = ? WHERE id = ?').bind(prom, ahora, id).run();
      return ok({ sesion: await detalleSesion(env, id) });
    }
    if (ms[2] === 'respuesta' && m === 'POST') {
      if (ses.terminado) return mal('Esta sesión ya terminó.');
      const b = await cuerpo();
      const pregunta = ses.preguntas.find((p) => p.id === b.pregunta_id);
      if (!pregunta) return mal('Esa pregunta no es de esta sesión.');
      if (ses.respuestas.some((r) => r.pregunta_id === pregunta.id)) return mal('Ya respondiste esa pregunta en esta sesión.');
      const texto = limpio(b.texto, 3000);
      if (texto.length < 15) return mal('Tu respuesta es muy corta para evaluarla.');
      const modo = b.modo === 'voz' ? 'voz' : 'texto';
      const segundos = typeof b.segundos === 'number' && Number.isFinite(b.segundos) ? Math.max(0, Math.min(600, Math.round(b.segundos))) : null;
      const c = await charla(ses.charla_id);
      if (await sinLimite()) return error(429, 'limite', 'private', 'Se agotó el límite diario de JARVIS. Mañana puedes seguir con esta sesión.');
      const r = await gemini(
        env,
        `STARK-SIMEVAL
Eres un coach exigente de comunicación ejecutiva. Evalúa la respuesta de un expositor en el turno de preguntas de su charla sobre IA.
Charla: «${c!.titulo}». Público: ${c!.publico}. Mensaje central: ${c!.mensaje}.
Pregunta: """${pregunta.texto}"""
Respuesta (${modo === 'voz' ? `hablada${segundos ? `, ${segundos} s` : ''}` : 'escrita'}): """${texto}"""
Califica de 1 a 4 cada criterio: directo (responde en la primera frase), evidencia (usa un caso propio o un dato con su fuente), limites (reconoce lo que no sabe o los límites sin inventar), claridad (claro y breve; más de 2 minutos hablados resta), mensaje (vuelve a su mensaje central).
En "mejor" reescribe la respuesta en 3 a 5 frases. No agregues cifras, casos ni fuentes que la respuesta no tenga: si hace falta un dato, escribe [dato a completar]. Sin rayas largas.
Responde solo JSON: {"puntajes":{"directo":n,"evidencia":n,"limites":n,"claridad":n,"mensaje":n},"comentario":"dos frases: lo mejor y lo que más resta","mejor":"…","seguimiento":"una repregunta incómoda del público"}`,
        { json: true, max: 1200 },
      );
      if (!r.ok) return error(502, 'ia', 'private', 'JARVIS no respondió. Tu respuesta no se perdió: vuelve a enviarla.');
      await sumarUso(env);
      const ev = validarEvaluacion(leer(r.respuesta, null));
      if (!ev) return error(502, 'ia', 'private', 'La evaluación no llegó completa. Vuelve a enviarla.');
      await env.DB.batch([
        env.DB.prepare('INSERT INTO sp_respuesta (sesion_id, pregunta_id, texto, modo, segundos, puntajes, total, comentario, mejor, seguimiento, creado) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(
          id, pregunta.id, texto, modo, segundos, JSON.stringify(ev.puntajes), ev.total, ev.comentario || null, ev.mejor || null, ev.seguimiento || null, ahora,
        ),
        env.DB.prepare('UPDATE sp_pregunta SET promedio = ROUND(((COALESCE(promedio, 0) * veces) + ?) / (veces + 1), 2), veces = veces + 1 WHERE id = ?').bind(ev.total, pregunta.id),
      ]);
      return json({ ok: true, evaluacion: ev, sesion: await detalleSesion(env, id) }, { surface: 'private', status: 201 });
    }
  }
  return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
}
