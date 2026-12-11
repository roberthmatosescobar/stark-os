// Seguimientos del propietario (0.3). Datos PRIVADOS: solo con sesión, sin caché, y fuera de todo aviso.
// El aviso por ntfy dice solo cuántas notas nuevas hay; nunca los términos ni los titulares.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { COLUMNAS, enEspanol, tarjeta, type FilaArticulo } from './inteligencia';

const MAX_SEGUIMIENTOS = 30;
const VACIAS = new Set(['de', 'la', 'el', 'los', 'las', 'en', 'y', 'o', 'del', 'al', 'un', 'una', 'the', 'of', 'and', 'in', 'a', 'para', 'por', 'con']);

/** Convierte lo que escribe el usuario en una consulta FTS5 segura: palabras entre comillas, todas obligatorias. */
export function consultaDe(termino: string): string | null {
  const fichas = termino
    .normalize('NFKC')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length >= 2 && !VACIAS.has(t.toLowerCase()))
    .slice(0, 6);
  if (!fichas.length) return null;
  // Prefijo solo en palabras de 4 letras o más: «IA» no debe coincidir con «iatrogénico».
  return fichas.map((t) => `"${t.replace(/"/g, '')}"${t.length >= 4 ? '*' : ''}`).join(' ');
}

/** Registra coincidencias con los artículos de una edición recién sincronizada. Devuelve cuántas son nuevas. */
export async function buscarCoincidencias(env: Env, edicionId: string): Promise<number> {
  const ahora = new Date().toISOString();
  const r = await env.DB.prepare(
    `INSERT OR IGNORE INTO coincidencia (seguimiento_id, articulo_id, edicion_id, creado, vista)
     SELECT s.id, f.id, ?1, ?2, 0
     FROM seguimiento s JOIN articulo_fts f ON articulo_fts MATCH s.consulta
     WHERE f.id IN (SELECT articulo_id FROM edicion_articulo WHERE edicion_id = ?1 UNION SELECT articulo_id FROM caene_seccion WHERE edicion_id = ?1)`,
  )
    .bind(edicionId, ahora)
    .run();
  return r.meta.changes ?? 0;
}

/** Envía un aviso por ntfy (con reintentos). El tema vive solo en el secreto NTFY_TOPIC. */
export async function ntfy(
  env: Env,
  aviso: {
    title: string;
    message: string;
    click: string;
    tags: string[];
    priority?: number;
  },
): Promise<boolean> {
  if (!env.NTFY_TOPIC || env.NTFY_TOPIC.length < 20) return false;
  const horaLima = (new Date().getUTCHours() + 24 - 5) % 24;
  const silencio = horaLima >= 23 || horaLima < 6;
  const cuerpo = {
    topic: env.NTFY_TOPIC,
    priority: silencio ? 2 : 3,
    ...aviso,
  };
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const res = await fetch(env.NTFY_URL ?? 'https://ntfy.sh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cuerpo),
      });
      if (res.ok) return true;
    } catch {
      /* se reintenta */
    }
    await new Promise((r) => setTimeout(r, 2000 * intento));
  }
  console.error(
    JSON.stringify({
      level: 'warn',
      evento: 'aviso_ntfy',
      detalle: 'ntfy no respondió',
    }),
  );
  return false;
}

/** Aviso mínimo por ntfy: solo el número. Silencioso de 23:00 a 06:00 de Lima. */
export async function avisarCoincidencias(env: Env, nuevas: number): Promise<void> {
  if (!nuevas) return;
  await ntfy(env, {
    title: 'STARK OS · Tus seguimientos',
    message: nuevas === 1 ? 'Hay 1 nota nueva sobre un tema que sigues.' : `Hay ${nuevas} notas nuevas sobre temas que sigues.`,
    tags: ['bell'],
    click: `${env.APP_URL}/seguimientos`,
  });
}

async function listar(env: Env) {
  const { results: seguimientos } = await env.DB.prepare(
    `SELECT s.id, s.termino, s.creado, COUNT(c.articulo_id) AS total, COALESCE(SUM(c.vista = 0), 0) AS nuevas
     FROM seguimiento s LEFT JOIN coincidencia c ON c.seguimiento_id = s.id
     GROUP BY s.id ORDER BY s.creado DESC`,
  ).all();
  const { results } = await env.DB.prepare(
    `SELECT ${COLUMNAS}, c.vista, c.creado AS coincidencia_creada, s.termino
     FROM coincidencia c JOIN articulo a ON a.id = c.articulo_id JOIN seguimiento s ON s.id = c.seguimiento_id
     ORDER BY c.creado DESC, a.publicado DESC LIMIT 60`,
  ).all<FilaArticulo & { vista: number; termino: string }>();
  // Una nota que coincide con varios seguimientos aparece una sola vez, con todos sus términos.
  const porId = new Map<string, { articulo: ReturnType<typeof tarjeta>; terminos: string[]; nueva: boolean }>();
  for (const f of results) {
    if (!enEspanol(f)) continue; // solo en español
    const previa = porId.get(f.id);
    if (previa) {
      previa.terminos.push(f.termino);
      previa.nueva ||= !f.vista;
    } else
      porId.set(f.id, {
        articulo: tarjeta(f),
        terminos: [f.termino],
        nueva: !f.vista,
      });
  }
  return { seguimientos, coincidencias: [...porId.values()] };
}

export async function rutasSeguimientos(request: Request, env: Env, path: string): Promise<Response | null> {
  if (!path.startsWith('/api/private/seguimientos')) return null;
  const metodo = request.method;
  if (metodo !== 'GET' && !sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');

  if (path === '/api/private/seguimientos/resumen' && metodo === 'GET') {
    const fila = await env.DB.prepare('SELECT COUNT(*) AS n FROM coincidencia WHERE vista = 0').first<{ n: number }>();
    return json({ ok: true, nuevas: fila?.n ?? 0 }, { surface: 'private' });
  }

  if (path === '/api/private/seguimientos' && metodo === 'GET') {
    return json({ ok: true, ...(await listar(env)) }, { surface: 'private' });
  }

  if (path === '/api/private/seguimientos' && metodo === 'POST') {
    let datos: { termino?: unknown };
    try {
      datos = await request.json();
    } catch {
      return error(400, 'json', 'private', 'Solicitud inválida.');
    }
    const termino = typeof datos.termino === 'string' ? datos.termino.replace(/\s+/g, ' ').trim() : '';
    if (termino.length < 2 || termino.length > 60) return error(400, 'termino', 'private', 'Escribe entre 2 y 60 caracteres.');
    const consulta = consultaDe(termino);
    if (!consulta) return error(400, 'termino', 'private', 'Usa al menos una palabra con sentido (no solo «de», «la», «y»…).');
    const total = await env.DB.prepare('SELECT COUNT(*) AS n FROM seguimiento').first<{ n: number }>();
    if ((total?.n ?? 0) >= MAX_SEGUIMIENTOS) return error(400, 'limite', 'private', `Puedes seguir hasta ${MAX_SEGUIMIENTOS} temas.`);
    const ahora = new Date().toISOString();
    const r = await env.DB.prepare('INSERT OR IGNORE INTO seguimiento (termino, consulta, creado) VALUES (?, ?, ?)').bind(termino, consulta, ahora).run();
    if (!r.meta.changes) return error(409, 'duplicado', 'private', 'Ya sigues ese tema.');
    // Rellena con lo que ya está en el archivo de los últimos 7 días (sin aviso: el usuario lo está viendo).
    const desde = new Date(Date.now() - 7 * 86_400_000).toISOString();
    await env.DB.prepare(
      `INSERT OR IGNORE INTO coincidencia (seguimiento_id, articulo_id, edicion_id, creado, vista)
       SELECT s.id, a.id, a.ultima_edicion, ?2, 0
       FROM seguimiento s JOIN articulo_fts f ON articulo_fts MATCH s.consulta JOIN articulo a ON a.id = f.id
       WHERE s.id = ?1 AND (a.publicado IS NULL OR a.publicado >= ?3)`,
    )
      .bind(r.meta.last_row_id, ahora, desde)
      .run();
    return json({ ok: true, ...(await listar(env)) }, { status: 201, surface: 'private' });
  }

  if (path === '/api/private/seguimientos/vistas' && metodo === 'POST') {
    await env.DB.prepare('UPDATE coincidencia SET vista = 1 WHERE vista = 0').run();
    return json({ ok: true }, { surface: 'private' });
  }

  const borrar = path.match(/^\/api\/private\/seguimientos\/(\d{1,9})$/);
  if (borrar && metodo === 'DELETE') {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM coincidencia WHERE seguimiento_id = ?').bind(Number(borrar[1])),
      env.DB.prepare('DELETE FROM seguimiento WHERE id = ?').bind(Number(borrar[1])),
    ]);
    return json({ ok: true, ...(await listar(env)) }, { surface: 'private' });
  }

  return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
}

// ---------- Guardados (privado) ----------

export async function rutasGuardados(request: Request, env: Env, path: string): Promise<Response | null> {
  if (!path.startsWith('/api/private/guardados')) return null;
  const metodo = request.method;
  if (metodo !== 'GET' && !sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');

  if (path === '/api/private/guardados' && metodo === 'GET') {
    const { results } = await env.DB.prepare(`SELECT ${COLUMNAS} FROM guardado g JOIN articulo a ON a.id = g.articulo_id ORDER BY g.creado DESC LIMIT 200`).all<FilaArticulo>();
    return json(
      {
        ok: true,
        ids: results.map((r) => r.id),
        articulos: results.map(tarjeta),
      },
      { surface: 'private' },
    );
  }

  const m = path.match(/^\/api\/private\/guardados\/([a-f0-9]{8,32})$/);
  if (m && metodo === 'PUT') {
    const existe = await env.DB.prepare('SELECT 1 FROM articulo WHERE id = ?').bind(m[1]).first();
    if (!existe) return error(404, 'not_found', 'private', 'Esa nota ya no está disponible.');
    await env.DB.prepare('INSERT OR IGNORE INTO guardado (articulo_id, creado) VALUES (?, ?)').bind(m[1], new Date().toISOString()).run();
    return json({ ok: true, guardado: true }, { surface: 'private' });
  }
  if (m && metodo === 'DELETE') {
    await env.DB.prepare('DELETE FROM guardado WHERE articulo_id = ?').bind(m[1]).run();
    return json({ ok: true, guardado: false }, { surface: 'private' });
  }
  return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
}

// ---------- Academia: progreso y notas (privado) ----------

export async function rutasAcademia(request: Request, env: Env, path: string): Promise<Response | null> {
  if (!path.startsWith('/api/private/academia')) return null;
  const metodo = request.method;
  if (metodo !== 'GET' && !sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');

  if (path === '/api/private/academia' && metodo === 'GET') {
    const { results } = await env.DB.prepare('SELECT item_id, hecho, nota, actualizado FROM academia_progreso').all<{
      item_id: string;
      hecho: number;
      nota: string | null;
      actualizado: string;
    }>();
    const progreso = Object.fromEntries(
      results.map((r) => [
        r.item_id,
        {
          hecho: Boolean(r.hecho),
          nota: r.nota ?? '',
          actualizado: r.actualizado,
        },
      ]),
    );
    return json({ ok: true, progreso }, { surface: 'private' });
  }

  const m = path.match(/^\/api\/private\/academia\/([a-z0-9-]{2,40})$/);
  if (m && metodo === 'PUT') {
    let datos: { hecho?: unknown; nota?: unknown };
    try {
      datos = await request.json();
    } catch {
      return error(400, 'json', 'private', 'Solicitud inválida.');
    }
    if (datos.hecho !== undefined && typeof datos.hecho !== 'boolean') return error(400, 'hecho', 'private', 'Valor inválido.');
    if (datos.nota !== undefined && (typeof datos.nota !== 'string' || datos.nota.length > 4000)) return error(400, 'nota', 'private', 'La nota admite hasta 4000 caracteres.');
    const ahora = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO academia_progreso (item_id, hecho, nota, actualizado) VALUES (?1, coalesce(?2, 0), ?3, ?4)
       ON CONFLICT(item_id) DO UPDATE SET hecho = coalesce(?2, hecho), nota = coalesce(?3, nota), actualizado = ?4`,
    )
      .bind(m[1], datos.hecho === undefined ? null : datos.hecho ? 1 : 0, datos.nota === undefined ? null : datos.nota, ahora)
      .run();
    return json({ ok: true, actualizado: ahora }, { surface: 'private' });
  }
  return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
}
