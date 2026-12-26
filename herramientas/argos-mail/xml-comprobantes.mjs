// ARGOS Mail · XML de facturas y notas de crédito que llegan en un ZIP (o sueltos) junto al PDF.
// Solo descomprime en memoria y toma archivos .xml pequeños: no ejecuta ni abre nada más, y no escribe en disco.
import { unzipSync } from 'fflate';

const MAX_ZIP = 5 * 1024 * 1024;
const MAX_XML = 400 * 1024;
const MAX_POR_CORREO = 10;
const ES_UBL = /<(?:[\w.-]+:)?(Invoice|CreditNote)[\s>]/;

const esZip = (b) => b?.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;

/** Textos XML de comprobantes electrónicos (UBL) entre los adjuntos de un correo. */
export function xmlsDeComprobantes(adjuntos) {
  const xmls = [];
  for (const a of adjuntos ?? []) {
    if (xmls.length >= MAX_POR_CORREO) break;
    const nombre = String(a.nombre ?? '').toLowerCase();
    const b = a.contenido;
    if (!b?.length) continue;
    try {
      if (nombre.endsWith('.xml') && b.length <= MAX_XML) {
        const t = Buffer.from(b).toString('utf8');
        if (ES_UBL.test(t)) xmls.push(t);
      } else if ((nombre.endsWith('.zip') || esZip(b)) && b.length <= MAX_ZIP && esZip(b)) {
        // El filtro corre antes de descomprimir: se ignora todo lo que no sea un .xml de tamaño razonable.
        const archivos = unzipSync(new Uint8Array(b), { filter: (f) => /\.xml$/i.test(f.name) && !f.name.includes('..') && f.originalSize <= MAX_XML });
        for (const datos of Object.values(archivos)) {
          if (xmls.length >= MAX_POR_CORREO) break;
          const t = Buffer.from(datos).toString('utf8');
          if (ES_UBL.test(t)) xmls.push(t);
        }
      }
    } catch {
      // ZIP dañado o protegido: se omite sin detener la lectura.
    }
  }
  return xmls;
}
