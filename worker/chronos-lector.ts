// Chronos 0.32 · Lector: reglas puras del texto del libro y de los resaltados.
// El texto llega ya convertido en el navegador a bloques de texto plano (título, párrafo o cita): nunca se guarda ni se muestra HTML.

// Los cinco colores de resaltado del Kindle, en su mismo orden.
export const COLORES = ['aguamarina', 'rosa', 'naranja', 'amarillo', 'verde'] as const;
export type Color = (typeof COLORES)[number];
export const NOMBRE_COLOR: Record<Color, string> = { aguamarina: 'Aguamarina', rosa: 'Rosa', naranja: 'Naranja', amarillo: 'Amarillo', verde: 'Verde' };
/** Tonos tomados de la app del Kindle. */
export const TONO_COLOR: Record<Color, string> = { aguamarina: '#4bd9db', rosa: '#fca5a5', naranja: '#fdb75e', amarillo: '#ffe769', verde: '#3fe0ab' };
export const TIPOS_BLOQUE = ['h', 'p', 'q'] as const;
/** c: tramos en cursiva [inicio, fin) dentro de x (los títulos de obras suelen ir en cursiva). */
export type Bloque = { k: (typeof TIPOS_BLOQUE)[number]; x: string; c?: [number, number][] };

export const MAX_CAPITULOS = 600;
export const MAX_BLOQUES = 6000;
export const MAX_BLOQUE = 20_000;
export const MAX_CAPITULO = 1_500_000;

/** Valida un capítulo: título y bloques de texto plano. Devuelve el capítulo limpio o un mensaje. */
export function validarCapitulo(v: unknown): { titulo: string; bloques: Bloque[]; caracteres: number } | string {
  const c = v as { titulo?: unknown; bloques?: unknown } | null;
  if (!c || typeof c !== 'object') return 'El capítulo no es válido.';
  const titulo = typeof c.titulo === 'string' ? c.titulo.trim().slice(0, 300) : '';
  if (!titulo) return 'Cada capítulo necesita un título.';
  if (!Array.isArray(c.bloques) || c.bloques.length === 0 || c.bloques.length > MAX_BLOQUES) return `Cada capítulo necesita entre 1 y ${MAX_BLOQUES} bloques.`;
  const bloques: Bloque[] = [];
  let caracteres = 0;
  for (const b of c.bloques as { k?: unknown; x?: unknown; c?: unknown }[]) {
    if (!b || !TIPOS_BLOQUE.includes(b.k as Bloque['k']) || typeof b.x !== 'string') return 'Cada bloque necesita tipo (h, p o q) y texto.';
    const x = b.x.replace(/\s+/g, ' ').trim();
    if (!x || x.length > MAX_BLOQUE) return `Cada bloque debe tener entre 1 y ${MAX_BLOQUE} caracteres.`;
    const cur = x === b.x ? cursivasValidas(b.c, x.length) : null;
    bloques.push(cur ? { k: b.k as Bloque['k'], x, c: cur } : { k: b.k as Bloque['k'], x });
    caracteres += x.length;
  }
  if (caracteres > MAX_CAPITULO) return 'El capítulo es demasiado largo.';
  return { titulo, bloques, caracteres };
}

/** Tramos de cursiva: enteros, en orden, sin solaparse y dentro del texto. Si algo no cuadra, se ignoran (el texto se lee igual). */
function cursivasValidas(v: unknown, largo: number): [number, number][] | null {
  if (!Array.isArray(v) || !v.length || v.length > 500) return null;
  let previo = 0;
  for (const r of v) {
    if (!Array.isArray(r) || r.length !== 2 || !Number.isInteger(r[0]) || !Number.isInteger(r[1]) || r[0] < previo || r[1] <= r[0] || r[1] > largo) return null;
    previo = r[1];
  }
  return v as [number, number][];
}

/** Parte [desde, hasta) en tramos con o sin cursiva. */
export function conCursivas(desde: number, hasta: number, c: [number, number][] | undefined): { desde: number; hasta: number; cursiva: boolean }[] {
  const out: { desde: number; hasta: number; cursiva: boolean }[] = [];
  let k = desde;
  for (const [a, z] of c ?? []) {
    if (z <= k || a >= hasta) continue;
    if (a > k) out.push({ desde: k, hasta: a, cursiva: false });
    out.push({ desde: Math.max(a, k), hasta: Math.min(z, hasta), cursiva: true });
    k = Math.min(z, hasta);
  }
  if (k < hasta) out.push({ desde: k, hasta, cursiva: false });
  return out;
}

export type NuevoResaltado = { n: number; b: number; ini: number; b2: number; fin: number; texto: string; color: Color; nota: string | null };

/** Valida un resaltado contra los bloques de su capítulo: posiciones dentro del texto y texto igual al resaltado. */
export function validarResaltado(v: Record<string, unknown>, bloques: Bloque[] | null): NuevoResaltado | string {
  const ent = (x: unknown) => (Number.isInteger(x) && (x as number) >= 0 ? (x as number) : null);
  const n = ent(v.n), b = ent(v.b), ini = ent(v.ini), b2 = ent(v.b2 ?? v.b), fin = ent(v.fin);
  if (n === null || b === null || ini === null || b2 === null || fin === null) return 'La posición del resaltado no es válida.';
  if (!COLORES.includes(v.color as Color)) return 'Elige aguamarina, rosa, naranja, amarillo o verde.';
  if (!bloques) return 'Ese capítulo no existe.';
  if (b2 < b || (b2 === b && fin <= ini)) return 'El resaltado debe terminar después de empezar.';
  if (b2 >= bloques.length || ini > bloques[b].x.length || fin > bloques[b2].x.length) return 'El resaltado sale del texto del capítulo.';
  if (b2 - b > 60) return 'Un resaltado puede abarcar hasta 60 párrafos.';
  const texto = textoEntre(bloques, b, ini, b2, fin);
  if (!texto.trim()) return 'El resaltado está vacío.';
  const nota = typeof v.nota === 'string' && v.nota.trim() ? v.nota.trim().slice(0, 4000) : null;
  return { n, b, ini, b2, fin, texto: texto.slice(0, 20_000), color: v.color as Color, nota };
}

/** El texto entre dos posiciones (bloque, carácter); los párrafos se separan con un salto de línea. */
export function textoEntre(bloques: Bloque[], b: number, ini: number, b2: number, fin: number): string {
  if (b === b2) return bloques[b].x.slice(ini, fin);
  const partes = [bloques[b].x.slice(ini)];
  for (let i = b + 1; i < b2; i++) partes.push(bloques[i].x);
  partes.push(bloques[b2].x.slice(0, fin));
  return partes.join('\n');
}

export type Tramo = { desde: number; hasta: number; id?: string; color?: Color };

/**
 * Parte el texto de un bloque en tramos con o sin resaltado. Si dos resaltados se cruzan, gana el más reciente
 * (el último de la lista), como en el Kindle.
 */
export function tramos(largo: number, rangos: { desde: number; hasta: number; id: string; color: Color }[]): Tramo[] {
  const dueno: (number | -1)[] = new Array(largo).fill(-1);
  rangos.forEach((r, i) => {
    for (let k = Math.max(0, r.desde); k < Math.min(largo, r.hasta); k++) dueno[k] = i;
  });
  const out: Tramo[] = [];
  let k = 0;
  while (k < largo) {
    const d = dueno[k];
    let j = k;
    while (j < largo && dueno[j] === d) j++;
    out.push(d === -1 ? { desde: k, hasta: j } : { desde: k, hasta: j, id: rangos[d].id, color: rangos[d].color });
    k = j;
  }
  return out;
}

/** Rangos de cada resaltado dentro de un bloque concreto. */
export function rangosEnBloque(b: number, largo: number, rs: { id: string; b: number; ini: number; b2: number; fin: number; color: Color }[]) {
  return rs
    .filter((r) => r.b <= b && b <= r.b2)
    .map((r) => ({ id: r.id, color: r.color, desde: r.b === b ? r.ini : 0, hasta: r.b2 === b ? r.fin : largo }));
}

/** Porcentaje leído según el capítulo y el bloque, usando los caracteres de cada capítulo. */
export function porcentajeLeido(caracteres: number[], n: number, b: number, bloques: Bloque[] | null): number {
  const total = caracteres.reduce((a, c) => a + c, 0);
  if (!total) return 0;
  let antes = caracteres.slice(0, n).reduce((a, c) => a + c, 0);
  if (bloques) antes += bloques.slice(0, b).reduce((a, x) => a + x.x.length, 0);
  return Math.min(100, Math.round((antes / total) * 1000) / 10);
}

/** Índice de un libro en el repositorio privado: chronos/textos/<ID>/indice.json. */
export type IndiceTexto = { formato: 'stark-chronos-texto/1'; libro: string; archivo?: string; capitulos: { n: number; titulo: string; caracteres: number; archivo: string }[] };
export function validarIndice(v: unknown, carpeta: string): IndiceTexto | string {
  const x = v as IndiceTexto | null;
  if (!x || x.formato !== 'stark-chronos-texto/1') return 'El índice no tiene el formato stark-chronos-texto/1.';
  if (typeof x.libro !== 'string' || !/^CH-[A-Z0-9][A-Z0-9-]{1,60}$/.test(x.libro)) return 'El índice necesita el id del libro (CH-...).';
  if (!Array.isArray(x.capitulos) || !x.capitulos.length || x.capitulos.length > MAX_CAPITULOS) return 'El índice necesita capítulos.';
  for (const [i, c] of x.capitulos.entries()) {
    if (c?.n !== i || typeof c.titulo !== 'string' || !c.titulo.trim() || !Number.isInteger(c.caracteres) || c.caracteres < 1 || c.caracteres > MAX_CAPITULO) return 'Cada capítulo del índice necesita n en orden, título y caracteres.';
    if (typeof c.archivo !== 'string' || !/^[A-Za-z0-9_.-]{1,80}\.json$/.test(c.archivo)) return 'Cada capítulo del índice necesita su archivo.';
  }
  void carpeta;
  return x;
}
