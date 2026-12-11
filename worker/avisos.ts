// Motor de avisos compartido (0.10): recordatorios de ARC por Telegram y avisos de la Academia por ntfy.
// Datos PRIVADOS. El motor corre cada minuto (Cron Trigger) y garantiza:
// - una sola entrega por aviso (reserva con vencimiento antes de enviar),
// - reintentos con espera creciente y, tras 5 fallos, alerta por ntfy sin detalles,
// - respaldo discreto por ntfy si un pendiente de ARC no se confirma en 30 minutos,
// - un latido que el vigía (GitHub Actions) comprueba cada hora.
// Las horas se guardan en UTC; Lima es UTC−5 todo el año.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { ntfy } from './seguimientos';
import { enviarTelegram, telegramListo } from './telegram';
import { esTema, horarios, type Tema } from './arc-texto';

const LIMA_MS = -5 * 3_600_000;
const MIN = 60_000;
const DIA = 86_400_000;
const LOTE = 25;
const MAX_INTENTOS = 5;
const RESPALDO_MIN = 30;
export const LATIDO_MAX_MIN = 5;

export const REPETICIONES = ['diario', 'semanal', 'habiles'] as const;
export type Repetir = (typeof REPETICIONES)[number];
export const ACCIONES = ['hecho', 'cerrar', 'posponer1h', 'manana'] as const;
export type Accion = (typeof ACCIONES)[number];

export interface FilaAviso {
  id: string;
  origen: 'arc' | 'academia' | 'sistema';
  canal: 'telegram' | 'ntfy';
  tema: Tema | null;
  titulo: string;
  detalle: string | null;
  evento: string;
  previos: string;
  programado: string;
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
  const evento = siguiente(f.evento, f.repetir!, ahora);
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
const AVISO_DISCRETO = (env: Env) => ({
  title: 'ARC · Tienes un pendiente sin confirmar',
  message: 'Ábrelo en Telegram para responder.',
  click: env.APP_URL,
  tags: ['bell'],
});

async function entregar(env: Env, f: FilaAviso, tipo: 'previo' | 'evento'): Promise<{ ok: true; mensaje?: number; via: string } | { ok: false; error: string }> {
  if (f.canal === 'telegram') {
    if (telegramListo(env)) {
      const r = await enviarTelegram(env, f, tipo);
      return r.ok ? { ok: true, mensaje: r.mensaje, via: 'telegram' } : { ok: false, error: r.error };
    }
    // Telegram aún sin configurar: aviso discreto por ntfy para que nada se pierda.
    return (await ntfy(env, AVISO_DISCRETO(env))) ? { ok: true, via: 'ntfy' } : { ok: false, error: 'sin_canal' };
  }
  const ok = await ntfy(env, {
    title: f.titulo,
    message: f.detalle ?? 'Toca para abrir STARK OS.',
    click: env.APP_URL,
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

    const programadoMs = Date.parse(f.programado);
    const tipo = programadoMs < Date.parse(f.evento) ? 'previo' : 'evento';
    const r = await entregar(env, f, tipo);
    if (r.ok) {
      resumen.enviados++;
      await registrar(env, f.id, r.via, 'ok', tipo, ahora);
      // Tras un aviso previo viene la siguiente entrega de la misma ocurrencia; tras el evento, la serie avanza o termina.
      // Si el motor llegó tarde, se saltan los previos que ya pasaron; el aviso de la hora nunca se salta.
      const base = Math.max(programadoMs, ahoraMs);
      const siguienteEntrega =
        tipo === 'previo' ? (horarios(Date.parse(f.evento), previosDe(f)).find((t) => t > base) ?? Date.parse(f.evento)) : undefined;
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
        title: 'STARK OS · Un aviso no se pudo entregar',
        message: 'Se intentó 5 veces. Revísalo en STARK OS.',
        click: env.APP_URL,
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
    if (await ntfy(env, AVISO_DISCRETO(env))) {
      resumen.respaldos++;
      await env.DB.prepare('UPDATE aviso SET respaldo = ?2 WHERE id = ?1').bind(id, ahora).run();
      await registrar(env, id, 'ntfy', 'respaldo', null, ahora);
    }
  }
  return resumen;
}

/** Tu respuesta a un aviso, desde Telegram o desde la app. Devuelve la fila actualizada, o null si ya estaba cerrado. */
export async function responder(env: Env, id: string, accion: Accion, ahoraMs = Date.now()): Promise<FilaAviso | null> {
  const f = await env.DB.prepare('SELECT * FROM aviso WHERE id = ?1').bind(id).first<FilaAviso>();
  if (!f || f.estado === 'cancelado' || f.estado === 'confirmado') return null;
  const ahora = iso(ahoraMs);
  let sql: string;
  let valores: unknown[];
  if (accion === 'cerrar' || (accion === 'hecho' && !f.repetir)) {
    sql = "UPDATE aviso SET estado = 'confirmado', respondido = ?2, bloqueado_hasta = NULL, actualizado = ?2 WHERE id = ?1";
    valores = [id, ahora];
  } else if (accion === 'hecho' && f.ultimo_tipo === 'evento') {
    // Serie ya avisada a la hora: queda hecha esta vez y sigue programada.
    sql = 'UPDATE aviso SET respondido = ?2, actualizado = ?2 WHERE id = ?1';
    valores = [id, ahora];
  } else if (accion === 'hecho') {
    // Serie hecha antes de su hora (desde un aviso previo): se salta a la siguiente ocurrencia.
    const { evento, programado } = avanzarSerie(f, ahoraMs);
    sql = `UPDATE aviso SET estado = 'pendiente', evento = ?3, programado = ?4, respondido = ?2, ultimo_tipo = NULL, intentos = 0,
             bloqueado_hasta = NULL, actualizado = ?2 WHERE id = ?1`;
    valores = [id, ahora, evento, programado];
  } else {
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

export interface NuevoAviso {
  origen: 'arc' | 'academia';
  tema?: Tema | null;
  titulo: string;
  detalle?: string | null;
  evento: string;
  previos?: number[];
  confirmar?: boolean;
  repetir?: Repetir | null;
}

/** Valida y guarda un aviso. ARC sale por Telegram; la Academia, por ntfy (decisión del propietario). */
export async function crearAviso(env: Env, datos: NuevoAviso, ahoraMs = Date.now()): Promise<FilaAviso> {
  const id = crypto.randomUUID();
  const ahora = iso(ahoraMs);
  const canal = datos.origen === 'arc' ? 'telegram' : 'ntfy';
  const confirmar = datos.confirmar ?? datos.origen === 'arc';
  const previos = [...new Set(datos.previos ?? [])].sort((a, b) => b - a);
  const programado = primeraEntrega(datos.evento, previos, ahoraMs);
  await env.DB.prepare(
    `INSERT INTO aviso (id, origen, canal, tema, titulo, detalle, evento, previos, programado, confirmar, repetir, creado, actualizado)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)`,
  )
    .bind(
      id,
      datos.origen,
      canal,
      datos.tema ?? null,
      datos.titulo,
      datos.detalle ?? null,
      datos.evento,
      JSON.stringify(previos),
      programado,
      confirmar ? 1 : 0,
      datos.repetir ?? null,
      ahora,
    )
    .run();
  return (await env.DB.prepare('SELECT * FROM aviso WHERE id = ?1').bind(id).first<FilaAviso>())!;
}

export function validarNuevo(body: unknown, ahoraMs = Date.now()): NuevoAviso | string {
  if (!body || typeof body !== 'object') return 'Datos inválidos.';
  const b = body as Record<string, unknown>;
  if (b.origen !== 'arc' && b.origen !== 'academia') return 'El origen debe ser arc o academia.';
  const titulo = typeof b.titulo === 'string' ? b.titulo.trim() : '';
  if (!titulo || titulo.length > 200) return 'El título es obligatorio (hasta 200 caracteres).';
  const detalle = b.detalle == null ? null : typeof b.detalle === 'string' ? b.detalle.trim() : undefined;
  if (detalle === undefined || (detalle && detalle.length > 1000)) return 'El detalle admite hasta 1000 caracteres.';
  if (typeof b.evento !== 'string' || Number.isNaN(Date.parse(b.evento))) return 'La fecha no es válida.';
  const t = Date.parse(b.evento);
  if (t < ahoraMs - DIA || t > ahoraMs + 400 * DIA) return 'La fecha debe estar entre ayer y los próximos 400 días.';
  if (b.repetir != null && !REPETICIONES.includes(b.repetir as Repetir)) return 'Repetición no válida.';
  if (b.confirmar != null && typeof b.confirmar !== 'boolean') return 'confirmar debe ser verdadero o falso.';
  if (b.tema != null && !esTema(b.tema)) return 'Tema no válido.';
  const previos = b.previos ?? [];
  if (!Array.isArray(previos) || previos.length > 3 || previos.some((p) => !Number.isInteger(p) || p <= 0 || p > 30 * 1440))
    return 'Los avisos previos son hasta 3, en minutos, de 1 minuto a 30 días.';
  return {
    origen: b.origen,
    tema: (b.tema as Tema | null) ?? null,
    previos: previos as number[],
    titulo,
    detalle: detalle || null,
    evento: iso(t),
    confirmar: b.confirmar as boolean | undefined,
    repetir: (b.repetir as Repetir | null) ?? null,
  };
}

const PUBLICOS =
  'id, origen, canal, tema, titulo, detalle, evento, previos, programado, estado, intentos, confirmar, repetir, enviado, ultimo_tipo, respondido, respaldo, creado';
const publico = (f: FilaAviso) => ({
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
  creado: f.creado,
});

/** Rutas privadas /api/private/avisos (con passkey). */
export async function rutasAvisos(request: Request, env: Env, path: string): Promise<Response | null> {
  if (path !== '/api/private/avisos' && !path.startsWith('/api/private/avisos/')) return null;
  if (request.method !== 'GET' && !sameOrigin(request)) return error(403, 'forbidden_origin', 'private', 'Origen no permitido.');

  if (path === '/api/private/avisos') {
    if (request.method === 'GET') {
      const { results } = await env.DB.prepare(
        `SELECT ${PUBLICOS} FROM aviso
         ORDER BY CASE WHEN estado IN ('pendiente', 'enviando', 'enviado') THEN 0 ELSE 1 END, programado LIMIT 200`,
      ).all<FilaAviso>();
      const ultimo = await ultimoLatido(env);
      return json(
        { ok: true, avisos: results.map(publico), motor: { ultimo, atrasado: !ultimo || Date.now() - Date.parse(ultimo) > LATIDO_MAX_MIN * MIN }, telegram: telegramListo(env) },
        { surface: 'private' },
      );
    }
    if (request.method === 'POST') {
      const body = await request.json().catch(() => null);
      const datos = validarNuevo(body);
      if (typeof datos === 'string') return error(400, 'invalid', 'private', datos);
      const f = await crearAviso(env, datos);
      return json({ ok: true, aviso: publico(f) }, { status: 201, surface: 'private' });
    }
    return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
  }

  const m = /^\/api\/private\/avisos\/([0-9a-f-]{36})(\/accion)?$/.exec(path);
  if (!m) return error(404, 'not_found', 'private', 'Ruta no encontrada.');
  const id = m[1];
  if (m[2]) {
    if (request.method !== 'POST') return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
    const body = (await request.json().catch(() => null)) as { accion?: string } | null;
    if (!body || !ACCIONES.includes(body.accion as Accion)) return error(400, 'invalid', 'private', 'Acción no válida.');
    const f = await responder(env, id, body.accion as Accion);
    if (!f) return error(404, 'not_found', 'private', 'El aviso no existe o ya está cerrado.');
    return json({ ok: true, aviso: publico(f) }, { surface: 'private' });
  }
  if (request.method !== 'DELETE') return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
  const r = await env.DB.prepare(
    "UPDATE aviso SET estado = 'cancelado', bloqueado_hasta = NULL, actualizado = ?2 WHERE id = ?1 AND estado NOT IN ('cancelado', 'confirmado')",
  )
    .bind(id, new Date().toISOString())
    .run();
  if (!r.meta.changes) return error(404, 'not_found', 'private', 'El aviso no existe o ya está cerrado.');
  return json({ ok: true }, { surface: 'private' });
}

/** Estado público del motor para el vigía: solo la hora del último latido, sin datos personales. */
export async function estadoMotor(env: Env): Promise<Response> {
  const ultimo = await ultimoLatido(env);
  const atrasado = !ultimo || Date.now() - Date.parse(ultimo) > LATIDO_MAX_MIN * MIN;
  return json({ ok: true, ultimo, atrasado }, { surface: 'private' });
}
