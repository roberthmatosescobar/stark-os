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
export interface FrescuraArgos {
  ultima: { id: string; fecha: string } | null;
  correo: { fecha: string; estado: string } | null;
  dias_sin_correo: number | null;
  sin_importar: { id: string; fecha: string }[];
}
export interface ResumenArgos {
  frescura?: FrescuraArgos;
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
    cobro?: CobroFactura | null;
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
  sin_respuesta: { hilo: string; asunto: string | null; de: string | null; nombre: string | null; grupo: string | null; responsables: string[]; desde: string; dias_habiles: number; nivel: string; motivo?: 'pedido' | 'accion' }[];
  por_responsable: Record<string, { atrasados: number; criticos: number; por_vencer: number; sin_respuesta: number }>;
  buzones?: Record<string, { ultimo: string; recibidos_30d: number; enviados_30d: number }>;
  corrida: { inicio: string; fin: string | null; estado: string } | null;
  atendidos?: { hilo: string; desde: string; nota: string; asunto: string | null; grupo: string | null; creado: string }[];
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

export type EstadoCobro = 'cobrada' | 'parcial' | 'por_confirmar' | 'programada' | 'vencida' | 'por_vencer' | 'sin_evidencia' | 'anulada';
export type EvidenciaCobro = {
  id: string;
  tipo: 'detraccion' | 'pago' | 'programado' | 'manual';
  monto: number | null;
  moneda: string | null;
  fecha: string | null;
  referencia: string | null;
  confianza: 'alta' | 'media';
  estado: 'detectado' | 'confirmado' | 'descartado';
  archivo_sha: string | null;
  correo_id: string | null;
  fuente: string;
};
export type CobroFactura = {
  estado: EstadoCobro;
  esperado: number;
  cobrado: number;
  falta: number;
  dias: number | null;
  vence: string | null;
  detraccion: number | null;
  forma_pago: string | null;
  evidencias: EvidenciaCobro[];
};
export interface CobranzaArgos {
  anio: number | null;
  anios: number[];
  hoy: string;
  totales: { facturado: number; cobrado: number; por_confirmar: number; vencido: number; por_vencer: number; sin_fecha: number; programado: number };
  facturas: Partial<Record<EstadoCobro, number>>;
  organizaciones: { grupo: string; nombre: string; vencido: number; por_vencer: number; sin_fecha: number; por_confirmar: number; facturas: number; dias_max: number | null }[];
  por_confirmar: (EvidenciaCobro & { comprobante_id: string; nombre: string; grupo: string; total: number; moneda_factura: string })[];
  vencidas: { id: string; grupo: string; nombre: string; fecha: string; vence: string; dias: number; falta: number; moneda: string; estado: EstadoCobro }[];
  documentos: { por_leer: number; leidos: Record<string, number> };
}

/** Texto de un PDF, línea por línea (pdf.js, solo al usarlo). Un PDF escaneado devuelve texto vacío. */
async function textoDePdf(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  const { lineasDePagina } = await import('./pdf');
  const doc = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: true }).promise;
  try {
    const out: string[] = [];
    for (let i = 1; i <= Math.min(doc.numPages, 15); i++) {
      const pag = await doc.getPage(i);
      const tc = await pag.getTextContent();
      const items = (tc.items as { str?: string; transform?: number[]; width?: number; height?: number }[])
        .filter((it) => it.str && it.transform)
        .map((it) => ({ s: it.str!, x: it.transform![4], y: it.transform![5], alto: Math.hypot(it.transform![2], it.transform![3]) || it.height || 10, ancho: it.width ?? 0 }));
      out.push(lineasDePagina(items).map((l) => l.texto).join('\n'));
      pag.cleanup();
    }
    return out.join('\n').slice(0, 20000);
  } finally {
    void doc.destroy();
  }
}

/**
 * Lee en tu navegador los PDF guardados que aún no se han leído (facturas y adjuntos de correo) y manda solo su texto.
 * De ahí salen la forma de pago, el vencimiento, la detracción y las evidencias de cobro.
 */
export async function leerDocumentos(avance: (hechos: number, total: number) => void, seguir: () => boolean = () => true) {
  let hechos = 0;
  let total = 0;
  for (let vuelta = 0; vuelta < 200 && seguir(); vuelta++) {
    const p = await api.get<{ pendientes: { sha: string; nombre: string }[]; total: number }>('/api/private/argos/textos/pendientes');
    if (!total) total = p.total;
    if (!p.pendientes.length) break;
    for (let i = 0; i < p.pendientes.length && seguir(); i += 5) {
      const lote: { sha: string; texto: string }[] = [];
      for (const d of p.pendientes.slice(i, i + 5)) {
        let texto = '';
        try {
          const r = await fetch(`/api/private/argos/archivo/${d.sha}`, { credentials: 'same-origin' });
          if (r.ok) texto = await textoDePdf(new Uint8Array(await r.arrayBuffer()));
        } catch {
          texto = ''; // dañado o protegido: queda leído (sin texto) para no repetirlo
        }
        lote.push({ sha: d.sha, texto });
      }
      await api.post('/api/private/argos/textos', { items: lote });
      hechos += lote.length;
      avance(hechos, Math.max(total, hechos));
    }
  }
  return hechos;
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
