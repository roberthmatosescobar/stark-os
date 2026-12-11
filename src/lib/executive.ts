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
