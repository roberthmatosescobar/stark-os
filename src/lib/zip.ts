// ZIP mínimo sin compresión (método «store»), para respaldar grabaciones que ya vienen comprimidas (m4a/webm).
// Solo lee ZIP «store» como los que crea esta misma función.

const TABLA = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABLA[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export async function crearZip(archivos: { nombre: string; datos: Uint8Array | Blob }[]): Promise<Blob> {
  const enc = new TextEncoder();
  const partes: BlobPart[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const a of archivos) {
    const datos: Uint8Array<ArrayBuffer> = a.datos instanceof Blob ? new Uint8Array(await a.datos.arrayBuffer()) : new Uint8Array(a.datos);
    const nombre = enc.encode(a.nombre);
    const crc = crc32(datos);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nombres en UTF-8
    local.setUint32(14, crc, true);
    local.setUint32(18, datos.length, true);
    local.setUint32(22, datos.length, true);
    local.setUint16(26, nombre.length, true);
    partes.push(local.buffer, nombre, datos);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, datos.length, true);
    c.setUint32(24, datos.length, true);
    c.setUint16(28, nombre.length, true);
    c.setUint32(42, offset, true);
    const cab = new Uint8Array(46 + nombre.length);
    cab.set(new Uint8Array(c.buffer));
    cab.set(nombre, 46);
    central.push(cab);
    offset += 30 + nombre.length + datos.length;
  }
  const tam = central.reduce((n, c) => n + c.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, archivos.length, true);
  fin.setUint16(10, archivos.length, true);
  fin.setUint32(12, tam, true);
  fin.setUint32(16, offset, true);
  return new Blob([...partes, ...central, fin.buffer], { type: 'application/zip' });
}

/** Lee los archivos de un ZIP «store». Lanza un error si el archivo usa compresión o está dañado. */
export async function leerZip(blob: Blob): Promise<{ nombre: string; datos: Uint8Array<ArrayBuffer> }[]> {
  const b = new Uint8Array(await blob.arrayBuffer());
  const v = new DataView(b.buffer);
  let fin = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--)
    if (v.getUint32(i, true) === 0x06054b50) {
      fin = i;
      break;
    }
  if (fin < 0) throw new Error('No es un archivo ZIP.');
  const n = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  const dec = new TextDecoder();
  const out: { nombre: string; datos: Uint8Array<ArrayBuffer> }[] = [];
  for (let k = 0; k < n; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('El ZIP está dañado.');
    const metodo = v.getUint16(p + 10, true);
    const tam = v.getUint32(p + 20, true);
    const ln = v.getUint16(p + 28, true);
    const le = v.getUint16(p + 30, true);
    const lc = v.getUint16(p + 32, true);
    const off = v.getUint32(p + 42, true);
    const nombre = dec.decode(b.subarray(p + 46, p + 46 + ln));
    if (metodo !== 0) throw new Error('Este respaldo está comprimido; usa uno creado por STARK OS.');
    const inicio = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
    const datos = b.slice(inicio, inicio + tam);
    if (crc32(datos) !== v.getUint32(p + 16, true)) throw new Error(`El archivo ${nombre} está dañado.`);
    out.push({ nombre, datos });
    p += 46 + ln + le + lc;
  }
  return out;
}
