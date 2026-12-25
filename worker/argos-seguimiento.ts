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

/** Hilos esperando respuesta de CAENE (el mismo correo puede haber llegado a varios buzones: todos sus dueños responden). */
export function sinRespuesta(correos: CorreoHilo[], hoy: string, minimo = 2): SinRespuesta[] {
  const por = new Map<string, CorreoHilo[]>();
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
