// Bot de Telegram de ARGOS (separado del de ARC). Solo responde al chat del dueño (ARGOS_TELEGRAM_CHAT).
// Consultas por empresa, atrasados por responsable y resumen diario (8:00 Lima) y semanal (lunes).
// Nunca escribe a terceros: el botón «Recordar» abre WhatsApp con el texto listo y el dueño decide si lo envía.
import type { Env } from './env';
import { error, json } from './http/headers';
import { ntfy } from './seguimientos';
import { calcular, soles, alMismoCorte } from './argos-calculo';
import { hoyLima, seguimiento } from './argos';
import { tocaAvisar } from './argos-seguimiento';
import { decidirPropuesta } from './argos-compromisos';
import { esPregunta, grupos, responder } from './argos-preguntas';
import { cobranza, cobroDeGrupo } from './argos-cobranza-db';
import { leerPartes } from './argos-almacen';
import { botonesCorreo, buscarCorreos, correoPorRid, detalleCorreo, hiloOrganizacion, lineasHilo, partir, preguntaDeCorreo, preguntaDeHilo, textoBusqueda } from './argos-busqueda';

const listo = (env: Env) => Boolean(env.ARGOS_TELEGRAM_TOKEN);
const nf = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 });
const S = (v: number) => `S/ ${nf.format(v)}`;
const f = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : 'sin fecha');
const esc = (s: unknown) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
const NIVEL: Record<string, string> = { critico: 'CRÍTICO', atrasado: 'Atrasado', hoy: 'Vence hoy', por_vencer: 'Por vencer' };

async function api<T = any>(env: Env, metodo: string, cuerpo: unknown): Promise<T | null> {
  if (!env.ARGOS_TELEGRAM_TOKEN) return null;
  try {
    const r = await fetch(`${env.TELEGRAM_API ?? 'https://api.telegram.org'}/bot${env.ARGOS_TELEGRAM_TOKEN}/${metodo}`, {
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

export async function claveArgosBot(token: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`stark-os:argos-telegram:${token}`));
  return btoa(String.fromCharCode(...new Uint8Array(h)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** Envía un archivo guardado en ARGOS como documento de Telegram (hasta 45 MB). */
async function enviarDocumento(env: Env, sha: string, pie: string): Promise<boolean> {
  if (!env.ARGOS_TELEGRAM_TOKEN || !env.ARGOS_TELEGRAM_CHAT) return false;
  const a = await env.DB.prepare('SELECT nombre, mime, bytes, almacen FROM ar_archivo WHERE sha = ? AND completo = 1').bind(sha).first<{ nombre: string; mime: string; bytes: number; almacen: number | null }>();
  if (!a || a.bytes > 45 * 1024 * 1024) return false;
  try {
    const datos = await leerPartes(env, sha, a.almacen, a.bytes);
    const fd = new FormData();
    fd.append('chat_id', String(env.ARGOS_TELEGRAM_CHAT));
    fd.append('document', new Blob([datos], { type: a.mime || 'application/octet-stream' }), a.nombre);
    if (pie) fd.append('caption', pie.slice(0, 900));
    const r = await fetch(`${env.TELEGRAM_API ?? 'https://api.telegram.org'}/bot${env.ARGOS_TELEGRAM_TOKEN}/sendDocument`, { method: 'POST', body: fd });
    return r.ok;
  } catch {
    return false;
  }
}

/**
 * Envía un mensaje. Telegram rechaza entero un texto de más de 4096 caracteres o con una etiqueta cortada, así que
 * lo largo se reparte en varios mensajes por líneas (los botones van en el último) y, si aun así Telegram lo
 * rechaza, se reenvía como texto simple.
 */
async function enviar(env: Env, texto: string, botones?: unknown[][]): Promise<unknown> {
  if (!env.ARGOS_TELEGRAM_CHAT) return null;
  const partes = partir(texto.split('\n'), 3800);
  let ultimo: unknown = null;
  for (let i = 0; i < partes.length; i++) {
    const marcado = i === partes.length - 1 && botones?.length ? { reply_markup: { inline_keyboard: botones } } : {};
    ultimo = await api(env, 'sendMessage', { chat_id: env.ARGOS_TELEGRAM_CHAT, text: partes[i], parse_mode: 'HTML', disable_web_page_preview: true, ...marcado });
    if (!ultimo) {
      const plano = partes[i]
        .replace(/<[^>]+>/g, '')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&');
      ultimo = await api(env, 'sendMessage', { chat_id: env.ARGOS_TELEGRAM_CHAT, text: plano.slice(0, 4000), disable_web_page_preview: true, ...marcado });
    }
  }
  return ultimo;
}

/** Aviso del sistema (sesión vencida, alerta de lectura). Por el bot si está listo; si no, por ntfy. */
/** Mensaje del bot con botones (para quien lo llama desde otro módulo). false si el bot no está listo o falló. */
export async function enviarArgos(env: Env, texto: string, botones?: unknown[][]): Promise<boolean> {
  if (!listo(env) || !env.ARGOS_TELEGRAM_CHAT) return false;
  return Boolean(await enviar(env, texto, botones));
}

export async function avisarArgos(env: Env, texto: string): Promise<void> {
  if (listo(env) && env.ARGOS_TELEGRAM_CHAT && (await enviar(env, `<b>ARGOS</b>\n${esc(texto)}`))) return;
  await ntfy(env, { clase: 'urgente', title: 'ARGOS', message: texto, click: `${env.APP_URL}/argos`, tags: ['briefcase'] });
}

const whatsapp = (nombre: string, items: string[]) =>
  `https://wa.me/?text=${encodeURIComponent(`Hola ${nombre.split(' ')[0]}, te escribo por estos pendientes con empresas:\n${items.map((i) => `• ${i}`).join('\n')}\n¿Me confirmas cómo van? Gracias.`)}`;

/** Atrasados por responsable, con un botón «Recordar a…» por persona. */
export async function textoAtrasados(env: Env, hoy = hoyLima()) {
  const s = await seguimiento(env, hoy);
  const lineas: string[] = [];
  const botones: unknown[][] = [];
  const nombres = Object.keys(s.por_responsable).sort();
  if (!nombres.length) return { texto: `<b>Seguimiento ${f(hoy)}</b>\nTodo al día: sin compromisos por vencer ni correos de empresas sin respuesta.`, botones };
  lineas.push(`<b>Seguimiento ${f(hoy)}</b>`);
  for (const n of nombres) {
    const c = s.compromisos.filter((x) => x.responsable === n);
    const r = s.sin_respuesta.filter((x) => x.responsables.includes(n));
    lineas.push(`\n<b>${esc(n)}</b>`);
    for (const x of c) lineas.push(`• ${NIVEL[x.nivel!]}: ${esc(x.descripcion)} — ${esc(x.nombre)} (${f(x.fecha)})`);
    for (const x of r.slice(0, 8)) lineas.push(`• ${x.motivo === 'accion' ? 'Por hacer (pago o plazo)' : `Sin respuesta ${x.dias_habiles} días hábiles`}: «${esc(x.asunto)}» — ${esc(x.nombre ?? x.dominio)}`);
    if (r.length > 8) lineas.push(`• y ${r.length - 8} correos más sin respuesta`);
    const items = [...c.map((x) => `${x.descripcion} (${x.nombre}, ${f(x.fecha)})`), ...r.slice(0, 5).map((x) => `responder «${x.asunto}» de ${x.nombre ?? x.dominio}`)];
    if (items.length && !/^roberth/i.test(n)) botones.push([{ text: `Recordar a ${n}`, url: whatsapp(n, items) }]);
  }
  if (s.corrida && s.corrida.estado !== 'ok') lineas.push(`\nARGOS Mail: última lectura «${esc(s.corrida.estado)}».`);
  botones.push([{ text: 'Abrir ARGOS', url: `${env.APP_URL}/argos` }]);
  return { texto: lineas.join('\n'), botones };
}

export async function fichaTexto(env: Env, grupo: string, anio?: number) {
  const filas = (
    await env.DB.prepare('SELECT id, emisor, tipo, fecha, ruc, cliente, grupo, clase, moneda, total_c, igv_c, referencia FROM ar_comprobante WHERE grupo = ? ORDER BY fecha').bind(grupo).all<any>()
  ).results;
  const [docs, obl, con] = await Promise.all([
    env.DB.prepare('SELECT titulo, estado FROM ar_documento WHERE grupo = ? ORDER BY fecha IS NULL, fecha').bind(grupo).all<{ titulo: string; estado: string }>(),
    env.DB.prepare("SELECT descripcion, fecha, estado FROM ar_obligacion WHERE grupo = ? AND estado IN ('pendiente','sin_verificar') ORDER BY fecha IS NULL, fecha LIMIT 6")
      .bind(grupo)
      .all<{ descripcion: string; fecha: string | null; estado: string }>(),
    env.DB.prepare('SELECT nombre, correo FROM ar_contacto WHERE grupo = ? ORDER BY nombre LIMIT 5').bind(grupo).all<{ nombre: string; correo: string | null }>(),
  ]);
  const c = calcular(filas);
  const g = c.grupos[0];
  const ult = c.anios.at(-1);
  const l = [`<b>${esc(g?.nombre ?? grupo)}</b>`, `RUC ${esc(g?.rucs.join(' · ') ?? '—')}`];
  if (g) {
    l.push(`Facturado sin IGV histórico: <b>${S(soles(g.total_mc))}</b> (${g.facturas} facturas)`);
    if (ult) l.push(`En ${ult.anio}: ${S(soles(ult.eq_mc))} · última factura ${f(g.ultima)}/${g.ultima.slice(0, 4)}`);
    const pedido = anio && anio !== ult?.anio ? c.anios.find((a) => a.anio === anio) : null;
    if (anio && anio !== ult?.anio) l.push(pedido ? `En ${anio}: ${S(soles(pedido.eq_mc))} sin IGV (${pedido.facturas} facturas)` : `En ${anio}: sin facturas.`);
    const cobro = [...(await cobroDeGrupo(env, grupo, hoyLima())).values()];
    const conEv = cobro.filter((x) => x.cobrado > 0).length;
    const venc = cobro.filter((x) => x.estado === 'vencida' || (x.estado === 'parcial' && (x.dias ?? 0) > 0));
    l.push(
      conEv
        ? `Es facturación. Con evidencia de cobro: ${conEv} de ${cobro.length} facturas${venc.length ? ` · ${venc.length} vencidas sin evidencia de cobro completo` : ''}.`
        : 'Es facturación: sin evidencia de cobro en ARGOS todavía.',
    );
  }
  const E: Record<string, string> = { firmado: 'Firmado', propuesto: 'Propuesta', negociado: 'En negociación', observado: 'Observado', pendiente: 'Pendiente de ubicar', citado: 'Citado en factura' };
  if (docs.results.length) l.push('\n<b>Expediente</b>', ...docs.results.map((d) => `• ${E[d.estado] ?? d.estado}: ${esc(d.titulo)}`));
  if (obl.results.length) l.push('\n<b>Compromisos</b>', ...obl.results.map((o) => `• ${esc(o.descripcion)} (${f(o.fecha)}, ${o.estado === 'sin_verificar' ? 'sin verificar' : 'pendiente'})`));
  if (con.results.length) l.push('\n<b>Contactos</b>', ...con.results.map((x) => `• ${esc(x.nombre)}${x.correo ? ` — ${esc(x.correo)}` : ''}`));
  return { texto: l.join('\n'), botones: [[{ text: 'Abrir la ficha', url: `${env.APP_URL}/argos?org=${encodeURIComponent(grupo)}` }]] };
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export async function buscar(env: Env, q: string) {
  const rows = (
    await env.DB.prepare('SELECT grupo, cliente, ruc, MAX(fecha) u FROM ar_comprobante GROUP BY grupo, cliente, ruc ORDER BY u DESC').all<{ grupo: string; cliente: string; ruc: string }>()
  ).results;
  const n = norm(q.trim());
  const mapa = new Map<string, string>();
  for (const r of rows) if (norm(r.cliente).includes(n) || r.ruc.includes(n)) if (!mapa.has(r.grupo)) mapa.set(r.grupo, r.cliente);
  const org = (await env.DB.prepare('SELECT grupo, nombre_comercial FROM ar_org WHERE nombre_comercial IS NOT NULL').all<{ grupo: string; nombre_comercial: string }>()).results;
  for (const o of org) if (norm(o.nombre_comercial).includes(n) && !mapa.has(o.grupo)) mapa.set(o.grupo, o.nombre_comercial);
  return [...mapa.entries()];
}

export async function resumenTexto(env: Env) {
  const filas = (await env.DB.prepare('SELECT id, emisor, tipo, fecha, ruc, cliente, grupo, clase, moneda, total_c, igv_c, referencia FROM ar_comprobante').all<any>()).results;
  if (!filas.length) return 'ARGOS aún no tiene comprobantes importados.';
  const c = calcular(filas);
  const corte = filas.reduce((m: string, x: any) => (x.fecha > m ? x.fecha : m), '');
  const mc = alMismoCorte(filas, corte);
  const [a, b] = [mc.at(-1)!, mc.at(-2)];
  const s = await seguimiento(env);
  return [
    `<b>ARGOS al ${f(corte)}/${corte.slice(0, 4)}</b>`,
    `Facturado sin IGV histórico: <b>${S(soles(c.total_mc))}</b>`,
    `${a.anio} al corte: ${S(soles(a.eq_mc))}${b ? ` · ${b.anio} al mismo corte: ${S(soles(b.eq_mc))}` : ''}`,
    `Cartera ${a.anio} (más de S/ 3,000): ${c.cartera[a.anio]?.length ?? 0} organizaciones`,
    `Compromisos por vencer o atrasados: ${s.compromisos.length} · correos sin respuesta: ${s.sin_respuesta.length}`,
    'Facturación, no cobranza.',
  ].join('\n');
}

/** Quién debe (según la evidencia que hay): vencido sin evidencia de cobro, por empresa, del año en curso. */
export async function cobranzaTexto(env: Env, hoy = hoyLima()) {
  const c = await cobranza(env, Number(hoy.slice(0, 4)), hoy);
  const t = c.totales as Record<string, number>;
  const l = [
    `<b>Cobranza ${c.anio}</b> (al ${f(hoy)})`,
    `Facturado: ${S(t.facturado)} · cobrado con evidencia: <b>${S(t.cobrado)}</b>`,
    `Vencido sin evidencia de cobro: <b>${S(t.vencido)}</b> · por vencer: ${S(t.por_vencer)}`,
  ];
  if (t.por_confirmar) l.push(`Por confirmar: ${S(t.por_confirmar)} (${c.por_confirmar.length} avisos esperan tu decisión)`);
  const deben = c.organizaciones.filter((o) => o.vencido > 0).slice(0, 10);
  if (deben.length) l.push('', '<b>Vencido por empresa</b>', ...deben.map((o) => `• ${esc(o.nombre)}: ${S(o.vencido)}${o.dias_max ? ` (hasta ${o.dias_max} días)` : ''}`));
  if (c.documentos.por_leer) l.push('', `Hay ${c.documentos.por_leer} documentos por leer: abre ARGOS → Cobranza para leerlos.`);
  l.push('', 'Solo cuenta lo que tiene evidencia: «sin evidencia» no quiere decir que no se pagó.');
  return { texto: l.join('\n'), botones: [[{ text: 'Abrir cobranza', url: `${env.APP_URL}/argos?vista=cobranza` }]] };
}

const AYUDA = [
  '<b>ARGOS</b> · memoria comercial de CAENE',
  'Escribe el nombre o RUC de una empresa para ver su ficha.',
  'Pregunta por correos en lenguaje natural: «¿cuál fue el último correo de EY?», «¿Franco envió a DRU la lista de becarios?»',
  '/correo — busca en los correos de todos los buzones (p. ej. /correo DRU becarios)',
  '/hilo — la cadena completa de comunicación con una empresa en el año, con facturas y abonos (p. ej. /hilo Primax)',
  '/atrasados — quién está atrasado y en qué',
  '/resumen — facturación al corte y seguimiento',
  '/cobranza — quién debe, según la evidencia de cobro',
  '/grupo — grupos empresariales (una marca que paga con varias razones sociales)',
  '/ayuda — esta ayuda',
  '',
  'También puedes preguntarme lo que quieras de la facturación: «¿quién nos auspicia hace más años?», «¿cuánto facturó Hunt en 2025?», «¿qué empresas dejaron de auspiciar este año?».',
].join('\n');

async function procesar(env: Env, u: any) {
  const msg = u.message;
  const cb = u.callback_query;
  const chat = String(msg?.chat?.id ?? cb?.message?.chat?.id ?? '');
  if (!env.ARGOS_TELEGRAM_CHAT) {
    if (msg?.text?.startsWith('/start'))
      await api(env, 'sendMessage', { chat_id: chat, text: `Tu número de chat es ${chat}. Guárdalo como ARGOS_TELEGRAM_CHAT en los secretos del despliegue.` });
    return;
  }
  if (chat !== String(env.ARGOS_TELEGRAM_CHAT)) return; // solo el dueño
  if (cb) {
    await api(env, 'answerCallbackQuery', { callback_query_id: cb.id });
    const co = String(cb.data ?? '').match(/^(co|aj|tx):(\d{1,12})$/);
    if (co) {
      const c = await correoPorRid(env, Number(co[2]));
      if (!c) return void (await enviar(env, 'Ese correo ya no está en ARGOS.'));
      if (co[1] === 'co') return void (await enviar(env, detalleCorreo(c, env, true), botonesCorreo(c)));
      if (co[1] === 'tx') {
        for (const parte of partir(detalleCorreo(c, env, true, 8000).split('\n'), 3800)) await enviar(env, parte);
        return;
      }
      // Los adjuntos guardados, como archivos de Telegram: se pueden abrir, descargar y reenviar desde el chat.
      const guardados = c.adjuntos.filter((a) => a.sha).slice(0, 10);
      let fallos = 0;
      for (const a of guardados) if (!(await enviarDocumento(env, a.sha!, c.asunto ?? ''))) fallos++;
      const solo = c.adjuntos.filter((a) => !a.sha).length;
      if (fallos || solo)
        await enviar(env, [fallos ? `No pude enviar ${fallos} archivo(s); ábrelos con el enlace del correo.` : '', solo ? `${solo} adjunto(s) siguen solo en el correo.` : ''].filter(Boolean).join(' '));
      return;
    }
    // Factura citada en una respuesta: se envía su PDF (se abre, se descarga o se reenvía desde el chat).
    const fa = String(cb.data ?? '').match(/^fa:([A-Z]{2,4}-[A-Z0-9]{4}-\d{1,8})$/);
    if (fa) {
      const f = await env.DB.prepare('SELECT archivo_sha, cliente, fecha FROM ar_comprobante WHERE id = ?').bind(fa[1]).first<{ archivo_sha: string | null; cliente: string; fecha: string }>();
      if (!f?.archivo_sha || !(await enviarDocumento(env, f.archivo_sha, `${fa[1]} · ${f?.cliente ?? ''}`)))
        await enviar(env, `No tengo el PDF de ${esc(fa[1])} en ARGOS.`);
      return;
    }
    const cp = String(cb.data ?? '').match(/^cp:(si|no):(pc-[0-9a-f]{14})$/);
    if (cp) {
      const r = await decidirPropuesta(env, { id: cp[2], accion: cp[1] === 'si' ? 'confirmar' : 'descartar' });
      return void (await enviar(env, 'error' in r ? r.error : r.estado === 'pendiente' ? '✅ Confirmado: ya cuenta en el seguimiento de ARGOS.' : '✖ Descartado.'));
    }
    const g = String(cb.data ?? '').match(/^org:([A-Za-z0-9-]{1,40})$/);
    if (g) {
      const r = await fichaTexto(env, g[1]);
      await enviar(env, r.texto, r.botones);
    }
    return;
  }
  const txt = String(msg?.text ?? '').trim();
  if (!txt) return;
  if (/^\/(start|ayuda)/.test(txt)) return void (await enviar(env, AYUDA));
  if (/^\/atrasados/.test(txt)) {
    const r = await textoAtrasados(env);
    return void (await enviar(env, r.texto, r.botones));
  }
  if (/^\/resumen/.test(txt)) return void (await enviar(env, await resumenTexto(env)));
  if (/^\/cobranza/.test(txt)) {
    const r = await cobranzaTexto(env);
    return void (await enviar(env, r.texto, r.botones));
  }
  const gq = txt.match(/^\/grupos?(@\w+)?\s*(.*)$/s);
  if (gq) return void (await enviar(env, esc(await grupos(env, gq[2]))));
  // Hilo completo con una empresa: «/hilo Primax» o «hazme el mapeo de la comunicación con Primax este año».
  const hq = txt.match(/^\/hilo(@\w+)?\s*(.*)$/s);
  if (hq || preguntaDeHilo(txt)) {
    const h = await hiloOrganizacion(env, hq ? hq[2] : txt);
    if (!h) return void (await enviar(env, 'Dime con qué empresa: por ejemplo «/hilo Primax» o «/hilo EY 2025».'));
    for (const parte of partir(lineasHilo(h, env, true))) await enviar(env, parte);
    return;
  }
  // Correos: «/correo …» o una pregunta sobre correos y comunicaciones.
  const cq = txt.match(/^\/correos?(@\w+)?\s*(.*)$/s);
  if (cq || preguntaDeCorreo(txt)) {
    const consulta = cq ? cq[2] : txt;
    const r = consulta.trim().length >= 2 ? await buscarCorreos(env, consulta) : null;
    if (!r) return void (await enviar(env, 'Dime de quién o de qué: por ejemplo «/correo EY», «/correo DRU becarios» o «¿qué me escribió Hunt sobre la factura?».'));
    const botones = [...(r.correos[0] ? botonesCorreo(r.correos[0]) : []), ...r.correos.slice(1).map((c) => [{ text: `${c.fecha.slice(8, 10)}/${c.fecha.slice(5, 7)} · ${(c.asunto || '(sin asunto)').slice(0, 45)}`, callback_data: `co:${c.rid}` }])];
    return void (await enviar(env, textoBusqueda(r, env, true), botones));
  }
  const q = txt.replace(/^\/empresa(@\w+)?\s*/, '');
  if (q.length < 2) return void (await enviar(env, AYUDA));
  // Preguntas libres: «¿quién nos auspicia hace más años?», «cuánto facturó Hunt en 2025».
  const preguntar = async () => {
    const r = await responder(env, q);
    const dm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`;
    const botones = [
      ...r.facturas.filter((f) => f.sha).map((f) => [{ text: `📄 ${f.id} · ${dm(f.fecha)}`, callback_data: `fa:${f.id}` }]),
      ...(r.documentos ?? []).map((d) => [{ text: `📎 ${d.nombre.slice(0, 40)} · ${dm(d.fecha)}`, callback_data: `aj:${d.rid}` }]),
      ...(r.correos ?? []).map((c) => [{ text: `✉️ ${dm(c.fecha)} · ${(c.asunto || '(sin asunto)').slice(0, 40)}`, callback_data: `co:${c.rid}` }]),
    ].slice(0, 8);
    await enviar(env, esc(r.texto), botones);
  };
  if (!q.startsWith('/') && esPregunta(q)) return void (await preguntar());
  const res = await buscar(env, q);
  if (!res.length && !q.startsWith('/') && q.split(/\s+/).length >= 2) return void (await preguntar());
  if (!res.length) return void (await enviar(env, `No encontré «${esc(q)}» en ARGOS. Prueba con otra parte del nombre o el RUC, o hazme una pregunta.`));
  if (res.length === 1) {
    const r = await fichaTexto(env, res[0][0]);
    return void (await enviar(env, r.texto, r.botones));
  }
  await enviar(
    env,
    `Encontré ${res.length} organizaciones. Elige una:`,
    res.slice(0, 8).map(([g, n]) => [{ text: n.slice(0, 60), callback_data: `org:${g}` }]),
  );
}

/** POST /api/argos-telegram: webhook del bot de ARGOS, con la clave derivada del token. */
export async function rutaArgosTelegram(request: Request, env: Env): Promise<Response> {
  if (!listo(env) || request.method !== 'POST') return error(404, 'not_found', 'public', 'No encontrado.');
  const clave = await claveArgosBot(env.ARGOS_TELEGRAM_TOKEN!);
  const llega = request.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? '';
  if (llega.length !== clave.length || [...llega].reduce((d, c, i) => d | (c.charCodeAt(0) ^ clave.charCodeAt(i)), 0) !== 0)
    return error(401, 'unauthorized', 'public', 'No autorizado.');
  const u = await request.json().catch(() => null);
  if (u) await procesar(env, u);
  return json({ ok: true }, { surface: 'public' });
}

/** Cada minuto: a las 8:00 de Lima, el resumen del día (una sola vez); los lunes, también el semanal. */
export async function motorArgosBot(env: Env, ahora = Date.now()) {
  if (!listo(env) || !env.ARGOS_TELEGRAM_CHAT) return;
  const lima = new Date(ahora - 5 * 3600e3);
  if (lima.getUTCHours() !== 8 || lima.getUTCMinutes() > 10) return;
  const hoy = hoyLima(ahora);
  const clave = `diario:${hoy}`;
  const nueva = await env.DB.prepare('INSERT INTO ar_bot_envio (clave, momento) VALUES (?, ?) ON CONFLICT DO NOTHING').bind(clave, new Date(ahora).toISOString()).run();
  if (!nueva.meta.changes) return;
  const s = await seguimiento(env, hoy);
  const avisar = s.compromisos.filter((c) => tocaAvisar(c.fecha, hoy) || c.nivel === 'critico');
  if (avisar.length || s.sin_respuesta.length) {
    const r = await textoAtrasados(env, hoy);
    await enviar(env, r.texto, r.botones);
  }
  if (lima.getUTCDay() === 1) {
    await enviar(env, `<b>Resumen semanal</b>\n${await resumenTexto(env)}`);
    const r = await cobranzaTexto(env, hoy);
    await enviar(env, r.texto, r.botones);
  }
}
