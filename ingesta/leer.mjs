// Lectura de fuentes: feeds RSS/Atom/RDF, búsqueda en Google News, sitemaps de noticias e índices públicos.
import { XMLParser } from 'fast-xml-parser';
import { limpiar, urlCanonica, host, fechaValida, decodificarEntidades } from './texto.mjs';

const UA = 'Mozilla/5.0 (compatible; STARK-OS/0.2; +https://github.com/roberthmatosescobar/stark-os)';
const MAX_BYTES = 3_000_000;

const xml = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  textNodeName: '#text',
  processEntities: false, // las entidades se decodifican después, con límites propios
  htmlEntities: false,
  trimValues: true,
  parseTagValue: false,
  isArray: (nombre) => ['item', 'entry', 'link', 'url', 'category'].includes(nombre),
});

export async function traer(url, { timeout = 20_000, intentos = 2, fetchImpl = fetch, metodo = 'GET', cuerpo, cabeceras = {} } = {}) {
  let ultimo;
  for (let i = 0; i < intentos; i++) {
    const ctrl = new AbortController();
    const reloj = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetchImpl(url, {
        method: metodo,
        body: cuerpo,
        headers: { 'User-Agent': UA, Accept: '*/*', 'Accept-Language': 'es-PE,es;q=0.9,en;q=0.8', ...cabeceras },
        redirect: 'follow',
        signal: ctrl.signal,
      });
      const texto = (await res.text()).slice(0, MAX_BYTES);
      if (res.status === 429 || res.status >= 500) {
        ultimo = { status: res.status, url: res.url || url, texto, error: `HTTP ${res.status}` };
        await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
        continue;
      }
      return { status: res.status, url: res.url || url, texto, error: res.ok ? null : `HTTP ${res.status}` };
    } catch (err) {
      ultimo = { status: 0, url, texto: '', error: err.name === 'AbortError' ? 'tiempo agotado' : String(err.message || err) };
    } finally {
      clearTimeout(reloj);
    }
  }
  return ultimo;
}

function texto(nodo) {
  if (nodo == null) return '';
  if (typeof nodo === 'string' || typeof nodo === 'number') return String(nodo);
  if (Array.isArray(nodo)) return texto(nodo[0]);
  if (typeof nodo === 'object') return String(nodo['#text'] ?? '');
  return '';
}

function enlaceAtom(enlaces) {
  const lista = Array.isArray(enlaces) ? enlaces : enlaces ? [enlaces] : [];
  const alterno = lista.find((l) => typeof l === 'object' && (!l['@rel'] || l['@rel'] === 'alternate') && l['@href']);
  if (alterno) return alterno['@href'];
  const primero = lista[0];
  return typeof primero === 'string' ? primero : primero?.['@href'] || texto(primero);
}

const lista = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** Imagen que el propio medio adjunta a la nota en el feed. Solo https. */
export function imagenDeItem(it) {
  const candidatos = [];
  for (const m of [...lista(it['media:content']), ...lista(it['media:group']?.['media:content'])]) {
    const tipo = String(m?.['@type'] || m?.['@medium'] || '');
    if (m?.['@url'] && (!tipo || /image/i.test(tipo))) candidatos.push(m['@url']);
  }
  for (const t of [...lista(it['media:thumbnail']), ...lista(it['media:group']?.['media:thumbnail'])]) if (t?.['@url']) candidatos.push(t['@url']);
  for (const e of lista(it.enclosure)) if (e?.['@url'] && /^image\//i.test(String(e['@type'] || ''))) candidatos.push(e['@url']);
  for (const l of lista(it.link)) if (typeof l === 'object' && l['@rel'] === 'enclosure' && /^image\//i.test(String(l['@type'] || ''))) candidatos.push(l['@href']);
  const html = decodificarEntidades(texto(it['content:encoded']) || texto(it.description) || texto(it.content));
  const img = html.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1];
  if (img) candidatos.push(img);
  for (const c of candidatos) {
    const u = imagenSegura(c);
    if (u) return u;
  }
  return null;
}

export function imagenSegura(valor) {
  // La URL de una imagen se conserva tal cual: algunos CDN dependen de detalles como la barra final.
  const bruto = decodificarEntidades(String(valor ?? '')).trim();
  let u;
  try {
    const p = new URL(bruto);
    if (p.protocol !== 'https:' || p.username || p.password) return null;
    u = bruto;
  } catch {
    return null;
  }
  if (/\.(svg|gif)(\?|$)/i.test(u) || /(pixel|tracking|spacer|1x1|logo|avatar|gravatar)/i.test(u)) return null;
  return u;
}

/** Convierte un feed RSS, Atom o RDF en notas crudas. Lanza error si el texto no es un feed. */
export function parsearFeed(contenido, { esGoogleNews = false, ahora = Date.now() } = {}) {
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(contenido)) throw new Error('la respuesta no es un feed');
  const doc = xml.parse(contenido);
  const canal = doc.rss?.channel ?? doc['rdf:RDF'] ?? null;
  const items = canal ? (canal.item ?? doc['rdf:RDF']?.item ?? []) : (doc.feed?.entry ?? []);
  const notas = [];
  for (const it of items) {
    let titulo = limpiar(texto(it.title), 300);
    const enlace = texto(it.link?.[0]?.['@href'] ? null : it.link) || enlaceAtom(it.link) || texto(it.guid);
    const fecha = fechaValida(texto(it.pubDate) || texto(it.published) || texto(it.updated) || texto(it['dc:date']), ahora);
    let resumen = limpiar(texto(it.description) || texto(it.summary) || texto(it['content:encoded']) || texto(it.content), 320);
    let medio = null;
    let medioUrl = null;
    if (esGoogleNews) {
      medio = limpiar(texto(it.source), 120) || null;
      medioUrl = typeof it.source === 'object' ? it.source['@url'] ?? null : null;
      if (medio && titulo.endsWith(` - ${medio}`)) titulo = titulo.slice(0, -(medio.length + 3)).trim();
      resumen = ''; // el extracto de Google News repite el titular
    }
    const url = urlCanonica(decodificarEntidades(enlace));
    if (!titulo || !url) continue;
    if (resumen && resumen.toLowerCase() === titulo.toLowerCase()) resumen = '';
    notas.push({ titulo, url, publicado: fecha, resumen, medio, medioUrl: medioUrl ? urlCanonica(medioUrl) : null, imagen: esGoogleNews ? null : imagenDeItem(it) });
  }
  return notas;
}

/** Sitemap de noticias (Google News sitemap). */
export function parsearSitemap(contenido, { ahora = Date.now() } = {}) {
  const doc = xml.parse(contenido);
  const urls = doc.urlset?.url ?? [];
  const notas = [];
  for (const u of urls) {
    const noticia = u['news:news'] ?? {};
    const titulo = limpiar(texto(noticia['news:title']), 300);
    const url = urlCanonica(decodificarEntidades(texto(u.loc)));
    let fechaTexto = texto(noticia['news:publication_date']) || texto(u.lastmod);
    if (fechaTexto && /T\d\d:\d\d(:\d\d)?$/.test(fechaTexto)) fechaTexto += '-05:00'; // sin zona: hora de Lima
    if (!titulo || !url) continue;
    notas.push({ titulo, url, publicado: fechaValida(fechaTexto, ahora), resumen: '', medio: null, medioUrl: null });
  }
  return notas;
}

/** Reglas Disallow de robots.txt que aplican a todos los agentes. */
export function reglasRobots(contenido) {
  const reglas = [];
  let aplica = false;
  let enGrupo = false;
  for (const linea of String(contenido ?? '').split(/\r?\n/)) {
    const [claveCruda, ...resto] = linea.replace(/#.*/, '').split(':');
    const clave = claveCruda.trim().toLowerCase();
    const valor = resto.join(':').trim();
    if (clave === 'user-agent') {
      if (!enGrupo) aplica = false;
      enGrupo = true;
      if (valor === '*') aplica = true;
    } else if (clave === 'disallow' || clave === 'allow') {
      enGrupo = false;
      if (aplica && clave === 'disallow' && valor) reglas.push(valor);
    }
  }
  return reglas;
}

export function permitido(ruta, reglas) {
  return !reglas.some((r) => {
    const patron = '^' + r.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$');
    return new RegExp(patron).test(ruta);
  });
}

/** Enlaces de un índice HTML que coinciden con el patrón de nota del medio. */
export function enlacesDeIndice(html, base, patron) {
  const re = new RegExp(`^(?:${patron})$`);
  const vistos = new Set();
  const hostBase = host(base);
  for (const m of String(html).matchAll(/<a\s[^>]*href\s*=\s*["']([^"'#]+)["']/gi)) {
    let u;
    try {
      u = new URL(decodificarEntidades(m[1]), base);
    } catch {
      continue;
    }
    if (host(u.toString()) !== hostBase || !re.test(u.pathname)) continue;
    const limpio = urlCanonica(u.toString());
    if (limpio) vistos.add(limpio);
  }
  return [...vistos];
}

/** Titular, fecha y extracto publicados por el propio medio en la página de la nota. */
export function metadatosDeNota(html, { ahora = Date.now() } = {}) {
  const meta = {};
  for (const m of String(html).matchAll(/<meta\s[^>]*>/gi)) {
    const etiqueta = m[0];
    const nombre = (etiqueta.match(/(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i)?.[1] || '').toLowerCase();
    const contenido = etiqueta.match(/content\s*=\s*["']([^"']*)["']/i)?.[1];
    if (nombre && contenido != null && !(nombre in meta)) meta[nombre] = contenido;
  }
  let ld = {};
  for (const m of String(html).matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const pendientes = [JSON.parse(m[1])];
      while (pendientes.length) {
        const fila = pendientes.pop();
        if (Array.isArray(fila)) pendientes.push(...fila);
        else if (fila && typeof fila === 'object') {
          const tipos = [].concat(fila['@type'] || []);
          if (tipos.some((t) => typeof t === 'string' && (t.endsWith('Article') || t === 'BlogPosting')) && fila.datePublished) {
            ld = fila;
            break;
          }
          pendientes.push(...Object.values(fila).filter((v) => v && typeof v === 'object'));
        }
      }
    } catch {
      /* JSON-LD inválido: se ignora */
    }
  }
  const titulo = limpiar(ld.headline || meta['og:title'] || '', 300);
  const publicado = fechaValida(ld.datePublished || meta['article:published_time'] || meta.datepublished || meta.date || '', ahora);
  const resumen = limpiar(meta['og:description'] || meta.description || ld.description || '', 320);
  const imagenLd = typeof ld.image === 'string' ? ld.image : Array.isArray(ld.image) ? (typeof ld.image[0] === 'string' ? ld.image[0] : ld.image[0]?.url) : ld.image?.url;
  const imagen = imagenSegura(meta['og:image'] || meta['og:image:secure_url'] || meta['twitter:image'] || imagenLd || '');
  return { titulo, publicado, resumen, imagen };
}

export function descubrirFeed(html, base) {
  for (const m of String(html).matchAll(/<link[^>]+>/gi)) {
    const tag = m[0];
    if (/rel=["']?alternate/i.test(tag) && /type=["']?application\/(rss|atom)\+xml/i.test(tag)) {
      const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
      if (href) {
        try {
          return new URL(decodificarEntidades(href), base).toString();
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/** Para notas destacadas sin imagen: la imagen de portada (og:image) de la propia página del medio. */
export async function completarImagenes(notas, { fetchImpl = fetch, maximo = 45, concurrencia = 4 } = {}) {
  const pendientes = notas.filter((n) => !n.imagen && (n.portada || n.destacada) && !/news\.google\.com/.test(n.url)).slice(0, maximo);
  let i = 0;
  let halladas = 0;
  await Promise.all(
    Array.from({ length: concurrencia }, async () => {
      while (i < pendientes.length) {
        const n = pendientes[i++];
        const r = await traer(n.url, { fetchImpl, timeout: 10_000, intentos: 1 });
        if (r?.status !== 200 || host(r.url) !== host(n.url)) continue;
        const { imagen } = metadatosDeNota(r.texto.slice(0, 400_000));
        if (imagen) {
          n.imagen = imagen;
          halladas++;
        }
      }
    }),
  );
  return { buscadas: pendientes.length, halladas };
}

/** Lee una fuente y devuelve sus notas crudas, con el detalle de salud. */
export async function leerFuente(fuente, { fetchImpl = fetch, ahora = Date.now() } = {}) {
  if (fuente.kind === 'rss' || fuente.kind === 'gn') {
    let feed = fuente.feed;
    if (!feed && fuente.homepage) {
      // Sin feed conocido: se busca el que anuncia la propia página (<link rel="alternate">).
      const pagina = await traer(fuente.homepage, { fetchImpl });
      feed = pagina?.status === 200 ? descubrirFeed(pagina.texto, pagina.url) : null;
      if (!feed) return { notas: [], error: 'la página no anuncia un feed' };
    }
    const r = await traer(feed, { fetchImpl });
    if (!r || r.status !== 200) return { notas: [], error: r?.error || 'sin respuesta' };
    try {
      return { notas: parsearFeed(r.texto, { esGoogleNews: fuente.kind === 'gn', ahora }), error: null };
    } catch (err) {
      return { notas: [], error: err.message };
    }
  }
  if (fuente.kind === 'sitemap') {
    const r = await traer(fuente.feed, { fetchImpl, timeout: 30_000 });
    if (!r || r.status !== 200) return { notas: [], error: r?.error || 'sin respuesta' };
    try {
      return { notas: parsearSitemap(r.texto, { ahora }), error: null };
    } catch (err) {
      return { notas: [], error: err.message };
    }
  }
  if (fuente.kind === 'indice') {
    if (!fuente.patron) return { notas: [], error: 'índice sin patrón de nota' };
    const robots = await traer(new URL('/robots.txt', fuente.feed).toString(), { fetchImpl, timeout: 10_000, intentos: 1 });
    const reglas = robots?.status === 200 ? reglasRobots(robots.texto) : [];
    if (!permitido(new URL(fuente.feed).pathname, reglas)) return { notas: [], error: 'robots.txt no permite leer el índice' };
    const pagina = await traer(fuente.feed, { fetchImpl });
    if (!pagina || pagina.status !== 200) return { notas: [], error: pagina?.error || 'sin respuesta' };
    const enlaces = enlacesDeIndice(pagina.texto, pagina.url, fuente.patron).filter((u) => permitido(new URL(u).pathname, reglas)).slice(0, 8);
    const notas = [];
    for (const url of enlaces) {
      const r = await traer(url, { fetchImpl, timeout: 12_000, intentos: 1 });
      if (!r || r.status !== 200 || host(r.url) !== host(url)) continue;
      const m = metadatosDeNota(r.texto, { ahora });
      if (m.titulo && m.publicado) notas.push({ titulo: m.titulo, url, publicado: m.publicado, resumen: m.resumen, medio: null, medioUrl: null, imagen: m.imagen });
    }
    return { notas, error: enlaces.length ? null : 'el índice no mostró enlaces de notas' };
  }
  return { notas: [], error: `tipo de fuente desconocido: ${fuente.kind}` };
}
