// Formato 2.0 de las clases de la Executive Academy (SEA) y la STARK Academy de IA (SAI).
// La clase sigue siendo Markdown (la teoría rigurosa no cambia) y suma bloques interactivos escritos como código cercado:
//   ```comprueba   preguntas de recuperación con corrección inmediata (JSON)
//   ```tarjetas    tarjetas para el repaso diario (JSON)
//   ```tip         consejo de experto (texto; «Fuente: título | https://…» opcional en la última línea)
//   ```dato        dato con fuente obligatoria (JSON con url https)
//   ```ejercicio   práctica con consigna, rúbrica, pista y solución (JSON; «lab»: voz | ia)
//   ```errores     errores típicos: mal, bien y por qué (JSON)
//   ```usalo-hoy   misión real de 5 minutos (texto)
// Funciones puras: las usan el Worker (validar e importar) y la app (mostrar). Nada del archivo se ejecuta.

export interface Pregunta {
  id: string;
  enunciado: string;
  opciones: string[];
  correcta: number;
  explicacion: string;
}
export interface Comprueba {
  id: string;
  titulo?: string;
  preguntas: Pregunta[];
}
export interface TarjetaClase {
  id: string;
  frente: string;
  reverso: string;
}
export interface Dato {
  texto: string;
  fuente: string;
  url: string;
}
export interface Criterio {
  criterio: string;
  niveles: string[]; // del más bajo al más alto, 3 o 4 niveles
}
export interface Ejercicio {
  id: string;
  titulo: string;
  minutos: number;
  consigna: string;
  pasos?: string[];
  rubrica: Criterio[];
  pista: string;
  solucion: string;
  lab?: 'voz' | 'ia';
}
export interface ErrorClase {
  mal: string;
  bien: string;
  por_que: string;
}
export interface Tip {
  texto: string;
  fuente?: string;
  url?: string;
}

export type Bloque2 =
  | { tipo: 'comprueba'; datos: Comprueba }
  | { tipo: 'tarjetas'; datos: TarjetaClase[] }
  | { tipo: 'tip'; datos: Tip }
  | { tipo: 'dato'; datos: Dato }
  | { tipo: 'ejercicio'; datos: Ejercicio }
  | { tipo: 'errores'; datos: ErrorClase[] }
  | { tipo: 'usalo-hoy'; datos: { texto: string } };

export const LENGUAJES_2 = ['comprueba', 'tarjetas', 'tip', 'dato', 'ejercicio', 'errores', 'usalo-hoy'] as const;

/** ¿La clase declara el formato 2.0? (línea «- Formato: 2.0» en la ficha). */
export const esFormato2 = (md: string) => /^\s*-\s*Formato:\s*2(\.\d+)?\s*$/im.test(md);

const txt = (v: unknown, max = 4000) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const idOk = (v: unknown) => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(v);
const httpsOk = (v: unknown) => {
  if (typeof v !== 'string') return false;
  try {
    return new URL(v).protocol === 'https:';
  } catch {
    return false;
  }
};

/** Bloques cercados con un lenguaje del formato 2.0, en orden. */
export function bloquesCercados(md: string): { lang: string; texto: string }[] {
  const out: { lang: string; texto: string }[] = [];
  const re = /^```([a-z-]+)[^\n]*\n([\s\S]*?)^```\s*$/gm;
  for (const m of md.matchAll(re)) if ((LENGUAJES_2 as readonly string[]).includes(m[1])) out.push({ lang: m[1], texto: m[2] });
  return out;
}

/** Tip en texto: la última línea «Fuente: título | https://…» (opcional) se separa. */
export function leerTip(texto: string): Tip {
  const lineas = texto.trim().split('\n');
  const ult = /^Fuente:\s*(.+?)\s*\|\s*(https:\/\/\S+)\s*$/i.exec(lineas.at(-1) ?? '');
  if (ult) return { texto: lineas.slice(0, -1).join('\n').trim(), fuente: ult[1], url: ult[2] };
  return { texto: texto.trim() };
}

/** Interpreta un bloque. Devuelve el bloque o un motivo legible. */
export function leerBloque(lang: string, texto: string): Bloque2 | string {
  if (lang === 'tip') {
    const t = leerTip(texto);
    return txt(t.texto, 1500) ? { tipo: 'tip', datos: t } : 'Tip vacío o demasiado largo.';
  }
  if (lang === 'usalo-hoy') return txt(texto.trim(), 1000) ? { tipo: 'usalo-hoy', datos: { texto: texto.trim() } } : '«Úsalo hoy» vacío.';
  let d: any;
  try {
    d = JSON.parse(texto);
  } catch {
    return `El bloque «${lang}» no es JSON válido.`;
  }
  if (lang === 'comprueba') {
    if (!idOk(d?.id)) return 'Comprueba: falta un id (minúsculas, números y guiones).';
    if (!Array.isArray(d.preguntas) || d.preguntas.length < 3 || d.preguntas.length > 8) return `Comprueba ${d.id}: entre 3 y 8 preguntas.`;
    const ids = new Set<string>();
    for (const p of d.preguntas) {
      if (!idOk(p?.id) || ids.has(p.id)) return `Comprueba ${d.id}: pregunta sin id o repetida.`;
      ids.add(p.id);
      if (!txt(p.enunciado, 600) || !txt(p.explicacion, 1200)) return `Comprueba ${d.id}, ${p.id}: faltan el enunciado o la explicación.`;
      if (!Array.isArray(p.opciones) || p.opciones.length < 2 || p.opciones.length > 5 || !p.opciones.every((o: unknown) => txt(o, 300)))
        return `Comprueba ${d.id}, ${p.id}: entre 2 y 5 opciones.`;
      if (!Number.isInteger(p.correcta) || p.correcta < 0 || p.correcta >= p.opciones.length) return `Comprueba ${d.id}, ${p.id}: respuesta correcta inválida.`;
    }
    return { tipo: 'comprueba', datos: d };
  }
  if (lang === 'tarjetas') {
    if (!Array.isArray(d) || !d.length || d.length > 20) return 'Tarjetas: entre 1 y 20 por bloque.';
    for (const t of d) if (!idOk(t?.id) || !txt(t.frente, 300) || !txt(t.reverso, 800)) return `Tarjeta ${t?.id ?? '?'}: faltan id, frente o reverso.`;
    return { tipo: 'tarjetas', datos: d };
  }
  if (lang === 'dato') {
    if (!txt(d?.texto, 800) || !txt(d.fuente, 300)) return 'Dato: faltan el texto o la fuente.';
    if (!httpsOk(d.url)) return `Dato «${String(d.texto).slice(0, 40)}…»: la fuente necesita un enlace https.`;
    return { tipo: 'dato', datos: d };
  }
  if (lang === 'ejercicio') {
    if (!idOk(d?.id) || !txt(d.titulo, 200) || !txt(d.consigna, 3000) || !txt(d.pista, 1500) || !txt(d.solucion, 4000))
      return `Ejercicio ${d?.id ?? '?'}: faltan id, título, consigna, pista o solución.`;
    if (!Number.isInteger(d.minutos) || d.minutos < 1 || d.minutos > 90) return `Ejercicio ${d.id}: minutos entre 1 y 90.`;
    if (!Array.isArray(d.rubrica) || d.rubrica.length < 2 || d.rubrica.length > 6) return `Ejercicio ${d.id}: la rúbrica necesita entre 2 y 6 criterios.`;
    for (const c of d.rubrica)
      if (!txt(c?.criterio, 120) || !Array.isArray(c.niveles) || c.niveles.length < 3 || c.niveles.length > 4 || !c.niveles.every((n: unknown) => txt(n, 400)))
        return `Ejercicio ${d.id}: cada criterio necesita nombre y 3 o 4 niveles.`;
    if (d.lab !== undefined && d.lab !== 'voz' && d.lab !== 'ia') return `Ejercicio ${d.id}: «lab» debe ser voz o ia.`;
    if (d.pasos !== undefined && (!Array.isArray(d.pasos) || !d.pasos.every((p: unknown) => txt(p, 500)))) return `Ejercicio ${d.id}: pasos inválidos.`;
    return { tipo: 'ejercicio', datos: d };
  }
  if (lang === 'errores') {
    if (!Array.isArray(d) || !d.length) return 'Errores: al menos uno.';
    for (const e of d) if (!txt(e?.mal, 400) || !txt(e.bien, 400) || !txt(e.por_que, 800)) return 'Error típico incompleto (mal, bien y por qué).';
    return { tipo: 'errores', datos: d };
  }
  return `Bloque desconocido: ${lang}.`;
}

export interface Resumen2 {
  comprueba: number;
  preguntas: number;
  tarjetas: number;
  tips: number;
  datos: number;
  ejercicios: number;
  errores: number;
  usalo_hoy: number;
}

/** Mínimos de una clase 2.0 (la regla editorial de rigor que acordamos). */
export const MINIMOS_2: Resumen2 = { comprueba: 3, preguntas: 12, tarjetas: 8, tips: 2, datos: 2, ejercicios: 2, errores: 1, usalo_hoy: 1 };

/** Revisa todos los bloques de una clase 2.0. Devuelve el resumen o el primer problema encontrado. */
export function validarFormato2(md: string): Resumen2 | string {
  const r: Resumen2 = { comprueba: 0, preguntas: 0, tarjetas: 0, tips: 0, datos: 0, ejercicios: 0, errores: 0, usalo_hoy: 0 };
  const ids = new Set<string>();
  const tarjetas = new Set<string>();
  for (const b of bloquesCercados(md)) {
    const v = leerBloque(b.lang, b.texto);
    if (typeof v === 'string') return v;
    if (v.tipo === 'comprueba' || v.tipo === 'ejercicio') {
      if (ids.has(v.datos.id)) return `Id repetido en la clase: ${v.datos.id}.`;
      ids.add(v.datos.id);
    }
    if (v.tipo === 'comprueba') (r.comprueba++, (r.preguntas += v.datos.preguntas.length));
    else if (v.tipo === 'tarjetas') {
      for (const t of v.datos) {
        if (tarjetas.has(t.id)) return `Tarjeta repetida: ${t.id}.`;
        tarjetas.add(t.id);
      }
      r.tarjetas += v.datos.length;
    } else if (v.tipo === 'tip') r.tips++;
    else if (v.tipo === 'dato') r.datos++;
    else if (v.tipo === 'ejercicio') r.ejercicios++;
    else if (v.tipo === 'errores') r.errores += v.datos.length;
    else r.usalo_hoy++;
  }
  const nombres: Record<keyof Resumen2, string> = {
    comprueba: 'bloques «comprueba»',
    preguntas: 'preguntas de comprobación',
    tarjetas: 'tarjetas de repaso',
    tips: 'tips',
    datos: 'datos con fuente',
    ejercicios: 'ejercicios con rúbrica',
    errores: 'errores típicos',
    usalo_hoy: '«Úsalo hoy»',
  };
  for (const k of Object.keys(MINIMOS_2) as (keyof Resumen2)[]) if (r[k] < MINIMOS_2[k]) return `Formato 2.0: hay ${r[k]} ${nombres[k]}; el mínimo es ${MINIMOS_2[k]}.`;
  return r;
}

/** Todas las tarjetas de una clase 2.0 (para el repaso diario). */
export function tarjetasDeClase(md: string): TarjetaClase[] {
  const out: TarjetaClase[] = [];
  for (const b of bloquesCercados(md)) {
    if (b.lang !== 'tarjetas') continue;
    const v = leerBloque(b.lang, b.texto);
    if (typeof v !== 'string' && v.tipo === 'tarjetas') out.push(...v.datos);
  }
  return out;
}
