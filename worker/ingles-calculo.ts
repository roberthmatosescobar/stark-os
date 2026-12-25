// Stark English Academy · cálculos (0.24). Funciones puras: el Worker, la app y las pruebas usan exactamente las mismas.
// Fechas de calendario en hora de Lima (UTC−5, sin horario de verano). Ninguna cifra se estima: lo que no se midió
// queda como «sin evaluar» (null), nunca como cero.

export const ZONA = 'America/Lima';
const DIA_MS = 86_400_000;

/** Fecha de calendario de Lima (YYYY-MM-DD) para un instante. */
export const fechaLima = (ms: number = Date.now()) => new Date(ms - 5 * 3_600_000).toISOString().slice(0, 10);
export const sumarDias = (f: string, n: number) => new Date(Date.parse(`${f}T00:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);
export const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DIA_MS);
export const esFecha = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

// ── Repaso espaciado ────────────────────────────────────────────────────────────
/** Al aprender: +1 día; después 3, 7, 14, 30, 60 y 90 días desde el último acierto autónomo. */
export const INTERVALOS = [1, 3, 7, 14, 30, 60, 90] as const;

export interface EstadoRepaso {
  paso: number; // índice en INTERVALOS del intervalo que se aplicó la última vez
  vence: string; // YYYY-MM-DD (Lima)
}

/**
 * Próximo repaso tras responder.
 * - Acierto autónomo (sin pista ni solución): sube un paso.
 * - Fallo o ayuda: vuelve a +1 día y se practica otra vez hoy (`otraVezHoy`).
 * Si el repaso aún no vencía (se adelantó), un acierto no sube el paso: así no se salta intervalos.
 */
export function siguienteRepaso(prev: EstadoRepaso | null, hoy: string, resultado: 'autonomo' | 'ayuda' | 'fallo'): EstadoRepaso & { otraVezHoy: boolean } {
  if (resultado !== 'autonomo') return { paso: 0, vence: sumarDias(hoy, INTERVALOS[0]), otraVezHoy: true };
  if (!prev) return { paso: 0, vence: sumarDias(hoy, INTERVALOS[0]), otraVezHoy: false };
  const adelantado = prev.vence > hoy;
  const paso = adelantado ? prev.paso : Math.min(prev.paso + 1, INTERVALOS.length - 1);
  return { paso, vence: sumarDias(hoy, INTERVALOS[paso]), otraVezHoy: false };
}

/** Hasta 15 expresiones nuevas al día; si hay muchos repasos vencidos, se presentan menos nuevas. */
export function nuevasPermitidas(vencidos: number, maximo = 15): number {
  if (vencidos >= 40) return 0;
  if (vencidos >= 20) return Math.min(maximo, 5);
  return maximo;
}

// ── Banco de errores ────────────────────────────────────────────────────────────
export interface EstadoError {
  aciertos: string[]; // fechas (Lima) de aciertos autónomos, sin repetir día
  cerrado: boolean;
  recurrencia: number;
  siguiente: string;
}

/** Regla configurable: un error se cierra tras N aciertos autónomos en días distintos; si reincide, se reabre. */
export function actualizarError(e: EstadoError, hoy: string, resultado: 'autonomo' | 'ayuda' | 'fallo', necesarios = 2): EstadoError {
  if (resultado === 'fallo') return { aciertos: [], cerrado: false, recurrencia: e.recurrencia + 1, siguiente: sumarDias(hoy, 1) };
  if (resultado === 'ayuda') return { ...e, cerrado: false, siguiente: sumarDias(hoy, 1) };
  const aciertos = e.aciertos.includes(hoy) ? e.aciertos : [...e.aciertos, hoy];
  const cerrado = aciertos.length >= necesarios;
  return { aciertos, cerrado, recurrencia: e.recurrencia, siguiente: cerrado ? e.siguiente : sumarDias(hoy, 1) };
}

// ── Nota interna ────────────────────────────────────────────────────────────────
export const PESOS = {
  listening: 0.2,
  speaking: 0.2,
  grammar: 0.12,
  writing: 0.12,
  reading: 0.1,
  vocabulary: 0.08,
  pronunciation: 0.08,
  public_speaking: 0.08,
} as const;
export type Habilidad = keyof typeof PESOS;
/** Los pesos del documento maestro suman 0,98, no 1: se divide entre su suma para que 100 en todo sea 100 %. */
export const SUMA_PESOS = Object.values(PESOS).reduce((a, p) => a + p, 0);
export const HABILIDADES = Object.keys(PESOS) as Habilidad[];

/**
 * Porcentaje interno ponderado (0–100). Si falta alguna competencia, no hay porcentaje: se lista como pendiente.
 * Los pesos se normalizan por su suma (0,98 en el documento maestro).
 * El equivalente /20 es el porcentaje entre 5, sin redondear hacia arriba.
 */
export function notaInterna(valores: Partial<Record<Habilidad, number | null>>) {
  const pendientes = HABILIDADES.filter((h) => valores[h] === null || valores[h] === undefined);
  if (pendientes.length) return { porcentaje: null, sobre20: null, pendientes };
  for (const h of HABILIDADES) {
    const v = valores[h] as number;
    if (!(v >= 0 && v <= 100)) throw new RangeError(`${h} fuera de 0–100`);
  }
  const porcentaje = HABILIDADES.reduce((a, h) => a + (valores[h] as number) * PESOS[h], 0) / SUMA_PESOS;
  // Se trunca a dos decimales: nunca se redondea hacia arriba para aprobar.
  const p = Math.floor(porcentaje * 100 + 1e-9) / 100;
  return { porcentaje: p, sobre20: Math.floor((p / 5) * 100 + 1e-9) / 100, pendientes: [] as Habilidad[] };
}

/**
 * Dominio de un nivel: ≥90 total y ≥85 en cada habilidad en las dos pruebas independientes, proyecto aprobado,
 * errores críticos resueltos y retención satisfactoria. Sin retención verificada queda «provisional».
 */
export function dominioDeNivel(d: {
  pruebas: Partial<Record<Habilidad, number | null>>[];
  proyectoAprobado: boolean | null;
  erroresCriticosAbiertos: number;
  retencion: 'satisfactoria' | 'insuficiente' | null;
}): { estado: 'sin_evaluar' | 'no_alcanzado' | 'provisional' | 'alcanzado'; motivos: string[] } {
  const motivos: string[] = [];
  if (d.pruebas.length < 2) return { estado: 'sin_evaluar', motivos: ['Faltan las dos pruebas independientes.'] };
  for (const [i, p] of d.pruebas.slice(0, 2).entries()) {
    const n = notaInterna(p);
    if (n.porcentaje === null) return { estado: 'sin_evaluar', motivos: [`Prueba ${i + 1}: faltan ${n.pendientes.join(', ')}.`] };
    if (n.porcentaje < 90) motivos.push(`Prueba ${i + 1}: ${n.porcentaje} de 90 necesarios.`);
    for (const h of HABILIDADES) if ((p[h] as number) < 85) motivos.push(`Prueba ${i + 1}: ${h} en ${p[h]}, por debajo de 85.`);
  }
  if (d.proyectoAprobado === null) motivos.push('Proyecto sin evaluar.');
  else if (!d.proyectoAprobado) motivos.push('Proyecto no aprobado.');
  if (d.erroresCriticosAbiertos > 0) motivos.push(`${d.erroresCriticosAbiertos} errores críticos sin resolver.`);
  if (motivos.length) return { estado: 'no_alcanzado', motivos };
  if (d.retencion === 'insuficiente') return { estado: 'no_alcanzado', motivos: ['Retención insuficiente a 14 o 30 días.'] };
  if (d.retencion === null) return { estado: 'provisional', motivos: ['Falta verificar la retención a 14 y 30 días.'] };
  return { estado: 'alcanzado', motivos: [] };
}

/** Rúbrica 0–4 por criterio, normalizada: suma / (4 × criterios) × 100. Un criterio sin evaluar deja la rúbrica sin nota. */
export function rubrica(criterios: (number | null)[]): number | null {
  if (!criterios.length || criterios.some((c) => c === null)) return null;
  if (criterios.some((c) => !Number.isInteger(c) || (c as number) < 0 || (c as number) > 4)) throw new RangeError('Cada criterio va de 0 a 4');
  return Math.round(((criterios as number[]).reduce((a, c) => a + c, 0) / (criterios.length * 4)) * 10_000) / 100;
}

// ── Tiempo efectivo ─────────────────────────────────────────────────────────────
export interface Intervalo {
  inicio: number; // ms UTC
  fin: number;
}
/** Suma intervalos sin contar dos veces el tiempo que se solapa (dos pestañas, un reenvío). */
export function tiempoEfectivo(intervalos: Intervalo[]): number {
  const v = intervalos.filter((i) => i.fin > i.inicio).sort((a, b) => a.inicio - b.inicio);
  let total = 0;
  let ini = -1;
  let fin = -1;
  for (const i of v) {
    if (i.inicio > fin) {
      if (fin > ini) total += fin - ini;
      ini = i.inicio;
      fin = i.fin;
    } else fin = Math.max(fin, i.fin);
  }
  if (fin > ini) total += fin - ini;
  return total;
}

// ── Plan de 26 semanas ──────────────────────────────────────────────────────────
/** Minutos por bloque según el día (0 domingo … 6 sábado): académico, escucha, comunicación. */
export function planDelDia(f: string): [number, number, number] {
  const dow = new Date(`${f}T00:00:00Z`).getUTCDay();
  if (dow === 6) return [120, 60, 60];
  if (dow === 0) return [60, 30, 60]; // domingo de repaso: la escucha es el simulacro de la semana
  return [90, 30, 60];
}

export const PLAN = {
  inicio: '2026-12-28', // reinicio de las tres academias decidido por Roberth el 24 dic. 2026 (antes: 21 dic.)
  metaEnglishIV: '2027-06-14', // referencia del bloque Express: sujeta a matrícula y horario
  horasSemana: 21.5, // 5 × 180 min + sábado 240 + domingo 150
  inmersionSemana: 7,
};

/** Semanas, horas planificadas y de inmersión entre el inicio y el día anterior a la meta (inclusive). */
export function resumenPlan(inicio = PLAN.inicio, meta = PLAN.metaEnglishIV) {
  const dias = diasEntre(inicio, meta);
  let minutos = 0;
  for (let i = 0; i < dias; i++) minutos += planDelDia(sumarDias(inicio, i)).reduce((a, m) => a + m, 0);
  return { dias, semanas: Math.floor(dias / 7), horas: minutos / 60, inmersion: Math.floor(dias / 7) * PLAN.inmersionSemana };
}

/** Exposición al inglés y producción oral objetivo por nivel. */
export const EXPOSICION = { A1: 30, A2: 50, B1: 75, B2: 90, C1: 100 } as const;
export const PRODUCCION_ORAL_MIN = { A1: 30, A2: 40, B1: 50, B2: 60, C1: 75 } as const;

/** Días de muestras comparables de voz desde el día 1. */
export const MUESTRAS_DIAS = [1, 7, 15, 30, 45, 60, 90, 120, 150, 180, 270, 365] as const;

// ── Corrección de respuestas escritas ───────────────────────────────────────────
/**
 * Ortografía de EE. UU. → británica: USIL enseña inglés británico, pero el transcriptor y el teclado suelen escribir
 * en estadounidense. Ambas se aceptan como la misma respuesta.
 */
const US_A_GB: [RegExp, string][] = [
  [/\bcolor(s|ed|ful)?\b/g, 'colour$1'],
  [/\bfavorite(s)?\b/g, 'favourite$1'],
  [/\bneighbor(s|hood)?\b/g, 'neighbour$1'],
  [/\bcenter(s)?\b/g, 'centre$1'],
  [/\btheater(s)?\b/g, 'theatre$1'],
  [/\borganiz(e|es|ed|ing|ation|ations)\b/g, 'organis$1'],
  [/\brealiz(e|es|ed|ing)\b/g, 'realis$1'],
  [/\bapologiz(e|es|ed|ing)\b/g, 'apologis$1'],
  [/\btraveling\b/g, 'travelling'],
  [/\btraveled\b/g, 'travelled'],
  [/\bmom\b/g, 'mum'],
  [/\bprogram(s)?\b/g, 'programme$1'],
];

/** Normaliza para comparar: minúsculas, sin tildes, apóstrofos tipográficos y signos; I'm ≡ I am; color ≡ colour. */
export function normalizar(t: string): string {
  let n = t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`´]/g, "'")
    .replace(/\bi'm\b/g, 'i am')
    .replace(/\byou're\b/g, 'you are')
    .replace(/\bwhat's\b/g, 'what is')
    .replace(/\bit's\b/g, 'it is')
    .replace(/\b(he|she|that|where|who)'s\b/g, '$1 is')
    .replace(/\b(we|they)'re\b/g, '$1 are')
    .replace(/\bisn't\b/g, 'is not')
    .replace(/\baren't\b/g, 'are not')
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  for (const [re, gb] of US_A_GB) n = n.replace(re, gb);
  return n;
}
export const mismaRespuesta = (a: string, b: string) => normalizar(a) === normalizar(b);

/** Palabras clave que faltan en un texto (escritura o transcripción). */
export function faltantes(texto: string, claves: string[]): string[] {
  const t = ` ${normalizar(texto)} `;
  return claves.filter((k) => !t.includes(` ${normalizar(k)} `));
}

// ── Cuatro tipos de práctica (Nation, 2007) ─────────────────────────────────────
/** input = escuchar/leer por el significado; output = hablar/escribir para comunicar; lengua = estudio deliberado; fluidez. */
export const TIPOS_PRACTICA = ['input', 'output', 'lengua', 'fluidez'] as const;
export type TipoPractica = (typeof TIPOS_PRACTICA)[number];
export const NOMBRE_TIPO: Record<TipoPractica, string> = {
  input: 'Escuchar y leer',
  output: 'Hablar y escribir',
  lengua: 'Gramática y vocabulario',
  fluidez: 'Fluidez',
};

/** Reparto real del tiempo y el tipo que más se aleja por debajo del 25 %. Sin tiempo medido no hay reparto. */
export function balanceTipos(ms: Partial<Record<TipoPractica, number>>) {
  const total = TIPOS_PRACTICA.reduce((a, t) => a + (ms[t] ?? 0), 0);
  if (!total) return { total: 0, partes: null, falta: null as TipoPractica | null };
  const partes = Object.fromEntries(TIPOS_PRACTICA.map((t) => [t, Math.round(((ms[t] ?? 0) / total) * 1000) / 10])) as Record<TipoPractica, number>;
  const menor = TIPOS_PRACTICA.reduce((a, t) => (partes[t] < partes[a] ? t : a), TIPOS_PRACTICA[0]);
  return { total, partes, falta: partes[menor] < 20 ? menor : null };
}

// ── Fluidez 4-3-2 ───────────────────────────────────────────────────────────────
export const RONDAS_432 = [240, 180, 120] as const; // segundos
/** Palabras por minuto de cada ronda (con transcripción) y cambio de la primera a la última. */
export function progreso432(rondas: { palabras: number | null; habla_ms: number }[]) {
  const ppm = rondas.map((r) => (r.palabras === null || r.habla_ms < 5000 ? null : Math.round((r.palabras / (r.habla_ms / 60_000)) * 10) / 10));
  const a = ppm[0];
  const z = ppm[ppm.length - 1];
  return { ppm, cambio: a !== null && z !== null && ppm.length > 1 ? Math.round((z - a) * 10) / 10 : null };
}

// ── Proyección de horas (Cambridge English, horas guiadas acumuladas desde cero) ──
export const HORAS_MCER = {
  fuente: 'Cambridge English, «Guided learning hours» (guía orientativa, no garantía)',
  A1: [90, 100],
  A2: [180, 200],
  B1: [350, 400],
  B2: [500, 600],
  C1: [700, 800],
  C2: [1000, 1200],
} as const;
export type Nivel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export const NIVELES: Nivel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/** Semanas que faltan para el inicio y el fin del rango de un nivel al ritmo dado. No es una predicción de dominio. */
export function semanasHasta(nivel: Nivel, horasHechas: number, horasSemana = PLAN.horasSemana) {
  const [min, max] = HORAS_MCER[nivel];
  return {
    desde: Math.max(0, Math.ceil((min - horasHechas) / horasSemana)),
    hasta: Math.max(0, Math.ceil((max - horasHechas) / horasSemana)),
  };
}
