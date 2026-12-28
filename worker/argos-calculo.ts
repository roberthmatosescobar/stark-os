// ARGOS · cálculos puros (sin base de datos) para que el panel, la ficha, JARVIS y las pruebas cuadren igual.
// Reglas del informe documental de CAENE:
// - Base sin IGV = total − IGV, en la moneda de origen. Importes en céntimos enteros (nunca decimales flotantes).
// - Cada NC se resta una sola vez, de la factura que referencia y en el AÑO DE EMISIÓN DE ESA FACTURA (neto por operación).
// - Consolidado en soles con el tipo de cambio de referencia del informe (3.471), sin redondear hasta mostrar.
// - Cartera estratégica: organizaciones (no personas) con MÁS de S/ 3,000 sin IGV en el año; exactamente 3,000 queda fuera.
// - Una factura emitida nunca es prueba de pago: aquí solo hay facturación.

export type Emisor = 'HIST' | 'CC' | 'CEE';
export type Moneda = 'PEN' | 'USD';

export interface Comprobante {
  id: string; // p. ej. CC-E001-324 o CC-NC-E001-12
  emisor: Emisor;
  tipo: 'FE' | 'NC';
  fecha: string; // AAAA-MM-DD (emisión)
  ruc: string;
  cliente: string;
  grupo: string;
  clase: 'organizacion' | 'persona';
  moneda: Moneda;
  total_c: number;
  igv_c: number;
  referencia: string | null; // la factura que modifica una NC
}

export const EMISORES: Record<Emisor, { ruc: string; razon: string; activa: boolean }> = {
  HIST: { ruc: '20600170288', razon: 'Centro de Altos Estudios de Negocios y Economía S.A.C.', activa: false },
  CC: { ruc: '20607075272', razon: 'Corporación CAENE S.A.C.', activa: true },
  CEE: { ruc: '20609081229', razon: 'CAENE Educación Ejecutiva S.A.C.', activa: true },
};

/** Tipo de cambio de referencia del informe (S/ por US$) en milésimas: 3.471. */
export const TC_INFORME = 3471;
/** Umbral de cartera: S/ 3,000.00 (en céntimos). */
export const UMBRAL_CARTERA_C = 300_000;
/** Cartera: solo empresas (RUC 20), nunca personas naturales (RUC 10). */
export const esEmpresa = (ruc: string) => ruc.startsWith('20');

/** «94400.00» → 9440000. Solo acepta números con hasta 2 decimales: nada de redondeos ocultos. */
export function aCentimos(s: unknown): number | null {
  if (typeof s === 'number') s = String(s);
  if (typeof s !== 'string') return null;
  const m = s.trim().match(/^(\d{1,12})(?:\.(\d{1,2}))?$/);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

/** Milésimas de céntimo en soles equivalentes (exacto, sin redondear). */
export const equivalente = (base_c: number, moneda: Moneda, tc = TC_INFORME) => (moneda === 'USD' ? base_c * tc : base_c * 1000);
/** Milésimas de céntimo → soles con 2 decimales (redondeo al mostrar). */
export const soles = (mc: number) => Math.round(mc / 1000) / 100;

export interface Incidencia {
  documento: string;
  motivo: string;
}

/** Revisa el lote antes de contarlo: duplicados, NC huérfanas, moneda, cliente o emisor distintos, fechas y excesos. */
export function validar(comps: Comprobante[]): Incidencia[] {
  const out: Incidencia[] = [];
  const por = new Map<string, Comprobante>();
  for (const c of comps) {
    if (por.has(c.id)) out.push({ documento: c.id, motivo: 'Documento repetido en el lote' });
    else por.set(c.id, c);
    if (c.total_c < c.igv_c || c.igv_c < 0) out.push({ documento: c.id, motivo: 'IGV mayor que el total' });
  }
  const saldo = new Map<string, [number, number]>();
  for (const c of por.values()) if (c.tipo === 'FE') saldo.set(c.id, [c.total_c - c.igv_c, c.igv_c]);
  for (const c of [...por.values()].filter((x) => x.tipo === 'NC').sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    const f = c.referencia ? por.get(c.referencia) : undefined;
    if (!f || f.tipo !== 'FE') {
      out.push({ documento: c.id, motivo: 'Nota de crédito sin factura de referencia en el lote' });
      continue;
    }
    if (f.emisor !== c.emisor || f.ruc !== c.ruc || f.moneda !== c.moneda) out.push({ documento: c.id, motivo: 'Emisor, cliente o moneda distintos a su factura' });
    if (c.fecha < f.fecha) out.push({ documento: c.id, motivo: 'Nota de crédito anterior a su factura' });
    const s = saldo.get(f.id)!;
    s[0] -= c.total_c - c.igv_c;
    s[1] -= c.igv_c;
    if (s[0] < 0 || s[1] < 0) out.push({ documento: c.id, motivo: 'La nota de crédito excede el saldo de su factura' });
  }
  return out;
}

export interface ResumenAnio {
  anio: number;
  eq_mc: number; // soles equivalentes, milésimas de céntimo
  pen_c: number; // neto en soles
  usd_c: number; // neto en dólares
  facturas: number;
  notas: number;
  por_emisor: Record<Emisor, number>; // eq_mc
  cartera: number; // organizaciones sobre el umbral
}

export interface Grupo {
  grupo: string;
  nombre: string;
  rucs: string[];
  clase: 'organizacion' | 'persona';
  anios: Record<number, number>; // eq_mc neto por año de operación
  total_mc: number;
  pen_c: number;
  usd_c: number;
  facturas: number;
  primera: string;
  ultima: string;
}

export interface Calculo {
  anios: ResumenAnio[];
  grupos: Grupo[];
  cartera: Record<number, string[]>;
  total_mc: number;
  incidencias: Incidencia[];
}

/**
 * Neto por operación: cada factura emitida hasta el corte, menos las NC que la modifican emitidas hasta el corte,
 * imputado al año de emisión de la factura. Si hay incidencias, el total no se certifica (se devuelven aparte).
 */
export function calcular(comps: Comprobante[], corte = '9999-12-31', tc = TC_INFORME): Calculo {
  const incidencias = validar(comps);
  const dentro = comps.filter((c) => c.fecha <= corte);
  const fe = new Map(dentro.filter((c) => c.tipo === 'FE').map((c) => [c.id, c]));
  const anios = new Map<number, ResumenAnio>();
  const grupos = new Map<string, Grupo>();
  const anio = (y: number) => {
    let a = anios.get(y);
    if (!a) anios.set(y, (a = { anio: y, eq_mc: 0, pen_c: 0, usd_c: 0, facturas: 0, notas: 0, por_emisor: { HIST: 0, CC: 0, CEE: 0 }, cartera: 0 }));
    return a;
  };
  for (const c of dentro) {
    const f = c.tipo === 'FE' ? c : c.referencia ? fe.get(c.referencia) : undefined;
    if (!f) continue; // NC sin factura dentro del corte: queda en incidencias, no se cuenta
    const y = Number(f.fecha.slice(0, 4));
    const signo = c.tipo === 'NC' ? -1 : 1;
    const base = signo * (c.total_c - c.igv_c);
    const eq = equivalente(base, c.moneda, tc);
    const a = anio(y);
    a.eq_mc += eq;
    if (c.moneda === 'USD') a.usd_c += base;
    else a.pen_c += base;
    a.por_emisor[c.emisor] += eq;
    if (c.tipo === 'FE') a.facturas++;
    else a.notas++;
    let g = grupos.get(f.grupo);
    if (!g)
      grupos.set(
        f.grupo,
        (g = { grupo: f.grupo, nombre: f.cliente, rucs: [], clase: f.clase, anios: {}, total_mc: 0, pen_c: 0, usd_c: 0, facturas: 0, primera: f.fecha, ultima: f.fecha }),
      );
    if (!g.rucs.includes(f.ruc)) g.rucs.push(f.ruc);
    g.anios[y] = (g.anios[y] ?? 0) + eq;
    g.total_mc += eq;
    if (c.moneda === 'USD') g.usd_c += base;
    else g.pen_c += base;
    if (c.tipo === 'FE') {
      g.facturas++;
      if (f.fecha < g.primera) g.primera = f.fecha;
      if (f.fecha >= g.ultima) {
        g.ultima = f.fecha;
        g.nombre = f.cliente; // el nombre más reciente
      }
    }
  }
  const cartera: Record<number, string[]> = {};
  for (const [y, a] of anios) {
    cartera[y] = [...grupos.values()].filter((g) => g.clase === 'organizacion' && g.rucs.some(esEmpresa) && (g.anios[y] ?? 0) > UMBRAL_CARTERA_C * 1000).map((g) => g.grupo);
    a.cartera = cartera[y].length;
  }
  const lista = [...anios.values()].sort((a, b) => a.anio - b.anio);
  return {
    anios: lista,
    grupos: [...grupos.values()].sort((a, b) => b.total_mc - a.total_mc),
    cartera,
    total_mc: lista.reduce((s, a) => s + a.eq_mc, 0),
    incidencias,
  };
}

/** Comparación justa entre años: cada año sumado solo hasta el mismo día y mes del corte. */
export function alMismoCorte(comps: Comprobante[], corte: string, tc = TC_INFORME): { anio: number; corte: string; eq_mc: number }[] {
  const md = corte.slice(5);
  const anios = [...new Set(comps.map((c) => Number(c.fecha.slice(0, 4))))].sort();
  return anios.map((y) => {
    const c = `${y}-${md === '02-29' ? '02-28' : md}`;
    const r = calcular(comps, c, tc);
    return { anio: y, corte: c, eq_mc: r.anios.find((a) => a.anio === y)?.eq_mc ?? 0 };
  });
}

export type EstadoCartera = 'primera vez en registros' | 'continúa' | 'regresa' | 'fuera del umbral';

/** Cómo llega cada organización a la cartera de un año (sin afirmar pérdidas: «fuera del umbral» no es «perdido»). */
export function movimientosCartera(calc: Calculo, y: number): { grupo: string; estado: EstadoCartera }[] {
  const g = new Map(calc.grupos.map((x) => [x.grupo, x]));
  const ahora = new Set(calc.cartera[y] ?? []);
  const antes = new Set(calc.cartera[y - 1] ?? []);
  const out: { grupo: string; estado: EstadoCartera }[] = [];
  for (const id of ahora) {
    const previos = Object.keys(g.get(id)?.anios ?? {})
      .map(Number)
      .filter((a) => a < y);
    out.push({ grupo: id, estado: antes.has(id) ? 'continúa' : previos.length ? 'regresa' : 'primera vez en registros' });
  }
  for (const id of antes) if (!ahora.has(id)) out.push({ grupo: id, estado: 'fuera del umbral' });
  return out;
}

/** Participación de las N organizaciones principales en un año (concentración de ingresos). */
export function concentracion(calc: Calculo, y: number, n = 5): number {
  const total = calc.anios.find((a) => a.anio === y)?.eq_mc ?? 0;
  if (total <= 0) return 0;
  const tops = calc.grupos
    .map((g) => g.anios[y] ?? 0)
    .sort((a, b) => b - a)
    .slice(0, n)
    .reduce((s, v) => s + v, 0);
  return Math.round((tops / total) * 1000) / 10;
}

/** Convierte una fila del CSV del paquete (texto) en comprobante validado; devuelve el motivo si no sirve. */
export function deFila(r: Record<string, unknown>): Comprobante | string {
  const s = (k: string) => (typeof r[k] === 'string' ? (r[k] as string).trim() : '');
  const emisor = s('empresa') as Emisor;
  if (!(emisor in EMISORES)) return 'Emisor desconocido';
  const tipo = s('tipo');
  if (tipo !== 'FE' && tipo !== 'NC') return 'Tipo desconocido';
  const id = s('documento');
  if (!/^[A-Z]{2,4}-(NC-)?[A-Z0-9]{4}-\d{1,8}$/.test(id) || !id.startsWith(emisor + '-')) return 'Documento con formato no reconocido';
  const fecha = s('fecha');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return 'Fecha no válida';
  const ruc = s('ruc');
  if (!/^\d{8,11}$/.test(ruc)) return 'RUC o documento del cliente no válido';
  const moneda = s('moneda');
  if (moneda !== 'PEN' && moneda !== 'USD') return 'Moneda no admitida';
  const total_c = aCentimos(s('total'));
  const igv_c = aCentimos(s('igv'));
  if (total_c === null || igv_c === null || igv_c > total_c) return 'Importes no válidos';
  const referencia = s('referencia') || null;
  if (tipo === 'NC' && !referencia) return 'Nota de crédito sin factura de referencia';
  const clase = s('clase') === 'persona' ? 'persona' : 'organizacion';
  return { id, emisor, tipo, fecha, ruc, cliente: s('cliente').slice(0, 200), grupo: s('grupo') || ruc, clase, moneda, total_c, igv_c, referencia };
}
