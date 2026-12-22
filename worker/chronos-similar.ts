// Chronos (0.30) · «ideas parecidas» y búsqueda en tu biblioteca, sin IA externa: TF-IDF sobre texto en español.
// Funciones puras. Es léxico (palabras compartidas con peso), así que encuentra parientes cercanos, no metáforas lejanas.
import { normalizar } from './chronos-calculo';

const VACIAS = new Set(
  (
    'a al algo algun alguna algunas alguno algunos ante antes aqui asi aun cada como con contra cual cuales cuando de del desde donde dos el ella ellas ello ellos ' +
    'en entre era eran es esa esas ese eso esos esta estan estas este esto estos fue fueron ha hace hacen hacer han hasta hay la las le les lo los mas me mi mis mucho muy ' +
    'nada ni no nos o otra otras otro otros para pero poco por porque que quien se sea segun ser si sin sino sobre su sus tal tambien tan tanto te tiene tienen todo todos ' +
    'tu tus un una unas uno unos ya yo puede pueden cuando vez veces asi solo mismo misma cosa cosas forma manera parte libro autor capitulo idea ideas'
  ).split(' '),
);

/** Raíz sencilla para español: quita plurales y algunos sufijos frecuentes. Suficiente para agrupar «hábito/hábitos», «negociar/negociación». */
export function raiz(p: string): string {
  let w = p;
  for (const s of ['aciones', 'iciones', 'amiento', 'imiento', 'acion', 'icion', 'mente', 'ando', 'iendo', 'ables', 'ibles', 'able', 'ible', 'idad', 'ista', 'ismo']) {
    if (w.length - s.length >= 4 && w.endsWith(s)) return w.slice(0, -s.length);
  }
  if (w.length > 5 && w.endsWith('es')) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith('s')) w = w.slice(0, -1);
  if (w.length > 5 && /[aeo]r$/.test(w)) w = w.slice(0, -2);
  if (w.length > 4 && /[aeo]$/.test(w)) w = w.slice(0, -1);
  return w;
}

export function terminos(texto: string): string[] {
  return normalizar(texto)
    .split(/[^a-z0-9ñ]+/)
    .filter((t) => t.length >= 3 && !VACIAS.has(t))
    .map(raiz);
}

export interface Doc {
  clave: string;
  texto: string;
}
type Vector = Map<string, number>;

/** Vectores TF-IDF normalizados de un conjunto de documentos. */
export function vectores(docs: Doc[]): Map<string, Vector> {
  const tf = docs.map((d) => {
    const m: Vector = new Map();
    for (const t of terminos(d.texto)) m.set(t, (m.get(t) ?? 0) + 1);
    return m;
  });
  const df = new Map<string, number>();
  for (const m of tf) for (const t of m.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const n = docs.length;
  const r = new Map<string, Vector>();
  docs.forEach((d, i) => {
    const v: Vector = new Map();
    let norma = 0;
    for (const [t, f] of tf[i]) {
      const w = (1 + Math.log(f)) * Math.log((n + 1) / ((df.get(t) ?? 0) + 0.5));
      if (w > 0) (v.set(t, w), (norma += w * w));
    }
    norma = Math.sqrt(norma) || 1;
    for (const [t, w] of v) v.set(t, w / norma);
    r.set(d.clave, v);
  });
  return r;
}

export function coseno(a: Vector, b: Vector): number {
  const [chico, grande] = a.size < b.size ? [a, b] : [b, a];
  let s = 0;
  for (const [t, w] of chico) s += w * (grande.get(t) ?? 0);
  return s;
}

export interface IdeaLibro {
  libro_id: string;
  libro_titulo: string;
  idea_id: string;
  titulo: string;
  texto: string;
}

/** Para cada idea del libro pedido, las ideas más parecidas de OTROS libros (máximo `max`, sobre `umbral`). */
export function ideasParecidas(todas: IdeaLibro[], libroId: string, max = 2, umbral = 0.14) {
  const clave = (x: IdeaLibro) => `${x.libro_id}|${x.idea_id}`;
  const v = vectores(todas.map((x) => ({ clave: clave(x), texto: `${x.titulo} ${x.titulo} ${x.texto}` })));
  const propias = todas.filter((x) => x.libro_id === libroId);
  const ajenas = todas.filter((x) => x.libro_id !== libroId);
  const r: Record<string, { libro_id: string; libro_titulo: string; idea_id: string; titulo: string; parecido: number }[]> = {};
  for (const p of propias) {
    const vp = v.get(clave(p))!;
    const lista = ajenas
      .map((a) => ({ a, s: coseno(vp, v.get(clave(a))!) }))
      .filter((x) => x.s >= umbral)
      .sort((x, y) => y.s - x.s)
      .slice(0, max)
      .map(({ a, s }) => ({ libro_id: a.libro_id, libro_titulo: a.libro_titulo, idea_id: a.idea_id, titulo: a.titulo, parecido: Math.round(s * 100) / 100 }));
    if (lista.length) r[p.idea_id] = lista;
  }
  return r;
}

/** Los fragmentos de tu biblioteca más relacionados con una pregunta (para JARVIS y para el motor esencial). */
export function buscar<T extends Doc>(docs: T[], pregunta: string, max = 8): (T & { parecido: number })[] {
  const v = vectores([...docs, { clave: '__pregunta__', texto: pregunta }]);
  const q = v.get('__pregunta__')!;
  return docs
    .map((d) => ({ d, s: coseno(q, v.get(d.clave)!) }))
    .filter((x) => x.s > 0.05)
    .sort((a, b) => b.s - a.s)
    .slice(0, max)
    .map((x) => ({ ...x.d, parecido: Math.round(x.s * 100) / 100 }));
}

/** Parecido entre libros: el mayor parecido entre sus ideas, para el mapa de conexiones. */
export function librosParecidos(todas: IdeaLibro[], umbral = 0.18) {
  const clave = (x: IdeaLibro) => `${x.libro_id}|${x.idea_id}`;
  const v = vectores(todas.map((x) => ({ clave: clave(x), texto: `${x.titulo} ${x.titulo} ${x.texto}` })));
  const mejor = new Map<string, { a: string; b: string; parecido: number; ideas: [string, string] }>();
  for (let i = 0; i < todas.length; i++)
    for (let j = i + 1; j < todas.length; j++) {
      const x = todas[i];
      const y = todas[j];
      if (x.libro_id === y.libro_id) continue;
      const s = coseno(v.get(clave(x))!, v.get(clave(y))!);
      if (s < umbral) continue;
      const [a, b] = [x.libro_id, y.libro_id].sort();
      const k = `${a}|${b}`;
      if (!mejor.has(k) || mejor.get(k)!.parecido < s)
        mejor.set(k, { a, b, parecido: Math.round(s * 100) / 100, ideas: a === x.libro_id ? [x.titulo, y.titulo] : [y.titulo, x.titulo] });
    }
  return [...mejor.values()];
}
