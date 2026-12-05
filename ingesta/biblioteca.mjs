// Biblioteca semanal de STARK OS: 7 libros + 1 recomendación especial, novedades editoriales,
// podcasts y canales por región (Perú, Latinoamérica, resto del mundo) con su episodio o video más reciente.
// Uso: node ingesta/biblioteca.mjs [--salida biblioteca]
// Solo datos públicos y oficiales: Open Library (fichas y portadas), Google Books (novedades),
// Apple Podcasts (búsqueda y feeds RSS) y YouTube (feeds RSS públicos). Nada privado sale de aquí.
import { readFileSync, writeFileSync, mkdirSync, existsSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { limpiar, normalizar } from './texto.mjs';
import { pareceEspanol } from './idioma.mjs';
import { traducirPendientes } from './enriquecer.mjs';

const UA = 'Mozilla/5.0 (compatible; STARK-OS biblioteca; +https://github.com/roberthmatosescobar/stark-os)';
const id = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);

/** Semana ISO de una fecha, en hora de Lima. */
export function semanaIso(fecha = new Date()) {
  const d = new Date(fecha.getTime() - 5 * 3_600_000);
  const dia = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const ds = dia.getUTCDay() || 7;
  dia.setUTCDate(dia.getUTCDate() + 4 - ds);
  const ini = new Date(Date.UTC(dia.getUTCFullYear(), 0, 1));
  return { anio: dia.getUTCFullYear(), semana: Math.ceil(((dia - ini) / 86_400_000 + 1) / 7) };
}

/** Tema del mes según el programa anual (en diciembre de 2026, diagnóstico). */
export function temaDelMes(programa, fecha = new Date()) {
  const lima = new Date(fecha.getTime() - 5 * 3_600_000).toISOString().slice(0, 7);
  const meses = programa.meses;
  return (meses.find((m) => m.mes === lima) ?? (lima < meses[0].mes ? meses[0] : meses[meses.length - 1])).tema;
}

/** Elige 7 libros + 1 especial: 3 del tema del mes y el resto variados, sin repetir los de las últimas 6 semanas. */
export function elegirLibros(libros, { tema, recientes = new Set(), semilla = 0 }) {
  const rotar = (lista) => {
    const n = lista.length;
    return n ? lista.map((_, i) => lista[(i + semilla) % n]) : lista;
  };
  const disponibles = libros.filter((l) => !recientes.has(l.id));
  const base = disponibles.length >= 8 ? disponibles : libros;
  const delTema = rotar(base.filter((l) => l.temas.includes(tema)));
  const elegidos = [];
  for (const l of delTema) if (elegidos.length < 3) elegidos.push(l);
  // El resto: un libro por tema distinto, para que la semana sea variada.
  const usados = new Set(elegidos.flatMap((l) => l.temas));
  for (const l of rotar(base)) {
    if (elegidos.length >= 7) break;
    if (elegidos.includes(l) || l.especial) continue;
    if (l.temas.every((t) => usados.has(t)) && base.length - elegidos.length > 7) continue;
    elegidos.push(l);
    for (const t of l.temas) usados.add(t);
  }
  for (const l of rotar(base)) if (elegidos.length < 7 && !elegidos.includes(l)) elegidos.push(l);
  const especial = rotar(libros.filter((l) => l.especial && !elegidos.includes(l)))[0] ?? null;
  return { libros: elegidos, especial };
}

/** 5 cursos gratuitos: los del tema del mes primero y luego los centrales para tu perfil (estrategia y transformación). */
export function elegirCursos(cursos, { tema, semilla = 0, cuantos = 5 }) {
  const rotar = (l) => (l.length ? l.map((_, i) => l[(i + semilla) % l.length]) : l);
  const PERFIL = ['estrategia', 'gestion', 'herramientas', 'genai', 'agentes', 'gobernanza'];
  const elegidos = rotar(cursos.filter((c) => c.temas.includes(tema))).slice(0, 3);
  // Uno por cada tema central del perfil, en orden de prioridad, para que la semana sea variada.
  for (const t of PERFIL) {
    const c = rotar(cursos.filter((x) => x.temas.includes(t) && x.nivel !== 'Avanzado' && !elegidos.includes(x)))[0];
    if (c && elegidos.length < cuantos + 3) elegidos.push(c);
  }
  for (const c of rotar(cursos)) if (elegidos.length < cuantos + 3 && !elegidos.includes(c)) elegidos.push(c);
  return elegidos; // incluye reservas por si algún enlace no responde
}

async function responde(url) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const res = await fetch(url, { method, headers: { 'User-Agent': UA, Accept: 'text/html,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(15_000) });
      if (res.ok) return true;
    } catch {
      /* se prueba con GET */
    }
  }
  return false;
}

async function traer(url, { json = false, timeout = 20_000 } = {}) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: json ? 'application/json' : '*/*', 'Accept-Language': 'es-PE,es;q=0.9,en;q=0.5' }, redirect: 'follow', signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return json ? res.json() : res.text();
}

/** Confirma el libro en Open Library y obtiene su portada. */
async function fichaOpenLibrary(libro) {
  const autor = libro.autor.split(/,| y /)[0].trim();
  const q = new URLSearchParams({ title: libro.titulo.split(':')[0], author: autor, limit: '5', fields: 'key,title,cover_i,first_publish_year,author_name' });
  const r = await traer(`https://openlibrary.org/search.json?${q}`, { json: true });
  const doc = (r.docs ?? []).find((d) => d.cover_i) ?? null;
  if (!doc) return null;
  return { portada: `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`, url: `https://openlibrary.org${doc.key}` };
}

const EDITORIALES = /\b(penguin|random house|portfolio|harper|wiley|o'?reilly|manning|mit press|harvard business|hbr|mcgraw|simon|hachette|little,? brown|publicaffairs|basic books|norton|crown|currency|princeton|cambridge|oxford|springer|apress|no starch|debate|planeta|deusto|paid[oó]s|conecta|alianza|taurus|ariel|kogan page|st\.? martin|bloomsbury|yale|stanford|columbia|pearson|ft publishing|berrett|avid reader|grand central|riverhead|viking|knopf|doubleday|free press|atria|ecco|bantam|ballantine|houghton|mariner|profile books|john murray|routledge|sage|elsevier|packt)\b/i;

/** Novedades editoriales sobre IA y negocios (Open Library, por fecha de publicación). */
async function novedadesEditoriales(ahora, salud) {
  const anio = new Date(ahora).getUTCFullYear();
  const editoriales = 'publisher:("O\'Reilly" OR Wiley OR "MIT Press" OR "Harvard Business" OR Portfolio OR Penguin OR Manning OR "Simon & Schuster" OR Crown OR PublicAffairs OR "Basic Books" OR Norton OR Debate OR Deusto OR Conecta OR Planeta OR "Kogan Page" OR Bloomsbury)';
  const consultas = [`subject:"artificial intelligence" AND ${editoriales}`, `subject:"generative AI" AND ${editoriales}`, `subject:"inteligencia artificial" AND ${editoriales}`, `subject:"machine learning" AND subject:business AND ${editoriales}`];
  const vistos = new Set();
  const candidatos = [];
  for (const q of consultas) {
    try {
      const r = await traer(`https://openlibrary.org/search.json?${new URLSearchParams({ q, sort: 'new', limit: '30', fields: 'key,title,subtitle,author_name,first_publish_year,cover_i,language,publisher' })}`, { json: true });
      for (const d of r.docs ?? []) {
        if (!d.cover_i || !d.author_name?.length || (d.first_publish_year ?? 0) < anio - 1) continue;
        // Solo editoriales reconocidas: evita autopublicaciones de baja calidad.
        if (!(d.publisher ?? []).some((p) => EDITORIALES.test(p))) continue;
        const clave = normalizar(d.title);
        if (vistos.has(clave)) continue;
        vistos.add(clave);
        candidatos.push(d);
      }
    } catch (e) {
      salud.push(`Open Library «${q}»: ${e.message}`);
    }
  }
  const lista = [];
  let sinDescripcion = 0;
  for (const d of candidatos.slice(0, 30)) {
    if (lista.length >= 8) break;
    try {
      const w = await traer(`https://openlibrary.org${d.key}.json`, { json: true });
      const desc = typeof w.description === 'string' ? w.description : w.description?.value;
      if (!desc || desc.length < 120) {
        sinDescripcion++;
        continue;
      }
      lista.push({
        id: id(`ol:${d.key}`),
        titulo: limpiar(d.title + (d.subtitle ? `: ${d.subtitle}` : ''), 200),
        autor: d.author_name.slice(0, 3).join(', '),
        publicado: String(d.first_publish_year),
        editorial: d.publisher?.[0] ?? null,
        resumen: limpiar(desc, 420),
        idioma: d.language?.includes('spa') ? 'es' : 'en',
        portada: `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg`,
        url: `https://openlibrary.org${d.key}`,
      });
    } catch {
      /* sigue con el siguiente */
    }
  }
  salud.push(`Open Library: ${candidatos.length} candidatos recientes, ${sinDescripcion} sin descripción, ${lista.length} elegidos`);
  return lista;
}

// ---------- Podcasts y canales ----------
const INTERESES = /\b(inteligencia artificial|ia|ai|negocios?|business|empresa\w*|estrategia|strategy|finanzas|finance|econom\w*|liderazgo|leadership|gestion|management|regulaci\w*|legal|derecho|tecnolog\w*|technology|startup\w*|emprendimiento|transformaci\w*|datos|data|agent\w*|productividad)\b/g;

const relevancia = (texto) => (normalizar(texto).match(INTERESES) || []).length;

function leerRss(xml) {
  const items = [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/g)].map((m) => m[0]);
  const tag = (s, t) => s.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)<\\/${t}>`))?.[1]?.replace(/<!\[CDATA\[|\]\]>/g, '') ?? '';
  return items.slice(0, 5).map((s) => ({
    titulo: limpiar(tag(s, 'title'), 220),
    fecha: tag(s, 'pubDate') || tag(s, 'published') || tag(s, 'updated'),
    url: (s.match(/<link[^>]*href="([^"]+)"/)?.[1] ?? tag(s, 'link')).trim() || (s.match(/<enclosure[^>]*url="([^"]+)"/)?.[1] ?? ''),
    resumen: limpiar(tag(s, 'description') || tag(s, 'itunes:summary') || tag(s, 'media:description'), 300),
    video: s.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1] ?? null,
  }));
}

async function buscarItunes(termino, pais) {
  const r = await traer(`https://itunes.apple.com/search?${new URLSearchParams({ term: termino, media: 'podcast', country: pais, limit: '10' })}`, { json: true });
  return r.results ?? [];
}

const NO_TEMA = /\b(biblia|biblic\w*|proverbios|dios|iglesia|evangeli\w*|predica\w*|radio maria|futbol|deportes?|novela|horoscopo|esoteri\w*|cripto\w* trading)\b/;

function regionDePodcast(p, idiomaFeed) {
  const t = normalizar(`${p.collectionName} ${p.artistName} ${p.descripcion ?? ''}`);
  if (/\b(peru|peruan\w*|lima)\b/.test(t) || /es-pe/i.test(idiomaFeed)) return 'PE';
  if (/\b(latinoamerica\w*|latam|america latina|mexico|colombia|argentina|chile|ecuador|bolivia|uruguay)\b/.test(t)) return 'LATAM';
  if (/^es/i.test(idiomaFeed) && !/es-es/i.test(idiomaFeed) && !/\bespana\b/.test(t)) return 'LATAM';
  return 'INT';
}

async function podcast(p, ahora, regionFija) {
  if (!p.feedUrl) return null;
  const xml = await traer(p.feedUrl, { timeout: 15_000 });
  const idiomaFeed = xml.match(/<language>([^<]+)<\/language>/)?.[1] ?? '';
  const descripcion = limpiar(xml.match(/<channel>[\s\S]*?<description>([\s\S]*?)<\/description>/)?.[1]?.replace(/<!\[CDATA\[|\]\]>/g, '') ?? '', 400);
  const [ultimo] = leerRss(xml);
  const t = Date.parse(ultimo?.fecha ?? '');
  if (!ultimo || !Number.isFinite(t) || ahora - t > 45 * 86_400_000) return null; // solo programas activos
  // Solo español o inglés, y fuera temas ajenos (religión, deportes…).
  if (!/^(es|en)/i.test(idiomaFeed || 'en')) return null;
  if (!regionFija && NO_TEMA.test(normalizar(`${p.collectionName} ${descripcion} ${ultimo.titulo}`))) return null;
  const region = regionFija ?? regionDePodcast({ ...p, descripcion }, idiomaFeed);
  return {
    id: id(`pod:${p.collectionId}`),
    nombre: p.collectionName,
    autor: p.artistName,
    region,
    idioma: /^es/i.test(idiomaFeed) ? 'es' : idiomaFeed.slice(0, 2).toLowerCase() || 'en',
    imagen: p.artworkUrl600 ?? p.artworkUrl100 ?? null,
    url: p.collectionViewUrl,
    ultimo: { titulo: ultimo.titulo, fecha: new Date(t).toISOString(), url: ultimo.url || p.collectionViewUrl },
    curado: Boolean(regionFija),
    relevancia: relevancia(`${p.collectionName} ${descripcion} ${ultimo.titulo}`),
    puntaje: relevancia(`${p.collectionName} ${descripcion} ${ultimo.titulo}`) + Math.max(0, 3 - (ahora - t) / (7 * 86_400_000)) + (regionFija ? 4 : 0),
  };
}

async function canal(c, ahora) {
  const html = await traer(`https://www.youtube.com/@${encodeURIComponent(c.handle)}`, { timeout: 15_000 });
  const canalId = html.match(/"channelId":"(UC[\w-]{22})"/)?.[1] ?? html.match(/channel\/(UC[\w-]{22})/)?.[1];
  if (!canalId) return null;
  const nombre = limpiar(html.match(/<meta property="og:title" content="([^"]+)"/)?.[1] ?? c.handle, 120);
  const imagen = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1] ?? null;
  const xml = await traer(`https://www.youtube.com/feeds/videos.xml?channel_id=${canalId}`, { timeout: 15_000 });
  const videos = leerRss(xml).filter((v) => Number.isFinite(Date.parse(v.fecha)) && ahora - Date.parse(v.fecha) < 30 * 86_400_000);
  // El video más pertinente para tus temas entre los del último mes (a igualdad, el más reciente).
  const ultimo = [...videos].sort((a, b) => relevancia(b.titulo) - relevancia(a.titulo) || Date.parse(b.fecha) - Date.parse(a.fecha))[0];
  const t = Date.parse(ultimo?.fecha ?? '');
  if (!ultimo || !Number.isFinite(t) || ahora - t > 60 * 86_400_000) return null;
  return {
    id: id(`yt:${canalId}`),
    nombre,
    region: c.region,
    imagen,
    url: `https://www.youtube.com/channel/${canalId}`,
    ultimo: { titulo: ultimo.titulo, fecha: new Date(t).toISOString(), url: ultimo.url, miniatura: ultimo.video ? `https://i.ytimg.com/vi/${ultimo.video}/hqdefault.jpg` : null },
    puntaje: videos.reduce((s, v) => s + relevancia(v.titulo), 0) + Math.max(0, 3 - (ahora - t) / (7 * 86_400_000)),
  };
}

async function enParalelo(lista, n, fn) {
  const salida = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < lista.length) {
        const x = lista[i++];
        try {
          const r = await fn(x);
          if (r) salida.push(r);
        } catch (e) {
          salida.push({ error: true, de: x, motivo: e.message });
        }
      }
    }),
  );
  return salida;
}

const porRegion = (lista, max) => Object.fromEntries(['PE', 'LATAM', 'INT'].map((r) => [r, lista.filter((x) => x.region === r).sort((a, b) => b.puntaje - a.puntaje).slice(0, max)]));

/**
 * Pasa al español lo que verá el propietario. Los nombres propios (títulos de libros, de podcasts y de canales)
 * se mantienen; los títulos de episodios y videos se traducen y, si no se logra, no se muestran.
 */
async function alEspanol({ episodios, novedades }, salud) {
  const eps = episodios.map((e) => ({ titulo: e.titulo, resumen: '', idioma: pareceEspanol(e.titulo) ? 'es' : 'en', traducida: false, ref: e }));
  // En las novedades se traduce la descripción (el título de un libro es su nombre y no se inventa).
  const libs = novedades.map((n) => ({ titulo: n.resumen, resumen: '', idioma: pareceEspanol(n.resumen) ? 'es' : 'en', traducida: false, ref: n }));
  const r = await traducirPendientes([...eps, ...libs]);
  salud.push(`Traducción: ${r.traducidas} de ${r.pendientes} textos${r.motivo ? ` (${r.motivo.slice(0, 200)})` : ''}`);
  for (const e of eps) e.ref.titulo = e.idioma === 'es' || e.traducida ? e.titulo : null;
  for (const n of libs) n.ref.enEspanol = n.idioma === 'es' || n.traducida;
  for (const n of libs) if (n.ref.enEspanol) n.ref.resumen = n.titulo;
}

export async function generarBiblioteca({ ahora = new Date(), catalogo, programa, recientes = new Set() }) {
  const t = ahora.getTime();
  const { anio, semana } = semanaIso(ahora);
  const tema = temaDelMes(programa, ahora);
  const salud = { libros: [], podcasts: [], canales: [] };

  // Libros: se confirma cada uno en Open Library; si falta, entra el siguiente candidato.
  const { libros: candidatos, especial } = elegirLibros(catalogo.libros, { tema, recientes, semilla: anio * 53 + semana });
  const reserva = catalogo.libros.filter((l) => !candidatos.includes(l) && l !== especial && !recientes.has(l.id));
  const libros = [];
  for (const l of [...candidatos, ...reserva]) {
    if (libros.length >= 7) break;
    try {
      const f = await fichaOpenLibrary(l);
      if (f) libros.push({ ...l, ...f });
      else salud.libros.push(`${l.id}: sin ficha con portada en Open Library`);
    } catch (e) {
      salud.libros.push(`${l.id}: ${e.message}`);
    }
  }
  let especialFicha = null;
  if (especial) {
    try {
      const f = await fichaOpenLibrary(especial);
      if (f) especialFicha = { ...especial, ...f };
    } catch (e) {
      salud.libros.push(`${especial.id}: ${e.message}`);
    }
  }

  const novedades = await novedadesEditoriales(t, salud.libros);

  // Cursos gratuitos de la semana: solo los que responden hoy.
  const cursos = [];
  for (const c of elegirCursos(catalogo.cursos ?? [], { tema, semilla: anio * 53 + semana })) {
    if (cursos.length >= 5) break;
    if (await responde(c.url)) cursos.push({ ...c, verificado: ahora.toISOString().slice(0, 10) });
    else salud.libros.push(`curso ${c.id}: el enlace no responde`);
  }

  // Podcasts: los curados y los encontrados en Apple Podcasts para Perú y Latinoamérica.
  const curados = await enParalelo(catalogo.podcasts, 4, async (p) => {
    const clave = normalizar(p.nombre).slice(0, 10);
    const r = (await buscarItunes(p.nombre, p.pais ?? 'US')).find((x) => normalizar(x.collectionName).includes(clave));
    if (!r) {
      salud.podcasts.push(`${p.nombre}: no aparece en Apple Podcasts`);
      return null;
    }
    const pod = await podcast(r, t, p.region);
    if (!pod) salud.podcasts.push(`${p.nombre}: sin episodios recientes o idioma no admitido`);
    return pod;
  });
  const busquedas = [];
  for (const [region, terminos] of Object.entries(catalogo.busquedasPodcasts)) {
    for (const termino of terminos) {
      for (const pais of region === 'PE' ? ['PE'] : ['MX', 'CO', 'AR', 'CL']) {
        try {
          busquedas.push(...(await buscarItunes(termino, pais)));
        } catch (e) {
          salud.podcasts.push(`búsqueda «${termino}» (${pais}): ${e.message}`);
        }
      }
    }
  }
  const unicos = [...new Map(busquedas.map((p) => [p.collectionId, p])).values()].slice(0, 80);
  const descubiertos = await enParalelo(unicos, 6, (p) => podcast(p, t, null));
  const podcasts = [...curados, ...descubiertos].filter((x) => !x.error);
  for (const e of [...curados, ...descubiertos].filter((x) => x.error)) salud.podcasts.push(`${e.de.nombre ?? e.de.collectionName}: ${e.motivo}`);
  const canalesTodos = await enParalelo(catalogo.canales, 4, (c) => canal(c, t));
  const canales = canalesTodos.filter((x) => !x.error);
  for (const e of canalesTodos.filter((x) => x.error)) salud.canales.push(`@${e.de.handle}: ${e.motivo}`);

  // Los descubiertos deben tocar al menos dos de tus temas; los curados ya están elegidos por eso.
  const elegidosPod = porRegion([...new Map(podcasts.map((p) => [p.id, p])).values()].filter((p) => p.curado || p.relevancia >= 2), 5);
  const elegidosCan = porRegion(canales, 5);

  // Todo lo que se muestra va en español; lo que no se logra traducir no se publica.
  await alEspanol({ episodios: [...Object.values(elegidosPod).flat().map((p) => p.ultimo), ...Object.values(elegidosCan).flat().map((c) => c.ultimo)], novedades }, salud.libros);
  const filtrar = (grupo) => Object.fromEntries(Object.entries(grupo).map(([r, lista]) => [r, lista.map(({ puntaje, relevancia: _r, curado: _c, ...x }) => x)]));

  return {
    formato: 1,
    semana: `${anio}-W${String(semana).padStart(2, '0')}`,
    generado: ahora.toISOString(),
    tema,
    libros: libros.map(({ temas, especial: _e, notaEspecial: _n, ...l }) => ({ ...l, temas })),
    especial: especialFicha ? (({ temas, especial: _e, ...l }) => ({ ...l, temas }))(especialFicha) : null,
    novedades: novedades.filter((n) => n.enEspanol).map(({ enEspanol, ...n }) => n),
    cursos,
    podcasts: filtrar(elegidosPod),
    canales: filtrar(elegidosCan),
    _salud: salud,
  };
}

function argumento(nombre, porDefecto) {
  const i = process.argv.indexOf(`--${nombre}`);
  return i > -1 ? process.argv[i + 1] : porDefecto;
}

async function principal() {
  const salida = argumento('salida', 'biblioteca');
  const catalogo = JSON.parse(readFileSync('ingesta/biblioteca-catalogo.json', 'utf8'));
  const programa = JSON.parse(readFileSync('src/data/academia-programa.json', 'utf8'));
  mkdirSync(salida, { recursive: true });
  // Libros de las últimas 6 semanas, para no repetirlos.
  const recientes = new Set();
  const historial = join(salida, 'historial.json');
  const previo = existsSync(historial) ? JSON.parse(readFileSync(historial, 'utf8')) : [];
  for (const h of previo.slice(-6)) for (const l of h.libros) recientes.add(l);
  const b = await generarBiblioteca({ catalogo, programa, recientes });
  const { _salud, ...publica } = b;
  writeFileSync(join(salida, 'ultima.json'), JSON.stringify(publica) + '\n');
  writeFileSync(join(salida, `${b.semana}.json`), JSON.stringify(publica) + '\n');
  const nuevo = previo.filter((h) => h.semana !== b.semana).concat({ semana: b.semana, libros: [...b.libros.map((l) => l.id), ...(b.especial ? [b.especial.id] : [])] });
  writeFileSync(historial, JSON.stringify(nuevo.slice(-26), null, 1) + '\n');
  const cuenta = (g) => Object.entries(g).map(([r, l]) => `${r} ${l.length}`).join(', ');
  const resumen = [
    `## Biblioteca ${b.semana} (tema: ${b.tema})`,
    `- Libros: ${b.libros.length} + especial: ${b.especial ? b.especial.titulo : 'ninguno'}`,
    `- Novedades editoriales: ${publica.novedades.length}`,
    `- Cursos gratuitos: ${publica.cursos.length}`,
    `- Podcasts: ${cuenta(publica.podcasts)}`,
    `- Canales: ${cuenta(publica.canales)}`,
    _salud.libros.length || _salud.podcasts.length || _salud.canales.length ? `\n### Avisos\n${[..._salud.libros, ..._salud.podcasts, ..._salud.canales].map((x) => `- ${x}`).join('\n')}` : '',
  ].join('\n');
  console.log(resumen);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, resumen + '\n');
  if (b.libros.length < 7) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) await principal();
