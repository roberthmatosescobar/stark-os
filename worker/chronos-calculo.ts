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

// ── Repaso espaciado (0.29) ──────────────────────────────────────────────────
// Variante sencilla de SM-2 con tres respuestas honestas. Lo que importa medir es el recuerdo sin ayuda.
export const RESULTADOS = ['sin_ayuda', 'con_duda', 'fallo'] as const;
export type Resultado = (typeof RESULTADOS)[number];
export const NOMBRE_RESULTADO: Record<Resultado, string> = { sin_ayuda: 'Lo sabía sin ayuda', con_duda: 'Dudé', fallo: 'No lo sabía' };
export const NUEVAS_POR_DIA = 10;
export const INTERVALO_MAX = 180;

export interface EstadoTarjeta {
  intervalo: number;
  facilidad: number;
  repeticiones: number;
  lapsos: number;
}

/** Próximo estado de una tarjeta según tu respuesta. `previo` nulo = tarjeta nueva. */
export function siguienteRepaso(previo: EstadoTarjeta | null, r: Resultado): EstadoTarjeta {
  const p = previo ?? { intervalo: 0, facilidad: 2.5, repeticiones: 0, lapsos: 0 };
  const tope = (n: number) => Math.min(INTERVALO_MAX, Math.max(1, Math.round(n)));
  if (r === 'fallo') return { intervalo: 1, facilidad: Math.max(1.3, +(p.facilidad - 0.2).toFixed(2)), repeticiones: 0, lapsos: p.lapsos + 1 };
  if (r === 'con_duda') {
    const intervalo = p.repeticiones === 0 ? 1 : tope(Math.max(p.intervalo + 1, p.intervalo * 1.2));
    return { intervalo, facilidad: Math.max(1.3, +(p.facilidad - 0.15).toFixed(2)), repeticiones: p.repeticiones + 1, lapsos: p.lapsos };
  }
  const intervalo = p.repeticiones === 0 ? 1 : p.repeticiones === 1 ? 3 : tope(p.intervalo * p.facilidad);
  return { intervalo, facilidad: Math.min(3, +(p.facilidad + 0.05).toFixed(2)), repeticiones: p.repeticiones + 1, lapsos: p.lapsos };
}

/** Suma días a una fecha AAAA-MM-DD. */
export function sumarDiasFecha(f: string, dias: number): string {
  return new Date(Date.parse(`${f}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);
}

/** Recuerdo sin ayuda en un periodo: aciertos sin ayuda / intentos. Sin intentos no hay porcentaje («Sin datos»). */
export function medirRecuerdo(intentos: { resultado: string }[]): { aciertos: number; intentos: number; porcentaje: number | null } {
  const n = intentos.length;
  const a = intentos.filter((i) => i.resultado === 'sin_ayuda').length;
  return { aciertos: a, intentos: n, porcentaje: n ? Math.floor((100 * a) / n) : null };
}

// ── Ritmo de lectura (0.30) ──────────────────────────────────────────────────
export const DIAS_ALERTA_RITMO = 7;
export const VENTANA_RITMO = 14;

/**
 * Ritmo de un libro en curso: páginas por día en los últimos 14 días (sin contar correcciones dos veces), días sin
 * avanzar y fecha estimada de término. Sin total de páginas o sin avance reciente no hay fecha: no se inventa.
 */
export function calcularRitmo(
  l: { pagina_actual: number; paginas_total: number | null; ultima_lectura: string | null; creado: string; porcentaje?: number | null },
  sesionesVentana: { ronda: number; desde: number; hasta: number; pct_desde?: number | null; pct_hasta?: number | null }[],
  hoy: string,
): { paginas_dia: number; pct_dia: number | null; dias_sin_leer: number; fecha_estimada: string | null; alerta: boolean } {
  const ref = fechaLimaDe(l.ultima_lectura ?? l.creado);
  const dias = Math.max(0, Math.round((Date.parse(`${hoy}T12:00:00Z`) - Date.parse(`${ref}T12:00:00Z`)) / 86_400_000));
  const avance = paginasAvanzadas(sesionesVentana);
  const porDia = avance / VENTANA_RITMO;
  const enDias = (n: number) => new Date(Date.parse(`${hoy}T12:00:00Z`) + Math.ceil(n) * 86_400_000).toISOString().slice(0, 10);
  let fecha: string | null = null;
  let pctDia: number | null = null;
  if (l.paginas_total && porDia > 0) {
    fecha = enDias(Math.max(0, l.paginas_total - l.pagina_actual) / porDia);
  } else if (!l.paginas_total) {
    // EPUB o PDF sin total de páginas: el ritmo se mide en porcentaje con lo que avanzaste en las sesiones de la ventana.
    const pct = sesionesVentana.reduce((a, s) => a + (s.pct_desde !== null && s.pct_desde !== undefined && s.pct_hasta !== null && s.pct_hasta !== undefined ? Math.max(0, s.pct_hasta - s.pct_desde) : 0), 0);
    if (pct > 0) {
      pctDia = Math.round((pct / VENTANA_RITMO) * 10) / 10;
      fecha = enDias(Math.max(0, 100 - (l.porcentaje ?? 0)) / (pct / VENTANA_RITMO));
    }
  }
  return { paginas_dia: Math.round(porDia * 10) / 10, pct_dia: pctDia, dias_sin_leer: dias, fecha_estimada: fecha, alerta: dias >= DIAS_ALERTA_RITMO };
}

// ── Metas y resumen semanal (0.31) ───────────────────────────────────────────
export interface Metas {
  horas_semana: number | null;
  libros_anio: number | null;
}
/** Metas válidas: horas por semana de 0,5 en 0,5 hasta 80; libros por año enteros hasta 500. Vacío = sin meta. */
export function validarMetas(b: { horas_semana?: unknown; libros_anio?: unknown }): Metas | string {
  const h = b.horas_semana === null || b.horas_semana === '' || b.horas_semana === undefined ? null : Number(b.horas_semana);
  const l = b.libros_anio === null || b.libros_anio === '' || b.libros_anio === undefined ? null : Number(b.libros_anio);
  if (h !== null && !(Number.isFinite(h) && h > 0 && h <= 80 && Number.isInteger(h * 2))) return 'Las horas por semana van de 0,5 a 80, de media hora en media hora.';
  if (l !== null && !(Number.isInteger(l) && l > 0 && l <= 500)) return 'Los libros por año deben ser un entero entre 1 y 500.';
  return { horas_semana: h, libros_anio: l };
}

/** Lunes (AAAA-MM-DD) de la semana de una fecha. */
export function lunesDe(fecha: string): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  const dia = (d.getUTCDay() + 6) % 7; // 0 = lunes
  return sumarDiasFecha(fecha, -dia);
}

export interface ResumenSemana {
  desde: string;
  hasta: string;
  paginas: number;
  minutos: number;
  meta_minutos: number | null;
  sesiones: number;
  dias: number;
  terminados: string[];
  recuerdo: { aciertos: number; intentos: number; porcentaje: number | null };
  aplicadas: number;
  casos_en_prueba: number;
  repasos_hoy: number;
}

/** Texto corto del resumen para el aviso del domingo. Solo datos registrados; lo que no hay se dice así. */
export function textoResumen(r: ResumenSemana): string {
  const horas = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `${m} min`);
  const l: string[] = [];
  l.push(
    r.sesiones
      ? `Leíste ${r.paginas} páginas en ${r.dias} ${r.dias === 1 ? 'día' : 'días'}${r.minutos ? ` (${horas(r.minutos)}${r.meta_minutos ? ` de ${horas(r.meta_minutos)} de meta` : ''})` : ''}.`
      : 'Esta semana no registraste lectura.',
  );
  if (r.terminados.length) l.push(`Terminaste: ${r.terminados.join(', ')}.`);
  l.push(r.recuerdo.intentos ? `Recuerdo sin ayuda: ${r.recuerdo.aciertos} de ${r.recuerdo.intentos} (${r.recuerdo.porcentaje} %).` : 'Sin repasos esta semana.');
  if (r.aplicadas || r.casos_en_prueba) l.push(`Aplicaciones verificadas: ${r.aplicadas}. Casos en prueba: ${r.casos_en_prueba}.`);
  if (r.repasos_hoy) l.push(`Hoy te tocan ${r.repasos_hoy} tarjetas.`);
  return l.join(' ');
}
