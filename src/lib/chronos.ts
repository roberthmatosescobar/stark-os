// Chronos (0.28): tipos y API. Las reglas (páginas, estados, búsqueda) son las mismas del servidor.
import { api } from './api';
import type { Area, EstadoLibro, Formato, TipoNota } from '../../worker/chronos-calculo';
import type { Paquete } from '../../worker/chronos-paquete';

export type { Paquete, Idea, PasoPlan } from '../../worker/chronos-paquete';
export type { Area, EstadoLibro, Formato, TipoNota, Resultado, Metas, ResumenSemana } from '../../worker/chronos-calculo';
export {
  AREAS,
  ESTADOS,
  FORMATOS,
  TIPOS_NOTA,
  NOMBRE_ESTADO,
  NOMBRE_FORMATO,
  NOMBRE_TIPO_NOTA,
  coincideBusqueda,
  clavesDuplicado,
  porcentaje,
  validarPagina,
  normalizar,
  NOMBRE_RESULTADO,
} from '../../worker/chronos-calculo';
export { NOMBRE_MATERIALIDAD, NOMBRE_RELACION, NOMBRE_LECTURA } from '../../worker/chronos-paquete';

export const BASE_CHRONOS = '/explorar/chronos';
const base = '/api/private/chronos';

export const NOMBRE_AREA: Record<Area, string> = {
  personal: 'Personal',
  estudios: 'Estudios',
  corpcaene: 'Corporación CAENE',
  caeneeducacion: 'CAENE Educación Ejecutiva',
  ele: 'ELE',
};
/** Color de la portada tipográfica por área (fondo, tinta). */
export const COLOR_AREA: Record<Area | 'sin', [string, string]> = {
  personal: ['#2d3a4a', '#e8dcc0'],
  estudios: ['#3b2f4a', '#e6d8f0'],
  corpcaene: ['#1f4e4a', '#f1e6cf'],
  caeneeducacion: ['#4a3420', '#f3e3c4'],
  ele: ['#4a2228', '#f4d9d4'],
  sin: ['#2a2b30', '#e8e1d2'],
};

export interface Libro {
  id: string;
  titulo: string;
  subtitulo: string | null;
  autor: string;
  edicion: string | null;
  isbn: string | null;
  idioma: string | null;
  area: Area | null;
  etiquetas: string[];
  formato: Formato;
  paginas_total: number | null;
  pagina_actual: number;
  ronda: number;
  estado: EstadoLibro;
  paquete_id: string | null;
  tiene_portada: boolean;
  ultima_lectura: string | null;
  archivado: string | null;
  borrado: string | null;
  creado: string;
  actualizado: string;
  colecciones: string[];
  idea?: string | null;
  n_notas?: number;
  n_ideas?: number;
  porcentaje?: number | null;
}
export interface Coleccion {
  id: string;
  nombre: string;
}
export interface Nota {
  id: string;
  tipo: TipoNota;
  texto: string;
  pagina: string | null;
  verificada?: string | null;
  resultado?: string | null;
  evidencia?: string | null;
  origen?: string | null;
  creado: string;
  actualizado: string;
}
export interface Sesion {
  id: string;
  ronda: number;
  desde: number;
  hasta: number;
  nota: string | null;
  minutos?: number | null;
  creado: string;
}
export interface SyncChronos {
  estado: string;
  cargados: string[];
  errores: { archivo: string; motivo: string }[];
  momento: string;
}

export interface Medicion {
  aciertos: number;
  intentos: number;
  porcentaje: number | null;
}
export interface ResumenRepaso {
  pendientes: number;
  vencidas: number;
  nuevas_hoy: number;
  en_repaso: number;
  total: number;
  medicion: { dias7: Medicion; dias30: Medicion };
}
export interface TarjetaCola {
  paquete_id: string;
  libro_id: string;
  libro_titulo: string;
  tarjeta_id: string;
  pregunta: string;
  respuesta: string;
  idea: string | null;
  nueva: boolean;
}
export interface ColaRepaso extends Omit<ResumenRepaso, 'pendientes'> {
  cola: TarjetaCola[];
  nuevas_sin_empezar: number;
  temas?: { nombre: string; total: number }[];
}
export interface Ritmo {
  paginas_dia: number;
  /** Libros sin total de páginas (EPUB, PDF): cuánto % avanzas por día. */
  pct_dia?: number | null;
  dias_sin_leer: number;
  fecha_estimada: string | null;
  alerta: boolean;
}
export interface Aplicacion {
  verificadas: number;
  verificadas_30: number;
  en_prueba: number;
  pasos_enviados: number;
  pasos_cumplidos: number;
}
export interface Parecida {
  libro_id: string;
  libro_titulo: string;
  idea_id: string;
  titulo: string;
  parecido: number;
}
export interface RespuestaJarvis {
  respuesta: string;
  motor: 'workers-ai' | 'esencial';
  aviso: string | null;
  fuentes: { n: number; etiqueta: string; libro: string; libro_id: string }[];
}
export interface EstadoChronos {
  libros: Libro[];
  colecciones: Coleccion[];
  semana: { desde: string; paginas: number; sesiones: number; dias: number; minutos?: number };
  metas?: { horas_semana: number | null; libros_anio: number | null };
  notas: number;
  repaso?: ResumenRepaso;
  aplicacion?: Aplicacion;
  ritmo?: Record<string, Ritmo>;
  sync: SyncChronos | null;
  sync_configurado: boolean;
}
export { COLORES, NOMBRE_COLOR, tramos, rangosEnBloque, porcentajeLeido } from '../../worker/chronos-lector';
export type { Color, Bloque } from '../../worker/chronos-lector';
import type { Bloque, Color } from '../../worker/chronos-lector';
export interface Resaltado { id: string; n: number; b: number; ini: number; b2: number; fin: number; texto: string; color: Color; nota: string | null; creado: string; actualizado: string }
export interface Mencion {
  id: string; titulo: string; autor: string | null; anio: number | null; titulo_ol: string | null; editorial: string | null; isbn: string | null; enlace: string | null; olid: string | null;
  n: number | null; b: number | null; donde: string | null; fragmento: string | null; veces: number; origen: 'auto' | 'manual'; estado: 'pendiente' | 'confirmado' | 'descartado'; verificado: boolean; creado: string; actualizado: string;
}
export type Obra = import('../../worker/chronos-menciones').DatosObra;
export interface Marcador { id: string; n: number; b: number; texto: string; creado: string }
export interface TextoLibro {
  marcadores?: Marcador[];
  info: { origen: 'epub' | 'repo'; capitulos: number; recibidos: number; caracteres: number; archivo: string | null; completo: string | null } | null;
  indice: { n: number; titulo: string; caracteres: number }[];
  posicion: { n: number; b: number; porcentaje: number; actualizado: string } | null;
  resaltados: Resaltado[];
  paginas_total: number | null;
  titulo: string;
  autor: string;
}
export interface Ficha {
  libro: Libro;
  paquete: {
    version: string;
    origen: string;
    datos: Omit<Paquete, 'portada'>;
  } | null;
  notas: Nota[];
  sesiones: Sesion[];
  paginas_leidas: number;
  plan_enviado?: { paso_id: string; aviso_id: string; evento: string | null }[];
  repaso?: { pendientes: number; en_repaso: number; total: number } | null;
  parecidas?: Record<string, Parecida[]>;
  ritmo?: Ritmo | null;
  casos?: Caso[];
  lector?: {
    caracteres?: number; disponible: boolean; capitulos: number; origen: 'epub' | 'repo' | null; incompleto: boolean; porcentaje: number | null; resaltados: number };
}
export type AmbitoCaso = 'caene' | 'personal' | 'academico';
export type EstadoCaso = 'propuesta' | 'prueba' | 'verificada' | 'descartada';
export interface Entrevista {
  id: string;
  quien: string;
  fecha: string | null;
  hecha: boolean;
  nota: string | null;
}
export interface Caso {
  id: string;
  libro_id: string;
  libro_titulo?: string;
  idea_id: string | null;
  ambito: AmbitoCaso;
  titulo: string;
  problema: string | null;
  concepto: string | null;
  alternativas: string | null;
  hipotesis: string | null;
  accion: string | null;
  indicador: string | null;
  meta: string | null;
  resultado: string | null;
  evidencia: string | null;
  decision: string | null;
  estado: EstadoCaso;
  entrevistas: Entrevista[];
  aviso_id: string | null;
  verificada: string | null;
  creado: string;
  actualizado: string;
}
export const NOMBRE_AMBITO: Record<AmbitoCaso, string> = { caene: 'CAENE', personal: 'Personal', academico: 'Académico' };
export const NOMBRE_ESTADO_CASO: Record<EstadoCaso, string> = { propuesta: 'Propuesta', prueba: 'En prueba', verificada: 'Verificada', descartada: 'Descartada' };
export interface Mapa {
  libros: { id: string; titulo: string; autor: string; area: Area | null; tiene_portada: boolean; actualizado: string; estado: EstadoLibro }[];
  conexiones: { desde: string; hacia: string; relacion: string; porque: string }[];
  parecidos: { desde: string; hacia: string; parecido: number; ideas: [string, string] }[];
}
export interface Sugerencia {
  isbn: string;
  titulo: string | null;
  subtitulo: string | null;
  autor: string | null;
  paginas_total: number | null;
  edicion: string | null;
  portada: string | null;
}
export interface VistaV15 {
  aplicado: boolean;
  conteos: Record<string, number>;
  avisos: string[];
  errores: string[];
  libros: {
    id: string;
    titulo: string;
    autor: string;
    ideas: number;
    portada: boolean;
    nuevo: boolean;
  }[];
  nuevos: number;
  ya_importados: number;
}
export interface VistaRestaurar {
  aplicado: boolean;
  nuevos: Record<string, number>;
  actualizados: Record<string, number>;
  iguales: Record<string, number>;
}

export const uid = () => crypto.randomUUID();
/** Avance del libro en %: por páginas si sabes el total; si no, el del lector o el que anotaste (p. ej. el % de la app de Kindle). */
export function avanceDe(l: Pick<Libro, 'pagina_actual' | 'paginas_total'> & { porcentaje?: number | null }): number | null {
  const hayPct = l.porcentaje !== null && l.porcentaje !== undefined;
  if (l.paginas_total && l.paginas_total > 0 && (l.pagina_actual > 0 || !hayPct)) return Math.floor((100 * Math.min(Math.max(l.pagina_actual, 0), l.paginas_total)) / l.paginas_total);
  return hayPct ? Math.floor(l.porcentaje as number) : null;
}
export const urlPortada = (l: Pick<Libro, 'id' | 'actualizado'>) => `${base}/portada/${encodeURIComponent(l.id)}?v=${encodeURIComponent(l.actualizado)}`;

export const chronos = {
  texto: (id: string) => api.get<TextoLibro>(`${base}/libro/${encodeURIComponent(id)}/texto`),
  capitulo: (id: string, n: number) => api.get<{ n: number; titulo: string; bloques: Bloque[] }>(`${base}/libro/${encodeURIComponent(id)}/texto/${n}`),
  subirCapitulo: (id: string, b: { carga: string; n: number; total: number; archivo?: string; titulo: string; bloques: Bloque[] }) =>
    api.post<{ recibidos: number; completo?: boolean }>(`${base}/libro/${encodeURIComponent(id)}/texto`, b),
  borrarTexto: (id: string) => api.post<{ borrado: boolean }>(`${base}/libro/${encodeURIComponent(id)}/texto/borrar`, {}),
  posicion: (id: string, n: number, b: number) => api.post<{ porcentaje: number }>(`${base}/libro/${encodeURIComponent(id)}/posicion`, { n, b }),
  resaltar: (id: string, r: { cliente_id: string; n: number; b: number; ini: number; b2: number; fin: number; color: Color; nota?: string }) =>
    api.post<{ resaltado: Resaltado }>(`${base}/libro/${encodeURIComponent(id)}/resaltado`, r),
  editarResaltado: (id: string, b: { color?: Color; nota?: string | null; borrar?: boolean; restaurar?: boolean }) => api.post<{ resaltado?: Resaltado; borrado?: boolean }>(`${base}/resaltado/${encodeURIComponent(id)}`, b),
  marcador: (id: string, b: { n: number; b: number; texto: string }) => api.post<{ marcador?: Marcador; quitado?: string }>(`${base}/libro/${encodeURIComponent(id)}/marcador`, { cliente_id: uid(), ...b }),
  consulta: (q: string, tipo: 'diccionario' | 'wikipedia') =>
    api.get<{ diccionario?: (import('../../worker/chronos-consulta').Diccionario & { forma: string | null }) | null; wikipedia?: { titulo: string; resumen: string; desambiguacion: boolean; enlace: string | null } | null; enlace?: string; fuente: string }>(
      `${base}/consulta?tipo=${tipo}&q=${encodeURIComponent(q)}`,
    ),
  traducir: (texto: string, a: string) => api.post<{ traduccion: string; a: string; fuente: string }>(`${base}/traducir`, { texto, a, de: 'es' }),
  menciones: (id: string) => api.get<{ menciones: Mencion[]; busqueda: { fecha: string; candidatos: number; verificados: number } | null }>(`${base}/libro/${encodeURIComponent(id)}/menciones`),
  verificarMenciones: (id: string, candidatos: unknown[], fin?: { total: number }) =>
    api.post<{ nuevas: number; verificados: number }>(`${base}/libro/${encodeURIComponent(id)}/menciones/verificar`, { candidatos, ...(fin ? { fin: true, total: fin.total } : {}) }),
  mencionManual: (id: string, b: Record<string, unknown>) => api.post<{ id?: string; repetido?: boolean; unida?: boolean }>(`${base}/libro/${encodeURIComponent(id)}/mencion`, { cliente_id: uid(), ...b }),
  estadoMencion: (mid: string, b: { estado?: Mencion['estado']; borrar?: boolean }) => api.post<{ estado?: string; borrado?: boolean }>(`${base}/mencion/${encodeURIComponent(mid)}`, b),
  confirmarVerificadas: (id: string) => api.post<{ confirmadas: number }>(`${base}/libro/${encodeURIComponent(id)}/menciones/confirmar-verificadas`, {}),
  buscarObras: (q: string, autor?: string) => api.get<{ resultados: Obra[] }>(`${base}/obras?q=${encodeURIComponent(q)}${autor ? `&autor=${encodeURIComponent(autor)}` : ''}`),
  estado: () => api.get<EstadoChronos>(base),
  ficha: (id: string) => api.get<Ficha>(`${base}/libro/${encodeURIComponent(id)}`),
  crear: (b: Record<string, unknown>) => api.post<{ libro: Libro; repetido?: boolean }>(`${base}/libro`, b),
  editar: (id: string, b: Record<string, unknown>) => api.post<{ libro: Libro }>(`${base}/libro/${encodeURIComponent(id)}`, b),
  avance: (id: string, b: Record<string, unknown>) =>
    api.post<{
      pagina?: number;
      estado?: EstadoLibro;
      ronda?: number;
      repetido?: boolean;
    }>(`${base}/libro/${encodeURIComponent(id)}/avance`, {
      cliente_id: uid(),
      ...b,
    }),
  nota: (id: string, b: { cliente_id: string; tipo: TipoNota; texto: string; pagina?: string }) => api.post<{ id: string }>(`${base}/libro/${encodeURIComponent(id)}/nota`, b),
  editarNota: (id: string, b: Record<string, unknown>) => api.post<{ id?: string; borrada?: boolean }>(`${base}/nota/${encodeURIComponent(id)}`, b),
  coleccion: (b: Record<string, unknown>) => api.post<{ id?: string; nombre?: string }>(`${base}/coleccion`, b),
  isbn: (isbn: string) => api.get<{ sugerencia: Sugerencia; fuente: string }>(`${base}/isbn?isbn=${encodeURIComponent(isbn)}`),
  papelera: () =>
    api.get<{
      libros: { id: string; titulo: string; autor: string; borrado: string }[];
      notas: {
        id: string;
        tipo: TipoNota;
        texto: string;
        borrado: string;
        titulo: string;
      }[];
    }>(`${base}/papelera`),
  respaldo: () =>
    api.get<{
      respaldo: Record<string, unknown> & { conteos: Record<string, number> };
    }>(`${base}/respaldo`),
  restaurar: (respaldo: unknown, confirmar = false) => api.post<VistaRestaurar>(`${base}/restaurar`, { respaldo, confirmar }),
  importarV15: (estado: unknown, confirmar = false) => api.post<VistaV15>(`${base}/importar-v15`, { estado, confirmar }),
  sincronizar: () => api.post<{ resultado: SyncChronos }>(`${base}/sincronizar`),
  repaso: (libro?: string, tema?: string) => {
    const q = new URLSearchParams();
    if (libro) q.set('libro', libro);
    if (tema) q.set('tema', tema);
    const s = q.toString();
    return api.get<ColaRepaso>(`${base}/repaso${s ? `?${s}` : ''}`);
  },
  verificar: (nota: string, v: { resultado: string; evidencia: string } | null) => api.post<{ verificada: string | null }>(`${base}/nota/${encodeURIComponent(nota)}`, { verificar: v }),
  notasLote: (id: string, notas: { cliente_id: string; tipo: 'cita' | 'nota'; texto: string; pagina?: string | null }[]) =>
    api.post<{ nuevas: number; repetidas: number }>(`${base}/libro/${encodeURIComponent(id)}/notas-lote`, { origen: 'kindle', notas }),
  jarvis: (pregunta: string, libro?: string) => api.post<RespuestaJarvis>(`${base}/jarvis`, { pregunta, libro }),
  metas: (m: { horas_semana: number | null; libros_anio: number | null }) => api.post<{ metas: unknown }>(`${base}/metas`, m),
  resumenSemanal: () => api.get<{ resumen: import('../../worker/chronos-calculo').ResumenSemana; texto: string }>(`${base}/resumen-semanal`),
  mapa: () => api.get<Mapa>(`${base}/mapa`),
  casos: () => api.get<{ casos: Caso[] }>(`${base}/casos`),
  crearCaso: (b: Record<string, unknown>) => api.post<{ caso: Caso }>(`${base}/casos`, { cliente_id: uid(), ...b }),
  editarCaso: (id: string, b: Record<string, unknown>) => api.post<{ caso: Caso }>(`${base}/caso/${encodeURIComponent(id)}`, b),
  casoArc: (id: string, b: { fecha: string; hora: string }) => api.post<{ aviso_id: string; evento: string }>(`${base}/caso/${encodeURIComponent(id)}/arc`, b),
  responder: (b: { paquete_id: string; tarjeta_id: string; resultado: string }) =>
    api.post<{ vence?: string; intervalo?: number; repetido?: boolean }>(`${base}/repaso`, { cliente_id: uid(), ...b }),
  enviarPlan: (id: string, b: { inicio: string; hora: string; pasos: string[] }) =>
    api.post<{ creados: number; ya_enviados: number; enviados: { paso_id: string; aviso_id: string; evento: string | null }[] }>(`${base}/libro/${encodeURIComponent(id)}/plan`, b),
};

/** Lee lo que exportó CHRONOS v1.5: el respaldo (verifica su checksum SHA-256), el estado crudo o el HTML con el estado incrustado. */
export async function leerArchivoV15(texto: string): Promise<unknown> {
  const t = texto.trim();
  if (t.startsWith('<')) {
    const doc = new DOMParser().parseFromString(t, 'text/html');
    for (const s of Array.from(doc.querySelectorAll('script'))) {
      const c = (s.textContent ?? '').trim();
      if (s.type === 'application/json' && c.includes('schemaVersion')) return JSON.parse(c);
      const m = /(?:const|let|var)\s+\w*(?:STATE|State|state|DATA|Data)\w*\s*=\s*(\{[\s\S]*?\});\s*$/m.exec(c);
      if (m && m[1].includes('schemaVersion')) {
        try {
          return JSON.parse(m[1]);
        } catch {
          /* sigue buscando */
        }
      }
    }
    throw new Error('No encontré los datos de CHRONOS dentro de ese HTML. Exporta el respaldo desde v1.5 y súbelo aquí.');
  }
  let d: any;
  try {
    d = JSON.parse(t);
  } catch {
    throw new Error('El archivo no es JSON válido.');
  }
  if (d && d.schema === 'chronos.backup.v1' && d.checksum && d.state) {
    const calc = await sha256Texto(JSON.stringify(d.state));
    if (
      String(d.checksumAlgo ?? 'SHA-256')
        .toUpperCase()
        .replace('-', '') === 'SHA256' &&
      calc !== String(d.checksum).toLowerCase()
    )
      throw new Error('El respaldo está dañado o fue modificado: su checksum no coincide. No se importó nada.');
  }
  return d;
}

export async function sha256Texto(s: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Reduce una foto a JPEG de máximo 900 px de alto (portadas). */
export async function reducirImagen(f: File, alto = 900): Promise<string> {
  const bmp = await createImageBitmap(f);
  const escala = Math.min(1, alto / bmp.height);
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * escala);
  c.height = Math.round(bmp.height * escala);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  let q = 0.85;
  let uri = c.toDataURL('image/jpeg', q);
  while (uri.length > 500_000 && q > 0.4) uri = c.toDataURL('image/jpeg', (q -= 0.1));
  return uri;
}

export function descargar(nombre: string, contenido: string, tipo = 'application/json') {
  const u = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const a = document.createElement('a');
  a.href = u;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 2000);
}

/** Borradores protegidos (notas a medio escribir). */
export const borrador = {
  leer: (k: string) => {
    try {
      return localStorage.getItem(`chronos:borrador:${k}`) ?? '';
    } catch {
      return '';
    }
  },
  guardar: (k: string, v: string) => {
    try {
      if (v) localStorage.setItem(`chronos:borrador:${k}`, v);
      else localStorage.removeItem(`chronos:borrador:${k}`);
    } catch {
      /* sin almacenamiento */
    }
  },
};
