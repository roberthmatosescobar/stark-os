// REACTOR · finanzas personales (0.21). Tipos, formato en soles y la cola de registros sin señal.
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './api';

export type TipoCuenta = 'banco' | 'efectivo' | 'ahorro' | 'credito' | 'persona';
/** Tarjeta de crédito o deuda con una persona («Le debo a»): su saldo es lo que debes. */
export const esDeuda = (t: TipoCuenta) => t === 'credito' || t === 'persona';
export type TipoMovimiento = 'gasto' | 'ingreso' | 'transferencia';
export type Medio = 'yape' | 'plin' | 'efectivo' | 'transferencia' | 'debito' | 'credito' | 'otro';
export type EstadoSobre = 'va_bien' | 'atento' | 'adelantado' | 'agotado';

export interface Cuenta {
  id: string;
  nombre: string;
  tipo: TipoCuenta;
  saldo_inicial: number;
  saldo: number;
  en_disponible: number;
  archivada: number;
  fecha_meta?: string | null;
  fecha_inicio?: string | null;
  creado?: string;
}
export interface Categoria {
  id: string;
  nombre: string;
  limite_mes: number | null;
  archivada: number;
}
export interface Movimiento {
  id: string;
  cliente_id: string;
  fecha: string;
  tipo: TipoMovimiento;
  monto: number;
  cuenta_id: string;
  destino_id: string | null;
  categoria_id: string | null;
  concepto: string;
  medio: Medio | null;
  origen: string;
  compromiso_id: string | null;
  periodo: string | null;
  etiqueta_id: string | null;
  creado: string;
}
export interface Etiqueta {
  id: string;
  nombre: string;
  archivada: number;
}
export interface ResumenEtiqueta {
  etiqueta_id: string;
  nombre: string;
  total: number;
  gastos: number;
  mes_anterior: number;
  por_categoria: { categoria_id: string | null; total: number }[];
}
export interface Compromiso {
  id: string;
  nombre: string;
  monto: number | null;
  dias: number[];
  desde: string;
  hasta: string | null;
  categoria_id: string | null;
  activo: number;
  etiqueta_id: string | null;
  flexible?: number;
  proxima: string | null;
  pendientes: number;
  pagadas: number;
  ultimo_pago: Movimiento | null;
}
export interface Pendiente {
  compromiso_id: string;
  nombre: string;
  fecha: string;
  monto: number | null;
  vencido: boolean;
  flexible?: boolean;
}
export interface Sobre {
  categoria_id: string;
  nombre: string;
  limite: number;
  gastado: number;
  queda: number;
  pct: number;
  estado: EstadoSobre;
}
/** Una cuota de un mes, pagada o no (0.22). */
export interface CuotaDelMes {
  compromiso_id: string;
  nombre: string;
  fecha: string;
  monto: number | null;
  flexible: boolean;
  pagada: { movimiento_id: string; monto: number; fecha: string } | null;
  vencido: boolean;
}
export interface CalendarioMes {
  mes: string;
  cuotas: CuotaDelMes[];
  pagado: number;
  falta: number;
  total: number;
  por_confirmar: number;
}
export interface Resumen {
  hoy: string;
  corte: string;
  corte_manual: boolean;
  dias: number;
  disponible: number;
  por_dia: number;
  calculo: { efectivo: number; pendientes: number; reserva_tarjetas: number; por_confirmar: number };
  pendientes: Pendiente[];
  ritmo: number;
  sobres: Sobre[];
  semanas: { n: number; desde: string; hasta: string; total: number; futura: boolean }[];
  etiquetas: ResumenEtiqueta[];
  tengo: number;
  debo: number;
  por_cobrar: number;
}
export interface PorCobrar {
  id: string;
  concepto: string;
  monto: number;
  fecha_esperada: string | null;
  cobrado_total: number;
}
export interface Atajo {
  nombre: string;
  categoria_id: string;
}
export interface Estado {
  configurado: boolean;
  cuentas: Cuenta[];
  categorias: Categoria[];
  compromisos: Compromiso[];
  atajos: Atajo[];
  por_cobrar: PorCobrar[];
  etiquetas: Etiqueta[];
  salida: string | null;
  resumen: Resumen;
  recientes: Movimiento[];
}

export const BASE = '/api/private/reactor';

// ── Formato ────────────────────────────────────────────────────────────────────
const fmt = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const fmt2 = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** 150000 → «S/ 1,500»; 350 → «S/ 3.50». Con `oculto`, «S/ ••••». */
export function soles(centimos: number, oculto = false): string {
  if (oculto) return 'S/ ••••';
  const v = Math.abs(centimos) / 100;
  const txt = Number.isInteger(v) ? fmt.format(v) : fmt2.format(v);
  return `${centimos < 0 ? '− ' : ''}S/ ${txt}`;
}
/** «15», «15.5», «15,50» → céntimos. Devuelve null si no es un monto válido. */
export function aCentimos(texto: string): number | null {
  const t = texto.trim().replace(/^S\/\s*/i, '').replace(/\s/g, '');
  if (!/^\d{1,6}([.,]\d{1,2})?$/.test(t)) return null;
  const [ent, dec = ''] = t.replace(',', '.').split('.');
  return Number(ent) * 100 + Number(dec.padEnd(2, '0'));
}
const MESES = ['ene.', 'feb.', 'mar.', 'abr.', 'may.', 'jun.', 'jul.', 'ago.', 'sept.', 'oct.', 'nov.', 'dic.'];
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const fechaUTC = (f: string) => new Date(`${f}T12:00:00Z`);
export const diaMes = (f: string) => `${Number(f.slice(8, 10))} ${MESES[Number(f.slice(5, 7)) - 1]}`;
export const diaSemana = (f: string) => `${DIAS[fechaUTC(f).getUTCDay()]} ${Number(f.slice(8, 10))}`;
/** «Diciembre de 2026»: solo la primera letra en mayúscula. */
export const nombreMes = (f: string) => {
  const t = new Intl.DateTimeFormat('es-PE', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(fechaUTC(`${f.slice(0, 7)}-01`));
  return t.charAt(0).toLocaleUpperCase('es') + t.slice(1);
};
/** «diciembre»: el mes solo, en minúscula, para frases. */
export const soloMes = (f: string) => new Intl.DateTimeFormat('es-PE', { month: 'long', timeZone: 'UTC' }).format(fechaUTC(`${f.slice(0, 7)}-01`)).toLocaleLowerCase('es');
export const hoyLima = () => new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
export const sumarDias = (f: string, n: number) => new Date(Date.parse(`${f}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export const MEDIOS: { id: Medio; nombre: string }[] = [
  { id: 'yape', nombre: 'Yape' },
  { id: 'plin', nombre: 'Plin' },
  { id: 'efectivo', nombre: 'Efectivo' },
  { id: 'transferencia', nombre: 'Transferencia' },
  { id: 'debito', nombre: 'Tarjeta de débito' },
  { id: 'credito', nombre: 'Tarjeta de crédito' },
  { id: 'otro', nombre: 'Otro' },
];
export const nombreMedio = (m: string | null) => MEDIOS.find((x) => x.id === m)?.nombre ?? '';
/** Cómo se pagó, dicho en una frase: «por transferencia», «por Yape», «en efectivo». No se confunde con «Entre cuentas». */
export const comoSePago = (m: string | null) =>
  !m ? '' : m === 'efectivo' ? 'en efectivo' : m === 'debito' ? 'con débito' : m === 'credito' ? 'con tarjeta de crédito' : m === 'otro' ? 'otro medio' : `por ${nombreMedio(m).toLocaleLowerCase('es').replace('yape', 'Yape').replace('plin', 'Plin')}`;
export const TIPOS_CUENTA: { id: TipoCuenta; nombre: string; ayuda: string }[] = [
  { id: 'banco', nombre: 'Cuenta bancaria', ayuda: 'BCP, Interbank… Yape usa la cuenta a la que está vinculado.' },
  { id: 'efectivo', nombre: 'Efectivo', ayuda: 'Lo que tienes en la billetera.' },
  { id: 'ahorro', nombre: 'Ahorro', ayuda: 'No cuenta para gastar: no entra en tu Disponible.' },
  { id: 'credito', nombre: 'Tarjeta de crédito', ayuda: 'Su saldo es lo que debes.' },
  { id: 'persona', nombre: 'Le debo a una persona', ayuda: 'Un préstamo de tu mamá, de un amigo… Lo pagas por partes y ves cuánto te falta.' },
];

/** Semáforo con texto y forma: el color nunca va solo. */
export const SEMAFORO: Record<EstadoSobre, { texto: string; icono: string; color: string }> = {
  va_bien: { texto: 'Va bien', icono: '●', color: 'var(--arc-p1)' },
  atento: { texto: 'Atento', icono: '▲', color: 'var(--arc-p2)' },
  adelantado: { texto: 'Te estás adelantando', icono: '◆', color: 'var(--arc-p3)' },
  agotado: { texto: 'Sobre agotado', icono: '■', color: 'var(--arc-p3)' },
};

// ── Privacidad de montos ───────────────────────────────────────────────────────
const CLAVE_OCULTO = 'stark:reactor:oculto';
/** Dentro de REACTOR los montos se ven; fuera (la tarjeta de Hoy) empiezan ocultos. */
export function useOculto(porDefecto: boolean) {
  const [oculto, setOculto] = useState(() => {
    try {
      const v = localStorage.getItem(`${CLAVE_OCULTO}:${porDefecto ? 'fuera' : 'dentro'}`);
      return v === null ? porDefecto : v === '1';
    } catch {
      return porDefecto;
    }
  });
  const cambiar = () =>
    setOculto((o) => {
      try {
        localStorage.setItem(`${CLAVE_OCULTO}:${porDefecto ? 'fuera' : 'dentro'}`, o ? '0' : '1');
      } catch {
        /* sin almacenamiento */
      }
      return !o;
    });
  return [oculto, cambiar] as const;
}

// ── Cola sin señal ─────────────────────────────────────────────────────────────
// Un registro que no se pudo enviar queda en el iPhone y se reenvía al volver la conexión. Cada uno lleva su
// cliente_id: si llega dos veces, el servidor devuelve el primero y no lo duplica.
const COLA = 'stark:reactor:cola';
export interface EnCola {
  cliente_id: string;
  ruta: string;
  cuerpo: Record<string, unknown>;
  guardado: string;
}
export function leerCola(): EnCola[] {
  try {
    return JSON.parse(localStorage.getItem(COLA) ?? '[]');
  } catch {
    return [];
  }
}
function escribirCola(c: EnCola[]) {
  try {
    if (c.length) localStorage.setItem(COLA, JSON.stringify(c));
    else localStorage.removeItem(COLA);
  } catch {
    /* sin almacenamiento */
  }
  window.dispatchEvent(new Event('reactor:cola'));
}
export const nuevoId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

/** Envía un movimiento. Sin conexión, lo deja en la cola y responde `{ enCola: true }`. */
export async function enviarMovimiento(ruta: string, cuerpo: Record<string, unknown>): Promise<{ enCola: boolean; movimiento?: Movimiento }> {
  const conId: Record<string, unknown> = { cliente_id: nuevoId(), ...cuerpo };
  try {
    const r = await api.post<{ movimiento: Movimiento }>(ruta, conId);
    return { enCola: false, movimiento: r.movimiento };
  } catch (e) {
    if (e instanceof ApiError && e.status === 0) {
      escribirCola([...leerCola(), { cliente_id: conId.cliente_id as string, ruta, cuerpo: { ...conId, origen: conId.origen === 'compromiso' ? 'compromiso' : 'sin_senal' }, guardado: new Date().toISOString() }]);
      return { enCola: true };
    }
    throw e;
  }
}

/** Reenvía la cola en orden. Lo que el servidor rechaza por datos inválidos sale de la cola y se informa. */
export async function vaciarCola(): Promise<{ enviados: number; rechazados: string[] }> {
  let enviados = 0;
  const rechazados: string[] = [];
  for (const item of leerCola()) {
    try {
      await api.post(item.ruta, item.cuerpo);
      enviados++;
    } catch (e) {
      if (e instanceof ApiError && (e.status === 0 || e.status === 401 || e.status >= 500)) break; // sigue sin señal o sin sesión
      rechazados.push(`${String(item.cuerpo.concepto ?? 'Registro')}: ${e instanceof ApiError ? e.message : 'no se pudo guardar'}`);
    }
    escribirCola(leerCola().filter((x) => x.cliente_id !== item.cliente_id));
  }
  return { enviados, rechazados };
}

export function useCola() {
  const [cola, setCola] = useState(leerCola);
  useEffect(() => {
    const leer = () => setCola(leerCola());
    window.addEventListener('reactor:cola', leer);
    window.addEventListener('storage', leer);
    return () => {
      window.removeEventListener('reactor:cola', leer);
      window.removeEventListener('storage', leer);
    };
  }, []);
  return cola;
}

// ── Carga del estado ───────────────────────────────────────────────────────────
export function useReactor() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [carga, setCarga] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [error, setError] = useState('');
  const [rechazados, setRechazados] = useState<string[]>([]);
  const recargar = useCallback(async () => {
    try {
      setEstado(await api.get<Estado>(BASE));
      setCarga('ok');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setCarga('sin_sesion');
      else {
        setError(e instanceof ApiError ? e.message : 'No se pudo cargar REACTOR.');
        setCarga((c) => (c === 'ok' ? 'ok' : 'error'));
      }
    }
  }, []);
  useEffect(() => {
    void recargar();
    const alVolver = () =>
      void vaciarCola().then((r) => {
        if (r.rechazados.length) setRechazados(r.rechazados);
        if (r.enviados) void recargar();
      });
    window.addEventListener('online', alVolver);
    alVolver();
    return () => window.removeEventListener('online', alVolver);
  }, [recargar]);
  return { estado, carga, error, recargar, rechazados, limpiarRechazados: () => setRechazados([]) };
}

export const reactorApi = {
  configurar: (b: unknown) => api.post(`${BASE}/configurar`, b),
  alcanza: (monto: number, categoria_id: string | null) =>
    api.post<{ resultado: { alcanza: boolean; disponible_despues: number; por_dia_despues: number; por_dia_antes: number; sobre: { nombre: string; queda_despues: number; limite: number } | null } }>(
      `${BASE}/alcanza`,
      { monto, categoria_id },
    ),
  movimientos: (q: Record<string, string>) => api.get<{ movimientos: Movimiento[] }>(`${BASE}/movimientos?${new URLSearchParams(q)}`),
  editar: (id: string, b: unknown) => api.request(`${BASE}/movimientos/${id}`, 'PATCH', b),
  enlazar: (id: string, compromiso_id: string, periodo: string) => api.post(`${BASE}/movimientos/${id}/enlazar`, { compromiso_id, periodo }),
  borrar: (id: string) => api.del(`${BASE}/movimientos/${id}`),
  cuenta: (b: unknown) => api.post(`${BASE}/cuentas`, b),
  editarCuenta: (id: string, b: unknown) => api.request(`${BASE}/cuentas/${id}`, 'PATCH', b),
  categoria: (b: unknown) => api.post(`${BASE}/categorias`, b),
  editarCategoria: (id: string, b: unknown) => api.request(`${BASE}/categorias/${id}`, 'PATCH', b),
  compromiso: (b: unknown) => api.post(`${BASE}/compromisos`, b),
  calendario: (mes: string) => api.get<{ calendario: CalendarioMes }>(`${BASE}/calendario?mes=${mes}`),
  editarCompromiso: (id: string, b: unknown) => api.request(`${BASE}/compromisos/${id}`, 'PATCH', b),
  etiqueta: (nombre: string) => api.post<{ id: string }>(`${BASE}/etiquetas`, { nombre }),
  editarEtiqueta: (id: string, b: unknown) => api.request(`${BASE}/etiquetas/${id}`, 'PATCH', b),
  porCobrar: (b: unknown) => api.post(`${BASE}/por-cobrar`, b),
  editarPorCobrar: (id: string, b: unknown) => api.request(`${BASE}/por-cobrar/${id}`, 'PATCH', b),
  config: (b: unknown) => api.request(`${BASE}/config`, 'PATCH', b),
  respaldo: () => api.get<{ respaldo: Record<string, unknown> & { movimientos: Movimiento[] } }>(`${BASE}/respaldo`),
  copia: () => api.get<{ creado: string; respaldo: unknown }>(`${BASE}/respaldo/copia`),
  restaurar: (respaldo: unknown, confirmar: boolean) =>
    api.post<{ vista: { cuentas: number; categorias: number; compromisos: number; movimientos: number; exportado: string }; restaurado?: boolean }>(`${BASE}/respaldo/restaurar`, { respaldo, confirmar }),
};

/** Descarga un archivo generado en el navegador. */
export function descargar(nombre: string, contenido: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** CSV de movimientos para revisar en Excel. Neutraliza fórmulas (=, +, -, @) para que una celda no se ejecute. */
export function csvMovimientos(movs: Movimiento[], cuentas: Cuenta[], categorias: Categoria[]): string {
  const cuenta = (id: string | null) => cuentas.find((c) => c.id === id)?.nombre ?? '';
  const cat = (id: string | null) => categorias.find((c) => c.id === id)?.nombre ?? '';
  const celda = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
  const filas = [
    ['Fecha', 'Tipo', 'Concepto', 'Categoría', 'Cuenta', 'Cuenta destino', 'Medio', 'Monto (S/)'],
    ...movs.map((m) => [m.fecha, m.tipo, m.concepto, cat(m.categoria_id), cuenta(m.cuenta_id), cuenta(m.destino_id), nombreMedio(m.medio), (m.monto / 100).toFixed(2)]),
  ];
  return '﻿' + filas.map((f) => f.map(celda).join(',')).join('\r\n');
}
