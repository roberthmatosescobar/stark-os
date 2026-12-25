// Stark English Academy · formato de las lecciones (0.24). Lo usan el Worker (importar y corregir) y la app (mostrar).
// Las lecciones viven en el repositorio privado (academia/ingles/*.json) y en D1; nunca en el repositorio público.
import { HABILIDADES, TIPOS_PRACTICA, mismaRespuesta, type Habilidad, type TipoPractica } from './ingles-calculo';

export type TipoActividad = 'eleccion' | 'escribir' | 'dictado' | 'lectura' | 'produccion' | 'shadowing' | 'oral' | 'fluidez432';
export const TIPOS_ACTIVIDAD: TipoActividad[] = ['eleccion', 'escribir', 'dictado', 'lectura', 'produccion', 'shadowing', 'oral', 'fluidez432'];
/** Actividades cuyas respuestas el servidor corrige solo (hay una respuesta esperada). */
export const CORREGIBLES: TipoActividad[] = ['eleccion', 'escribir', 'dictado', 'lectura'];

export interface Ejemplo {
  en: string;
  es: string;
  nota?: string;
}
export interface Item {
  id: string;
  enunciado?: string;
  audio?: string; // texto que lee la voz del iPhone (TTS)
  opciones?: string[];
  correcta?: number;
  respuestas?: string[];
  claves?: string[];
  modelo?: string;
  pista?: string;
  explicacion?: string;
  /** Ilustración propia de la app (p. ej. «reloj:9», «bandera:gb»). */
  ilustracion?: string;
}
export interface Actividad {
  id: string;
  tipo: TipoActividad;
  practica: TipoPractica;
  habilidad: Habilidad;
  titulo: string;
  minutos: number;
  objetivo: string;
  ensenanza: string;
  ejemplo: Ejemplo;
  guiada?: Item[];
  texto?: string;
  frases?: string[];
  rondas?: number[];
  modo?: 'escribir' | 'oral';
  consigna?: string;
  claves?: string[];
  min_palabras?: number;
  pista: string;
  solucion: string;
  ejemplo2: Ejemplo;
  evidencia: string;
  /** Técnica de estudio que entrena esta actividad (id del catálogo de técnicas de la app). */
  tecnica?: string;
  /** Instrucción en inglés (como en el libro y el examen) con su traducción. */
  instruccion?: { en: string; es: string };
  ilustracion?: string;
}
export interface Bloque {
  id: 'academico' | 'escucha' | 'comunicacion';
  nombre: string;
  minutos: number;
  actividades: Actividad[];
}
export interface Tarjeta {
  id: string;
  es: string;
  en: string[];
  /** Forma de EE. UU. cuando difiere del inglés británico (p. ej. «apartment» frente a «flat»). */
  us?: string;
}
export interface Kit {
  verbos: { verbo: string; formas: string[]; ejemplo: string; es: string }[];
  consejo: string;
  usalo_hoy: string;
}
export interface ErrorTipico {
  mal: string;
  bien: string;
  por_que: string;
}
/** 2.0: tips de experto (fuente opcional) y datos (fuente y enlace https obligatorios). */
export interface TipIngles {
  texto: string;
  fuente?: string;
  url?: string;
}
export interface DatoIngles {
  texto: string;
  fuente: string;
  url: string;
}
export interface RecursoInmersion {
  tipo: 'video' | 'audio' | 'lectura' | 'cancion';
  titulo: string;
  fuente: string;
  url: string;
  minutos: number;
  tarea: string;
}
/** Sitios gratuitos permitidos para la inmersión de cada clase (enlaces verificados antes de publicarlos). */
export const SITIOS_INMERSION = ['learnenglish.britishcouncil.org', 'learnenglishteens.britishcouncil.org', 'www.bbc.co.uk', 'www.thebeatles.com', 'thebeatles.com'];
export interface Leccion {
  formato: 'stark-english/1';
  id: string;
  version: string;
  nivel: string;
  curso: string;
  unidad: string;
  semana: number;
  dia: number;
  titulo: string;
  meta: string;
  estado: string;
  fuente: string;
  bloques: Bloque[];
  tarjetas: Tarjeta[];
  /** Variante de referencia: USIL usa Speakout (Pearson), en inglés británico. */
  variante?: 'en-GB' | 'en-US';
  kit?: Kit;
  errores_tipicos?: ErrorTipico[];
  inmersion?: RecursoInmersion[];
  tips?: TipIngles[];
  datos?: DatoIngles[];
}

export const PATRON_LECCION = /^ENG-(A1|A2|B1|B2|C1|C2)-\d{3}$/;
const MAX_BYTES = 256 * 1024;

const texto = (v: unknown) => typeof v === 'string' && v.trim().length > 0;
const lista = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string' && x.trim());

/** Revisa una lección. Devuelve la lección o un motivo legible. Nunca ejecuta nada del archivo. */
export function analizarLeccion(crudo: string): Leccion | string {
  if (new TextEncoder().encode(crudo).length > MAX_BYTES) return 'La lección supera 256 KB.';
  let d: Leccion;
  try {
    d = JSON.parse(crudo);
  } catch {
    return 'El archivo no es JSON válido.';
  }
  if (d?.formato !== 'stark-english/1') return 'Falta «formato": "stark-english/1"».';
  if (!PATRON_LECCION.test(d.id ?? '')) return 'El id debe ser como ENG-A1-001.';
  if (!/^\d+(\.\d+)*$/.test(d.version ?? '')) return 'La versión debe ser como 1.0.';
  if (!texto(d.titulo) || !texto(d.meta)) return 'Faltan el título o la meta.';
  if (!Number.isInteger(d.semana) || !Number.isInteger(d.dia)) return 'Faltan la semana o el día.';
  if (!Array.isArray(d.bloques) || d.bloques.length !== 3) return 'La lección debe tener 3 bloques: académico, escucha y comunicación.';
  const vistos = new Set<string>();
  for (const b of d.bloques) {
    if (!['academico', 'escucha', 'comunicacion'].includes(b.id)) return `Bloque desconocido: ${b.id}.`;
    if (!Array.isArray(b.actividades)) return `El bloque ${b.id} no tiene actividades.`;
    if (!b.actividades.length && b.minutos !== 0) return `El bloque ${b.id} no tiene actividades.`;
    const suma = b.actividades.reduce((a, x) => a + (x.minutos ?? 0), 0);
    if (suma !== b.minutos) return `Las actividades del bloque ${b.id} suman ${suma} min, no ${b.minutos}.`;
    for (const a of b.actividades) {
      const donde = `Actividad ${a.id ?? '?'}`;
      if (!texto(a.id) || vistos.has(a.id)) return `${donde}: id vacío o repetido.`;
      vistos.add(a.id);
      if (!TIPOS_ACTIVIDAD.includes(a.tipo)) return `${donde}: tipo desconocido.`;
      if (!TIPOS_PRACTICA.includes(a.practica)) return `${donde}: tipo de práctica desconocido.`;
      if (!HABILIDADES.includes(a.habilidad)) return `${donde}: habilidad desconocida.`;
      for (const k of ['titulo', 'objetivo', 'ensenanza', 'pista', 'solucion', 'evidencia'] as const) if (!texto(a[k])) return `${donde}: falta «${k}».`;
      if (!a.ejemplo || !texto(a.ejemplo.en) || !a.ejemplo2) return `${donde}: faltan los ejemplos.`;
      if (CORREGIBLES.includes(a.tipo) || a.tipo === 'oral') {
        if (!Array.isArray(a.guiada) || !a.guiada.length) return `${donde}: falta la práctica guiada.`;
        const ids = new Set<string>();
        for (const it of a.guiada) {
          if (!texto(it.id) || ids.has(it.id)) return `${donde}: ítem sin id o repetido.`;
          ids.add(it.id);
          if (a.tipo === 'eleccion' || a.tipo === 'lectura') {
            if (!lista(it.opciones) || !Number.isInteger(it.correcta) || it.correcta! < 0 || it.correcta! >= it.opciones!.length)
              return `${donde}, ítem ${it.id}: opciones o respuesta correcta inválidas.`;
          } else if (a.tipo === 'oral') {
            if (!texto(it.audio) || !lista(it.claves)) return `${donde}, ítem ${it.id}: falta el audio o las palabras clave.`;
          } else if (!lista(it.respuestas)) return `${donde}, ítem ${it.id}: faltan las respuestas aceptadas.`;
          if (a.tipo === 'dictado' && !texto(it.audio)) return `${donde}, ítem ${it.id}: falta el audio.`;
        }
      }
      if (a.tipo === 'lectura' && !texto(a.texto)) return `${donde}: falta el texto de lectura.`;
      if (a.instruccion !== undefined && (!texto(a.instruccion?.en) || !texto(a.instruccion?.es))) return `${donde}: la instrucción necesita «en» y «es».`;
      for (const il of [a.ilustracion, ...(a.guiada ?? []).map((x) => x.ilustracion)])
        if (il !== undefined && !/^[a-z-]{2,20}(:[a-z0-9-]{1,10})?$/.test(il)) return `${donde}: ilustración «${il}» no válida.`;
      if (a.tipo === 'shadowing' && !lista(a.frases)) return `${donde}: faltan las frases.`;
      if ((a.tipo === 'produccion' || a.tipo === 'fluidez432') && (!texto(a.consigna) || !lista(a.claves))) return `${donde}: faltan la consigna o las claves.`;
      if (a.tipo === 'produccion' && a.modo !== 'escribir' && a.modo !== 'oral') return `${donde}: el modo debe ser escribir u oral.`;
      if (a.tipo === 'fluidez432' && (!Array.isArray(a.rondas) || a.rondas.length !== 3 || a.rondas.some((r) => !Number.isInteger(r) || r < 15 || r > 300)))
        return `${donde}: las rondas deben ser 3 duraciones entre 15 y 300 s.`;
    }
  }
  if (!Array.isArray(d.tarjetas)) return 'Faltan las tarjetas de repaso.';
  const tids = new Set<string>();
  for (const t of d.tarjetas) {
    if (!texto(t.id) || tids.has(t.id) || !texto(t.es) || !lista(t.en)) return `Tarjeta ${t.id ?? '?'} inválida.`;
    tids.add(t.id);
  }
  if (d.variante !== undefined && d.variante !== 'en-GB' && d.variante !== 'en-US') return 'La variante debe ser en-GB o en-US.';
  if (d.kit !== undefined) {
    if (!Array.isArray(d.kit.verbos) || !texto(d.kit.consejo) || !texto(d.kit.usalo_hoy)) return 'El kit necesita verbos, consejo y «úsalo hoy».';
    for (const v of d.kit.verbos) if (!texto(v.verbo) || !lista(v.formas) || !texto(v.ejemplo) || !texto(v.es)) return `Verbo del kit inválido: ${v.verbo ?? '?'}.`;
  }
  for (const e of d.errores_tipicos ?? []) if (!texto(e.mal) || !texto(e.bien) || !texto(e.por_que)) return 'Error típico incompleto.';
  const https = (u: unknown) => {
    try {
      return typeof u === 'string' && new URL(u).protocol === 'https:';
    } catch {
      return false;
    }
  };
  if (d.tips !== undefined && !Array.isArray(d.tips)) return 'Los tips deben ser una lista.';
  for (const t of d.tips ?? []) {
    if (!texto(t.texto)) return 'Tip vacío.';
    if (t.url !== undefined && (!https(t.url) || !texto(t.fuente))) return 'Un tip con enlace necesita fuente y url https.';
  }
  if (d.datos !== undefined && !Array.isArray(d.datos)) return 'Los datos deben ser una lista.';
  for (const x of d.datos ?? []) if (!texto(x.texto) || !texto(x.fuente) || !https(x.url)) return `Dato sin fuente verificable: ${String(x.texto ?? '?').slice(0, 40)}.`;
  for (const r of d.inmersion ?? []) {
    if (!['video', 'audio', 'lectura', 'cancion'].includes(r.tipo) || !texto(r.titulo) || !texto(r.fuente) || !texto(r.tarea)) return `Recurso de inmersión incompleto: ${r.titulo ?? '?'}.`;
    if (!Number.isInteger(r.minutos) || r.minutos < 1 || r.minutos > 120) return `Recurso «${r.titulo}»: minutos entre 1 y 120.`;
    let host = '';
    try {
      const u = new URL(r.url);
      host = u.protocol === 'https:' ? u.hostname : '';
    } catch {
      host = '';
    }
    if (!SITIOS_INMERSION.includes(host)) return `Recurso «${r.titulo}»: solo enlaces https de sitios permitidos.`;
  }
  for (const t of d.tarjetas) if (t.us !== undefined && !texto(t.us)) return `Tarjeta ${t.id}: la forma de EE. UU. está vacía.`;
  return d;
}

export const minutosLeccion = (l: Leccion) => l.bloques.reduce((a, b) => a + b.minutos, 0);
export const actividades = (l: Leccion) => l.bloques.flatMap((b) => b.actividades.map((a) => ({ ...a, bloque: b.id })));

/** Corrige una respuesta de práctica guiada. null = no tiene corrección automática (oral, producción). */
export function corregirItem(a: Actividad, it: Item, respuesta: string): boolean | null {
  if (a.tipo === 'eleccion' || a.tipo === 'lectura') return Number(respuesta) === it.correcta;
  if (a.tipo === 'escribir' || a.tipo === 'dictado') return (it.respuestas ?? []).some((r) => mismaRespuesta(r, respuesta));
  return null;
}

/** Texto esperado de un ítem (para el banco de errores). */
export function esperado(a: Actividad, it: Item): string {
  if (a.tipo === 'eleccion' || a.tipo === 'lectura') return it.opciones?.[it.correcta ?? 0] ?? '';
  return it.respuestas?.[0] ?? it.modelo ?? '';
}

/** Separa un diálogo en turnos: «**Ana:** texto» por línea, o «frase — respuesta» con guion largo. */
export function turnos(texto: string): { hablante: string | null; texto: string }[] {
  const lineas = texto.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const conNombre = lineas.map((l) => /^\*\*([^*:]{1,30}):\*\*\s*(.+)$/.exec(l));
  if (conNombre.length > 1 && conNombre.every(Boolean)) return conNombre.map((m) => ({ hablante: m![1].trim(), texto: m![2].trim() }));
  const partes = texto.split(/\s+—\s+/).map((t) => t.trim()).filter(Boolean);
  if (partes.length > 1) return partes.map((t, i) => ({ hablante: i % 2 ? 'B' : 'A', texto: t }));
  return [{ hablante: null, texto: texto.replace(/\*\*/g, '').trim() }];
}
