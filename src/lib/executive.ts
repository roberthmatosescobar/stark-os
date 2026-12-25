// STARK Executive Academy: tipos, API, malla curricular y utilidades del Aula.
// La malla (títulos y meses) es pública y genérica. El contenido de cada clase vive solo en la base privada.
import { api } from './api';

export interface ClaseResumen {
  id: string;
  version: string;
  titulo: string;
  semana: number | null;
  duracion: number;
  bytes: number;
  importado: string;
}
export interface ClaseCompleta extends ClaseResumen {
  markdown: string;
}
export interface Resumen {
  clases: ClaseResumen[];
  progreso: Record<string, Record<string, string>>;
  estudio: Record<string, { pomodoros: number; minutos: number }>;
  hoy: number;
  /** Minutos de hoy por programa ({ SEA: 95, SAI: 120 }). */
  hoy_por_programa?: Record<string, number>;
  sync: { estado: 'sin_token' | 'ok' | 'error'; revisados: number; cargados: string[]; errores: { archivo: string; motivo: string }[]; momento: string } | null;
  sync_configurado: boolean;
}
export interface VistaImportacion {
  id: string;
  version: string;
  titulo: string;
  semana: number | null;
  duracion: number;
  agenda: { unidad: string; minutos: number }[];
  secciones: string[];
  advertencias: string[];
}

const base = '/api/private/executive';
export const executiveApi = {
  resumen: () => api.get<Resumen>(base),
  clase: (id: string) =>
    api.get<{ clase: ClaseCompleta; progreso: Record<string, string>; notas: { seccion: string; texto: string; actualizado: string }[]; estudio: { pomodoros: number; minutos: number } }>(
      `${base}/clase/${id}`,
    ),
  vistaPrevia: (markdown: string) =>
    api.post<{ vista: VistaImportacion; conflicto: 'misma_version' | 'otra_version' | null; versiones: string[] }>(`${base}/importar`, { markdown }),
  importar: (markdown: string, reemplazar = false) => api.post<{ vista: VistaImportacion; importado: string }>(`${base}/importar`, { markdown, confirmar: true, reemplazar }),
  sincronizar: () => api.post<{ sync: unknown }>(`${base}/sincronizar`, {}),
  progreso: (id: string, clave: string, valor: string | null) => api.request<{ ok: true }>(`${base}/clase/${id}/progreso`, 'PUT', { clave, valor }),
  nota: (id: string, seccion: string, texto: string) => api.request<{ ok: true }>(`${base}/clase/${id}/nota`, 'PUT', { seccion, texto }),
};

// ── Malla curricular (documento maestro v1.0, sección 5; editable) ────────────
export const MALLA: { mes: number; especializacion: string; hito: string }[] = [
  { mes: 1, especializacion: 'Founder Communication & Boardroom Foundations', hito: 'Intervención ejecutiva de cinco minutos' },
  { mes: 2, especializacion: 'Voice, Body Language & Executive Presence', hito: 'Presentación audible y natural' },
  { mes: 3, especializacion: 'Structured Thinking, Eloquence & Impromptu Speaking', hito: 'Preguntas difíciles sin guion' },
  { mes: 4, especializacion: 'Founder-Led Sales & B2B Consultative Selling', hito: 'Pitch a un cliente potencial' },
  { mes: 5, especializacion: 'Strategic Negotiation & Deal Making', hito: 'Negociación documentada' },
  { mes: 6, especializacion: 'Legal Reasoning, Rhetoric & Argumentation', hito: 'Defensa argumentativa' },
  { mes: 7, especializacion: 'Leadership & Executive Communication', hito: 'Dirección de reunión estratégica' },
  { mes: 8, especializacion: 'Storytelling & Advanced Public Speaking', hito: 'Conferencia de 15 minutos' },
  { mes: 9, especializacion: 'Diplomacy, Protocol & Strategic Networking', hito: 'Representación institucional' },
  { mes: 10, especializacion: 'Business Development & Value Creation', hito: 'Propuesta de nuevo negocio' },
  { mes: 11, especializacion: 'Academic Communication, AI & International Business English', hito: 'Masterclass especializada' },
  { mes: 12, especializacion: 'International Speaker & Personal Brand', hito: 'Conferencia y portafolio' },
];

export const SEMANA_1: { id: string; titulo: string; nota?: string }[] = [
  { id: 'SEA-001', titulo: 'Founder Communication & Strategic Authority' },
  { id: 'SEA-002', titulo: 'Biomecánica, respiración y presencia corporal' },
  { id: 'SEA-003', titulo: 'Ciencia de la voz, resonancia y proyección' },
  { id: 'SEA-004', titulo: 'Dicción, articulación, prosodia, cadencia y pausas' },
  { id: 'SEA-005', titulo: 'Pensamiento estructurado, elocuencia e improvisación' },
  { id: 'SEA-006', titulo: 'Autoridad, naturalidad y comunicación interpersonal' },
  { id: 'SEA-007', titulo: 'Consolidación, recuperación activa y descanso vocal', nota: 'Jornada ligera' },
  { id: 'SEA-008', titulo: 'Primera evaluación integral', nota: 'Después de la semana introductoria' },
];

// ── Programas (0.19): la Executive Academy (SEA) y la STARK Academy de IA (SAI) comparten el Aula ──
export interface Bloque {
  n: number;
  /** «Mes 1» o «14–27 dic». */
  etiqueta: string;
  titulo: string;
  detalle?: string;
}
export interface Programa {
  id: 'SEA' | 'SAI';
  nombre: string;
  titulo: string;
  descripcion: string;
  /** Ruta del centro de control; el Aula y el laboratorio cuelgan de ella. */
  base: string;
  color: string;
  semana1: { id: string; titulo: string; nota?: string }[];
  textoSemana1: string;
  malla: Bloque[];
  tituloMalla: string;
  notaMalla: string;
  laboratorio: { ruta: string; titulo: string; descripcion: string };
}

export const SEMANA_1_IA: { id: string; titulo: string; nota?: string }[] = [
  { id: 'SAI-001', titulo: 'Diagnóstico y línea base de 8 competencias', nota: 'Tu punto de partida' },
  { id: 'SAI-002', titulo: 'Cómo funciona un modelo de lenguaje' },
  { id: 'SAI-003', titulo: 'Prompting profesional' },
  { id: 'SAI-004', titulo: 'Tus tres asistentes: ChatGPT, Claude y Gemini' },
  { id: 'SAI-005', titulo: 'Verificación, alucinaciones y fuentes' },
  { id: 'SAI-006', titulo: 'Privacidad, datos y uso responsable' },
  { id: 'SAI-007', titulo: 'Consolidación de la semana 1', nota: 'Jornada de consolidación' },
];

/** Malla de 6 meses aprobada el 12 de diciembre de 2026 y desplazada al reinicio del 28 de diciembre: 13 bloques de 2 semanas, 7 clases de 180 min por semana. */
export const MALLA_IA: Bloque[] = [
  ['28 dic–10 ene', 'Diagnóstico e inducción'],
  ['11–24 ene', 'Fundamentos de IA'],
  ['25 ene–7 feb', 'IA generativa y LLM'],
  ['8–21 feb', 'Herramientas de IA'],
  ['22 feb–7 mar', 'Gobernanza y seguridad'],
  ['8–21 mar', 'Programación y arquitectura'],
  ['22 mar–4 abr', 'Agentes de IA y flujos'],
  ['5–18 abr', 'RAG y sistemas avanzados'],
  ['19 abr–2 may', 'IA en la gestión'],
  ['3–16 may', 'Estrategia digital'],
  ['17–30 may', 'Economía de la IA'],
  ['31 may–13 jun', 'Inteligencia estratégica'],
  ['14–27 jun', 'Liderazgo y marca personal'],
].map(([etiqueta, titulo], i) => ({ n: i + 1, etiqueta, titulo }));

export const PROGRAMAS: Record<'SEA' | 'SAI', Programa> = {
  SEA: {
    id: 'SEA',
    nombre: 'STARK Executive Academy',
    titulo: 'Founder Communication',
    descripcion: 'Comunicación, voz, argumentación, ventas y negociación desde tu posición de cofundador y accionista.',
    base: '/explorar/executive',
    color: 'var(--arc-corpcaene)',
    semana1: SEMANA_1,
    textoSemana1: 'Clases y ejercicios formativos, sin notas numéricas. La primera evaluación formal es el día 8.',
    malla: MALLA.map((m) => ({ n: m.mes, etiqueta: `Mes ${m.mes}`, titulo: m.especializacion, detalle: `🎯 ${m.hito}` })),
    tituloMalla: 'Ruta de 12 meses',
    notaMalla: 'Las especializaciones no son barreras rígidas; voz, argumentación, ventas y negociación son transversales. Los hitos son metas, no logros obtenidos.',
    laboratorio: { ruta: '/explorar/executive/laboratorio', titulo: '🎙️ Laboratorio de voz', descripcion: 'Grábate y compara pausas, ritmo y muletillas con tu línea base.' },
  },
  SAI: {
    id: 'SAI',
    nombre: 'STARK Academy · Programa 2027',
    titulo: 'STARK Academy',
    descripcion: 'Estrategia y transformación con IA: 6 meses, 7 clases de 180 minutos por semana, con tus suscripciones de ChatGPT, Claude y Gemini.',
    base: '/explorar/ia',
    color: 'var(--color-accent)',
    semana1: SEMANA_1_IA,
    textoSemana1: 'Del diagnóstico al uso responsable. La primera evaluación con rúbrica llega al cierre del bloque, en la semana 2.',
    malla: MALLA_IA,
    tituloMalla: 'Ruta de 6 meses · 13 bloques',
    notaMalla: 'Cada bloque de 2 semanas tiene 12 clases, 1 de consolidación y 1 evaluación con rúbrica. Empieza el lunes 28 de diciembre de 2026, tras el reinicio con las clases 2.0.',
    laboratorio: { ruta: '/explorar/ia/laboratorio', titulo: '🧪 Laboratorio de IA', descripcion: 'Guarda tus prompts y las respuestas de cada modelo, y evalúalas con rúbrica.' },
  },
};
export const programaDe = (claseId: string): Programa => (claseId.startsWith('SAI-') ? PROGRAMAS.SAI : PROGRAMAS.SEA);

export type EstadoClase = 'por_crear' | 'disponible' | 'en_progreso' | 'completado' | 'en_revision' | 'requiere_refuerzo';
export const ESTADO_CLASE: Record<EstadoClase, { texto: string; color: string }> = {
  por_crear: { texto: 'Pendiente · en preparación', color: 'var(--color-muted)' },
  disponible: { texto: 'Disponible', color: 'var(--color-accent)' },
  en_progreso: { texto: 'En progreso', color: 'var(--arc-p2)' },
  completado: { texto: 'Completada', color: 'var(--arc-p1)' },
  en_revision: { texto: 'En revisión', color: 'var(--arc-estudios)' },
  requiere_refuerzo: { texto: 'Requiere refuerzo', color: 'var(--arc-p3)' },
};
export function estadoDe(id: string, r: Resumen | null): EstadoClase {
  if (!r?.clases.some((c) => c.id === id)) return 'por_crear';
  const p = r.progreso[id] ?? {};
  if (p.estado && p.estado in ESTADO_CLASE) return p.estado as EstadoClase;
  const marcas = Object.keys(p).filter((k) => k !== 'seccion' && p[k] === '1').length;
  return marcas || (r.estudio[id]?.minutos ?? 0) > 0 || Number(p.seccion ?? 0) > 0 ? 'en_progreso' : 'disponible';
}

// ── Secciones del Aula ────────────────────────────────────────────────────────
export interface Seccion {
  indice: number;
  titulo: string;
  /** «Minutos 0–25 · Founder Mindset», si la sección lo indica. */
  franja: string | null;
  markdown: string;
}

/** Divide la clase en secciones navegables por sus títulos de primer nivel («# …»), sin perder ni una línea. */
export function seccionar(md: string): Seccion[] {
  const lineas = md.replace(/\r\n?/g, '\n').split('\n');
  const secciones: Seccion[] = [];
  let actual: { titulo: string; lineas: string[] } | null = null;
  let enCodigo = false;
  for (const l of lineas) {
    if (/^```/.test(l.trim())) enCodigo = !enCodigo;
    const m = !enCodigo && /^#\s+(.+)$/.exec(l);
    if (m) {
      if (actual) secciones.push(cerrar(actual, secciones.length));
      actual = { titulo: m[1].trim(), lineas: [] };
    } else (actual ??= { titulo: 'Presentación', lineas: [] }).lineas.push(l);
  }
  if (actual) secciones.push(cerrar(actual, secciones.length));
  return secciones;
}
function cerrar(s: { titulo: string; lineas: string[] }, indice: number): Seccion {
  let cuerpo = s.lineas.join('\n').trim();
  const franja = /^\*\*(Minutos[^*]+)\*\*\s*$/m.exec(cuerpo.split('\n')[0] ?? '')?.[1].trim() ?? null;
  if (franja) cuerpo = cuerpo.split('\n').slice(1).join('\n').trim();
  return { indice, titulo: s.titulo, franja, markdown: cuerpo.replace(/\n---\s*$/, '').trim() };
}

/** Clave estable y corta para una casilla, a partir de su texto. */
export function claveDe(texto: string): string {
  let h = 5381;
  for (const c of texto.normalize('NFC')) h = ((h << 5) + h + c.codePointAt(0)!) >>> 0;
  return h.toString(36);
}
