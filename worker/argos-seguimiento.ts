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
  motivo?: 'pedido' | 'accion';
}

/** Remitentes automáticos: nunca esperan respuesta. */
export const AUTOMATICO = /(^|[._-])(no-?reply|do-?not-?reply|noresponder|no-?responder|notificaciones?|notifications?|mailer-daemon|postmaster|alertas?|newsletter|boletin)([._-]|@)/i;

const ASUNTO_AUTOMATICO = /^\s*(respuesta autom[aá]tica|autom[aá]tica:|out of office|fuera de (la )?oficina|auto(matic)?[- ]?reply|sistema de recepci[oó]n|ebiz\b)|^invitaci[oó]n:.*@/i;
const REACCION = /reacted to your message|reaccion[oó] a trav[eé]s de|^\s*\[like\]/i;
const AVISO_SEGURIDAD = /🚨[^.]*\.[^.]*\.[^.]*\./;
/** Cierre de conversación: «gracias», «recibido», «conforme», «nos vemos»… */
const CIERRE = /^((hola|estimad[oa]s?|buen(os|as) (d[ií]as|tardes|noches))[^.!]{0,40}[,.!:]?\s*)?((muchas |mil )?gracias|recibido|conforme|perfecto|listo|ok\b|de acuerdo|excelente|genial|entendido|confirmamos la recepci[oó]n|hemos tomado nota|nos vemos|quedamos as[ií]|todo ok)/i;
/** Temas comerciales: auspicios, propuestas, convenios, contratos, cobros. Si la empresa escribe, la pelota está en CAENE. */
const COMERCIAL = /auspici|patrocin|propuesta|convenio|alianza|cotizaci|contrato|factura|orden de (compra|servicio)|renovaci|membres[ií]a|\bpago|documentos|carterizaci|aportes?\b/i;
/** Traspaso o próximos pasos: alguien nuevo va a coordinar con CAENE. */
const SIGUIENTE = /te pongo en contacto|les? pongo en contacto|te presento|les presento|pongo en copia|estar[aá] coordinando|coordinar[aá] contigo|siguientes pasos|pr[oó]ximos pasos|quedo a la espera|quedamos a la espera|a la espera de/i;
/** Entrega de lo que CAENE pidió: no espera respuesta salvo que además pida algo. */
const ENTREGA = /(env[ií]o|adjunto|comparto|te paso|les paso|detallo|remito|se remite|he compartido).{0,50}(informaci[oó]n|datos|documento|constancia|contrato|material|tickets?|boletos?|pasajes?|reporte|informe|archivo)|datos solicitados|informaci[oó]n solicitada/i;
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
  const pide = PIDE.test(texto) || SIGUIENTE.test(texto);
  if (pide) return true;
  // En un tema comercial, todo lo que no sea un cierre corto («gracias», «recibido») queda en manos de CAENE.
  if (COMERCIAL.test(c.asunto ?? '') && !(CIERRE.test(texto) && texto.length < 200) && !ENTREGA.test(texto)) return true;
  // Una OC, OS, HES, contrato o acta que llega siempre pide una acción de CAENE (aceptar, facturar, firmar).
  if (/"(oc|os|hes|contrato|acta)"/.test(c.etiquetas ?? '') && !CIERRE.test(texto)) return true;
  if (CIERRE.test(texto) || ENTREGA.test(texto)) return false;
  return /[¿?]/.test(texto);
}

/** Algo que CAENE tiene que hacer aunque nadie espere una respuesta: un enlace o un plazo de pago. */
const ACCION =
  /enlace de pago|link de pago|payment link|realizar el pago|finalizar la emisi[oó]n|pendiente de pago|pago pendiente|pagar antes|fecha l[ií]mite (de pago|para)|vence(n)? (el|hoy|ma[nñ]ana)|vencimiento de (su |la )?(pago|factura|reserva)|caduca|expira/i;
// Publicidad (también la de universidades y cursos, aunque llegue a tu nombre): «últimas horas», «tu beneficio vence hoy», «hasta agotar cupos».
const PUBLICIDAD = /cobra a |cobra en|descubre|webinar|\bdemo\b|oferta|descuento|promoci|suscr[ií]bete|reg[ií]strate|beneficio|[uú]ltimas? horas|[uú]ltimo d[ií]a|hasta agotar|aprovecha|cupos|cursos|inscr[ií]bete|matr[ií]cula|\bbecas?\b|\b\d{1,2} ?% (de )?(dscto|off)/i;
const YA_PAGADO = /ha sido pagad|pago (realizado|confirmado|exitoso|recibido)|gracias por tu (pago|compra)|crea tu|evaluar tu viaje|c[oó]mo estuvo/i;
/** Señales de que una compra ya se hizo: boletos emitidos, tarjeta de embarque, compra confirmada. */
const COMPRADO = /ha sido pagad|pago (realizado|confirmado|exitoso|recibido)|gracias por tu (pago|compra)|ya compraste|compra (confirmada|exitosa|realizada)|confirmaci[oó]n de (tu |la )?(compra|reserva|pago)|tarjeta de embarque|boarding pass|check-?in|boletos? electr[oó]nicos?|e-?tickets?|itinerario|comprobante de pago|booking.{0,20}confirmation|reserva confirmada|referencia de reserva|n[uú]mero de (billete|boleto)|ticket number/i;
const VACIAS = new Set(['para', 'compra', 'pago', 'enlace', 'link', 'disponible', 'boletos', 'boleto', 'pasajes', 'reserva', 'factura', 'caene', 'fwd', 'con', 'los', 'las', 'del']);
/** Marcas de un pago (palabras en mayúsculas del asunto como «LATAM», y el nombre del dominio): sirven para cruzar la compra. */
export function marcas(c: Pick<CorreoHilo, 'asunto' | 'dominio'>): string[] {
  const m = new Set<string>();
  for (const w of (c.asunto ?? '').match(/\b[A-ZÁÉÍÓÚÑ]{3,}\b/g) ?? []) if (!VACIAS.has(w.toLowerCase())) m.add(w.toLowerCase());
  const b = dominioBase(c.dominio)?.split('.')[0];
  if (b && b.length >= 3) m.add(b);
  return [...m];
}
/** ¿Algún correo posterior, de cualquier buzón, muestra que esa compra ya se hizo (boletos, tarjeta de embarque…)? */
export function yaComprado(accion: Pick<CorreoHilo, 'asunto' | 'dominio' | 'fecha'>, correos: Pick<CorreoHilo, 'asunto' | 'extracto' | 'dominio' | 'fecha'>[]): boolean {
  const m = marcas(accion);
  if (!m.length) return false;
  return correos.some((c) => {
    if (c.fecha <= accion.fecha) return false;
    const t = `${c.asunto ?? ''} ${c.extracto ?? ''}`;
    if (!COMPRADO.test(t)) return false;
    const donde = `${(c.dominio ?? '').toLowerCase()} ${t.toLowerCase()}`;
    return m.some((w) => donde.includes(w));
  });
}
/** Solo correos dirigidos (no masivos) y que no anuncien que ya se pagó. */
export const esAccion = (c: Pick<CorreoHilo, 'asunto' | 'extracto' | 'masivo'>) => {
  const t = `${c.asunto ?? ''} ${c.extracto ?? ''}`;
  return !c.masivo && ACCION.test(t) && !YA_PAGADO.test(t) && !PUBLICIDAD.test(c.asunto ?? '');
};

const SEGUNDO_NIVEL = /^(com|org|edu|gob|net|co|ac|gov|mil|nom)$/;
/** Dominio de la organización: mx.ey.com y pe.ey.com → ey.com; fca.unmsm.edu.pe → unmsm.edu.pe. */
export function dominioBase(d: string | null | undefined): string | null {
  const p = (d ?? '').toLowerCase().split('.').filter(Boolean);
  if (p.length < 2) return null;
  const n = p.length >= 3 && SEGUNDO_NIVEL.test(p.at(-2)!) && p.at(-1)!.length === 2 ? 3 : 2;
  return p.slice(-n).join('.');
}

/**
 * Pendientes de CAENE con empresas (el mismo correo puede haber llegado a varios buzones: todos sus dueños responden).
 * - pedido: la empresa espera algo (pide, pregunta o envía una OC, contrato o acta) y nadie de CAENE le escribió
 *   después, desde ningún buzón ni asunto.
 * - accion: un enlace o un plazo de pago (pasajes, reservas, facturas), aunque venga de un sistema automático.
 */
export function sinRespuesta(correos: CorreoHilo[], hoy: string, minimo = 2): SinRespuesta[] {
  const por = new Map<string, CorreoHilo[]>();
  const salientes = correos.filter((c) => c.direccion === 'saliente');
  // Organizaciones conocidas por su dominio base: si pe.ey.com es de una organización de ARGOS, mx.ey.com también.
  const grupoBase = new Map<string, string>();
  // Empresas con las que hay temas de CAENE (su nombre aparece en algún correo con ellas): lo demás es personal.
  const conCaene = new Set<string>();
  for (const c of correos) {
    const b = dominioBase(c.dominio);
    if (c.dominio && /caene/i.test(`${c.asunto ?? ''} ${c.extracto ?? ''}`)) conCaene.add(c.dominio);
    if (b && c.grupo && !grupoBase.has(b)) grupoBase.set(b, c.grupo);
    (por.get(c.hilo) ?? por.set(c.hilo, []).get(c.hilo)!).push(c);
  }
  const out: SinRespuesta[] = [];
  for (const [hilo, lista] of por) {
    lista.sort((a, b) => a.fecha.localeCompare(b.fecha));
    const ultimo = lista.at(-1)!;
    if (ultimo.direccion !== 'entrante') continue;
    const base = dominioBase(ultimo.dominio);
    const grupo = ultimo.grupo ?? (base ? grupoBase.get(base) ?? null : null);
    // Solo pagos y plazos de CAENE (pasajes, auspicios, facturas): nunca los personales de nadie (estudios, compras).
    const deCaene = !!grupo || (!!ultimo.dominio && conCaene.has(ultimo.dominio));
    const accion = deCaene && esAccion(ultimo) && !REACCION.test(ultimo.extracto ?? '') && !yaComprado(ultimo, correos);
    let motivo: 'pedido' | 'accion';
    if (accion) motivo = 'accion';
    else {
      if (ultimo.masivo || AUTOMATICO.test(ultimo.de_correo ?? '')) continue;
      // Solo empresas: una organización de ARGOS (también por su dominio base), una conversación en la que CAENE ya
      // escribió, o un pedido dirigido a CAENE por su nombre en el asunto (por ejemplo, la evaluación de proveedor de EY).
      const aCaene =
        /caene/i.test(ultimo.asunto ?? '') &&
        /solicitud|documento|proveedor|factura|orden de|contrato|convenio|cotizaci|pago|carta|requerimiento|estado de cuenta|confirmaci|fne\b|negociable/i.test(ultimo.asunto ?? '') &&
        PIDE.test(textoPropio(ultimo.extracto));
      const conEmpresa = !!grupo || lista.some((c) => c.direccion === 'saliente') || aCaene;
      if (!conEmpresa || !esperaRespuesta(ultimo)) continue;
      motivo = 'pedido';
    }
    // Cruce entre buzones y asuntos: si cualquier socio le escribió a esa empresa después, la conversación sigue viva.
    const dom = ultimo.dominio;
    const de = (ultimo.de_correo ?? '').toLowerCase();
    const contestado = salientes.some(
      (c) =>
        c.fecha > ultimo.fecha &&
        ((!!dom && (c.dominio === dom || (c.para ?? '').includes(`@${dom}`))) || (!!de && (c.para ?? '').toLowerCase().includes(de)) || (!!grupo && c.grupo === grupo) || c.hilo === hilo),
    );
    if (contestado) continue;
    const dh = diasHabiles(ultimo.fecha, hoy);
    if (motivo === 'pedido' && dh < minimo) continue;
    // Todas las copias del último mensaje (mismo minuto) llegan a sus buzones: esos dueños son los responsables.
    const responsables = [...new Set(lista.filter((c) => c.direccion === 'entrante' && c.fecha.slice(0, 16) === ultimo.fecha.slice(0, 16)).map((c) => c.responsable ?? '—'))];
    out.push({
      hilo,
      asunto: ultimo.asunto,
      de: ultimo.de_correo,
      dominio: ultimo.dominio,
      grupo,
      responsables,
      desde: ultimo.fecha,
      dias_habiles: dh,
      nivel: motivo === 'accion' || dh >= 7 ? 'critico' : 'atrasado',
      motivo,
    });
  }
  // Pagos y plazos primero; dentro de cada grupo, del más reciente al más antiguo.
  return out.sort((a, b) => (a.motivo === b.motivo ? b.desde.localeCompare(a.desde) : a.motivo === 'accion' ? -1 : 1));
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
