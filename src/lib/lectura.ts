// Cálculos de lectura compartidos por la ficha y el lector (sin dependencias pesadas).

export const CLAVE_VELOCIDAD = 'chronos-lector-velocidad';

/** Ubicación al estilo Kindle: una cada 150 caracteres (aproximada; el Kindle usa una unidad parecida). */
export const ubicacion = (caracteres: number) => Math.floor(caracteres / 150) + 1;

/** Minutos que faltan según tu velocidad medida (caracteres por minuto). Sin medición suficiente, null. */
export function minutosRestantes(caracteres: number, velocidad: { chars: number; ms: number }): number | null {
  if (velocidad.ms < 3 * 60_000 || velocidad.chars < 2000) return null;
  const porMin = velocidad.chars / (velocidad.ms / 60_000);
  return Math.max(1, Math.round(caracteres / porMin));
}
export const formatoMin = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);

/** Tu velocidad de lectura medida en el lector de este iPhone (caracteres y milisegundos de lectura activa). */
export function velocidadMedida(): { chars: number; ms: number } {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE_VELOCIDAD) ?? 'null');
    return v && Number.isFinite(v.chars) && Number.isFinite(v.ms) ? v : { chars: 0, ms: 0 };
  } catch {
    return { chars: 0, ms: 0 };
  }
}
