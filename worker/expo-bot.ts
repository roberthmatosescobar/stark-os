// EXPO · bot de Telegram propio (secreto EXPO_TELEGRAM_TOKEN), separado de ARC y de REACTOR, que solo atiende el chat
// privado del dueño (TELEGRAM_CHAT_ID). Te trae el borrador listo para copiar, con botones para marcarlo como publicado
// o pedir otra señal; te recuerda la hora dorada, te pide los resultados (respondes con 7 números), te sugiere a quién
// comentar y te avisa de las respuestas del Índice. Si el bot no está configurado, los avisos van por ntfy.
import type { Env } from './env';
import { error, json } from './http/headers';
import { ntfy } from './seguimientos';

export const botExpoListo = (env: Env) => Boolean(env.EXPO_TELEGRAM_TOKEN && env.TELEGRAM_CHAT_ID);

export async function llamarExpo<T = any>(env: Env, metodo: string, cuerpo: unknown): Promise<T | null> {
  if (!env.EXPO_TELEGRAM_TOKEN) return null;
  try {
    const r = await fetch(`${env.TELEGRAM_API ?? 'https://api.telegram.org'}/bot${env.EXPO_TELEGRAM_TOKEN}/${metodo}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    const d = (await r.json().catch(() => null)) as { ok?: boolean; result?: T } | null;
    return r.ok && d?.ok ? (d.result ?? null) : null;
  } catch {
    return null;
  }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
type Boton = { text: string; callback_data?: string; url?: string };

/** Envía un aviso de EXPO: por el bot si está listo; si no, por ntfy. */
export async function avisarExpo(env: Env, a: { titulo: string; texto: string; cuerpo?: string; botones?: Boton[][]; vista?: string; tags?: string[] }): Promise<boolean> {
  const click = `${env.APP_URL}/explorar/expo${a.vista ? `?vista=${a.vista}` : ''}`;
  if (botExpoListo(env)) {
    const html = `<b>${esc(a.titulo)}</b>\n${esc(a.texto)}${a.cuerpo ? `\n\n${esc(a.cuerpo).slice(0, 3600)}` : ''}`;
    const teclado = [...(a.botones ?? []), [{ text: 'Abrir EXPO', url: click }]];
    const r = await llamarExpo(env, 'sendMessage', { chat_id: env.TELEGRAM_CHAT_ID, text: html, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: { inline_keyboard: teclado } });
    if (r) return true;
  }
  return ntfy(env, { title: a.titulo, message: a.texto, tags: a.tags ?? ['star'], click });
}

const enviar = (env: Env, texto: string, extra: Record<string, unknown> = {}) =>
  llamarExpo(env, 'sendMessage', { chat_id: env.TELEGRAM_CHAT_ID, text: texto, disable_web_page_preview: true, ...extra });

export async function claveExpoBot(token: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`stark-os:expo-telegram:${token}`));
  return btoa(String.fromCharCode(...new Uint8Array(h)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

const AYUDA = `Soy el bot de EXPO, tu marca personal.
Te escribo los lunes y jueves con tu borrador listo para copiar, te recuerdo la hora dorada cuando publicas, te pido los resultados a los dos días y te sugiero a quién comentar.

Comandos:
/semana: cómo vas esta semana
/captura (o cualquier texto): lo guardo en tu bandeja de STARK OS para que lo confirmes
/comente: anota un comentario que hiciste
/ayuda: este mensaje

Para anotar resultados, responde al mensaje que te los pide con 7 números en este orden: impresiones, reacciones, comentarios, compartidos, guardados, envíos y visitas al perfil.`;

/** Lo que hace el bot con cada botón o mensaje. Las acciones que tocan EXPO llegan como funciones para no duplicar lógica. */
export type AccionesBot = {
  publicar: (id: number) => Promise<string>;
  otraSenal: (id: number) => Promise<string>;
  texto: (id: number) => Promise<string | null>;
  comentar: (personaId: number | null) => Promise<string>;
  resultados: (id: number, n: number[]) => Promise<string>;
  semana: () => Promise<string>;
  capturar: (texto: string) => Promise<string>;
};

export async function procesarExpo(env: Env, u: any, acciones: AccionesBot): Promise<void> {
  const propio = (chat: any) => Boolean(env.TELEGRAM_CHAT_ID && chat?.type === 'private' && String(chat.id) === String(env.TELEGRAM_CHAT_ID));
  const cq = u?.callback_query;
  if (cq) {
    if (!propio(cq.message?.chat)) return;
    const [, accion, id] = String(cq.data ?? '').match(/^ex:([a-z]+):(\d{0,9})$/) ?? [];
    let respuesta = 'Listo.';
    if (accion === 'pub') respuesta = await acciones.publicar(Number(id));
    else if (accion === 'otra') respuesta = await acciones.otraSenal(Number(id));
    else if (accion === 'com') respuesta = await acciones.comentar(id ? Number(id) : null);
    else if (accion === 'txt') {
      const t = await acciones.texto(Number(id));
      respuesta = t ? 'Te lo envío solo, para que lo copies.' : 'Esa pieza aún no tiene borrador.';
      if (t) await enviar(env, t.slice(0, 4000));
    }
    await llamarExpo(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: respuesta.slice(0, 190) });
    if (accion === 'pub' || accion === 'otra') await enviar(env, respuesta);
    return;
  }
  const msg = u?.message;
  if (!msg || !propio(msg.chat)) return;
  const texto = String(msg.text ?? '').trim();
  const ref = String(msg.reply_to_message?.text ?? '').match(/#P(\d{1,9})/);
  if (ref) {
    const n = (texto.match(/\d[\d.,]*/g) ?? []).map((x) => Number(x.replace(/[.,]/g, '')));
    if (n.length >= 1) {
      await enviar(env, await acciones.resultados(Number(ref[1]), n.slice(0, 7)));
      return;
    }
  }
  if (/^\/semana/i.test(texto)) return void (await enviar(env, await acciones.semana()));
  if (/^\/comente|^coment[eé]/i.test(texto)) return void (await enviar(env, await acciones.comentar(null)));
  // Captura rápida: cualquier otro texto va a tu bandeja de STARK OS, con /captura o sin él.
  const nota = texto.replace(/^\/captura\s*/i, '').trim();
  if (nota.length >= 2 && (!texto.startsWith('/') || /^\/captura\b/i.test(texto))) return void (await enviar(env, await acciones.capturar(nota)));
  await enviar(env, AYUDA);
}

/** POST /api/expo-telegram: webhook del bot de EXPO, con la clave derivada de su token. */
export async function rutaExpoTelegram(request: Request, env: Env, acciones: AccionesBot): Promise<Response> {
  if (!env.EXPO_TELEGRAM_TOKEN || request.method !== 'POST') return error(404, 'not_found', 'public', 'No encontrado.');
  const clave = await claveExpoBot(env.EXPO_TELEGRAM_TOKEN);
  const llega = request.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? '';
  if (llega.length !== clave.length || [...llega].reduce((d, c, i) => d | (c.charCodeAt(0) ^ clave.charCodeAt(i)), 0) !== 0)
    return error(401, 'unauthorized', 'public', 'No autorizado.');
  const u = await request.json().catch(() => null);
  try {
    if (u) await procesarExpo(env, u, acciones);
  } catch (err) {
    console.error(JSON.stringify({ level: 'warn', evento: 'expo-telegram', detalle: err instanceof Error ? err.message : 'error' }));
  }
  return json({ ok: true }, { surface: 'public' });
}

