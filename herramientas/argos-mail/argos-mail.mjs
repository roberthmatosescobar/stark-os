#!/usr/bin/env node
// ARGOS Mail · lector diario de los buzones corporativos de CAENE en SiteGround, en SOLO LECTURA.
// - Entra con la sesión de administrador de SiteGround del dueño (iniciada por él una vez: «--iniciar-sesion»).
// - Abre cada buzón con «Acceder a Webmail» y lee por la vía de Roundcube que NO marca como leído (viewsource / BODY.PEEK).
//   Antes y después compara los «sin leer» de cada carpeta: si alguno baja, se detiene y avisa (nunca sigue).
// - Solo Entrada, Enviados y carpetas de empresas. Nunca Spam, Papelera, Borradores ni carpetas sospechosas.
// - No mueve, borra, responde ni cambia nada. No abre ni ejecuta adjuntos: solo calcula su huella y los sube.
// - Solo envía a STARK OS lo empresarial (clasificar.mjs). Lo personal no sale de la laptop.
// Uso:  node argos-mail.mjs --iniciar-sesion   (una vez, con ventana: inicias sesión en SiteGround)
//       node argos-mail.mjs                    (la corrida diaria, sin ventana)
//       node argos-mail.mjs --simular          (revisa y cuenta, sin enviar nada)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { simpleParser } from 'mailparser';
import { adjuntoUtil, carpetasPermitidas, clasificar, cuerpoPropio, esPdf, extracto, firma, listaAdjuntos, mimeDe } from './clasificar.mjs';
import { xmlsDeComprobantes } from './xml-comprobantes.mjs';
import { aligerarPdf, seAligera } from './optimizar.mjs';
import { carpetaDrive, hacerRespaldo, nuevaClave, restaurar, tocaRespaldo } from './respaldo.mjs';

const DIR = dirname(fileURLToPath(import.meta.url));
const CONF = JSON.parse(readFileSync(join(DIR, 'config.json'), 'utf8'));
const ESTADO_F = join(DIR, 'estado.json');
const PERFIL = join(DIR, 'perfil-navegador');
const args = new Set(process.argv.slice(2));
const SIMULAR = args.has('--simular');
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_POR_CORREO = 4 * 60_000;
const log = (...x) => console.log(new Date().toISOString().slice(11, 19), ...x);
const estado = existsSync(ESTADO_F) ? JSON.parse(readFileSync(ESTADO_F, 'utf8')) : {};
// La simulación nunca guarda estado: si no, la lectura real se saltaría lo que solo se simuló.
// Versión de las reglas de clasificar.mjs: al subirla, se revisan otra vez los correos descartados recientes.
const REGLAS = 2;
const guardarEstado = () => (SIMULAR ? undefined : writeFileSync(ESTADO_F, JSON.stringify(estado)));
// En simulación basta una muestra: los 40 más recientes de Entrada y Enviados, y 5 de cada carpeta de empresa.
const muestra = (carpeta, env) => (carpeta === 'INBOX' || carpeta === env.sent_mailbox ? 40 : 5);
const TOOLS = `https://tools.siteground.com/email?siteId=${CONF.siteId}`;

async function api(metodo, ruta, cuerpo, tipo = 'application/json') {
  if (SIMULAR) return { ok: true, simulado: true, adjuntos_faltantes: [] };
  let ultimo = null;
  for (let i = 1; i <= 4; i++) {
    try {
      const r = await fetch(CONF.app + ruta, {
        method: metodo,
        headers: { Authorization: `Bearer ${CONF.token}`, 'Content-Type': tipo },
        body: tipo === 'application/json' ? JSON.stringify(cuerpo) : cuerpo,
        signal: AbortSignal.timeout(60_000),
      });
      const j = await r.json().catch(() => ({}));
      if (r.status === 401) throw new Error('STARK OS rechazó el token de ARGOS Mail (revisa config.json y el secreto ARGOS_MAIL_TOKEN).');
      if (r.ok) return j;
      if (r.status < 500) throw new Error(j.message ?? `HTTP ${r.status}`);
      log(`  STARK OS respondió ${r.status} en ${ruta.split('/').slice(0, 3).join('/')}; reintento ${i} de 3…`);
      ultimo = new Error(`STARK OS no pudo guardar (HTTP ${r.status}${j.message ? `: ${j.message}` : ''}). Si se repite, puede que el almacenamiento esté lleno.`);
    } catch (e) {
      if (i === 4 || /token/.test(String(e.message))) throw e;
      ultimo = e;
    }
    await pausa(3000 * i);
  }
  throw ultimo ?? new Error('STARK OS no respondió.');
}

const corrida = { id: randomUUID(), buzones: {} };
const reportar = (estadoCorrida, detalle) => api('POST', '/api/argos-mail/corrida', { id: corrida.id, estado: estadoCorrida, detalle }).catch((e) => log('No se pudo reportar:', e.message));

async function abrirTools(page) {
  await page.goto(TOOLS, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => {});
  if (page.url().includes('login.siteground.com')) return false;
  await page.waitForFunction(() => document.body.innerText.includes('@caene.org.pe'), null, { timeout: 60_000 });
  return true;
}

/** Abre el webmail del buzón desde Site Tools («Acceder a Webmail»), en la misma pestaña. Devuelve el frame de Roundcube. */
async function abrirBuzon(page, correo) {
  if (!(await abrirTools(page))) return null;
  // «Cargar más» hasta que aparezca el buzón.
  for (let i = 0; i < 20; i++) {
    const hay = await page.evaluate((c) => [...document.querySelectorAll('*')].some((e) => e.children.length === 0 && e.textContent.trim() === c), correo);
    if (hay) break;
    const mas = page.getByRole('button', { name: /cargar m[aá]s|load more/i });
    if (!(await mas.count())) break;
    await mas.first().click();
    await pausa(1500);
  }
  // El webmail se abre en otra pestaña: se redirige a la misma para seguir con la sesión.
  await page.evaluate(() => {
    window.open = (u) => {
      location.href = u;
      return null;
    };
  });
  // Cada buzón es una fila de la tabla: su correo en un título y el menú «⋮» (Acciones) en la misma fila.
  const fila = page.locator('tr', { has: page.getByText(correo, { exact: true }) }).first();
  await fila.scrollIntoViewIfNeeded();
  await fila.locator('[data-e2e="table-actions"], [aria-label="Acciones"], [aria-label="Actions"]').first().click();
  await page.getByText(/acceder a (un correo web|webmail)|log in to webmail/i).first().click();
  await page.waitForURL(/siteground\.biz\/webmail/, { timeout: 60_000 });
  const frame = await (async () => {
    for (let i = 0; i < 60; i++) {
      const f = page.frames().find((x) => x.url().includes('/webmail/roundcube/'));
      if (f && (await f.evaluate(() => Boolean(window.rcmail?.env?.request_token)).catch(() => false))) return f;
      await pausa(1000);
    }
    return null;
  })();
  if (!frame) throw new Error(`No cargó el webmail de ${correo}.`);
  const cuenta = await page.evaluate(() => document.body.innerText).catch(() => '');
  const cuentaFrame = await frame.evaluate(() => document.body.innerText).catch(() => '');
  if (!cuenta.includes(correo) && !cuentaFrame.includes(correo)) throw new Error(`El webmail abierto no es el de ${correo}: me detengo.`);
  return frame;
}

/** Texto de un PDF en la laptop (pdf.js). Si pdf.js no está instalado, se omite: tu navegador lo lee después. */
let pdfjs;
async function textoPdf(bytes) {
  try {
    pdfjs ??= await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 }).promise;
    const out = [];
    for (let i = 1; i <= Math.min(doc.numPages, 15); i++) {
      const p = await doc.getPage(i);
      const items = (await p.getTextContent()).items.filter((it) => it.str && it.transform).map((it) => ({ s: it.str, x: it.transform[4], y: it.transform[5] }));
      const lineas = [];
      for (const it of items.sort((a, b) => b.y - a.y || a.x - b.x)) {
        const l = lineas.find((q) => Math.abs(q.y - it.y) < 3);
        if (l) l.items.push(it);
        else lineas.push({ y: it.y, items: [it] });
      }
      out.push(lineas.map((l) => l.items.sort((a, b) => a.x - b.x).map((x) => x.s).join(' ').replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n'));
      p.cleanup();
    }
    await doc.destroy();
    return out.join('\n').slice(0, 20000);
  } catch (e) {
    if (/Cannot find (package|module)/.test(String(e?.message))) pdfjs = null;
    return null;
  }
}

/** Un corte de red momentáneo («Failed to fetch») no debe tumbar la corrida: reintenta 3 veces con pausa. */
async function reintentar(fn) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= 3 || !/Failed to fetch|NetworkError|ECONNRESET|Timeout/i.test(String(e?.message ?? e))) throw e;
      log(`  corte de red, reintento ${i} de 2…`);
      await new Promise((r) => setTimeout(r, 5000 * i));
    }
  }
}

const utf16 = (x) => Buffer.from(x.subarray(0, x.length - (x.length % 2))).swap16().toString('utf16le');

/** Nombre de carpeta IMAP (UTF-7 modificado, «L'Or&AOk-al») en texto legible, solo para mostrar. */
export const nombreCarpeta = (c) =>
  String(c)
    .replace(/^INBOX\./, '')
    .replace(/&([^-]*)-/g, (_, b) => (b === '' ? '&' : utf16(Buffer.from(b.replace(/,/g, '/'), 'base64'))));

/** Lista una página de una carpeta (sin cambiar orden ni preferencias del usuario). */
const listar = (frame, carpeta, pagina) =>
  reintentar(() => frame.evaluate(
    async ({ carpeta, pagina }) => {
      const rc = window.rcmail;
      const r = await fetch(`${location.pathname}?_task=mail&_action=list&_mbox=${encodeURIComponent(carpeta)}&_page=${pagina}&_remote=1&_=${Date.now()}`, {
        headers: { 'X-Roundcube-Request': rc.env.request_token },
      });
      const j = await r.json();
      const uids = [...j.exec.matchAll(/add_message_row\((\d+),/g)].map((m) => Number(m[1]));
      const sinLeer = Number((j.exec.match(/set_unread_count\("[^"]*",(\d+)/) || [])[1] ?? NaN);
      return { uids, paginas: j.env?.pagecount ?? 1, total: j.env?.messagecount ?? 0, sinLeer };
    },
    { carpeta, pagina },
  ));

/** Correo completo por la vía que no lo marca como leído. */
const fuente = (frame, carpeta, uid) =>
  reintentar(() => frame.evaluate(
    async ({ carpeta, uid }) => {
      const r = await fetch(`${location.pathname}?_task=mail&_action=viewsource&_uid=${uid}&_mbox=${encodeURIComponent(carpeta)}&_extwin=1`, { credentials: 'same-origin' });
      if (!r.ok) return null;
      // Un correo enorme (videos, decenas de MB) tumba la pestaña: se anota y no se descarga.
      const largo = Number(r.headers.get('content-length') || 0);
      if (largo > 25 * 1024 * 1024) {
        await r.body?.cancel().catch(() => {});
        return { grande: largo };
      }
      return await r.text();
    },
    { carpeta, uid },
  ));

async function sinLeerPorCarpeta(frame, carpetas) {
  const out = {};
  for (const c of carpetas) out[c] = (await listar(frame, c, 1)).sinLeer;
  return out;
}

/** Completa el texto de hasta `limite` correos ya guardados de esta carpeta. Devuelve cuántos revisó. */
async function completarTextos(frame, correo, carpeta, todos, limite) {
  const sinTexto = ((await api('POST', '/api/argos-mail/sin-texto', { buzon: correo, carpeta, limite }).catch(() => null))?.uids ?? []).filter((u) => todos.has(u));
  // Correos ya leídos con Word, Excel o PowerPoint que antes no se guardaban.
  const sinOffice = new Set(
    ((await api('POST', '/api/argos-mail/sin-office', { buzon: correo, carpeta, limite }).catch(() => null))?.uids ?? []).filter((u) => todos.has(u) && !sinTexto.includes(u)),
  );
  const faltan = [...sinTexto, ...sinOffice].slice(0, limite);
  if (!faltan.length) return 0;
  let lote = [];
  let n = 0;
  const enviar = async () => {
    if (lote.length) await api('POST', '/api/argos-mail/texto-correo', { buzon: correo, carpeta, items: lote }).catch((e) => log('  no se pudo guardar el texto de unos correos:', e.message));
    lote = [];
  };
  for (const uid of faltan) {
    const item = await Promise.race([
      (async () => {
        const raw = await fuente(frame, carpeta, uid);
        await pausa(CONF.pausaMs ?? 300);
        if (typeof raw !== 'string') {
          if (sinOffice.has(uid)) await api('POST', '/api/argos-mail/adjuntos-correo', { buzon: correo, carpeta, uid, adjuntos: [] }).catch(() => null);
          return { uid };
        }
        const m = await simpleParser(Buffer.from(raw, 'utf8'), { skipHtmlToText: false, skipTextLinks: true });
        const adjuntos = (m.attachments ?? []).map((a) => ({ nombre: a.filename ?? '', bytes: a.size, mime: a.contentType, enLinea: a.contentDisposition === 'inline' && !a.filename, contenido: a.content }));
        // Adjuntos útiles que ARGOS aún no tiene (p. ej. los Word y Excel de correos leídos antes): se guardan ahora.
        const utiles = adjuntos.filter(adjuntoUtil).map((a) => ({ ...a, mime: mimeDe(a.nombre), sha: createHash('sha256').update(a.contenido).digest('hex') }));
        if (utiles.length || sinOffice.has(uid)) {
          const r = await api('POST', '/api/argos-mail/adjuntos-correo', {
            buzon: correo,
            carpeta,
            uid,
            adjuntos: utiles.map(({ nombre, bytes, mime, sha }) => ({ nombre, bytes, mime, sha })),
          }).catch(() => null);
          for (const sha of r?.adjuntos_faltantes ?? []) {
            const a = utiles.find((x) => x.sha === sha);
            if (a && !(await subirArchivo(sha, a.contenido, a.nombre, a.mime))) log(`  no se pudo guardar «${a.nombre}»; se reintentará`);
          }
        }
        return { uid, texto: cuerpoPropio(m.text), adjuntos_lista: listaAdjuntos(adjuntos) };
      })(),
      pausa(MAX_POR_CORREO).then(() => null),
    ]).catch(() => null);
    n++;
    // Los que solo faltaban por sus adjuntos de Office ya tienen su texto: no se reenvía.
    if (item && !sinOffice.has(uid)) lote.push(item);
    if (lote.length >= 25) await enviar();
  }
  await enviar();
  log(`  ${nombreCarpeta(carpeta)}: completados ${n} correos anteriores (texto o adjuntos de Office)`);
  return n;
}

async function procesarBuzon(page, { correo, responsable, excluir = [] }) {
  const frame = await abrirBuzon(page, correo);
  if (!frame) return 'sesion_vencida';
  const env = await frame.evaluate(() => {
    const e = window.rcmail.env;
    return { carpetas: Object.keys(e.mailboxes || {}), sent_mailbox: e.sent_mailbox, junk_mailbox: e.junk_mailbox, trash_mailbox: e.trash_mailbox, drafts_mailbox: e.drafts_mailbox };
  });
  // Carpetas personales que el dueño pidió no leer (en config.json, por nombre legible: «Pasajes», «Usil - Personal»…).
  const fuera = new Set(excluir.map((x) => String(x).trim().toLowerCase()));
  const carpetas = carpetasPermitidas(env.carpetas, env).filter((c) => !fuera.has(nombreCarpeta(c).toLowerCase()) && !fuera.has(c.toLowerCase()));
  log(`${correo}: ${carpetas.length} carpetas permitidas de ${env.carpetas.length}${fuera.size ? ` (excluidas por ti: ${[...fuera].length})` : ''}`);
  const antes = await sinLeerPorCarpeta(frame, carpetas);
  const st = (estado[correo] ??= {});
  // Correos ya guardados a los que les falta un PDF (falló al subir): se vuelven a leer en esta corrida.
  const faltan = SIMULAR ? [] : ((await api('POST', '/api/argos-mail/faltantes', { buzon: correo }).catch(() => null))?.correos ?? []);
  if (faltan.length) log(`${correo}: ${faltan.length} correos con PDF pendiente; se reintentan`);
  let relleno = Number(CONF.rellenoTexto ?? 300);
  const r = { carpetas: carpetas.length, revisados: 0, enviados: 0, personales: 0, adjuntos: 0, omitidos_grandes: 0 };
  for (const carpeta of carpetas) {
    const conocidos = await api('POST', '/api/argos-mail/conocidos', { buzon: correo, carpeta });
    const enStark = new Set(conocidos.uids ?? []);
    // Cuando mejoran las reglas, los correos recientes que se descartaron se vuelven a clasificar (los 300 más nuevos).
    const previos = [...(st[carpeta] ?? [])].sort((a, b) => a - b);
    const revisar = (st.__reglas ?? 1) < REGLAS && !SIMULAR ? new Set(previos.filter((u) => !enStark.has(u)).slice(-300)) : new Set();
    const hechos = new Set(previos.filter((u) => !revisar.has(u)));
    for (const u of enStark) hechos.add(u);
    if (revisar.size) log(`  ${nombreCarpeta(carpeta)}: ${revisar.size} correos descartados se vuelven a revisar con las reglas nuevas`);
    if (args.has('--detalle')) log(`  leyendo ${nombreCarpeta(carpeta)}…`);
    const p1 = await listar(frame, carpeta, 1);
    const todos = new Set(p1.uids);
    for (let p = 2; p <= p1.paginas; p++) {
      (await listar(frame, carpeta, p)).uids.forEach((u) => todos.add(u));
      await pausa(CONF.pausaMs ?? 300);
    }
    let nuevos = [...todos].filter((u) => !hechos.has(u)).sort((a, b) => a - b);
    log(`  ${nombreCarpeta(carpeta)}: ${todos.size} correos, ${nuevos.length} nuevos${SIMULAR && nuevos.length > muestra(carpeta, env) ? ` (simulación: muestra de los ${muestra(carpeta, env)} más recientes)` : ''}`);
    if (SIMULAR) nuevos = nuevos.slice(-muestra(carpeta, env));
    const repetir = faltan.filter((x) => x.carpeta === carpeta && todos.has(x.uid)).map((x) => x.uid);
    if (repetir.length) nuevos = [...new Set([...repetir, ...nuevos])];
    const uno = async (uid) => {
        const raw = await fuente(frame, carpeta, uid);
        await pausa(CONF.pausaMs ?? 300);
        if (raw == null) return;
        if (typeof raw !== 'string' || raw.length > 25 * 1024 * 1024) {
          r.omitidos_grandes++;
          hechos.add(uid);
          return;
        }
        const m = await simpleParser(Buffer.from(raw, 'utf8'), { skipHtmlToText: false, skipTextLinks: true });
        const adjuntos = (m.attachments ?? []).map((a) => ({ nombre: a.filename ?? '', bytes: a.size, mime: a.contentType, enLinea: a.contentDisposition === 'inline' && !a.filename, contenido: a.content }));
        const de = m.from?.value?.[0]?.address ?? '';
        const para = (m.to?.value ?? []).map((x) => x.address).filter(Boolean);
        const cc = (m.cc?.value ?? []).map((x) => x.address).filter(Boolean);
        const cab = Object.fromEntries([...(m.headers ?? new Map())].map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
        const c = clasificar({ carpeta, env, de, para, cc, asunto: m.subject ?? '', texto: m.text ?? '', adjuntos, cabeceras: cab });
        // Un correo con el XML de una factura o nota de crédito es empresarial aunque te lo envíes a ti mismo.
        const xmls = xmlsDeComprobantes(adjuntos);
        if (!c.relevante && xmls.length) Object.assign(c, { relevante: true, motivo: 'comprobante electrónico', etiquetas: [...new Set([...c.etiquetas, 'factura'])] });
        r.revisados++;
        if (!c.relevante) {
          r.personales++;
        } else {
          const utiles = [];
          for (const a of adjuntos.filter(adjuntoUtil)) {
            const sha = createHash('sha256').update(a.contenido).digest('hex');
            // Propuesta enviada, brochure o estudio de CAENE Data: se guarda su versión liviana (el original sigue en el correo).
            const liviano = seAligera(a.nombre, m.subject ?? '', c.direccion) ? await Promise.race([aligerarPdf(a.contenido), pausa(90_000).then(() => null)]) : null;
            if (liviano) {
              r.aligeradas = (r.aligeradas ?? 0) + 1;
              utiles.push({ ...a, contenido: liviano, bytes: liviano.length, sha: createHash('sha256').update(liviano).digest('hex'), sha_original: sha, bytes_original: a.contenido.length });
            } else utiles.push({ ...a, mime: mimeDe(a.nombre), sha });
          }
          const res = await api('POST', '/api/argos-mail/mensaje', {
            buzon: correo,
            responsable,
            carpeta,
            uid,
            message_id: m.messageId ?? null,
            in_reply_to: m.inReplyTo ?? null,
            direccion: c.direccion,
            fecha: (m.date ?? new Date()).toISOString(),
            de_nombre: m.from?.value?.[0]?.name ?? null,
            de_correo: de,
            para: [...para, ...cc],
            asunto: m.subject ?? '',
            extracto: extracto(m.text),
            // Lo que dice el correo y la lista de todos sus adjuntos: para responder «¿qué me escribió EY?».
            texto: cuerpoPropio(m.text),
            adjuntos_lista: listaAdjuntos(adjuntos),
            // Para leer avisos de pago escritos en el correo (las reglas son conservadoras: si no calza, queda por confirmar).
            cuerpo: c.direccion === 'entrante' && c.etiquetas.includes('pago') ? String(m.text ?? '').slice(0, 4000) : null,
            firma: c.direccion === 'entrante' && !c.masivo ? firma(m.text) : null,
            etiquetas: c.etiquetas,
            masivo: c.masivo,
            adjuntos: utiles.map(({ nombre, bytes, mime, sha, sha_original }) => ({ nombre, bytes, mime, sha, sha_original })),
          });
          for (const sha of res.adjuntos_faltantes ?? []) {
            const a = utiles.find((x) => x.sha === sha);
            if (!a) continue;
          const guardado = await subirArchivo(sha, a.contenido, a.nombre, a.mime, a.sha_original ? { 'X-Sha-Original': a.sha_original, 'X-Bytes-Original': String(a.bytes_original) } : {});
          if (!guardado) log(`  no se pudo guardar el PDF «${a.nombre}»; se reintentará en la próxima lectura`);
          r.adjuntos++;
          }
          // Texto de los PDF (facturas, constancias, avisos) para la cobranza; si no se puede, lo hará tu navegador.
          if (!SIMULAR && (res.adjuntos_faltantes ?? []).length) {
            const items = [];
            for (const sha of res.adjuntos_faltantes) {
              const a = utiles.find((x) => x.sha === sha);
              const texto = a && esPdf(a.contenido) ? await Promise.race([textoPdf(a.contenido), pausa(30_000).then(() => null)]) : null;
              if (texto != null) items.push({ sha, texto });
            }
            if (items.length) await api('POST', '/api/argos-mail/texto', { items }).catch((e) => log('  no se pudo enviar el texto de un PDF:', e.message));
          }
          // Facturas y notas de crédito: el XML oficial (suelto o dentro del ZIP) va a ARGOS con el PDF del mismo correo.
          if (xmls.length && !SIMULAR) {
            const pdfs = utiles.map(({ sha, nombre }) => ({ sha, nombre }));
            const rc = await api('POST', '/api/argos-mail/comprobantes', { items: xmls.map((xml) => ({ xml, pdfs })) }).catch((e) => {
              log('  no se pudo enviar el XML de un comprobante:', e.message);
              return null;
            });
            if (rc) {
              r.comprobantes = (r.comprobantes ?? 0) + (rc.nuevos ?? 0);
              if (rc.conflictos) log(`  ${rc.conflictos} comprobante(s) con datos distintos a los de ARGOS: quedaron para revisión`);
            }
          } else if (xmls.length) r.comprobantes = (r.comprobantes ?? 0) + xmls.length;
          r.enviados++;
        }
        hechos.add(uid);
    };
    for (const uid of nuevos) {
      // Un correo que se traba (enorme o dañado) no puede frenar todo: a los 4 minutos se salta en esta corrida
      // (no se marca como hecho: se reintenta en la próxima) y queda anotado. Los errores siguen deteniendo el buzón.
      const fin = await Promise.race([uno(uid).then(() => 'ok'), pausa(MAX_POR_CORREO).then(() => 'tiempo')]);
      if (fin !== 'ok') {
        log(`  ${nombreCarpeta(carpeta)} #${uid}: tardó más de 4 minutos; lo salto por ahora y sigo`);
        (r.saltados ??= []).push(`${nombreCarpeta(carpeta)} #${uid}`);
      }
      st[carpeta] = [...hechos];
      if (r.revisados % 20 === 0) guardarEstado();
    }
    st[carpeta] = [...hechos];
    guardarEstado();
    // Correos leídos antes de que ARGOS guardara su texto: se completan de a pocos en cada corrida (misma vía de solo lectura).
    if (!SIMULAR && relleno > 0) relleno -= await completarTextos(frame, correo, carpeta, todos, relleno);
  }
  // Salvaguarda: ningún «sin leer» puede haber bajado por esta lectura.
  const despues = await sinLeerPorCarpeta(frame, carpetas);
  const bajaron = carpetas.filter((c) => Number.isFinite(antes[c]) && Number.isFinite(despues[c]) && despues[c] < antes[c]);
  if (bajaron.length) {
    corrida.buzones[correo] = { ...r, alerta: bajaron.map((c) => `${c}: ${antes[c]} → ${despues[c]}`) };
    return 'alerta_lectura';
  }
  corrida.buzones[correo] = r;
  // SUNAT a veces manda el ZIP y el PDF en correos separados: al final se enlazan los que quedaron sin PDF.
  if (!SIMULAR && (r.adjuntos || r.comprobantes)) await api('POST', '/api/argos-mail/comprobantes', { items: [] }).catch(() => null);
  if (!SIMULAR) st.__reglas = REGLAS;
  guardarEstado();
  log(`${correo}: revisados ${r.revisados}, empresariales ${r.enviados}, personales descartados ${r.personales}, adjuntos ${r.adjuntos}${r.aligeradas ? `, propuestas aligeradas ${r.aligeradas}` : ""}${r.comprobantes ? `, comprobantes desde XML ${r.comprobantes}` : ""}${r.saltados?.length ? `, saltados ${r.saltados.length}` : ""}`);
  return 'ok';
}

/** La clave del respaldo vive solo en config.json de esta laptop. Si no existe, se crea una vez. */
function claveRespaldo() {
  if (CONF.clave_respaldo) return CONF.clave_respaldo;
  const crudo = readFileSync(join(DIR, 'config.json'), 'utf8').replace(/^\uFEFF/, '');
  const c = JSON.parse(crudo);
  c.clave_respaldo = nuevaClave();
  writeFileSync(join(DIR, 'config.json'), JSON.stringify(c, null, 2));
  CONF.clave_respaldo = c.clave_respaldo;
  log('Se creó tu clave de respaldo. Guárdala en un lugar seguro con «5 - VER CLAVE DE RESPALDO».');
  return CONF.clave_respaldo;
}

async function respaldar(forzar = false) {
  const carpeta = carpetaDrive(CONF);
  if (!carpeta) {
    log('Respaldo: no encontré Google Drive para escritorio en esta laptop (G:\\Mi unidad). Pon la carpeta en config.json → "respaldo": { "carpeta": "..." }.');
    return;
  }
  if (!forzar && !tocaRespaldo(carpeta)) return;
  try {
    await hacerRespaldo({
      api: (ruta, cuerpo) => api('POST', ruta, cuerpo),
      bajar: bajarArchivo,
      carpeta,
      claveB64: claveRespaldo(),
      log,
    });
  } catch (e) {
    log('Respaldo: no se pudo completar:', e?.message ?? e);
  }
}

/**
 * Baja un archivo de STARK OS trozo por trozo (cada pedido lee una sola fila en el servidor, así no se pasa del tiempo
 * de cálculo del plan gratuito) y comprueba su huella. Devuelve null si falta algo.
 */
/** PDF que ya están en ARGOS pero sin su texto (de antes de que esta laptop los leyera): se bajan, se leen aquí y se envía solo el texto. */
async function completarPdfPendientes(maximo = 150) {
  let hechos = 0;
  while (hechos < maximo) {
    const p = await api('POST', '/api/argos-mail/pdf-pendientes', { limite: 20 }).catch(() => null);
    const lista = p?.pendientes ?? [];
    if (!lista.length) break;
    const items = [];
    for (const d of lista) {
      const datos = await bajarArchivo(d.sha).catch(() => null);
      // Dañado, protegido o que no se pudo bajar: queda leído sin texto para no repetirlo cada día.
      const texto = datos ? await Promise.race([textoPdf(datos), pausa(30_000).then(() => null)]) : null;
      items.push({ sha: d.sha, texto: texto ?? '' });
      if (items.length === 10) await api('POST', '/api/argos-mail/texto', { items: items.splice(0) });
    }
    if (items.length) await api('POST', '/api/argos-mail/texto', { items });
    hechos += lista.length;
  }
  if (hechos) log(`PDF pendientes: ${hechos} leídos en esta laptop.`);
  return hechos;
}

async function bajarArchivo(sha) {
  const h = { Authorization: `Bearer ${CONF.token}` };
  const trozos = [];
  let total = 1;
  for (let n = 0; n < total; n++) {
    let ok = null;
    for (let i = 1; i <= 3 && !ok; i++) {
      const r = await fetch(`${CONF.app}/api/argos-mail/archivo/${sha}/parte/${n}`, { headers: h, signal: AbortSignal.timeout(120_000) }).catch(() => null);
      if (r?.ok) {
        total = Number(r.headers.get('X-Partes')) || total;
        ok = Buffer.from(await r.arrayBuffer());
      } else if (r && r.status < 500) return null;
      else await pausa(3000 * i);
    }
    if (!ok) return null;
    trozos.push(ok);
  }
  const datos = Buffer.concat(trozos);
  return createHash('sha256').update(datos).digest('hex') === sha ? datos : null;
}

const TROZO = 1_400_000;
/** Sube un PDF a STARK OS. Los grandes van por trozos (cada pedido cabe en el tiempo del plan gratuito). Devuelve true si quedó guardado. */
async function subirArchivo(sha, contenido, nombre, mime, extra = {}) {
  const base = { Authorization: `Bearer ${CONF.token}`, 'X-Nombre': encodeURIComponent(nombre), ...extra };
  const pedir = async (url, body, headers) => {
    for (let i = 1; i <= 3; i++) {
      try {
        const x = await fetch(url, { method: 'PUT', headers, body, signal: AbortSignal.timeout(120_000) });
        if (x.ok) return true;
        if (x.status < 500) return false;
      } catch {}
      await pausa(4000 * i);
    }
    return false;
  };
  if (contenido.length <= TROZO) return pedir(`${CONF.app}/api/argos-mail/archivo/${sha}`, contenido, { ...base, 'Content-Type': mime || 'application/octet-stream' });
  const total = Math.ceil(contenido.length / TROZO);
  for (let n = 0; n < total; n++) {
    const ok = await pedir(`${CONF.app}/api/argos-mail/archivo/${sha}/parte/${n}`, contenido.subarray(n * TROZO, (n + 1) * TROZO), { ...base, 'Content-Type': 'application/octet-stream', 'X-Partes': String(total) });
    if (!ok) return false;
  }
  return true;
}

/** Propuestas ya guardadas antes de esta función: se bajan, se aligeran y la versión liviana reemplaza a la original. */
async function aligerarAntiguas() {
  let hechas = 0,
    ahorro = 0;
  for (let vuelta = 0; vuelta < 50; vuelta++) {
    const { propuestas } = await api('POST', '/api/argos-mail/propuestas/pendientes', {});
    if (!propuestas?.length) break;
    for (const p of propuestas) {
      const original = await bajarArchivo(p.sha);
      const liviano = original ? await Promise.race([aligerarPdf(original), pausa(120_000).then(() => null)]) : null;
      if (!liviano) {
        await api('POST', '/api/argos-mail/propuestas/revisada', { sha: p.sha });
        continue;
      }
      const nuevo = createHash('sha256').update(liviano).digest('hex');
      const subido = await subirArchivo(nuevo, liviano, p.nombre, 'application/pdf', { 'X-Sha-Original': p.sha, 'X-Bytes-Original': String(original.length) });
      if (!subido) {
        log(`  no se pudo guardar la versión liviana de «${p.nombre}»`);
        continue;
      }
      await api('POST', '/api/argos-mail/propuestas/reemplazar', { viejo: p.sha, nuevo });
      hechas++;
      ahorro += original.length - liviano.length;
    }
  }
  if (hechas) log(`Propuestas aligeradas: ${hechas} (${Math.round(ahorro / 1048576)} MB menos).`);
}

/**
 * Lectura única del histórico de XML (--xml-historico): vuelve a abrir, en solo lectura, solo los correos que ARGOS ya
 * tiene como comprobantes de SUNAT y manda su XML. No guarda correos nuevos ni cambia nada en el buzón.
 */
async function xmlHistorico(page, { correo }) {
  const frame = await abrirBuzon(page, correo);
  if (!frame) return 'sesion_vencida';
  const lista = (await api('POST', '/api/argos-mail/xml-historico', { buzon: correo }))?.correos ?? [];
  log(`${correo}: ${lista.length} correos de comprobantes por revisar`);
  const r = { revisados: 0, con_xml: 0, nuevos: 0, repetidos: 0, revision: 0, omitidos: 0 };
  let lote = [];
  const enviar = async () => {
    if (!lote.length) return;
    const rc = await api('POST', '/api/argos-mail/comprobantes', { items: lote }).catch((e) => (log('  no se pudo enviar un lote:', e.message), null));
    if (rc) {
      r.nuevos += rc.nuevos ?? 0;
      r.repetidos += rc.repetidos ?? 0;
      r.revision += rc.conflictos ?? 0;
      r.omitidos += (rc.omitidos ?? []).length;
    }
    lote = [];
    await pausa(1000);
  };
  for (const { carpeta, uid } of lista) {
    const raw = await fuente(frame, carpeta, uid).catch(() => null);
    await pausa(CONF.pausaMs ?? 300);
    if (typeof raw !== 'string') continue;
    const m = await simpleParser(Buffer.from(raw, 'utf8'), { skipHtmlToText: true, skipTextLinks: true });
    const adjuntos = (m.attachments ?? []).map((a) => ({ nombre: a.filename ?? '', bytes: a.size, mime: a.contentType, enLinea: a.contentDisposition === 'inline' && !a.filename, contenido: a.content }));
    r.revisados++;
    const xmls = xmlsDeComprobantes(adjuntos);
    if (!xmls.length) continue;
    r.con_xml++;
    const pdfs = adjuntos.filter(adjuntoUtil).map((a) => ({ sha: createHash('sha256').update(a.contenido).digest('hex'), nombre: a.nombre }));
    for (const xml of xmls) lote.push({ xml, pdfs });
    if (lote.length >= 10) await enviar();
  }
  await enviar();
  await api('POST', '/api/argos-mail/comprobantes', { items: [] }).catch(() => null);
  log(`${correo}: revisados ${r.revisados}, con XML ${r.con_xml}, nuevos ${r.nuevos}, ya estaban ${r.repetidos}, a revisión ${r.revision}, omitidos ${r.omitidos}`);
  return 'ok';
}

async function main() {
  mkdirSync(PERFIL, { recursive: true });
  if (args.has('--ver-clave')) {
    console.log(`\nTu clave de respaldo de ARGOS (cópiala en tu gestor de contraseñas; sin ella no se pueden abrir los respaldos):\n\n${claveRespaldo()}\n`);
    return;
  }
  if (args.has('--restaurar')) {
    const carpeta = carpetaDrive(CONF);
    if (!carpeta) throw new Error('No encontré la carpeta del respaldo en Google Drive.');
    const r = restaurar({ carpeta, claveB64: claveRespaldo(), destino: join(DIR, 'restaurado') });
    log(`Restaurado ${r.respaldo} en la carpeta «restaurado»: ${r.pdf} PDF y ${Object.values(r.tablas).reduce((a, b) => a + b, 0)} filas.`);
    return;
  }
  if (args.has('--respaldo')) return respaldar(true);
  if (args.has('--aligerar')) return aligerarAntiguas();
  if (args.has('--iniciar-sesion')) {
    const ctx = await chromium.launchPersistentContext(PERFIL, { headless: false });
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    await page.goto(TOOLS);
    console.log('Inicia sesión en SiteGround en la ventana (marca «Stay logged in»). Cuando veas la lista de buzones, ciérrala.');
    await page.waitForFunction(() => document.body?.innerText.includes('@caene.org.pe'), null, { timeout: 15 * 60_000 }).catch(() => {});
    await ctx.close();
    console.log('Listo: la sesión quedó guardada solo en esta laptop.');
    return;
  }
  if (args.has('--xml-historico')) {
    const ctx = await chromium.launchPersistentContext(PERFIL, { headless: true });
    try {
      const page = ctx.pages()[0] ?? (await ctx.newPage());
      const solo = [...args].find((a) => a.startsWith('--solo='))?.slice(7).split(',').map((x) => x.trim().toLowerCase());
      // Por defecto, solo el primer buzón (el del dueño, donde llegan sus facturas).
      const buzones = solo ? CONF.buzones.filter((x) => solo.includes(x.correo.toLowerCase())) : CONF.buzones.slice(0, 1);
      for (const b of buzones) log('Histórico XML:', await xmlHistorico(page, b));
    } finally {
      await ctx.close().catch(() => {});
    }
    return;
  }
  // Si ya hay una lectura en curso (por ejemplo, la primera lectura completa cuando llega la de las 7:00), esta no hace nada.
  let ctx;
  try {
    ctx = await chromium.launchPersistentContext(PERFIL, { headless: !args.has('--ver') });
  } catch (e) {
    if (/ProcessSingleton|already in use|user data directory is already|lockfile|Target page, context or browser has been closed/i.test(String(e?.message ?? e))) {
      log('Ya hay una lectura de ARGOS Mail en curso en esta laptop: esta se omite.');
      return;
    }
    throw e;
  }
  let page = ctx.pages()[0] ?? (await ctx.newPage());
  await reportar('en_curso', { inicio: new Date().toISOString() });
  let final = 'ok';
  try {
    // --solo=a@caene.org.pe,b@caene.org.pe limita la corrida a esos buzones (para repetir los que fallaron).
    const solo = [...args].find((a) => a.startsWith('--solo='))?.slice(7).split(',').map((x) => x.trim().toLowerCase());
    for (const b of CONF.buzones.filter((x) => !solo || solo.includes(x.correo.toLowerCase()))) {
      let e;
      try {
        try {
          e = await procesarBuzon(page, b);
        } catch (err) {
          // Si la pestaña se cayó (memoria), se abre una nueva y se reintenta ese buzón una vez.
          if (!/crash|Target closed|has been closed/i.test(String(err?.message ?? err))) throw err;
          log(`${b.correo}: la pestaña se cayó; abro otra y reintento`);
          await page.close().catch(() => {});
          page = await ctx.newPage();
          e = await procesarBuzon(page, b);
        }
      } catch (err) {
        if (page.isClosed() || /crash/i.test(String(err?.message ?? err))) page = await ctx.newPage().catch(() => page);
        // Un fallo técnico en un buzón no frena a los demás; queda anotado y la corrida termina como «error».
        const m = String(err?.message ?? err).slice(0, 300);
        log(`${b.correo}: no se pudo terminar (${m}); sigo con el siguiente buzón`);
        (corrida.fallidos ??= []).push({ correo: b.correo, error: m });
        final = 'error';
        corrida.error = `Buzones con fallo: ${corrida.fallidos.map((f) => f.correo).join(', ')}`;
        continue;
      }
      if (e !== 'ok') {
        final = e;
        log(`${b.correo}: ${e}`, corrida.buzones[b.correo]?.alerta ?? '');
        break; // sesión vencida o alerta de lectura: no se toca ningún buzón más
      }
    }
    // Una sola vez: los XML de las facturas ya guardadas en el buzón del dueño (se marca hecho al terminar bien).
    if (final === 'ok' && !SIMULAR && !estado._xml_historico) {
      const h = await xmlHistorico(page, CONF.buzones[0]).catch((e) => (log('Histórico XML: no se pudo terminar:', e?.message ?? e), 'error'));
      if (h === 'ok') {
        estado._xml_historico = new Date().toISOString();
        guardarEstado();
      }
    }
  } catch (err) {
    final = 'error';
    corrida.error = String(err?.message ?? err).slice(0, 500);
    log('Error:', corrida.error);
  } finally {
    await ctx.close().catch(() => {});
  }
  await reportar(final, corrida);
  log('Fin:', final, SIMULAR ? '(simulación: no se envió nada)' : '');
  if (!SIMULAR) {
    await completarPdfPendientes().catch((e) => log('PDF pendientes: no se pudo terminar:', e?.message ?? e));
    await aligerarAntiguas().catch((e) => log('Propuestas: no se pudo terminar de aligerar:', e?.message ?? e));
    await respaldar(); // una vez por semana, después de leer
  }
  process.exitCode = final === 'ok' ? 0 : 1;
}

main();
