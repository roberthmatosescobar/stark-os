// Chronos 0.33 · Ficha de consulta del lector (como el Kindle): diccionario (Wikcionario en español), Wikipedia y traducción.
// Reglas puras para leer el wikitexto del Wikcionario. Todo se muestra como texto y siempre con su fuente.

export type EntradaDiccionario = { categoria: string; acepciones: string[] };
export type Diccionario = {
  palabra: string;
  etimologia: string | null;
  entradas: EntradaDiccionario[];
  lema: string | null;
};

/** Convierte un trozo de wikitexto en texto plano legible. */
export function limpiarWiki(s: string): string {
  let t = s;
  // Plantillas de ámbito o uso: {{csem|derecho}} → (derecho)
  t = t.replace(
    /\{\{\s*(?:csem|uso|ámbito|ambito|sem|coloquial|figurado|anticuado|desusado)\s*\|([^{}]*)\}\}/gi,
    (_, p: string) =>
      `(${p
        .split('|')
        .filter((x) => !x.includes('='))
        .join(', ')})`,
  );
  // Enlaces internos: [[a|b]] → b, [[a]] → a
  t = t.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1');
  // Enlaces externos: [url texto] → texto
  t = t.replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, '$1');
  // Plantillas que quedan: se conserva su último parámetro simple si parece texto (p. ej. {{l|es|casa}} → casa).
  for (let i = 0; i < 4 && /\{\{/.test(t); i++)
    t = t.replace(/\{\{([^{}]*)\}\}/g, (_, c: string) => {
      const partes = c
        .split('|')
        .map((x) => x.trim())
        .filter((x) => x && !x.includes('='));
      const nombre = (partes[0] ?? '').toLowerCase();
      if (/^(ref|cita|plm|trad|clear|pron|etimología|etim|sinónimo|antónimo|hiperónimo|hipónimo|relacionado|derivad)/.test(nombre)) return '';
      return partes.length > 1 ? partes[partes.length - 1] : '';
    });
  t = t.replace(/<ref[^>]*>[\s\S]*?<\/ref>|<ref[^>]*\/>/gi, '').replace(/<[^>]+>/g, '');
  t = t.replace(/'{2,}/g, '');
  return t
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:])/g, '$1')
    .trim();
}

/** Lee la sección en español de una página del Wikcionario (wikitexto). */
export function leerWikcionario(palabra: string, wikitexto: string): Diccionario | null {
  const ini = wikitexto.search(/^==\s*\{\{\s*lengua\s*\|\s*es\s*\}\}\s*==\s*$/m);
  if (ini === -1) return null;
  const resto = wikitexto.slice(ini).split('\n').slice(1).join('\n');
  const fin = resto.search(/^==\s*[^=]/m);
  const sec = fin === -1 ? resto : resto.slice(0, fin);
  let etimologia: string | null = null;
  const entradas: EntradaDiccionario[] = [];
  let actual: EntradaDiccionario | null = null;
  let enEtim = false;
  let lema: string | null = null;
  for (const linea of sec.split('\n')) {
    const h = /^={3,4}\s*(.+?)\s*={3,4}\s*$/.exec(linea);
    if (h) {
      const nombre = h[1];
      enEtim = /etimolog/i.test(nombre);
      if (enEtim || /pronunciaci|traducci|véase|vease|referencias|información adicional|locuciones|refranes|conjugaci|descendientes/i.test(nombre)) {
        actual = null;
        continue;
      }
      // {{sustantivo femenino|es}} → Sustantivo femenino
      const cat = /\{\{\s*([^|}]+)/.exec(nombre)?.[1] ?? nombre;
      actual = {
        categoria: cat.charAt(0).toUpperCase() + cat.slice(1),
        acepciones: [],
      };
      entradas.push(actual);
      continue;
    }
    if (enEtim && !etimologia && linea.trim() && !linea.startsWith('{{etimología|leng=es}}')) {
      const e = linea.match(/\{\{\s*etimolog[ií]a\s*\|([^}]*)\}\}/i);
      if (e) {
        const p = e[1]
          .split('|')
          .map((x) => x.trim())
          .filter((x) => x && !x.includes('='));
        if (p[0] === 'la' && p[1]) etimologia = `Del latín ${p[1]}${p[2] ? ` («${p[2]}»)` : ''}.`;
        else if (p[0] === 'sufijo' && p[1]) etimologia = `De ${p[1]} y el sufijo -${p[2] ?? ''}.`.replace(/-\./, '.');
        else if (p.length >= 2 && /^[a-z-]{2,4}$/.test(p[0])) etimologia = `Del ${p[0]} ${p[1]}.`;
      } else {
        const x = limpiarWiki(linea);
        if (x.length > 3) etimologia = x.slice(0, 300);
      }
      continue;
    }
    const d = /^;\s*\d+\s*([^:]*):\s*(.+)$/.exec(linea);
    if (d && actual) {
      // Forma flexiva: {{f.adj2|todo}} → «Forma de todo» y se recuerda el lema para consultarlo.
      const forma = /\{\{\s*(?:f\.[^|}]*|forma [^|}]*|plural|femenino|participio|gerundio|infinitivo)\s*\|([^}]*)\}\}/i.exec(d[2]);
      if (forma && !lema) {
        const p = forma[1]
          .split('|')
          .map((x) => x.trim())
          .filter((x) => x && !x.includes('='));
        if (p.length) lema = p[0].replace(/[\[\]]/g, ''); // el primer parámetro es el lema
      }
      const ambito = limpiarWiki(d[1]); // {{csem|derecho}} antes de los dos puntos → (derecho)
      const texto = [ambito, limpiarWiki(d[2])].filter(Boolean).join(': ');
      if (texto) actual.acepciones.push(texto.slice(0, 500));
    }
  }
  const llenas = entradas
    .filter((e) => e.acepciones.length)
    .slice(0, 6)
    .map((e) => ({ ...e, acepciones: e.acepciones.slice(0, 8) }));
  if (!llenas.length && !lema) return null;
  return {
    palabra,
    etimologia,
    entradas: llenas,
    lema: lema && lema.toLowerCase() !== palabra.toLowerCase() ? lema : null,
  };
}

export const IDIOMAS_TRADUCCION = {
  en: 'Inglés',
  pt: 'Portugués',
  fr: 'Francés',
  it: 'Italiano',
  de: 'Alemán',
  es: 'Español',
} as const;
export type Idioma = keyof typeof IDIOMAS_TRADUCCION;
