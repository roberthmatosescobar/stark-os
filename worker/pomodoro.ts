// Pomodoro y Reportes de ARC (0.12). PRIVADO.
// - Un solo bloque en curso (enfoque o descanso). El reloj vive en el servidor: si cierras la app, sigue corriendo.
// - Al terminar, el motor de avisos envía el mensaje por Telegram (aviso de origen «sistema», sin respaldo por ntfy).
// - Reportes: minutos de enfoque por día y por área, pomodoros, pendientes completados y meta semanal.
import { CODIGO_CLASE } from './programas';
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
  pausado: string | null;
  pausa_ms: number;
  serie_id: string | null;
  serie_total: number | null;
  serie_n: number | null;
  serie_minutos: number | null;
}

export async function leerAjustes(env: Env): Promise<Ajustes> {
  const a = await env.DB.prepare('SELECT enfoque, descanso_corto, descanso_largo, cada, meta_semanal FROM pomodoro_ajustes WHERE id = 1').first<Ajustes>();
  return a ?? { enfoque: 25, descanso_corto: 5, descanso_largo: 15, cada: 4, meta_semanal: 0 };
}

/** Minutos reales de enfoque en SQL: duración menos las pausas. */
export const MINUTOS_SQL = '((julianday(fin) - julianday(inicio)) * 1440 - COALESCE(pausa_ms, 0) / 60000.0)';

interface Bloque {
  tipo: 'enfoque' | 'descanso';
  minutos: number;
  inicioMs: number;
  aviso_id: string | null;
  clase_id: string | null;
  tema: Tema | null;
  titulo: string | null;
  serie?: { id: string; total: number; n: number; minutos: number } | null;
}

/** Inserta un bloque y su aviso de fin (lo envía el motor; el texto se arma al enviarlo). */
async function crearBloque(env: Env, b: Bloque): Promise<string> {
  const id = crypto.randomUUID();
  const avisoFin = crypto.randomUUID();
  const inicio = iso(b.inicioMs);
  const fin = iso(b.inicioMs + b.minutos * MIN);
  const ahora = iso(Date.now());
  await env.DB.prepare(
    `INSERT INTO pomodoro (id, aviso_id, clase_id, tema, titulo, tipo, minutos, inicio, fin_previsto, estado, aviso_fin, creado,
       serie_id, serie_total, serie_n, serie_minutos)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'en_curso', ?10, ?11, ?12, ?13, ?14, ?15)`,
  )
    .bind(id, b.aviso_id, b.clase_id, b.tema, b.titulo, b.tipo, b.minutos, inicio, fin, avisoFin, ahora, b.serie?.id ?? null, b.serie?.total ?? null, b.serie?.n ?? null, b.serie?.minutos ?? null)
    .run();
  await env.DB.prepare(
    `INSERT INTO aviso (id, origen, canal, tema, titulo, detalle, evento, previos, programado, estado, confirmar, prioridad, creado, actualizado)
     VALUES (?1, 'sistema', 'telegram', ?2, ?3, NULL, ?4, '[]', ?4, 'pendiente', 0, 0, ?5, ?5)`,
  )
    .bind(avisoFin, b.tema, b.tipo === 'enfoque' ? 'Pomodoro terminado' : 'Descanso terminado', fin, ahora)
    .run();
  return id;
}

/** Siguiente bloque de una serie: tras un pomodoro viene su descanso; tras el descanso, el pomodoro siguiente. */
async function siguienteDeSerie(env: Env, p: FilaPomodoro): Promise<Bloque | null> {
  if (!p.serie_id || !p.serie_total || !p.serie_n || p.serie_n >= p.serie_total) return null;
  const base = { aviso_id: p.aviso_id, clase_id: p.clase_id, tema: p.tema, titulo: p.titulo, inicioMs: Date.parse(p.fin_previsto) };
  const serie = { id: p.serie_id, total: p.serie_total, minutos: p.serie_minutos ?? p.minutos };
  if (p.tipo === 'enfoque') {
    const aj = await leerAjustes(env);
    return { ...base, tipo: 'descanso', minutos: p.serie_n % aj.cada === 0 ? aj.descanso_largo : aj.descanso_corto, serie: { ...serie, n: p.serie_n } };
  }
  return { ...base, tipo: 'enfoque', minutos: serie.minutos, serie: { ...serie, n: p.serie_n + 1 } };
}

/**
 * Los bloques cuya hora de fin ya pasó quedan completados (el reloj no depende de que la app esté abierta).
 * En una serie, el bloque siguiente empieza exactamente cuando terminó el anterior.
 */
async function cerrarVencidos(env: Env, ahoraMs: number) {
  for (let vuelta = 0; vuelta < 60; vuelta++) {
    const p = await env.DB.prepare(
      "SELECT * FROM pomodoro WHERE estado = 'en_curso' AND pausado IS NULL AND fin_previsto <= ?1 ORDER BY fin_previsto LIMIT 1",
    )
      .bind(iso(ahoraMs))
      .first<FilaPomodoro>();
    if (!p) return;
    const r = await env.DB.prepare("UPDATE pomodoro SET estado = 'completado', fin = fin_previsto WHERE id = ?1 AND estado = 'en_curso'").bind(p.id).run();
    if (!r.meta.changes) continue;
    const sig = await siguienteDeSerie(env, p);
    if (sig) await crearBloque(env, sig);
  }
}

export async function activo(env: Env, ahoraMs: number): Promise<FilaPomodoro | null> {
  await cerrarVencidos(env, ahoraMs);
  return env.DB.prepare("SELECT * FROM pomodoro WHERE estado = 'en_curso' ORDER BY inicio DESC LIMIT 1").first<FilaPomodoro>();
}

/** Enfoque de hoy: pomodoros completados y minutos reales (sin pausas). */
export async function deHoy(env: Env, ahoraMs: number): Promise<{ pomodoros: number; minutos: number }> {
  await cerrarVencidos(env, ahoraMs);
  const desde = iso(inicioDia(diaLima(ahoraMs)));
  const r = await env.DB.prepare(
    `SELECT COUNT(*) AS n, COALESCE(SUM(${MINUTOS_SQL}), 0) AS m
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

/**
 * Termina el bloque en curso (y con él, la serie): «registrar» guarda el tiempo real sin las pausas
 * (si fue al menos 1 minuto); «descartar» no cuenta.
 */
export async function terminar(env: Env, modo: 'registrar' | 'descartar', ahoraMs = Date.now()): Promise<FilaPomodoro | null> {
  const p = await activo(env, ahoraMs);
  if (!p) return null;
  const ahora = iso(ahoraMs);
  const finReal = p.pausado ? Date.parse(p.pausado) : ahoraMs;
  const cuenta = modo === 'registrar' && finReal - Date.parse(p.inicio) - (p.pausa_ms ?? 0) >= MIN;
  await env.DB.prepare('UPDATE pomodoro SET estado = ?2, fin = ?3, pausado = NULL WHERE id = ?1')
    .bind(p.id, cuenta ? 'completado' : 'cancelado', iso(finReal))
    .run();
  await cancelarAvisoFin(env, p, ahora);
  return env.DB.prepare('SELECT * FROM pomodoro WHERE id = ?1').bind(p.id).first<FilaPomodoro>();
}

/** Pausa el bloque en curso: el reloj se detiene y el aviso de fin se cancela hasta que continúes. */
export async function pausar(env: Env, ahoraMs = Date.now()): Promise<FilaPomodoro | string> {
  const p = await activo(env, ahoraMs);
  if (!p) return 'No hay nada en marcha.';
  if (p.pausado) return p;
  await env.DB.prepare('UPDATE pomodoro SET pausado = ?2 WHERE id = ?1').bind(p.id, iso(ahoraMs)).run();
  await cancelarAvisoFin(env, p, iso(ahoraMs));
  return (await env.DB.prepare('SELECT * FROM pomodoro WHERE id = ?1').bind(p.id).first<FilaPomodoro>())!;
}

/** Continúa tras una pausa: la hora de fin se corre lo que duró la pausa y se programa un aviso nuevo. */
export async function reanudar(env: Env, ahoraMs = Date.now()): Promise<FilaPomodoro | string> {
  const p = await activo(env, ahoraMs);
  if (!p) return 'No hay nada en marcha.';
  if (!p.pausado) return p;
  const pausa = Math.max(0, ahoraMs - Date.parse(p.pausado));
  const fin = iso(Date.parse(p.fin_previsto) + pausa);
  const avisoFin = crypto.randomUUID();
  await env.DB.prepare('UPDATE pomodoro SET pausado = NULL, pausa_ms = COALESCE(pausa_ms, 0) + ?2, fin_previsto = ?3, aviso_fin = ?4 WHERE id = ?1')
    .bind(p.id, pausa, fin, avisoFin)
    .run();
  await env.DB.prepare(
    `INSERT INTO aviso (id, origen, canal, tema, titulo, detalle, evento, previos, programado, estado, confirmar, prioridad, creado, actualizado)
     VALUES (?1, 'sistema', 'telegram', ?2, ?3, NULL, ?4, '[]', ?4, 'pendiente', 0, 0, ?5, ?5)`,
  )
    .bind(avisoFin, p.tema, p.tipo === 'enfoque' ? 'Pomodoro terminado' : 'Descanso terminado', fin, iso(ahoraMs))
    .run();
  return (await env.DB.prepare('SELECT * FROM pomodoro WHERE id = ?1').bind(p.id).first<FilaPomodoro>())!;
}

/** Inicia un bloque (o una serie de pomodoros). Si había otro en curso, se registra el tiempo que llevaba. */
export async function iniciar(
  env: Env,
  datos: { tipo: 'enfoque' | 'descanso'; aviso_id?: string | null; clase_id?: string | null; minutos?: number; titulo?: string | null; serie?: number },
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
    // Clases de la Executive/IA (ea_clase) o lecciones de la English Academy (in_leccion).
    const tabla = datos.clase_id.startsWith('ENG-') ? 'in_leccion' : 'ea_clase';
    const c = await env.DB.prepare(`SELECT titulo FROM ${tabla} WHERE id = ?1 AND vigente = 1`).bind(datos.clase_id).first<{ titulo: string }>();
    if (!c) return 'La clase no existe.';
    tema = 'estudios';
    titulo = titulo ?? `${datos.clase_id} · ${c.titulo}`;
  }
  const serie = datos.serie ?? 1;
  if (!Number.isInteger(serie) || serie < 1 || serie > 12) return 'Una serie puede tener de 1 a 12 pomodoros.';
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
  const id = await crearBloque(env, {
    tipo: datos.tipo,
    minutos,
    inicioMs: ahoraMs,
    aviso_id: datos.aviso_id ?? null,
    clase_id: datos.clase_id ?? null,
    tema,
    titulo,
    serie: datos.tipo === 'enfoque' && serie > 1 ? { id: crypto.randomUUID(), total: serie, n: 1, minutos } : null,
  });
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
  // En una serie, el bloque siguiente ya empezó solo: el mensaje lo cuenta y ofrece pausar o detener.
  const sigue = p.serie_id
    ? await env.DB.prepare("SELECT * FROM pomodoro WHERE serie_id = ?1 AND inicio = ?2 AND estado = 'en_curso'").bind(p.serie_id, p.fin_previsto).first<FilaPomodoro>()
    : null;
  if (sigue) {
    const fin = cuando(Date.parse(sigue.fin_previsto), ahoraMs);
    return {
      text: [
        p.tipo === 'enfoque' ? `⏱️ Pomodoro ${p.serie_n} de ${p.serie_total} terminado` : `☕ Descanso terminado`,
        '',
        ...lineaQue(p),
        lineaHoy(hoy),
        '',
        sigue.tipo === 'descanso'
          ? `☕ Ya empezó tu descanso de ${sigue.minutos} min (termina ${fin}). Después sigue el pomodoro ${(sigue.serie_n ?? 0) + 1} de ${sigue.serie_total}.`
          : `⏱️ Ya empezó el pomodoro ${sigue.serie_n} de ${sigue.serie_total} · ${sigue.minutos} min (termina ${fin}).`,
      ].join('\n'),
      reply_markup: { inline_keyboard: [[{ text: '⏸ Pausar', callback_data: 'p:p:-' }, { text: '⏹ Detener la serie', callback_data: 'p:t:-' }]] },
    };
  }
  if (p.tipo === 'enfoque') {
    const largo = hoy.pomodoros > 0 && hoy.pomodoros % aj.cada === 0;
    const descanso = largo ? aj.descanso_largo : aj.descanso_corto;
    const botones = [[{ text: `☕ Descanso ${descanso} min`, callback_data: `p:d:${ref}` }, { text: '⏱️ Otro Pomodoro', callback_data: `p:e:${ref}` }]];
    if (p.aviso_id) botones.push([{ text: '✓ Terminé este pendiente', callback_data: `a:hecho:${p.aviso_id}` }]);
    return {
      text: [
        p.serie_total ? `⏱️ ¡Serie terminada! ${p.serie_total} de ${p.serie_total} pomodoros` : '⏱️ ¡Pomodoro terminado!',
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
      p.pausado
        ? `⏸ En pausa · quedan ${duracion(fin - Date.parse(p.pausado))}`
        : p.tipo === 'enfoque'
          ? `⏱️ Pomodoro en marcha · ${p.minutos} min${p.serie_total ? ` · ${p.serie_n} de ${p.serie_total}` : ''}`
          : `☕ Descanso en marcha · ${p.minutos} min`,
      '',
      ...lineaQue(p),
      p.pausado ? 'El reloj está detenido. Continúa cuando quieras.' : `⏰ Termina ${cuando(fin, ahoraMs)}. Te aviso aquí.`,
    ].join('\n'),
    reply_markup: {
      inline_keyboard: [
        p.pausado
          ? [{ text: '▶ Continuar', callback_data: 'p:r:-' }, { text: '⏹ Detener', callback_data: 'p:t:-' }]
          : [{ text: '⏸ Pausar', callback_data: 'p:p:-' }, { text: '⏹ Terminar ya', callback_data: 'p:t:-' }],
        [{ text: '✕ Descartar', callback_data: 'p:x:-' }],
      ],
    },
  };
}

/** Botones de Pomodoro en Telegram: p:e (enfoque), p:d (descanso), p:t (terminar), p:x (descartar). */
export async function callbackPomodoro(env: Env, data: string, ahoraMs = Date.now()): Promise<{ aviso: string; mensaje?: { text: string; reply_markup?: unknown } }> {
  const m = /^p:([edtxpr]):([0-9a-f-]{36}|c(?:SEA|SAI)-\d{3}|-)$/.exec(data);
  if (!m) return { aviso: 'Botón no válido.' };
  if (m[1] === 'p' || m[1] === 'r') {
    const p = await (m[1] === 'p' ? pausar(env, ahoraMs) : reanudar(env, ahoraMs));
    if (typeof p === 'string') return { aviso: p };
    return { aviso: m[1] === 'p' ? '⏸ En pausa' : '▶ ¡Seguimos!', mensaje: textoInicio(p, ahoraMs) };
  }
  // Un UUID también puede empezar con «c»: solo es clase si tiene la forma cSEA-NNN o cSAI-NNN.
  const clase = /^c(?:SEA|SAI)-\d{3}$/.test(m[2]) ? m[2].slice(1) : null;
  const ref = m[2] === '-' || clase ? null : m[2];
  if (m[1] === 't' || m[1] === 'x') {
    const p = await terminar(env, m[1] === 't' ? 'registrar' : 'descartar', ahoraMs);
    if (!p) return { aviso: 'No había nada en marcha.' };
    const hoy = await deHoy(env, ahoraMs);
    const texto =
      m[1] === 'x'
        ? '✕ Descartado. Ese tiempo no cuenta en tus reportes.'
        : p.estado === 'completado'
          ? `⏹ Terminado. Registré ${duracion(Date.parse(p.fin!) - Date.parse(p.inicio) - (p.pausa_ms ?? 0))}.`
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
  id: string;
  aviso_id: string | null;
  clase_id: string | null;
  tema: Tema | null;
  titulo: string | null;
  inicio: string;
  fin: string;
  pausa_ms: number | null;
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
        `SELECT id, aviso_id, clase_id, tema, titulo, inicio, fin, pausa_ms FROM pomodoro
         WHERE tipo = 'enfoque' AND estado = 'completado' AND inicio >= ?1 AND inicio < ?2 ORDER BY inicio`,
      )
        .bind(iso(inicioDia(a)), iso(inicioDia(sumarDias(b, 1))))
        .all<Sesion>()
    ).results;
  const completados = async (a: string, b: string) =>
    (
      await env.DB.prepare(
        "SELECT id, titulo, tema, prioridad, completado FROM aviso WHERE origen = 'arc' AND completado >= ?1 AND completado < ?2 ORDER BY completado DESC",
      )
        .bind(iso(inicioDia(a)), iso(inicioDia(sumarDias(b, 1))))
        .all<{ id: string; titulo: string; tema: Tema | null; prioridad: number; completado: string }>()
    ).results;
  const min = (s: Sesion) => Math.max(0, Math.round((Date.parse(s.fin) - Date.parse(s.inicio) - (s.pausa_ms ?? 0)) / MIN));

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
    // Detalle para «tocar» las tarjetas: cada bloque de enfoque y cada pendiente completado, del más reciente al más antiguo.
    bloques: actual
      .map((s) => ({ id: s.id, titulo: s.titulo ?? 'Enfoque libre', tema: s.tema, clase_id: s.clase_id, inicio: s.inicio, fin: s.fin, minutos: min(s) }))
      .reverse(),
    completados_lista: hechos,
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
    if (b.clase_id != null && (typeof b.clase_id !== 'string' || !(CODIGO_CLASE.test(b.clase_id) || /^ENG-[A-C][12]-\d{3}$/.test(b.clase_id)))) return invalido('Clase no válida.');
    if (b.serie != null && (!Number.isInteger(b.serie) || (b.serie as number) < 1 || (b.serie as number) > 12)) return invalido('Una serie puede tener de 1 a 12 pomodoros.');
    if (b.minutos != null && (!Number.isInteger(b.minutos) || (b.minutos as number) < 1 || (b.minutos as number) > 180)) return invalido('La duración debe ser de 1 a 180 minutos.');
    const p = await iniciar(env, { tipo: b.tipo, aviso_id: (b.aviso_id as string) ?? null, clase_id: (b.clase_id as string) ?? null, serie: (b.serie as number) ?? 1, minutos: b.minutos as number | undefined, titulo: typeof b.titulo === 'string' ? b.titulo : null }, ahoraMs);
    if (typeof p === 'string') return invalido(p);
    return estado();
  }
  if ((path === '/api/private/pomodoro/pausar' || path === '/api/private/pomodoro/reanudar') && request.method === 'POST') {
    const r = await (path.endsWith('pausar') ? pausar(env, ahoraMs) : reanudar(env, ahoraMs));
    if (typeof r === 'string') return invalido(r);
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
  // Borrar un bloque ya registrado: deja de contar en los reportes (y en las horas de estudio de la Academy).
  const borrar = /^\/api\/private\/pomodoro\/bloque\/([0-9a-f-]{36})$/.exec(path);
  if (borrar && request.method === 'DELETE') {
    const r = await env.DB.prepare("UPDATE pomodoro SET estado = 'cancelado' WHERE id = ?1 AND estado = 'completado'").bind(borrar[1]).run();
    if (!r.meta.changes) return error(404, 'not_found', 'private', 'Ese bloque no existe.');
    return json({ ok: true }, { surface: 'private' });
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

