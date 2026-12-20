// Chronos (0.28) · reglas puras de lectura: avance, estados, páginas leídas, búsqueda y duplicados.
// Compartido por el Worker, la app y las pruebas. Sin estimaciones: si falta un dato, se devuelve null.

export const AREAS = ['personal', 'estudios', 'corpcaene', 'caeneeducacion', 'ele'] as const;
export type Area = (typeof AREAS)[number];
export const ESTADOS = ['pendiente', 'leyendo', 'terminado', 'pausa', 'abandonado'] as const;
export type EstadoLibro = (typeof ESTADOS)[number];
export const FORMATOS = ['fisico', 'kindle', 'pdf', 'epub', 'audio', 'otro'] as const;
export type Formato = (typeof FORMATOS)[number];
export const TIPOS_NOTA = ['nota', 'idea', 'cita', 'aplicacion', 'pregunta'] as const;
export type TipoNota = (typeof TIPOS_NOTA)[number];

export const NOMBRE_ESTADO: Record<EstadoLibro, string> = {
  pendiente: 'Por leer', leyendo: 'Leyendo', terminado: 'Terminado', pausa: 'En pausa', abandonado: 'Abandonado',
};
export const NOMBRE_FORMATO: Record<Formato, string> = { fisico: 'Físico', kindle: 'Kindle', pdf: 'PDF', epub: 'EPUB', audio: 'Audiolibro', otro: 'Otro' };
export const NOMBRE_TIPO_NOTA: Record<TipoNota, string> = { nota: 'Nota', idea: 'Idea principal', cita: 'Cita', aplicacion: 'Aplicación', pregunta: 'Pregunta' };

export const MAX_PAGINAS = 20_000;

/** Total de páginas válido: entero positivo, o null si no se conoce. */
export function validarTotal(v: unknown): number | null | 'invalido' {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n <= MAX_PAGINAS ? n : 'invalido';
}

/** Página actual válida para ese ejemplar: entero, 0 ≤ p ≤ total (sin total: hasta el máximo). */
export function validarPagina(v: unknown, total: number | null): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) return null;
  return n <= (total ?? MAX_PAGINAS) ? n : null;
}

/** Piso de 100 × actual / total. Sin total no hay porcentaje. */
export function porcentaje(actual: number, total: number | null): number | null {
  if (!total || total <= 0) return null;
  return Math.floor((100 * Math.min(Math.max(actual, 0), total)) / total);
}

/** Estado que corresponde a la página, salvo que el lector haya pausado o abandonado. */
export function estadoPorPagina(actual: number, total: number | null, previo: EstadoLibro): EstadoLibro {
  if (previo === 'pausa' || previo === 'abandonado') return previo;
  if (total && actual >= total) return 'terminado';
  if (actual > 0) return 'leyendo';
  return previo === 'terminado' && !total ? 'terminado' : 'pendiente';
}

/**
 * Páginas leídas: por cada lectura (ronda), la página más alta alcanzada. Corregir una página hacia atrás no resta
 * ni duplica; una relectura es otra ronda.
 */
export function paginasLeidas(sesiones: { ronda: number; hasta: number }[]): number {
  const maximo = new Map<number, number>();
  for (const s of sesiones) maximo.set(s.ronda, Math.max(maximo.get(s.ronda) ?? 0, s.hasta));
  let t = 0;
  for (const v of maximo.values()) t += v;
  return t;
}

/** Páginas avanzadas en un conjunto de sesiones (para la semana), sin contar correcciones hacia atrás dos veces. */
export function paginasAvanzadas(sesiones: { ronda: number; desde: number; hasta: number }[]): number {
  // Por ronda: lo nuevo leído es lo que supera la página más alta alcanzada antes de esa sesión.
  const porRonda = new Map<number, { desde: number; hasta: number }[]>();
  for (const s of sesiones) porRonda.set(s.ronda, [...(porRonda.get(s.ronda) ?? []), s]);
  let t = 0;
  for (const lista of porRonda.values()) {
    let tope = Math.min(...lista.map((s) => s.desde));
    for (const s of lista) {
      if (s.hasta > tope) ((t += s.hasta - tope), (tope = s.hasta));
    }
  }
  return t;
}

/** Texto comparable: sin tildes, sin mayúsculas y con espacios simples («publico» encuentra «público»). */
export function normalizar(s: string | null | undefined): string {
  return (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** ISBN sin guiones ni espacios; solo 10 o 13 caracteres válidos. */
export function limpiarIsbn(v: string | null | undefined): string | null {
  const s = (v ?? '').replace(/[\s-]/g, '').toUpperCase();
  if (/^\d{13}$/.test(s) || /^\d{9}[\dX]$/.test(s)) return s;
  return null;
}

/** Claves con las que dos registros se consideran el mismo ejemplar. */
export function clavesDuplicado(l: { isbn?: string | null; titulo: string; autor: string; edicion?: string | null }): string[] {
  const claves = [`t:${normalizar(l.titulo)}|${normalizar(l.autor)}|${normalizar(l.edicion)}`];
  const isbn = limpiarIsbn(l.isbn);
  if (isbn) claves.unshift(`i:${isbn}`);
  return claves;
}

export function coincideBusqueda(q: string, l: { titulo: string; autor: string; isbn?: string | null; etiquetas?: string[] }): boolean {
  const n = normalizar(q);
  if (!n) return true;
  const isbn = limpiarIsbn(q.replace(/[^\dxX]/g, ''));
  if (isbn && limpiarIsbn(l.isbn) === isbn) return true;
  const texto = normalizar([l.titulo, l.autor, l.isbn ?? '', ...(l.etiquetas ?? [])].join(' '));
  return n.split(' ').every((p) => texto.includes(p));
}

/** Fecha (AAAA-MM-DD) en Lima de un instante UTC. */
export function fechaLimaDe(isoUtc: string): string {
  return new Date(Date.parse(isoUtc) - 5 * 3_600_000).toISOString().slice(0, 10);
}
