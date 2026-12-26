// EXPO · utilidades compartidas (validación de entradas y fechas de Lima).
export const hoyLima = (ms = Date.now()) => new Date(ms - 5 * 3600e3).toISOString().slice(0, 10);
export const iso = () => new Date().toISOString();
export const t = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : null);
export const fechaOk = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
export const entero = (v: unknown, max = 1e9) =>
  v === null || v === '' || v === undefined ? null : Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= max ? Number(v) : undefined;
export const de = <T extends readonly string[]>(lista: T, v: unknown): T[number] | null => ((lista as readonly unknown[]).includes(v) ? (v as T[number]) : null);
export const sumarDias = (f: string, n: number) => new Date(Date.parse(`${f}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const urlOk = (v: unknown) => {
  const u = t(v, 500);
  return u && /^https:\/\/[^\s]+$/.test(u) ? u : null;
};
export const diaSemana = (f: string) => new Date(`${f}T12:00:00Z`).getUTCDay(); // 0 domingo … 6 sábado

/** Lunes de la semana de una fecha (AAAA-MM-DD). */
export function lunesDe(f: string) {
  return sumarDias(f, -((diaSemana(f) + 6) % 7));
}

/** Último martes de cada uno de los próximos `n` meses (desde el mes de `f`), si no pasó. */
export function ultimosMartes(f: string, n: number) {
  const out: string[] = [];
  const [y, m] = f.split('-').map(Number);
  for (let i = 0; i < n; i++) {
    const ultimo = new Date(Date.UTC(y, m + i, 0, 12)).toISOString().slice(0, 10);
    const martes = sumarDias(ultimo, -((diaSemana(ultimo) + 5) % 7));
    if (martes >= f) out.push(martes);
  }
  return out;
}

/** Saca un objeto JSON de la respuesta de Gemini (aunque venga entre ``` o con texto alrededor). */
export function leerJson<T>(texto: string): T | null {
  const limpio = texto.replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
  for (const intento of [limpio, limpio.slice(limpio.indexOf('{'), limpio.lastIndexOf('}') + 1)]) {
    try {
      return JSON.parse(intento) as T;
    } catch {
      /* siguiente */
    }
  }
  return null;
}

/** Quita lo que delata a un texto de IA en la voz del autor: negritas, rayas largas, comillas tipográficas dobles raras. */
export const pulir = (s: string) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\s*—\s*/g, ', ').trim();
