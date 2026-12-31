// ARGOS Mail · decide qué correo es empresarial ANTES de que salga de la laptop. Lo personal no se envía.
// Puro (sin red ni disco) para poder probarlo.

const LIBRES = new Set(['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'yahoo.es', 'live.com', 'icloud.com', 'msn.com', 'hotmail.es', 'outlook.es', 'protonmail.com', 'gmail.es']);
export const PROPIO = 'caene.org.pe';

export function dominioEmpresa(correo) {
  const d = String(correo ?? '').toLowerCase().split('@')[1]?.trim();
  if (!d || LIBRES.has(d) || d === PROPIO || d.endsWith('.' + PROPIO)) return null;
  return d;
}

// Carpetas que NUNCA se abren: spam, papelera, borradores y cualquier nombre sospechoso.
const PROHIBIDA = /(spam|junk|basura|correo no deseado|no deseado|trash|papelera|eliminad|deleted|borrador|draft|virus|phish|malware|cuarentena|quarantine|sospech|suspicious|fraude|scam|archive\.spam)/i;
/** Carpetas permitidas: Entrada, Enviados y las carpetas propias (de empresas), nunca las prohibidas. */
export function carpetasPermitidas(todas, env = {}) {
  const fijas = new Set([env.junk_mailbox, env.trash_mailbox, env.drafts_mailbox].filter(Boolean));
  return todas.filter((c) => !fijas.has(c) && !PROHIBIDA.test(c) && (c === 'INBOX' || c === env.sent_mailbox || /^INBOX[./]/.test(c) || !c.includes('INBOX')));
}
export const esEnviados = (c, env = {}) => c === env.sent_mailbox || /(^|[./])(sent|enviados|sent items|elementos enviados)$/i.test(c);
export const esCarpetaEmpresa = (c, env = {}) => c !== 'INBOX' && !esEnviados(c, env);

const ETIQUETAS = [
  ['oc', /\b(orden(es)?\s+de\s+compra|purchase\s+order)\b|\bO\.?C\.?\s*(n[°ºo.]*\s*)?\d{6,}|\bOC\b/],
  ['os', /\borden(es)?\s+de\s+servicio\b|\bO\.?S\.?\s*(n[°ºo.]*\s*)?\d{6,}/i],
  ['hes', /\bHES\b|hoja\s+de\s+entrada|entrada\s+de\s+servicio/i],
  ['contrato', /\bcontrato|\badenda|\bconvenio/i],
  ['factura', /\bfactura|nota\s+de\s+cr[eé]dito|comprobante\s+electr/i],
  ['pago', /\bconstancia\s+de\s+(pago|dep[oó]sito)|\babono\b|transferencia|\bdetracci[oó]n|\bpago\s+(realizado|efectuado|programado)|conformidad\s+a\s+la\s*\(?s?\)?\s+factura|confirmaci[oó]n\s+de\s+fne/i],
  // Compras de pasajes y viajes: la confirmación de la reserva, los boletos o la tarjeta de embarque.
  ['viaje', /booking.{0,20}confirmation|confirmaci[oó]n\s+de\s+(la\s+|tu\s+)?(reserva|compra)|reserva\s+confirmada|tarjeta\s+de\s+embarque|boarding\s+pass|n[uú]mero\s+de\s+(billete|boleto)|e-?ticket|referencia\s+de\s+reserva/i],
  ['propuesta', /\bpropuesta|\bcotizaci[oó]n|\bauspicio|\bpatrocinio/i],
  ['acta', /\bacta\s+de\s+conformidad|\bconformidad\s+de\s+servicio/i],
];
export function etiquetas(texto) {
  return ETIQUETAS.filter(([, re]) => re.test(texto)).map(([k]) => k);
}

// Solo PDF (facturas, OC, HES, contratos, constancias): ni fotos, ni videos, ni otros archivos.
const ADJUNTO_UTIL = /\.pdf$/i;
// Formatos de Office (formularios para llenar, contratos en Word, cuadros en Excel): se guardan tal cual, hasta 15 MB.
const OFFICE = /\.(docx?|xlsx?|pptx?)$/i;
export const esPdf = (c) => !c || (c.length > 4 && c[0] === 0x25 && c[1] === 0x50 && c[2] === 0x44 && c[3] === 0x46); // «%PDF»
// Office moderno es un ZIP («PK\x03\x04»); el antiguo (.doc/.xls/.ppt), un contenedor OLE (D0 CF 11 E0).
const esOffice = (c) => !c || (c.length > 4 && ((c[0] === 0x50 && c[1] === 0x4b && c[2] === 0x03 && c[3] === 0x04) || (c[0] === 0xd0 && c[1] === 0xcf && c[2] === 0x11 && c[3] === 0xe0)));
export const adjuntoUtil = (a) =>
  !a.enLinea &&
  a.bytes > 0 &&
  ((ADJUNTO_UTIL.test(a.nombre ?? '') && esPdf(a.contenido) && a.bytes <= 25 * 1024 * 1024) || (OFFICE.test(a.nombre ?? '') && esOffice(a.contenido) && a.bytes <= 15 * 1024 * 1024));
const MIMES = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
/** Tipo del archivo por su extensión (lo que diga el correo no siempre es exacto). */
export const mimeDe = (nombre) => MIMES[String(nombre ?? '').toLowerCase().split('.').pop()] ?? 'application/octet-stream';

/**
 * m: { carpeta, env, de, para[], cc[], asunto, texto, adjuntos[{nombre,bytes,enLinea}], cabeceras{} }
 * → { relevante, motivo, direccion, masivo, etiquetas }
 */
export function clasificar(m) {
  const direccion = esEnviados(m.carpeta, m.env) ? 'saliente' : 'entrante';
  const h = m.cabeceras ?? {};
  const de = String(m.de ?? '').toLowerCase();
  const masivo = Boolean(h['list-unsubscribe'] || /bulk|list|junk/i.test(String(h.precedence ?? '')) || /(no-?reply|newsletter|mailer|notificaciones?@|marketing@)/.test(de));
  const util = (m.adjuntos ?? []).filter(adjuntoUtil);
  const et = etiquetas([m.asunto, ...util.map((a) => a.nombre), (m.texto ?? '').slice(0, 4000)].join('\n'));
  const externos = [de, ...(m.para ?? []), ...(m.cc ?? [])].map(dominioEmpresa).filter(Boolean);
  const base = { direccion, masivo, etiquetas: et };
  if (esCarpetaEmpresa(m.carpeta, m.env)) return { ...base, relevante: true, motivo: 'carpeta de empresa' };
  if (externos.length && !masivo) return { ...base, relevante: true, motivo: 'conversación con empresa' };
  if (et.length && (util.length || externos.length)) return { ...base, relevante: true, motivo: 'documento empresarial' };
  // Una reserva o boleto enviado al correo de CAENE es la prueba de que esa compra ya se hizo, aunque venga de un remitente automático.
  if (et.includes('viaje') && !esEnviados(m.carpeta, m.env)) return { ...base, relevante: true, motivo: 'compra de pasajes' };
  return { ...base, relevante: false, motivo: masivo ? 'masivo' : externos.length ? 'sin señales' : 'personal o interno' };
}

/** Texto corto para ARGOS (sin firmas largas ni espacios). */
export const extracto = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 600);

/** ¿Esta línea empieza la cita del correo anterior? */
const esCita = (l) =>
  /^\s*>/.test(l) ||
  /^(El|On)\s.+(escribi[oó]|wrote):?\s*$/i.test(l.trim()) ||
  /^\s*(De|From|Enviado el|Sent):\s/i.test(l) ||
  /^-{2,}\s*(Mensaje original|Original Message|Forwarded)/i.test(l.trim());

/** Lo que dice el correo (sin la cita de los anteriores), para que ARGOS pueda responder qué se escribió. */
export function cuerpoPropio(texto) {
  const lineas = String(texto ?? '').replace(/\r/g, '').split('\n');
  const corte = lineas.findIndex(esCita);
  return (corte > 0 ? lineas.slice(0, corte) : lineas)
    .map((l) => l.replace(/[ \t]+/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 8000);
}

/** Todos los adjuntos del correo (solo nombre y tamaño; los archivos no se copian). */
export const listaAdjuntos = (adjuntos) =>
  (adjuntos ?? [])
    .filter((a) => a.nombre && !a.enLinea)
    .slice(0, 40)
    .map((a) => ({ nombre: String(a.nombre).slice(0, 200), bytes: a.bytes ?? null }));

/** Firma del remitente: las últimas líneas propias del mensaje, antes de la cita del correo anterior. */
export function firma(texto) {
  const lineas = String(texto ?? '').split(/\r?\n/);
  const corte = lineas.findIndex(
    (l) =>
      /^\s*>/.test(l) ||
      /^(El|On)\s.+(escribi[oó]|wrote):?\s*$/i.test(l.trim()) ||
      /^\s*(De|From|Enviado el|Sent):\s/i.test(l) ||
      /^-{2,}\s*(Mensaje original|Original Message|Forwarded)/i.test(l.trim()),
  );
  const propias = (corte >= 0 ? lineas.slice(0, corte) : lineas).map((l) => l.trim()).filter(Boolean);
  return propias.slice(-12).join('\n').slice(0, 800);
}
