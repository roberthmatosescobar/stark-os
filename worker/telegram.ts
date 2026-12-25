// Telegram para ARC (0.10): canal de ida y vuelta, solo con el chat del propietario.
// Seguridad:
// - El webhook exige la cabecera secreta de Telegram, derivada del token del bot (nunca está en el código).
// - Solo se atiende el chat privado cuyo número está en el secreto TELEGRAM_CHAT_ID; el resto se ignora.
// - El contenido de los mensajes no se registra en los logs.
import type { Env } from './env';
import { error, json } from './http/headers';
import { ACCIONES, responder, type Accion, type FilaAviso } from './avisos';
import { cuando, detalleFicha, duracion, lista, type Modo } from './arc-vista';
import { atenderCallbackBorrador, atenderMensaje } from './arc-chat';
import { esFotoDePago } from './reactor-foto';
import { callbackPomodoro, mensajeFin } from './pomodoro';

export const telegramListo = (env: Env) => Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID);

export async function llamar<T = any>(env: Env, metodo: string, cuerpo: unknown): Promise<T | null> {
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

/** Texto del aviso: previo («⏳ Faltan 15 min») o a la hora («🔔 ¡Es la hora!»), con todo el detalle del pendiente. */
export function textoAviso(
  f: Pick<FilaAviso, 'titulo' | 'detalle' | 'evento' | 'repetir' | 'tema'> & { prioridad?: FilaAviso['prioridad']; subtareas?: { hechas: number; total: number } },
  tipo: 'previo' | 'evento',
  ahora = Date.now(),
): string {
  const ev = f.evento ? Date.parse(f.evento) : ahora;
  const resta = duracion(ev - ahora);
  const cabecera = tipo === 'previo' ? `⏳ Recordatorio · ${/^1 (h|día)$/.test(resta) ? 'falta' : 'faltan'} ${resta}` : '🔔 ¡Es la hora!';
  const lineas = [cabecera, '', `📌 ${f.titulo}`];
  // La hora del compromiso, sin «hace 1 min»: en el aviso basta con decir cuándo es.
  lineas.push(
    ...detalleFicha({ ...f, evento: null }, ahora)
      .filter((l) => !l.startsWith('📥'))
      .concat(`🕘 ${cuando(ev, ahora).replace(/^./, (c) => c.toUpperCase())}`),
  );
  // Orden natural: tema y prioridad, cuándo, nota, subtareas, repetición.
  const orden = (l: string) => (l.startsWith('🕘') ? 1 : l.startsWith('📝') ? 2 : l.startsWith('☑') ? 3 : l.startsWith('↻') ? 4 : 0);
  const cuerpo = lineas.slice(3).sort((a, b) => orden(a) - orden(b));
  return [...lineas.slice(0, 3), ...cuerpo, '', tipo === 'previo' ? 'Te vuelvo a avisar a la hora exacta.' : '¿Ya lo hiciste? Márcalo como hecho o posponlo.'].join('\n');
}

export function botones(f: Pick<FilaAviso, 'id' | 'repetir' | 'confirmar'>, tipo: 'previo' | 'evento' = 'evento') {
  if (!f.confirmar) return undefined;
  const b = (texto: string, accion: Accion) => ({ text: texto, callback_data: `a:${accion}:${f.id}` });
  if (tipo === 'previo') return { inline_keyboard: [[b(f.repetir ? '✓ Ya lo hice esta vez' : '✓ Ya lo hice', 'hecho')]] };
  const posponer = [b('⏰ En 1 hora', 'posponer1h'), b('🌅 Mañana 9:00', 'manana')];
  return {
    inline_keyboard: f.repetir ? [[b('✓ Hecho por esta vez', 'hecho')], [b('🛑 No repetir más', 'cerrar')], posponer] : [[b('✓ Hecho', 'hecho')], posponer],
  };
}

export async function enviarTelegram(
  env: Env,
  f: FilaAviso,
  tipo: 'previo' | 'evento',
): Promise<{ ok: true; mensaje: number } | { ok: false; error: string }> {
  if (f.origen === 'sistema') {
    // Fin de un Pomodoro o de un descanso: el texto se arma ahora, con los totales del momento.
    const m = await mensajeFin(env, f.id);
    if (!m) return { ok: true, mensaje: 0 };
    const r = await llamar<{ message_id: number }>(env, 'sendMessage', { chat_id: env.TELEGRAM_CHAT_ID, ...m, link_preview_options: { is_disabled: true } });
    return r ? { ok: true, mensaje: r.message_id } : { ok: false, error: 'telegram' };
  }
  const subs = await env.DB.prepare('SELECT COUNT(*) AS total, COALESCE(SUM(hecho), 0) AS hechas FROM aviso_subtarea WHERE aviso_id = ?1')
    .bind(f.id)
    .first<{ total: number; hechas: number }>()
    .catch(() => null);
  const r = await llamar<{ message_id: number }>(env, 'sendMessage', {
    chat_id: env.TELEGRAM_CHAT_ID,
    text: textoAviso({ ...f, subtareas: subs ?? undefined }, tipo),
    reply_markup: botones(f, tipo),
    link_preview_options: { is_disabled: true },
  });
  return r ? { ok: true, mensaje: r.message_id } : { ok: false, error: 'telegram' };
}

/** Qué pasó tras tocar un botón, dicho completo (va al pie del mensaje) y corto (va en la notificación). */
function respuesta(accion: Accion, f: FilaAviso, ahora = Date.now()): { largo: string; corto: string } {
  if (accion === 'cerrar') return { largo: '🛑 Listo, ya no te lo recordaré más.', corto: 'Listo, ya no se repite.' };
  if (accion === 'posponer1h' || accion === 'manana') {
    const cuandoTxt = f.programado ? cuando(Date.parse(f.programado), ahora) : '';
    return { largo: `⏰ Pospuesto. Te lo recuerdo ${cuandoTxt}.`, corto: `Te lo recuerdo ${cuandoTxt}.` };
  }
  if (accion === 'hecho' && f.estado !== 'confirmado' && f.repetir && f.evento) {
    const prox = cuando(Date.parse(f.evento), ahora);
    return { largo: `✅ Hecho por esta vez. La próxima: ${prox}.`, corto: 'Hecho por esta vez.' };
  }
  return { largo: '✅ ¡Listo! Lo marqué como hecho.', corto: '¡Listo! Marcado como hecho.' };
}

const esPropietario = (env: Env, chat: any) => chat?.type === 'private' && String(chat.id) === String(env.TELEGRAM_CHAT_ID);

async function procesar(env: Env, update: any): Promise<void> {
  const cq = update?.callback_query;
  if (cq) {
    const chat = cq.message?.chat;
    if (!esPropietario(env, chat)) return;
    const data = String(cq.data ?? '');
    if (data.startsWith('w:')) return atenderCallbackBorrador(env, cq);
    if (data.startsWith('p:')) {
      const r = await callbackPomodoro(env, data);
      await llamar(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: r.aviso });
      const id = cq.message?.message_id;
      if (/^p:[ed]:/.test(data)) {
        // Del mensaje de fin se quitan los botones; el bloque nuevo llega en su propio mensaje.
        if (id) await llamar(env, 'editMessageReplyMarkup', { chat_id: chat.id, message_id: id, reply_markup: { inline_keyboard: [] } });
        if (r.mensaje) await llamar(env, 'sendMessage', { chat_id: chat.id, ...r.mensaje });
      } else if (id && r.mensaje) await llamar(env, 'editMessageText', { chat_id: chat.id, message_id: id, ...r.mensaje });
      return;
    }
    // Listas: «✓ 3» marca el número 3 como hecho; «v:» cambia de vista. El mensaje se redibuja.
    const lm = /^l:([phs]):([0-9a-f-]{36})$/.exec(data);
    const vm = /^v:([phs])$/.exec(data);
    if (lm || vm) {
      const modo = (lm?.[1] ?? vm![1]) as Modo;
      let nota: string | undefined;
      let corto: string | undefined;
      if (lm) {
        const f = await responder(env, lm[2], 'hecho');
        if (f) {
          const r = respuesta('hecho', f);
          nota = `${r.largo.replace('Lo marqué', `Marqué «${f.titulo}»`)}`;
          corto = r.corto;
        } else corto = 'Ese pendiente ya estaba cerrado.';
      }
      await llamar(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: corto });
      const vista = await lista(env, modo, Date.now(), nota);
      await llamar(env, 'editMessageText', { chat_id: chat.id, message_id: cq.message.message_id, text: vista.text, reply_markup: vista.reply_markup, link_preview_options: { is_disabled: true } });
      return;
    }
    const m = /^a:([a-z0-9]+):([0-9a-f-]{36})$/.exec(data);
    const accion = m?.[1] as Accion | undefined;
    if (!m || !accion || !ACCIONES.includes(accion)) {
      await llamar(env, 'answerCallbackQuery', { callback_query_id: cq.id });
      return;
    }
    const f = await responder(env, m[2], accion);
    const r = f ? respuesta(accion, f) : null;
    await llamar(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: r ? r.corto : 'Este pendiente ya estaba cerrado.' });
    if (cq.message?.message_id) {
      // Se quita la pregunta final del aviso y se deja escrito qué pasó; los botones desaparecen.
      const base = String(cq.message.text ?? '').replace(/\n\n(¿Ya lo hiciste\?.*|Te vuelvo a avisar a la hora exacta\.)$/s, '');
      await llamar(env, 'editMessageText', {
        chat_id: chat.id,
        message_id: cq.message.message_id,
        text: `${base}\n\n${r ? r.largo : 'ℹ️ Este pendiente ya estaba cerrado.'}`,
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
  if (!esPropietario(env, msg.chat)) return; // cualquier otro chat se ignora en silencio
  // Las fotos de pagos son del bot de REACTOR, no de ARC.
  if (esFotoDePago(msg)) return void (await llamar(env, 'sendMessage', { chat_id: msg.chat.id, text: '🧾 Las fotos de pagos van al bot de REACTOR, no a ARC. Envíasela allí y la registro en tus finanzas.' }));
  await atenderMensaje(env, msg.chat.id, texto);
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
