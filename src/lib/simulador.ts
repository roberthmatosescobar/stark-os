// 0.61 Simulador de preguntas difíciles: cliente del API privado.
import { api } from './api';

export type Criterio = 'directo' | 'evidencia' | 'limites' | 'claridad' | 'mensaje';
export type Charla = { id: number; titulo: string; publico: string; mensaje: string; activa: number };
export type PreguntaSim = { id: number; charla_id: number; texto: string; origen: 'radar' | 'jarvis' | 'propia'; tipo: string | null; veces: number; promedio: number | null };
export type Respuesta = { id: number; pregunta_id: number; texto: string; modo: 'texto' | 'voz'; segundos: number | null; puntajes: Partial<Record<Criterio, number>>; total: number; comentario: string | null; mejor: string | null; seguimiento: string | null };
export type Sesion = { id: number; charla_id: number; preguntas: PreguntaSim[]; respuestas: Respuesta[]; promedio: number | null; terminado: string | null; creado: string };
export type Simulador = {
  charlas: Charla[];
  activa: Charla | null;
  banco: PreguntaSim[];
  sesiones: { id: number; preguntas: number[]; promedio: number | null; terminado: string | null; creado: string }[];
  progreso: { sesion: number; criterios: Record<Criterio, number> }[];
  criterios: { id: Criterio; nombre: string }[];
};

const B = '/api/private/simulador';
export const simuladorApi = {
  ver: () => api.get<Simulador>(B),
  charla: (b: { titulo: string; publico: string; mensaje: string }) => api.post<Simulador>(`${B}/charla`, b),
  editarCharla: (id: number, b: Partial<{ titulo: string; publico: string; mensaje: string; activa: boolean }>) => api.request<Simulador>(`${B}/charla/${id}`, 'PATCH', b),
  agregar: (id: number, texto: string) => api.post<Simulador>(`${B}/charla/${id}/preguntas`, { texto }),
  generar: (id: number) => api.post<Simulador & { agregadas: number }>(`${B}/charla/${id}/generar`),
  radar: (id: number) => api.post<Simulador & { agregadas: number }>(`${B}/charla/${id}/radar`),
  borrar: (id: number) => api.del<Simulador>(`${B}/pregunta/${id}`),
  sesion: (charla_id: number) => api.post<{ sesion: Sesion }>(`${B}/sesion`, { charla_id }),
  responder: (sesion: number, b: { pregunta_id: number; texto: string; modo: 'texto' | 'voz'; segundos?: number }) => api.post<{ sesion: Sesion }>(`${B}/sesion/${sesion}/respuesta`, b),
  terminar: (sesion: number) => api.post<Simulador & { sesion: Sesion }>(`${B}/sesion/${sesion}/terminar`),
};
