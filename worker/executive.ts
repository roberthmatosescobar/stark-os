// STARK Executive Academy (0.13). PRIVADO.
// - Las clases se importan desde la app (Markdown versionado). Su contenido vive solo en D1, nunca en el repositorio.
// - El progreso (casillas, agenda, entregables, última sección, estado) y los apuntes van separados del contenido.
// - El tiempo de estudio es real: sale de los Pomodoros asociados a cada clase, no de la agenda planificada.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { estadoSync, sincronizarClases } from './executive-sync';
import { MINUTOS_SQL } from './pomodoro';
import { PATRON_CLASE } from './programas';
import { esFormato2, validarFormato2, type Resumen2 } from './clase2';

const MAX_BYTES = 512 * 1024;
const iso = () => new Date().toISOString();

export interface Vista {
  id: string;
  version: string;
  titulo: string;
  semana: number | null;
  duracion: number;
  agenda: { unidad: string; minutos: number; tipo?: string }[];
  secciones: string[];
  advertencias: string[];
  formato: '1' | '2.0';
  resumen2?: Resumen2;
}

/** Lee la cabecera y la agenda de una clase. Devuelve un error legible si el archivo no es una clase válida. */
export function analizarClase(md: string): Vista | string {
  if (!md.trim()) return 'El archivo está vacío.';
  if (new TextEncoder().encode(md).length > MAX_BYTES) return 'El archivo supera 512 KB.';
  const primera = md.split('\n').find((l) => l.trim()) ?? '';
  const cab =
    /^#\s+STARK Executive Academy\s+[—–-]\s+(SEA-\d{3})\s+v(\d+(?:\.\d+)*)\s*$/.exec(primera) ??
    /^#\s+STARK Academy(?: de IA| IA)?\s+[—–-]\s+(SAI-\d{3})\s+v(\d+(?:\.\d+)*)\s*$/.exec(primera);
  if (!cab) return 'La primera línea debe ser «# STARK Executive Academy — SEA-000 v1.0» o «# STARK Academy de IA — SAI-000 v1.0».';
  const [, id, version] = cab;
  const advertencias: string[] = [];
  const codigo = new RegExp(`^\\s*-\\s*Código:\\s*(${PATRON_CLASE})`, 'im').exec(md)?.[1];
  if (codigo && codigo !== id) return `El código del encabezado (${id}) no coincide con el de la ficha (${codigo}).`;
  const verFicha = /^\s*-\s*Versión(?: académica)?:\s*(\d+(?:\.\d+)*)/im.exec(md)?.[1];
  if (verFicha && verFicha !== version) return `La versión del encabezado (${version}) no coincide con la de la ficha (${verFicha}).`;
  const titulo =
    /^##\s+Clase\s+\d+\s+[—–-]\s+(.+)$/m.exec(md)?.[1].trim() ?? /^#\s+(?!STARK)(?!\d)(.+)$/m.exec(md)?.[1].trim() ?? id;
  const semanaTxt = /^\s*-\s*Semana:\s*(\d+)/im.exec(md)?.[1];
  const semana = semanaTxt ? Number(semanaTxt) : /^SEA-00[1-8]$|^SAI-00[1-7]$/.test(id) ? 1 : null;

  // Agenda: la tabla que sigue a «Agenda académica», con columnas Unidad | Minutos.
  const agenda: { unidad: string; minutos: number; tipo?: string }[] = [];
  let declarado: number | null = null;
  const bloque = /^#{2,3}\s+Agenda académica\s*$([\s\S]*?)(?=^#{1,3}\s|\n---\n|$(?![\s\S]))/m.exec(md)?.[1] ?? '';
  for (const fila of bloque.split('\n').filter((l) => l.trim().startsWith('|'))) {
    const celdas = fila.split('|').slice(1, -1).map((c) => c.trim());
    if (celdas.length < 2 || /^:?-+:?$/.test(celdas[0]) || /^unidad$/i.test(celdas[0])) continue;
    const m = Number(celdas[1].replace(/[^\d]/g, ''));
    if (!celdas[1] || Number.isNaN(m)) continue;
    if (/^total$/i.test(celdas[0].replace(/\*/g, ''))) declarado = m;
    else agenda.push({ unidad: celdas[0].replace(/\*/g, ''), minutos: m, ...(celdas[3] ? { tipo: celdas[3].replace(/\*/g, '') } : {}) });
  }
  const suma = agenda.reduce((a, b) => a + b.minutos, 0);
  if (!agenda.length) advertencias.push('No encontré la tabla «Agenda académica» (Unidad | Minutos).');
  else {
    if (declarado !== null && declarado !== suma) advertencias.push(`La agenda suma ${suma} min, pero su total dice ${declarado}.`);
    if (suma !== 180) advertencias.push(`La agenda suma ${suma} min; el estándar de la academia es 180.`);
  }
  const duracion = Number(/^\s*-\s*Duración:\s*(\d+)/im.exec(md)?.[1] ?? suma) || suma;
  const secciones = [...md.matchAll(/^#\s+(.+)$/gm)].map((m) => m[1].trim());
  if (secciones.length < 3) advertencias.push('La clase tiene muy pocas secciones de primer nivel («# …»).');
  if (/<script/i.test(md)) advertencias.push('El archivo contiene etiquetas <script>: se mostrarán como texto y nunca se ejecutarán.');
  if (!esFormato2(md)) return { id, version, titulo, semana, duracion, agenda, secciones, advertencias, formato: '1' };
  // Formato 2.0: los bloques interactivos deben estar completos y todo dato debe traer su fuente; si no, no se importa.
  const resumen2 = validarFormato2(md);
  if (typeof resumen2 === 'string') return resumen2;
  // Con columna «Tipo» (Teoría | Práctica | Descanso) se usa esa; si no, se reconoce por el nombre de la unidad.
  const clase = (a: { unidad: string; tipo?: string }) =>
    /descanso|intermedio/i.test(a.tipo ?? a.unidad) ? 'descanso' : /pr[aá]ctica|ejercicio|laboratorio|lab\b|taller|diagn[oó]stico/i.test(a.tipo ?? a.unidad) ? 'practica' : 'teoria';
  const minutos = (t: string) => agenda.filter((a) => clase(a) === t).reduce((x, y) => x + y.minutos, 0);
  const practica = minutos('practica');
  const teoria = minutos('teoria');
  if (practica > 60) advertencias.push(`La práctica suma ${practica} min en la agenda; el estándar 2.0 es de 60 como máximo.`);
  if (teoria < 120) advertencias.push(`La teoría suma ${teoria} min en la agenda; el estándar 2.0 es de 120 como mínimo.`);
  return { id, version, titulo, semana, duracion, agenda, secciones, advertencias, formato: '2.0', resumen2 };
}

// Tras «empezar de cero» solo cuentan los Pomodoros desde el reinicio de cada academia (los anteriores siguen en el historial).
const LIBRE = async (env: Env) => {
  const f = await env.DB.prepare("SELECT valor FROM sistema_estado WHERE clave = 'aula_reinicio'").first<{ valor: string }>();
  const r = f ? (JSON.parse(f.valor) as Record<string, string>) : {};
  return env.DB.prepare(
    `SELECT clase_id, COUNT(*) AS pomodoros, COALESCE(SUM(${MINUTOS_SQL}), 0) AS minutos
     FROM pomodoro WHERE clase_id IS NOT NULL AND tipo = 'enfoque' AND estado = 'completado'
       AND NOT (clase_id LIKE 'SEA-%' AND inicio < ?1) AND NOT (clase_id LIKE 'SAI-%' AND inicio < ?2)
     GROUP BY clase_id`,
  )
    .bind(r.SEA ?? '', r.SAI ?? '')
    .all<{ clase_id: string; pomodoros: number; minutos: number }>();
};

export async function rutasExecutive(request: Request, env: Env, path: string): Promise<Response | null> {
  if (path !== '/api/private/executive' && !path.startsWith('/api/private/executive/')) return null;
  if (request.method !== 'GET' && !sameOrigin(request)) return error(403, 'forbidden_origin', 'private', 'Origen no permitido.');
  const invalido = (m: string) => error(400, 'invalid', 'private', m);
  const noExiste = () => error(404, 'not_found', 'private', 'La clase no existe.');
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;

  // Resumen: clases importadas, progreso por clase y tiempo real de estudio.
  if (path === '/api/private/executive' && request.method === 'GET') {
    const clases = await env.DB.prepare('SELECT id, version, titulo, semana, duracion, bytes, importado FROM ea_clase WHERE vigente = 1 ORDER BY id').all();
    const progreso = await env.DB.prepare('SELECT clase_id, clave, valor FROM ea_progreso').all<{ clase_id: string; clave: string; valor: string }>();
    const estudio = await LIBRE(env);
    const inicioHoy = new Date(Date.parse(`${new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())}T00:00:00-05:00`)).toISOString();
    const hoy = await env.DB.prepare(
      `SELECT substr(clase_id, 1, 3) AS programa, COALESCE(SUM(${MINUTOS_SQL}), 0) AS m FROM pomodoro
       WHERE clase_id IS NOT NULL AND tipo = 'enfoque' AND estado = 'completado' AND inicio >= ?1 GROUP BY programa`,
    )
      .bind(inicioHoy)
      .all<{ programa: string; m: number }>();
    const porClase: Record<string, Record<string, string>> = {};
    for (const p of progreso.results) (porClase[p.clase_id] ??= {})[p.clave] = p.valor;
    return json(
      {
        ok: true,
        clases: clases.results,
        progreso: porClase,
        estudio: Object.fromEntries(estudio.results.map((e) => [e.clase_id, { pomodoros: e.pomodoros, minutos: Math.round(e.minutos) }])),
        hoy: Math.round(hoy.results.reduce((a, h) => a + h.m, 0)),
        hoy_por_programa: Object.fromEntries(hoy.results.map((h) => [h.programa, Math.round(h.m)])),
        sync: await estadoSync(env),
        sync_configurado: Boolean(env.GH_PRIVADO_TOKEN),
      },
      { surface: 'private' },
    );
  }

  if (path === '/api/private/executive/sincronizar' && request.method === 'POST') {
    const r = await sincronizarClases(env);
    return json({ ok: true, sync: r }, { surface: 'private' });
  }

  if (path === '/api/private/executive/importar' && request.method === 'POST') {
    const b = await cuerpo();
    if (typeof b.markdown !== 'string') return invalido('Falta el texto de la clase.');
    const md = b.markdown.replace(/\r\n?/g, '\n');
    const v = analizarClase(md);
    if (typeof v === 'string') return invalido(v);
    const existentes = await env.DB.prepare('SELECT version FROM ea_clase WHERE id = ?1').bind(v.id).all<{ version: string }>();
    const misma = existentes.results.some((e) => e.version === v.version);
    const conflicto = misma ? 'misma_version' : existentes.results.length ? 'otra_version' : null;
    if (!b.confirmar) return json({ ok: true, vista: v, conflicto, versiones: existentes.results.map((e) => e.version) }, { surface: 'private' });
    if (misma && !b.reemplazar) return error(409, 'conflict', 'private', `Ya tienes ${v.id} v${v.version}. Confirma si quieres reemplazarla.`);
    const ahora = iso();
    await env.DB.batch([
      env.DB.prepare('UPDATE ea_clase SET vigente = 0 WHERE id = ?1').bind(v.id),
      env.DB.prepare(
        `INSERT INTO ea_clase (id, version, titulo, semana, duracion, markdown, bytes, vigente, importado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1, ?8)
         ON CONFLICT(id, version) DO UPDATE SET titulo = excluded.titulo, semana = excluded.semana, duracion = excluded.duracion,
           markdown = excluded.markdown, bytes = excluded.bytes, vigente = 1, importado = excluded.importado`,
      ).bind(v.id, v.version, v.titulo, v.semana, v.duracion, md, new TextEncoder().encode(md).length, ahora),
    ]);
    return json({ ok: true, vista: v, importado: ahora }, { status: 201, surface: 'private' });
  }

  const m = new RegExp(`^/api/private/executive/clase/(${PATRON_CLASE})(?:/(progreso|nota))?$`).exec(path);
  if (!m) return error(404, 'not_found', 'private', 'Ruta no encontrada.');
  const [, id, sub] = m;
  const clase = await env.DB.prepare('SELECT id, version, titulo, semana, duracion, markdown, bytes, importado FROM ea_clase WHERE id = ?1 AND vigente = 1')
    .bind(id)
    .first();
  if (!clase) return noExiste();

  if (!sub && request.method === 'GET') {
    const progreso = await env.DB.prepare('SELECT clave, valor FROM ea_progreso WHERE clase_id = ?1').bind(id).all<{ clave: string; valor: string }>();
    const notas = await env.DB.prepare('SELECT seccion, texto, actualizado FROM ea_nota WHERE clase_id = ?1').bind(id).all();
    const estudio = (await LIBRE(env)).results.find((e) => e.clase_id === id);
    return json(
      {
        ok: true,
        clase,
        progreso: Object.fromEntries(progreso.results.map((p) => [p.clave, p.valor])),
        notas: notas.results,
        estudio: { pomodoros: estudio?.pomodoros ?? 0, minutos: Math.round(estudio?.minutos ?? 0) },
      },
      { surface: 'private' },
    );
  }
  if (sub === 'progreso' && request.method === 'PUT') {
    const b = await cuerpo();
    if (typeof b.clave !== 'string' || !/^[\w:.\-]{1,120}$/.test(b.clave)) return invalido('Clave de progreso no válida.');
    if (b.valor === null) await env.DB.prepare('DELETE FROM ea_progreso WHERE clase_id = ?1 AND clave = ?2').bind(id, b.clave).run();
    else {
      if (typeof b.valor !== 'string' || b.valor.length > 200) return invalido('Valor de progreso no válido.');
      await env.DB.prepare(
        `INSERT INTO ea_progreso (clase_id, clave, valor, actualizado) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(clase_id, clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado`,
      )
        .bind(id, b.clave, b.valor, iso())
        .run();
    }
    return json({ ok: true }, { surface: 'private' });
  }
  if (sub === 'nota' && request.method === 'PUT') {
    const b = await cuerpo();
    if (typeof b.seccion !== 'string' || !b.seccion.trim() || b.seccion.length > 200) return invalido('Sección no válida.');
    if (typeof b.texto !== 'string' || b.texto.length > 20_000) return invalido('El apunte admite hasta 20 000 caracteres.');
    if (!b.texto.trim()) await env.DB.prepare('DELETE FROM ea_nota WHERE clase_id = ?1 AND seccion = ?2').bind(id, b.seccion).run();
    else
      await env.DB.prepare(
        `INSERT INTO ea_nota (clase_id, seccion, texto, actualizado) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(clase_id, seccion) DO UPDATE SET texto = excluded.texto, actualizado = excluded.actualizado`,
      )
        .bind(id, b.seccion, b.texto, iso())
        .run();
    return json({ ok: true }, { surface: 'private' });
  }
  return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
}
