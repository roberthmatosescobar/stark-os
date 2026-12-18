// REACTOR · cálculos (0.20). Funciones puras: el Worker, las pruebas y el respaldo usan exactamente las mismas.
// Todo en céntimos enteros de sol. Fechas de calendario en hora de Lima (UTC−5, sin horario de verano).

export type TipoCuenta = 'banco' | 'efectivo' | 'ahorro' | 'credito' | 'persona';
/** Tarjeta de crédito o deuda con una persona («Le debo a»): su saldo es lo que debes. */
export const esDeuda = (t: TipoCuenta | string) => t === 'credito' || t === 'persona';
export type TipoMovimiento = 'gasto' | 'ingreso' | 'transferencia';

export interface Cuenta {
  id: string;
  nombre: string;
  tipo: TipoCuenta;
  saldo_inicial: number;
  en_disponible: number;
  orden: number;
  archivada: number;
  fecha_meta?: string | null;
  fecha_inicio?: string | null;
}
export interface Categoria {
  id: string;
  nombre: string;
  limite_mes: number | null;
  orden: number;
  archivada: number;
}
export interface Compromiso {
  id: string;
  nombre: string;
  monto: number | null;
  dias: string; // JSON
  desde: string;
  hasta: string | null;
  categoria_id: string | null;
  activo: number;
  etiqueta_id?: string | null;
  flexible?: number;
}
export interface Movimiento {
  id: string;
  fecha: string;
  tipo: TipoMovimiento;
  monto: number;
  cuenta_id: string;
  destino_id: string | null;
  categoria_id: string | null;
  concepto: string;
  medio: string | null;
  compromiso_id: string | null;
  periodo: string | null;
  etiqueta_id?: string | null;
}
export interface Etiqueta {
  id: string;
  nombre: string;
  archivada: number;
}

const LIMA_MS = -5 * 3_600_000;
const DIA_MS = 86_400_000;

/** Fecha de hoy en Lima, YYYY-MM-DD. */
export const hoyLima = (ahora = Date.now()) => new Date(ahora + LIMA_MS).toISOString().slice(0, 10);
const aMs = (f: string) => Date.parse(`${f}T00:00:00Z`);
const deMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const sumarDias = (f: string, n: number) => deMs(aMs(f) + n * DIA_MS);
export const diasEntre = (a: string, b: string) => Math.round((aMs(b) - aMs(a)) / DIA_MS);
export const diasDelMes = (f: string) => new Date(Date.UTC(Number(f.slice(0, 4)), Number(f.slice(5, 7)), 0)).getUTCDate();
export const finDeMes = (f: string) => `${f.slice(0, 8)}${String(diasDelMes(f)).padStart(2, '0')}`;
export const esFecha = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && deMs(aMs(v)) === v;

/** Días del compromiso: [15] mensual o [15, 30] quincenal. 31 o un día que el mes no tiene = último día del mes. */
export function diasDe(c: Pick<Compromiso, 'dias'>): number[] {
  try {
    const d = JSON.parse(c.dias);
    return Array.isArray(d) ? d.filter((n) => Number.isInteger(n) && n >= 1 && n <= 31) : [];
  } catch {
    return [];
  }
}

/** Fechas de las cuotas entre `desde` y `hasta` (ambas incluidas), dentro de la vigencia del compromiso. */
export function ocurrencias(c: Compromiso, desde: string, hasta: string): string[] {
  const ini = desde > c.desde ? desde : c.desde;
  const fin = c.hasta && c.hasta < hasta ? c.hasta : hasta;
  if (ini > fin) return [];
  const dias = diasDe(c);
  const out: string[] = [];
  let mes = `${ini.slice(0, 7)}-01`;
  while (mes <= fin) {
    const ultimo = diasDelMes(mes);
    for (const d of new Set(dias.map((x) => Math.min(x, ultimo)))) {
      const f = `${mes.slice(0, 8)}${String(d).padStart(2, '0')}`;
      if (f >= ini && f <= fin) out.push(f);
    }
    mes = sumarDias(finDeMes(mes), 1);
  }
  return out.sort();
}

/** Saldo de cada cuenta. En una tarjeta de crédito el saldo es lo que debes (positivo). */
export function saldos(cuentas: Cuenta[], movs: Movimiento[]): Record<string, number> {
  const s: Record<string, number> = {};
  const tipo: Record<string, TipoCuenta> = {};
  for (const c of cuentas) {
    s[c.id] = c.saldo_inicial;
    tipo[c.id] = c.tipo;
  }
  // En una cuenta normal entra (+) o sale (−) dinero; en una tarjeta, comprar sube la deuda y pagar la baja.
  const mover = (id: string | null, salida: boolean, monto: number) => {
    if (!id || !(id in s)) return;
    const credito = esDeuda(tipo[id]);
    s[id] += (salida !== credito ? -1 : 1) * monto;
  };
  for (const m of movs) {
    if (m.tipo === 'gasto') mover(m.cuenta_id, true, m.monto);
    else if (m.tipo === 'ingreso') mover(m.cuenta_id, false, m.monto);
    else {
      mover(m.cuenta_id, true, m.monto);
      mover(m.destino_id, false, m.monto);
    }
  }
  return s;
}

export interface Pendiente {
  compromiso_id: string;
  nombre: string;
  fecha: string;
  monto: number | null;
  vencido: boolean;
  flexible: boolean;
}

/** Cuotas sin pagar desde el inicio de cada compromiso hasta `corte`. Una cuota está pagada si hay un movimiento con su periodo. */
export function pendientes(compromisos: Compromiso[], movs: Movimiento[], hoy: string, corte: string): Pendiente[] {
  const pagadas = new Set(movs.filter((m) => m.compromiso_id && m.periodo).map((m) => `${m.compromiso_id}|${m.periodo}`));
  const out: Pendiente[] = [];
  for (const c of compromisos) {
    if (!c.activo) continue;
    for (const f of ocurrencias(c, c.desde, corte)) {
      // Con fecha aproximada, la cuota recién se marca vencida una semana después de su fecha de referencia.
      if (!pagadas.has(`${c.id}|${f}`)) out.push({ compromiso_id: c.id, nombre: c.nombre, fecha: f, monto: c.monto, vencido: (c.flexible ? sumarDias(f, 7) : f) < hoy, flexible: !!c.flexible });
    }
  }
  return out.sort((a, b) => (a.fecha === b.fecha ? a.nombre.localeCompare(b.nombre) : a.fecha < b.fecha ? -1 : 1));
}

/** Todas las cuotas de un mes, pagadas o no (0.22): para ver el mes completo y programar los siguientes. Un pago fijo
 * ya terminado (inactivo) solo aparece con las cuotas que llegaste a pagar ese mes. */
export interface CuotaDelMes {
  compromiso_id: string;
  nombre: string;
  fecha: string;
  monto: number | null; // la cuota pactada; null si varía
  flexible: boolean;
  pagada: { movimiento_id: string; monto: number; fecha: string } | null;
  vencido: boolean;
}
export function calendarioMes(compromisos: Compromiso[], movs: Movimiento[], mes: string, hoy: string) {
  const ini = `${mes}-01`;
  const fin = finDeMes(ini);
  const pagos = new Map<string, Movimiento>();
  for (const m of movs) if (m.compromiso_id && m.periodo && m.periodo >= ini && m.periodo <= fin) pagos.set(`${m.compromiso_id}|${m.periodo}`, m);
  const cuotas: CuotaDelMes[] = [];
  for (const c of compromisos) {
    for (const f of ocurrencias(c, ini, fin)) {
      const p = pagos.get(`${c.id}|${f}`);
      if (!c.activo && !p) continue;
      cuotas.push({
        compromiso_id: c.id,
        nombre: c.nombre,
        fecha: f,
        monto: c.monto,
        flexible: !!c.flexible,
        pagada: p ? { movimiento_id: p.id, monto: p.monto, fecha: p.fecha } : null,
        vencido: !p && (c.flexible ? sumarDias(f, 7) : f) < hoy,
      });
    }
  }
  cuotas.sort((a, b) => (a.fecha === b.fecha ? a.nombre.localeCompare(b.nombre) : a.fecha < b.fecha ? -1 : 1));
  const pagado = cuotas.reduce((a, q) => a + (q.pagada?.monto ?? 0), 0);
  const falta = cuotas.reduce((a, q) => a + (q.pagada ? 0 : (q.monto ?? 0)), 0);
  return { mes, cuotas, pagado, falta, total: pagado + falta, por_confirmar: cuotas.filter((q) => !q.pagada && q.monto === null).length };
}

/** Semanas de lunes a domingo del mes de `f`, recortadas al mes: 4 a 6 tramos. */
export function semanasDelMes(f: string): { desde: string; hasta: string }[] {
  const fin = finDeMes(f);
  const out: { desde: string; hasta: string }[] = [];
  let desde = `${f.slice(0, 7)}-01`;
  while (desde <= fin) {
    const dow = new Date(Date.parse(`${desde}T00:00:00Z`)).getUTCDay(); // 0 domingo … 6 sábado
    const domingo = sumarDias(desde, dow === 0 ? 0 : 7 - dow);
    const hasta = domingo < fin ? domingo : fin;
    out.push({ desde, hasta });
    desde = sumarDias(hasta, 1);
  }
  return out;
}

export type EstadoSobre = 'va_bien' | 'atento' | 'adelantado' | 'agotado';
/** Semáforo: lo gastado del sobre frente a lo que va del mes. 15 puntos de margen antes de avisar que te adelantas. */
export function estadoSobre(pct: number, ritmo: number): EstadoSobre {
  if (pct >= 100) return 'agotado';
  if (pct <= ritmo) return 'va_bien';
  if (pct <= ritmo + 15) return 'atento';
  return 'adelantado';
}

export interface Entrada {
  cuentas: Cuenta[];
  categorias: Categoria[];
  compromisos: Compromiso[];
  movimientos: Movimiento[];
  etiquetas?: Etiqueta[];
  hoy: string;
  corteManual: string | null;
}

export function resumen(e: Entrada) {
  const { hoy } = e;
  const corte = e.corteManual && e.corteManual >= hoy ? e.corteManual : finDeMes(hoy);
  const s = saldos(e.cuentas, e.movimientos);
  const activas = e.cuentas.filter((c) => !c.archivada);
  const paraGastar = activas.filter((c) => (c.tipo === 'banco' || c.tipo === 'efectivo') && c.en_disponible);
  const tarjetasReservadas = activas.filter((c) => esDeuda(c.tipo) && c.en_disponible);
  const efectivo = paraGastar.reduce((a, c) => a + s[c.id], 0);
  const reservaTarjetas = tarjetasReservadas.reduce((a, c) => a + Math.max(0, s[c.id]), 0);
  const pend = pendientes(e.compromisos, e.movimientos, hoy, corte);
  const pendientesConocidos = pend.reduce((a, p) => a + (p.monto ?? 0), 0);
  const porConfirmar = pend.filter((p) => p.monto === null);
  const disponible = efectivo - pendientesConocidos - reservaTarjetas;
  const dias = diasEntre(hoy, corte) + 1;

  const mes = hoy.slice(0, 7);
  const delMes = e.movimientos.filter((m) => m.fecha.startsWith(mes));
  const gastadoEn = (cat: string) => delMes.filter((m) => m.tipo === 'gasto' && m.categoria_id === cat).reduce((a, m) => a + m.monto, 0);
  const ritmo = Math.round((Number(hoy.slice(8, 10)) / diasDelMes(hoy)) * 100);
  const sobres = e.categorias
    .filter((c) => !c.archivada && c.limite_mes)
    .map((c) => {
      const gastado = gastadoEn(c.id);
      const pct = Math.round((gastado / (c.limite_mes as number)) * 100);
      return { categoria_id: c.id, nombre: c.nombre, limite: c.limite_mes as number, gastado, queda: (c.limite_mes as number) - gastado, pct, estado: estadoSobre(pct, ritmo) };
    });

  // Gasto del día a día por semana real del calendario, de lunes a domingo, dentro del mes (0.21.1). La primera y la
  // última pueden ser cortas: diciembre de 2026 queda 1–6, 7–13, 14–20, 21–27 y 28–31. Las cuotas de compromisos van aparte.
  const semanas = semanasDelMes(hoy).map(({ desde, hasta }, i) => {
    const total = delMes.filter((m) => m.tipo === 'gasto' && !m.compromiso_id && m.fecha >= desde && m.fecha <= hasta).reduce((a, m) => a + m.monto, 0);
    return { n: i + 1, desde, hasta, total, futura: desde > hoy };
  });

  // «Para quién»: lo gastado este mes con cada etiqueta, por categoría, y el mes anterior para comparar.
  const mesAnterior = sumarDias(`${mes}-01`, -1).slice(0, 7);
  const etiquetas = (e.etiquetas ?? [])
    .filter((t) => !t.archivada)
    .map((t) => {
      const delMesT = delMes.filter((m) => m.tipo === 'gasto' && m.etiqueta_id === t.id);
      const porCat = new Map<string, number>();
      for (const m of delMesT) porCat.set(m.categoria_id ?? '', (porCat.get(m.categoria_id ?? '') ?? 0) + m.monto);
      return {
        etiqueta_id: t.id,
        nombre: t.nombre,
        total: delMesT.reduce((a, m) => a + m.monto, 0),
        gastos: delMesT.length,
        mes_anterior: e.movimientos.filter((m) => m.tipo === 'gasto' && m.etiqueta_id === t.id && m.fecha.startsWith(mesAnterior)).reduce((a, m) => a + m.monto, 0),
        por_categoria: [...porCat.entries()].map(([categoria_id, total]) => ({ categoria_id: categoria_id || null, total })).sort((a, b) => b.total - a.total),
      };
    });

  const tengo = activas.filter((c) => !esDeuda(c.tipo)).reduce((a, c) => a + s[c.id], 0);
  const debo = activas.filter((c) => esDeuda(c.tipo)).reduce((a, c) => a + Math.max(0, s[c.id]), 0);

  return {
    hoy,
    corte,
    corte_manual: corte === e.corteManual,
    dias,
    disponible,
    por_dia: disponible > 0 ? Math.floor(disponible / dias) : 0,
    calculo: { efectivo, pendientes: pendientesConocidos, reserva_tarjetas: reservaTarjetas, por_confirmar: porConfirmar.length },
    pendientes: pend,
    ritmo,
    sobres,
    semanas,
    etiquetas,
    tengo,
    debo,
    saldos: s,
  };
}

export type Resumen = ReturnType<typeof resumen>;

/** «¿Me alcanza?»: el efecto de un gasto antes de hacerlo. No guarda nada. */
export function alcanza(r: Resumen, monto: number, categoriaId: string | null) {
  const disponible = r.disponible - monto;
  const sobre = categoriaId ? r.sobres.find((s) => s.categoria_id === categoriaId) ?? null : null;
  return {
    monto,
    alcanza: disponible >= 0,
    disponible_despues: disponible,
    por_dia_despues: disponible > 0 ? Math.floor(disponible / r.dias) : 0,
    por_dia_antes: r.por_dia,
    sobre: sobre ? { nombre: sobre.nombre, queda_despues: sobre.queda - monto, limite: sobre.limite } : null,
  };
}
