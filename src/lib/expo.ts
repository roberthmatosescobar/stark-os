// EXPO · marca personal (privado). Tipos y nombres que muestra la app.
export type TipoPieza = 'semana_ia' | 'libro_mes' | 'post' | 'articulo' | 'infografia';
export type EstadoPieza = 'pendiente' | 'borrador' | 'listo' | 'publicado' | 'descartado';
export type EstadoCharla = 'idea' | 'estructura' | 'guion' | 'ensayando' | 'lista' | 'dictada';
export type EstadoEvento = 'por_explorar' | 'contactado' | 'postulado' | 'aceptado' | 'dictado' | 'descartado';
export type TipoEvento = 'gremio' | 'universidad' | 'empresa' | 'evento' | 'medio';

export const TIPOS: Record<TipoPieza, string> = {
  semana_ia: 'IA de la semana',
  libro_mes: 'Libro del mes',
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
  origen_tipo: 'libro' | 'idea' | 'articulo' | null;
  origen_id: string | null;
  nota: string;
  borrador: string | null;
  enlace: string | null;
  publicado: string | null;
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
  interaccion: number | null;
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
}

export const fechaCorta = (f: string | null) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : '—');
export const nf = new Intl.NumberFormat('es-PE');
