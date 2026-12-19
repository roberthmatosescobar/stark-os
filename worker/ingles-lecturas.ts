// Stark English Academy · lecturas graduadas (0.27). Contenido original del repositorio privado
// (academia/ingles/LEC-<nivel>-<nnn>.json). Validación pura, compartida por el Worker, la app y las pruebas.

export const FORMATO_LECTURA = 'stark-english-lectura/1';
export const PATRON_LECTURA = /^LEC-(A1|A2|B1|B2|C1|C2)-\d{3}$/;

export interface PreguntaLectura {
  id: string;
  enunciado: string;
  opciones: string[];
  correcta: number;
  explicacion: string;
}
export interface Lectura {
  formato: typeof FORMATO_LECTURA;
  id: string;
  version: string;
  nivel: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
  titulo: string;
  tema: string;
  texto: string;
  glosario: { en: string; es: string }[];
  preguntas: PreguntaLectura[];
  fuente: string;
}

/** Extensión por nivel (palabras). Un A1 corto se lee de una vez; un C1 se parece a un artículo. */
export const PALABRAS_LECTURA: Record<Lectura['nivel'], [number, number]> = {
  A1: [50, 220],
  A2: [100, 320],
  B1: [200, 550],
  B2: [300, 850],
  C1: [400, 1200],
  C2: [400, 1500],
};

export const contarPalabrasLectura = (t: string) => t.split(/\s+/).filter((w) => /[A-Za-z]/.test(w)).length;

export function esFormatoLectura(crudo: string): boolean {
  return /"formato"\s*:\s*"stark-english-lectura\//.test(crudo.slice(0, 400));
}

const texto = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

/** Devuelve la lectura validada o un mensaje con el primer problema encontrado. */
export function analizarLectura(crudo: string): Lectura | string {
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(crudo);
  } catch {
    return 'El archivo no es JSON válido.';
  }
  if (d.formato !== FORMATO_LECTURA) return `El formato debe ser ${FORMATO_LECTURA}.`;
  if (typeof d.id !== 'string' || !PATRON_LECTURA.test(d.id)) return 'El id debe ser LEC-<nivel>-<nnn>, por ejemplo LEC-A1-001.';
  const nivel = d.id.slice(4, 6) as Lectura['nivel'];
  if (d.nivel !== nivel) return `El nivel (${String(d.nivel)}) no coincide con el id (${nivel}).`;
  if (!texto(d.version, 20) || !texto(d.titulo, 120) || !texto(d.fuente, 400)) return 'Faltan versión, título o fuente.';
  if (typeof d.tema !== 'string') return 'Falta el tema.';
  if (!texto(d.texto, 12_000)) return 'Falta el texto.';
  const n = contarPalabrasLectura(d.texto as string);
  const [min, max] = PALABRAS_LECTURA[nivel];
  if (n < min || n > max) return `Un texto ${nivel} debe tener entre ${min} y ${max} palabras (tiene ${n}).`;
  if (!Array.isArray(d.glosario) || !d.glosario.every((g) => texto(g?.en, 80) && texto(g?.es, 120))) return 'El glosario debe ser una lista de {en, es}.';
  const ps = d.preguntas;
  if (!Array.isArray(ps) || ps.length < 2 || ps.length > 8) return 'Debe haber de 2 a 8 preguntas.';
  const ids = new Set<string>();
  for (const p of ps as PreguntaLectura[]) {
    if (!texto(p?.id, 20) || ids.has(p.id)) return 'Cada pregunta necesita un id único.';
    ids.add(p.id);
    if (!texto(p.enunciado, 300) || !texto(p.explicacion, 400)) return `La pregunta ${p.id} necesita enunciado y explicación.`;
    if (!Array.isArray(p.opciones) || p.opciones.length < 2 || p.opciones.length > 4 || !p.opciones.every((o) => texto(o, 200)))
      return `La pregunta ${p.id} debe tener de 2 a 4 opciones.`;
    if (!Number.isInteger(p.correcta) || p.correcta < 0 || p.correcta >= p.opciones.length) return `La respuesta correcta de ${p.id} está fuera de rango.`;
  }
  return d as unknown as Lectura;
}
