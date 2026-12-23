// Chronos 0.33.2 · PDF → capítulos de texto plano para el lector (como un EPUB), en tu iPhone.
// Se usa pdf.js solo para leer el texto; el armado de párrafos, encabezados y capítulos es nuestro y se prueba aparte.
// El total de páginas del PDF es un dato real del archivo: sirve para tu avance y para estimar cuándo terminas.
import type { CapituloEpub, LibroEpub } from './epub';

export type ItemPdf = { s: string; x: number; y: number; alto: number; ancho: number };
export type PaginaPdf = ItemPdf[];
export type LibroPdf = LibroEpub & { paginas: number };

const mediana = (xs: number[]) => {
  if (!xs.length) return 0;
  const o = [...xs].sort((a, b) => a - b);
  return o[Math.floor(o.length / 2)];
};

type Linea = { texto: string; y: number; alto: number; x: number };

/** Agrupa los trozos de texto de una página en líneas (de arriba hacia abajo). */
export function lineasDePagina(items: PaginaPdf): Linea[] {
  const xs = items.filter((i) => i.s.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
  const lineas: { items: ItemPdf[]; y: number; alto: number }[] = [];
  for (const it of xs) {
    const l = lineas.find((q) => Math.abs(q.y - it.y) < Math.max(2, Math.min(q.alto, it.alto) * 0.5));
    if (l) {
      l.items.push(it);
      l.alto = Math.max(l.alto, it.alto);
    } else lineas.push({ items: [it], y: it.y, alto: it.alto });
  }
  return lineas
    .sort((a, b) => b.y - a.y)
    .map((l) => {
      const its = l.items.sort((a, b) => a.x - b.x);
      let texto = '';
      let fin = -Infinity;
      for (const it of its) {
        const hueco = it.x - fin;
        if (texto && hueco > it.alto * 0.18 && !/\s$/.test(texto) && !/^\s/.test(it.s)) texto += ' ';
        texto += it.s;
        fin = it.x + it.ancho;
      }
      return { texto: texto.replace(/\s+/g, ' ').trim(), y: l.y, alto: l.alto, x: its[0].x };
    })
    .filter((l) => l.texto);
}

const clave = (t: string) =>
  t
    .toLowerCase()
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .trim();
const esNumeroDePagina = (t: string) => /^(\d{1,4}|[ivxlcdm]{1,7}|[-–—]\s*\d{1,4}\s*[-–—])$/i.test(t.trim());

/** Arma los bloques de todas las páginas: párrafos, títulos (letra más grande) y sin encabezados ni números de página. */
export function bloquesDePaginas(paginas: PaginaPdf[]): { bloques: CapituloEpub['bloques']; pagina: number[] }[] {
  const lineasPorPag = paginas.map(lineasDePagina);
  // Encabezados y pies que se repiten (título del libro, del capítulo con número de página…).
  const cuenta = new Map<string, number>();
  for (const ls of lineasPorPag) for (const l of new Set([...ls.slice(0, 1), ...ls.slice(-1)].map((q) => clave(q.texto)))) cuenta.set(l, (cuenta.get(l) ?? 0) + 1);
  const repetida = (t: string) => paginas.length >= 3 && (cuenta.get(clave(t)) ?? 0) >= Math.max(3, paginas.length * 0.4);
  const altos = lineasPorPag.flat().map((l) => l.alto);
  const cuerpo = mediana(altos) || 10;
  return lineasPorPag.map((ls) => {
    // Solo la primera y la última línea pueden ser encabezado o pie repetido; un número suelto arriba o abajo es número de página.
    const utiles = ls.filter((l, i) => !(((i < 2 || i >= ls.length - 2) && esNumeroDePagina(l.texto)) || ((i === 0 || i === ls.length - 1) && repetida(l.texto))));
    const saltos = utiles.slice(1).map((l, i) => utiles[i].y - l.y).filter((d) => d > 0);
    const paso = mediana(saltos) || cuerpo * 1.2;
    const bloques: CapituloEpub['bloques'] = [];
    let actual: { k: 'h' | 'p'; x: string } | null = null;
    utiles.forEach((l, i) => {
      const titulo = l.alto >= cuerpo * 1.25 && l.texto.length <= 140;
      const salto = i > 0 ? utiles[i - 1].y - l.y : 0;
      const nuevo = !actual || titulo !== (actual.k === 'h') || salto > paso * 1.45 || (actual.k === 'p' && /[.!?»”"]$/.test(actual.x) && l.x > (utiles[i - 1]?.x ?? 0) + cuerpo * 0.8);
      if (nuevo) {
        if (actual) bloques.push(actual);
        actual = { k: titulo ? 'h' : 'p', x: l.texto };
      } else if (actual) actual.x = /[A-Za-zÁÉÍÓÚáéíóúñÑ]-$/.test(actual.x) && /^[a-záéíóúñ]/.test(l.texto) ? actual.x.slice(0, -1) + l.texto : `${actual.x} ${l.texto}`;
    });
    if (actual) bloques.push(actual);
    return { bloques, pagina: [] };
  });
}

/** Une las páginas en capítulos: por el índice del PDF si lo tiene; si no, de 10 en 10 páginas. */
export function capitulosDePdf(paginas: PaginaPdf[], indice: { titulo: string; pagina: number }[]): CapituloEpub[] {
  const porPag = bloquesDePaginas(paginas).map((p) => p.bloques);
  // Un párrafo que sigue en la página siguiente (no termina en punto y la siguiente empieza en minúscula) se une.
  for (let i = 0; i + 1 < porPag.length; i++) {
    const a = porPag[i][porPag[i].length - 1], b = porPag[i + 1][0];
    if (a && b && a.k === 'p' && b.k === 'p' && !/[.!?»”":]$/.test(a.x) && /^[a-záéíóúñ]/.test(b.x)) {
      a.x = /[A-Za-zÁÉÍÓÚáéíóúñÑ]-$/.test(a.x) ? a.x.slice(0, -1) + b.x : `${a.x} ${b.x}`;
      porPag[i + 1].shift();
    }
  }
  const cortes = [...new Map(indice.filter((c) => c.pagina >= 0 && c.pagina < paginas.length && c.titulo.trim()).map((c) => [c.pagina, c.titulo.trim()])).entries()].sort((a, b) => a[0] - b[0]);
  const grupos: { titulo: string; desde: number; hasta: number }[] = [];
  if (cortes.length >= 2) {
    if (cortes[0][0] > 0) grupos.push({ titulo: 'Inicio', desde: 0, hasta: cortes[0][0] });
    cortes.forEach(([p, t], i) => grupos.push({ titulo: t.slice(0, 300), desde: p, hasta: i + 1 < cortes.length ? cortes[i + 1][0] : paginas.length }));
  } else for (let p = 0; p < paginas.length; p += 10) grupos.push({ titulo: `Págs. ${p + 1}–${Math.min(p + 10, paginas.length)}`, desde: p, hasta: Math.min(p + 10, paginas.length) });
  return grupos
    .map((g) => ({ titulo: g.titulo, bloques: porPag.slice(g.desde, g.hasta).flat().filter((b) => b.x.length <= 20000) }))
    .filter((c) => c.bloques.length);
}

/** Lee un PDF con pdf.js (cargado solo al usarlo) y lo convierte en capítulos. */
export async function convertirPdf(bytes: Uint8Array): Promise<LibroPdf> {
  const pdfjs = await import('pdfjs-dist');
  const trabajador = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = trabajador;
  const doc = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: true }).promise;
  try {
    const paginas: PaginaPdf[] = [];
    let letras = 0;
    for (let i = 1; i <= doc.numPages; i++) {
      const pag = await doc.getPage(i);
      const tc = await pag.getTextContent();
      const items: PaginaPdf = [];
      for (const it of tc.items as { str?: string; transform?: number[]; width?: number; height?: number }[]) {
        if (!it.str || !it.transform) continue;
        const [, , c, d, e, f] = it.transform;
        items.push({ s: it.str, x: e, y: f, alto: Math.hypot(c, d) || it.height || 10, ancho: it.width ?? 0 });
        letras += it.str.length;
      }
      paginas.push(items);
      pag.cleanup();
    }
    if (letras < Math.max(200, doc.numPages * 20)) throw new Error('Este PDF no tiene texto seleccionable (parece escaneado), así que no puedo leerlo aquí.');
    const indice: { titulo: string; pagina: number }[] = [];
    const contorno = ((await doc.getOutline().catch(() => null)) ?? []) as { title: string; dest: unknown }[];
    for (const o of contorno.slice(0, 600)) {
      try {
        const dest = typeof o.dest === 'string' ? await doc.getDestination(o.dest) : (o.dest as unknown[] | null);
        if (dest?.[0]) indice.push({ titulo: o.title, pagina: await doc.getPageIndex(dest[0] as never) });
      } catch {
        /* una entrada del índice sin destino no impide leer el libro */
      }
    }
    const meta = (await doc.getMetadata().catch(() => null))?.info as { Title?: string; Author?: string } | undefined;
    const capitulos = capitulosDePdf(paginas, indice);
    if (!capitulos.length) throw new Error('No encontré texto para leer en este PDF.');
    return { titulo: meta?.Title?.trim() || null, autor: meta?.Author?.trim() || null, capitulos, paginas: doc.numPages };
  } finally {
    void doc.destroy();
  }
}
