// ARGOS 0.36 · Cobranza con evidencia (puro: sin red ni base de datos, para poder probarlo).
// Regla de oro: una factura emitida no es una factura cobrada. Solo cuenta lo que tiene evidencia
// (constancia de detracción, aviso de pago del cliente o lo que tú registres), y cada evidencia dice de dónde sale.
// Si una lectura no es segura, no se adivina: queda «por confirmar» o no se usa.

export type Moneda = 'PEN' | 'USD';

/** «25,960.00», «3540.00», «25.960,00» → céntimos. */
export function centimos(s: string | null | undefined): number | null {
  const t = String(s ?? '').replace(/\s/g, '');
  if (!/\d/.test(t)) return null;
  const coma = t.lastIndexOf(','),
    punto = t.lastIndexOf('.');
  let n: string;
  if (coma > punto && /,\d{2}$/.test(t)) n = t.replace(/\./g, '').replace(',', '.');
  else n = t.replace(/,/g, '');
  const v = Number(n);
  return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : null;
}

/** dd/mm/aaaa → aaaa-mm-dd (o null si no es una fecha válida). */
export function fechaIso(s: string | null | undefined): string | null {
  const m = String(s ?? '').match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2010 || y > 2100) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const plano = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[ \t\u00a0]+/g, ' ');

const MONTO = String.raw`(S\/\.?|US\$|\$|USD|PEN)?\s*(\d{1,3}(?:[,.]\d{3})*(?:[.,]\d{2})|\d+(?:[.,]\d{2}))`;
const monedaDe = (simbolo: string | undefined, porDefecto: Moneda | null = null): Moneda | null =>
  !simbolo ? porDefecto : /US|\$|USD/i.test(simbolo) && !/S\//i.test(simbolo) ? 'USD' : 'PEN';

/** Serie y número de comprobante: E001-313, E001-00000313, 01-E001-313, F001 - 12. */
export function referencias(texto: string): { serie: string; numero: number }[] {
  const vistos = new Set<string>();
  const out: { serie: string; numero: number }[] = [];
  for (const m of plano(texto).matchAll(/(?<![A-Z0-9])(?:01\s*[-–]\s*)?([EF][A-Z0-9]\d{2})\s*[-–]\s*0*(\d{1,8})(?!\d)/gi)) {
    const serie = m[1].toUpperCase(),
      numero = Number(m[2]);
    if (!numero) continue;
    const k = `${serie}-${numero}`;
    if (!vistos.has(k)) {
      vistos.add(k);
      out.push({ serie, numero });
    }
  }
  return out;
}

export type DatosFactura = {
  clase: 'factura';
  ruc_emisor: string;
  serie: string;
  numero: number;
  forma_pago: 'contado' | 'credito' | null;
  vencimiento: string | null;
  detraccion_c: number | null;
  neto_c: number | null;
};

/** PDF de una factura electrónica (representación impresa de SUNAT): forma de pago, cuotas y detracción. */
export function leerFactura(texto: string, rucsPropios: string[]): DatosFactura | null {
  const t = plano(texto);
  if (!/FACTURA\s+ELECTRONICA/i.test(t)) return null;
  const ruc = t.match(/R\.?U\.?C\.?\s*:?\s*(\d{11})/i)?.[1];
  if (!ruc || !rucsPropios.includes(ruc)) return null; // solo facturas emitidas por CAENE
  const ref = referencias(t.slice(Math.max(0, t.search(/FACTURA\s+ELECTRONICA/i)), t.search(/FACTURA\s+ELECTRONICA/i) + 300))[0] ?? referencias(t)[0];
  if (!ref) return null;
  const forma = t.match(/Forma\s+de\s+pago\s*:?\s*(Credito|Contado)/i)?.[1]?.toLowerCase() as 'contado' | 'credito' | undefined;
  const detr = t.match(new RegExp(String.raw`Monto\s+(?:de\s+)?(?:la\s+)?detraccion\s*:?\s*` + MONTO, 'i'));
  const neto = t.match(new RegExp(String.raw`Monto\s+neto\s+pendiente\s+de\s+pago\s*:?\s*` + MONTO, 'i'));
  // Cuotas: «1 04/11/2026 25,960.00» después de «Fec. Venc.»; si no, «Fecha de vencimiento: dd/mm/aaaa».
  const desde = t.search(/Fec(?:ha)?\.?\s*(?:de\s+)?Venc/i);
  const fechas: string[] = [];
  if (desde >= 0)
    for (const m of t.slice(desde, desde + 1500).matchAll(/(?:^|\s)\d{1,2}\s+(\d{2}\/\d{2}\/\d{4})\s+[\d.,]+/g)) {
      const f = fechaIso(m[1]);
      if (f) fechas.push(f);
    }
  if (!fechas.length) {
    const f = fechaIso(t.match(/Fecha\s+de\s+vencimiento\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i)?.[1]);
    if (f) fechas.push(f);
  }
  return {
    clase: 'factura',
    ruc_emisor: ruc,
    serie: ref.serie,
    numero: ref.numero,
    forma_pago: forma ?? null,
    vencimiento: fechas.sort().at(-1) ?? null,
    detraccion_c: detr ? centimos(detr[2]) : null,
    neto_c: neto ? centimos(neto[2]) : null,
  };
}

export type DatosDeposito = {
  clase: 'detraccion';
  serie: string;
  numero: number;
  ruc_proveedor: string;
  monto_c: number;
  fecha: string | null;
  constancia: string | null;
};

/** Constancia de depósito de detracción (Banco de la Nación / SUNAT, o el comprobante del banco del cliente). */
export function leerConstancia(texto: string, rucsPropios: string[]): DatosDeposito | null {
  const t = plano(texto);
  if (/FACTURA\s+ELECTRONICA/i.test(t) && /Forma\s+de\s+pago/i.test(t)) return null; // es la factura, no el depósito
  if (!/(detraccion|constancia\s+de\s+deposito|sistema\s+de\s+pago\s+de\s+obligaciones|S\.?P\.?O\.?T\.?\b)/i.test(t)) return null;
  const rucs = [...t.matchAll(/(?<!\d)(\d{11})(?!\d)/g)].map((m) => m[1]);
  const proveedor = rucs.find((r) => rucsPropios.includes(r));
  if (!proveedor) return null;
  // Serie y número: juntos (E001-313) o por separado («Serie: E001 … Número: 00000313»).
  let ref = referencias(t)[0] ?? null;
  if (!ref) {
    const m = t.match(/Serie[^A-Z0-9]{0,15}([EF][A-Z0-9]\d{2})[\s\S]{0,80}?N(?:u|ú)mero(?:\s+de(?:l)?\s+comprobante)?[^\d]{0,15}0*(\d{1,8})(?!\d)/i);
    if (m) ref = { serie: m[1].toUpperCase(), numero: Number(m[2]) };
  }
  if (!ref) return null;
  const monto = t.match(new RegExp(String.raw`(?:Monto|Importe)\s+(?:del\s+|de\s+la\s+)?(?:deposito|detraccion|pagado|depositado)\s*:?\s*` + MONTO, 'i'));
  const m = monto ? centimos(monto[2]) : null;
  if (!m) return null;
  const fecha = fechaIso(t.match(/Fecha(?:\s+y\s+hora)?\s+(?:de\s+)?(?:pago|deposito|operacion|emision)\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i)?.[1]) ?? fechaIso(t.match(/\d{1,2}\/\d{1,2}\/\d{4}/)?.[0]);
  const constancia = t.match(/N(?:u|ú)mero\s+de\s+(?:constancia|operacion)\s*:?\s*(\d{5,})/i)?.[1] ?? t.match(/Constancia\s*N?[°º.]?\s*:?\s*(\d{6,})/i)?.[1] ?? null;
  return { clase: 'detraccion', serie: ref.serie, numero: ref.numero, ruc_proveedor: proveedor, monto_c: m, fecha, constancia };
}

export type DatosAviso = {
  clase: 'aviso_pago';
  programado: boolean;
  refs: { serie: string; numero: number }[];
  montos: { c: number; moneda: Moneda | null }[];
  fecha: string | null;
  operacion: string | null;
};

/** Aviso de pago del cliente (correo o PDF del banco): qué facturas dice que pagó y por cuánto. */
export function leerAviso(texto: string): DatosAviso | null {
  const t = plano(texto);
  if (/FACTURA\s+ELECTRONICA/i.test(t) && /Forma\s+de\s+pago/i.test(t)) return null; // la factura misma dice «pago», no es un aviso
  // Conformidad de una factura negociable (FNE): el cliente acepta la factura y fija la fecha en que la pagará (al banco).
  const fne = /(otorgado\s+(?:la\s+)?conformidad|conformidad\s+a\s+la\s*\(?s?\)?\s+factura|confirmacion\s+de\s+fne)/i.test(t);
  const programado = fne || /(programacion\s+de\s+pago|pago\s+programado|se\s+(?:realizara|programo|programara)|fecha\s+(?:programada|de\s+pago\s+programada))/i.test(t);
  const pagado = /(pago\s+(?:realizado|efectuado|ejecutado)|aviso\s+de\s+(?:pago|abono)|constancia\s+de\s+(?:pago|transferencia)|se\s+(?:ha\s+)?(?:realizado|efectuado|abonado|depositado)|abono\s+(?:realizado|en\s+cuenta)|transferencia\s+(?:realizada|exitosa|interbancaria)|hemos\s+(?:pagado|abonado|cancelado)|comprobante\s+de\s+pago\s+a\s+proveedores|pago\s+a\s+proveedores)/i.test(t);
  if (!pagado && !programado) return null;
  const refs = referencias(t);
  if (!refs.length) return null;
  const montos = [...t.matchAll(new RegExp(MONTO, 'g'))]
    .map((m) => ({ c: centimos(m[2]) ?? 0, moneda: monedaDe(m[1]) }))
    .filter((m) => m.c >= 1000); // menos de S/ 10 no es un pago de factura
  const fecha =
    fechaIso(t.match(/Fecha(?:\s+(?:de|del))?\s+(?:pago|abono|operacion|transferencia|programada)\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i)?.[1]) ??
    // En el cuadro de conformidad la fecha va en su columna, más abajo y con puntos: «FECHA DE PAGO … 07.01.2027».
    (fne ? fechaIso(t.match(/Fecha\s+de\s+pago[\s\S]{0,600}?(\d{1,2})\.(\d{1,2})\.(\d{4})/i)?.slice(1, 4).join('/')) : null);
  const operacion = t.match(/N(?:u|ú)mero\s+de\s+operacion\s*:?\s*(\d{4,})/i)?.[1] ?? t.match(/Operacion\s*N?[°º.]?\s*:?\s*(\d{4,})/i)?.[1] ?? null;
  return { clase: 'aviso_pago', programado: programado && !pagado, refs, montos, fecha, operacion };
}

export type FacturaParaCobro = {
  id: string;
  moneda: Moneda;
  total_c: number;
  notas_c: number; // NC que la reducen (total)
  detraccion_c: number | null;
  neto_c: number | null;
  forma_pago: string | null;
  vencimiento: string | null;
  fecha: string;
};
export type Evidencia = { tipo: 'detraccion' | 'pago' | 'programado' | 'manual'; monto_c: number | null; moneda: string | null; confianza: 'alta' | 'media'; estado: 'detectado' | 'confirmado' | 'descartado'; fecha: string | null };

export type EstadoCobro = 'cobrada' | 'parcial' | 'por_confirmar' | 'programada' | 'vencida' | 'por_vencer' | 'sin_evidencia' | 'anulada';

/** Lo que cubre una evidencia, en la moneda de la factura (null si no se puede saber sin inventar). */
function cubre(f: FacturaParaCobro, e: Evidencia): number | null {
  if (e.monto_c == null) return null;
  if (e.tipo === 'detraccion') {
    // La detracción va siempre en soles. Si el PDF trae el neto, la parte de la detracción es total − neto en su moneda.
    if (f.neto_c != null && f.neto_c <= f.total_c) return f.total_c - f.neto_c;
    return f.moneda === 'PEN' ? e.monto_c : null;
  }
  if (e.moneda && e.moneda !== f.moneda) return null;
  return e.monto_c;
}

/** Estado de cobro de una factura, solo con evidencias. «Sin evidencia» no significa que no se pagó. */
export function estadoCobro(f: FacturaParaCobro, evs: Evidencia[], hoy: string): { estado: EstadoCobro; esperado_c: number; cobrado_c: number; falta_c: number; dias: number | null; vence: string | null } {
  const esperado = f.total_c - f.notas_c;
  const vigentes = evs.filter((e) => e.estado !== 'descartado');
  const cuentan = vigentes.filter((e) => e.tipo !== 'programado' && (e.confianza === 'alta' || e.estado === 'confirmado'));
  const cobrado = cuentan.reduce((s, e) => s + (cubre(f, e) ?? 0), 0);
  const vence = f.vencimiento ?? (f.forma_pago === 'contado' ? f.fecha : null);
  const dias = vence ? Math.round((Date.parse(hoy) - Date.parse(vence)) / 864e5) : null;
  const base = { esperado_c: Math.max(esperado, 0), cobrado_c: cobrado, falta_c: Math.max(esperado - cobrado, 0), dias, vence };
  if (esperado <= 0) return { ...base, estado: 'anulada', falta_c: 0 };
  if (cobrado >= esperado - 100) return { ...base, estado: 'cobrada', falta_c: 0 };
  const dudosas = vigentes.some((e) => e.tipo !== 'programado' && e.confianza === 'media' && e.estado === 'detectado') || cuentan.some((e) => cubre(f, e) == null);
  if (cobrado > 0) return { ...base, estado: dudosas ? 'por_confirmar' : 'parcial' };
  if (dudosas) return { ...base, estado: 'por_confirmar' };
  if (vigentes.some((e) => e.tipo === 'programado')) return { ...base, estado: 'programada' };
  if (dias == null) return { ...base, estado: 'sin_evidencia' };
  return { ...base, estado: dias > 0 ? 'vencida' : 'por_vencer' };
}

/**
 * Montos de un aviso para cada factura citada. Solo se asigna un monto si calza con lo que esa factura debe
 * (neto, total o total − detracción, ±S/ 1) o si un solo monto suma exactamente las facturas citadas.
 */
export function montosDeAviso(aviso: DatosAviso, facturas: FacturaParaCobro[]): Map<string, number | null> {
  const out = new Map<string, number | null>();
  const debe = (f: FacturaParaCobro) =>
    [f.neto_c, f.total_c - f.notas_c, f.detraccion_c != null && f.moneda === 'PEN' ? f.total_c - f.notas_c - f.detraccion_c : null].filter((x): x is number => x != null && x > 0);
  const usados = new Set<number>();
  for (const f of facturas) {
    const i = aviso.montos.findIndex((m, k) => !usados.has(k) && (!m.moneda || m.moneda === f.moneda) && debe(f).some((d) => Math.abs(d - m.c) <= 100));
    if (i >= 0) {
      usados.add(i);
      out.set(f.id, aviso.montos[i].c);
    } else out.set(f.id, null);
  }
  if (facturas.length > 1 && [...out.values()].some((v) => v == null)) {
    const suma = facturas.reduce((s, f) => s + (debe(f)[0] ?? 0), 0);
    if (aviso.montos.some((m) => Math.abs(m.c - suma) <= 100 * facturas.length)) for (const f of facturas) out.set(f.id, debe(f)[0] ?? null);
  }
  return out;
}
