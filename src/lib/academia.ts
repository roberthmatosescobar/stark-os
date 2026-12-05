// Ruta de la Academia (pública, viaja con la app y funciona sin conexión) y progreso (privado, con passkey).
import { useCallback, useEffect, useState } from 'react';
import ruta from '../data/academia-ruta.json';
import { api, ApiError } from './api';

export interface Leccion {
  id: string;
  titulo: string;
  tipo: string;
  url: string;
  fuente: string;
  idioma: string;
  porque: string;
  verificado?: string;
}
export interface Ejercicio {
  id: string;
  titulo: string;
  herramienta: string;
  pasos: string[];
  entregable: string;
  criterios: string[];
}
export interface Semana {
  n: number;
  titulo: string;
  rutas: string[];
  objetivo: string;
  lecciones: Leccion[];
  ejercicio: Ejercicio;
}

export const RUTA = ruta as { titulo: string; nota: string; semanas: Semana[] };

export const NOMBRE_RUTA: Record<string, string> = {
  negocios: 'Negocios',
  automatizacion: 'Automatización',
  producto: 'Producto',
  tecnico: 'Técnico',
};

export const TIPO: Record<string, string> = {
  video: 'Video',
  curso: 'Curso',
  guia: 'Guía',
  articulo: 'Artículo',
  repositorio: 'Repositorio',
  informe: 'Informe',
  herramienta: 'Herramienta',
};

export const itemsDe = (s: Semana) => [...s.lecciones.map((l) => l.id), s.ejercicio.id];
export const TOTAL_ITEMS = RUTA.semanas.reduce((t, s) => t + itemsDe(s).length, 0);

type Progreso = Record<string, { hecho: boolean; nota: string; actualizado: string }>;

export function useProgreso() {
  const [progreso, setProgreso] = useState<Progreso>({});
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');

  useEffect(() => {
    api
      .get<{ progreso: Progreso }>('/api/private/academia')
      .then((d) => {
        setProgreso(d.progreso);
        setEstado('ok');
      })
      .catch((e: unknown) => setEstado(e instanceof ApiError && e.status === 401 ? 'sin_sesion' : 'error'));
  }, []);

  const guardar = useCallback(async (id: string, cambio: { hecho?: boolean; nota?: string }) => {
    setProgreso((p) => ({ ...p, [id]: { hecho: p[id]?.hecho ?? false, nota: p[id]?.nota ?? '', actualizado: new Date().toISOString(), ...cambio } }));
    await api.request(`/api/private/academia/${id}`, 'PUT', cambio);
  }, []);

  const hechos = (ids: string[]) => ids.filter((id) => progreso[id]?.hecho).length;
  return { progreso, estado, guardar, hechos };
}
