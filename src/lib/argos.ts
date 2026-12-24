// ARGOS · tipos del cliente e importador del paquete (ZIP) del dueño. El ZIP se lee en el dispositivo: los datos van
// directo a la base privada de STARK OS (con sesión) y nunca pasan por el repositorio ni por terceros.
import { api } from './api';

export interface AnioArgos {
  anio: number;
  soles: number;
  pen: number;
  usd: number;
  facturas: number;
  notas: number;
  por_emisor: { HIST: number; CC: number; CEE: number };
  cartera: number;
}
export interface ResumenArgos {
  importado: boolean;
  corte?: string;
  hoy?: string;
  tc?: number;
  total?: number;
  anios?: AnioArgos[];
  mismo_corte?: { anio: number; corte: string; soles: number }[];
  emisores?: { codigo: string; razon: string; ruc: string; activa: boolean; facturas: number; notas: number; desde: string | null; hasta: string | null }[];
  certificado?: boolean;
  incidencias?: number;
  cartera?: { anio: number; total: number; movimientos: { grupo: string; nombre: string; estado: string }[] };
  concentracion_top5?: number;
  ticket_promedio?: number;
  organizaciones?: number;
  top?: { grupo: string; nombre: string; soles: number }[];
  proximos?: { id: string; grupo: string; nombre: string; tipo: string; descripcion: string; fecha: string | null; monto: number | null; moneda: string | null; estado: string; vencido: boolean }[];
  documentos_pendientes?: number;
  revisiones?: number;
  sin_pdf?: number;
  ultima_importacion?: { momento: string; fuente: string; corte: string | null; filas: number; nuevos: number; repetidos: number; conflictos: number } | null;
}
export interface OrgLista {
  grupo: string;
  nombre: string;
  rucs: string[];
  clase: string;
  total: number;
  anios: Record<string, number>;
  facturas: number;
  primera: string;
  ultima: string;
  estado: string | null;
  categoria: string | null;
}
export interface FichaArgos {
  grupo: string;
  nombre: string;
  rucs: string[];
  org: Record<string, string | null> | null;
  total: number;
  pen: number;
  usd: number;
  anios: { anio: number; soles: number; facturas: number; notas: number; cartera: boolean }[];
  primera: string | null;
  ultima: string | null;
  comprobantes: {
    id: string;
    emisor: string;
    fecha: string;
    ruc: string;
    cliente: string;
    moneda: string;
    total: number;
    igv: number;
    base: number;
    pdf: string | null;
    notas: { id: string; fecha: string; base: number; total: number; pdf: string | null }[];
  }[];
  documentos: {
    id: string;
    tipo: string;
    titulo: string;
    estado: string;
    fecha: string | null;
    vigencia_desde: string | null;
    vigencia_hasta: string | null;
    renovacion_automatica: number | null;
    monto_c: number | null;
    moneda: string | null;
    numero: string | null;
    comprobante_id: string | null;
    archivo_sha: string | null;
    fuente: string;
    notas: string | null;
  }[];
  obligaciones: { id: string; parte: string; tipo: string; descripcion: string; fecha: string | null; monto: number | null; moneda: string | null; estado: string; evidencia: string | null }[];
  contactos: Contacto[];
  correos?: {
    id: string;
    buzon: string;
    responsable: string | null;
    carpeta: string;
    direccion: 'entrante' | 'saliente';
    fecha: string;
    de_nombre: string | null;
    de_correo: string | null;
    asunto: string | null;
    extracto: string | null;
    etiquetas: string[];
    adjuntos: { sha: string; nombre: string; disponible: boolean }[];
  }[];
}
export interface SeguimientoArgos {
  hoy: string;
  compromisos: { id: string; grupo: string; nombre: string; descripcion: string; fecha: string; monto: number | null; moneda: string | null; responsable: string; nivel: string }[];
  sin_respuesta: { hilo: string; asunto: string | null; de: string | null; nombre: string | null; grupo: string | null; responsables: string[]; desde: string; dias_habiles: number; nivel: string }[];
  por_responsable: Record<string, { atrasados: number; criticos: number; por_vencer: number; sin_respuesta: number }>;
  corrida: { inicio: string; fin: string | null; estado: string } | null;
}

const nf = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 });
export const dinero = (v: number, moneda = 'PEN', decimales = true) => `${moneda === 'USD' ? 'US$' : 'S/'} ${(decimales ? nf : nf0).format(v)}`;
export const fechaCorta = (f: string | null | undefined) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : '—');

/** CSV con comillas (como lo exporta Excel o Python), con o sin BOM. */
export function leerCsv(txt: string): Record<string, string>[] {
  const t = txt.replace(/^\uFEFF/, '');
  const filas: string[][] = [];
  let fila: string[] = [],
    celda = '',
    q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"' && t[i + 1] === '"') {
        celda += '"';
        i++;
      } else if (ch === '"') q = false;
      else celda += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      fila.push(celda);
      celda = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      fila.push(celda);
      filas.push(fila);
      fila = [];
      celda = '';
    } else celda += ch;
  }
  if (celda || fila.length) {
    fila.push(celda);
    filas.push(fila);
  }
  const [cab, ...resto] = filas.filter((f) => f.some((c) => c.trim()));
  return resto.map((f) => Object.fromEntries(cab.map((c, i) => [c.trim(), (f[i] ?? '').trim()])));
}

export type Contacto = {
  id: string;
  nombre: string;
  cargo: string | null;
  correo: string | null;
  telefono: string | null;
  fuente: string;
  notas: string | null;
  /** De dónde salió el cargo: «firma del correo del dd/mm/aaaa» o «ingresado por ti el dd/mm/aaaa». */
  cargo_fuente?: string | null;
  cargo_manual?: number;
};

export async function huella(datos: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', datos as unknown as ArrayBuffer);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

export interface Paquete {
  filas: Record<string, string>[];
  archivos: Map<string, Uint8Array>; // ruta relativa a privado/ (o a la raíz para expedientes) → bytes
  expedientes: Record<string, unknown>[];
  raiz: string;
}

/** Lee el ZIP del paquete ARGOS: privado/movimientos.csv, privado/pdf/** y expedientes/*.json (opcional). */
export async function leerPaquete(zip: Uint8Array): Promise<Paquete> {
  const { unzipSync, strFromU8 } = await import('fflate');
  const todo = unzipSync(zip, { filter: (f) => /(^|\/)privado\/|(^|\/)expedientes\/[^/]+\.json$/i.test(f.name) && !f.name.endsWith('/') });
  const nombres = Object.keys(todo);
  const csv = nombres.find((n) => /(^|\/)privado\/movimientos\.csv$/i.test(n));
  if (!csv) throw new Error('El ZIP no tiene privado/movimientos.csv. ¿Es el paquete de ARGOS?');
  const raiz = csv.slice(0, csv.length - 'movimientos.csv'.length); // …/privado/
  const archivos = new Map<string, Uint8Array>();
  for (const n of nombres) if (n.startsWith(raiz) && n !== csv) archivos.set(n.slice(raiz.length), todo[n]);
  const expedientes = nombres
    .filter((n) => /(^|\/)expedientes\/[^/]+\.json$/i.test(n))
    .map((n) => JSON.parse(strFromU8(todo[n])) as Record<string, unknown>);
  return { filas: leerCsv(strFromU8(todo[csv])), archivos, expedientes, raiz };
}

export interface ResultadoImportacion {
  importacion: string | null;
  simulacion: boolean;
  filas: number;
  nuevos: number;
  repetidos: number;
  conflictos: number;
  rechazos: { documento: string; motivo: string }[];
  pdf_pendientes: string[];
}

async function subirArchivo(sha: string, datos: Uint8Array, nombre: string, tipo = 'application/pdf') {
  const r = await fetch(`/api/private/argos/archivo/${sha}`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': tipo, 'X-Nombre': encodeURIComponent(nombre), 'X-Origen': 'paquete' },
    body: datos as unknown as BodyInit,
  });
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { message?: string }).message ?? 'No se pudo guardar un documento.');
}

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
};

/** Importa el paquete: simula, guarda comprobantes, sube los PDF que falten y carga los expedientes. */
export async function importarPaquete(p: Paquete, simular: boolean, avance: (t: string) => void): Promise<ResultadoImportacion & { expedientes: number; archivos: number }> {
  avance('Revisando los comprobantes…');
  const r = await api.post<ResultadoImportacion>('/api/private/argos/importar', { filas: p.filas, simular, fuente: 'paquete' });
  if (simular) return { ...r, expedientes: p.expedientes.length, archivos: 0 };
  const porSha = new Map(p.filas.map((f) => [f.sha256, f]));
  let subidos = 0;
  for (const sha of r.pdf_pendientes) {
    const f = porSha.get(sha);
    const datos = f ? p.archivos.get(f.archivo) : undefined;
    if (!f || !datos) continue;
    if ((await huella(datos)) !== sha) throw new Error(`El PDF de ${f.documento} no coincide con su huella: revisa el paquete.`);
    avance(`Guardando documentos originales… ${++subidos} de ${r.pdf_pendientes.length}`);
    await subirArchivo(sha, datos, `${f.documento}.pdf`);
  }
  for (const e of p.expedientes) {
    avance('Cargando expedientes…');
    // Los documentos del expediente traen la ruta del archivo dentro del paquete: se sube y se enlaza por huella.
    const docs = Array.isArray(e.documentos) ? (e.documentos as Record<string, unknown>[]) : [];
    for (const d of docs) {
      const ruta = typeof d.archivo === 'string' ? d.archivo.replace(/^privado\//, '') : null;
      const datos = ruta ? p.archivos.get(ruta) : undefined;
      if (!ruta || !datos) continue;
      const sha = await huella(datos);
      const ext = ruta.split('.').pop()!.toLowerCase();
      await subirArchivo(sha, datos, ruta.split('/').pop()!, MIME[ext] ?? 'application/octet-stream');
      d.archivo_sha = sha;
      subidos++;
    }
    await api.post('/api/private/argos/expediente', e);
  }
  return { ...r, expedientes: p.expedientes.length, archivos: subidos };
}
