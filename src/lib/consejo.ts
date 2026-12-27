// 0.59 OKR y Consejo de mentores: cliente del API privado.
import { api } from './api';
import type { Frente } from './captura';

export type Avance = { id: number; fecha: string; valor: number; confianza: number | null; nota: string | null };
export type Kr = { id: number; texto: string; inicio: number; meta: number; actual: number; unidad: string | null; progreso: number; avances: Avance[] };
export type Objetivo = {
  id: number;
  trimestre: string;
  titulo: string;
  por_que: string | null;
  frente: Frente | null;
  tipo: 'aspiracional' | 'comprometido';
  estado: 'activo' | 'cerrado';
  nota_cierre: string | null;
  krs: Kr[];
  nota: number;
  lectura: 'logrado' | 'avanza' | 'rezagado';
};
export type Okr = { trimestre: string; actual: string; objetivos: Objetivo[]; trimestres: string[]; guia: { fuente: string; reglas: string[] } };

export type Mentor = {
  slug: string;
  nombre: string;
  enfoque: string;
  marcos: { nombre: string; idea: string }[];
  fuentes: { id: string; titulo: string; anio: number | null }[];
  pregunta: string | null;
  activo: boolean;
  propio: boolean;
};
export type Lectura = { mentor: string; marco: string; lectura: string; pregunta: string; fuente: string };
export type Respuesta = { lecturas: Lectura[]; coinciden: string; difieren: string; siguiente_paso: string };
export type Sesion = { id: number; tipo: 'pregunta' | 'trimestral'; pregunta: string; respuesta: Respuesta | null; trimestre: string; creado: string };
export type Consejo = { mentores: Mentor[]; sesiones: Sesion[] };

const O = '/api/private/okr';
const C = '/api/private/consejo';
export const okrApi = {
  ver: (t?: string) => api.get<Okr>(t ? `${O}?trimestre=${encodeURIComponent(t)}` : O),
  crear: (b: { titulo: string; por_que?: string; frente?: string | null; tipo?: string; trimestre?: string }) => api.post<Okr>(O, b),
  editar: (id: number, b: Partial<Pick<Objetivo, 'titulo' | 'por_que' | 'frente' | 'tipo' | 'estado' | 'nota_cierre'>>) => api.request<Okr>(`${O}/${id}`, 'PATCH', b),
  borrar: (id: number) => api.del<Okr>(`${O}/${id}`),
  kr: (id: number, b: { texto: string; inicio: number; meta: number; unidad?: string }) => api.post<Okr>(`${O}/${id}/kr`, b),
  borrarKr: (id: number) => api.del<Okr>(`${O}/kr/${id}`),
  avance: (id: number, b: { valor: number; confianza?: number; nota?: string }) => api.post<Okr>(`${O}/kr/${id}/avance`, b),
};
export const consejoApi = {
  ver: () => api.get<Consejo>(C),
  preguntar: (pregunta: string, mentores?: string[]) => api.post<Consejo & { respuesta: Respuesta }>(`${C}/pregunta`, { pregunta, mentores }),
  trimestral: () => api.post<Consejo & { respuesta: Respuesta }>(`${C}/trimestral`),
  activo: (slug: string, activo: boolean) => api.request<Consejo>(`${C}/mentor/${slug}`, 'PATCH', { activo }),
  agregar: (b: { nombre: string; enfoque: string; marcos: { nombre: string; idea: string }[]; fuentes: { titulo: string; anio?: number | null }[]; pregunta?: string }) =>
    api.post<Consejo>(`${C}/mentor`, b),
};
