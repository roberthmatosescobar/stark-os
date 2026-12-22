// Chronos 0.32 · Conversión de un EPUB a capítulos de texto plano, en tu navegador.
// El EPUB nunca sale de tu iPhone tal cual: solo se envía su texto, como bloques (título, párrafo o cita), sin HTML
// ni imágenes. La misma función se usa en las pruebas y en el script que prepara los libros del repositorio privado.
import { unzipSync, strFromU8 } from 'fflate';

export type BloqueEpub = { k: 'h' | 'p' | 'q'; x: string };
export type CapituloEpub = { titulo: string; bloques: BloqueEpub[] };
export type LibroEpub = { titulo: string | null; autor: string | null; capitulos: CapituloEpub[] };
type Parser = { parseFromString(s: string, tipo: string): Document };

const MAX_BLOQUE = 20_000;
const MAX_CAPITULOS = 600;
const BLOQUES = new Set(['p', 'div', 'section', 'article', 'blockquote', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'table', 'tr', 'td', 'th', 'tbody', 'thead', 'dl', 'dt', 'dd', 'figure', 'figcaption', 'aside', 'header', 'footer', 'main', 'center', 'hr', 'nav']);
const OMITIR = new Set(['script', 'style', 'head', 'title', 'svg', 'img', 'math', 'audio', 'video', 'object', 'iframe', 'button', 'input', 'select', 'textarea']);

const local = (el: Element) => (el.localName || el.tagName || '').toLowerCase().replace(/^.*:/, '');
const limpio = (s: string) => s.replace(/\u00ad/g, '').replace(/[\u200b\ufeff]/g, '').replace(/\s+/g, ' ').trim();
function porEtiqueta(doc: Document | Element, nombre: string): Element[] {
  const n = nombre.toLowerCase();
  return Array.from(doc.querySelectorAll('*')).filter((e) => local(e) === n);
}
function ruta(base: string, href: string): string {
  const partes = (base ? base.split('/') : []).concat(decodeURIComponent(href.split('#')[0]).split('/'));
  const out: string[] = [];
  for (const p of partes) {
    if (p === '..') out.pop();
    else if (p && p !== '.') out.push(p);
  }
  return out.join('/');
}

/** Bloques de texto de un documento XHTML, en orden. */
export function bloquesDeHtml(html: string, parser: Parser): BloqueEpub[] {
  const doc = parser.parseFromString(html, 'text/html');
  const raiz = porEtiqueta(doc, 'body')[0] ?? doc.documentElement;
  const out: BloqueEpub[] = [];
  const empujar = (k: BloqueEpub['k'], t: string) => {
    let x = limpio(t);
    while (x.length > MAX_BLOQUE) {
      const corte = Math.max(x.lastIndexOf('. ', MAX_BLOQUE), MAX_BLOQUE / 2);
      out.push({ k, x: x.slice(0, corte + 1).trim() });
      x = x.slice(corte + 1).trim();
    }
    if (x) out.push({ k, x });
  };
  const tieneBloques = (el: Element) => Array.from(el.children).some((c) => BLOQUES.has(local(c)) || (tieneBloquesProfundo(c) && !OMITIR.has(local(c))));
  const tieneBloquesProfundo = (el: Element): boolean => Array.from(el.children).some((c) => BLOQUES.has(local(c)) || tieneBloquesProfundo(c));
  const recorrer = (el: Element, cita: boolean) => {
    const t = local(el);
    if (OMITIR.has(t)) return;
    if (/^h[1-6]$/.test(t)) return empujar('h', el.textContent ?? '');
    const enCita = cita || t === 'blockquote';
    if (!tieneBloques(el)) {
      if (el === raiz || BLOQUES.has(t) || t === 'span' || t === 'a' || t === 'em' || t === 'i' || t === 'b' || t === 'strong')
        return empujar(enCita ? 'q' : 'p', el.textContent ?? '');
      return empujar(enCita ? 'q' : 'p', el.textContent ?? '');
    }
    // Contenedor con bloques dentro: el texto suelto entre bloques también cuenta.
    let suelto = '';
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === 3) suelto += n.textContent ?? '';
      else if (n.nodeType === 1) {
        const c = n as Element;
        if (BLOQUES.has(local(c)) || tieneBloquesProfundo(c)) {
          if (limpio(suelto)) empujar(enCita ? 'q' : 'p', suelto);
          suelto = '';
          recorrer(c, enCita);
        } else if (!OMITIR.has(local(c))) suelto += c.textContent ?? '';
      }
    }
    if (limpio(suelto)) empujar(enCita ? 'q' : 'p', suelto);
  };
  recorrer(raiz, false);
  return out;
}

/** Convierte un EPUB (bytes) en título, autor y capítulos de texto plano. */
export function convertirEpub(bytes: Uint8Array, parser: Parser): LibroEpub {
  const archivos = unzipSync(bytes);
  const leer = (p: string) => {
    const f = archivos[p] ?? archivos[Object.keys(archivos).find((k) => k.toLowerCase() === p.toLowerCase()) ?? ''];
    return f ? strFromU8(f) : null;
  };
  const contenedor = leer('META-INF/container.xml');
  if (!contenedor) throw new Error('El archivo no parece un EPUB: falta META-INF/container.xml.');
  const opfRuta = porEtiqueta(parser.parseFromString(contenedor, 'text/xml'), 'rootfile')[0]?.getAttribute('full-path');
  const opfTexto = opfRuta ? leer(opfRuta) : null;
  if (!opfRuta || !opfTexto) throw new Error('El EPUB no tiene el archivo de contenido (OPF).');
  const base = opfRuta.includes('/') ? opfRuta.slice(0, opfRuta.lastIndexOf('/')) : '';
  const opf = parser.parseFromString(opfTexto, 'text/xml');
  const titulo = limpio(porEtiqueta(opf, 'title')[0]?.textContent ?? '') || null;
  const autor = limpio(porEtiqueta(opf, 'creator')[0]?.textContent ?? '') || null;
  const manifiesto = new Map<string, { href: string; tipo: string; props: string }>();
  for (const it of porEtiqueta(opf, 'item')) manifiesto.set(it.getAttribute('id') ?? '', { href: it.getAttribute('href') ?? '', tipo: it.getAttribute('media-type') ?? '', props: it.getAttribute('properties') ?? '' });

  // Títulos del índice (EPUB 3 nav o EPUB 2 toc.ncx), por archivo.
  const titulos = new Map<string, string>();
  const nav = [...manifiesto.values()].find((m) => /\bnav\b/.test(m.props));
  const ncx = [...manifiesto.values()].find((m) => m.tipo === 'application/x-dtbncx+xml');
  if (ncx) {
    const t = leer(ruta(base, ncx.href));
    const dir = ruta(base, ncx.href).split('/').slice(0, -1).join('/');
    if (t)
      for (const np of porEtiqueta(parser.parseFromString(t, 'text/xml'), 'navPoint')) {
        const label = limpio(porEtiqueta(np, 'text')[0]?.textContent ?? '');
        const src = porEtiqueta(np, 'content')[0]?.getAttribute('src');
        if (label && src && !titulos.has(ruta(dir, src))) titulos.set(ruta(dir, src), label);
      }
  }
  if (nav && !titulos.size) {
    const t = leer(ruta(base, nav.href));
    const dir = ruta(base, nav.href).split('/').slice(0, -1).join('/');
    if (t)
      for (const a of porEtiqueta(parser.parseFromString(t, 'text/html'), 'a')) {
        const href = a.getAttribute('href');
        const label = limpio(a.textContent ?? '');
        if (href && label && !titulos.has(ruta(dir, href))) titulos.set(ruta(dir, href), label);
      }
  }

  let capitulos: CapituloEpub[] = [];
  for (const ref of porEtiqueta(opf, 'itemref')) {
    if (ref.getAttribute('linear') === 'no') continue;
    const m = manifiesto.get(ref.getAttribute('idref') ?? '');
    if (!m || !/html|xml/.test(m.tipo) || /\bnav\b/.test(m.props)) continue;
    const p = ruta(base, m.href);
    const html = leer(p);
    if (!html) continue;
    const bloques = bloquesDeHtml(html, parser);
    if (!bloques.length) continue;
    const inicio = bloques[0].x.length > 48 ? `${bloques[0].x.slice(0, 48).replace(/\s+\S*$/, '')}…` : bloques[0].x;
    const t = titulos.get(p) ?? bloques.find((b) => b.k === 'h')?.x ?? (inicio || `Sección ${capitulos.length + 1}`);
    capitulos.push({ titulo: t.slice(0, 300), bloques });
  }
  if (!capitulos.length) throw new Error('No encontré texto en este EPUB.');
  // Si hay demasiadas secciones, se juntan de a dos sin perder texto.
  while (capitulos.length > MAX_CAPITULOS) {
    const juntos: CapituloEpub[] = [];
    for (let i = 0; i < capitulos.length; i += 2) juntos.push(capitulos[i + 1] ? { titulo: capitulos[i].titulo, bloques: [...capitulos[i].bloques, ...capitulos[i + 1].bloques] } : capitulos[i]);
    capitulos = juntos;
  }
  return { titulo, autor, capitulos };
}
