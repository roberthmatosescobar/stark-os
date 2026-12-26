// Banco de ideas con destino (privado). Cada idea nace de una nota, un caso o de cero.
import { api, ApiError } from './api';

export type DestinoIdea = 'linkedin' | 'conferencia' | 'taller' | 'libro';
export type EstadoIdea = 'idea' | 'borrador' | 'publicada' | 'usada';

export const DESTINOS: { id: DestinoIdea; nombre: string }[] = [
  { id: 'linkedin', nombre: 'LinkedIn' },
  { id: 'conferencia', nombre: 'Conferencia' },
  { id: 'taller', nombre: 'Taller o clase' },
  { id: 'libro', nombre: 'Libro' },
];

export const ESTADOS: Record<EstadoIdea, string> = { idea: 'Idea', borrador: 'Borrador', publicada: 'Publicada', usada: 'Usada' };

export interface Idea {
  id: number;
  origen: { tipo: 'articulo' | 'caso' | 'libre'; id: string | null };
  titulo: string;
  url: string | null;
  medio: string | null;
  nota: string;
  destino: DestinoIdea;
  estado: EstadoIdea;
  borrador: string | null;
  enlace: string | null;
  creado: string;
  actualizado: string;
}

/** Guarda una nota o un caso como idea (por defecto para LinkedIn). Devuelve el aviso para mostrar. */
export async function guardarComoIdea(tipo: 'articulo' | 'caso', id: string): Promise<string> {
  try {
    const r = await api.post<{ creada: boolean }>('/api/private/ideas', { origen: { tipo, id }, destino: 'linkedin' });
    return r.creada ? 'Guardada en Mostrar › Banco de ideas.' : 'Ya estaba en Mis ideas.';
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return 'Entra con tu passkey para guardar ideas.';
    return e instanceof ApiError ? e.message : 'No se pudo guardar la idea.';
  }
}
