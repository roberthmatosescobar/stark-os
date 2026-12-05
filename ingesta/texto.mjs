// Utilidades de texto y URL para la ingesta. Todo el texto de las fuentes se trata como dato no confiable.
import { createHash } from 'node:crypto';

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

export function decodificarEntidades(texto) {
  return String(texto ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return ENTIDADES[e.toLowerCase()] ?? m;
  });
}

/** Quita HTML, decodifica entidades, colapsa espacios y corta en el límite sin partir palabras. */
export function limpiar(texto, limite = 320) {
  let t = decodificarEntidades(String(texto ?? '').replace(/<!\[CDATA\[|\]\]>/g, ''));
  t = t.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
  t = decodificarEntidades(t); // algunos feeds escapan dos veces
  t = t.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028\u2029\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.length <= limite) return t;
  const corte = t.slice(0, limite);
  const espacio = corte.lastIndexOf(' ');
  return (espacio > limite * 0.6 ? corte.slice(0, espacio) : corte).replace(/[\s,;:.–—-]+$/, '') + '…';
}

/** Minúsculas sin tildes, para comparar y buscar palabras clave. */
export function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const PARAMETROS_RASTREO = /^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$|ref$|ref_src$|cmpid$|ocid$|taid$|smid$|__twitter_impression$|ito$|guccounter$|cid$|src$|output$|rss$|feed$)/i;

/** URL canónica: solo http(s), host en minúsculas, sin fragmento ni parámetros de rastreo. Devuelve null si no es válida. */
export function urlCanonica(valor) {
  let u;
  try {
    u = new URL(String(valor ?? '').trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  u.hash = '';
  u.hostname = u.hostname.toLowerCase();
  for (const clave of [...u.searchParams.keys()]) if (PARAMETROS_RASTREO.test(clave)) u.searchParams.delete(clave);
  u.search = u.searchParams.toString() ? `?${u.searchParams.toString()}` : '';
  if (u.pathname.length > 1 && u.pathname.endsWith('/')) u.pathname = u.pathname.slice(0, -1);
  return u.toString();
}

export function host(valor) {
  try {
    return new URL(valor).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function idDeUrl(url) {
  return createHash('sha256').update(url).digest('hex').slice(0, 16);
}

const VACIAS = new Set(
  'para como sobre entre desde hasta este esta estos estas pero porque cuando donde segun tras ante with from that this into about over what will have their more than after says said como sera seran tiene tienen puede pueden nuevo nueva nuevos nuevas the and for are was were your you its has new how why que con los las del una uno unos unas por mas sus'.split(' '),
);

/** Conjunto de raíces de palabras del titular, para detectar la misma noticia en varios medios. */
export function fichas(titulo) {
  const palabras = normalizar(titulo).match(/[a-z0-9]{4,}/g) || [];
  return new Set(palabras.filter((p) => !VACIAS.has(p)).map((p) => p.slice(0, 6)));
}

export function parecido(a, b) {
  if (!a.size || !b.size) return 0;
  let comun = 0;
  for (const x of a) if (b.has(x)) comun++;
  return comun / (a.size + b.size - comun);
}

/** Fecha y hora en Lima (UTC−5, sin horario de verano). */
export function enLima(fecha = new Date()) {
  const d = new Date(fecha.getTime() - 5 * 3_600_000);
  const p = (n) => String(n).padStart(2, '0');
  return { fecha: `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`, hora: `${p(d.getUTCHours())}${p(d.getUTCMinutes())}` };
}

export function fechaValida(valor, ahora = Date.now()) {
  const t = Date.parse(String(valor ?? '').trim());
  if (!Number.isFinite(t)) return null;
  if (t > ahora + 3_600_000) return null; // fechas en el futuro: no se confía en ellas
  if (t < Date.UTC(2000, 0, 1)) return null;
  return new Date(t).toISOString();
}
