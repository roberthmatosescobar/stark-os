// Lectura sin conexión (0.7).
// - Lo público (última edición, radar, imágenes vistas) lo guarda el service worker.
// - Tus guardados solo se copian al iPhone si tú lo activas; se borran al cerrar sesión o si la sesión vence.
import { useEffect, useState } from 'react';
import type { Articulo } from './noticias';

const ACTIVO = 'stark:offline:activo';
const GUARDADOS = 'stark:offline:guardados';

function leer(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}
function escribir(clave: string, valor: string | null) {
  try {
    if (valor === null) localStorage.removeItem(clave);
    else localStorage.setItem(clave, valor);
  } catch {
    /* almacenamiento no disponible: se sigue sin copia */
  }
}

export const guardadosSinConexion = () => leer(ACTIVO) === '1';

export function activarGuardadosSinConexion(si: boolean) {
  escribir(ACTIVO, si ? '1' : null);
  if (!si) escribir(GUARDADOS, null);
}

export function copiarGuardados(articulos: Articulo[]) {
  if (guardadosSinConexion()) escribir(GUARDADOS, JSON.stringify({ copiado: new Date().toISOString(), articulos }));
}

export function copiaGuardados(): { copiado: string; articulos: Articulo[] } | null {
  const crudo = leer(GUARDADOS);
  if (!crudo) return null;
  try {
    return JSON.parse(crudo);
  } catch {
    return null;
  }
}

/** Al cerrar sesión o si la sesión venció: no queda nada privado en el teléfono. */
export function borrarCopiasPrivadas() {
  escribir(GUARDADOS, null);
}

export function useEnLinea() {
  const [enLinea, setEnLinea] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const si = () => setEnLinea(true);
    const no = () => setEnLinea(false);
    window.addEventListener('online', si);
    window.addEventListener('offline', no);
    return () => {
      window.removeEventListener('online', si);
      window.removeEventListener('offline', no);
    };
  }, []);
  return enLinea;
}
