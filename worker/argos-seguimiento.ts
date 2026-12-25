// ARGOS · seguimiento puro (sin base de datos): quién está atrasado, en qué y con qué empresa.
// - Compromisos: avisos escalonados 7 y 3 días antes, el día, el día siguiente; desde 7 días de atraso es «crítico».
// - Correos: un hilo cuyo último mensaje es de una empresa (no masivo) y lleva 2 días hábiles sin respuesta de CAENE.

export type Nivel = 'por_vencer' | 'hoy' | 'atrasado' | 'critico';

/** Días entre dos fechas AAAA-MM-DD (b − a), en calendario. */
export const dias = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10) + 'T12:00:00Z') - Date.parse(a.slice(0, 10) + 'T12:00:00Z')) / 864e5);

/** Días hábiles (lun–vie) transcurridos desde `desde` hasta `hoy`, sin contar el día de inicio. */
export function diasHabiles(desde: string, hoy: string): number {
  let n = 0;
  const d = new Date(desde.slice(0, 10) + 'T12:00:00Z');
  const fin = Date.parse(hoy.slice(0, 10) + 'T12:00:00Z');
  while (true) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getTime() > fin) break;
    const w = d.getUTCDay();
    if (w !== 0 && w !== 6) n++;
  }
  return n;
}

/** Nivel de un compromiso con fecha, o null si aún no toca avisar (o ya no está pendiente). */
export function nivel(fecha: string | null, hoy: string): Nivel | null {
  if (!fecha) return null;
  const d = dias(hoy, fecha); // > 0: faltan d días
  if (d > 7) return null;
  if (d > 0) return 'por_vencer';
  if (d === 0) return 'hoy';
  if (d > -7) return 'atrasado';
  return 'critico';
}

/** ¿Toca avisar hoy? 7 y 3 días antes, el día, el día siguiente, y luego cada lunes mientras siga atrasado. */
export function tocaAvisar(fecha: string, hoy: string): boolean {
  const d = dias(hoy, fecha);
  if ([7, 3, 0, -1].includes(d)) return true;
  return d < -1 && new Date(hoy + 'T12:00:00Z').getUTCDay() === 1;
}

const PREFIJOS = /^\s*((re|rv|fw|fwd|res|enc|r)\s*(\[\d+\])?\s*:\s*)+/i;
/** Asunto sin «RE:», «RV:», «FW:»… ni espacios repetidos, en minúsculas: agrupa respuestas y reenvíos. */
export const asuntoBase = (s: string | null | undefined) =>
  (s ?? '')
    .replace(PREFIJOS, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .slice(0, 160);
export const claveHilo = (asunto: string | null | undefined, dominio: string | null | undefined) => `${asuntoBase(asunto)}|${(dominio ?? '').toLowerCase()}`;

export interface CorreoHilo {
  hilo: string;
  direccion: 'entrante' | 'saliente';
  fecha: string;
  masivo: number;
  responsable: string | null;
  grupo: string | null;
  asunto: string | null;
  de_correo: string | null;
  dominio: string | null;
  extracto?: string | null;
  para?: string | null;
  etiquetas?: string | null;
}

export interface SinRespuesta {
  hilo: string;
  asunto: string | null;
  de: string | null;
  dominio: string | null;
  grupo: string | null;
  responsables: string[];
  desde: string;
  dias_habiles: number;
  nivel: Nivel;
}

/** Remitentes automáticos: nunca esperan respuesta. */
const AUTOMATICO = /(^|[._-])(no-?reply|do-?not-?reply|noresponder|no-?responder|notificaciones?|notifications?|mailer-daemon|postmaster|alertas?|newsletter|boletin)([._-]|@)/i;

const ASUNTO_AUTOMATICO = /^\s*(respuesta autom[aá]tica|autom[aá]tica:|out of office|fuera de (la )?oficina|auto(matic)?[- ]?reply|sistema de recepci[oó]n|ebiz\b)|^invitaci[oó]n:.*@/i;
const REACCION = /reacted to your message|reaccion[oó] a trav[eé]s de|^\s*\[like\]/i;
const AVISO_SEGURIDAD = /🚨[^.]*\.[^.]*\.[^.]*\./;
/** Cierre de conversación: «gracias», «recibido», «conforme», «nos vemos»… */
const CIERRE = /^(hola[^.!]{0,40}[,.!]?\s*)?((muchas |mil )?gracias|recibido|conforme|perfecto|listo|ok\b|de acuerdo|excelente|genial|entendido|confirmamos la recepci[oó]n|hemos tomado nota|nos vemos|quedamos as[ií]|todo ok)/i;
/** Entrega de lo que CAENE pidió: no espera respuesta salvo que además pida algo. */
const ENTREGA = /(env[ií]o|adjunto|comparto|te paso|les paso|detallo|remito|se remite|he compartido).{0,50}(informaci[oó]n|datos|documento|constancia|contrato|material)|datos solicitados|informaci[oó]n solicitada/i;
/** Pedido explícito a CAENE. */
const PIDE =
  /favor de|podr[ií]an|podr[ií]as|podr[aá]s|me ayudas|nos ayudas|quedo atent|quedamos atent|sin respuesta|sin tener respuesta|solicito|solicitamos|les solicit|te solicit|agradecer[eé]|agradeceremos|necesitamos|necesito|requerimos|requiero|pendiente de|recordatorio|confirmar(nos|me)?\b|cu[eé]ntame|cu[eé]ntenos|env[ií]en|env[ií]a(me|nos)|enviar(nos|me)|hacerme llegar|hacernos llegar|completar|firmar|revisar|comp[aá]rte(me|nos)/i;

/** Lo que escribió el remitente, sin la cita del correo anterior ni la publicidad del celular. */
export function textoPropio(t: string | null | undefined): string {
  const s = String(t ?? '').replace(AVISO_SEGURIDAD, '');
  const i = s.search(/(\bEl\s.{3,80}(escribi[oó]|wrote)|\bOn\s.{3,80}wrote|\bDe:\s|\bFrom:\s|_{8,}|-{3,}\s*(Mensaje original|Original Message|Forwarded)|Enviado desde mi|Obtener Outlook|Get Outlook)/i);
  return (i >= 0 ? s.slice(0, i) : s).replace(/\s+/g, ' ').trim();
}

/** ¿El último correo de la empresa espera algo de CAENE? Los cierres, entregas, reacciones y respuestas automáticas no. */
export function esperaRespuesta(c: Pick<CorreoHilo, 'asunto' | 'extracto' | 'etiquetas'>): boolean {
  if (ASUNTO_AUTOMATICO.test(c.asunto ?? '') || REACCION.test(c.extracto ?? '')) return false;
  if (c.extracto == null) return true; // sin texto no se puede descartar
  const texto = textoPropio(c.extracto);
  const pide = PIDE.test(texto);
  if (pide) return true;
  // Una OC, OS, HES, contrato o acta que llega siempre pide una acción de CAENE (aceptar, facturar, firmar).
  if (/"(oc|os|hes|contrato|acta)"/.test(c.etiquetas ?? '') && !CIERRE.test(texto)) return true;
  if (CIERRE.test(texto) || ENTREGA.test(texto)) return false;
  return /[¿?]/.test(texto);
}

/** Hilos esperando respuesta de CAENE (el mismo correo puede haber llegado a varios buzones: todos sus dueños responden). */
export function sinRespuesta(correos: CorreoHilo[], hoy: string, minimo = 2): SinRespuesta[] {
  const por = new Map<string, CorreoHilo[]>();
  const salientes = correos.filter((c) => c.direccion === 'saliente');
  for (const c of correos) (por.get(c.hilo) ?? por.set(c.hilo, []).get(c.hilo)!).push(c);
  const out: SinRespuesta[] = [];
  for (const [hilo, lista] of por) {
    lista.sort((a, b) => a.fecha.localeCompare(b.fecha));
    const ultimo = lista.at(-1)!;
    if (ultimo.direccion !== 'entrante' || ultimo.masivo) continue;
    if (AUTOMATICO.test(ultimo.de_correo ?? '')) continue;
    // Solo seguimiento con empresas: organizaciones de ARGOS (clientes y auspiciadores, con comprobantes) o una
    // conversación real con una empresa en la que CAENE ya escribió. Boletines, publicidad, avisos de pago o de
    // mesa de partes y correos internos no son pendientes.
    const conEmpresa = !!ultimo.grupo || (!!ultimo.dominio && lista.some((c) => c.direccion === 'saliente'));
    if (!conEmpresa) continue;
    if (!esperaRespuesta(ultimo)) continue;
    // Cruce entre buzones y asuntos: si cualquier socio le escribió a esa empresa después, la conversación sigue viva.
    const dom = ultimo.dominio;
    const contestado = salientes.some(
      (c) => c.fecha > ultimo.fecha && ((!!dom && (c.dominio === dom || (c.para ?? '').includes(`@${dom}`))) || (!!ultimo.grupo && c.grupo === ultimo.grupo)),
    );
    if (contestado) continue;
    const dh = diasHabiles(ultimo.fecha, hoy);
    if (dh < minimo) continue;
    // Todas las copias del último mensaje (mismo minuto) llegan a sus buzones: esos dueños son los responsables.
    const responsables = [...new Set(lista.filter((c) => c.direccion === 'entrante' && c.fecha.slice(0, 16) === ultimo.fecha.slice(0, 16)).map((c) => c.responsable ?? '—'))];
    out.push({
      hilo,
      asunto: ultimo.asunto,
      de: ultimo.de_correo,
      dominio: ultimo.dominio,
      grupo: ultimo.grupo,
      responsables,
      desde: ultimo.fecha,
      dias_habiles: dh,
      nivel: dh >= 7 ? 'critico' : 'atrasado',
    });
  }
  return out.sort((a, b) => b.dias_habiles - a.dias_habiles);
}

const LIBRES = new Set(['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'yahoo.es', 'live.com', 'icloud.com', 'msn.com', 'hotmail.es', 'outlook.es', 'protonmail.com', 'gmail.es']);
/** Dominio de correo corporativo (no gratuito ni de CAENE), o null. */
export function dominioEmpresa(correo: string | null | undefined): string | null {
  const d = (correo ?? '').toLowerCase().split('@')[1]?.trim();
  if (!d || LIBRES.has(d) || d === 'caene.org.pe' || d.endsWith('.caene.org.pe')) return null;
  return d;
}

const sinTildes = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
const TELEFONO = /(\+?51[\s.-]?)?9\d{2}[\s.-]?\d{3}[\s.-]?\d{3}\b|\(?0?1\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/;

/**
 * Cargo y teléfono desde la firma de un correo: la línea que sigue al nombre del remitente es el cargo si parece uno
 * (sin correo, web ni números). Si no hay certeza, null: nunca se adivina.
 */
export function datosDeFirma(firma: string | null | undefined, nombre: string | null | undefined): { cargo: string | null; telefono: string | null } {
  const L = String(firma ?? '')
    .split(/\r?\n/)
    .map((l) => l.replace(/[*_|•·]+/g, ' ').trim())
    .filter(Boolean);
  const n = sinTildes(String(nombre ?? '').replace(/["']/g, ''));
  const partes = n.split(' ').filter((p) => p.length > 1);
  if (!L.length || partes.length < 2) return { cargo: null, telefono: null };
  const clave = partes.slice(0, 2).join(' ');
  const i = L.findIndex((l) => {
    const x = sinTildes(l);
    return x.length <= 70 && (x.includes(clave) || (x.includes(partes[0]) && x.includes(partes.at(-1)!)));
  });
  if (i < 0) return { cargo: null, telefono: null };
  const c = L[i + 1];
  const esCargo =
    !!c &&
    c.length >= 3 &&
    c.length <= 90 &&
    /[a-záéíóúñ]/i.test(c) &&
    !/@|https?:|www\.|\d{3}/i.test(c) &&
    !/^(tel|telf|cel|celular|movil|móvil|phone|t\.|m\.|anexo|direcci|av\.|calle|jr\.)/i.test(c) &&
    !/^(saludos|atentamente|gracias|cordialmente|best|regards)/i.test(c);
  const tel = L.slice(i, i + 8)
    .map((l) => l.match(TELEFONO)?.[0])
    .find(Boolean);
  return { cargo: esCargo ? c : null, telefono: tel ? tel.trim() : null };
}
