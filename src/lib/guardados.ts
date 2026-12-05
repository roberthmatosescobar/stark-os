// Notas guardadas (privadas). Un solo almacén en memoria compartido por todas las tarjetas.
import { useEffect, useState } from 'react';
import { api, ApiError } from './api';

type Estado = { cargado: boolean; sesion: boolean; ids: Set<string> };
let estado: Estado = { cargado: false, sesion: false, ids: new Set() };
let pendiente: Promise<void> | null = null;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

function cargar() {
  if (estado.cargado) return Promise.resolve();
  pendiente ??= api
    .get<{ ids: string[] }>('/api/private/guardados')
    .then((d) => {
      estado = { cargado: true, sesion: true, ids: new Set(d.ids) };
    })
    .catch(() => {
      estado = { cargado: true, sesion: false, ids: new Set() };
    })
    .finally(() => {
      pendiente = null;
      avisar();
    });
  return pendiente;
}

/** Olvida el estado (al iniciar o cerrar sesión). */
export function reiniciarGuardados() {
  estado = { cargado: false, sesion: false, ids: new Set() };
  avisar();
}

export function useGuardado(id: string) {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const f = () => setVersion((v) => v + 1);
    oyentes.add(f);
    return () => {
      oyentes.delete(f);
    };
  }, []);

  const guardado = estado.ids.has(id);

  async function alternar(): Promise<string> {
    await cargar();
    if (!estado.sesion) return 'Entra con tu passkey (en Perfil) para guardar notas.';
    const quitar = estado.ids.has(id);
    try {
      if (quitar) await api.del(`/api/private/guardados/${id}`);
      else await api.put(`/api/private/guardados/${id}`);
      if (quitar) estado.ids.delete(id);
      else estado.ids.add(id);
      avisar();
      return quitar ? 'Quitada de Guardados.' : 'Guardada. Está en Mis guardados (el marcador de arriba).';
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        estado.sesion = false;
        return 'Tu sesión venció: entra de nuevo en Perfil.';
      }
      return e instanceof ApiError ? e.message : 'No se pudo guardar.';
    }
  }

  return { guardado, alternar, precargar: cargar };
}
