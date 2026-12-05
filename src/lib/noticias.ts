// Tipos y formatos de las noticias públicas (0.2 Intelligence).

export type Region = 'PE' | 'LATAM' | 'INT';

export interface Relacionada {
  titulo: string;
  url: string;
  medio: string;
  enlace: string;
  idioma: string;
}

export interface Profundo {
  ampliado: string;
  datos: string[];
  porque: string;
  saber: { concepto: string; explicacion: string }[];
  planes: { chatgpt_plus: 'si' | 'no' | 'no_indica'; claude_pro: 'si' | 'no' | 'no_indica' } | null;
  base: 'articulo' | 'extracto' | 'pago';
}

export interface Articulo {
  id: string;
  titulo: string;
  tituloOriginal: string | null;
  resumen: string | null;
  resumenGenerado: boolean;
  idioma: string;
  traducida: boolean;
  url: string;
  enlace: 'directo' | 'resuelto' | 'google_news';
  /** Ruta propia de STARK OS (/api/public/imagen/…) o null si el medio no publicó imagen. */
  imagen: string | null;
  /** Reverso ampliado (solo notas destacadas con análisis). */
  profundo: Profundo | null;
  medio: string;
  fuente: { id: string; nombre: string; categoria: string };
  publicado: string | null;
  region: Region;
  pais: string | null;
  temas: string[];
  relacionadas: Relacionada[];
  portada: boolean;
  destacada: boolean;
}

export interface MetaEdicion {
  id: string;
  fechaLima: string;
  slot: string;
  generado: string;
  antiguedadMin: number;
  fuentes: { total: number; ok: number; fallidas: { id: string; nombre: string; motivo: string | null }[] };
  traduccion: { activa: boolean; traducidas: number };
  enlaces: { intentadas: number; resueltas: number };
  articulos: number;
}

export interface RespuestaEdicion {
  edicion: MetaEdicion | null;
  portada?: Articulo[];
  destacadas?: Articulo[];
}

export interface RespuestaRadar {
  edicion: MetaEdicion | null;
  conteo?: Record<Region, number>;
  articulos?: Articulo[];
}

export const REGIONES: { id: Region; nombre: string; corto: string }[] = [
  { id: 'PE', nombre: 'Perú', corto: 'Perú' },
  { id: 'LATAM', nombre: 'Latinoamérica', corto: 'Latam' },
  { id: 'INT', nombre: 'Internacional', corto: 'Mundo' },
];

const PAISES: Record<string, string> = { PE: 'Perú', MX: 'México', CO: 'Colombia', CL: 'Chile', AR: 'Argentina', BR: 'Brasil', EC: 'Ecuador', BO: 'Bolivia', UY: 'Uruguay' };

export function lugar(a: Pick<Articulo, 'region' | 'pais'>): string {
  if (a.pais && PAISES[a.pais]) return PAISES[a.pais];
  return REGIONES.find((r) => r.id === a.region)?.nombre ?? a.region;
}

export const TEMAS: { id: string; nombre: string }[] = [
  { id: 'ia', nombre: 'IA' },
  { id: 'negocios', nombre: 'Negocios' },
  { id: 'economia', nombre: 'Economía' },
  { id: 'regulacion', nombre: 'Regulación' },
  { id: 'startups', nombre: 'Startups' },
  { id: 'tecnologia', nombre: 'Tecnología' },
  { id: 'empleo', nombre: 'Empleo' },
];

export function nombreTema(id: string): string {
  return TEMAS.find((t) => t.id === id)?.nombre ?? id;
}

const CATEGORIAS: Record<string, string> = {
  'peru-oficial': 'Perú oficial',
  'peru-negocios': 'Negocios Perú',
  'ia-negocios': 'IA y negocios',
  regulacion: 'Regulación',
  'latam-negocios': 'Negocios Latam',
  empleo: 'Empleo',
  global: 'Actualidad global',
  capital: 'Capital y startups',
  multilaterales: 'Organismos',
  herramientas: 'Herramientas de IA',
  investigacion: 'Investigación',
  newsletters: 'Análisis',
  robotica: 'Robótica',
};

export function nombreCategoria(id: string): string {
  return CATEGORIAS[id] ?? id;
}

const IDIOMAS: Record<string, string> = { en: 'inglés', pt: 'portugués', es: 'español' };

export function nombreIdioma(codigo: string): string {
  return IDIOMAS[codigo] ?? codigo;
}

/** «hace 5 min», «hace 3 h», «ayer», «hace 4 días». */
export function haceCuanto(iso: string | null, ahora = Date.now()): string {
  if (!iso) return 'sin fecha';
  const min = Math.max(0, Math.round((ahora - Date.parse(iso)) / 60_000));
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ayer' : `hace ${d} días`;
}

const formatoFecha = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', weekday: 'long', day: 'numeric', month: 'long' });
const formatoFechaHora = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function fechaLarga(iso: string): string {
  const t = formatoFecha.format(new Date(iso));
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function fechaHora(iso: string | null): string {
  return iso ? formatoFechaHora.format(new Date(iso)) : 'Sin fecha publicada';
}

export function textoEnlace(a: Pick<Articulo, 'enlace'>): string {
  if (a.enlace === 'directo') return 'Enlace directo al medio';
  if (a.enlace === 'resuelto') return 'Enlace original verificado (llegó por Google News)';
  return 'Enlace a través de Google News';
}

export const EDICIONES: Record<string, { nombre: string; hora: string }> = {
  '0500': { nombre: 'Panorama ejecutivo', hora: '05:00' },
  '0830': { nombre: 'Inteligencia empresarial', hora: '08:30' },
  '1200': { nombre: 'Radar tecnológico', hora: '12:00' },
  '1530': { nombre: 'Inteligencia CAENE', hora: '15:30' },
  '1900': { nombre: 'Panorama mundial', hora: '19:00' },
  '2330': { nombre: 'Cierre y aprendizaje', hora: '23:30' },
};

export function nombreEdicion(slot: string): string {
  return EDICIONES[slot]?.nombre ?? 'Edición extraordinaria';
}
