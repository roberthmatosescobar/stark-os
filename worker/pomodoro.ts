// Pomodoro y Reportes de ARC (0.12). PRIVADO.
// - Un solo bloque en curso (enfoque o descanso). El reloj vive en el servidor: si cierras la app, sigue corriendo.
// - Al terminar, el motor de avisos envía el mensaje por Telegram (aviso de origen «sistema», sin respaldo por ntfy).
// - Reportes: minutos de enfoque por día y por área, pomodoros, pendientes completados y meta semanal.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { TEMAS, type Tema } from './arc-texto';
import { cuando, duracion } from './arc-vista';

const MIN = 60_000;
const DIA = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const fmtClave = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' });
/** «2026-12-11» en Lima. */
export const diaLima = (ms: number) => fmtClave.format(new Date(ms));
/** Inicio de un día de Lima (UTC−5, sin horario de verano), en ms. */
const inicioDia = (dia: string) => Date.parse(`${dia}T00:00:00-05:00`);
const sumarDias = (dia: string, n: number) => diaLima(inicioDia(dia) + n * DIA + 12 * 3_600_000);

export interface Ajustes {
  enfoque: number;
  descanso_corto: number;
  descanso_largo: number;
  cada: number;
  meta_semanal: number;
}
export interface FilaPomodoro {
  id: string;
  aviso_id: string | null;
  tema: Tema | null;
  titulo: string | null;
  tipo: 'enfoque' | 'descanso';
  minutos: number;
  inicio: string;
  fin_previsto: string;
  fin: string | null;
  estado: 'en_curso' | 'completado' | 'cancelado';
  aviso_fin: string | null;
  clase_id: string | null; // clase de la Executive Academy
}

export async function leerAjustes(env: Env): Promise<Ajustes> {
  const a = await env.DB.prepare('SELECT enfoque, descanso_corto, descanso_largo, cada, meta_semanal FROM pomodoro_ajustes WHERE id = 1').first<Ajustes>();
  return a ?? { enfoque: 25, descanso_corto: 5, descanso_largo: 15, cada: 4, meta_semanal: 0 };
}

/** Los bloques cuya hora de fin ya pasó quedan completados (el reloj no depende de que la app esté abierta). */
async function cerrarVencidos(env: Env, ahoraMs: number) {
  await env.DB.prepare("UPDATE pomodoro SET estado = 'completado', fin = fin_previsto WHERE estado = 'en_curso' AND fin_previsto <= ?1")
    .bind(iso(ahoraMs))
    .run();
}

export async function activo(env: Env, ahoraMs: number): Promise<FilaPomodoro | null> {
  await cerrarVencidos(env, ahoraMs);
  return env.DB.prepare("SELECT * FROM pomodoro WHERE estado = 'en_curso' ORDER BY inicio DESC LIMIT 1").first<FilaPomodoro>();
}

/** Enfoque de hoy: pomodoros completados y minutos reales. */
export async function deHoy(env: Env, ahoraMs: number): Promise<{ pomodoros: number; minutos: number }> {
  await cerrarVencidos(env, ahoraMs);
  const desde = iso(inicioDia(diaLima(ahoraMs)));
  const r = await env.DB.prepare(
    `SELECT COUNT(*) AS n, COALESCE(SUM((julianday(fin) - julianday(inicio)) * 1440), 0) AS m
     FROM pomodoro WHERE tipo = 'enfoque' AND estado = 'completado' AND inicio >= ?1`,
  )
    .bind(desde)
    .first<{ n: number; m: number }>();
  return { pomodoros: r?.n ?? 0, minutos: Math.round(r?.m ?? 0) };
}

async function cancelarAvisoFin(env: Env, p: FilaPomodoro, ahora: string) {
  if (p.aviso_fin)
    await env.DB.prepare("UPDATE aviso SET estado = 'cancelado', actualizado = ?2 WHERE id = ?1 AND estado IN ('pendiente', 'enviando')")
      .bind(p.aviso_fin, ahora)
      .run();
}

/** Termina el bloque en curso: «registrar» guarda el tiempo real (si fue al menos 1 minuto); «descartar» no cuenta. */
export async function terminar(env: Env, modo: 'registrar' | 'descartar', ahoraMs = Date.now()): Promise<FilaPomodoro | null> {
  const p = await activo(env, ahoraMs);
  if (!p) return null;
  const ahora = iso(ahoraMs);
  const cuenta = modo === 'registrar' && ahoraMs - Date.parse(p.inicio) >= MIN;
  await env.DB.prepare('UPDATE pomodoro SET estado = ?2, fin = ?3 WHERE id = ?1')
    .bind(p.id, cuenta ? 'completado' : 'cancelado', ahora)
    .run();
  await cancelarAvisoFin(env, p, ahora);
  return env.DB.prepare('SELECT * FROM pomodoro WHERE id = ?1').bind(p.id).first<FilaPomodoro>();
}

/** Inicia un bloque. Si había otro en curso, se registra el tiempo que llevaba. */
export async function iniciar(
  env: Env,
  datos: { tipo: 'enfoque' | 'descanso'; aviso_id?: string | null; clase_id?: string | null; minutos?: number; titulo?: string | null },
  ahoraMs = Date.now(),
): Promise<FilaPomodoro | string> {
  const aj = await leerAjustes(env);
  let tema: Tema | null = null;
  let titulo: string | null = datos.titulo?.trim().slice(0, 200) || null;
  if (datos.aviso_id) {
    const a = await env.DB.prepare("SELECT titulo, tema FROM aviso WHERE id = ?1 AND origen = 'arc' AND estado != 'cancelado'")
      .bind(datos.aviso_id)
      .first<{ titulo: string; tema: Tema | null }>();
    if (!a) return 'El pendiente no existe.';
    tema = a.tema;
    titulo = a.titulo;
  } else if (datos.clase_id) {
    const c = await env.DB.prepare('SELECT titulo FROM ea_clase WHERE id = ?1 AND vigente = 1').bind(datos.clase_id).first<{ titulo: string }>();
    if (!c) return 'La clase no existe.';
    tema = 'estudios';
    titulo = titulo ?? `${datos.clase_id} · ${c.titulo}`;
  }
  await terminar(env, 'registrar', ahoraMs);
  let minutos = datos.minutos;
  if (minutos === undefined) {
    if (datos.tipo === 'enfoque') minutos = aj.enfoque;
    else {
      // Descanso largo cada N pomodoros del día.
      const { pomodoros } = await deHoy(env, ahoraMs);
      minutos = pomodoros > 0 && pomodoros % aj.cada === 0 ? aj.descanso_largo : aj.descanso_corto;
    }
  }
  if (!Number.isInteger(minutos) || minutos < 1 || minutos > 180) return 'La duración debe ser de 1 a 180 minutos.';
  const id = crypto.randomUUID();
  const avisoFin = crypto.randomUUID();
  const ahora = iso(ahoraMs);
  const fin = iso(ahoraMs + minutos * MIN);
  await env.DB.prepare(
    `INSERT INTO pomodoro (id, aviso_id, clase_id, tema, titulo, tipo, minutos, inicio, fin_previsto, estado, aviso_fin, creado)
     VALUES (?1, ?2, ?10, ?3, ?4, ?5, ?6, ?7, ?8, 'en_curso', ?9, ?7)`,
  )
    .bind(id, datos.aviso_id ?? null, tema, titulo, datos.tipo, minutos, ahora, fin, avisoFin, datos.clase_id ?? null)
    .run();
  // El aviso de fin lo envía el motor; su texto se arma al enviarlo (con los totales del momento).
  await env.DB.prepare(
    `INSERT INTO aviso (id, origen, canal, tema, titulo, detalle, evento, previos, programado, estado, confirmar, prioridad, creado, actualizado)
     VALUES (?1, 'sistema', 'telegram', ?2, ?3, NULL, ?4, '[]', ?4, 'pendiente', 0, 0, ?5, ?5)`,
  )
    .bind(avisoFin, tema, datos.tipo === 'enfoque' ? 'Pomodoro terminado' : 'Descanso terminado', fin, ahora)
    .run();
  return (await env.DB.prepare('SELECT * FROM pomodoro WHERE id = ?1').bind(id).first<FilaPomodoro>())!;
}

// ── Telegram ──────────────────────────────────────────────────────────────────
const lineaHoy = (h: { pomodoros: number; minutos: number }) =>
  `📊 Hoy llevas ${h.pomodoros} ${h.pomodoros === 1 ? 'pomodoro' : 'pomodoros'} · ${h.minutos ? duracion(h.minutos * MIN) : '0 min'} de enfoque`;
const lineaQue = (p: Pick<FilaPomodoro, 'titulo' | 'tema'>) =>
  [`📌 ${p.titulo ?? 'Enfoque libre'}`, ...(p.tema ? [`${TEMAS[p.tema].icono} ${TEMAS[p.tema].nombre}`] : [])];

/** Mensaje de fin de bloque (lo arma el motor al enviarlo). null si el bloque ya no corresponde. */
export async function mensajeFin(env: Env, avisoFin: string, ahoraMs = Date.now()): Promise<{ text: string; reply_markup: unknown } | null> {
  await cerrarVencidos(env, ahoraMs);
  const p = await env.DB.prepare('SELECT * FROM pomodoro WHERE aviso_fin = ?1').bind(avisoFin).first<FilaPomodoro>();
  if (!p || p.estado === 'cancelado') return null;
  const hoy = await deHoy(env, ahoraMs);
  const aj = await leerAjustes(env);
  const ref = p.aviso_id ?? (p.clase_id ? `c${p.clase_id}` : '-');
  if (p.tipo === 'enfoque') {
    const largo = hoy.pomodoros > 0 && hoy.pomodoros % aj.cada === 0;
    const descanso = largo ? aj.descanso_largo : aj.descanso_corto;
    const botones = [[{ text: `☕ Descanso ${descanso} min`, callback_data: `p:d:${ref}` }, { text: '⏱️ Otro Pomodoro', callback_data: `p:e:${ref}` }]];
    if (p.aviso_id) botones.push([{ text: '✓ Terminé este pendiente', callback_data: `a:hecho:${p.aviso_id}` }]);
    return {
      text: [
        '⏱️ ¡Pomodoro terminado!',
        '',
        ...lineaQue(p),
        `🕒 ${p.minutos} min de enfoque`,
        lineaHoy(hoy),
        '',
        largo ? `🌿 Llevas ${aj.cada} seguidos: toca un descanso largo de ${descanso} min.` : `☕ Toca descansar ${descanso} min.`,
      ].join('\n'),
      reply_markup: { inline_keyboard: botones },
    };
  }
  return {
    text: ['☕ Descanso terminado', '', '¿Seguimos?', ...lineaQue(p), lineaHoy(hoy)].join('\n'),
    reply_markup: { inline_keyboard: [[{ text: `⏱️ Iniciar Pomodoro (${aj.enfoque} min)`, callback_data: `p:e:${ref}` }]] },
  };
}

/** Texto al iniciar un bloque desde Telegram, con botones para terminarlo. */
export function textoInicio(p: FilaPomodoro, ahoraMs = Date.now()): { text: string; reply_markup: unknown } {
  const fin = Date.parse(p.fin_previsto);
  return {
    text: [
      p.tipo === 'enfoque' ? `⏱️ Pomodoro en marcha · ${p.minutos} min` : `☕ Descanso en marcha · ${p.minutos} min`,
      '',
      ...lineaQue(p),
      `⏰ Termina ${cuando(fin, ahoraMs)}. Te aviso aquí.`,
    ].join('\n'),
    reply_markup: {
      inline_keyboard: [[{ text: '⏹ Terminar ya', callback_data: 'p:t:-' }, { text: '✕ Descartar', callback_data: 'p:x:-' }]],
    },
  };
}

/** Botones de Pomodoro en Telegram: p:e (enfoque), p:d (descanso), p:t (terminar), p:x (descartar). */
export async function callbackPomodoro(env: Env, data: string, ahoraMs = Date.now()): Promise<{ aviso: string; mensaje?: { text: string; reply_markup?: unknown } }> {
  const m = /^p:([edtx]):([0-9a-f-]{36}|cSEA-\d{3}|-)$/.exec(data);
  if (!m) return { aviso: 'Botón no válido.' };
  const clase = m[2].startsWith('c') ? m[2].slice(1) : null;
  const ref = m[2] === '-' || clase ? null : m[2];
  if (m[1] === 't' || m[1] === 'x') {
    const p = await terminar(env, m[1] === 't' ? 'registrar' : 'descartar', ahoraMs);
    if (!p) return { aviso: 'No había nada en marcha.' };
    const hoy = await deHoy(env, ahoraMs);
    const texto =
      m[1] === 'x'
        ? '✕ Descartado. Ese tiempo no cuenta en tus reportes.'
        : p.estado === 'completado'
          ? `⏹ Terminado. Registré ${duracion(Date.parse(p.fin!) - Date.parse(p.inicio))}.`
          : '⏹ Terminado. Duró menos de 1 minuto, así que no cuenta.';
    return { aviso: texto, mensaje: { text: [texto, '', lineaHoy(hoy)].join('\n') } };
  }
  // Si el pendiente ya se cerró, el bloque sigue como enfoque libre con el mismo título.
  let avisoId = ref;
  let titulo: string | null = null;
  if (ref) {
    const a = await env.DB.prepare("SELECT titulo, estado FROM aviso WHERE id = ?1").bind(ref).first<{ titulo: string; estado: string }>();
    if (!a || a.estado === 'cancelado') {
      avisoId = null;
      titulo = a?.titulo ?? null;
    }
  }
  const p = await iniciar(env, { tipo: m[1] === 'e' ? 'enfoque' : 'descanso', aviso_id: avisoId, clase_id: clase, titulo }, ahoraMs);
  if (typeof p === 'string') return { aviso: p };
  return { aviso: p.tipo === 'enfoque' ? '⏱️ ¡A enfocarse!' : '☕ ¡A descansar!', mensaje: textoInicio(p, ahoraMs) };
}

// ── Reportes ──────────────────────────────────────────────────────────────────
interface Sesion {
  aviso_id: string | null;
  tema: Tema | null;
  titulo: string | null;
  inicio: string;
  fin: string;
}

/** Reporte de un rango de días de Lima (ambos incluidos), con el período anterior para comparar. */
export async function reporte(env: Env, desde: string, hasta: string, ahoraMs = Date.now()) {
  await cerrarVencidos(env, ahoraMs);
  const dias: string[] = [];
  for (let d = desde; d <= hasta && dias.length < 400; d = sumarDias(d, 1)) dias.push(d);
  const n = dias.length;
  const antDesde = sumarDias(desde, -n);
  const sesiones = async (a: string, b: string) =>
    (
      await env.DB.prepare(
        `SELECT aviso_id, tema, titulo, inicio, fin FROM pomodoro
         WHERE tipo = 'enfoque' AND estado = 'completado' AND inicio >= ?1 AND inicio < ?2 ORDER BY inicio`,
      )
        .bind(iso(inicioDia(a)), iso(inicioDia(sumarDias(b, 1))))
        .all<Sesion>()
    ).results;
  const completados = async (a: string, b: string) =>
    (
      await env.DB.prepare("SELECT completado FROM aviso WHERE origen = 'arc' AND completado >= ?1 AND completado < ?2")
        .bind(iso(inicioDia(a)), iso(inicioDia(sumarDias(b, 1))))
        .all<{ completado: string }>()
    ).results;
  const min = (s: Sesion) => Math.max(0, Math.round((Date.parse(s.fin) - Date.parse(s.inicio)) / MIN));

  const actual = await sesiones(desde, hasta);
  const anterior = await sesiones(antDesde, sumarDias(desde, -1));
  const hechos = await completados(desde, hasta);
  const hechosAnt = await completados(antDesde, sumarDias(desde, -1));

  const porDia = new Map(dias.map((d) => [d, { dia: d, minutos: 0, pomodoros: 0, completados: 0 }]));
  for (const s of actual) {
    const d = porDia.get(diaLima(Date.parse(s.inicio)));
    if (d) {
      d.minutos += min(s);
      d.pomodoros++;
    }
  }
  for (const h of hechos) {
    const d = porDia.get(diaLima(Date.parse(h.completado)));
    if (d) d.completados++;
  }
  const porTema = new Map<string, { tema: Tema | null; minutos: number; pomodoros: number }>();
  const porPendiente = new Map<string, { aviso_id: string | null; titulo: string; tema: Tema | null; minutos: number; pomodoros: number }>();
  for (const s of actual) {
    const k = s.tema ?? 'sin';
    const t = porTema.get(k) ?? { tema: s.tema, minutos: 0, pomodoros: 0 };
    t.minutos += min(s);
    t.pomodoros++;
    porTema.set(k, t);
    const kp = s.aviso_id ?? `libre:${s.titulo ?? ''}`;
    const p = porPendiente.get(kp) ?? { aviso_id: s.aviso_id, titulo: s.titulo ?? 'Enfoque libre', tema: s.tema, minutos: 0, pomodoros: 0 };
    p.minutos += min(s);
    p.pomodoros++;
    porPendiente.set(kp, p);
  }
  const aj = await leerAjustes(env);
  return {
    desde,
    hasta,
    dias: [...porDia.values()],
    total: { minutos: actual.reduce((a, s) => a + min(s), 0), pomodoros: actual.length, completados: hechos.length },
    anterior: { minutos: anterior.reduce((a, s) => a + min(s), 0), pomodoros: anterior.length, completados: hechosAnt.length },
    temas: [...porTema.values()].sort((a, b) => b.minutos - a.minutos),
    pendientes: [...porPendiente.values()].sort((a, b) => b.minutos - a.minutos).slice(0, 10),
    meta_semanal: aj.meta_semanal,
  };
}

/** Lunes de la semana de un día de Lima. */
export const lunes = (dia: string) => sumarDias(dia, -((new Date(`${dia}T12:00:00Z`).getUTCDay() + 6) % 7));

/** /reporte en Telegram: hoy y esta semana, por área, con la meta semanal. */
export async function textoReporte(env: Env, ahoraMs = Date.now()): Promise<string> {
  const hoy = diaLima(ahoraMs);
  const semana = await reporte(env, lunes(hoy), sumarDias(lunes(hoy), 6), ahoraMs);
  const h = await deHoy(env, ahoraMs);
  const horas = (m: number) => (m ? duracion(m * MIN) : '0 min');
  const lineas = ['📊 Tu reporte de enfoque', '', `HOY`, `⏱️ ${h.pomodoros} ${h.pomodoros === 1 ? 'pomodoro' : 'pomodoros'} · 🕒 ${horas(h.minutos)}`];
  lineas.push('', 'ESTA SEMANA (lunes a domingo)');
  lineas.push(`⏱️ ${semana.total.pomodoros} pomodoros · 🕒 ${horas(semana.total.minutos)} · ✓ ${semana.total.completados} pendientes completados`);
  if (semana.meta_semanal) {
    const pct = Math.min(100, Math.round((semana.total.minutos / semana.meta_semanal) * 100));
    lineas.push(`🎯 Meta: ${horas(semana.total.minutos)} de ${horas(semana.meta_semanal)} (${pct} %)`);
  }
  if (semana.temas.length) {
    lineas.push('', 'POR ÁREA');
    for (const t of semana.temas) lineas.push(`${t.tema ? `${TEMAS[t.tema].icono} ${TEMAS[t.tema].nombre}` : '• Sin área'}: ${horas(t.minutos)}`);
  }
  if (!semana.total.pomodoros && !h.pomodoros) lineas.push('', 'Aún no registras pomodoros esta semana. Escribe /pomodoro para empezar uno.');
  lineas.push('', 'Gráficos completos en STARK OS → JARVIS → ARC → 📊 Reportes.');
  return lineas.join('\n');
}

// ── API privada ───────────────────────────────────────────────────────────────
const publico = (p: FilaPomodoro | null) => p && { ...p };

export async function rutasPomodoro(request: Request, env: Env, path: string): Promise<Response | null> {
  if (path !== '/api/private/pomodoro' && !path.startsWith('/api/private/pomodoro/')) return null;
  if (request.method !== 'GET' && !sameOrigin(request)) return error(403, 'forbidden_origin', 'private', 'Origen no permitido.');
  const ahoraMs = Date.now();
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const invalido = (m: string) => error(400, 'invalid', 'private', m);
  const estado = async () =>
    json({ ok: true, ahora: iso(ahoraMs), activo: publico(await activo(env, ahoraMs)), hoy: await deHoy(env, ahoraMs), ajustes: await leerAjustes(env) }, { surface: 'private' });

  if (path === '/api/private/pomodoro') return request.method === 'GET' ? estado() : error(405, 'method_not_allowed', 'private', 'Método no permitido.');
  if (path === '/api/private/pomodoro/iniciar' && request.method === 'POST') {
    const b = await cuerpo();
    if (b.tipo !== 'enfoque' && b.tipo !== 'descanso') return invalido('Elige enfoque o descanso.');
    if (b.aviso_id != null && (typeof b.aviso_id !== 'string' || !/^[0-9a-f-]{36}$/.test(b.aviso_id))) return invalido('Pendiente no válido.');
    if (b.clase_id != null && (typeof b.clase_id !== 'string' || !/^SEA-\d{3}$/.test(b.clase_id))) return invalido('Clase no válida.');
    if (b.minutos != null && (!Number.isInteger(b.minutos) || (b.minutos as number) < 1 || (b.minutos as number) > 180)) return invalido('La duración debe ser de 1 a 180 minutos.');
    const p = await iniciar(env, { tipo: b.tipo, aviso_id: (b.aviso_id as string) ?? null, clase_id: (b.clase_id as string) ?? null, minutos: b.minutos as number | undefined, titulo: typeof b.titulo === 'string' ? b.titulo : null }, ahoraMs);
    if (typeof p === 'string') return invalido(p);
    return estado();
  }
  if (path === '/api/private/pomodoro/terminar' && request.method === 'POST') {
    const b = await cuerpo();
    if (b.modo !== 'registrar' && b.modo !== 'descartar') return invalido('Elige registrar o descartar.');
    await terminar(env, b.modo, ahoraMs);
    return estado();
  }
  if (path === '/api/private/pomodoro/ajustes' && request.method === 'PUT') {
    const b = await cuerpo();
    const aj = await leerAjustes(env);
    const reglas: [keyof Ajustes, number, number][] = [
      ['enfoque', 5, 120],
      ['descanso_corto', 1, 30],
      ['descanso_largo', 5, 60],
      ['cada', 2, 8],
      ['meta_semanal', 0, 100 * 60],
    ];
    for (const [k, lo, hi] of reglas) {
      if (b[k] === undefined) continue;
      if (!Number.isInteger(b[k]) || (b[k] as number) < lo || (b[k] as number) > hi) return invalido(`«${k}» debe estar entre ${lo} y ${hi}.`);
      aj[k] = b[k] as number;
    }
    await env.DB.prepare(
      'UPDATE pomodoro_ajustes SET enfoque = ?1, descanso_corto = ?2, descanso_largo = ?3, cada = ?4, meta_semanal = ?5, actualizado = ?6 WHERE id = 1',
    )
      .bind(aj.enfoque, aj.descanso_corto, aj.descanso_largo, aj.cada, aj.meta_semanal, iso(ahoraMs))
      .run();
    return estado();
  }
  if (path === '/api/private/pomodoro/reporte' && request.method === 'GET') {
    const q = new URL(request.url).searchParams;
    const desde = q.get('desde') ?? '';
    const hasta = q.get('hasta') ?? '';
    const ok = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(inicioDia(d));
    if (!ok(desde) || !ok(hasta) || desde > hasta) return invalido('Rango de fechas no válido.');
    if ((inicioDia(hasta) - inicioDia(desde)) / DIA > 370) return invalido('El rango máximo es de un año.');
    return json({ ok: true, ...(await reporte(env, desde, hasta, ahoraMs)) }, { surface: 'private' });
  }
  return error(404, 'not_found', 'private', 'Ruta no encontrada.');
}

