// Chronos 0.33 · Libros que menciona cada libro: reglas puras.
// 1) Detección en el texto del libro (sin IA): títulos en cursiva o entre comillas con una pista cerca
//    («su libro», «escribió», un año entre paréntesis, «de Autor»).
// 2) Verificación en Open Library: solo se aceptan datos de un resultado cuyo título coincide (y el autor, si se conoce).
// Nada se da por cierto sin esa coincidencia: lo demás queda «sin datos verificados» y lo confirmas o descartas tú.
import type { Bloque } from './chronos-lector';

export type Candidato = { titulo: string; autor: string | null; n: number; b: number; donde: string; fragmento: string; veces: number; puntos: number };

const PISTA =
  /\b(libros?|obras?|novelas?|ensayos?|tratados?|poemas?|poemario|biograf[ií]as?|autobiograf[ií]a|memorias|manual|best[- ]?sellers?|public[óo]|publicad[oa]s?|escribi[óo]|escrit[oa]s?|autor(?:a|es)?|edici[óo]n|le[íi]|ley[óo]|lectura|titulad[oa]|textos?|cl[áa]sicos?|vol[úu]menes|volumen|tomos?|cuentos?|relatos?|cr[óo]nicas?|evangelios?|ep[íi]stolas?|enciclopedia|diccionario|manifiesto|tesis|bibliograf[íi]a|libreta|catecismo|c[óo]dice|manuscrito|panfleto|folleto|estudio|investigaci[óo]n|informe)\b/i;
const NO_ES_LIBRO = /\b(cuadros?|pinturas?|lienzos?|frescos?|esculturas?|estatuas?|pel[íi]culas?|filmes?|canci[óo]n(?:es)?|discos?|[áa]lbum(?:es)?|series?|programas?|revistas?|peri[óo]dicos?|barcos?|buques?|yates?|restaurantes?|hoteles?|iglesias?|plazas?|calles?|museos?|ópera|sinfon[íi]a)\s*$/i;
const ANIO_DESPUES = /^\W{0,3}\(\s*(?:[^()]{0,40}?,\s*)?(1[0-9]{3}|20[0-9]{2})\s*\)/;
const NOMBRE = "[A-ZÁÉÍÓÚÑ][\\p{L}'’-]*\\.?(?:\\s+(?:de\\s+la\\s+|de\\s+|del\\s+|van\\s+|von\\s+|y\\s+)?[A-ZÁÉÍÓÚÑ][\\p{L}'’-]*\\.?){0,3}";
const AUTOR_DESPUES = new RegExp(`^\\s*,?\\s*(?:\\(\\s*\\d{4}\\s*\\)\\s*,?\\s*)?de\\s+(${NOMBRE})`, 'u');
const AUTOR_ANTES = new RegExp(`(${NOMBRE})\\s*,?\\s+(?:en|con)\\s+su\\s+(?:famos[oa]\\s+|célebre\\s+|conocid[oa]\\s+|último\\s+|primer\\s+)?(?:libro|obra|novela|ensayo|tratado|poema|best[- ]?seller|autobiograf[íi]a|biograf[íi]a|memorias)\\s*,?\\s*$`, 'u');
const AUTOR_ANTES2 = new RegExp(`(?:libro|obra|novela|ensayo|tratado|poema|biograf[íi]a)\\s+de\\s+(${NOMBRE})\\s*,?\\s*$`, 'u');
const NO_AUTOR = /^(El|La|Los|Las|Un|Una|Este|Esta|En|Por|Para|Pero|Sin|Con|Su|Sus|Mi|Tu|Dios|Cristo|Jesús)$/;

/** Título comparable: minúsculas, sin tildes, sin puntuación ni artículos iniciales. */
export function normalizarTitulo(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N} ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(el|la|los|las|the|a|an|un|una|le|les|il|lo)\s+/, '');
}

function limpiarTitulo(t: string): string {
  return t.replace(/^[\s"'«»“”‘’¡¿(]+|[\s"'«»“”‘’,.;:)]+$/g, '').replace(/\s+/g, ' ').trim();
}

function pareceTitulo(t: string, cursiva: boolean): boolean {
  if (t.length < 2 || t.length > 120) return false;
  if (/…|\.\.\.|—|\s-\s/.test(t)) return false;
  if (!cursiva && (/[!?¡¿]/.test(t) || t.split(/\s+/).length > 10 || /[.;:]\s/.test(t))) return false; // entre comillas: no diálogos ni frases
  if (!/^[\p{Lu}\p{N}¿¡]/u.test(t)) return false;
  const palabras = t.split(/\s+/);
  if (palabras.length > 16) return false;
  if (!/\p{L}{2}/u.test(t)) return false;
  if (/[!?]$/.test(t) && palabras.length > 6) return false; // una exclamación o pregunta larga es diálogo
  return true;
}

function autorCerca(antes: string, despues: string): string | null {
  const m = AUTOR_DESPUES.exec(despues) ?? AUTOR_ANTES.exec(antes) ?? AUTOR_ANTES2.exec(antes);
  let a = m?.[1]?.trim() ?? null;
  // «Vasari. En…»: lo que sigue a un punto ya es otra frase (salvo iniciales como «J. R. R.»).
  if (a) a = a.replace(/(\p{L}{2,})\.\s.*$/u, '$1').replace(/[.,]$/, '');
  if (!a || NO_AUTOR.test(a.split(/\s+/)[0]) || !/\p{Ll}/u.test(a)) return null;
  return a.slice(0, 200);
}

function fragmentoDe(x: string, a: number, z: number): string {
  const ini = Math.max(x.lastIndexOf('. ', a) + 2, a - 160, 0);
  const finPunto = x.indexOf('. ', z);
  const fin = Math.min(finPunto === -1 ? x.length : finPunto + 1, z + 160);
  return `${ini > 0 ? '…' : ''}${x.slice(ini, fin).trim()}${fin < x.length ? '…' : ''}`.slice(0, 300);
}

/** Tramos que podrían ser títulos: cursivas y textos entre comillas. */
function tramosPosibles(bl: Bloque): { a: number; z: number; cursiva: boolean }[] {
  const out = (bl.c ?? []).map(([a, z]) => ({ a, z, cursiva: true }));
  for (const m of bl.x.matchAll(/«([^«»]{2,120})»|“([^“”]{2,120})”|"([^"]{2,120})"/g)) {
    const a = m.index! + 1;
    out.push({ a, z: a + (m[1] ?? m[2] ?? m[3])!.length, cursiva: false });
  }
  return out;
}

/** Busca libros mencionados en todos los capítulos. propio: el título del libro (no se cuenta a sí mismo). */
export function candidatosMencion(capitulos: { n: number; titulo: string; bloques: Bloque[] }[], propio: string, max = 150): Candidato[] {
  const yo = normalizarTitulo(propio);
  const porTitulo = new Map<string, Candidato>();
  for (const cap of capitulos)
    cap.bloques.forEach((bl, b) => {
      if (bl.k === 'h') return;
      for (const { a, z, cursiva } of tramosPosibles(bl)) {
        const titulo = limpiarTitulo(bl.x.slice(a, z));
        if (!pareceTitulo(titulo, cursiva)) continue;
        const antes = bl.x.slice(Math.max(0, a - 80), a).replace(/[«"“]\s*$/, '');
        const despues = bl.x.slice(z, z + 70).replace(/^\s*[»"”]/, '');
        if (NO_ES_LIBRO.test(antes.replace(/\s+(?:de|del|titulad[oa]|llamad[oa]|el|la)\s*$/i, ''))) continue;
        let puntos = 0;
        if (PISTA.test(antes.slice(cursiva ? -60 : -40))) puntos += 3;
        if (ANIO_DESPUES.test(despues)) puntos += 3;
        const autor = autorCerca(antes, despues);
        if (autor) puntos += 2;
        if (puntos < (cursiva ? 2 : 3)) continue;
        const clave = normalizarTitulo(titulo);
        if (!clave || clave === yo || clave.length < 2) continue;
        const previo = porTitulo.get(clave);
        if (previo) {
          previo.veces++;
          previo.puntos = Math.max(previo.puntos, puntos);
          previo.autor ??= autor;
        } else porTitulo.set(clave, { titulo, autor, n: cap.n, b, donde: cap.titulo.slice(0, 120), fragmento: fragmentoDe(bl.x, a, z), veces: 1, puntos });
      }
    });
  return [...porTitulo.values()].sort((p, q) => q.puntos - p.puntos || q.veces - p.veces || p.n - q.n || p.b - q.b).slice(0, max).sort((p, q) => p.n - q.n || p.b - q.b);
}

// ── Open Library ──────────────────────────────────────────────────────────────
export type DocOL = { key?: string; title?: string; subtitle?: string; author_name?: string[]; first_publish_year?: number; publisher?: string[]; isbn?: string[]; editions?: { docs?: { title?: string; publisher?: string[]; isbn?: string[]; publish_date?: string[] }[] } };
export type DatosObra = { titulo: string; autor: string | null; anio: number | null; titulo_ol: string; editorial: string | null; isbn: string | null; enlace: string; olid: string };

const apellidos = (s: string) =>
  normalizarTitulo(s)
    .split(' ')
    .filter((w) => w.length > 2 && !['del', 'los', 'las', 'van', 'von'].includes(w));

/** Elige el resultado de Open Library que corresponde al candidato, o null si ninguno coincide de verdad. */
export function elegirResultado(titulo: string, autor: string | null, docs: DocOL[]): DatosObra | null {
  const t = normalizarTitulo(titulo);
  for (const d of docs.slice(0, 8)) {
    if (!d.key || !d.title) continue;
    const titulos = [d.title, d.subtitle ? `${d.title} ${d.subtitle}` : '', ...(d.editions?.docs ?? []).map((e) => e.title ?? '')].filter(Boolean).map(normalizarTitulo);
    const coincide = titulos.some((x) => x === t || (Math.min(x.length, t.length) >= 8 && (x.startsWith(`${t} `) || t.startsWith(`${x} `))));
    if (!coincide) continue;
    const autores = d.author_name ?? [];
    if (autor) {
      const mios = apellidos(autor);
      const suyos = new Set(autores.flatMap(apellidos));
      if (!mios.some((w) => suyos.has(w))) continue;
    } else if (!titulos.includes(t) || t.split(' ').length < 2 || !autores.length) continue; // sin autor: solo título exacto y de dos palabras o más
    const ed = d.editions?.docs?.[0];
    return {
      titulo,
      autor: autores.slice(0, 3).join(', ') || null,
      anio: Number.isInteger(d.first_publish_year) ? d.first_publish_year! : null,
      titulo_ol: d.title.slice(0, 300),
      editorial: (ed?.publisher?.[0] ?? d.publisher?.[0] ?? null)?.slice(0, 200) ?? null,
      isbn: ed?.isbn?.[0] ?? d.isbn?.[0] ?? null,
      enlace: `https://openlibrary.org${d.key}`,
      olid: d.key,
    };
  }
  return null;
}

/** Resultado de búsqueda de Open Library en forma simple, para elegir a mano. */
export function resultadoSimple(d: DocOL): DatosObra | null {
  if (!d.key || !d.title) return null;
  const ed = d.editions?.docs?.[0];
  return {
    titulo: (ed?.title ?? d.title).slice(0, 300),
    autor: (d.author_name ?? []).slice(0, 3).join(', ') || null,
    anio: Number.isInteger(d.first_publish_year) ? d.first_publish_year! : null,
    titulo_ol: d.title.slice(0, 300),
    editorial: (ed?.publisher?.[0] ?? d.publisher?.[0] ?? null)?.slice(0, 200) ?? null,
    isbn: ed?.isbn?.[0] ?? d.isbn?.[0] ?? null,
    enlace: `https://openlibrary.org${d.key}`,
    olid: d.key,
  };
}

export const ESTADOS_MENCION = ['pendiente', 'confirmado', 'descartado'] as const;
export type EstadoMencion = (typeof ESTADOS_MENCION)[number];
