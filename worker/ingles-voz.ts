// Stark English Academy · análisis de voz (0.26). Funciones puras, compartidas por el Worker, la app y las pruebas.
// Miden si se te entiende (palabras reconocidas, pausas, muletillas); nunca califican el acento.
import { normalizar } from './ingles-calculo';

export type EstadoPalabra = 'ok' | 'cambiada' | 'omitida' | 'agregada';
export interface PalabraAlineada {
  esperada: string | null;
  dicha: string | null;
  estado: EstadoPalabra;
}

/** Palabras normalizadas (sin signos, contracciones expandidas, ortografía británica). */
export const palabras = (t: string) => normalizar(t).split(' ').filter(Boolean);

/**
 * Alinea lo que debías decir con lo que el transcriptor oyó (distancia de edición por palabras).
 * Devuelve cada palabra con su estado y el porcentaje de palabras esperadas que se reconocieron.
 */
export function alinear(esperado: string, dicho: string): { palabras: PalabraAlineada[]; reconocido: number | null } {
  const a = palabras(esperado);
  const b = palabras(dicho);
  if (!a.length) return { palabras: b.map((d) => ({ esperada: null, dicha: d, estado: 'agregada' })), reconocido: null };
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  const out: PalabraAlineada[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) {
      out.push({ esperada: a[i - 1], dicha: b[j - 1], estado: a[i - 1] === b[j - 1] ? 'ok' : 'cambiada' });
      i--;
      j--;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      out.push({ esperada: a[i - 1], dicha: null, estado: 'omitida' });
      i--;
    } else {
      out.push({ esperada: null, dicha: b[j - 1], estado: 'agregada' });
      j--;
    }
  }
  out.reverse();
  const ok = out.filter((p) => p.estado === 'ok').length;
  return { palabras: out, reconocido: Math.round((ok / n) * 100) };
}

// ── Ritmo ───────────────────────────────────────────────────────────────────
export interface TiempoPalabra {
  palabra: string;
  inicio: number; // segundos
  fin: number;
}
/** Una pausa cuenta si dura al menos 0,5 s. Es «entre ideas» si la palabra anterior cierra una frase (. ? ! ,). */
export function pausasDeTiempos(t: TiempoPalabra[], minimo = 0.5) {
  const pausas: { despues: string; segundos: number; entreIdeas: boolean }[] = [];
  for (let i = 1; i < t.length; i++) {
    const hueco = t[i].inicio - t[i - 1].fin;
    if (hueco >= minimo) pausas.push({ despues: t[i - 1].palabra, segundos: Math.round(hueco * 10) / 10, entreIdeas: /[.?!,;:]$/.test(t[i - 1].palabra.trim()) });
  }
  const habla = t.length ? t[t.length - 1].fin - t[0].inicio : 0;
  return {
    pausas,
    entreIdeas: pausas.filter((p) => p.entreIdeas).length,
    aMitad: pausas.filter((p) => !p.entreIdeas).length,
    palabrasPorMinuto: habla >= 3 ? Math.round((t.length / habla) * 60) : null,
  };
}

/** Lee los tiempos por palabra de Whisper si vienen (segments[].words) o, si no, de los cues del VTT por segmento. */
export function tiemposDeWhisper(d: unknown): TiempoPalabra[] | null {
  const segs = (d as { segments?: { start?: number; end?: number; text?: string; words?: { word?: string; start?: number; end?: number }[] }[] })?.segments;
  if (Array.isArray(segs)) {
    const ws = segs.flatMap((s) => (Array.isArray(s.words) ? s.words : []));
    if (ws.length && ws.every((w) => typeof w.start === 'number' && typeof w.end === 'number')) return ws.map((w) => ({ palabra: String(w.word ?? '').trim(), inicio: w.start!, fin: w.end! }));
  }
  return null;
}

const MULETILLAS = ['um', 'uh', 'erm', 'er', 'hmm', 'you know', 'i mean', 'like', 'sort of', 'kind of'];
/** Muletillas en el texto. El transcriptor a veces las borra, así que puede quedarse corto. */
export function contarMuletillas(texto: string): { total: number; detalle: Record<string, number> } {
  const t = ` ${normalizar(texto)} `;
  const detalle: Record<string, number> = {};
  let total = 0;
  for (const m of MULETILLAS) {
    // «like» solo cuenta como muletilla entre comas o repetido («like, like»), no «I like coffee».
    const re = m === 'like' ? /,\s*like\s*,/gi : new RegExp(` ${m} `, 'g');
    const n = (m === 'like' ? texto.match(re) : t.match(re))?.length ?? 0;
    if (n) ((detalle[m] = n), (total += n));
  }
  return { total, detalle };
}

// ── Sonidos difíciles para hispanohablantes (pares mínimos) ─────────────────────
export interface ParMinimo {
  a: string;
  b: string;
  pista: string;
}
export interface GrupoSonidos {
  id: string;
  titulo: string;
  explicacion: string;
  pares: ParMinimo[];
}
export const SONIDOS: GrupoSonidos[] = [
  {
    id: 'i-larga',
    titulo: 'ship / sheep',
    explicacion: 'La «i» corta y relajada (ship) frente a la «i:» larga y tensa (sheep). En español solo hay una i, por eso cuesta.',
    pares: [
      { a: 'ship', b: 'sheep', pista: 'sheep es más larga y con la boca más estirada.' },
      { a: 'live', b: 'leave', pista: 'leave es larga.' },
      { a: 'sit', b: 'seat', pista: 'seat es larga.' },
      { a: 'fill', b: 'feel', pista: 'feel es larga.' },
    ],
  },
  {
    id: 'b-v',
    titulo: 'b / v',
    explicacion: 'En inglés la v se hace con los dientes de arriba sobre el labio de abajo; la b, con los dos labios. En español suenan igual.',
    pares: [
      { a: 'best', b: 'vest', pista: 'vest: dientes sobre el labio.' },
      { a: 'ban', b: 'van', pista: 'van: dientes sobre el labio.' },
      { a: 'boat', b: 'vote', pista: 'vote: dientes sobre el labio.' },
    ],
  },
  {
    id: 'teen-ty',
    titulo: 'thirteen / thirty',
    explicacion: 'En -teen la fuerza va al final (thir-TEEN); en -ty, al principio (THIR-ty).',
    pares: [
      { a: 'thirteen', b: 'thirty', pista: 'thirteen: fuerza al final.' },
      { a: 'fourteen', b: 'forty', pista: 'fourteen: fuerza al final.' },
      { a: 'fifteen', b: 'fifty', pista: 'fifteen: fuerza al final.' },
    ],
  },
  {
    id: 's-inicial',
    titulo: 'S al inicio: school, Spain',
    explicacion: 'En inglés no se agrega «e» antes de s + consonante: school, no «eschool».',
    pares: [
      { a: 'school', b: 'a school', pista: 'Sin «e» delante.' },
      { a: 'Spain', b: 'is Spain', pista: 'Sin «e» delante.' },
      { a: 'student', b: 'a student', pista: 'Sin «e» delante.' },
    ],
  },
  {
    id: 'ed-final',
    titulo: 'Final -ed: worked, wanted',
    explicacion: 'La -ed casi nunca agrega sílaba: worked suena «workt». Solo agrega sílaba después de t o d: wanted, needed.',
    pares: [
      { a: 'work', b: 'worked', pista: 'worked: una sola sílaba, termina en «t».' },
      { a: 'want', b: 'wanted', pista: 'wanted: dos sílabas.' },
      { a: 'play', b: 'played', pista: 'played: una sílaba, termina en «d».' },
    ],
  },
  {
    id: 'h',
    titulo: 'h aspirada: hat / at',
    explicacion: 'La h inglesa es un soplo suave, no una j española ni muda.',
    pares: [
      { a: 'hat', b: 'at', pista: 'hat: soplo suave al inicio.' },
      { a: 'heat', b: 'eat', pista: 'heat: soplo suave.' },
      { a: 'hold', b: 'old', pista: 'hold: soplo suave.' },
    ],
  },
];
