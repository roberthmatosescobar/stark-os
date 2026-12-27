// 0.57 Laboratorio de casos: cliente del API privado.
import { api } from './api';

export type Estado = 'diseno' | 'linea_base' | 'asistida' | 'cerrado';
export type Caso = {
  id: number;
  nombre: string;
  pregunta: string;
  hipotesis: string;
  tarea: string;
  criterio: string;
  muestra_min: number;
  permiso: string;
  estado: Estado;
  limitaciones: string;
  conclusion: string;
  fijado: string | null;
};
export type Medicion = { id: number; fase: 'base' | 'asistida'; tarea: string; segundos: number; correcto: number; nota: string | null; fecha: string };
export type ResumenFase = { n: number; mediana_s: number | null; media_s: number | null; acierto: number | null };
export type Detalle = {
  caso: Caso;
  mediciones: Medicion[];
  hallazgos: { id: number; tipo: string; texto: string; fecha: string }[];
  resumen: { base: ResumenFase; asistida: ResumenFase; suficiente: boolean; cambio_tiempo: number | null; cambio_acierto: number | null };
  ficha: string;
};
export type ItemCaso = { id: number; nombre: string; estado: Estado; n_base: number; n_asistida: number };
export type Plantilla = Pick<Caso, 'nombre' | 'pregunta' | 'hipotesis' | 'tarea' | 'criterio' | 'permiso'>;

export const NOMBRE_ESTADO: Record<Estado, string> = { diseno: 'Diseño', linea_base: 'Midiendo línea base', asistida: 'Midiendo con asistencia', cerrado: 'Cerrado' };
const B = '/api/private/casos';
export const casosApi = {
  lista: () => api.get<{ casos: ItemCaso[]; plantilla: Plantilla }>(B),
  crear: (c: Partial<Plantilla>) => api.post<Detalle>(B, c),
  ver: (id: number) => api.get<Detalle>(`${B}/${id}`),
  editar: (id: number, c: Partial<Caso>) => api.request<Detalle>(`${B}/${id}`, 'PATCH', c),
  estado: (id: number, estado: Estado) => api.post<Detalle>(`${B}/${id}/estado`, { estado }),
  medir: (id: number, m: { tarea: string; segundos: number; correcto: boolean; nota?: string }) => api.post<Detalle>(`${B}/${id}/mediciones`, m),
  borrarMedicion: (id: number, mid: number) => api.del<Detalle>(`${B}/${id}/mediciones/${mid}`),
  hallazgo: (id: number, h: { tipo: 'adverso' | 'aprendizaje'; texto: string }) => api.post<Detalle>(`${B}/${id}/hallazgos`, h),
};
export const tiempo = (s: number | null) => (s === null ? '—' : s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.round(s)} s`);
