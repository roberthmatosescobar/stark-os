// Resuelve los enlaces de Google News al artículo original del medio.
// Si no se puede, la nota conserva el enlace de Google News y queda marcada como tal.
import { traer } from './leer.mjs';
import { urlCanonica, host } from './texto.mjs';

export function esGoogleNews(url) {
  return host(url) === 'news.google.com';
}

export function idDeArticulo(url) {
  try {
    const partes = new URL(url).pathname.split('/').filter(Boolean);
    const i = partes.indexOf('articles');
    return i >= 0 ? partes[i + 1] ?? null : null;
  } catch {
    return null;
  }
}

/** Formato antiguo: el identificador lleva la URL original codificada en base64. */
export function decodificarAntiguo(id) {
  try {
    const bytes = Buffer.from(id.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('latin1');
    if (bytes.includes('AU_yqL')) return null; // formato nuevo: requiere consulta
    const m = bytes.match(/https?:\/\/[\x21-\x7e]+/);
    if (!m) return null;
    let candidato = m[0];
    // El protobuf puede añadir bytes de control tras la URL: se corta en el primer carácter no válido.
    candidato = candidato.replace(/[\x00-\x1f\x7f-\xff].*$/s, '');
    const limpio = urlCanonica(candidato);
    return limpio && !esGoogleNews(limpio) ? limpio : null;
  } catch {
    return null;
  }
}

export function extraerFirma(html) {
  const firma = html.match(/data-n-a-sg="([^"]+)"/)?.[1];
  const marca = html.match(/data-n-a-ts="([^"]+)"/)?.[1];
  return firma && marca ? { firma, marca: Number(marca) } : null;
}

export function leerRespuestaBatch(texto) {
  for (const bloque of String(texto).split('\n')) {
    if (!bloque.startsWith('[')) continue;
    try {
      const datos = JSON.parse(bloque);
      for (const fila of datos) {
        if (Array.isArray(fila) && fila[1] === 'Fbv4je' && typeof fila[2] === 'string') {
          const interno = JSON.parse(fila[2]);
          const url = urlCanonica(interno?.[1]);
          if (url && !esGoogleNews(url)) return url;
        }
      }
    } catch {
      /* bloque no JSON */
    }
  }
  return null;
}

export async function resolverGoogleNews(url, { fetchImpl = fetch } = {}) {
  const id = idDeArticulo(url);
  if (!id) return null;
  const antiguo = decodificarAntiguo(id);
  if (antiguo) return antiguo;
  const pagina = await traer(`https://news.google.com/rss/articles/${id}`, { fetchImpl, timeout: 12_000, intentos: 1 });
  const datos = pagina?.status === 200 ? extraerFirma(pagina.texto) : null;
  if (!datos) return null;
  const solicitud = JSON.stringify([
    'garturlreq',
    [['X', 'X', ['X', 'X'], null, null, 1, 1, 'US:en', null, 1, null, null, null, null, null, 0, 1], 'X', 'X', 1, [1, 1, 1], 1, 1, null, 0, 0, null, 0],
    id,
    datos.marca,
    datos.firma,
  ]);
  const cuerpo = 'f.req=' + encodeURIComponent(JSON.stringify([[['Fbv4je', solicitud, null, 'generic']]]));
  const r = await traer('https://news.google.com/_/DotsSplashUi/data/batchexecute', {
    fetchImpl,
    metodo: 'POST',
    cuerpo,
    timeout: 12_000,
    intentos: 1,
    cabeceras: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
  });
  return r?.status === 200 ? leerRespuestaBatch(r.texto) : null;
}

/** Resuelve en lote, con poca concurrencia y una pausa breve para no saturar el servicio. */
export async function resolverLote(notas, { fetchImpl = fetch, concurrencia = 2, pausaMs = 400 } = {}) {
  const pendientes = notas.filter((n) => esGoogleNews(n.url));
  let siguiente = 0;
  let resueltas = 0;
  async function trabajador() {
    while (siguiente < pendientes.length) {
      const nota = pendientes[siguiente++];
      const original = await resolverGoogleNews(nota.url, { fetchImpl }).catch(() => null);
      if (original) {
        nota.urlGoogleNews = nota.url;
        nota.url = original;
        nota.enlace = 'resuelto';
        resueltas++;
      } else {
        nota.enlace = 'google_news';
      }
      if (pausaMs) await new Promise((r) => setTimeout(r, pausaMs));
    }
  }
  await Promise.all(Array.from({ length: concurrencia }, trabajador));
  return { intentadas: pendientes.length, resueltas };
}
