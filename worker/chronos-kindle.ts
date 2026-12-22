// Chronos (0.30) · importación de subrayados de Kindle. Funciones puras (se usan en la app y en las pruebas).
// Acepta los dos formatos reales: el cuaderno exportado desde la app de Kindle (HTML que llega por correo)
// y el archivo «My Clippings.txt» de los lectores Kindle. Entiende las etiquetas en español y en inglés.
import { normalizar } from './chronos-calculo';

export interface Subrayado {
  libro: string;
  autor: string | null;
  tipo: 'cita' | 'nota';
  texto: string;
  pagina: string | null; // «p. 23», «Pos. 345» o null
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const limpiar = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
      e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENTIDADES[e.toLowerCase()] ?? m),
    )
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();

/** «Página 23 · Posición 345», «Page 23 · Location 345», «posición 345-346» → «p. 23» o «Pos. 345». */
export function ubicacionKindle(cabecera: string): string | null {
  const t = normalizar(cabecera);
  const pag = /(?:pagina|page)\s+([0-9ivxlc]+)/.exec(t);
  if (pag) return `p. ${pag[1]}`;
  const pos = /(?:posicion|location|loc\.?)\s+(\d+)/.exec(t);
  if (pos) return `Pos. ${pos[1]}`;
  return null;
}
const esNota = (cabecera: string) => /^(nota|note)\b/.test(normalizar(cabecera));
const esMarcador = (cabecera: string) => /(marcador|bookmark)/.test(normalizar(cabecera));

/** Cuaderno exportado desde la app (HTML). Tolera el HTML mal cerrado que genera Kindle. */
export function leerCuadernoKindle(html: string): Subrayado[] {
  // Solo los bloques que importan: el color del subrayado viene en un <span> con clase propia y no debe cortar la cabecera.
  const marcas = [...html.matchAll(/<(div|h[1-6])[^>]*class\s*=\s*["'](bookTitle|authors|sectionHeading|noteHeading|noteText)["'][^>]*>/gi)];
  const bloques = marcas.map((m, i) => {
    const desde = m.index! + m[0].length;
    const hasta = i + 1 < marcas.length ? marcas[i + 1].index! : html.length;
    return { clase: m[2].trim(), texto: limpiar(html.slice(desde, hasta)) };
  });
  const titulo = bloques.find((b) => b.clase === 'bookTitle')?.texto ?? '';
  const autor = bloques.find((b) => b.clase === 'authors')?.texto || null;
  const r: Subrayado[] = [];
  let cabecera: string | null = null;
  for (const b of bloques) {
    if (b.clase === 'noteHeading') cabecera = b.texto;
    else if (b.clase === 'noteText' && cabecera !== null) {
      if (b.texto && !esMarcador(cabecera)) r.push({ libro: titulo, autor, tipo: esNota(cabecera) ? 'nota' : 'cita', texto: b.texto, pagina: ubicacionKindle(cabecera) });
      cabecera = null;
    }
  }
  return r;
}

/** «My Clippings.txt»: entradas separadas por «==========». Puede traer muchos libros. */
export function leerClippings(txt: string): Subrayado[] {
  const r: Subrayado[] = [];
  for (const entrada of txt.replace(/^\uFEFF/, '').split(/\r?\n?={8,}\r?\n?/)) {
    const lineas = entrada.split(/\r?\n/).map((x) => x.replace(/^\uFEFF/, '').trim());
    while (lineas.length && !lineas[0]) lineas.shift();
    if (lineas.length < 3) continue;
    const [cab, meta, ...resto] = lineas;
    if (!meta.startsWith('-') || esMarcador(meta)) continue;
    const texto = resto.join('\n').trim();
    if (!texto) continue;
    const m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(cab);
    const tipoNota = /(tu nota|your note|\bnota\b|\bnote\b)/.test(normalizar(meta)) && !/(subrayado|highlight)/.test(normalizar(meta));
    r.push({ libro: (m ? m[1] : cab).trim(), autor: m ? m[2].trim() || null : null, tipo: tipoNota ? 'nota' : 'cita', texto, pagina: ubicacionKindle(meta) });
  }
  return r;
}

/** Detecta el formato y lee. */
export function leerKindle(contenido: string): Subrayado[] {
  return /class\s*=\s*["']noteText/i.test(contenido) ? leerCuadernoKindle(contenido) : leerClippings(contenido);
}

/** Títulos distintos que trae el archivo, con cuántos subrayados tiene cada uno. */
export function librosDe(s: Subrayado[]): { libro: string; autor: string | null; n: number }[] {
  const m = new Map<string, { libro: string; autor: string | null; n: number }>();
  for (const x of s) {
    const k = normalizar(x.libro);
    const e = m.get(k) ?? { libro: x.libro, autor: x.autor, n: 0 };
    e.n++;
    m.set(k, e);
  }
  return [...m.values()].sort((a, b) => b.n - a.n);
}

/** ¿Este título de Kindle es el mismo libro? (Kindle suele añadir subtítulos o la edición.) */
export function mismoLibro(kindle: string, titulo: string): boolean {
  const a = normalizar(kindle).replace(/[^a-z0-9 ]/g, '');
  const b = normalizar(titulo).replace(/[^a-z0-9 ]/g, '');
  return !!a && !!b && (a.startsWith(b) || b.startsWith(a));
}
