// REACTOR · lectura de comprobantes desde una foto (0.44). Funciones puras: se prueban sin servidor.
// Regla de la casa: solo datos que se ven en la imagen. Lo que no se lee con claridad queda vacío y se pregunta;
// nunca se completa con una suposición.

export type MedioFoto = 'yape' | 'plin' | 'efectivo' | 'transferencia' | 'debito' | 'credito' | 'otro';

export interface Lectura {
  /** El modelo cree que la imagen es un comprobante de pago. */
  comprobante: boolean;
  /** Céntimos de sol; null si no se leyó o si la moneda no es soles. */
  monto: number | null;
  moneda: 'PEN' | 'USD' | null;
  /** YYYY-MM-DD; null si no se leyó, si no trae año o si es una fecha futura. */
  fecha: string | null;
  contraparte: string | null;
  medio: MedioFoto | null;
  tipo: 'gasto' | 'ingreso' | null;
  operacion: string | null;
  /** Qué se pagó, si el comprobante lo dice (p. ej. «Consumo de Agua»). */
  detalle: string | null;
  /** Categoría sugerida por el modelo, tal como la escribió (se valida contra la lista de REACTOR). */
  categoria: string | null;
  /** El número leído como monto coincidía con el celular, el código de seguridad o la operación: se descartó. */
  montoDudoso?: boolean;
}

/** Modelo principal (más preciso) y el de respaldo, ambos de Workers AI dentro de la asignación gratuita. */
export const MODELO_VISION_PRINCIPAL = '@cf/meta/llama-4-scout-17b-16e-instruct';
export const MODELO_VISION = '@cf/meta/llama-3.2-11b-vision-instruct';

export const PROMPT_LECTURA = promptLectura([]);

/** El prompt, con las categorías de REACTOR del usuario para que sugiera una (solo de esa lista). */
export function promptLectura(categorias: string[]): string {
  const base = `Lee esta imagen. Puede ser la captura de un pago de Yape o Plin, una constancia de transferencia bancaria, un voucher de tarjeta o una boleta, casi siempre del Perú.
Responde SOLO con un objeto JSON, sin texto antes ni después, con estas claves:
{"es_comprobante": true o false, "monto": "el importe tal como aparece, con su símbolo", "moneda": "PEN", "USD" o "", "fecha": "la fecha tal como aparece", "contraparte": "a quién se pagó o quién pagó, tal como aparece", "medio": "yape", "plin", "transferencia", "tarjeta", "efectivo", "otro" o "", "sentido": "pago" si la persona pagó o envió dinero, "cobro" si lo recibió, o "", "operacion": "el número de operación tal como aparece", "celular": "los dígitos visibles del número de celular, si aparece", "codigo_seguridad": "los dígitos del código de seguridad, si aparece", "detalle": "qué se pagó si el comprobante lo dice (servicio, producto, mensaje o descripción), por ejemplo Consumo de Agua"}
El "monto" es el importe principal del pago: el número grande que va junto a «S/» o «US$» (en Yape y Plin, arriba, debajo de «¡Yapeaste!» o «¡Plineaste!»). Nunca uses como monto el número de celular, el código de seguridad, el número de operación, la hora ni un código de cliente.
Reglas: copia los datos exactamente como se ven. Si un dato no se ve con claridad, deja la cadena vacía. No inventes ni calcules nada. No copies nombres de titulares, DNI, códigos de cliente ni números de tarjeta o de cuenta.`;
  if (!categorias.length) return base;
  const lista = categorias.map((c) => `"${c.replace(/"/g, '')}"`).join(', ');
  return `${base}
Añade la clave "categoria": de esta lista exacta [${lista}], la que corresponda al pago según lo que se pagó o a quién (por ejemplo, una farmacia, un restaurante, un servicio de agua o un pasaje). Si ninguna corresponde con claridad, o si el pago es a una persona sin descripción, deja la cadena vacía.`;
}

const MAX_CENTIMOS = 10_000_000; // S/ 100,000.00, el mismo tope que REACTOR

/** «S/ 1,234.50», «S/1.234,50», «25», «S/. 12.5» → céntimos. Ambiguo o fuera de rango: null. */
export function montoACentimos(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 && v * 100 <= MAX_CENTIMOS ? Math.round(v * 100) : null;
  if (typeof v !== 'string') return null;
  const limpio = v.replace(/[^0-9.,]/g, '').replace(/^[.,]+|[.,]+$/g, '');
  if (!limpio || !/[0-9]/.test(limpio)) return null;
  const ultPunto = limpio.lastIndexOf('.');
  const ultComa = limpio.lastIndexOf(',');
  let entero = limpio;
  let decimales = '';
  if (ultPunto >= 0 && ultComa >= 0) {
    const sep = Math.max(ultPunto, ultComa);
    entero = limpio.slice(0, sep);
    decimales = limpio.slice(sep + 1);
  } else if (ultPunto >= 0 || ultComa >= 0) {
    const sep = Math.max(ultPunto, ultComa);
    const despues = limpio.slice(sep + 1);
    const caracter = limpio[sep];
    const veces = limpio.split(caracter).length - 1;
    if (veces === 1 && despues.length <= 2) {
      entero = limpio.slice(0, sep);
      decimales = despues;
    } else if (despues.length === 3) entero = limpio; // separador de miles: «1,500» o «1.500.000»
    else return null;
  }
  entero = entero.replace(/[.,]/g, '');
  if (!/^\d*$/.test(entero) || !/^\d{0,2}$/.test(decimales)) return null;
  const c = Number(entero || '0') * 100 + Number((decimales + '00').slice(0, 2));
  return c > 0 && c <= MAX_CENTIMOS ? c : null;
}

const MESES: Record<string, number> = {
  ene: 1, enero: 1, jan: 1, january: 1,
  feb: 2, febrero: 2, february: 2,
  mar: 3, marzo: 3, march: 3,
  abr: 4, abril: 4, apr: 4, april: 4,
  may: 5, mayo: 5,
  jun: 6, junio: 6, june: 6,
  jul: 7, julio: 7, july: 7,
  ago: 8, agosto: 8, aug: 8, august: 8,
  set: 9, sep: 9, sept: 9, septiembre: 9, setiembre: 9, september: 9,
  oct: 10, octubre: 10, october: 10,
  nov: 11, noviembre: 11, november: 11,
  dic: 12, diciembre: 12, dec: 12, december: 12,
};

const dosDig = (n: number) => String(n).padStart(2, '0');

function armar(a: number, m: number, d: number, hoy: string): string | null {
  if (a < 100) a += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const f = new Date(Date.UTC(a, m - 1, d));
  if (f.getUTCMonth() !== m - 1) return null; // 31/02 no existe
  const iso = `${a}-${dosDig(m)}-${dosDig(d)}`;
  return iso <= hoy ? iso : null; // un pago no puede ser del futuro
}

/** Fecha de un comprobante → YYYY-MM-DD. Sin año, ambigua o futura: null (se pregunta, no se supone). */
export function fechaISO(v: unknown, hoy: string): string | null {
  if (typeof v !== 'string' || !v.trim()) return null;
  const t = v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  let m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return armar(+m[1], +m[2], +m[3], hoy);
  m = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(t);
  if (m) return armar(+m[3], +m[2], +m[1], hoy); // en el Perú, día/mes/año
  m = /(\d{1,2})\s*(?:de\s+)?([a-z]{3,10})\.?,?\s*(?:de\s+|del\s+)?(\d{4})/.exec(t);
  if (m && MESES[m[2]]) return armar(+m[3], MESES[m[2]], +m[1], hoy);
  return null;
}

export function medioDe(v: unknown): MedioFoto | null {
  if (typeof v !== 'string' || !v.trim()) return null;
  const t = v.toLowerCase();
  if (t.includes('yape')) return 'yape';
  if (t.includes('plin')) return 'plin';
  if (/transfer|cci|interbanc/.test(t)) return 'transferencia';
  if (/credito|crédito|credit/.test(t)) return 'credito';
  if (/tarjeta|debito|débito|debit|pos|visa|mastercard/.test(t)) return 'debito';
  if (/efectivo|cash/.test(t)) return 'efectivo';
  if (t === 'otro') return 'otro';
  return null;
}

const corto = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);

/** Extrae el primer objeto JSON de la respuesta del modelo (a veces lo envuelve en texto o en ```json). */
export function extraerJson(texto: string): Record<string, unknown> | null {
  const inicio = texto.indexOf('{');
  const fin = texto.lastIndexOf('}');
  if (inicio < 0 || fin <= inicio) return null;
  try {
    const o = JSON.parse(texto.slice(inicio, fin + 1));
    return o && typeof o === 'object' && !Array.isArray(o) ? (o as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** ¿El monto leído es en realidad el final del celular, el código de seguridad o parte del número de operación? */
export function montoSospechoso(centimos: number, o: Record<string, unknown>): boolean {
  if (centimos % 100 !== 0) return false; // con céntimos no se confunde con esos códigos
  const n = String(centimos / 100);
  if (n.length < 2) return false;
  const dig = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\D/g, '') : '');
  const cel = dig(o.celular);
  const cod = dig(o.codigo_seguridad);
  const op = dig(o.operacion);
  return (cel.length >= 3 && cel.endsWith(n)) || (cod.length >= 2 && cod === n) || (op.length >= 4 && n.length >= 3 && op.includes(n));
}

export function interpretarLectura(respuesta: string, hoy: string): Lectura {
  const o = extraerJson(respuesta) ?? {};
  const moneda = typeof o.moneda === 'string' ? (/usd|\$|dolar|dólar/i.test(o.moneda) ? 'USD' : /pen|s\/|sol/i.test(o.moneda) ? 'PEN' : null) : null;
  const montoTxt = typeof o.monto === 'string' ? o.monto : '';
  const enDolares = moneda === 'USD' || /us\$|\$\s*\d|usd/i.test(montoTxt);
  const sentido = typeof o.sentido === 'string' ? o.sentido.toLowerCase() : '';
  const operacion = typeof o.operacion === 'string' ? o.operacion.replace(/[^0-9A-Za-z-]/g, '').slice(0, 30) || null : null;
  const monto = enDolares ? null : montoACentimos(o.monto);
  const dudoso = monto != null && montoSospechoso(monto, o);
  return {
    comprobante: o.es_comprobante !== false,
    // REACTOR registra en soles: un monto en dólares no se convierte, se pregunta.
    // Un monto que coincide con el celular, el código de seguridad o la operación no se usa: se pregunta.
    monto: dudoso ? null : monto,
    montoDudoso: dudoso || undefined,
    moneda: enDolares ? 'USD' : moneda ?? (/s\//i.test(montoTxt) ? 'PEN' : null),
    fecha: fechaISO(o.fecha, hoy),
    contraparte: corto(o.contraparte, 60),
    medio: medioDe(o.medio),
    tipo: /cobr|recib/.test(sentido) ? 'ingreso' : /pag|envi/.test(sentido) ? 'gasto' : null,
    operacion,
    detalle: corto(o.detalle, 40),
    categoria: corto(o.categoria, 40),
  };
}
