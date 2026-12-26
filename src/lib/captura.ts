// 0.55 Captura rápida, cierre del día y bitácora: cliente del API privado.
import { api } from './api';

export type Tipo = 'pendiente' | 'logro' | 'pregunta' | 'idea';
export type Frente = 'competencia' | 'prueba' | 'pensamiento' | 'presencia' | 'escenario' | 'red' | 'trayectoria';
export type Entrada = { id: number; texto: string; origen: string; tipo: Tipo; titulo: string; frente: Frente | null; cuando: string | null; creado: string };
export type Pregunta = { id: number; titulo: string; texto: string; frente: Frente | null; creado: string };
export type Bandeja = { pendientes: Entrada[]; preguntas: Pregunta[] };
export type Logro = { id: number; fecha: string; titulo: string; detalle: string | null; frente: Frente; prueba: string | null; origen: string };
export type Bitacora = { mes: string; logros: Logro[]; meses: { mes: string; n: number }[] };
export type Confirmacion = { tipo?: Tipo; titulo?: string; frente?: Frente | null; cuando?: string | null; prueba?: string; fecha?: string };

export const TIPOS: { id: Tipo; nombre: string }[] = [
  { id: 'pendiente', nombre: 'Pendiente' },
  { id: 'logro', nombre: 'Logro' },
  { id: 'pregunta', nombre: 'Pregunta' },
  { id: 'idea', nombre: 'Idea' },
];
export const FRENTES: { id: Frente; nombre: string }[] = [
  { id: 'competencia', nombre: 'Competencia' },
  { id: 'prueba', nombre: 'Prueba' },
  { id: 'pensamiento', nombre: 'Pensamiento propio' },
  { id: 'presencia', nombre: 'Presencia' },
  { id: 'escenario', nombre: 'Escenario y docencia' },
  { id: 'red', nombre: 'Red y validación' },
  { id: 'trayectoria', nombre: 'Trayectoria ejecutiva' },
];
export const nombreFrente = (f: Frente | null) => FRENTES.find((x) => x.id === f)?.nombre ?? 'Sin frente';
export const DESTINO: Record<Tipo, string> = { pendiente: 'ARC', logro: 'tu bitácora', pregunta: 'tus preguntas de gerentes', idea: 'tu banco de ideas' };

export const capturaApi = {
  bandeja: () => api.get<Bandeja>('/api/private/captura'),
  capturar: (texto: string, origen: 'app' | 'siri' = 'app') => api.post<Bandeja & { entrada: Entrada }>('/api/private/captura', { texto, origen }),
  confirmar: (id: number, c: Confirmacion) => api.post<Bandeja & { destino: string }>(`/api/private/captura/${id}/confirmar`, c),
  descartar: (id: number) => api.post<Bandeja>(`/api/private/captura/${id}/descartar`),
  cierre: (texto: string) => api.post<Bandeja & { nuevas: number[] }>('/api/private/cierre', { texto }),
  bitacora: (mes?: string) => api.get<Bitacora>(`/api/private/bitacora${mes ? `?mes=${mes}` : ''}`),
  agregarLogro: (l: { titulo: string; frente: Frente; fecha?: string; prueba?: string; detalle?: string }) => api.post<Bitacora>('/api/private/bitacora', l),
  borrarLogro: (id: number) => api.del<Bitacora>(`/api/private/bitacora/${id}`),
};
