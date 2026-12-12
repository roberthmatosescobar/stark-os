// Personalización (0.7): señales privadas de interés y orden de las destacadas de Inteligencia.
// Solo con sesión; las señales viven en tu base privada y nunca salen a Gemini ni a avisos.
import { useEffect, useState } from 'react';
import { api, ApiError } from './api';
import type { Articulo } from './noticias';

export type TipoSenal = 'ampliar' | 'guardar' | 'escuchar' | 'fuente' | 'jarvis';
export type Pesos = { temas: Record<string, number>; regiones: Record<string, number>; senales: number };

let sinSesion = false;
const enviadas = new Set<string>();

/** Registra una señal sin bloquear la interfaz. Sin sesión no hace nada. */
export function senal(articuloId: string, tipo: TipoSenal) {
  const clave = `${articuloId}:${tipo}`;
  if (sinSesion || enviadas.has(clave)) return;
  enviadas.add(clave);
  api.post('/api/private/senales', { articuloId, tipo }).catch((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) sinSesion = true;
  });
}

/** Al iniciar o cerrar sesión. */
export function reiniciarSenales() {
  sinSesion = false;
  enviadas.clear();
}

export const MIN_SENALES = 5;

export function usePesos() {
  const [pesos, setPesos] = useState<Pesos | null>(null);
  useEffect(() => {
    let vivo = true;
    api
      .get<Pesos>('/api/private/intereses')
      .then((p) => vivo && setPesos(p))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, []);
  return pesos;
}

/** Reordena manteniendo el criterio editorial como base y sumando la afinidad con tus temas. */
export function ordenarPorInteres(lista: Articulo[], pesos: Pesos | null): { lista: Articulo[]; personalizado: boolean } {
  if (!pesos || pesos.senales < MIN_SENALES || lista.length < 2) return { lista, personalizado: false };
  const totalT = Object.values(pesos.temas).reduce((s, x) => s + x, 0) || 1;
  const totalR = Object.values(pesos.regiones).reduce((s, x) => s + x, 0) || 1;
  const n = lista.length;
  const puntaje = (a: Articulo, i: number) => {
    const afinidadTemas = a.temas.reduce((s, t) => s + (pesos.temas[t] ?? 0), 0) / totalT;
    const afinidadRegion = (pesos.regiones[a.region] ?? 0) / totalR;
    return 1 - i / n + 0.6 * Math.min(1.5, afinidadTemas) + 0.3 * afinidadRegion;
  };
  const ordenada = lista
    .map((a, i) => ({ a, p: puntaje(a, i) }))
    .sort((x, y) => y.p - x.p)
    .map((x) => x.a);
  return { lista: ordenada, personalizado: ordenada.some((a, i) => a.id !== lista[i].id) };
}
