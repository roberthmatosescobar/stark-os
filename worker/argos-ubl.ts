// ARGOS · comprobantes desde el XML oficial (UBL 2.1 de SUNAT) que llega por correo (0.45). PRIVADO.
// Las facturas y notas de crédito que emites te llegan al correo con su PDF y un ZIP con el XML. ARGOS Mail (en la
// laptop) abre el ZIP en memoria y manda aquí solo el texto XML; este módulo lo lee y lo registra con la misma
// importación de ARGOS: lo idéntico cuenta como repetido y lo distinto no se pisa, va a revisión.
// El XML es el documento oficial: RUC, serie y número, fecha, moneda, total e IGV salen tal cual, sin estimar nada.
import type { Env } from './env';
import { EMISORES, type Emisor } from './argos-calculo';
import { importar } from './argos';

const MAX_XML = 400_000;
const MAX_ITEMS = 20;

export interface Ubl {
  clase: 'Invoice' | 'CreditNote';
  /** '01' factura, '03' boleta (solo facturas); las NC no lo traen. */
  tipoCodigo: string | null;
  serie: string;
  numero: number;
  fecha: string;
  moneda: string;
  total: string;
  igv: string;
  emisorRuc: string;
  clienteDoc: string;
  clienteNombre: string;
  /** Factura que modifica una NC («E001-324»). */
  referencia: string | null;
}

const entidades = (t: string) =>
  t
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&')
    .trim();

/** Contenido del primer elemento con ese nombre local (sin importar el prefijo cbc:, cac:…). */
function bloque(xml: string | null, nombre: string): string | null {
  if (!xml) return null;
  const m = new RegExp(`<(?:[\\w.-]+:)?${nombre}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w.-]+:)?${nombre}>`).exec(xml);
  return m ? m[1] : null;
}
const valor = (xml: string | null, ...ruta: string[]) => {
  let x = xml;
  for (const r of ruta) x = bloque(x, r);
  return x == null ? null : entidades(x);
};

/** Lee un XML UBL de SUNAT. Devuelve un texto con el motivo si no es un comprobante que se pueda registrar. */
export function leerUbl(texto: string): Ubl | string {
  if (typeof texto !== 'string' || !texto.length) return 'XML vacío';
  if (texto.length > MAX_XML) return 'XML demasiado grande';
  if (/<!DOCTYPE|<!ENTITY/i.test(texto)) return 'XML con declaraciones no admitidas';
  // La firma digital y las extensiones repiten identificadores: se quitan antes de leer.
  const xml = texto.replace(/<(?:[\w.-]+:)?UBLExtensions[\s\S]*?<\/(?:[\w.-]+:)?UBLExtensions>/g, '').replace(/<(?:[\w.-]+:)?Signature(?:\s[^>]*)?>[\s\S]*?<\/(?:[\w.-]+:)?Signature>/g, '');
  const raiz = /<(?:[\w.-]+:)?(Invoice|CreditNote)[\s>]/.exec(xml)?.[1] as Ubl['clase'] | undefined;
  if (!raiz) return 'No es una factura ni una nota de crédito';
  // El ID del documento es el primero que queda fuera de los bloques (tras quitar firma y extensiones).
  const cabecera = xml.split(/<(?:[\w.-]+:)?(?:AccountingSupplierParty|InvoiceLine|CreditNoteLine|BillingReference|DespatchDocumentReference|AdditionalDocumentReference)[\s>]/)[0];
  const doc = valor(cabecera, 'ID') ?? '';
  const sn = /^([A-Z0-9]{4})-0*(\d{1,8})$/.exec(doc);
  if (!sn) return `Serie y número no reconocidos (${doc.slice(0, 20)})`;
  const fecha = valor(cabecera, 'IssueDate') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return 'Fecha de emisión no válida';
  const proveedor = bloque(xml, 'AccountingSupplierParty');
  const cliente = bloque(xml, 'AccountingCustomerParty');
  // UBL 2.1 usa PartyIdentification; los XML antiguos (2.0), CustomerAssignedAccountID.
  const emisorRuc = valor(proveedor, 'PartyIdentification', 'ID') ?? valor(proveedor, 'CustomerAssignedAccountID') ?? '';
  const clienteDoc = valor(cliente, 'PartyIdentification', 'ID') ?? valor(cliente, 'CustomerAssignedAccountID') ?? '';
  const clienteNombre = valor(cliente, 'PartyLegalEntity', 'RegistrationName') ?? valor(cliente, 'RegistrationName') ?? '';
  const totales = bloque(xml, 'LegalMonetaryTotal') ?? bloque(xml, 'RequestedMonetaryTotal');
  const total = valor(totales, 'PayableAmount') ?? '';
  const igv = valor(bloque(xml, 'TaxTotal'), 'TaxAmount') ?? '0';
  const moneda = valor(cabecera, 'DocumentCurrencyCode') ?? /currencyID="([A-Z]{3})"/.exec(totales ?? '')?.[1] ?? '';
  const ref = valor(bloque(xml, 'BillingReference'), 'InvoiceDocumentReference', 'ID');
  const refSn = ref ? /^([A-Z0-9]{4})-0*(\d{1,8})$/.exec(ref) : null;
  return {
    clase: raiz,
    tipoCodigo: raiz === 'Invoice' ? valor(cabecera, 'InvoiceTypeCode') : null,
    serie: sn[1],
    numero: Number(sn[2]),
    fecha,
    moneda,
    total,
    igv,
    emisorRuc,
    clienteDoc,
    clienteNombre,
    referencia: refSn ? `${refSn[1]}-${Number(refSn[2])}` : null,
  };
}

/**
 * ¿Este nombre de archivo es el de ese comprobante? SUNAT nombra los PDF como «FACTURAE001-3410000000001» (serie y
 * número pegados al RUC del emisor) o «PDF-DOC-E001-323…»: tras el número solo puede venir un no-dígito o el RUC.
 */
export function nombreEs(nombre: string, u: Pick<Ubl, 'serie' | 'numero'>, rucEmisor?: string): boolean {
  const n = nombre.toUpperCase();
  const fin = rucEmisor ? `(?:\\D|${rucEmisor}|$)` : '(?:\\D|$)';
  return new RegExp(`${u.serie}[^A-Z0-9]*0*${u.numero}${fin}`).test(n);
}

/** El PDF del mismo correo: el que lleva la serie y el número en el nombre, o el único que haya. */
export function pdfDe(u: Pick<Ubl, 'serie' | 'numero'>, pdfs: { sha: string; nombre: string }[], rucEmisor?: string): string | null {
  const validos = pdfs.filter((p) => /^[0-9a-f]{64}$/.test(p.sha));
  return validos.find((p) => nombreEs(p.nombre, u, rucEmisor))?.sha ?? (validos.length === 1 ? validos[0].sha : null);
}

/**
 * SUNAT a veces envía el ZIP y el PDF en correos separados: los comprobantes que entraron desde el correo sin PDF
 * lo buscan entre los adjuntos ya guardados (por serie, número y RUC en el nombre). Solo enlaza si hay uno solo.
 */
export async function enlazarPdfs(env: Env): Promise<number> {
  const sin = (
    await env.DB.prepare("SELECT id, emisor FROM ar_comprobante WHERE fuente = 'correo' AND archivo_sha IS NULL ORDER BY fecha DESC LIMIT 50").all<{ id: string; emisor: Emisor }>()
  ).results;
  let enlazados = 0;
  for (const c of sin) {
    const m = /^[A-Z]+-(?:NC-)?([A-Z0-9]{4})-(\d+)$/.exec(c.id);
    if (!m) continue;
    const u = { serie: m[1], numero: Number(m[2]) };
    const candidatos = (
      await env.DB.prepare("SELECT DISTINCT a.sha, a.nombre FROM ar_correo_adjunto a JOIN ar_archivo f ON f.sha = a.sha AND f.completo = 1 WHERE a.nombre LIKE ?1 LIMIT 20")
        .bind(`%${u.serie}%${u.numero}%`)
        .all<{ sha: string; nombre: string }>()
    ).results.filter((p) => nombreEs(p.nombre, u, EMISORES[c.emisor]?.ruc));
    const unicos = [...new Set(candidatos.map((p) => p.sha))];
    if (unicos.length !== 1) continue;
    await env.DB.prepare('UPDATE ar_comprobante SET archivo_sha = ?2 WHERE id = ?1 AND archivo_sha IS NULL').bind(c.id, unicos[0]).run();
    enlazados++;
  }
  return enlazados;
}

/**
 * POST /api/argos-mail/comprobantes · { items: [{ xml, pdfs: [{ sha, nombre }] }] }
 * Solo entran los comprobantes emitidos por las empresas de CAENE (por su RUC). Los de proveedores y las boletas
 * se cuentan como omitidos, sin error.
 */
export async function comprobantesDeCorreo(env: Env, b: Record<string, unknown>) {
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, MAX_ITEMS) as { xml?: unknown; pdfs?: unknown }[];
  const porRuc = new Map(Object.entries(EMISORES).map(([k, v]) => [v.ruc, k as Emisor]));
  const filas: Record<string, unknown>[] = [];
  const omitidos: { motivo: string }[] = [];
  for (const it of items) {
    const u = leerUbl(String(it.xml ?? ''));
    if (typeof u === 'string') {
      omitidos.push({ motivo: u });
      continue;
    }
    const emisor = porRuc.get(u.emisorRuc);
    if (!emisor) {
      omitidos.push({ motivo: 'No lo emitió una empresa de CAENE' });
      continue;
    }
    if (u.clase === 'Invoice' && u.tipoCodigo && u.tipoCodigo !== '01') {
      omitidos.push({ motivo: 'Boleta u otro tipo: ARGOS registra facturas y notas de crédito' });
      continue;
    }
    // Grupo comercial y clase: los mismos que ya tenga ese cliente en ARGOS; si es nuevo, su propio RUC.
    const previo = await env.DB.prepare('SELECT grupo, clase FROM ar_comprobante WHERE ruc = ?1 ORDER BY fecha DESC LIMIT 1').bind(u.clienteDoc).first<{ grupo: string; clase: string }>();
    const nc = u.clase === 'CreditNote';
    const pdfs = (Array.isArray(it.pdfs) ? it.pdfs : []).filter((p): p is { sha: string; nombre: string } => typeof p?.sha === 'string' && typeof p?.nombre === 'string');
    filas.push({
      empresa: emisor,
      tipo: nc ? 'NC' : 'FE',
      documento: `${emisor}-${nc ? 'NC-' : ''}${u.serie}-${u.numero}`,
      fecha: u.fecha,
      ruc: u.clienteDoc,
      cliente: u.clienteNombre,
      grupo: previo?.grupo ?? u.clienteDoc,
      clase: previo?.clase ?? (u.clienteDoc.startsWith('20') ? 'organizacion' : 'persona'),
      moneda: u.moneda,
      total: u.total,
      igv: u.igv,
      referencia: nc && u.referencia ? `${emisor}-${u.referencia}` : null,
      sha256: pdfDe(u, pdfs, u.emisorRuc),
    });
  }
  if (!filas.length) return { nuevos: 0, repetidos: 0, conflictos: 0, omitidos, pdf_enlazados: await enlazarPdfs(env) };
  const r = await importar(env, { filas, fuente: 'correo' });
  if ('error' in r) return { nuevos: 0, repetidos: 0, conflictos: 0, omitidos, error: r.error };
  return { ...r, omitidos, pdf_enlazados: await enlazarPdfs(env) };
}
