// ARC en STARK OS: tipos, colores y fechas en hora de Lima (UTC−5, sin horario de verano).
import { api } from './api';

export type Tema = 'personal' | 'estudios' | 'corpcaene' | 'caeneeducacion' | 'ele';
export type Prioridad = 0 | 1 | 2 | 3;
export type Repetir = 'diario' | 'semanal' | 'habiles';

export interface Subtarea {
  id: number;
  texto: string;
  hecho: boolean;
}
export interface Pendiente {
  id: string;
  origen: 'arc' | 'academia' | 'sistema';
  tema: Tema | null;
  frente?: string | null;
  titulo: string;
  detalle: string | null;
  evento: string | null;
  previos: number[];
  programado: string | null;
  estado: 'pendiente' | 'enviando' | 'enviado' | 'confirmado' | 'cancelado' | 'fallido';
  repetir: Repetir | null;
  prioridad: Prioridad;
  completado: string | null;
  pomodoros: number;
  pomodoros_hechos: number;
  subtareas: Subtarea[];
  creado: string;
}

export const TEMAS: Record<Tema, { icono: string; nombre: string; corto: string; color: string; etiqueta: string }> = {
  personal: { icono: '💎', nombre: 'Personal', corto: 'Personal', color: 'var(--arc-personal)', etiqueta: '#Personal' },
  estudios: { icono: '📘', nombre: 'Estudios', corto: 'Estudios', color: 'var(--arc-estudios)', etiqueta: '#Estudios' },
  corpcaene: { icono: '🏛️', nombre: 'Corporación CAENE S.A.C.', corto: 'Corp. CAENE', color: 'var(--arc-corpcaene)', etiqueta: '#CorpCAENE' },
  caeneeducacion: { icono: '🎓', nombre: 'CAENE Educación Ejecutiva', corto: 'CAENE Educación', color: 'var(--arc-caeneeducacion)', etiqueta: '#CaeneEducacion' },
  ele: { icono: '🤝', nombre: 'Encuentro de Líderes Empresariales', corto: 'ELE', color: 'var(--arc-ele)', etiqueta: '#ELE' },
};
export const LISTA_TEMAS = Object.keys(TEMAS) as Tema[];

export const PRIORIDADES: Record<Prioridad, { nombre: string; color: string; atajo: string }> = {
  3: { nombre: 'Prioridad alta', color: 'var(--arc-p3)', atajo: '!alta' },
  2: { nombre: 'Prioridad media', color: 'var(--arc-p2)', atajo: '!media' },
  1: { nombre: 'Prioridad baja', color: 'var(--arc-p1)', atajo: '!baja' },
  0: { nombre: 'Sin prioridad', color: 'var(--color-muted)', atajo: '' },
};

export const REPETIR: Record<Repetir, string> = { diario: 'Cada día', habiles: 'Días hábiles', semanal: 'Cada semana' };
export const PREVIOS = [
  { min: 5, txt: '5 min' },
  { min: 15, txt: '15 min' },
  { min: 30, txt: '30 min' },
  { min: 60, txt: '1 h' },
  { min: 120, txt: '2 h' },
  { min: 1440, txt: '1 día' },
  { min: 2880, txt: '2 días' },
];
export const textoPrevio = (m: number) =>
  PREVIOS.find((p) => p.min === m)?.txt ?? (m % 1440 === 0 ? `${m / 1440} días` : m % 60 === 0 ? `${m / 60} h` : `${m} min`);

// ── Fechas de Lima ────────────────────────────────────────────────────────────
const fmtDia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' });
const fmtHora = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false });
const fmtEtiqueta = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
const fmtLargo = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' });

/** «2026-12-11» en Lima. */
export const diaLima = (fecha: string | number | Date) => fmtDia.format(new Date(fecha));
/** «16:45» en Lima. */
export const horaLima = (fecha: string) => fmtHora.format(new Date(fecha));
export const sumarDias = (dia: string, n: number) => {
  const [y, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
/** Día y hora de Lima → ISO UTC. */
export const isoLima = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-05:00`).toISOString();
const deDia = (dia: string) => new Date(`${dia}T12:00:00Z`);
export const etiquetaDia = (dia: string) => fmtEtiqueta.format(deDia(dia)).replace(/\./g, '');
export const etiquetaLarga = (dia: string) => {
  const t = fmtLargo.format(deDia(dia)).replace(/\./g, '');
  return t[0].toUpperCase() + t.slice(1);
};
/** Próxima hora en punto de Lima («15:00»), para un pendiente de hoy. */
export const proximaHora = (ahora = Date.now()) => horaLima(new Date(Math.ceil((ahora + 60_000) / 3_600_000) * 3_600_000).toISOString());

/** Cuándo, en pocas palabras: «Hoy 16:45», «Mañana 9:00», «vie, 18 dic 10:00». */
export function cuando(evento: string, ahora = Date.now()): string {
  const hoy = diaLima(ahora);
  const dia = diaLima(evento);
  const h = horaLima(evento);
  if (dia === hoy) return `Hoy ${h}`;
  if (dia === sumarDias(hoy, 1)) return `Mañana ${h}`;
  if (dia === sumarDias(hoy, -1)) return `Ayer ${h}`;
  return `${etiquetaDia(dia)} ${h}`;
}

export const abierto = (p: Pendiente) => p.estado !== 'confirmado' && p.estado !== 'cancelado';
export const vencido = (p: Pendiente, ahora = Date.now()) => abierto(p) && !!p.evento && Date.parse(p.evento) < ahora;
/** Orden: prioridad alta primero; luego por hora; los sin fecha, los más nuevos primero. */
export const porPrioridad = (a: Pendiente, b: Pendiente) =>
  b.prioridad - a.prioridad || (a.evento ?? '9').localeCompare(b.evento ?? '9') || b.creado.localeCompare(a.creado);
export const porHora = (a: Pendiente, b: Pendiente) => (a.evento ?? '9').localeCompare(b.evento ?? '9') || b.prioridad - a.prioridad;

// ── API ───────────────────────────────────────────────────────────────────────
type Uno = { aviso: Pendiente };
const base = '/api/private/avisos';
export const arcApi = {
  listar: () => api.get<{ avisos: Pendiente[]; telegram: boolean; motor: { atrasado: boolean } }>(`${base}?origen=arc`),
  crear: (datos: Record<string, unknown>) => api.post<Uno>(base, { origen: 'arc', ...datos }),
  interpretar: (texto: string) =>
    api.post<{ titulo: string; tema: Tema | null; trabajo: boolean; prioridad: Prioridad; evento: string | null; detalle: string | null }>(
      `${base}/interpretar`,
      { texto },
    ),
  editar: (id: string, cambios: Record<string, unknown>) => api.request<Uno>(`${base}/${id}`, 'PATCH', cambios),
  accion: (id: string, accion: 'hecho' | 'reabrir' | 'cerrar') => api.post<Uno>(`${base}/${id}/accion`, { accion }),
  borrar: (id: string) => api.del<{ ok: true }>(`${base}/${id}`),
  limpiarCompletados: () => api.post<{ eliminados: number }>(`${base}/limpiar-completados`),
  reprogramar: (a: 'hoy' | 'manana') => api.post<{ movidos: number }>(`${base}/reprogramar`, { a }),
  subtarea: (id: string, texto: string) => api.post<Uno>(`${base}/${id}/subtareas`, { texto }),
  marcarSubtarea: (id: string, sid: number, hecho: boolean) => api.request<Uno>(`${base}/${id}/subtareas/${sid}`, 'PATCH', { hecho }),
  borrarSubtarea: (id: string, sid: number) => api.del<Uno>(`${base}/${id}/subtareas/${sid}`),
};

/** Un color con transparencia (funciona con variables CSS). */
export const tinte = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

// ── Pomodoro y Reportes (0.12) ────────────────────────────────────────────────
export interface Pomodoro {
  id: string;
  aviso_id: string | null;
  tema: Tema | null;
  titulo: string | null;
  tipo: 'enfoque' | 'descanso';
  minutos: number;
  inicio: string;
  fin_previsto: string;
  estado: 'en_curso' | 'completado' | 'cancelado';
  clase_id?: string | null;
  pausado?: string | null;
  pausa_ms?: number;
  serie_total?: number | null;
  serie_n?: number | null;
}
export interface AjustesPomodoro {
  enfoque: number;
  descanso_corto: number;
  descanso_largo: number;
  cada: number;
  meta_semanal: number;
}
export interface EstadoPomodoro {
  ahora: string;
  activo: Pomodoro | null;
  hoy: { pomodoros: number; minutos: number };
  ajustes: AjustesPomodoro;
}
export interface Reporte {
  desde: string;
  hasta: string;
  dias: { dia: string; minutos: number; pomodoros: number; completados: number }[];
  total: { minutos: number; pomodoros: number; completados: number };
  anterior: { minutos: number; pomodoros: number; completados: number };
  temas: { tema: Tema | null; minutos: number; pomodoros: number }[];
  pendientes: { aviso_id: string | null; titulo: string; tema: Tema | null; minutos: number; pomodoros: number }[];
  meta_semanal: number;
  bloques: { id: string; titulo: string; tema: Tema | null; clase_id: string | null; inicio: string; fin: string; minutos: number }[];
  completados_lista: { id: string; titulo: string; tema: Tema | null; prioridad: number; completado: string }[];
}
const pbase = '/api/private/pomodoro';
export const pomodoroApi = {
  estado: () => api.get<EstadoPomodoro>(pbase),
  iniciar: (datos: { tipo: 'enfoque' | 'descanso'; aviso_id?: string | null; clase_id?: string | null; minutos?: number; titulo?: string | null; serie?: number }) => api.post<EstadoPomodoro>(`${pbase}/iniciar`, datos),
  pausar: () => api.post<EstadoPomodoro>(`${pbase}/pausar`, {}),
  reanudar: () => api.post<EstadoPomodoro>(`${pbase}/reanudar`, {}),
  terminar: (modo: 'registrar' | 'descartar') => api.post<EstadoPomodoro>(`${pbase}/terminar`, { modo }),
  ajustes: (datos: Partial<AjustesPomodoro>) => api.request<EstadoPomodoro>(`${pbase}/ajustes`, 'PUT', datos),
  borrarBloque: (id: string) => api.del<{ ok: true }>(`${pbase}/bloque/${id}`),
  reporte: (desde: string, hasta: string) => api.get<Reporte>(`${pbase}/reporte?desde=${desde}&hasta=${hasta}`),
};

/** «1 h 25 min», «40 min», «0 min». */
export const horasMin = (min: number) => {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
};
