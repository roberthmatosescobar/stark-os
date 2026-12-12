/**
 * Conteo de palabras y muletillas sobre la transcripción (0.16). Funciones puras: se prueban sin servidor.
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

const LETRA = 'a-záéíóúüñ';

function normalizar(texto: string): string {
  return ` ${texto.toLowerCase().replace(/\s+/g, ' ')} `;
}

function contar(re: RegExp, t: string): number {
  return [...t.matchAll(re)].length;
}

export function contarPalabras(texto: string): number {
  return (texto.match(new RegExp(`[${LETRA}0-9]+(?:['’-][${LETRA}0-9]+)*`, 'gi')) ?? []).length;
}

export function contarMuletillas(texto: string): Partial<Record<Muletilla, number>> {
  const t = normalizar(texto);
  const borde = `(?<![${LETRA}])`;
  const fin = `(?![${LETRA}])`;
  const inicioFrase = `(?:^|[.,;:!?¡¿…—-]\\s*|^\\s*)`;
  const conteo: Record<string, number> = {
    eh: contar(new RegExp(`${borde}(?:eh+|em+|ehm+)${fin}`, 'g'), t),
    mmm: contar(new RegExp(`${borde}m{2,}${fin}`, 'g'), t),
    'o sea': contar(new RegExp(`${borde}o sea${fin}`, 'g'), t),
    este: contar(new RegExp(`${borde}este(?=\\s*[,.…;:]|\\s+este${fin})`, 'g'), t),
    bueno: contar(new RegExp(`${inicioFrase}bueno${fin}`, 'g'), t.trimStart()),
    pues: contar(new RegExp(`${inicioFrase}pues${fin}`, 'g'), t.trimStart()),
    básicamente: contar(new RegExp(`${borde}básicamente${fin}`, 'g'), t),
    digamos: contar(new RegExp(`${borde}digamos${fin}`, 'g'), t),
    'la verdad': contar(new RegExp(`${inicioFrase}la verdad${fin}(?!\\s+es\\s+que)|${borde}la verdad es que`, 'g'), t.trimStart()),
    '¿no?': contar(new RegExp(`[,\\s]¿?no\\?`, 'g'), t),
  };
  return Object.fromEntries(Object.entries(conteo).filter(([, n]) => n > 0)) as Partial<Record<Muletilla, number>>;
}
