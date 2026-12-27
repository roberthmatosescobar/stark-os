// STARK OS 0.57 · Laboratorio de casos (Fase B · B1). Método de un caso con evidencia, como lo exige la estrategia:
// 1) pregunta, hipótesis, tarea y criterio de éxito se fijan ANTES de medir (después no se pueden cambiar);
// 2) se mide la misma clase de tarea en línea base (sin asistencia) y con asistencia: tiempo y acierto;
// 3) el resultado muestra n, mediana, tasa de acierto y la diferencia, y dice «muestra insuficiente» si no alcanza;
// 4) los hallazgos adversos se registran junto a los favorables. La ficha del caso sale de esos datos, sin adornos.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';

export const ESTADOS = ['diseno', 'linea_base', 'asistida', 'cerrado'] as const;
export type Estado = (typeof ESTADOS)[number];
export type Fase = 'base' | 'asistida';
type FilaCaso = {
  id: number;
  nombre: string;
  pregunta: string;
  hipotesis: string;
  tarea: string;
  criterio: string;
  muestra_min: number;
  permiso: string;
  estado: Estado;
  limitaciones: string;
  conclusion: string;
  fijado: string | null;
  creado: string;
  actualizado: string;
};
type FilaMedicion = { id: number; caso_id: number; fase: Fase; tarea: string; segundos: number; correcto: number; nota: string | null; fecha: string };

const iso = () => new Date().toISOString();
const limpio = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Plantilla del caso 1: solo el método, sin datos de CAENE. */
export const PLANTILLA_ARGOS = {
  nombre: 'Caso 1 · ARGOS',
  pregunta: '¿La consulta documental asistida de ARGOS encuentra el documento correcto en menos tiempo y con menos errores que la búsqueda manual?',
  hipotesis: 'Con ARGOS, la mediana de tiempo por búsqueda baja al menos 50 % y la tasa de acierto no empeora.',
  tarea: 'Encontrar un documento concreto (factura, contrato, orden de compra, HES o convenio) a partir de una pregunta realista.',
  criterio: 'Éxito si, con al menos 10 búsquedas por fase, la mediana de tiempo baja 50 % o más y la tasa de acierto con ARGOS es igual o mayor que la manual.',
  permiso: 'Permiso de los socios de CAENE para usar ARGOS como caso real.',
};

export const mediana = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Resumen por fase y comparación. Sin muestra suficiente en ambas fases no hay veredicto. */
export function resumir(mediciones: Pick<FilaMedicion, 'fase' | 'segundos' | 'correcto'>[], muestraMin: number) {
  const fase = (f: Fase) => {
    const m = mediciones.filter((x) => x.fase === f);
    const seg = m.map((x) => x.segundos);
    return {
      n: m.length,
      mediana_s: mediana(seg),
      media_s: seg.length ? Math.round(seg.reduce((a, b) => a + b, 0) / seg.length) : null,
      acierto: m.length ? Math.round((m.filter((x) => x.correcto).length / m.length) * 1000) / 10 : null,
    };
  };
  const base = fase('base');
  const asistida = fase('asistida');
  const suficiente = base.n >= muestraMin && asistida.n >= muestraMin;
  const cambio_tiempo = base.mediana_s && asistida.mediana_s !== null ? Math.round(((asistida.mediana_s - base.mediana_s) / base.mediana_s) * 1000) / 10 : null;
  const cambio_acierto = base.acierto !== null && asistida.acierto !== null ? Math.round((asistida.acierto - base.acierto) * 10) / 10 : null;
  return { base, asistida, suficiente, cambio_tiempo, cambio_acierto };
}

/** Ficha del caso en texto (para EXPO, una charla o un informe). Solo lo medido. */
export function ficha(c: FilaCaso, r: ReturnType<typeof resumir>, hallazgos: { tipo: string; texto: string }[]) {
  const seg = (s: number | null) => (s === null ? 'sin datos' : s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.round(s)} s`);
  const lineas = [
    `# ${c.nombre}`,
    '',
    `**Pregunta:** ${c.pregunta}`,
    c.hipotesis && `**Hipótesis:** ${c.hipotesis}`,
    c.tarea && `**Tarea medida:** ${c.tarea}`,
    c.criterio && `**Criterio de éxito (fijado antes de medir${c.fijado ? `, el ${c.fijado.slice(0, 10)}` : ''}):** ${c.criterio}`,
    '',
    '## Resultados',
    `- Línea base: ${r.base.n} tareas · mediana ${seg(r.base.mediana_s)} · acierto ${r.base.acierto ?? 'sin datos'}${r.base.acierto !== null ? ' %' : ''}`,
    `- Con asistencia: ${r.asistida.n} tareas · mediana ${seg(r.asistida.mediana_s)} · acierto ${r.asistida.acierto ?? 'sin datos'}${r.asistida.acierto !== null ? ' %' : ''}`,
    r.cambio_tiempo !== null ? `- Cambio en la mediana de tiempo: ${r.cambio_tiempo > 0 ? '+' : ''}${r.cambio_tiempo} %` : '',
    r.cambio_acierto !== null ? `- Cambio en acierto: ${r.cambio_acierto > 0 ? '+' : ''}${r.cambio_acierto} puntos` : '',
    r.suficiente ? '' : `- Muestra insuficiente: se necesitan al menos ${c.muestra_min} tareas por fase para concluir.`,
    '',
    hallazgos.length ? '## Hallazgos' : '',
    ...hallazgos.map((h) => `- ${h.tipo === 'adverso' ? 'Adverso' : 'Aprendizaje'}: ${h.texto}`),
    c.limitaciones && '',
    c.limitaciones && `## Limitaciones\n${c.limitaciones}`,
    c.conclusion && '',
    c.conclusion && `## Conclusión\n${c.conclusion}`,
  ];
  return lineas.map((l) => (typeof l === 'string' ? l : '')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function detalle(env: Env, id: number) {
  const c = await env.DB.prepare('SELECT * FROM cs_caso WHERE id = ?').bind(id).first<FilaCaso>();
  if (!c) return null;
  const [med, hal] = await Promise.all([
    env.DB.prepare('SELECT * FROM cs_medicion WHERE caso_id = ? ORDER BY id DESC').bind(id).all<FilaMedicion>(),
    env.DB.prepare('SELECT id, tipo, texto, fecha FROM cs_hallazgo WHERE caso_id = ? ORDER BY id').bind(id).all<{ id: number; tipo: string; texto: string; fecha: string }>(),
  ]);
  const r = resumir(med.results, c.muestra_min);
  return { caso: c, mediciones: med.results, hallazgos: hal.results, resumen: r, ficha: ficha(c, r, hal.results) };
}

export async function rutasCasos(request: Request, env: Env, path: string): Promise<Response | null> {
  if (!path.startsWith('/api/private/casos')) return null;
  const m = request.method;
  if (m !== 'GET' && !sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');
  const mal = (msg: string) => error(400, 'invalido', 'private', msg);
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const ok = (d: Record<string, unknown>) => json({ ok: true, ...d }, { surface: 'private' });
  const noExiste = () => error(404, 'no_existe', 'private', 'Ese caso no existe.');

  if (path === '/api/private/casos' && m === 'GET') {
    const filas = await env.DB.prepare(
      `SELECT c.id, c.nombre, c.estado, c.actualizado,
        (SELECT COUNT(*) FROM cs_medicion WHERE caso_id = c.id AND fase = 'base') AS n_base,
        (SELECT COUNT(*) FROM cs_medicion WHERE caso_id = c.id AND fase = 'asistida') AS n_asistida
       FROM cs_caso c ORDER BY c.actualizado DESC`,
    ).all();
    return ok({ casos: filas.results, plantilla: PLANTILLA_ARGOS });
  }

  if (path === '/api/private/casos' && m === 'POST') {
    const b = await cuerpo();
    const nombre = limpio(b.nombre, 120);
    const pregunta = limpio(b.pregunta, 500);
    if (!nombre || !pregunta) return mal('El caso necesita un nombre y una pregunta.');
    const ahora = iso();
    const r = await env.DB.prepare(
      'INSERT INTO cs_caso (nombre, pregunta, hipotesis, tarea, criterio, permiso, creado, actualizado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7) RETURNING id',
    )
      .bind(nombre, pregunta, limpio(b.hipotesis, 500), limpio(b.tarea, 500), limpio(b.criterio, 500), limpio(b.permiso, 300), ahora)
      .first<{ id: number }>();
    return ok((await detalle(env, r!.id))!);
  }

  const mc = path.match(/^\/api\/private\/casos\/(\d{1,9})(?:\/(mediciones|hallazgos|estado)(?:\/(\d{1,9}))?)?$/);
  if (!mc) return null;
  const id = Number(mc[1]);
  const c = await env.DB.prepare('SELECT * FROM cs_caso WHERE id = ?').bind(id).first<FilaCaso>();
  if (!c) return noExiste();

  if (!mc[2] && m === 'GET') return ok((await detalle(env, id))!);

  // Diseño: editable hasta fijar. Después, solo limitaciones y conclusión (lo que se escribe al final).
  if (!mc[2] && m === 'PATCH') {
    const b = await cuerpo();
    const campos: Record<string, string | number> = {};
    const libres = ['limitaciones', 'conclusion'] as const;
    const deDiseno = ['nombre', 'pregunta', 'hipotesis', 'tarea', 'criterio', 'permiso'] as const;
    for (const k of deDiseno)
      if (k in b) {
        if (c.fijado) return mal('El diseño ya está fijado: la pregunta y los criterios no cambian después de empezar a medir.');
        campos[k] = limpio(b[k], k === 'nombre' ? 120 : 500);
      }
    if ('muestra_min' in b) {
      if (c.fijado) return mal('El diseño ya está fijado.');
      const n = Number(b.muestra_min);
      if (!Number.isInteger(n) || n < 3 || n > 500) return mal('La muestra mínima va de 3 a 500 por fase.');
      campos.muestra_min = n;
    }
    for (const k of libres) if (k in b) campos[k] = limpio(b[k], 2000);
    if ((campos.nombre !== undefined && !campos.nombre) || (campos.pregunta !== undefined && !campos.pregunta)) return mal('El nombre y la pregunta no pueden quedar vacíos.');
    const claves = Object.keys(campos);
    if (claves.length) {
      await env.DB.prepare(`UPDATE cs_caso SET ${claves.map((k, i) => `${k} = ?${i + 1}`).join(', ')}, actualizado = ?${claves.length + 1} WHERE id = ?${claves.length + 2}`)
        .bind(...claves.map((k) => campos[k]), iso(), id)
        .run();
    }
    return ok((await detalle(env, id))!);
  }

  // Avanza el caso: diseño → línea base (fija el diseño) → asistida → cerrado. También se puede volver de asistida a línea base.
  if (mc[2] === 'estado' && m === 'POST') {
    const b = await cuerpo();
    const a = b.estado as Estado;
    if (!(ESTADOS as readonly string[]).includes(a)) return mal('Estado no válido.');
    const permitido: Record<Estado, Estado[]> = { diseno: ['linea_base'], linea_base: ['asistida'], asistida: ['linea_base', 'cerrado'], cerrado: ['asistida'] };
    if (!permitido[c.estado].includes(a)) return mal('Ese paso no corresponde al estado actual del caso.');
    if (a === 'linea_base' && !c.fijado && (!c.criterio.trim() || !c.tarea.trim())) return mal('Antes de medir, escribe la tarea y el criterio de éxito.');
    await env.DB.prepare('UPDATE cs_caso SET estado = ?1, fijado = COALESCE(fijado, ?2), actualizado = ?2 WHERE id = ?3').bind(a, iso(), id).run();
    return ok((await detalle(env, id))!);
  }

  if (mc[2] === 'mediciones' && m === 'POST') {
    if (c.estado !== 'linea_base' && c.estado !== 'asistida') return mal('Solo se mide en línea base o con asistencia.');
    const b = await cuerpo();
    const segundos = Math.round(Number(b.segundos));
    const tarea = limpio(b.tarea, 160);
    if (!tarea) return mal('Describe en pocas palabras qué buscaste.');
    if (!(segundos >= 1 && segundos <= 4 * 3600)) return mal('El tiempo debe estar entre 1 segundo y 4 horas.');
    if (typeof b.correcto !== 'boolean') return mal('Indica si encontraste el documento correcto.');
    await env.DB.prepare('INSERT INTO cs_medicion (caso_id, fase, tarea, segundos, correcto, nota, fecha) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
      .bind(id, c.estado === 'linea_base' ? 'base' : 'asistida', tarea, segundos, b.correcto ? 1 : 0, limpio(b.nota, 300) || null, iso())
      .run();
    await env.DB.prepare('UPDATE cs_caso SET actualizado = ?1 WHERE id = ?2').bind(iso(), id).run();
    return ok((await detalle(env, id))!);
  }
  if (mc[2] === 'mediciones' && mc[3] && m === 'DELETE') {
    if (c.estado === 'cerrado') return mal('El caso está cerrado.');
    await env.DB.prepare('DELETE FROM cs_medicion WHERE id = ?1 AND caso_id = ?2').bind(Number(mc[3]), id).run();
    return ok((await detalle(env, id))!);
  }

  if (mc[2] === 'hallazgos' && m === 'POST') {
    const b = await cuerpo();
    const texto = limpio(b.texto, 500);
    if (!texto) return mal('Escribe el hallazgo.');
    const tipo = b.tipo === 'adverso' ? 'adverso' : 'aprendizaje';
    await env.DB.prepare('INSERT INTO cs_hallazgo (caso_id, tipo, texto, fecha) VALUES (?1, ?2, ?3, ?4)').bind(id, tipo, texto, iso()).run();
    return ok((await detalle(env, id))!);
  }
  return null;
}
