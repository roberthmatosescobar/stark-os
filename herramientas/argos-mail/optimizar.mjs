// ARGOS Mail · Versión liviana de propuestas que CAENE envía, brochures de CAENE y estudios de CAENE Data (Ghostscript en WebAssembly, en la laptop).
// Solo propuestas: facturas, OC, contratos, constancias y todo lo demás se guardan siempre tal cual (valor de prueba).
const NO_ES = /factura|\bE0\d\d\b|\bF0\d\d\b|[EF]0\d\d[-_ ]\d|orden de compra|\bOC\b|\bHES\b|contrato|convenio|constancia|detracc|nota de cr/i;

/**
 * ¿Se guarda en versión liviana? (la misma regla que el servidor: worker/argos-propuestas.ts → seAligera).
 * Propuestas y cotizaciones que CAENE envía, brochures de CAENE y estudios o informes de CAENE Data.
 */
export function seAligera(nombre, asunto, direccion) {
  const n = String(nombre ?? ''),
    a = String(asunto ?? '');
  if (!/\.pdf$/i.test(n) || NO_ES.test(n)) return false;
  if (/brochure/i.test(n)) return true;
  if (/estudio|informe|reporte/i.test(n) && /caene[\s_-]*data/i.test(`${n} ${a}`)) return true;
  if (direccion !== 'saliente') return false;
  return /propuesta|cotizaci[oó]n|proposal/i.test(n) || (/propuesta|cotizaci[oó]n/i.test(a) && !NO_ES.test(a));
}
/** Compatibilidad: propuesta enviada por CAENE. */
export const esPropuesta = (nombre, asunto) => seAligera(nombre, asunto, 'saliente');

let cargar;
/**
 * Aligera un PDF (imágenes a calidad de pantalla, 150 ppp: se ve bien en el celular y en la laptop).
 * Devuelve el PDF liviano solo si baja al menos 15 %; si no, o si algo falla, devuelve null (se guarda el original).
 */
export async function aligerarPdf(bytes) {
  try {
    cargar ??= (await import('@okathira/ghostpdl-wasm')).default;
    const M = await cargar({ print: () => {}, printErr: () => {} }); // un módulo nuevo por archivo (Ghostscript no es reentrante)
    M.FS.writeFile('in.pdf', new Uint8Array(bytes));
    const code = M.callMain(['-sDEVICE=pdfwrite', '-dPDFSETTINGS=/ebook', '-dCompatibilityLevel=1.6', '-dDetectDuplicateImages=true', '-dNOPAUSE', '-dBATCH', '-dQUIET', '-dSAFER', '-sOutputFile=out.pdf', 'in.pdf']);
    if (code !== 0) return null;
    const out = Buffer.from(M.FS.readFile('out.pdf'));
    if (out.subarray(0, 4).toString() !== '%PDF' || out.length > bytes.length * 0.85) return null;
    return out;
  } catch {
    return null;
  }
}
