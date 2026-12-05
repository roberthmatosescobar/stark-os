// 0.6 Corporate · CAENE.
// Público: noticias y oportunidades por área (solo notas públicas de las ediciones).
// Privado (passkey): vigilancia de aliados, patrocinadores, socios y competidores, e informes semanales por área.
// A Gemini solo viajan notas públicas: nunca la lista de vigilancia ni nada interno de CAENE.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { AREAS_CAENE, COLUMNAS, enEspanol, tarjeta, type FilaArticulo } from './inteligencia';
import { consultaDe, ntfy } from './seguimientos';
import { bloqueNota, gemini, LIMITE_DIARIO, sumarUso, usoDelDia } from './jarvis';

type Area = (typeof AREAS_CAENE)[number];
const NOMBRE_AREA: Record<Area, string> = {
  legal: 'Legal',
  administrativo: 'Administrativo',
  financiero: 'Financiero',
  tecnologico: 'Tecnológico',
};
const TIPOS = new Set(['aliado', 'patrocinador', 'socio', 'competidor', 'regulador', 'otro']);
const MAX_VIGILADOS = 40;
const ESPERA_INFORME_MIN = 10;

// ---------- Utilidades ----------

/** Fecha de Lima (UTC−5) y semana ISO, p. ej. 2026-W49. */
export function semanaLima(fecha = new Date()): string {
  const d = new Date(fecha.getTime() - 5 * 3_600_000);
  const dia = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const diaSemana = dia.getUTCDay() || 7;
  dia.setUTCDate(dia.getUTCDate() + 4 - diaSemana);
  const inicioAnio = new Date(Date.UTC(dia.getUTCFullYear(), 0, 1));
  const semana = Math.ceil(((dia.getTime() - inicioAnio.getTime()) / 86_400_000 + 1) / 7);
  return `${dia.getUTCFullYear()}-W${String(semana).padStart(2, '0')}`;
}

/** Los informes automáticos salen el domingo desde las 07:00 de Lima. */
export function tocaInformeDominical(fecha = new Date()): boolean {
  const d = new Date(fecha.getTime() - 5 * 3_600_000);
  return d.getUTCDay() === 0 && d.getUTCHours() >= 7;
}

function esArea(x: string): x is Area {
  return (AREAS_CAENE as readonly string[]).includes(x);
}

async function ultimaEdicionCaene(env: Env): Promise<{ id: string; generado: string } | null> {
  return env.DB.prepare(`SELECT e.id, e.generado FROM edicion e WHERE EXISTS (SELECT 1 FROM caene_seccion cs WHERE cs.edicion_id = e.id) ORDER BY e.generado DESC LIMIT 1`).first<{
    id: string;
    generado: string;
  }>();
}

// ---------- Público ----------

/** Aviso cuando aparece una posible norma nueva sobre IA (solo el número). */
export async function avisarNormativa(env: Env, nuevas: number): Promise<void> {
  if (nuevas <= 0) return;
  await ntfy(env, {
    title: 'STARK OS · Normativa de IA',
    message: nuevas === 1 ? 'Se detectó 1 posible novedad normativa sobre IA en Perú.' : `Se detectaron ${nuevas} posibles novedades normativas sobre IA en Perú.`,
    tags: ['scales'],
    click: `${env.APP_URL}/caene?area=normativa`,
  });
}

export async function rutasCaenePublicas(env: Env, path: string): Promise<Response | null> {
  if (path === '/api/public/normativa-ia') {
    const desde = new Date(Date.now() - 120 * 86_400_000).toISOString();
    const { results } = await env.DB.prepare('SELECT titulo, url, medio, publicado, detectado FROM normativa_novedad WHERE detectado >= ? ORDER BY detectado DESC, publicado DESC LIMIT 20')
      .bind(desde)
      .all();
    return json({ ok: true, novedades: results }, { surface: 'public' });
  }
  if (path !== '/api/public/caene') return null;
  const ed = await ultimaEdicionCaene(env);
  if (!ed)
    return json(
      {
        ok: true,
        edicion: null,
        secciones: null,
        mensaje: 'Aún no hay una edición con la sección CAENE.',
      },
      { surface: 'public' },
    );
  const { results } = await env.DB.prepare(
    `SELECT ${COLUMNAS}, cs.seccion FROM caene_seccion cs JOIN articulo a ON a.id = cs.articulo_id
     WHERE cs.edicion_id = ? ORDER BY cs.seccion, cs.orden`,
  )
    .bind(ed.id)
    .all<FilaArticulo & { seccion: string }>();
  const secciones: Record<string, ReturnType<typeof tarjeta>[]> = {
    legal: [],
    administrativo: [],
    financiero: [],
    tecnologico: [],
    oportunidades: [],
  };
  for (const f of results) if (enEspanol(tarjeta(f))) secciones[f.seccion]?.push(tarjeta(f));
  return json({ ok: true, edicion: ed, secciones }, { surface: 'public' });
}

// ---------- Vigilancia (privado) ----------

/** Coincidencias de la vigilancia con una edición recién sincronizada. Devuelve cuántas son nuevas. */
export async function buscarVigilancia(env: Env, edicionId: string): Promise<number> {
  const r = await env.DB.prepare(
    `INSERT OR IGNORE INTO vigilado_coincidencia (vigilado_id, articulo_id, creado, vista)
     SELECT v.id, f.id, ?2, 0
     FROM vigilado v JOIN articulo_fts f ON articulo_fts MATCH v.consulta
     WHERE f.id IN (SELECT articulo_id FROM edicion_articulo WHERE edicion_id = ?1 UNION SELECT articulo_id FROM caene_seccion WHERE edicion_id = ?1)`,
  )
    .bind(edicionId, new Date().toISOString())
    .run();
  return r.meta.changes ?? 0;
}

/** Aviso mínimo: solo el número, nunca los nombres vigilados ni los titulares. */
export async function avisarVigilancia(env: Env, nuevas: number): Promise<void> {
  if (!nuevas) return;
  await ntfy(env, {
    title: 'STARK OS · Vigilancia CAENE',
    message: nuevas === 1 ? 'Hay 1 nota nueva sobre una organización que vigilas.' : `Hay ${nuevas} notas nuevas sobre organizaciones que vigilas.`,
    tags: ['office'],
    click: `${env.APP_URL}/caene`,
  });
}

async function estadoPrivado(env: Env) {
  const { results: vigilados } = await env.DB.prepare(
    `SELECT v.id, v.nombre, v.tipo, v.creado, COUNT(c.articulo_id) AS total, COALESCE(SUM(c.vista = 0), 0) AS nuevas
     FROM vigilado v LEFT JOIN vigilado_coincidencia c ON c.vigilado_id = v.id
     GROUP BY v.id ORDER BY v.tipo, v.nombre COLLATE NOCASE`,
  ).all();
  const { results } = await env.DB.prepare(
    `SELECT ${COLUMNAS}, c.vista, v.nombre, v.tipo
     FROM vigilado_coincidencia c JOIN articulo a ON a.id = c.articulo_id JOIN vigilado v ON v.id = c.vigilado_id
     ORDER BY c.creado DESC, a.publicado DESC LIMIT 60`,
  ).all<FilaArticulo & { vista: number; nombre: string; tipo: string }>();
  const porId = new Map<string, { articulo: ReturnType<typeof tarjeta>; nombres: string[]; nueva: boolean }>();
  for (const f of results) {
    if (!enEspanol(f)) continue; // solo en español
    const previa = porId.get(f.id);
    if (previa) {
      if (!previa.nombres.includes(f.nombre)) previa.nombres.push(f.nombre);
      previa.nueva ||= !f.vista;
    } else
      porId.set(f.id, {
        articulo: tarjeta(f),
        nombres: [f.nombre],
        nueva: !f.vista,
      });
  }
  const semana = semanaLima();
  const { results: filasInformes } = await env.DB.prepare(
    `SELECT i.area, i.semana, i.creado, i.motor, i.contenido FROM caene_informe i
     WHERE i.semana = (SELECT MAX(semana) FROM caene_informe x WHERE x.area = i.area)`,
  ).all<{
    area: string;
    semana: string;
    creado: string;
    motor: string;
    contenido: string;
  }>();
  const informes = Object.fromEntries(
    filasInformes.map((f) => [
      f.area,
      {
        semana: f.semana,
        actual: f.semana === semana,
        creado: f.creado,
        motor: f.motor,
        ...JSON.parse(f.contenido),
      },
    ]),
  );
  return { semana, vigilados, coincidencias: [...porId.values()], informes };
}

// ---------- Informes semanales (privado) ----------

type Item = { texto: string; fuentes: number[] };
type Propuesta = { titulo: string; detalle: string; fuentes: number[] };
export interface Informe {
  resumen: string;
  hallazgos: Item[];
  oportunidades: Item[];
  riesgos: Item[];
  propuestas: Propuesta[];
  fuentes: {
    n: number;
    id: string;
    titulo: string;
    medio: string;
    url: string;
  }[];
  notas: number;
}

async function notasParaInforme(env: Env, area: Area): Promise<{ delArea: FilaArticulo[]; oportunidades: FilaArticulo[] }> {
  const desde = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const consulta = (seccion: string, limite: number) =>
    env.DB.prepare(
      `SELECT ${COLUMNAS} FROM articulo a JOIN (
         SELECT cs.articulo_id, MAX(e.generado) AS ultima, MIN(cs.orden) AS orden
         FROM caene_seccion cs JOIN edicion e ON e.id = cs.edicion_id
         WHERE cs.seccion = ?1 AND e.generado >= ?2 GROUP BY cs.articulo_id
       ) s ON s.articulo_id = a.id
       ORDER BY s.ultima DESC, s.orden LIMIT ?3`,
    )
      .bind(seccion, desde, limite)
      .all<FilaArticulo>();
  const [a, o] = await Promise.all([consulta(area, 18), consulta('oportunidades', 6)]);
  const delArea = a.results;
  return {
    delArea,
    oportunidades: o.results.filter((x) => !delArea.some((y) => y.id === x.id)),
  };
}

function instruccionesInforme(area: Area, notas: string): string {
  return `Eres JARVIS, analista de STARK OS. Prepara en español el informe ejecutivo semanal del área ${NOMBRE_AREA[area]} para CAENE, una organización peruana de educación ejecutiva y eventos que conecta a jóvenes con el mundo empresarial.
Usa SOLO las notas numeradas de abajo. Cada hallazgo, oportunidad y riesgo debe citar los números de las notas que lo sostienen. No inventes cifras, nombres, fechas ni normas.
Responde únicamente con este JSON:
{"resumen": "60 a 120 palabras con lo esencial de la semana para el área",
 "hallazgos": [{"texto": "una o dos frases", "fuentes": [1]}],
 "oportunidades": [{"texto": "qué podría aprovechar CAENE", "fuentes": [2]}],
 "riesgos": [{"texto": "qué vigilar o cumplir", "fuentes": [3]}],
 "propuestas": [{"titulo": "proyecto o acción concreta", "detalle": "en una o dos frases, por qué y primer paso", "fuentes": [1]}]}
Entre 3 y 5 hallazgos, hasta 3 oportunidades, hasta 3 riesgos y 1 o 2 propuestas. Si las notas no alcanzan para una sección, déjala vacía.

Notas:
${notas}`;
}

function items(v: unknown, max: number, n: number): Item[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x: any) => x && typeof x.texto === 'string')
    .map((x: any) => ({
      texto: x.texto.trim().slice(0, 400),
      fuentes: [...new Set((Array.isArray(x.fuentes) ? x.fuentes : []).filter((k: unknown) => Number.isInteger(k) && (k as number) >= 1 && (k as number) <= n))] as number[],
    }))
    .filter((x) => x.texto && x.fuentes.length)
    .slice(0, max);
}

/** Valida la respuesta del modelo: solo texto plano, citas dentro de rango, y sin sección vacía clave. */
export function validarInforme(crudo: string, n: number): Omit<Informe, 'fuentes' | 'notas'> | null {
  let d: any;
  try {
    d = JSON.parse(crudo.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    return null;
  }
  if (!d || typeof d.resumen !== 'string') return null;
  const resumen = d.resumen.trim().slice(0, 1200);
  const hallazgos = items(d.hallazgos, 5, n);
  if (!resumen || hallazgos.length < 2) return null;
  const propuestas: Propuesta[] = (Array.isArray(d.propuestas) ? d.propuestas : [])
    .filter((x: any) => x && typeof x.titulo === 'string' && typeof x.detalle === 'string')
    .map((x: any) => ({
      titulo: x.titulo.trim().slice(0, 120),
      detalle: x.detalle.trim().slice(0, 500),
      fuentes: [...new Set((Array.isArray(x.fuentes) ? x.fuentes : []).filter((k: unknown) => Number.isInteger(k) && (k as number) >= 1 && (k as number) <= n))] as number[],
    }))
    .filter((x: Propuesta) => x.titulo && x.detalle)
    .slice(0, 2);
  return {
    resumen,
    hallazgos,
    oportunidades: items(d.oportunidades, 3, n),
    riesgos: items(d.riesgos, 3, n),
    propuestas,
  };
}

function informeEsencial(area: Area, delArea: FilaArticulo[], oportunidades: FilaArticulo[]): Omit<Informe, 'fuentes' | 'notas'> {
  const medios = new Set(delArea.map((f) => f.medio)).size;
  return {
    resumen: delArea.length
      ? `Esta semana el área ${NOMBRE_AREA[area]} reunió ${delArea.length} ${delArea.length === 1 ? 'nota' : 'notas'} de ${medios} ${medios === 1 ? 'medio' : 'medios'}. Estas son las más recientes; ábrelas para el detalle o profundiza con JARVIS.`
      : `Esta semana no hubo notas nuevas para el área ${NOMBRE_AREA[area]}.`,
    hallazgos: delArea.slice(0, 5).map((f, i) => ({ texto: f.titulo, fuentes: [i + 1] })),
    oportunidades: oportunidades.slice(0, 3).map((f, i) => ({ texto: f.titulo, fuentes: [delArea.length + i + 1] })),
    riesgos: [],
    propuestas: [],
  };
}

export async function generarInforme(env: Env, area: Area): Promise<{ motor: 'gemini' | 'esencial'; informe: Informe }> {
  const { delArea, oportunidades } = await notasParaInforme(env, area);
  const todas = [...delArea, ...oportunidades];
  const fuentes = todas.map((f, i) => ({
    n: i + 1,
    id: f.id,
    titulo: f.titulo,
    medio: f.medio,
    url: f.url,
  }));
  let cuerpo: Omit<Informe, 'fuentes' | 'notas'> | null = null;
  let motor: 'gemini' | 'esencial' = 'esencial';
  if (delArea.length >= 3 && (await usoDelDia(env)) < LIMITE_DIARIO) {
    const r = await gemini(env, instruccionesInforme(area, todas.map((f, i) => bloqueNota(f, i + 1)).join('\n\n')), { json: true, max: 1600 });
    if (r.ok) {
      await sumarUso(env);
      cuerpo = validarInforme(r.respuesta, todas.length);
      if (cuerpo) motor = 'gemini';
    }
  }
  cuerpo ??= informeEsencial(area, delArea, oportunidades);
  const informe: Informe = { ...cuerpo, fuentes, notas: delArea.length };
  await env.DB.prepare(
    `INSERT INTO caene_informe (area, semana, creado, motor, contenido) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(area, semana) DO UPDATE SET creado = ?3, motor = ?4, contenido = ?5`,
  )
    .bind(area, semanaLima(), new Date().toISOString(), motor, JSON.stringify(informe))
    .run();
  return { motor, informe };
}

/** Cron de cada 30 min: el domingo genera un informe pendiente por vez y, al completar los cuatro, avisa. */
export async function informesDominicales(env: Env, ahora = new Date()): Promise<void> {
  if (!tocaInformeDominical(ahora)) return;
  const semana = semanaLima(ahora);
  const { results } = await env.DB.prepare('SELECT area FROM caene_informe WHERE semana = ?').bind(semana).all<{ area: string }>();
  const hechas = new Set(results.map((r) => r.area));
  const pendiente = AREAS_CAENE.find((a) => !hechas.has(a));
  if (pendiente) {
    await generarInforme(env, pendiente);
    return;
  }
  const aviso = await env.DB.prepare('SELECT valor FROM sincronizacion WHERE clave = ?').bind('aviso_informes').first<{ valor: string }>();
  if (aviso?.valor === semana) return;
  if (
    await ntfy(env, {
      title: 'STARK OS · Informes CAENE',
      message: 'Tus informes semanales de las cuatro áreas están listos.',
      tags: ['bar_chart'],
      click: `${env.APP_URL}/caene`,
    })
  ) {
    await env.DB.prepare('INSERT INTO sincronizacion (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor').bind('aviso_informes', semana).run();
  }
}

// ---------- Rutas privadas ----------

export async function rutasCaene(request: Request, env: Env, path: string): Promise<Response | null> {
  if (!path.startsWith('/api/private/caene')) return null;
  const metodo = request.method;
  if (metodo !== 'GET' && !sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');

  if (path === '/api/private/caene' && metodo === 'GET') return json({ ok: true, ...(await estadoPrivado(env)) }, { surface: 'private' });

  if (path === '/api/private/caene/vigilados' && metodo === 'POST') {
    let datos: { nombre?: unknown; tipo?: unknown };
    try {
      datos = await request.json();
    } catch {
      return error(400, 'json', 'private', 'Solicitud inválida.');
    }
    const nombre = typeof datos.nombre === 'string' ? datos.nombre.replace(/\s+/g, ' ').trim() : '';
    const tipo = typeof datos.tipo === 'string' && TIPOS.has(datos.tipo) ? datos.tipo : null;
    if (nombre.length < 2 || nombre.length > 80) return error(400, 'nombre', 'private', 'Escribe un nombre de 2 a 80 caracteres.');
    if (!tipo) return error(400, 'tipo', 'private', 'Elige el tipo de relación.');
    const consulta = consultaDe(nombre);
    if (!consulta) return error(400, 'nombre', 'private', 'Usa al menos una palabra con sentido.');
    const total = await env.DB.prepare('SELECT COUNT(*) AS n FROM vigilado').first<{ n: number }>();
    if ((total?.n ?? 0) >= MAX_VIGILADOS) return error(400, 'limite', 'private', `Puedes vigilar hasta ${MAX_VIGILADOS} organizaciones.`);
    const ahora = new Date().toISOString();
    const r = await env.DB.prepare('INSERT OR IGNORE INTO vigilado (nombre, tipo, consulta, creado) VALUES (?, ?, ?, ?)').bind(nombre, tipo, consulta, ahora).run();
    if (!r.meta.changes) return error(409, 'duplicado', 'private', 'Ya vigilas esa organización.');
    // Rellena con el archivo de las últimas dos semanas, sin aviso.
    const desde = new Date(Date.now() - 14 * 86_400_000).toISOString();
    await env.DB.prepare(
      `INSERT OR IGNORE INTO vigilado_coincidencia (vigilado_id, articulo_id, creado, vista)
       SELECT v.id, a.id, ?2, 0 FROM vigilado v JOIN articulo_fts f ON articulo_fts MATCH v.consulta JOIN articulo a ON a.id = f.id
       WHERE v.id = ?1 AND (a.publicado IS NULL OR a.publicado >= ?3)`,
    )
      .bind(r.meta.last_row_id, ahora, desde)
      .run();
    return json({ ok: true, ...(await estadoPrivado(env)) }, { status: 201, surface: 'private' });
  }

  const borrar = path.match(/^\/api\/private\/caene\/vigilados\/(\d{1,9})$/);
  if (borrar && metodo === 'DELETE') {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM vigilado_coincidencia WHERE vigilado_id = ?').bind(Number(borrar[1])),
      env.DB.prepare('DELETE FROM vigilado WHERE id = ?').bind(Number(borrar[1])),
    ]);
    return json({ ok: true, ...(await estadoPrivado(env)) }, { surface: 'private' });
  }

  if (path === '/api/private/caene/vistas' && metodo === 'POST') {
    await env.DB.prepare('UPDATE vigilado_coincidencia SET vista = 1 WHERE vista = 0').run();
    return json({ ok: true }, { surface: 'private' });
  }

  const informe = path.match(/^\/api\/private\/caene\/informes\/([a-z]{4,20})$/);
  if (informe && metodo === 'POST') {
    const area = informe[1];
    if (!esArea(area)) return error(404, 'not_found', 'private', 'Área desconocida.');
    const previo = await env.DB.prepare('SELECT creado FROM caene_informe WHERE area = ? AND semana = ?').bind(area, semanaLima()).first<{ creado: string }>();
    if (previo && Date.now() - Date.parse(previo.creado) < ESPERA_INFORME_MIN * 60_000) {
      return error(429, 'espera', 'private', `El informe se actualizó hace poco. Vuelve a intentarlo en ${ESPERA_INFORME_MIN} minutos.`);
    }
    const r = await generarInforme(env, area);
    return json(
      {
        ok: true,
        area,
        semana: semanaLima(),
        motor: r.motor,
        informe: r.informe,
      },
      { surface: 'private' },
    );
  }

  return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
}
