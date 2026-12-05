// Lee el artículo original de las notas destacadas para el reverso de la tarjeta.
// El texto completo se usa solo durante la generación: nunca se guarda ni se publica.
import { traer, metadatosDeNota } from './leer.mjs';
import { decodificarEntidades, host } from './texto.mjs';

const MAX_TEXTO = 9000; // caracteres que se envían al modelo por artículo
const MIN_COMPLETO = 900; // por debajo, se considera que solo hay extracto (muro de pago o página difícil)

function limpiarParrafo(html) {
  return decodificarEntidades(
    html
      .replace(/<(script|style|figure|figcaption|aside|nav|form|button)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

const RUIDO = /(suscr[ií]bete|subscribe|newsletter|cookies|todos los derechos|all rights reserved|lee también|leer también|read more|advertisement|publicidad|síguenos|follow us|comparte|share this)/i;

/** Texto principal del artículo: articleBody de JSON-LD o los párrafos del cuerpo. */
export function extraerTexto(html) {
  const doc = String(html ?? '');
  let pago = false;
  let cuerpo = '';
  for (const m of doc.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const pendientes = [JSON.parse(m[1])];
      while (pendientes.length) {
        const fila = pendientes.pop();
        if (Array.isArray(fila)) pendientes.push(...fila);
        else if (fila && typeof fila === 'object') {
          if (fila.isAccessibleForFree === false || fila.isAccessibleForFree === 'False' || fila.isAccessibleForFree === 'false') pago = true;
          if (typeof fila.articleBody === 'string' && fila.articleBody.length > cuerpo.length) cuerpo = fila.articleBody;
          pendientes.push(...Object.values(fila).filter((v) => v && typeof v === 'object'));
        }
      }
    } catch {
      /* JSON-LD inválido */
    }
  }
  cuerpo = limpiarParrafo(cuerpo);
  if (cuerpo.length < MIN_COMPLETO) {
    const zona = doc.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? doc.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? doc;
    const parrafos = [...zona.matchAll(/<p[\s>][\s\S]*?<\/p>/gi)]
      .map((p) => limpiarParrafo(p[0]))
      .filter((p) => p.length >= 60 && !RUIDO.test(p));
    const deParrafos = parrafos.join('\n');
    if (deParrafos.length > cuerpo.length) cuerpo = deParrafos;
  }
  const texto = cuerpo.slice(0, MAX_TEXTO);
  return { texto, completo: texto.length >= MIN_COMPLETO && !pago, pago };
}

/**
 * Para las notas destacadas: lee la página del medio una sola vez y obtiene el texto (para el reverso)
 * y la imagen de portada si el feed no la traía.
 */
export async function leerArticulos(notas, { fetchImpl = fetch, concurrencia = 4 } = {}) {
  const objetivo = notas.filter((n) => (n.portada || n.destacada) && !/news\.google\.com/.test(n.url));
  let i = 0;
  const resumen = { leidos: 0, completos: 0, imagenes: 0 };
  await Promise.all(
    Array.from({ length: concurrencia }, async () => {
      while (i < objetivo.length) {
        const n = objetivo[i++];
        const r = await traer(n.url, { fetchImpl, timeout: 12_000, intentos: 1 });
        if (r?.status !== 200 || host(r.url) !== host(n.url)) continue;
        const html = r.texto.slice(0, 1_500_000);
        const { texto, completo, pago } = extraerTexto(html);
        n.textoFuente = texto || null; // solo en memoria
        n.textoCompleto = completo;
        n.pago = pago;
        resumen.leidos++;
        if (completo) resumen.completos++;
        if (!n.imagen) {
          const { imagen } = metadatosDeNota(html.slice(0, 400_000));
          if (imagen) {
            n.imagen = imagen;
            resumen.imagenes++;
          }
        }
      }
    }),
  );
  return { objetivo: objetivo.length, ...resumen };
}
