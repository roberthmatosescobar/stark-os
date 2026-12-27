// 0.58 Radar de preguntas y control de calidad: cliente del API privado.
import { api } from './api';

export type PreguntaRadar = { id: number; texto: string; fuente: string; tema: string | null; veces: number; estado: string; idea_id: number | null; frente: string | null; creado: string };
export type Radar = { grupos: { tema: string; veces: number; preguntas: PreguntaRadar[] }[]; usadas: PreguntaRadar[]; total: number; vetados: string[] };
export type Evaluacion = { criterios: { nombre: string; ok: boolean; nota: string }[]; resumen: string; fecha: string };

const B = '/api/private/radar';
export const radarApi = {
  ver: () => api.get<Radar>(B),
  agregar: (texto: string, tema?: string) => api.post<Radar>(B, { texto, tema }),
  agrupar: () => api.post<Radar & { agrupadas: number }>(`${B}/agrupar`),
  repetir: (id: number) => api.post<Radar>(`${B}/${id}/repetir`),
  idea: (id: number) => api.post<Radar & { idea_id: number | null }>(`${B}/${id}/idea`),
  editar: (id: number, c: { texto?: string; tema?: string; estado?: 'abierta' | 'respondida' }) => api.request<Radar>(`${B}/${id}`, 'PATCH', c),
  vetados: (vetados: string[]) => api.request<Radar>(`${B}/vetados`, 'PUT', { vetados }),
  revisar: (piezaId: number) => api.post<{ evaluacion: Evaluacion }>(`/api/private/expo/pieza/${piezaId}/calidad`),
};
