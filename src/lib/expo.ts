// EXPO · marca personal (privado). Tipos y nombres que muestra la app.
export type TipoPieza = 'semana_ia' | 'criterio' | 'libro_mes' | 'newsletter' | 'post' | 'articulo' | 'infografia';
export type EstadoPieza = 'pendiente' | 'borrador' | 'listo' | 'publicado' | 'descartado';
export type EstadoCharla = 'idea' | 'estructura' | 'guion' | 'ensayando' | 'lista' | 'dictada';
export type EstadoEvento = 'por_explorar' | 'contactado' | 'postulado' | 'aceptado' | 'dictado' | 'descartado';
export type TipoEvento = 'gremio' | 'universidad' | 'empresa' | 'evento' | 'medio';

export const TIPOS: Record<TipoPieza, string> = {
  semana_ia: 'Señal de la semana',
  criterio: 'Criterio',
  libro_mes: 'Libro del mes',
  newsletter: 'Newsletter',
  post: 'Post',
  articulo: 'Artículo',
  infografia: 'Infografía',
};
export const ESTADOS_PIEZA: Record<EstadoPieza, string> = { pendiente: 'Pendiente', borrador: 'Borrador', listo: 'Listo para publicar', publicado: 'Publicado', descartado: 'Descartado' };
export const ESTADOS_CHARLA: Record<EstadoCharla, string> = { idea: 'Idea', estructura: 'Con estructura', guion: 'Con guion', ensayando: 'Ensayando', lista: 'Lista', dictada: 'Dictada' };
export const ESTADOS_EVENTO: Record<EstadoEvento, string> = {
  por_explorar: 'Por explorar',
  contactado: 'Contactado',
  postulado: 'Postulado',
  aceptado: 'Aceptado',
  dictado: 'Dictado',
  descartado: 'Descartado',
};
export const TIPOS_EVENTO: Record<TipoEvento, string> = { gremio: 'Gremio', universidad: 'Universidad', empresa: 'Empresa', evento: 'Evento', medio: 'Medio' };

export interface Meta {
  id: string;
  metrica: string;
  objetivo: number;
  fecha: string;
  actual: number | null;
  ultima: string | null;
  falta: number | null;
  dias: number;
  por_semana: number | null;
  ritmo_semanal: number | null;
  estado: 'sin_datos' | 'cumplida' | 'sin_ritmo' | 'a_tiempo' | 'atrasada';
}
export interface Pieza {
  id: number;
  tipo: TipoPieza;
  titulo: string;
  fecha: string;
  estado: EstadoPieza;
  origen_tipo: 'libro' | 'idea' | 'articulo' | 'historia' | 'charla' | null;
  origen_id: string | null;
  nota: string;
  borrador: string | null;
  enlace: string | null;
  publicado: string | null;
  publicado_ts: string | null;
  pilar: string | null;
  carrusel: string | null;
  evaluacion?: string | null;
  calidad: string[];
  guardados: number | null;
  envios: number | null;
  visitas_perfil: number | null;
  impresiones: number | null;
  reacciones: number | null;
  comentarios: number | null;
  compartidos: number | null;
  seguidores: number | null;
  medido: string | null;
}
export interface Charla {
  id: string;
  titulo: string;
  objetivo: string;
  publico: string;
  duracion: number;
  estado: EstadoCharla;
  estructura: string | null;
  guion: string | null;
  versiones: string | null;
}
export interface Ensayo {
  id: number;
  charla_id: string;
  fecha: string;
  minutos: number;
  nota: number | null;
  aprendizaje: string;
}
export interface Evento {
  id: number;
  organizacion: string;
  tipo: TipoEvento;
  estado: EstadoEvento;
  contacto: string;
  fecha: string | null;
  nota: string;
}
export interface Resultados {
  publicaciones: number;
  medidas: number;
  impresiones: number;
  reacciones: number;
  comentarios: number;
  compartidos: number;
  seguidores: number;
  guardados: number;
  envios: number;
  visitas_perfil: number;
  interaccion: number | null;
  por_pilar: { pilar: string; nombre: string; publicaciones: number; impresiones_promedio: number | null; interaccion_promedio: number | null }[];
  por_tipo: { tipo: TipoPieza; publicaciones: number; impresiones_promedio: number | null; interaccion_promedio: number | null }[];
  mejores: { id: number; titulo: string; tipo: TipoPieza; interaccion: number; impresiones: number | null }[];
}
export interface EstadoExpo {
  hoy: string;
  metas: Meta[];
  registros: { metrica: string; valor: number; fecha: string }[];
  piezas: Pieza[];
  resultados: Resultados;
  charlas: Charla[];
  ensayos: Ensayo[];
  eventos: Evento[];
  libros: { id: string; titulo: string; autor: string }[];
  semana: Semana;
  pilares: Pilar[];
  historias: Historia[];
  personas: Persona[];
  comentarios: { id: number; persona_id: number | null; nota: string; fecha: string }[];
  comentarios_semana: number;
  meta_comentarios: number;
  oportunidades: Oportunidad[];
  convocatorias: Convocatoria[];
  medios: Medio[];
  dictados: Dictado[];
  encuestas: Encuesta[];
  perfil: { datos: string; titular: string; propuesta: { titulares: string[]; acerca: string; destacados: string[] } | null };
  ficha: string;
  newsletter: string;
  serie: string;
  indice_autor: string;
  bot: boolean;
}

export interface Semana {
  desde: string;
  hasta: string;
  planificadas: number;
  publicadas: number;
  comentarios: number;
  meta_comentarios: number;
  meta: { objetivo: number; fecha: string; actual: number | null; por_semana: number | null; estado: Meta['estado'] } | null;
  siguiente: { id: number; titulo: string; fecha: string; estado: EstadoPieza } | null;
  convocatoria: { nombre: string; fecha_limite: string | null } | null;
}
export interface Pilar {
  id: string;
  nombre: string;
  tesis: string;
  orden: number;
}
export interface Historia {
  id: number;
  titulo: string;
  que_paso: string;
  aprendizaje: string;
  pilar: string | null;
  fecha: string | null;
  usada: number;
}
export type TipoPersona = 'referente' | 'aliado' | 'periodista' | 'organizador';
export const TIPOS_PERSONA: Record<TipoPersona, string> = { referente: 'Referente', aliado: 'Aliado', periodista: 'Periodista', organizador: 'Organizador' };
export interface Persona {
  id: number;
  nombre: string;
  rol: string;
  tipo: TipoPersona;
  enlace: string | null;
  nota: string;
  ultimo_contacto: string | null;
}
export type TipoOportunidad = 'conversacion' | 'invitacion_charla' | 'cliente' | 'medio' | 'otro';
export const TIPOS_OPORTUNIDAD: Record<TipoOportunidad, string> = {
  conversacion: 'Conversación',
  invitacion_charla: 'Invitación a hablar',
  cliente: 'Oportunidad para CAENE',
  medio: 'Medio',
  otro: 'Otra',
};
export interface Oportunidad {
  id: number;
  tipo: TipoOportunidad;
  descripcion: string;
  pieza_id: number | null;
  fecha: string;
}
export type EstadoConvocatoria = 'abierta' | 'postulada' | 'aceptada' | 'rechazada' | 'vencida';
export const ESTADOS_CONVOCATORIA: Record<EstadoConvocatoria, string> = { abierta: 'Abierta', postulada: 'Postulada', aceptada: 'Aceptada', rechazada: 'Rechazada', vencida: 'Vencida' };
export interface Convocatoria {
  id: number;
  nombre: string;
  organizador: string;
  fecha_limite: string | null;
  fecha_evento: string | null;
  enlace: string | null;
  estado: EstadoConvocatoria;
  nota: string;
}
export type EstadoMedio = 'por_contactar' | 'propuesta_enviada' | 'aceptado' | 'publicado' | 'descartado';
export const ESTADOS_MEDIO: Record<EstadoMedio, string> = { por_contactar: 'Por contactar', propuesta_enviada: 'Propuesta enviada', aceptado: 'Aceptado', publicado: 'Publicado', descartado: 'Descartado' };
export interface Medio {
  id: number;
  medio: string;
  contacto: string;
  seccion: string;
  estado: EstadoMedio;
  tema: string;
  propuesta: string | null;
  fecha: string | null;
}
export interface Dictado {
  id: number;
  charla_id: string;
  fecha: string;
  lugar: string;
  asistentes: number | null;
  testimonio: string;
  testimonio_autor: string;
  grabacion: string | null;
  nota: string;
}
export type TipoPregunta = 'escala' | 'opcion' | 'texto';
export interface Pregunta {
  texto: string;
  tipo: TipoPregunta;
  dimension: string;
  opciones: string[];
}
export type EstadoEncuesta = 'diseno' | 'recoleccion' | 'analisis' | 'publicado';
export const ESTADOS_ENCUESTA: Record<EstadoEncuesta, string> = { diseno: 'Diseño', recoleccion: 'Recolección', analisis: 'Análisis', publicado: 'Publicado' };
export interface ResultadoPregunta {
  texto: string;
  tipo: TipoPregunta;
  dimension: string;
  n: number;
  promedio?: number | null;
  puntaje?: number | null;
  distribucion?: number[];
  conteo?: [string, number][];
  muestras?: string[];
}
export interface Encuesta {
  id: string;
  nombre: string;
  estado: EstadoEncuesta;
  preguntas: Pregunta[];
  formulario: string | null;
  enlace: string;
  resultados: { respuestas: number; indice: number | null; dimensiones: { dimension: string; puntaje: number }[]; preguntas: ResultadoPregunta[] };
}

/** Lee un CSV (exportado de Google Forms o Microsoft Forms): comillas, comas y saltos de línea dentro de comillas. */
export function leerCsv(texto: string): string[][] {
  const filas: string[][] = [];
  let fila: string[] = [];
  let celda = '';
  let comillas = false;
  const sep = (texto.split('\n')[0].match(/;/g)?.length ?? 0) > (texto.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') {
        celda += '"';
        i++;
      } else if (c === '"') comillas = false;
      else celda += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) {
      fila.push(celda);
      celda = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fila.push(celda);
      if (fila.some((x) => x.trim())) filas.push(fila);
      fila = [];
      celda = '';
    } else celda += c;
  }
  fila.push(celda);
  if (fila.some((x) => x.trim())) filas.push(fila);
  return filas;
}

export const fechaCorta = (f: string | null) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : '—');
export const nf = new Intl.NumberFormat('es-PE');
