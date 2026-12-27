// 0.54 MARK: cliente del API privado de entrenamiento.
import { api } from './api';

export type Serie = { kg: string; n: string; ok: boolean };
export type EstadoMark = {
  hoy: string;
  ajustes: { lugar: 'casa' | 'sf'; series: 3 | 4; equipo: string; aviso?: boolean; aviso_hora?: string };
  rutina: unknown;
  rutina_invalida: boolean;
  log: Record<string, Record<string, Serie[]>>;
  pesos: [string, number][];
  sesiones: string[];
  racha: number;
};

const B = '/api/private/mark';
export const markApi = {
  estado: () => api.get<EstadoMark>(B),
  ajustes: (c: { lugar?: string; series?: number; aviso?: boolean; aviso_hora?: string }) => api.request<{ ok: true }>(`${B}/ajustes`, 'PUT', c),
  series: (fecha: string, ejercicio: number | string, series: Serie[]) => api.request<{ ok: true }>(`${B}/series`, 'PUT', { fecha, ejercicio: Number(ejercicio), series }),
  sesion: (c: { fecha: string; dia: string; lugar: string }) => api.post<{ ok: true; paso_marcado: boolean }>(`${B}/sesion`, c),
  peso: (kg: string) => api.post<{ ok: true }>(`${B}/peso`, { kg }),
};
