// STARK OS 0.62 · Mapa de autoridad (Fase C · C2).
// Las siete dimensiones de la tabla «Cómo medimos y gobernamos el avance» de la estrategia, con su meta a diciembre de
// 2027, calculadas con los datos que STARK OS ya registra. Si algo no se registra, el indicador queda vacío y lo dice:
// nunca se estima. Sin IA.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { hoyLima } from './expo-util';
import { leerVetados, riesgoBorrador } from './radar';

const iso = () => new Date().toISOString();
const limpio = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export type Estado = 'sin_medir' | 'linea_base' | 'inicial' | 'avanza' | 'logrado';
export type Dimension = {
  id: string;
  nombre: string;
  indicador: string;
  meta: string;
  progreso: number | null; // 0 a 1; null = no se puede medir con lo que hay
  estado: Estado;
  valores: { etiqueta: string; valor: number | string | null }[];
  falta: string;
  nota: string | null; // por qué queda vacío o qué no se mide
  donde: { texto: string; ruta: string };
};

/** Estado según el progreso (pura): menos de 1/3 es inicial, hasta 99 % avanza, 100 % logrado. */
export function estadoDe(p: number | null): Estado {
  if (p === null) return 'sin_medir';
  if (p >= 1) return 'logrado';
  return p >= 1 / 3 ? 'avanza' : 'inicial';
}
const tope = (x: number) => Math.round(Math.max(0, Math.min(1, x)) * 100) / 100;

/** Lunes de la semana de una fecha AAAA-MM-DD (pura). */
export function lunes(fecha: string): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

const n = async (env: Env, sql: string, ...b: unknown[]) =>
  ((await env.DB.prepare(sql).bind(...b).first<{ n: number | null }>().catch(() => null))?.n ?? 0) as number;

export async function calcular(env: Env, hoy = hoyLima()): Promise<Dimension[]> {
  const hace90 = new Date(Date.parse(`${hoy}T12:00:00Z`) - 90 * 86_400_000).toISOString().slice(0, 10);
  const [clasesIa, practicas, cerrados, enCurso, indices, recolectando, comentarios, guardados, conversaciones, base, eventos, menciones, mencionesIndice, invitaciones, piezas, vetados] =
    await Promise.all([
      n(env, "SELECT COUNT(DISTINCT clase_id) AS n FROM ea_progreso WHERE clase_id LIKE 'SAI-%' AND clave = 'estado' AND valor = 'completado'"),
      n(env, 'SELECT COUNT(*) AS n FROM ia_practica WHERE total IS NOT NULL'),
      n(env, "SELECT COUNT(*) AS n FROM cs_caso WHERE estado = 'cerrado'"),
      n(env, "SELECT COUNT(*) AS n FROM cs_caso WHERE estado IN ('linea_base', 'asistida')"),
      n(env, "SELECT COUNT(*) AS n FROM ex_encuesta WHERE estado = 'publicado'"),
      n(env, "SELECT COUNT(*) AS n FROM ex_respuesta r JOIN ex_encuesta e ON e.id = r.encuesta_id WHERE e.estado IN ('recoleccion', 'analisis')"),
      n(env, 'SELECT COUNT(*) AS n FROM ex_comentario WHERE fecha >= ?', hace90),
      n(env, "SELECT COALESCE(SUM(r.guardados), 0) AS n FROM ex_resultado r JOIN ex_pieza p ON p.id = r.pieza_id WHERE p.estado = 'publicado' AND p.publicado >= ?", hace90),
      n(env, "SELECT COUNT(*) AS n FROM ex_oportunidad WHERE tipo = 'conversacion' AND fecha >= ?", hace90),
      env.DB.prepare(
        `SELECT
          (SELECT COUNT(*) FROM ex_comentario WHERE fecha >= '2027-01-01' AND fecha < '2027-04-01') AS c,
          (SELECT COALESCE(SUM(r.guardados), 0) FROM ex_resultado r JOIN ex_pieza p ON p.id = r.pieza_id WHERE p.estado = 'publicado' AND p.publicado >= '2027-01-01' AND p.publicado < '2027-04-01') AS g,
          (SELECT COUNT(*) FROM ex_oportunidad WHERE tipo = 'conversacion' AND fecha >= '2027-01-01' AND fecha < '2027-04-01') AS v`,
      ).first<{ c: number; g: number; v: number }>().catch(() => null),
      env.DB.prepare("SELECT id, organizacion, tipo, fecha, eval_n, eval_promedio, es_piloto FROM ex_evento WHERE estado = 'dictado' ORDER BY fecha DESC").all<{ id: number; organizacion: string; tipo: string; fecha: string | null; eval_n: number | null; eval_promedio: number | null; es_piloto: number }>().catch(() => ({ results: [] as { id: number; organizacion: string; tipo: string; fecha: string | null; eval_n: number | null; eval_promedio: number | null; es_piloto: number }[] })),
      n(env, "SELECT COUNT(*) AS n FROM mp_mencion WHERE tipo IN ('mencion', 'cita')"),
      n(env, "SELECT COUNT(*) AS n FROM mp_mencion WHERE tipo IN ('mencion', 'cita') AND sobre_indice = 1"),
      n(env, "SELECT COUNT(*) AS n FROM mp_mencion WHERE tipo = 'invitacion'"),
      env.DB.prepare("SELECT borrador FROM ex_pieza WHERE estado = 'publicado' AND borrador IS NOT NULL AND borrador <> ''").all<{ borrador: string }>().catch(() => ({ results: [] as { borrador: string }[] })),
      leerVetados(env).catch(() => [] as string[]),
    ]);

  // Escenario
  const evaluadas = eventos.results.filter((e) => (e.eval_n ?? 0) > 0);
  const piloto = evaluadas.filter((e) => e.es_piloto).length;
  const externas = evaluadas.filter((e) => !e.es_piloto).length;
  // Presencia: hasta cerrar el 1.er trimestre de 2027 se mide la línea base; luego se compara con ella.
  const cierreBase = '2027-04-01';
  const sumaBase = base ? base.c + base.g + base.v : 0;
  const sumaActual = comentarios + guardados + conversaciones;
  // Mejorar es superar la línea base: igualarla no basta (queda en 99 %).
  const presenciaP = hoy < cierreBase || sumaBase === 0 ? null : sumaActual > sumaBase ? 1 : Math.min(0.99, tope(sumaActual / sumaBase));
  // Integridad: piezas publicadas cuyo texto no tiene cifras sin fuente.
  const conFuente = piezas.results.filter((p) => !riesgoBorrador(p.borrador, vetados).some((a) => a.startsWith('Evidencia:'))).length;

  const dims: Dimension[] = [
    {
      id: 'competencia',
      nombre: 'Competencia',
      indicador: 'Módulos terminados con un entregable demostrable',
      meta: 'Ruta de IA completa (13 módulos)',
      progreso: null,
      estado: 'sin_medir',
      valores: [
        { etiqueta: 'Clases de la Academia de IA completadas', valor: clasesIa },
        { etiqueta: 'Prácticas del Laboratorio de IA evaluadas con rúbrica', valor: practicas },
      ],
      falta: 'Terminar las clases y dejar un entregable evaluado por cada módulo.',
      nota: 'STARK OS todavía no registra cuándo un módulo queda terminado con su entregable; por eso no se calcula un porcentaje. Se muestran las clases y prácticas que sí se registran.',
      donde: { texto: 'Academia de IA', ruta: '/aprender' },
    },
    {
      id: 'prueba',
      nombre: 'Prueba',
      indicador: 'Casos con línea base, método, resultado y límites',
      meta: '3 a 4 casos',
      progreso: tope(cerrados / 3),
      estado: 'sin_medir',
      valores: [
        { etiqueta: 'Casos cerrados con resultado', valor: cerrados },
        { etiqueta: 'Casos en medición', valor: enCurso },
      ],
      falta: cerrados >= 3 ? 'Meta mínima cumplida; un cuarto caso la refuerza.' : `Faltan ${3 - cerrados} casos cerrados para la meta mínima.`,
      nota: null,
      donde: { texto: 'Laboratorio de casos', ruta: '/mostrar/laboratorio' },
    },
    {
      id: 'pensamiento',
      nombre: 'Pensamiento propio',
      indicador: 'Ediciones del Índice publicadas; método contrastado',
      meta: '1 edición; Escalera validada con datos',
      progreso: tope(indices / 1),
      estado: 'sin_medir',
      valores: [
        { etiqueta: 'Ediciones del Índice publicadas', valor: indices },
        { etiqueta: 'Respuestas en la encuesta en curso', valor: recolectando },
      ],
      falta: indices >= 1 ? 'Edición publicada.' : 'Lanzar la encuesta del Índice, reunir respuestas y publicar el informe.',
      nota: 'La validación de la Escalera con datos todavía no se registra en STARK OS; llegará con el autodiagnóstico de la Escalera (C4).',
      donde: { texto: 'EXPO: Índice', ruta: '/mostrar' },
    },
    {
      id: 'presencia',
      nombre: 'Presencia',
      indicador: 'Comentarios sustantivos, guardados y conversaciones con decisores',
      meta: 'Línea base en el primer trimestre de 2027 y luego mejora',
      progreso: presenciaP,
      estado: 'sin_medir',
      valores: [
        { etiqueta: 'Comentarios sustantivos (últimos 90 días)', valor: comentarios },
        { etiqueta: 'Guardados de tus piezas (últimos 90 días)', valor: guardados },
        { etiqueta: 'Conversaciones con decisores (últimos 90 días)', valor: conversaciones },
        { etiqueta: 'Línea base (1.er trimestre de 2027)', valor: hoy < '2027-01-01' ? 'empieza el 1 de enero' : sumaBase },
      ],
      falta: hoy < cierreBase ? 'Registrar cada semana para que la línea base sea real.' : sumaActual > sumaBase ? 'Mejoras frente a la línea base.' : 'Aún no superas la línea base.',
      nota: hoy < cierreBase ? 'La meta es primero medir: hasta el 31 de marzo de 2027 se construye la línea base, así que aún no hay porcentaje.' : sumaBase === 0 ? 'La línea base del primer trimestre quedó en cero, así que no hay con qué comparar.' : null,
      donde: { texto: 'EXPO: resultados', ruta: '/mostrar' },
    },
    {
      id: 'escenario',
      nombre: 'Escenario',
      indicador: 'Charlas dadas con evaluación de la audiencia',
      meta: '1 piloto y 3 externas',
      progreso: tope((Math.min(piloto, 1) + Math.min(externas, 3)) / 4),
      estado: 'sin_medir',
      valores: [
        { etiqueta: 'Piloto evaluada', valor: piloto },
        { etiqueta: 'Externas evaluadas', valor: externas },
        { etiqueta: 'Charlas dictadas sin evaluación registrada', valor: eventos.results.length - evaluadas.length },
      ],
      falta: `${piloto >= 1 ? '' : 'Dar y evaluar la charla piloto. '}${externas >= 3 ? '' : `Faltan ${3 - externas} externas evaluadas.`}`.trim() || 'Meta cumplida.',
      nota: null,
      donde: { texto: 'EXPO: escenario', ruta: '/mostrar' },
    },
    {
      id: 'validacion',
      nombre: 'Validación externa',
      indicador: 'Invitaciones por expertise, citas o menciones de terceros',
      meta: 'Al menos 1 mención del Índice',
      progreso: tope(mencionesIndice / 1),
      estado: 'sin_medir',
      valores: [
        { etiqueta: 'Menciones o citas del Índice', valor: mencionesIndice },
        { etiqueta: 'Menciones o citas en total', valor: menciones },
        { etiqueta: 'Invitaciones por tu expertise', valor: invitaciones },
      ],
      falta: mencionesIndice >= 1 ? 'Meta cumplida.' : 'Que un tercero cite o mencione el Índice (requiere publicarlo antes).',
      nota: null,
      donde: { texto: 'Abajo, en este mapa', ruta: '/mostrar/mapa' },
    },
    {
      id: 'integridad',
      nombre: 'Integridad',
      indicador: 'Afirmaciones con fuente; errores corregidos',
      meta: '100 % con fuente',
      progreso: piezas.results.length ? tope(conFuente / piezas.results.length) : null,
      estado: 'sin_medir',
      valores: [
        { etiqueta: 'Piezas publicadas revisadas', valor: piezas.results.length },
        { etiqueta: 'Sin cifras sin fuente', valor: piezas.results.length ? conFuente : null },
      ],
      falta: piezas.results.length === 0 ? 'Publicar piezas desde EXPO para medirlo.' : conFuente === piezas.results.length ? 'Todas tus piezas publicadas citan sus cifras.' : `${piezas.results.length - conFuente} piezas tienen cifras sin fuente.`,
      nota: `${piezas.results.length ? '' : 'Aún no hay piezas publicadas con su texto en EXPO. '}Se revisa si las cifras tienen fuente; los errores corregidos todavía no se registran.`,
      donde: { texto: 'EXPO: piezas', ruta: '/mostrar' },
    },
  ];
  return dims.map((d) => ({ ...d, estado: d.id === 'presencia' && hoy < cierreBase ? 'linea_base' : estadoDe(d.progreso) }));
}

async function estado(env: Env) {
  const hoy = hoyLima();
  const dimensiones = await calcular(env, hoy);
  const semana = lunes(hoy);
  const datos = JSON.stringify(Object.fromEntries(dimensiones.map((d) => [d.id, d.progreso])));
  await env.DB.prepare('INSERT INTO mp_foto (semana, datos, creado) VALUES (?, ?, ?) ON CONFLICT(semana) DO UPDATE SET datos = excluded.datos').bind(semana, datos, iso()).run();
  const [fotos, eventos, menciones] = await Promise.all([
    env.DB.prepare('SELECT semana, datos FROM mp_foto ORDER BY semana DESC LIMIT 12').all<{ semana: string; datos: string }>(),
    env.DB.prepare("SELECT id, organizacion, tipo, fecha, eval_n, eval_promedio, es_piloto FROM ex_evento WHERE estado = 'dictado' ORDER BY fecha DESC LIMIT 20").all(),
    env.DB.prepare('SELECT * FROM mp_mencion ORDER BY fecha DESC, id DESC LIMIT 50').all(),
  ]);
  const medibles = dimensiones.filter((d) => d.progreso !== null);
  return {
    dimensiones,
    resumen: { medidas: medibles.length, logradas: dimensiones.filter((d) => d.estado === 'logrado').length, promedio: medibles.length ? Math.round((medibles.reduce((s, d) => s + (d.progreso ?? 0), 0) / medibles.length) * 100) / 100 : null },
    tendencia: fotos.results.reverse().map((f) => ({ semana: f.semana, datos: JSON.parse(f.datos) as Record<string, number | null> })),
    eventos: eventos.results,
    menciones: menciones.results,
  };
}

export async function rutasMapa(request: Request, env: Env, path: string): Promise<Response | null> {
  if (path !== '/api/private/mapa' && !path.startsWith('/api/private/mapa/')) return null;
  const m = request.method;
  if (m !== 'GET' && !sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');
  const mal = (msg: string) => error(400, 'invalido', 'private', msg);
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const ok = async (status = 200) => json({ ok: true, ...(await estado(env)) }, { surface: 'private', status });

  if (path === '/api/private/mapa' && m === 'GET') return ok();

  const me = path.match(/^\/api\/private\/mapa\/evento\/(\d{1,9})$/);
  if (me && m === 'PATCH') {
    const id = Number(me[1]);
    const e = await env.DB.prepare("SELECT id FROM ex_evento WHERE id = ? AND estado = 'dictado'").bind(id).first();
    if (!e) return error(404, 'no_existe', 'private', 'Esa charla no está marcada como dictada en EXPO.');
    const b = await cuerpo();
    const nEval = b.eval_n === null ? null : typeof b.eval_n === 'number' && Number.isInteger(b.eval_n) && b.eval_n >= 1 && b.eval_n <= 5000 ? b.eval_n : undefined;
    const prom = b.eval_promedio === null ? null : typeof b.eval_promedio === 'number' && b.eval_promedio >= 1 && b.eval_promedio <= 5 ? Math.round(b.eval_promedio * 100) / 100 : undefined;
    if (nEval === undefined || prom === undefined) return mal('Escribe cuántas personas evaluaron (1 o más) y el promedio de 1 a 5.');
    if ((nEval === null) !== (prom === null)) return mal('Registra las dos cifras juntas: personas y promedio.');
    await env.DB.prepare('UPDATE ex_evento SET eval_n = ?, eval_promedio = ?, es_piloto = ?, actualizado = ? WHERE id = ?').bind(nEval, prom, b.es_piloto === true ? 1 : 0, iso(), id).run();
    return ok();
  }

  if (path === '/api/private/mapa/mencion' && m === 'POST') {
    const b = await cuerpo();
    const tipo = ['mencion', 'cita', 'invitacion'].includes(b.tipo as string) ? (b.tipo as string) : null;
    const fuente = limpio(b.fuente, 160);
    const fecha = typeof b.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.fecha) ? b.fecha : hoyLima();
    const enlace = limpio(b.enlace, 400);
    if (!tipo || fuente.length < 3) return mal('Indica si es mención, cita o invitación, y quién la hizo.');
    if (enlace && !/^https:\/\//.test(enlace)) return mal('El enlace debe empezar con https://');
    await env.DB.prepare('INSERT INTO mp_mencion (tipo, fuente, enlace, fecha, sobre_indice, nota, creado) VALUES (?,?,?,?,?,?,?)')
      .bind(tipo, fuente, enlace || null, fecha, b.sobre_indice === true ? 1 : 0, limpio(b.nota, 300) || null, iso())
      .run();
    return ok(201);
  }
  const mm = path.match(/^\/api\/private\/mapa\/mencion\/(\d{1,9})$/);
  if (mm && m === 'DELETE') {
    await env.DB.prepare('DELETE FROM mp_mencion WHERE id = ?').bind(Number(mm[1])).run();
    return ok();
  }
  return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
}
