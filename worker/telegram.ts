// Telegram para ARC (0.10): canal de ida y vuelta, solo con el chat del propietario.
// Seguridad:
// - El webhook exige la cabecera secreta de Telegram, derivada del token del bot (nunca está en el código).
// - Solo se atiende el chat privado cuyo número está en el secreto TELEGRAM_CHAT_ID; el resto se ignora.
// - El contenido de los mensajes no se registra en los logs.
import type { Env } from './env';
import { error, json } from './http/headers';
import {
  ACCIONES,
  ETIQUETA_REPETIR,
  LATIDO_MAX_MIN,
  crearAviso,
  horaLima,
  responder,
  ultimoLatido,
  type Accion,
  type FilaAviso,
} from './avisos';

export const telegramListo = (env: Env) => Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID);

async function llamar<T = any>(env: Env, metodo: string, cuerpo: unknown): Promise<T | null> {
  try {
    const res = await fetch(`${env.TELEGRAM_API ?? 'https://api.telegram.org'}/bot${env.TELEGRAM_BOT_TOKEN}/${metodo}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    const datos = (await res.json().catch(() => null)) as { ok?: boolean; result?: T } | null;
    return res.ok && datos?.ok ? (datos.result ?? null) : null;
  } catch {
    return null;
  }
}

/** Clave del webhook: se deriva del token, así no hay un secreto más que guardar. */
export async function claveWebhook(token: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`stark-os:telegram:${token}`));
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function igualSeguro(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export function textoAviso(f: Pick<FilaAviso, 'titulo' | 'detalle' | 'programado' | 'repetir'>): string {
  const lineas = [`🔔 ARC · ${f.titulo}`];
  if (f.detalle) lineas.push(f.detalle);
  lineas.push(`🕒 ${horaLima(f.programado)}`);
  if (f.repetir) lineas.push(`↻ Vuelve ${ETIQUETA_REPETIR[f.repetir]} hasta que lo cierres`);
  return lineas.join('\n');
}

export function botones(f: Pick<FilaAviso, 'id' | 'repetir' | 'confirmar'>) {
  if (!f.confirmar) return undefined;
  const b = (texto: string, accion: Accion) => ({ text: texto, callback_data: `a:${accion}:${f.id}` });
  const posponer = [b('Pospón 1 h', 'posponer1h'), b('Mañana 9:00', 'manana')];
  return {
    inline_keyboard: f.repetir ? [[b('✓ Hecho esta vez', 'hecho'), b('Cerrar seguimiento', 'cerrar')], posponer] : [[b('✓ Hecho', 'hecho')], posponer],
  };
}

export async function enviarTelegram(env: Env, f: FilaAviso): Promise<{ ok: true; mensaje: number } | { ok: false; error: string }> {
  const r = await llamar<{ message_id: number }>(env, 'sendMessage', {
    chat_id: env.TELEGRAM_CHAT_ID,
    text: textoAviso(f),
    reply_markup: botones(f),
    link_preview_options: { is_disabled: true },
  });
  return r ? { ok: true, mensaje: r.message_id } : { ok: false, error: 'telegram' };
}

const RESPUESTA: Record<Accion, string> = {
  hecho: '✓ Hecho',
  cerrar: '✓ Seguimiento cerrado',
  posponer1h: '⏰ Pospuesto 1 hora',
  manana: '⏰ Pospuesto para mañana a las 9:00',
};

const AYUDA =
  'Comandos disponibles:\n/prueba · te envío un aviso de prueba en 1 minuto\n/estado · cómo está el motor de avisos\n\nMuy pronto podrás anotar pendientes escribiéndome con naturalidad.';

async function procesar(env: Env, update: any): Promise<void> {
  const cq = update?.callback_query;
  if (cq) {
    const chat = cq.message?.chat;
    if (!chat || chat.type !== 'private' || String(chat.id) !== String(env.TELEGRAM_CHAT_ID)) return;
    const m = /^a:([a-z0-9]+):([0-9a-f-]{36})$/.exec(String(cq.data ?? ''));
    const accion = m?.[1] as Accion | undefined;
    if (!m || !accion || !ACCIONES.includes(accion)) {
      await llamar(env, 'answerCallbackQuery', { callback_query_id: cq.id });
      return;
    }
    const f = await responder(env, m[2], accion);
    await llamar(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: f ? RESPUESTA[accion] : 'Este pendiente ya estaba cerrado.' });
    if (f && cq.message?.message_id) {
      const sigueAbierto = accion === 'hecho' && f.repetir;
      await llamar(env, 'editMessageText', {
        chat_id: chat.id,
        message_id: cq.message.message_id,
        text: `${cq.message.text ?? ''}\n\n${RESPUESTA[accion]}${accion.startsWith('pos') || accion === 'manana' ? ` · ${horaLima(f.programado)}` : ''}`,
        reply_markup: sigueAbierto ? botones(f) : undefined,
      });
    }
    return;
  }

  const msg = update?.message;
  if (!msg?.chat || msg.chat.type !== 'private') return;
  const texto = String(msg.text ?? '').trim();
  if (!env.TELEGRAM_CHAT_ID) {
    // Modo de vinculación: solo responde a /start con el número de este chat.
    if (texto.startsWith('/start'))
      await llamar(env, 'sendMessage', {
        chat_id: msg.chat.id,
        text: `Hola. Para vincular este chat con STARK OS, guarda este número como secreto TELEGRAM_CHAT_ID en GitHub (entorno produccion) y vuelve a desplegar:\n\n${msg.chat.id}`,
      });
    return;
  }
  if (String(msg.chat.id) !== String(env.TELEGRAM_CHAT_ID)) return; // cualquier otro chat se ignora en silencio

  let respuesta = AYUDA;
  if (texto.startsWith('/start')) respuesta = `Hola, soy ARC, tu asistente de recordatorios y compromisos en STARK OS.\n\n${AYUDA}`;
  else if (texto.startsWith('/prueba')) {
    const f = await crearAviso(env, { origen: 'arc', titulo: 'Prueba de ARC', detalle: 'Si ves este mensaje, el motor de avisos funciona.', programado: new Date(Date.now() + 60_000).toISOString() });
    respuesta = `Listo. Te envío un aviso de prueba a las ${horaLima(f.programado)}. Responde con los botones para probarlos.`;
  } else if (texto.startsWith('/estado')) {
    const ultimo = await ultimoLatido(env);
    const fila = await env.DB.prepare(
      "SELECT COUNT(*) AS n, MIN(programado) AS proximo FROM aviso WHERE estado IN ('pendiente', 'enviando')",
    ).first<{ n: number; proximo: string | null }>();
    const atrasado = !ultimo || Date.now() - Date.parse(ultimo) > LATIDO_MAX_MIN * 60_000;
    respuesta = [
      atrasado ? '⚠️ El motor de avisos no ha corrido en los últimos minutos.' : '✓ El motor de avisos está funcionando.',
      ultimo ? `Última vuelta: ${horaLima(ultimo)}` : 'Aún no ha corrido.',
      `Pendientes programados: ${fila?.n ?? 0}`,
      fila?.proximo ? `Próximo: ${horaLima(fila.proximo)}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }
  await llamar(env, 'sendMessage', { chat_id: msg.chat.id, text: respuesta });
}

/** POST /api/telegram: webhook de Telegram. */
export async function rutaTelegram(request: Request, env: Env): Promise<Response> {
  if (!env.TELEGRAM_BOT_TOKEN) return error(404, 'not_found', 'private', 'Ruta no encontrada.');
  if (request.method !== 'POST') return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
  const recibida = request.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? '';
  if (!igualSeguro(recibida, await claveWebhook(env.TELEGRAM_BOT_TOKEN))) return error(401, 'unauthenticated', 'private', 'No autorizado.');
  const update = await request.json().catch(() => null);
  try {
    if (update) await procesar(env, update);
  } catch (err) {
    console.error(JSON.stringify({ level: 'warn', evento: 'telegram', detalle: err instanceof Error ? err.message : 'error' }));
  }
  // Siempre 200: Telegram reintenta lo que no se confirma.
  return json({ ok: true }, { surface: 'private' });
}
