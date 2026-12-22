// Chronos (0.28) · paquetes de conocimiento por libro y migración desde CHRONOS v1.5. Validación pura.
// Los paquetes viven en el repositorio privado (chronos/libros/*.json) y nunca en el público: contienen resúmenes
// y citas de obras con derechos, solo para uso personal.
import { AREAS, limpiarIsbn, type Area } from './chronos-calculo';

export const FORMATO_PAQUETE = 'stark-chronos-libro/1';
export const PATRON_ID = /^CH-[A-Z0-9][A-Z0-9-]{1,60}$/;
export const MATERIALIDAD = ['nucleo', 'palanca', 'soporte'] as const;
export type Materialidad = (typeof MATERIALIDAD)[number];
export const NOMBRE_MATERIALIDAD: Record<Materialidad, string> = { nucleo: 'NÚCLEO', palanca: 'PALANCA', soporte: 'SOPORTE' };
export const RELACIONES = ['complementa', 'contradice', 'aplica', 'amplia', 'tension', 'variante'] as const;
export type Relacion = (typeof RELACIONES)[number];
export const NOMBRE_RELACION: Record<Relacion, string> = {
  complementa: 'Complementa', contradice: 'Contradice', aplica: 'Aplica', amplia: 'Amplía', tension: 'En tensión con', variante: 'Variante de',
};
export const LECTURA = ['completo', 'capitulos', 'ficha'] as const;
export const NOMBRE_LECTURA: Record<(typeof LECTURA)[number], string> = {
  completo: 'Leerlo completo', capitulos: 'Leer solo los capítulos clave', ficha: 'Con la ficha basta',
};
export const MAX_PAQUETE = 1_500_000;
export const MAX_PORTADA = 400_000;
export const MAX_CITA = 300;

export interface Evidencia {
  afirmacion: string;
  ubicacion?: string;
  estado?: string;
  limites?: string;
}
export interface Idea {
  id: string;
  titulo: string;
  materialidad: Materialidad;
  tipo?: string;
  que_dice: string;
  mecanismo?: string;
  ejemplo?: string;
  paginas?: string;
  usar_cuando?: string;
  evitar_cuando?: string;
  mal_uso?: string;
  capitulo?: string;
  etiquetas?: string[];
  evidencias?: Evidencia[];
  legado?: Record<string, unknown>;
}
export interface Paquete {
  formato: typeof FORMATO_PAQUETE;
  id: string;
  version: string;
  origen?: 'paquete' | 'v1.5';
  generado?: string;
  libro: {
    titulo: string; subtitulo?: string; autor: string; edicion?: string; editorial?: string; anio?: string; isbn?: string;
    idioma?: string; paginas?: number; paginas_nota?: string; area?: Area; etiquetas?: string[];
  };
  portada?: string;
  veredicto?: { nota: number; criterios: { nombre: string; nota: number; porque: string }[]; lectura: (typeof LECTURA)[number]; capitulos_clave?: string[]; porque: string };
  tesis?: string;
  para_ti?: string;
  vista_rapida?: string[];
  contraintuitivo?: string;
  resumen?: string;
  profundo?: string;
  recomendacion?: string;
  pregunta?: string;
  ideas?: Idea[];
  capitulos?: { n: string; titulo: string; paginas?: string; esencia: string }[];
  red_team?: { respaldo?: string; criticas?: { texto: string; fuente?: string; url?: string }[]; limites?: string; riesgo?: string };
  conexiones?: { desde?: string; hacia: string; hacia_libro?: string; relacion: Relacion; porque: string }[];
  aplicacion?: { propuestas?: { titulo: string; detalle: string }[]; ejercicios?: string[]; acciones?: string[] };
  tarjetas?: { id: string; pregunta: string; respuesta: string; idea?: string }[];
  quiz?: { id: string; pregunta: string; respuesta_modelo: string }[];
  citas?: { texto: string; pagina: string }[];
  linkedin?: string[];
  curaduria?: { tipo: string; titulo: string; autor?: string; url?: string; nota?: string }[];
  glosario?: { termino: string; definicion: string }[];
  /** 0.29: resumen largo por capítulo, en palabras propias (no sustituye al libro). */
  resumen_extenso?: { n: string; titulo: string; texto: string; te_llevas?: string }[];
  /** 0.29: pasos concretos para aplicar el libro; cada uno se puede enviar a ARC. */
  plan?: { titulo?: string; nota?: string; pasos: PasoPlan[] };
  /** 0.29: guía para enseñarlo en un taller o una clase. */
  ensenar?: {
    objetivo: string; duracion_min?: number; publico?: string; puntos_clave?: string[]; dinamica?: { min: number; paso: string }[];
    preguntas?: string[]; materiales?: string[];
  };
  /** 0.31: qué leer según el tiempo que tienes (15 minutos, 1 hora, un fin de semana). */
  rutas_lectura?: { minutos: number; titulo: string; pasos: string[] }[];
  legado?: Record<string, unknown>;
}
export interface PasoPlan {
  id: string;
  dia: number;
  titulo: string;
  detalle?: string;
}
export const MAX_DIA_PLAN = 60;

const txt = (v: unknown, max = 20_000) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const opt = (v: unknown, max = 20_000) => v === undefined || v === null || (typeof v === 'string' && v.length <= max);
const lista = (v: unknown) => v === undefined || Array.isArray(v);
const urlOk = (u: unknown) => u === undefined || u === null || u === '' || (typeof u === 'string' && /^https:\/\/[^\s]+$/.test(u) && u.length <= 600);

/** Devuelve el paquete validado o el primer problema encontrado, en palabras. */
export function validarPaquete(crudo: string | Record<string, unknown>): Paquete | string {
  if (typeof crudo === 'string' && crudo.length > MAX_PAQUETE) return 'El paquete supera 1,5 MB.';
  let d: Record<string, any>;
  try {
    d = typeof crudo === 'string' ? JSON.parse(crudo) : crudo;
  } catch {
    return 'El archivo no es JSON válido.';
  }
  if (!d || typeof d !== 'object') return 'El paquete está vacío.';
  if (d.formato !== FORMATO_PAQUETE) return `El formato debe ser ${FORMATO_PAQUETE}.`;
  if (typeof d.id !== 'string' || !PATRON_ID.test(d.id)) return 'El id debe ser CH- seguido de mayúsculas, números o guiones.';
  if (!txt(d.version, 20)) return 'Falta la versión.';
  const l = d.libro;
  if (!l || !txt(l.titulo, 300) || !txt(l.autor, 300)) return 'Faltan el título o el autor.';
  if (l.paginas !== undefined && !(Number.isInteger(l.paginas) && l.paginas > 0 && l.paginas <= 20_000)) return 'Las páginas del libro deben ser un entero positivo.';
  if (l.area !== undefined && !AREAS.includes(l.area)) return 'El área no es válida.';
  if (l.isbn && !limpiarIsbn(l.isbn)) return 'El ISBN no es válido.';
  if (d.portada !== undefined) {
    if (typeof d.portada !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(d.portada)) return 'La portada debe ser una imagen JPEG, PNG o WebP en base64.';
    if (d.portada.length > MAX_PORTADA * 1.37) return 'La portada supera 400 KB.';
  }
  for (const k of ['tesis', 'para_ti', 'contraintuitivo', 'resumen', 'profundo', 'recomendacion', 'pregunta']) if (!opt(d[k])) return `El campo ${k} no es texto válido.`;
  if (d.vista_rapida !== undefined && !(Array.isArray(d.vista_rapida) && d.vista_rapida.every((x: unknown) => txt(x, 1000)))) return 'La vista rápida debe ser una lista de frases.';
  if (d.veredicto !== undefined) {
    const v = d.veredicto;
    if (!(typeof v.nota === 'number' && v.nota >= 0 && v.nota <= 10)) return 'La nota del veredicto va de 0 a 10.';
    if (!['completo', 'capitulos', 'ficha'].includes(v.lectura) || !txt(v.porque, 2000)) return 'El veredicto necesita lectura (completo, capitulos o ficha) y su porqué.';
    if (!Array.isArray(v.criterios) || !v.criterios.every((c: any) => txt(c?.nombre, 80) && typeof c.nota === 'number' && c.nota >= 0 && c.nota <= 10 && txt(c.porque, 1000)))
      return 'Cada criterio del veredicto necesita nombre, nota de 0 a 10 y porqué.';
  }
  if (!lista(d.ideas)) return 'Las ideas deben ser una lista.';
  const ids = new Set<string>();
  for (const i of (d.ideas ?? []) as any[]) {
    if (!txt(i?.id, 40) || ids.has(i.id)) return 'Cada idea necesita un id único.';
    ids.add(i.id);
    if (!txt(i.titulo, 300) || !txt(i.que_dice, 6000)) return `La idea ${i.id} necesita título y qué dice.`;
    if (!MATERIALIDAD.includes(i.materialidad)) return `La idea ${i.id} debe ser nucleo, palanca o soporte.`;
    if (i.evidencias !== undefined && !(Array.isArray(i.evidencias) && i.evidencias.every((e: any) => txt(e?.afirmacion, 4000)))) return `Las evidencias de ${i.id} necesitan su afirmación.`;
  }
  if (!lista(d.capitulos) || !(d.capitulos ?? []).every((c: any) => txt(c?.titulo, 300) && txt(c?.esencia, 8000))) return 'Cada capítulo necesita título y esencia.';
  if (!lista(d.conexiones) || !(d.conexiones ?? []).every((c: any) => txt(c?.hacia, 300) && RELACIONES.includes(c?.relacion) && txt(c?.porque, 2000)))
    return 'Cada conexión necesita a qué apunta, el tipo de relación y su porqué.';
  if (!lista(d.citas)) return 'Las citas deben ser una lista.';
  for (const c of (d.citas ?? []) as any[]) {
    if (!txt(c?.texto, MAX_CITA)) return `Las citas deben ser cortas (hasta ${MAX_CITA} caracteres).`;
    if (!txt(c?.pagina, 40)) return 'Cada cita necesita su página.';
  }
  if (!lista(d.tarjetas) || !(d.tarjetas ?? []).every((t: any) => txt(t?.id, 40) && txt(t?.pregunta, 600) && txt(t?.respuesta, 2000))) return 'Cada tarjeta necesita id, pregunta y respuesta.';
  if (!lista(d.quiz) || !(d.quiz ?? []).every((t: any) => txt(t?.id, 40) && txt(t?.pregunta, 600) && txt(t?.respuesta_modelo, 3000))) return 'Cada pregunta del quiz necesita id, pregunta y respuesta modelo.';
  if (!lista(d.curaduria) || !(d.curaduria ?? []).every((c: any) => txt(c?.titulo, 300) && txt(c?.tipo, 40) && urlOk(c?.url))) return 'Cada recurso de curaduría necesita tipo, título y, si tiene enlace, que sea https.';
  if (d.red_team?.criticas && !(Array.isArray(d.red_team.criticas) && d.red_team.criticas.every((c: any) => txt(c?.texto, 3000) && urlOk(c?.url))))
    return 'Cada crítica del Red Team necesita su texto y, si tiene enlace, que sea https.';
  if (d.resumen_extenso !== undefined && !(Array.isArray(d.resumen_extenso) && d.resumen_extenso.every((c: any) => txt(c?.n, 20) && txt(c?.titulo, 300) && txt(c?.texto, 20_000) && opt(c?.te_llevas, 3000))))
    return 'Cada parte del resumen extenso necesita número, título y texto.';
  if (d.plan !== undefined) {
    const pasos = d.plan?.pasos;
    if (!Array.isArray(pasos) || !pasos.length || pasos.length > 40) return 'El plan necesita entre 1 y 40 pasos.';
    const vistos = new Set<string>();
    for (const x of pasos as any[]) {
      if (!txt(x?.id, 40) || vistos.has(x.id)) return 'Cada paso del plan necesita un id único.';
      vistos.add(x.id);
      if (!(Number.isInteger(x.dia) && x.dia >= 1 && x.dia <= MAX_DIA_PLAN)) return `El día del paso ${x.id} va de 1 a ${MAX_DIA_PLAN}.`;
      if (!txt(x.titulo, 200) || !opt(x.detalle, 1000)) return `El paso ${x.id} necesita un título de hasta 200 caracteres y un detalle de hasta 1000.`;
    }
  }
  if (d.ensenar !== undefined) {
    const e = d.ensenar;
    if (!txt(e?.objetivo, 2000)) return 'La guía para enseñar necesita su objetivo.';
    if (e.duracion_min !== undefined && !(Number.isInteger(e.duracion_min) && e.duracion_min > 0 && e.duracion_min <= 600)) return 'La duración de la guía va en minutos.';
    for (const k of ['puntos_clave', 'preguntas', 'materiales']) if (e[k] !== undefined && !(Array.isArray(e[k]) && e[k].every((x: unknown) => txt(x, 2000)))) return `La lista ${k} de la guía debe tener frases.`;
    if (e.dinamica !== undefined && !(Array.isArray(e.dinamica) && e.dinamica.every((x: any) => Number.isInteger(x?.min) && x.min > 0 && txt(x?.paso, 2000))))
      return 'Cada momento de la dinámica necesita minutos y qué se hace.';
  }
  if (d.rutas_lectura !== undefined && !(Array.isArray(d.rutas_lectura) && d.rutas_lectura.length <= 6 && d.rutas_lectura.every((r: any) => Number.isInteger(r?.minutos) && r.minutos > 0 && r.minutos <= 2000 && txt(r?.titulo, 120) && Array.isArray(r?.pasos) && r.pasos.length > 0 && r.pasos.every((x: unknown) => txt(x, 1000)))))
    return 'Cada ruta de lectura necesita minutos, título y al menos un paso.';
  return d as unknown as Paquete;
}

/** Copia del paquete sin la portada (la portada se guarda aparte). */
export function sinPortada(p: Paquete): Omit<Paquete, 'portada'> {
  const { portada: _p, ...resto } = p;
  return resto;
}

// ── Migración desde CHRONOS v1.5 ──────────────────────────────────────────────
const MAT_V15: Record<string, Materialidad> = { core: 'nucleo', lever: 'palanca', support: 'soporte' };
const REL_V15: Record<string, Relacion> = { complements: 'complementa', extends: 'amplia', tension: 'tension', variant: 'variante', contradicts: 'contradice', applies: 'aplica' };

export interface EstadoV15 {
  schemaVersion: string;
  core: { books: any[]; knowledge: any[]; relations?: any[]; evidence?: any[] };
  personal?: Record<string, unknown>;
  experience?: Record<string, unknown>;
  organizations?: unknown;
  meta?: Record<string, unknown>;
}

/** Acepta el respaldo de v1.5 (chronos.backup.v1), su estado crudo o el estado incrustado del HTML. */
export function leerEstadoV15(d: any): EstadoV15 | string {
  const estado = d?.schema === 'chronos.backup.v1' ? d.state : d;
  if (!estado || typeof estado !== 'object') return 'No encontré el estado de CHRONOS en el archivo.';
  if (!estado.schemaVersion) return 'El archivo no tiene versión de CHRONOS.';
  if (!estado.core || !Array.isArray(estado.core.books) || !Array.isArray(estado.core.knowledge)) return 'Faltan los libros o el conocimiento de CHRONOS.';
  if (!/^1\./.test(String(estado.schemaVersion))) return `La versión ${estado.schemaVersion} no tiene migración segura.`;
  return estado as EstadoV15;
}

export const idDesdeV15 = (id: string) => `CH-${String(id).replace(/^BOOK-/, '').toUpperCase().replace(/[^A-Z0-9-]/g, '-').slice(0, 60)}`;

export interface ResultadoMigracion {
  paquetes: Paquete[];
  conteos: { libros: number; ideas: number; evidencias: number; relaciones: number; relaciones_huerfanas: number; ideas_sin_libro: number; portadas: number };
  avisos: string[];
}

/** Convierte el estado de v1.5 en paquetes de Chronos. No inventa nada: lo que falta queda vacío y lo desconocido va a «legado». */
export function convertirV15(e: EstadoV15): ResultadoMigracion {
  const avisos: string[] = [];
  const libros = new Map(e.core.books.map((b) => [b.id, b]));
  const evid = new Map<string, any[]>();
  for (const ev of e.core.evidence ?? []) evid.set(ev.knowledgeId, [...(evid.get(ev.knowledgeId) ?? []), ev]);
  const ideaLibro = new Map<string, string>();
  let ideasSinLibro = 0;
  for (const k of e.core.knowledge) {
    if (libros.has(k.bookId)) ideaLibro.set(k.id, k.bookId);
    else ideasSinLibro++;
  }
  if (ideasSinLibro) avisos.push(`${ideasSinLibro} ideas apuntan a un libro que no está en el archivo; se conservan en el legado.`);
  let huerfanas = 0;
  const conexiones = new Map<string, Paquete['conexiones']>();
  for (const r of e.core.relations ?? []) {
    const desde = ideaLibro.get(r.from);
    const hacia = ideaLibro.get(r.to);
    if (!desde || !hacia) {
      huerfanas++;
      continue;
    }
    const k = e.core.knowledge.find((x) => x.id === r.to);
    conexiones.set(desde, [
      ...(conexiones.get(desde) ?? []),
      { desde: r.from, hacia: `${k?.title ?? r.to}`, hacia_libro: idDesdeV15(hacia), relacion: REL_V15[r.type] ?? 'complementa', porque: String(r.label ?? '') || 'Relación registrada en v1.5.' },
    ]);
  }
  if (huerfanas) avisos.push(`${huerfanas} relaciones apuntan a ideas inexistentes y no se importan como conexión.`);
  let nEvid = 0;
  let portadas = 0;
  const paquetes: Paquete[] = e.core.books.map((b) => {
    const ideas: Idea[] = e.core.knowledge
      .filter((k) => k.bookId === b.id)
      .map((k) => {
        const evs = (evid.get(k.id) ?? []).map((ev) => {
          const loc = ev.locator ?? {};
          const ubic = [loc.chapter && `Cap. ${loc.chapter}`, loc.section, loc.page && `p. ${loc.page}`, loc.pages && `pp. ${loc.pages}`].filter(Boolean).join(' · ');
          return { afirmacion: String(ev.claim ?? ''), ubicacion: ubic || undefined, estado: ev.verificationStatus, limites: ev.limitations } as Evidencia;
        }).filter((x) => x.afirmacion);
        nEvid += evs.length;
        const { id, title, materiality, type, definition, mechanism, useWhen, avoidWhen, misuse, chapter, tags, ...resto } = k;
        return {
          id: String(id), titulo: String(title ?? id), materialidad: MAT_V15[materiality] ?? 'soporte', tipo: type, que_dice: String(definition ?? title ?? ''),
          mecanismo: mechanism, usar_cuando: useWhen, evitar_cuando: avoidWhen, mal_uso: misuse, capitulo: chapter, etiquetas: Array.isArray(tags) ? tags : undefined,
          evidencias: evs.length ? evs : undefined, legado: resto,
        };
      });
    const cover = b.cover ?? {};
    const img = typeof cover.imageUrl === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(cover.imageUrl) ? cover.imageUrl : undefined;
    if (img) portadas++;
    const bib = b.bibliography ?? {};
    const { id, title, subtitle, author, language, thesis, why, scan, counterintuitive, risk, recommendation, brief, deep, question, cover: _c, bibliography: _b, ...resto } = b;
    const pdf = Number.isInteger(bib.pdfPages) && bib.pdfPages > 0 ? bib.pdfPages : undefined;
    return {
      formato: FORMATO_PAQUETE, id: idDesdeV15(id), version: `v1.5-${String(e.schemaVersion)}`, origen: 'v1.5',
      libro: {
        titulo: String(title), subtitulo: subtitle, autor: String(author ?? 'Autor sin registrar'), edicion: bib.edition ?? cover.edition, editorial: bib.publisher,
        anio: bib.editionDate, isbn: limpiarIsbn(bib.isbn ?? cover.isbn) ?? undefined, idioma: language, paginas: pdf, paginas_nota: pdf ? 'Total tomado del PDF de v1.5; corrígelo si lees otra edición.' : undefined,
      },
      portada: img,
      tesis: thesis, para_ti: why, vista_rapida: Array.isArray(scan) ? scan.map(String) : undefined, contraintuitivo: counterintuitive,
      red_team: risk ? { riesgo: risk } : undefined, recomendacion: recommendation, resumen: brief, profundo: deep, pregunta: question,
      ideas, conexiones: conexiones.get(id),
      legado: { libro: resto, id_v15: id },
    } as Paquete;
  });
  return {
    paquetes,
    conteos: {
      libros: paquetes.length, ideas: e.core.knowledge.length - ideasSinLibro, evidencias: nEvid, relaciones: (e.core.relations ?? []).length - huerfanas,
      relaciones_huerfanas: huerfanas, ideas_sin_libro: ideasSinLibro, portadas,
    },
    avisos,
  };
}
