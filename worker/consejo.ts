// STARK OS 0.59 · OKR y Consejo de mentores virtuales (Fase B · B3).
// OKR: objetivos del trimestre con resultados clave medibles. La nota de cada resultado sale de su avance entre el
// valor de inicio y la meta (sirve también para metas que bajan); la del objetivo es el promedio.
// Consejo: JARVIS lee tu pregunta (o tus OKR, en la sesión trimestral) con los marcos de cada mentor. Cada lectura
// debe nombrar un marco y una fuente de ese mentor; lo que no cumple se descarta. No inventa citas ni habla en
// nombre de nadie: la app lo rotula como interpretación.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { gemini, usoDelDia, sumarUso, LIMITE_DIARIO } from './jarvis';
import { esFrente } from './frentes';
import { hoyLima } from './expo-util';
import { MENTORES, GUIA_OKR, type Marco, type Fuente } from './mentores';

const iso = () => new Date().toISOString();
const limpio = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
export const MAX_OBJETIVOS = 5;
export const MAX_KR = 5;

/** Trimestre de una fecha AAAA-MM-DD: '2027-T1'. */
export const trimestreDe = (fecha: string) => `${fecha.slice(0, 4)}-T${Math.floor((Number(fecha.slice(5, 7)) - 1) / 3) + 1}`;
const esTrimestre = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-T[1-4]$/.test(v);

/** Avance de un resultado clave entre 0 y 1 (pura). Si inicio = meta, vale 1 al alcanzarla. */
export function progreso(inicio: number, meta: number, actual: number): number {
  if (meta === inicio) return (meta >= 0 ? actual >= meta : actual <= meta) ? 1 : 0;
  const p = (actual - inicio) / (meta - inicio);
  return Math.round(Math.max(0, Math.min(1, p)) * 100) / 100;
}
/** Lectura de una nota: 0,7 o más es logrado (aspiracional); 0,4–0,69 avanza; menos, rezagado. */
export function lecturaNota(nota: number, tipo: 'aspiracional' | 'comprometido'): 'logrado' | 'avanza' | 'rezagado' {
  if (tipo === 'comprometido') return nota >= 1 ? 'logrado' : nota >= 0.4 ? 'avanza' : 'rezagado';
  return nota >= 0.7 ? 'logrado' : nota >= 0.4 ? 'avanza' : 'rezagado';
}

type FilaObj = { id: number; trimestre: string; titulo: string; por_que: string | null; frente: string | null; tipo: 'aspiracional' | 'comprometido'; estado: string; nota_cierre: string | null; creado: string };
type FilaKr = { id: number; objetivo_id: number; texto: string; inicio: number; meta: number; actual: number; unidad: string | null; orden: number };
type FilaAvance = { id: number; kr_id: number; fecha: string; valor: number; confianza: number | null; nota: string | null };

async function okr(env: Env, trimestre: string) {
  const [objs, krs, avances, trimestres] = await Promise.all([
    env.DB.prepare('SELECT * FROM ok_objetivo WHERE trimestre = ? ORDER BY estado, id').bind(trimestre).all<FilaObj>(),
    env.DB.prepare('SELECT k.* FROM ok_kr k JOIN ok_objetivo o ON o.id = k.objetivo_id WHERE o.trimestre = ? ORDER BY k.orden, k.id').bind(trimestre).all<FilaKr>(),
    env.DB.prepare('SELECT a.* FROM ok_avance a JOIN ok_kr k ON k.id = a.kr_id JOIN ok_objetivo o ON o.id = k.objetivo_id WHERE o.trimestre = ? ORDER BY a.fecha DESC, a.id DESC').bind(trimestre).all<FilaAvance>(),
    env.DB.prepare('SELECT DISTINCT trimestre FROM ok_objetivo ORDER BY trimestre DESC LIMIT 12').all<{ trimestre: string }>(),
  ]);
  const objetivos = objs.results.map((o) => {
    const ks = krs.results
      .filter((k) => k.objetivo_id === o.id)
      .map((k) => ({ ...k, progreso: progreso(k.inicio, k.meta, k.actual), avances: avances.results.filter((a) => a.kr_id === k.id).slice(0, 5) }));
    const nota = ks.length ? Math.round((ks.reduce((s, k) => s + k.progreso, 0) / ks.length) * 100) / 100 : 0;
    return { ...o, krs: ks, nota, lectura: lecturaNota(nota, o.tipo) };
  });
  return { trimestre, actual: trimestreDe(hoyLima()), objetivos, trimestres: [...new Set([trimestreDe(hoyLima()), ...trimestres.results.map((t) => t.trimestre)])], guia: GUIA_OKR };
}

// ── Consejo ─────────────────────────────────────────────────────────────────────────────────────────────────────
type FilaMentor = { id: number; slug: string; nombre: string; enfoque: string; marcos: string; fuentes: string; pregunta: string | null; activo: number; propio: number; orden: number };
export type Mentor = { slug: string; nombre: string; enfoque: string; marcos: Marco[]; fuentes: Fuente[]; pregunta: string | null; activo: boolean; propio: boolean };
const leerJson = <T>(s: string, d: T): T => {
  try {
    return JSON.parse(s) as T;
  } catch {
    return d;
  }
};

async function mentores(env: Env): Promise<Mentor[]> {
  let f = await env.DB.prepare('SELECT * FROM mn_mentor ORDER BY orden, id').all<FilaMentor>();
  // Los mentores de partida que falten se agregan (así llegan los nuevos sin tocar los que ya cambiaste).
  const faltan = MENTORES.map((m, i) => ({ m, i })).filter(({ m }) => !f.results.some((x) => x.slug === m.slug));
  if (faltan.length) {
    const ahora = iso();
    await env.DB.batch(
      faltan.map(({ m, i }) =>
        env.DB.prepare('INSERT OR IGNORE INTO mn_mentor (slug, nombre, enfoque, marcos, fuentes, pregunta, activo, propio, orden, creado, actualizado) VALUES (?,?,?,?,?,?,1,0,?,?,?)').bind(
          m.slug, m.nombre, m.enfoque, JSON.stringify(m.marcos), JSON.stringify(m.fuentes), m.pregunta, i, ahora, ahora,
        ),
      ),
    );
    f = await env.DB.prepare('SELECT * FROM mn_mentor ORDER BY orden, id').all<FilaMentor>();
  }
  return f.results.map((m) => ({ slug: m.slug, nombre: m.nombre, enfoque: m.enfoque, marcos: leerJson(m.marcos, []), fuentes: leerJson(m.fuentes, []), pregunta: m.pregunta, activo: !!m.activo, propio: !!m.propio }));
}

export type Lectura = { mentor: string; marco: string; lectura: string; pregunta: string; fuente: string };
export type Respuesta = { lecturas: Lectura[]; coinciden: string; difieren: string; siguiente_paso: string };

/** Valida la respuesta del modelo: cada lectura debe ser de un mentor elegido, con un marco y una fuente suyos (pura). */
export function validarRespuesta(x: unknown, elegidos: Mentor[]): Respuesta | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const lecturas: Lectura[] = [];
  for (const l of Array.isArray(o.lecturas) ? o.lecturas : []) {
    if (!l || typeof l !== 'object') continue;
    const r = l as Record<string, unknown>;
    const m = elegidos.find((e) => e.slug === r.mentor);
    if (!m || lecturas.some((y) => y.mentor === m.slug)) continue;
    const marco = m.marcos.find((k) => k.nombre === r.marco);
    const fuente = m.fuentes.find((k) => k.id === r.fuente);
    const lectura = limpio(r.lectura, 900);
    if (!marco || !fuente || lectura.length < 20) continue;
    lecturas.push({ mentor: m.slug, marco: marco.nombre, lectura, pregunta: limpio(r.pregunta, 240), fuente: fuente.id });
  }
  if (!lecturas.length) return null;
  return { lecturas, coinciden: limpio(o.coinciden, 500), difieren: limpio(o.difieren, 500), siguiente_paso: limpio(o.siguiente_paso, 300) };
}

function textoOkr(d: Awaited<ReturnType<typeof okr>>) {
  if (!d.objetivos.length) return 'Aún no hay OKR en este trimestre.';
  return d.objetivos
    .map(
      (o) =>
        `- ${o.titulo} (${o.tipo}, nota ${o.nota.toFixed(2)}, ${o.lectura})${o.por_que ? `. Por qué: ${o.por_que}` : ''}\n` +
        o.krs.map((k) => `  · ${k.texto}: inicio ${k.inicio}, meta ${k.meta}, actual ${k.actual}${k.unidad ? ` ${k.unidad}` : ''} (avance ${Math.round(k.progreso * 100)} %)`).join('\n'),
    )
    .join('\n');
}

function prompt(elegidos: Mentor[], pregunta: string, contexto: string) {
  const fichas = elegidos
    .map(
      (m) =>
        `MENTOR ${m.slug} — ${m.nombre}. Enfoque: ${m.enfoque}.\n` +
        m.marcos.map((k) => `  Marco «${k.nombre}»: ${k.idea}`).join('\n') +
        `\n  Fuentes (usa el id): ${m.fuentes.map((f) => `${f.id} = ${f.titulo}${f.anio ? ` (${f.anio})` : ''}`).join('; ')}` +
        (m.pregunta ? `\n  Pregunta que suele hacer: ${m.pregunta}` : ''),
    )
    .join('\n\n');
  return `STARK-CONSEJO
Eres JARVIS y diriges un consejo de mentores virtuales para un ejecutivo peruano, cofundador de una organización de educación ejecutiva, que se forma como líder de estrategia y transformación con IA. No eres esas personas ni hablas en su nombre: aplicas sus marcos publicados, que se resumen abajo.
Reglas: no inventes citas ni frases entre comillas atribuidas a nadie; usa solo los marcos y fuentes listados; sé concreto para su situación en Perú; si un marco no aplica, dilo en vez de forzarlo; escribe en español claro, sin rayas largas.

${fichas}

Contexto (sus OKR del trimestre):
${contexto}

Pregunta: """${pregunta}"""

Responde solo JSON: {"lecturas":[{"mentor":"<slug>","marco":"<nombre exacto del marco>","lectura":"3 a 5 frases: qué vería este marco aquí y qué recomendaría","pregunta":"una pregunta incómoda para él","fuente":"<id de fuente>"}],"coinciden":"en qué coinciden","difieren":"dónde difieren y por qué","siguiente_paso":"una acción concreta para esta semana"}. Una lectura por mentor, en el orden dado.`;
}

async function consejo(env: Env) {
  const [ms, ses] = await Promise.all([
    mentores(env),
    env.DB.prepare('SELECT * FROM mn_sesion ORDER BY id DESC LIMIT 20').all<{ id: number; tipo: string; pregunta: string; respuesta: string; trimestre: string; creado: string }>(),
  ]);
  return { mentores: ms, sesiones: ses.results.map((s) => ({ ...s, respuesta: leerJson<Respuesta | null>(s.respuesta, null) })) };
}

export async function rutasConsejo(request: Request, env: Env, path: string): Promise<Response | null> {
  const esOkr = path === '/api/private/okr' || path.startsWith('/api/private/okr/');
  const esConsejo = path === '/api/private/consejo' || path.startsWith('/api/private/consejo/');
  if (!esOkr && !esConsejo) return null;
  const m = request.method;
  if (m !== 'GET' && !sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');
  const mal = (msg: string) => error(400, 'invalido', 'private', msg);
  const noExiste = () => error(404, 'no_existe', 'private', 'No existe.');
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const ahora = iso();

  if (esOkr) {
    const tri = async (t: string, extra: Record<string, unknown> = {}, status = 200) => json({ ok: true, ...(await okr(env, t)), ...extra }, { surface: 'private', status });
    const triDeObj = async (id: number) => (await env.DB.prepare('SELECT trimestre FROM ok_objetivo WHERE id = ?').bind(id).first<{ trimestre: string }>())?.trimestre ?? null;
    const triDeKr = async (id: number) =>
      (await env.DB.prepare('SELECT o.trimestre FROM ok_kr k JOIN ok_objetivo o ON o.id = k.objetivo_id WHERE k.id = ?').bind(id).first<{ trimestre: string }>())?.trimestre ?? null;

    if (path === '/api/private/okr' && m === 'GET') {
      const t = new URL(request.url).searchParams.get('trimestre');
      return tri(esTrimestre(t) ? t : trimestreDe(hoyLima()));
    }
    if (path === '/api/private/okr' && m === 'POST') {
      const b = await cuerpo();
      const t = esTrimestre(b.trimestre) ? b.trimestre : trimestreDe(hoyLima());
      const titulo = limpio(b.titulo, 160);
      if (titulo.length < 5) return mal('Escribe el objetivo: qué quieres lograr este trimestre.');
      const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM ok_objetivo WHERE trimestre = ? AND estado = 'activo'").bind(t).first<{ n: number }>();
      if ((n?.n ?? 0) >= MAX_OBJETIVOS) return mal(`Máximo ${MAX_OBJETIVOS} objetivos por trimestre: pocos y claros funcionan mejor.`);
      await env.DB.prepare('INSERT INTO ok_objetivo (trimestre, titulo, por_que, frente, tipo, creado, actualizado) VALUES (?,?,?,?,?,?,?)')
        .bind(t, titulo, limpio(b.por_que, 500) || null, esFrente(b.frente) ? b.frente : null, b.tipo === 'comprometido' ? 'comprometido' : 'aspiracional', ahora, ahora)
        .run();
      return tri(t, {}, 201);
    }
    const mo = path.match(/^\/api\/private\/okr\/(\d{1,9})$/);
    if (mo && (m === 'PATCH' || m === 'DELETE')) {
      const id = Number(mo[1]);
      const t = await triDeObj(id);
      if (!t) return noExiste();
      if (m === 'DELETE') {
        await env.DB.batch([
          env.DB.prepare('DELETE FROM ok_avance WHERE kr_id IN (SELECT id FROM ok_kr WHERE objetivo_id = ?)').bind(id),
          env.DB.prepare('DELETE FROM ok_kr WHERE objetivo_id = ?').bind(id),
          env.DB.prepare('DELETE FROM ok_objetivo WHERE id = ?').bind(id),
        ]);
        return tri(t);
      }
      const b = await cuerpo();
      const sets: string[] = [];
      const vals: unknown[] = [];
      if ('titulo' in b) {
        const v = limpio(b.titulo, 160);
        if (v.length < 5) return mal('El objetivo necesita al menos 5 caracteres.');
        sets.push('titulo = ?'), vals.push(v);
      }
      if ('por_que' in b) sets.push('por_que = ?'), vals.push(limpio(b.por_que, 500) || null);
      if ('frente' in b) sets.push('frente = ?'), vals.push(esFrente(b.frente) ? b.frente : null);
      if ('tipo' in b) sets.push('tipo = ?'), vals.push(b.tipo === 'comprometido' ? 'comprometido' : 'aspiracional');
      if ('estado' in b) {
        if (b.estado !== 'activo' && b.estado !== 'cerrado') return mal('Estado no válido.');
        sets.push('estado = ?'), vals.push(b.estado);
      }
      if ('nota_cierre' in b) sets.push('nota_cierre = ?'), vals.push(limpio(b.nota_cierre, 1000) || null);
      if (!sets.length) return mal('Nada que cambiar.');
      await env.DB.prepare(`UPDATE ok_objetivo SET ${sets.join(', ')}, actualizado = ? WHERE id = ?`).bind(...vals, ahora, id).run();
      return tri(t);
    }
    const mk = path.match(/^\/api\/private\/okr\/(\d{1,9})\/kr$/);
    if (mk && m === 'POST') {
      const id = Number(mk[1]);
      const t = await triDeObj(id);
      if (!t) return noExiste();
      const b = await cuerpo();
      const texto = limpio(b.texto, 200);
      const inicio = num(b.inicio);
      const meta = num(b.meta);
      if (texto.length < 5) return mal('Escribe el resultado clave: cómo sabrás que lo lograste.');
      if (inicio === null || meta === null) return mal('El resultado clave necesita un número de inicio y una meta.');
      const n = await env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(orden), -1) AS o FROM ok_kr WHERE objetivo_id = ?').bind(id).first<{ n: number; o: number }>();
      if ((n?.n ?? 0) >= MAX_KR) return mal(`Máximo ${MAX_KR} resultados clave por objetivo.`);
      await env.DB.prepare('INSERT INTO ok_kr (objetivo_id, texto, inicio, meta, actual, unidad, orden, creado, actualizado) VALUES (?,?,?,?,?,?,?,?,?)')
        .bind(id, texto, inicio, meta, inicio, limpio(b.unidad, 30) || null, (n?.o ?? -1) + 1, ahora, ahora)
        .run();
      return tri(t, {}, 201);
    }
    const mkr = path.match(/^\/api\/private\/okr\/kr\/(\d{1,9})$/);
    if (mkr && (m === 'PATCH' || m === 'DELETE')) {
      const id = Number(mkr[1]);
      const t = await triDeKr(id);
      if (!t) return noExiste();
      if (m === 'DELETE') {
        await env.DB.batch([env.DB.prepare('DELETE FROM ok_avance WHERE kr_id = ?').bind(id), env.DB.prepare('DELETE FROM ok_kr WHERE id = ?').bind(id)]);
        return tri(t);
      }
      const b = await cuerpo();
      const sets: string[] = [];
      const vals: unknown[] = [];
      if ('texto' in b) {
        const v = limpio(b.texto, 200);
        if (v.length < 5) return mal('El resultado clave necesita al menos 5 caracteres.');
        sets.push('texto = ?'), vals.push(v);
      }
      if ('meta' in b) {
        const v = num(b.meta);
        if (v === null) return mal('La meta debe ser un número.');
        sets.push('meta = ?'), vals.push(v);
      }
      if ('unidad' in b) sets.push('unidad = ?'), vals.push(limpio(b.unidad, 30) || null);
      if (!sets.length) return mal('Nada que cambiar.');
      await env.DB.prepare(`UPDATE ok_kr SET ${sets.join(', ')}, actualizado = ? WHERE id = ?`).bind(...vals, ahora, id).run();
      return tri(t);
    }
    const ma = path.match(/^\/api\/private\/okr\/kr\/(\d{1,9})\/avance$/);
    if (ma && m === 'POST') {
      const id = Number(ma[1]);
      const t = await triDeKr(id);
      if (!t) return noExiste();
      const b = await cuerpo();
      const valor = num(b.valor);
      if (valor === null) return mal('Escribe el valor actual como número.');
      const conf = num(b.confianza);
      if (conf !== null && (!Number.isInteger(conf) || conf < 1 || conf > 10)) return mal('La confianza va de 1 a 10.');
      await env.DB.batch([
        env.DB.prepare('INSERT INTO ok_avance (kr_id, fecha, valor, confianza, nota, creado) VALUES (?,?,?,?,?,?)').bind(id, hoyLima(), valor, conf, limpio(b.nota, 300) || null, ahora),
        env.DB.prepare('UPDATE ok_kr SET actual = ?, actualizado = ? WHERE id = ?').bind(valor, ahora, id),
      ]);
      return tri(t, {}, 201);
    }
    return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
  }

  // Consejo
  const ok = async (extra: Record<string, unknown> = {}, status = 200) => json({ ok: true, ...(await consejo(env)), ...extra }, { surface: 'private', status });
  if (path === '/api/private/consejo' && m === 'GET') return ok();

  const mm = path.match(/^\/api\/private\/consejo\/mentor\/([a-z0-9-]{2,40})$/);
  if (mm && m === 'PATCH') {
    await mentores(env);
    const b = await cuerpo();
    if (typeof b.activo !== 'boolean') return mal('Indica si el mentor queda activo.');
    if (!b.activo) {
      const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM mn_mentor WHERE activo = 1 AND slug <> ?').bind(mm[1]).first<{ n: number }>();
      if ((n?.n ?? 0) < 2) return mal('El consejo necesita al menos 2 mentores activos.');
    }
    const r = await env.DB.prepare('UPDATE mn_mentor SET activo = ?, actualizado = ? WHERE slug = ?').bind(b.activo ? 1 : 0, ahora, mm[1]).run();
    if (!r.meta.changes) return noExiste();
    return ok();
  }
  if (path === '/api/private/consejo/mentor' && m === 'POST') {
    await mentores(env);
    const b = await cuerpo();
    const nombre = limpio(b.nombre, 80);
    const enfoque = limpio(b.enfoque, 120);
    const marcos = (Array.isArray(b.marcos) ? b.marcos : [])
      .map((k) => ({ nombre: limpio((k as Marco)?.nombre, 80), idea: limpio((k as Marco)?.idea, 500) }))
      .filter((k) => k.nombre.length >= 3 && k.idea.length >= 20)
      .slice(0, 5);
    const fuentes = (Array.isArray(b.fuentes) ? b.fuentes : [])
      .map((f, i) => ({ id: `f${i + 1}`, titulo: limpio((f as Fuente)?.titulo, 160), anio: num((f as Fuente)?.anio) }))
      .filter((f) => f.titulo.length >= 3)
      .slice(0, 6);
    if (nombre.length < 3 || enfoque.length < 3) return mal('Escribe el nombre del mentor y su enfoque.');
    if (!marcos.length) return mal('Agrega al menos un marco: su nombre y la idea con tus palabras (20 caracteres o más).');
    if (!fuentes.length) return mal('Agrega al menos una fuente publicada (libro, artículo o charla) para que el consejo se base en algo real.');
    const base = nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'mentor';
    const existe = await env.DB.prepare('SELECT COUNT(*) AS n FROM mn_mentor WHERE slug = ? OR slug LIKE ?').bind(base, `${base}-%`).first<{ n: number }>();
    const slug = existe?.n ? `${base}-${existe.n + 1}` : base;
    const orden = await env.DB.prepare('SELECT COALESCE(MAX(orden), 0) + 1 AS o FROM mn_mentor').first<{ o: number }>();
    await env.DB.prepare('INSERT INTO mn_mentor (slug, nombre, enfoque, marcos, fuentes, pregunta, activo, propio, orden, creado, actualizado) VALUES (?,?,?,?,?,?,1,1,?,?,?)')
      .bind(slug, nombre, enfoque, JSON.stringify(marcos), JSON.stringify(fuentes), limpio(b.pregunta, 240) || null, orden?.o ?? 99, ahora, ahora)
      .run();
    return ok({}, 201);
  }

  const esPregunta = path === '/api/private/consejo/pregunta' && m === 'POST';
  const esTrimestral = path === '/api/private/consejo/trimestral' && m === 'POST';
  if (esPregunta || esTrimestral) {
    const b = await cuerpo();
    const todos = (await mentores(env)).filter((x) => x.activo);
    const pedidos = Array.isArray(b.mentores) ? b.mentores.filter((s): s is string => typeof s === 'string') : [];
    const elegidos = pedidos.length ? todos.filter((x) => pedidos.includes(x.slug)) : todos;
    if (!elegidos.length) return mal('Elige al menos un mentor activo.');
    const t = trimestreDe(hoyLima());
    const datos = await okr(env, t);
    let pregunta = limpio(b.pregunta, 800);
    if (esTrimestral) {
      if (!datos.objetivos.length) return mal('Primero define tus OKR del trimestre: la sesión trimestral los revisa.');
      pregunta = 'Sesión trimestral: revisa mis OKR. ¿Qué está funcionando, qué debo cambiar o dejar, y qué objetivo propondrías para el próximo trimestre?';
    } else if (pregunta.length < 10) return mal('Escribe tu pregunta para el consejo (10 caracteres o más).');
    if ((await usoDelDia(env)) >= LIMITE_DIARIO) return error(429, 'limite', 'private', 'Se agotó el límite diario de JARVIS. Mañana el consejo vuelve a estar disponible.');
    const r = await gemini(env, prompt(elegidos, pregunta, textoOkr(datos)), { json: true, max: 3800 });
    if (!r.ok) return error(502, 'ia', 'private', 'JARVIS no respondió. Inténtalo de nuevo en un momento.');
    await sumarUso(env);
    let resp: Respuesta | null = null;
    try {
      resp = validarRespuesta(JSON.parse(r.respuesta), elegidos);
    } catch {
      resp = null;
    }
    if (!resp) return error(502, 'ia', 'private', 'La respuesta no se pudo validar contra los marcos y fuentes de los mentores. Inténtalo de nuevo.');
    await env.DB.prepare('INSERT INTO mn_sesion (tipo, pregunta, respuesta, trimestre, creado) VALUES (?,?,?,?,?)').bind(esTrimestral ? 'trimestral' : 'pregunta', pregunta, JSON.stringify(resp), t, ahora).run();
    return ok({ respuesta: resp }, 201);
  }
  return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
}
