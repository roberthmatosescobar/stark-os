// 0.62 Mapa de autoridad: cliente del API privado.
import { api } from './api';

export type EstadoDim = 'sin_medir' | 'linea_base' | 'inicial' | 'avanza' | 'logrado';
export type Dimension = {
  id: string;
  nombre: string;
  indicador: string;
  meta: string;
  progreso: number | null;
  estado: EstadoDim;
  valores: { etiqueta: string; valor: number | string | null }[];
  falta: string;
  nota: string | null;
  donde: { texto: string; ruta: string };
};
export type EventoDictado = { id: number; organizacion: string; tipo: string; fecha: string | null; eval_n: number | null; eval_promedio: number | null; es_piloto: number };
export type Mencion = { id: number; tipo: 'mencion' | 'cita' | 'invitacion'; fuente: string; enlace: string | null; fecha: string; sobre_indice: number; nota: string | null };
export type Mapa = {
  dimensiones: Dimension[];
  resumen: { medidas: number; logradas: number; promedio: number | null };
  tendencia: { semana: string; datos: Record<string, number | null> }[];
  eventos: EventoDictado[];
  menciones: Mencion[];
};

const B = '/api/private/mapa';
export const mapaApi = {
  ver: () => api.get<Mapa>(B),
  evaluar: (id: number, b: { eval_n: number | null; eval_promedio: number | null; es_piloto: boolean }) => api.request<Mapa>(`${B}/evento/${id}`, 'PATCH', b),
  mencion: (b: { tipo: string; fuente: string; enlace?: string; fecha?: string; sobre_indice: boolean; nota?: string }) => api.post<Mapa>(`${B}/mencion`, b),
  borrarMencion: (id: number) => api.del<Mapa>(`${B}/mencion/${id}`),
};
