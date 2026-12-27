// Motor de avisos compartido (0.10): recordatorios de ARC por Telegram y avisos de la Academia por ntfy.
// Datos PRIVADOS. El motor corre cada minuto (Cron Trigger) y garantiza:
// - una sola entrega por aviso (reserva con vencimiento antes de enviar),
// - reintentos con espera creciente y, tras 5 fallos, alerta por ntfy sin detalles,
// - respaldo discreto por ntfy si un pendiente de ARC no se confirma en 30 minutos,
// - un latido que el vigía (GitHub Actions) comprueba cada hora.
// Las horas se guardan en UTC; Lima es UTC−5 todo el año.
import { esFrente } from './frentes';
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { ntfy } from './seguimientos';
import { enviarTelegram, telegramListo } from './telegram';
import { esPrioridad, esTema, horarios, hoyLima, limaAMs, parseLinea, sumarDias, type Prioridad, type Tema } from './arc-texto';

const LIMA_MS = -5 * 3_600_000;
const MIN = 60_000;
const DIA = 86_400_000;
const LOTE = 25;
const MAX_INTENTOS = 5;
const RESPALDO_MIN = 30;
export const LATIDO_MAX_MIN = 5;

export const REPETICIONES = ['diario', 'semanal', 'habiles'] as const;
export type Repetir = (typeof REPETICIONES)[number];
export const ACCIONES = ['hecho', 'cerrar', 'posponer1h', 'manana', 'reabrir'] as const;
export type Accion = (typeof ACCIONES)[number];

export interface FilaAviso {
  frente?: string | null;
  id: string;
  origen: 'arc' | 'academia' | 'sistema';
  canal: 'telegram' | 'ntfy';
  tema: Tema | null;
  titulo: string;
  detalle: string | null;
  evento: string | null; // NULL: sin fecha (bandeja de entrada)
  previos: string;
  programado: string | null; // NULL: nada que enviar
  estado: 'pendiente' | 'enviando' | 'enviado' | 'confirmado' | 'cancelado' | 'fallido';
  intentos: number;
  ultimo_error: string | null;
  confirmar: number;
  repetir: Repetir | null;
  bloqueado_hasta: string | null;
  enviado: string | null;
  ultimo_tipo: 'previo' | 'evento' | null;
  respondido: string | null;
  respaldo: string | null;
  telegram_msg: number | null;
  prioridad: Prioridad;
  completado: string | null;
  pomodoros: number; // estimados
  pomodoros_hechos?: number;
  creado: string;
  actualizado: string;
}

const iso = (ms: number) => new Date(ms).toISOString();

function esHabilLima(ms: number): boolean {
  const dia = new Date(ms + LIMA_MS).getUTCDay();
  return dia >= 1 && dia <= 5;
}

/** Próxima entrega de una serie, a partir de su hora base y siempre en el futuro. */
export function siguiente(base: string, repetir: Repetir, ahora: number): string {
  let t = Date.parse(base);
  do {
    if (repetir === 'diario') t += DIA;
    else if (repetir === 'semanal') t += 7 * DIA;
    else
      do t += DIA;
      while (!esHabilLima(t));
  } while (t <= ahora);
  return iso(t);
}

/** Mañana a las 9:00 de Lima. */
export function mananaNueveLima(ahora: number): string {
  const lima = new Date(ahora + LIMA_MS);
  return iso(Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), lima.getUTCDate() + 1, 9, 0) - LIMA_MS);
}

const formatoLima = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
export const horaLima = (fecha: string) => formatoLima.format(new Date(fecha));

export const previosDe = (f: Pick<FilaAviso, 'previos'>): number[] => {
  try {
    const v = JSON.parse(f.previos);
    return Array.isArray(v) ? v.filter((n) => Number.isInteger(n) && n > 0) : [];
  } catch {
    return [];
  }
};

/** Primera entrega de una ocurrencia que aún no pasó (si todas pasaron, la del evento). */
export function primeraEntrega(evento: string, previos: number[], ahora: number): string {
  const ev = Date.parse(evento);
  return iso(horarios(ev, previos).find((t) => t >= ahora) ?? ev);
}

/** Avanza una serie a su próxima ocurrencia futura. */
function avanzarSerie(f: FilaAviso, ahora: number): { evento: string; programado: string } {
  const evento = siguiente(f.evento!, f.repetir!, ahora);
  return { evento, programado: primeraEntrega(evento, previosDe(f), ahora + 1) };
}

export const ETIQUETA_REPETIR: Record<Repetir, string> = { diario: 'cada día', semanal: 'cada semana', habiles: 'cada día hábil' };

async function registrar(env: Env, avisoId: string, canal: string, resultado: 'ok' | 'error' | 'respaldo', detalle: string | null, momento: string) {
  await env.DB.prepare('INSERT INTO aviso_entrega (aviso_id, momento, canal, resultado, detalle) VALUES (?1, ?2, ?3, ?4, ?5)')
    .bind(avisoId, momento, canal, resultado, detalle)
    .run();
}

async function latido(env: Env, momento: string) {
  await env.DB.prepare(
    `INSERT INTO sistema_estado (clave, valor, actualizado) VALUES ('motor_latido', ?1, ?1)
     ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado`,
  )
    .bind(momento)
    .run();
}

export async function ultimoLatido(env: Env): Promise<string | null> {
  const r = await env.DB.prepare("SELECT valor FROM sistema_estado WHERE clave = 'motor_latido'").first<{ valor: string }>();
  return r?.valor ?? null;
}

/** Aviso de respaldo por ntfy: nunca lleva el contenido del pendiente. */
const enlaceAviso = (env: Env, id: string) => `${env.APP_URL}/arc?aviso=${encodeURIComponent(id)}`;
const AVISO_DISCRETO = (env: Env, id: string) => ({
  title: 'ARC · Tienes un pendiente sin confirmar',
  message: 'Toca para verlo en STARK OS o respóndelo en Telegram.',
  click: enlaceAviso(env, id),
  tags: ['bell'],
});

async function entregar(env: Env, f: FilaAviso, tipo: 'previo' | 'evento'): Promise<{ ok: true; mensaje?: number; via: string } | { ok: false; error: string }> {
  if (f.canal === 'telegram') {
    if (telegramListo(env)) {
      const r = await enviarTelegram(env, f, tipo);
      return r.ok ? { ok: true, mensaje: r.mensaje, via: 'telegram' } : { ok: false, error: r.error };
    }
    // Telegram aún sin configurar: aviso discreto por ntfy para que nada se pierda.
    return (await ntfy(env, { ...AVISO_DISCRETO(env, f.id), clase: 'urgente' })) ? { ok: true, via: 'ntfy' } : { ok: false, error: 'sin_canal' };
  }
  const ok = await ntfy(env, {
    clase: 'urgente',
    title: f.titulo,
    message: f.detalle ?? 'Toca para abrirlo en STARK OS.',
    click: enlaceAviso(env, f.id),
    tags: [f.origen === 'academia' ? 'books' : 'bell'],
  });
  return ok ? { ok: true, via: 'ntfy' } : { ok: false, error: 'ntfy' };
}

/** Una vuelta del motor. Devuelve cuántos avisos salieron, fallaron y cuántos respaldos se enviaron. */
export async function ejecutarMotor(env: Env, ahoraMs = Date.now()) {
  const ahora = iso(ahoraMs);
  // El latido va primero: el vigía sabe que el reloj corrió aunque algo falle después.
  await latido(env, ahora);
  const resumen = { enviados: 0, reintentos: 0, fallidos: 0, respaldos: 0 };

  const { results } = await env.DB.prepare(
    `SELECT * FROM aviso
     WHERE programado <= ?1 AND (estado = 'pendiente' OR (estado = 'enviando' AND bloqueado_hasta < ?1))
     ORDER BY programado LIMIT ${LOTE}`,
  )
    .bind(ahora)
    .all<FilaAviso>();

  for (const f of results) {
    // Reserva: si otra vuelta del motor ya lo tomó, este no se envía.
    const reserva = await env.DB.prepare(
      `UPDATE aviso SET estado = 'enviando', bloqueado_hasta = ?2, actualizado = ?3
       WHERE id = ?1 AND (estado = 'pendiente' OR (estado = 'enviando' AND bloqueado_hasta < ?3))`,
    )
      .bind(f.id, iso(ahoraMs + 2 * MIN), ahora)
      .run();
    if (!reserva.meta.changes) continue;

    const programadoMs = Date.parse(f.programado!);
    const tipo = programadoMs < Date.parse(f.evento!) ? 'previo' : 'evento';
    const r = await entregar(env, f, tipo);
    if (r.ok) {
      resumen.enviados++;
      await registrar(env, f.id, r.via, 'ok', tipo, ahora);
      // Tras un aviso previo viene la siguiente entrega de la misma ocurrencia; tras el evento, la serie avanza o termina.
      // Si el motor llegó tarde, se saltan los previos que ya pasaron; el aviso de la hora nunca se salta.
      const base = Math.max(programadoMs, ahoraMs);
      const siguienteEntrega =
        tipo === 'previo' ? (horarios(Date.parse(f.evento!), previosDe(f)).find((t) => t > base) ?? Date.parse(f.evento!)) : undefined;
      let estado: FilaAviso['estado'] = 'enviado';
      let evento = f.evento;
      let programado = f.programado;
      if (siguienteEntrega !== undefined) {
        estado = 'pendiente';
        programado = iso(Math.max(siguienteEntrega, ahoraMs));
      } else if (f.repetir) {
        estado = 'pendiente';
        ({ evento, programado } = avanzarSerie(f, ahoraMs));
      }
      await env.DB.prepare(
        `UPDATE aviso SET estado = ?2, evento = ?3, programado = ?4, enviado = ?5, ultimo_tipo = ?6, intentos = 0, ultimo_error = NULL,
           bloqueado_hasta = NULL, telegram_msg = ?7, actualizado = ?5 WHERE id = ?1`,
      )
        .bind(f.id, estado, evento, programado, ahora, tipo, r.mensaje ?? null)
        .run();
      continue;
    }

    const intentos = f.intentos + 1;
    await registrar(env, f.id, f.canal, 'error', r.error, ahora);
    if (intentos >= MAX_INTENTOS) {
      resumen.fallidos++;
      await env.DB.prepare(
        `UPDATE aviso SET estado = 'fallido', intentos = ?2, ultimo_error = ?3, bloqueado_hasta = NULL, actualizado = ?4 WHERE id = ?1`,
      )
        .bind(f.id, intentos, r.error, ahora)
        .run();
      await ntfy(env, {
        clase: 'urgente',
        title: 'STARK OS · Un aviso no se pudo entregar',
        message: 'Se intentó 5 veces. Toca para revisarlo en STARK OS.',
        click: enlaceAviso(env, f.id),
        tags: ['warning'],
        priority: 4,
      });
    } else {
      resumen.reintentos++;
      const espera = Math.min(2 ** intentos, 30) * MIN;
      await env.DB.prepare(
        `UPDATE aviso SET estado = 'pendiente', programado = ?2, intentos = ?3, ultimo_error = ?4, bloqueado_hasta = NULL, actualizado = ?5
         WHERE id = ?1`,
      )
        .bind(f.id, iso(ahoraMs + espera), intentos, r.error, ahora)
        .run();
    }
  }

  // Respaldo: pendientes de ARC entregados hace más de 30 minutos y sin tu respuesta.
  const limite = iso(ahoraMs - RESPALDO_MIN * MIN);
  const sinRespuesta = await env.DB.prepare(
    `SELECT id FROM aviso
     WHERE confirmar = 1 AND canal = 'telegram' AND ultimo_tipo = 'evento' AND enviado IS NOT NULL AND enviado <= ?1
       AND estado IN ('enviado', 'pendiente', 'enviando')
       AND (respondido IS NULL OR respondido < enviado)
       AND (respaldo IS NULL OR respaldo < enviado)
     LIMIT 10`,
  )
    .bind(limite)
    .all<{ id: string }>();
  for (const { id } of sinRespuesta.results) {
    if (await ntfy(env, { ...AVISO_DISCRETO(env, id), clase: 'urgente' })) {
      resumen.respaldos++;
      await env.DB.prepare('UPDATE aviso SET respaldo = ?2 WHERE id = ?1').bind(id, ahora).run();
      await registrar(env, id, 'ntfy', 'respaldo', null, ahora);
    }
  }
  return resumen;
}

/**
 * Estado y próxima entrega de un pendiente según su fecha. Sin fecha: queda en la bandeja, sin avisos.
 * Si la hora ya pasó, el aviso sale en la próxima vuelta del motor; al reabrir un completado, en cambio,
 * queda abierto como vencido sin avisos tardíos (o, si se repite, pasa a su próxima ocurrencia).
 */
function programar(evento: string | null, previos: number[], repetir: Repetir | null, ahoraMs: number, reabriendo = false) {
  if (!evento) return { estado: 'pendiente' as const, evento: null, programado: null };
  if (reabriendo && Date.parse(evento) <= ahoraMs) {
    if (!repetir) return { estado: 'enviado' as const, evento, programado: evento };
    const sig = siguiente(evento, repetir, ahoraMs);
    return { estado: 'pendiente' as const, evento: sig, programado: primeraEntrega(sig, previos, ahoraMs + 1) };
  }
  return { estado: 'pendiente' as const, evento, programado: primeraEntrega(evento, previos, ahoraMs) };
}

/** Tu respuesta a un aviso, desde Telegram o desde la app. Devuelve la fila actualizada, o null si ya estaba cerrado. */
export async function responder(env: Env, id: string, accion: Accion, ahoraMs = Date.now()): Promise<FilaAviso | null> {
  if (accion === 'reabrir') return reabrir(env, id, ahoraMs);
  const f = await env.DB.prepare('SELECT * FROM aviso WHERE id = ?1').bind(id).first<FilaAviso>();
  if (!f || f.estado === 'cancelado' || f.estado === 'confirmado') return null;
  const ahora = iso(ahoraMs);
  let sql: string;
  let valores: unknown[];
  if (accion === 'cerrar' || (accion === 'hecho' && !f.repetir)) {
    sql = "UPDATE aviso SET estado = 'confirmado', respondido = ?2, completado = ?2, bloqueado_hasta = NULL, actualizado = ?2 WHERE id = ?1";
    valores = [id, ahora];
  } else if (accion === 'hecho' && f.ultimo_tipo === 'evento') {
    // Serie ya avisada a la hora: queda hecha esta vez y sigue programada.
    sql = 'UPDATE aviso SET respondido = ?2, actualizado = ?2 WHERE id = ?1';
    valores = [id, ahora];
  } else if (accion === 'hecho') {
    // Serie hecha antes de su hora (desde un aviso previo o desde la app): se salta a la siguiente ocurrencia.
    const { evento, programado } = avanzarSerie(f, ahoraMs);
    sql = `UPDATE aviso SET estado = 'pendiente', evento = ?3, programado = ?4, respondido = ?2, ultimo_tipo = NULL, intentos = 0,
             bloqueado_hasta = NULL, actualizado = ?2 WHERE id = ?1`;
    valores = [id, ahora, evento, programado];
  } else {
    if (!f.evento) return null; // sin fecha no hay aviso que posponer
    const nueva = accion === 'posponer1h' ? iso(ahoraMs + 60 * MIN) : mananaNueveLima(ahoraMs);
    // Posponer repite el aviso más tarde; la hora del compromiso y la de la serie no cambian.
    sql = `UPDATE aviso SET estado = 'pendiente', programado = ?3, respondido = ?2, intentos = 0, ultimo_error = NULL,
             bloqueado_hasta = NULL, actualizado = ?2 WHERE id = ?1`;
    valores = [id, ahora, nueva];
  }
  await env.DB.prepare(sql)
    .bind(...valores)
    .run();
  return env.DB.prepare('SELECT * FROM aviso WHERE id = ?1').bind(id).first<FilaAviso>();
}

/** Desmarca un pendiente completado: vuelve a su lista y, si su hora aún no llega, a sus avisos. */
async function reabrir(env: Env, id: string, ahoraMs: number): Promise<FilaAviso | null> {
  const f = await env.DB.prepare('SELECT * FROM aviso WHERE id = ?1').bind(id).first<FilaAviso>();
  if (!f || f.estado !== 'confirmado') return null;
  const p = programar(f.evento, previosDe(f), f.repetir, ahoraMs, true);
  await env.DB.prepare(
    `UPDATE aviso SET estado = ?2, evento = ?3, programado = ?4, completado = NULL, ultimo_tipo = NULL, intentos = 0, ultimo_error = NULL,
       bloqueado_hasta = NULL, actualizado = ?5 WHERE id = ?1`,
  )
    .bind(id, p.estado, p.evento, p.programado, iso(ahoraMs))
    .run();
  return env.DB.prepare('SELECT * FROM aviso WHERE id = ?1').bind(id).first<FilaAviso>();
}

export interface NuevoAviso {
  origen: 'arc' | 'academia';
  tema?: Tema | null;
  titulo: string;
  detalle?: string | null;
  evento: string | null;
  previos?: number[];
  confirmar?: boolean;
  repetir?: Repetir | null;
  prioridad?: Prioridad;
  frente?: string | null;
}

/** Valida y guarda un aviso. ARC sale por Telegram; la Academia, por ntfy (decisión del propietario). */
export async function crearAviso(env: Env, datos: NuevoAviso, ahoraMs = Date.now()): Promise<FilaAviso> {
  const id = crypto.randomUUID();
  const ahora = iso(ahoraMs);
  const canal = datos.origen === 'arc' ? 'telegram' : 'ntfy';
  const confirmar = datos.confirmar ?? datos.origen === 'arc';
  const previos = datos.evento ? [...new Set(datos.previos ?? [])].sort((a, b) => b - a) : [];
  const repetir = datos.evento ? (datos.repetir ?? null) : null;
  const p = programar(datos.evento, previos, repetir, ahoraMs);
  await env.DB.prepare(
    `INSERT INTO aviso (id, origen, canal, tema, titulo, detalle, evento, previos, programado, estado, confirmar, repetir, prioridad, creado, actualizado, frente)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?14, ?15)`,
  )
    .bind(
      id,
      datos.origen,
      canal,
      datos.tema ?? null,
      datos.titulo,
      datos.detalle ?? null,
      p.evento,
      JSON.stringify(previos),
      p.programado,
      p.estado,
      confirmar ? 1 : 0,
      repetir,
      datos.prioridad ?? 0,
      ahora,
      esFrente(datos.frente) ? datos.frente : null,
    )
    .run();
  return (await env.DB.prepare('SELECT * FROM aviso WHERE id = ?1').bind(id).first<FilaAviso>())!;
}

/** Lo que ARC entiende de una línea en lenguaje natural (vista previa del botón + y alta rápida). */
export function interpretar(texto: string, ahoraMs: number) {
  const l = parseLinea(texto, ahoraMs);
  let evento: string | null = null;
  if (l.fecha || l.hora) {
    const hora = l.hora ?? { h: 9, min: 0 };
    let fecha = l.fecha ?? hoyLima(ahoraMs);
    // «16:00» sin día: hoy si aún no pasó; si ya pasó, mañana.
    if (!l.fecha && limaAMs(fecha, hora) <= ahoraMs) fecha = sumarDias(fecha, 1);
    evento = iso(limaAMs(fecha, hora));
  }
  return {
    titulo: l.titulo.slice(0, 200),
    tema: l.tema ?? null,
    trabajo: Boolean(l.trabajo),
    prioridad: (l.prioridad ?? 0) as Prioridad,
    evento,
    detalle: l.observacion?.slice(0, 1000) ?? null,
  };
}

function validarEvento(v: unknown, ahoraMs: number): string | null | { error: string } {
  if (v === null) return null;
  if (typeof v !== 'string' || Number.isNaN(Date.parse(v))) return { error: 'La fecha no es válida.' };
  const t = Date.parse(v);
  if (t < ahoraMs - DIA || t > ahoraMs + 400 * DIA) return { error: 'La fecha debe estar entre ayer y los próximos 400 días.' };
  return iso(t);
}
function validarPrevios(v: unknown): number[] | string {
  if (!Array.isArray(v) || v.length > 3 || v.some((p) => !Number.isInteger(p) || p <= 0 || p > 30 * 1440))
    return 'Los avisos previos son hasta 3, en minutos, de 1 minuto a 30 días.';
  return v as number[];
}
function validarDetalle(v: unknown): string | null | undefined {
  if (v == null) return null;
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t.length > 1000 ? undefined : t || null;
}

export function validarNuevo(body: unknown, ahoraMs = Date.now()): NuevoAviso | string {
  if (!body || typeof body !== 'object') return 'Datos inválidos.';
  const b = { ...(body as Record<string, unknown>) };
  if (b.origen !== 'arc' && b.origen !== 'academia') return 'El origen debe ser arc o academia.';
  // Alta en lenguaje natural: lo que no venga explícito se toma del texto.
  if (typeof b.texto === 'string' && b.texto.trim()) {
    if (b.texto.length > 1200) return 'El texto es demasiado largo.';
    const l = interpretar(b.texto, ahoraMs);
    if (b.titulo == null) b.titulo = l.titulo;
    if (b.tema == null && l.tema) b.tema = l.tema;
    if (b.prioridad == null && l.prioridad) b.prioridad = l.prioridad;
    if (b.detalle == null && l.detalle) b.detalle = l.detalle;
    if (b.evento === undefined) b.evento = l.evento;
  }
  // Fecha de la vista desde la que se anotó (p. ej. «Hoy»): solo si no se eligió ni se escribió otra.
  if (b.evento == null && b.eventoDefecto != null && !(typeof b.texto === 'string' && interpretar(b.texto, ahoraMs).evento)) b.evento = b.eventoDefecto;
  const titulo = typeof b.titulo === 'string' ? b.titulo.trim() : '';
  if (!titulo || titulo.length > 200) return 'El título es obligatorio (hasta 200 caracteres).';
  const detalle = validarDetalle(b.detalle);
  if (detalle === undefined) return 'El detalle admite hasta 1000 caracteres.';
  const evento = validarEvento(b.evento ?? null, ahoraMs);
  if (evento && typeof evento === 'object') return evento.error;
  if (b.repetir != null && !REPETICIONES.includes(b.repetir as Repetir)) return 'Repetición no válida.';
  if (b.repetir != null && !evento) return 'Para repetirse, el pendiente necesita fecha.';
  if (b.confirmar != null && typeof b.confirmar !== 'boolean') return 'confirmar debe ser verdadero o falso.';
  if (b.tema != null && !esTema(b.tema)) return 'Tema no válido.';
  if (b.prioridad != null && !esPrioridad(b.prioridad)) return 'Prioridad no válida (0 a 3).';
  const previos = validarPrevios(b.previos ?? []);
  if (typeof previos === 'string') return previos;
  if (previos.length && !evento) return 'Los avisos previos necesitan una fecha.';
  return {
    origen: b.origen,
    tema: (b.tema as Tema | null) ?? null,
    previos,
    titulo,
    detalle,
    evento: evento as string | null,
    confirmar: b.confirmar as boolean | undefined,
    repetir: (b.repetir as Repetir | null) ?? null,
    prioridad: (b.prioridad as Prioridad | undefined) ?? 0,
    frente: esFrente(b.frente) ? b.frente : null,
  };
}

/** Cambios desde la app: solo los campos que vienen. Fecha, avisos previos y repetición se vuelven a programar juntos. */
export async function editarAviso(env: Env, id: string, body: unknown, ahoraMs = Date.now()): Promise<FilaAviso | string | null> {
  if (!body || typeof body !== 'object') return 'Datos inválidos.';
  const b = body as Record<string, unknown>;
  const f = await env.DB.prepare('SELECT * FROM aviso WHERE id = ?1').bind(id).first<FilaAviso>();
  if (!f || f.estado === 'cancelado') return null;
  const campos: Record<string, unknown> = {};
  if ('titulo' in b) {
    const t = typeof b.titulo === 'string' ? b.titulo.trim() : '';
    if (!t || t.length > 200) return 'El título es obligatorio (hasta 200 caracteres).';
    campos.titulo = t;
  }
  if ('detalle' in b) {
    const d = validarDetalle(b.detalle);
    if (d === undefined) return 'La nota admite hasta 1000 caracteres.';
    campos.detalle = d;
  }
  if ('tema' in b) {
    if (b.tema !== null && !esTema(b.tema)) return 'Tema no válido.';
    campos.tema = b.tema;
  }
  if ('prioridad' in b) {
    if (!esPrioridad(b.prioridad)) return 'Prioridad no válida (0 a 3).';
    campos.prioridad = b.prioridad;
  }
  if ('frente' in b) {
    if (b.frente !== null && !esFrente(b.frente)) return 'Frente no válido.';
    campos.frente = b.frente;
  }
  if ('pomodoros' in b) {
    if (!Number.isInteger(b.pomodoros) || (b.pomodoros as number) < 0 || (b.pomodoros as number) > 50) return 'Los pomodoros estimados van de 0 a 50.';
    campos.pomodoros = b.pomodoros;
  }
  const reprograma = 'evento' in b || 'previos' in b || 'repetir' in b;
  if (reprograma) {
    let evento = f.evento;
    if ('evento' in b) {
      const e = validarEvento(b.evento, ahoraMs);
      if (e && typeof e === 'object') return e.error;
      evento = e;
    }
    let previos = previosDe(f);
    if ('previos' in b) {
      const p = validarPrevios(b.previos);
      if (typeof p === 'string') return p;
      previos = [...new Set(p)].sort((x, y) => y - x);
    }
    let repetir = f.repetir;
    if ('repetir' in b) {
      if (b.repetir !== null && !REPETICIONES.includes(b.repetir as Repetir)) return 'Repetición no válida.';
      repetir = b.repetir as Repetir | null;
    }
    if (!evento) {
      if ('repetir' in b && repetir) return 'Para repetirse, el pendiente necesita fecha.';
      if ('previos' in b && previos.length) return 'Los avisos previos necesitan una fecha.';
      previos = [];
      repetir = null;
    }
    campos.previos = JSON.stringify(previos);
    campos.repetir = repetir;
    if (f.estado === 'confirmado') campos.evento = evento;
    else {
      const p = programar(evento, previos, repetir, ahoraMs);
      Object.assign(campos, { evento: p.evento, programado: p.programado, estado: p.estado, intentos: 0, ultimo_error: null, ultimo_tipo: null, bloqueado_hasta: null });
    }
  }
  const claves = Object.keys(campos);
  if (!claves.length) return 'No hay cambios.';
  const sets = claves.map((c, i) => `${c} = ?${i + 2}`).join(', ');
  await env.DB.prepare(`UPDATE aviso SET ${sets}, actualizado = ?${claves.length + 2} WHERE id = ?1`)
    .bind(id, ...claves.map((c) => campos[c]), iso(ahoraMs))
    .run();
  return env.DB.prepare('SELECT * FROM aviso WHERE id = ?1').bind(id).first<FilaAviso>();
}

/** Inicio del día de hoy en Lima, en ms. */
const inicioHoyLima = (ahoraMs: number) => limaAMs(hoyLima(ahoraMs), { h: 0, min: 0 });

/** «Reprogramar» de las vencidas: todas a hoy (a la misma hora, o la próxima hora en punto si ya pasó) o a mañana. */
export async function reprogramarVencidas(env: Env, a: 'hoy' | 'manana', ahoraMs = Date.now()): Promise<number> {
  const { results } = await env.DB.prepare(
    `SELECT * FROM aviso WHERE origen = 'arc' AND estado IN ('pendiente', 'enviando', 'enviado', 'fallido')
       AND evento IS NOT NULL AND evento < ?1`,
  )
    .bind(iso(ahoraMs))
    .all<FilaAviso>();
  const hoy = inicioHoyLima(ahoraMs);
  for (const f of results) {
    const horaDelDia = (((Date.parse(f.evento!) - hoy) % DIA) + DIA) % DIA;
    let nuevo = hoy + horaDelDia + (a === 'manana' ? DIA : 0);
    if (nuevo <= ahoraMs) nuevo = Math.ceil((ahoraMs + MIN) / 3_600_000) * 3_600_000;
    const p = programar(iso(nuevo), previosDe(f), f.repetir, ahoraMs);
    await env.DB.prepare(
      `UPDATE aviso SET estado = ?2, evento = ?3, programado = ?4, intentos = 0, ultimo_error = NULL, ultimo_tipo = NULL,
         bloqueado_hasta = NULL, actualizado = ?5 WHERE id = ?1`,
    )
      .bind(f.id, p.estado, p.evento, p.programado, iso(ahoraMs))
      .run();
  }
  return results.length;
}

interface FilaSubtarea {
  id: number;
  aviso_id: string;
  texto: string;
  hecho: number;
  orden: number;
}
const MAX_SUBTAREAS = 30;

async function subtareasDe(env: Env, ids: string[]): Promise<Map<string, { id: number; texto: string; hecho: boolean }[]>> {
  const mapa = new Map<string, { id: number; texto: string; hecho: boolean }[]>();
  if (!ids.length) return mapa;
  const { results } = await env.DB.prepare(
    'SELECT * FROM aviso_subtarea WHERE aviso_id IN (SELECT value FROM json_each(?1)) ORDER BY orden, id',
  )
    .bind(JSON.stringify(ids))
    .all<FilaSubtarea>();
  for (const s of results) {
    const lista = mapa.get(s.aviso_id) ?? [];
    lista.push({ id: s.id, texto: s.texto, hecho: Boolean(s.hecho) });
    mapa.set(s.aviso_id, lista);
  }
  return mapa;
}

const PUBLICOS =
  "id, origen, canal, tema, titulo, detalle, evento, previos, programado, estado, intentos, confirmar, repetir, enviado, ultimo_tipo, respondido, respaldo, prioridad, completado, pomodoros, (SELECT COUNT(*) FROM pomodoro p WHERE p.aviso_id = aviso.id AND p.tipo = 'enfoque' AND p.estado = 'completado') AS pomodoros_hechos, creado";
const publico = (f: FilaAviso, subtareas: { id: number; texto: string; hecho: boolean }[] = []) => ({
  id: f.id,
  origen: f.origen,
  canal: f.canal,
  tema: f.tema,
  titulo: f.titulo,
  detalle: f.detalle,
  evento: f.evento,
  previos: previosDe(f),
  programado: f.programado,
  estado: f.estado,
  intentos: f.intentos,
  confirmar: Boolean(f.confirmar),
  repetir: f.repetir,
  enviado: f.enviado,
  ultimo_tipo: f.ultimo_tipo,
  respondido: f.respondido,
  respaldo: f.respaldo,
  prioridad: f.prioridad ?? 0,
  completado: f.completado,
  pomodoros: f.pomodoros ?? 0,
  pomodoros_hechos: f.pomodoros_hechos ?? 0,
  subtareas,
  creado: f.creado,
});

async function avisoCompleto(env: Env, id: string, status = 200): Promise<Response> {
  const f = await env.DB.prepare(`SELECT ${PUBLICOS} FROM aviso WHERE id = ?1`).bind(id).first<FilaAviso>();
  if (!f) return error(404, 'not_found', 'private', 'El pendiente no existe.');
  const subs = await subtareasDe(env, [id]);
  return json({ ok: true, aviso: publico(f, subs.get(id)) }, { status, surface: 'private' });
}

const NO_EXISTE = () => error(404, 'not_found', 'private', 'El pendiente no existe o ya está cerrado.');
const INVALIDO = (m: string) => error(400, 'invalid', 'private', m);
const METODO = () => error(405, 'method_not_allowed', 'private', 'Método no permitido.');

/** Rutas privadas /api/private/avisos (con passkey). */
export async function rutasAvisos(request: Request, env: Env, path: string): Promise<Response | null> {
  if (path !== '/api/private/avisos' && !path.startsWith('/api/private/avisos/')) return null;
  if (request.method !== 'GET' && !sameOrigin(request)) return error(403, 'forbidden_origin', 'private', 'Origen no permitido.');
  const cuerpo = async () => (await request.json().catch(() => null)) as Record<string, unknown> | null;

  if (path === '/api/private/avisos') {
    if (request.method === 'GET') {
      const origen = new URL(request.url).searchParams.get('origen');
      const filtro = origen === 'arc' || origen === 'academia' ? `AND origen = '${origen}'` : '';
      // Abiertos (todos) y los últimos 100 completados.
      const { results } = await env.DB.prepare(
        `SELECT ${PUBLICOS} FROM aviso WHERE estado IN ('pendiente', 'enviando', 'enviado', 'fallido') ${filtro}
         UNION ALL
         SELECT * FROM (SELECT ${PUBLICOS} FROM aviso WHERE estado = 'confirmado' ${filtro} ORDER BY completado DESC LIMIT 100)`,
      ).all<FilaAviso>();
      results.sort((a, b) => (a.evento ?? '9').localeCompare(b.evento ?? '9'));
      const subs = await subtareasDe(env, results.map((f) => f.id));
      const ultimo = await ultimoLatido(env);
      return json(
        {
          ok: true,
          avisos: results.map((f) => publico(f, subs.get(f.id))),
          motor: { ultimo, atrasado: !ultimo || Date.now() - Date.parse(ultimo) > LATIDO_MAX_MIN * MIN },
          telegram: telegramListo(env),
        },
        { surface: 'private' },
      );
    }
    if (request.method === 'POST') {
      const datos = validarNuevo(await cuerpo());
      if (typeof datos === 'string') return INVALIDO(datos);
      const f = await crearAviso(env, datos);
      return avisoCompleto(env, f.id, 201);
    }
    return METODO();
  }

  if (path === '/api/private/avisos/interpretar') {
    if (request.method !== 'POST') return METODO();
    const b = await cuerpo();
    if (typeof b?.texto !== 'string' || b.texto.length > 1200) return INVALIDO('Texto no válido.');
    return json({ ok: true, ...interpretar(b.texto, Date.now()) }, { surface: 'private' });
  }

  if (path === '/api/private/avisos/limpiar-completados') {
    if (request.method !== 'POST') return METODO();
    const ids = await env.DB.prepare("SELECT id FROM aviso WHERE origen = 'arc' AND estado = 'confirmado'").all<{ id: string }>();
    // Eliminar un completado también lo quita de los reportes.
    await env.DB.prepare("UPDATE aviso SET estado = 'cancelado', completado = NULL, actualizado = ?1 WHERE origen = 'arc' AND estado = 'confirmado'")
      .bind(new Date().toISOString())
      .run();
    await env.DB.prepare('DELETE FROM aviso_subtarea WHERE aviso_id IN (SELECT value FROM json_each(?1))')
      .bind(JSON.stringify(ids.results.map((r) => r.id)))
      .run();
    return json({ ok: true, eliminados: ids.results.length }, { surface: 'private' });
  }

  if (path === '/api/private/avisos/reprogramar') {
    if (request.method !== 'POST') return METODO();
    const b = await cuerpo();
    if (b?.a !== 'hoy' && b?.a !== 'manana') return INVALIDO('Elige hoy o mañana.');
    return json({ ok: true, movidos: await reprogramarVencidas(env, b.a) }, { surface: 'private' });
  }

  const m = /^\/api\/private\/avisos\/([0-9a-f-]{36})(?:\/(accion|subtareas)(?:\/(\d{1,9}))?)?$/.exec(path);
  if (!m) return error(404, 'not_found', 'private', 'Ruta no encontrada.');
  const [, id, sub, sid] = m;

  if (sub === 'accion') {
    if (request.method !== 'POST' || sid) return METODO();
    const body = await cuerpo();
    if (!body || !ACCIONES.includes(body.accion as Accion)) return INVALIDO('Acción no válida.');
    const f = await responder(env, id, body.accion as Accion);
    if (!f) return NO_EXISTE();
    return avisoCompleto(env, id);
  }

  if (sub === 'subtareas') {
    const existe = await env.DB.prepare("SELECT 1 AS si FROM aviso WHERE id = ?1 AND estado != 'cancelado'").bind(id).first();
    if (!existe) return NO_EXISTE();
    if (!sid) {
      if (request.method !== 'POST') return METODO();
      const b = await cuerpo();
      const texto = typeof b?.texto === 'string' ? b.texto.trim() : '';
      if (!texto || texto.length > 200) return INVALIDO('La subtarea necesita texto (hasta 200 caracteres).');
      const n = await env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(orden), 0) AS max FROM aviso_subtarea WHERE aviso_id = ?1')
        .bind(id)
        .first<{ n: number; max: number }>();
      if ((n?.n ?? 0) >= MAX_SUBTAREAS) return INVALIDO(`Hasta ${MAX_SUBTAREAS} subtareas por pendiente.`);
      await env.DB.prepare('INSERT INTO aviso_subtarea (aviso_id, texto, orden, creado) VALUES (?1, ?2, ?3, ?4)')
        .bind(id, texto, (n?.max ?? 0) + 1, new Date().toISOString())
        .run();
      return avisoCompleto(env, id, 201);
    }
    if (request.method === 'DELETE') {
      await env.DB.prepare('DELETE FROM aviso_subtarea WHERE id = ?1 AND aviso_id = ?2').bind(Number(sid), id).run();
      return avisoCompleto(env, id);
    }
    if (request.method === 'PATCH') {
      const b = await cuerpo();
      if (typeof b?.hecho === 'boolean') {
        await env.DB.prepare('UPDATE aviso_subtarea SET hecho = ?3 WHERE id = ?1 AND aviso_id = ?2').bind(Number(sid), id, b.hecho ? 1 : 0).run();
      }
      if (b && 'texto' in b) {
        const texto = typeof b.texto === 'string' ? b.texto.trim() : '';
        if (!texto || texto.length > 200) return INVALIDO('La subtarea necesita texto (hasta 200 caracteres).');
        await env.DB.prepare('UPDATE aviso_subtarea SET texto = ?3 WHERE id = ?1 AND aviso_id = ?2').bind(Number(sid), id, texto).run();
      }
      return avisoCompleto(env, id);
    }
    return METODO();
  }

  if (request.method === 'PATCH') {
    const r = await editarAviso(env, id, await cuerpo());
    if (r === null) return NO_EXISTE();
    if (typeof r === 'string') return INVALIDO(r);
    return avisoCompleto(env, id);
  }
  if (request.method !== 'DELETE') return METODO();
  const r = await env.DB.prepare(
    "UPDATE aviso SET estado = 'cancelado', bloqueado_hasta = NULL, actualizado = ?2 WHERE id = ?1 AND estado NOT IN ('cancelado', 'confirmado')",
  )
    .bind(id, new Date().toISOString())
    .run();
  if (!r.meta.changes) {
    // Un completado también se puede borrar de la lista.
    // (incluye los que se borraron antes pero aún figuraban en los reportes).
    const c = await env.DB.prepare(
      "UPDATE aviso SET estado = 'cancelado', completado = NULL, actualizado = ?2 WHERE id = ?1 AND (estado = 'confirmado' OR completado IS NOT NULL)",
    )
      .bind(id, new Date().toISOString())
      .run();
    if (!c.meta.changes) return NO_EXISTE();
  }
  await env.DB.prepare('DELETE FROM aviso_subtarea WHERE aviso_id = ?1').bind(id).run();
  return json({ ok: true }, { surface: 'private' });
}

/** Estado público del motor para el vigía: solo la hora del último latido, sin datos personales. */
export async function estadoMotor(env: Env): Promise<Response> {
  const ultimo = await ultimoLatido(env);
  const atrasado = !ultimo || Date.now() - Date.parse(ultimo) > LATIDO_MAX_MIN * MIN;
  return json({ ok: true, ultimo, atrasado }, { surface: 'private' });
}
