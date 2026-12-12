/**
 * Conteo de palabras y muletillas sobre la transcripción (0.16). Funciones puras: se prueban sin servidor
 * y se usan también en la app para resaltar cada muletilla dentro del texto.
 *
 * Reglas, pensadas para no contar de más:
 * - «eh», «em», «mmm»: siempre, si Whisper los escribió (suele omitirlos; por eso la app no afirma que no los hubo).
 * - «o sea», «básicamente», «digamos»: siempre.
 * - «la verdad»: solo como «la verdad es que…» o al empezar una frase, no en «dijo la verdad».
 * - «bueno» y «pues»: solo al empezar una frase o tras una pausa escrita (coma, punto…), no en «un buen plan» ni en «es bueno».
 * - «este»: solo seguido de una pausa escrita o repetido («este, …», «este este»), no en «este proyecto».
 * - «¿no?»: solo como coletilla al final de una frase.
 */

export const MULETILLAS = ['eh', 'mmm', 'o sea', 'este', 'bueno', 'pues', 'básicamente', 'digamos', 'la verdad', '¿no?'] as const;
export type Muletilla = (typeof MULETILLAS)[number];

const L = 'a-záéíóúüñ';
const ANTES = `(?<![${L}])`;
const DESPUES = `(?![${L}])`;
const INICIO_FRASE = `(?<=^\\s*|[.,;:!?¡¿…—-]\\s*)`;

const PATRONES: [Muletilla, RegExp][] = [
  ['eh', new RegExp(`${ANTES}(?:eh+|em+|ehm+)${DESPUES}`, 'g')],
  ['mmm', new RegExp(`${ANTES}m{2,}${DESPUES}`, 'g')],
  ['o sea', new RegExp(`${ANTES}o\\s+sea${DESPUES}`, 'g')],
  ['este', new RegExp(`${ANTES}este(?=\\s*[,.…;:]|\\s+este${DESPUES})`, 'g')],
  ['bueno', new RegExp(`${INICIO_FRASE}bueno${DESPUES}`, 'g')],
  ['pues', new RegExp(`${INICIO_FRASE}pues${DESPUES}`, 'g')],
  ['básicamente', new RegExp(`${ANTES}básicamente${DESPUES}`, 'g')],
  ['digamos', new RegExp(`${ANTES}digamos${DESPUES}`, 'g')],
  ['la verdad', new RegExp(`${INICIO_FRASE}la\\s+verdad${DESPUES}(?!\\s+es\\s+que)|${ANTES}la\\s+verdad\\s+es\\s+que`, 'g')],
  ['¿no?', new RegExp(`(?<=[,\\s])¿?no\\?`, 'g')],
];

export interface Hallazgo {
  muletilla: Muletilla;
  inicio: number;
  fin: number;
}

/** Cada muletilla encontrada, con su posición en el texto original. */
export function buscarMuletillas(texto: string): Hallazgo[] {
  const t = texto.toLowerCase();
  const hallazgos: Hallazgo[] = [];
  for (const [muletilla, re] of PATRONES) for (const m of t.matchAll(re)) hallazgos.push({ muletilla, inicio: m.index!, fin: m.index! + m[0].length });
  return hallazgos.sort((a, b) => a.inicio - b.inicio);
}

export function contarMuletillas(texto: string): Partial<Record<Muletilla, number>> {
  const conteo: Partial<Record<Muletilla, number>> = {};
  for (const h of buscarMuletillas(texto)) conteo[h.muletilla] = (conteo[h.muletilla] ?? 0) + 1;
  return conteo;
}

export function contarPalabras(texto: string): number {
  return (texto.match(new RegExp(`[${L}0-9]+(?:['’-][${L}0-9]+)*`, 'gi')) ?? []).length;
}
