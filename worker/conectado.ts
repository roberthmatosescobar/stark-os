// 0.7 Connected: bandeja de enlaces compartidos y personalización de Inicio. Todo PRIVADO.
// Nada de esto se envía a Gemini: los enlaces solo se leen para sacar título y descripción públicos.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { COLUMNAS, tarjeta, type FilaArticulo } from './inteligencia';

const MAX_COMPARTIDOS = 300;
const MAX_HTML = 400_000;
const PESOS: Record<string, number> = { guardar: 3, escuchar: 2, jarvis: 2, fuente: 1, ampliar: 1 };
const VACIAS = new Set([
  'para',
  'sobre',
  'como',
  'esta',
  'este',
  'desde',
  'entre',
  'hasta',
  'with',
  'from',
  'that',
  'this',
  'what',
  'your',
  'their',
  'have',
  'será',
  'tiene',
  'según',
]);

/** Acepta solo https a un dominio público; quita parámetros de rastreo. */
export function urlCompartida(valor: unknown, texto?: unknown): string | null {
  let crudo = typeof valor === 'string' ? valor.trim() : '';
  // iOS a veces manda el enlace dentro del texto compartido.
  if (!crudo && typeof texto === 'string') crudo = texto.match(/https:\/\/[^\s<>"']+/)?.[0] ?? '';
  if (!crudo || crudo.length > 2000) return null;
  let u: URL;
  try {
    u = new URL(crudo);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  const h = u.hostname.toLowerCase();
  if (!h.includes('.') || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || /^[\d.]+$/.test(h) || h.includes(':')) return null;
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|mc_|igsh|si$)/i.test(k)) u.searchParams.delete(k);
  u.hash = '';
  return u.toString();
}

function decodificar(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function leerMetadatos(html: string): { titulo: string | null; descripcion: string | null; medio: string | null } {
  const meta = (prop: string) => {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*>`, 'i');
    const tag = html.match(re)?.[0];
    const c = tag?.match(/content=["']([^"']*)["']/i)?.[1];
    return c ? decodificar(c) : null;
  };
  const titulo =
    meta('og:title') ?? meta('twitter:title') ?? (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ? decodificar(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)![1]) : null);
  return {
    titulo: titulo?.slice(0, 300) || null,
    descripcion: (meta('og:description') ?? meta('description') ?? meta('twitter:description'))?.slice(0, 600) || null,
    medio: meta('og:site_name')?.slice(0, 120) || null,
  };
}

async function metadatos(url: string) {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (STARK OS; lector personal)', Accept: 'text/html' },
      redirect: 'follow',
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok || !/text\/html/i.test(res.headers.get('content-type') ?? '') || !res.body) return { titulo: null, descripcion: null, medio: null };
    const lector = res.body.getReader();
    const partes: Uint8Array[] = [];
    let total = 0;
    while (total < MAX_HTML) {
      const { done, value } = await lector.read();
      if (done || !value) break;
      partes.push(value);
      total += value.length;
    }
    void lector.cancel().catch(() => undefined);
    const html = new TextDecoder().decode(new Uint8Array(await new Blob(partes).arrayBuffer()));
    return leerMetadatos(html);
  } catch {
    return { titulo: null, descripcion: null, medio: null };
  }
}

async function relacionadas(env: Env, texto: string): Promise<string[]> {
  const fichas = [
    ...new Set(
      texto
        .normalize('NFKC')
        .split(/[^\p{L}\p{N}]+/u)
        .filter((t) => t.length >= 4 && !VACIAS.has(t.toLowerCase())),
    ),
  ].slice(0, 6);
  if (!fichas.length) return [];
  const consulta = fichas.map((t) => `"${t.replace(/"/g, '')}"*`).join(' OR ');
  const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { results } = await env.DB.prepare(
    `SELECT f.id FROM articulo_fts f JOIN articulo a ON a.id = f.id WHERE articulo_fts MATCH ?1 AND (a.publicado IS NULL OR a.publicado >= ?2) ORDER BY bm25(articulo_fts) LIMIT 5`,
  )
    .bind(consulta, desde)
    .all<{ id: string }>();
  return results.map((r) => r.id);
}

type Fila = { id: number; url: string; titulo: string | null; descripcion: string | null; medio: string | null; nota: string | null; relacionadas: string; creado: string };

async function listar(env: Env) {
  const { results } = await env.DB.prepare('SELECT * FROM compartido ORDER BY creado DESC LIMIT 50').all<Fila>();
  const ids = [...new Set(results.flatMap((r) => JSON.parse(r.relacionadas) as string[]))];
  const notas = new Map<string, ReturnType<typeof tarjeta>>();
  if (ids.length) {
    const { results: filas } = await env.DB.prepare(`SELECT ${COLUMNAS} FROM articulo a WHERE a.id IN (SELECT value FROM json_each(?))`)
      .bind(JSON.stringify(ids))
      .all<FilaArticulo>();
    for (const f of filas) notas.set(f.id, tarjeta(f));
  }
  return results.map((r) => ({
    id: r.id,
    url: r.url,
    titulo: r.titulo,
    descripcion: r.descripcion,
    medio: r.medio ?? new URL(r.url).hostname.replace(/^www\./, ''),
    nota: r.nota,
    creado: r.creado,
    relacionadas: (JSON.parse(r.relacionadas) as string[]).map((id) => notas.get(id)).filter(Boolean),
  }));
}

// ---------- Intereses ----------

export async function pesosDeInteres(env: Env): Promise<{ temas: Record<string, number>; regiones: Record<string, number>; senales: number }> {
  const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { results } = await env.DB.prepare(`SELECT s.tipo, a.temas, a.region FROM senal s JOIN articulo a ON a.id = s.articulo_id WHERE s.creado >= ?`)
    .bind(desde)
    .all<{ tipo: string; temas: string; region: string }>();
  const temas: Record<string, number> = {};
  const regiones: Record<string, number> = {};
  for (const r of results) {
    const p = PESOS[r.tipo] ?? 1;
    for (const t of JSON.parse(r.temas || '[]') as string[]) temas[t] = (temas[t] ?? 0) + p;
    regiones[r.region] = (regiones[r.region] ?? 0) + p;
  }
  return { temas, regiones, senales: results.length };
}

export async function rutasConectado(request: Request, env: Env, path: string): Promise<Response | null> {
  const esCompartidos = path.startsWith('/api/private/compartidos');
  const esSenal = path === '/api/private/senales';
  const esIntereses = path === '/api/private/intereses';
  if (!esCompartidos && !esSenal && !esIntereses) return null;
  const metodo = request.method;
  if (metodo !== 'GET' && !sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');

  if (esSenal && metodo === 'POST') {
    let d: { articuloId?: unknown; tipo?: unknown };
    try {
      d = await request.json();
    } catch {
      return error(400, 'json', 'private', 'Solicitud inválida.');
    }
    if (typeof d.articuloId !== 'string' || !/^[a-f0-9]{8,32}$/.test(d.articuloId) || typeof d.tipo !== 'string' || !(d.tipo in PESOS))
      return error(400, 'senal', 'private', 'Señal inválida.');
    const ahora = new Date();
    const dia = new Date(ahora.getTime() - 5 * 3_600_000).toISOString().slice(0, 10);
    await env.DB.prepare('INSERT OR IGNORE INTO senal (articulo_id, tipo, dia, creado) SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM articulo WHERE id = ?1)')
      .bind(d.articuloId, d.tipo, dia, ahora.toISOString())
      .run();
    return json({ ok: true }, { surface: 'private' });
  }

  if (esIntereses && metodo === 'GET') return json({ ok: true, ...(await pesosDeInteres(env)) }, { surface: 'private' });
  if (esIntereses && metodo === 'DELETE') {
    await env.DB.prepare('DELETE FROM senal').run();
    return json({ ok: true, temas: {}, regiones: {}, senales: 0 }, { surface: 'private' });
  }

  if (path === '/api/private/compartidos' && metodo === 'GET') return json({ ok: true, compartidos: await listar(env) }, { surface: 'private' });

  if (path === '/api/private/compartidos' && metodo === 'POST') {
    let d: { url?: unknown; titulo?: unknown; texto?: unknown; nota?: unknown };
    try {
      d = await request.json();
    } catch {
      return error(400, 'json', 'private', 'Solicitud inválida.');
    }
    const url = urlCompartida(d.url, d.texto);
    if (!url) return error(400, 'url', 'private', 'Comparte un enlace https de una página pública.');
    const nota = typeof d.nota === 'string' ? d.nota.trim().slice(0, 1000) || null : null;
    const total = await env.DB.prepare('SELECT COUNT(*) AS n FROM compartido').first<{ n: number }>();
    if ((total?.n ?? 0) >= MAX_COMPARTIDOS) return error(400, 'limite', 'private', `Tu bandeja admite ${MAX_COMPARTIDOS} enlaces: borra algunos.`);
    const m = await metadatos(url);
    const tituloEnviado = typeof d.titulo === 'string' ? d.titulo.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
    const titulo = m.titulo || tituloEnviado || null;
    const rel = await relacionadas(env, `${titulo ?? ''} ${m.descripcion ?? ''}`);
    await env.DB.prepare(
      `INSERT INTO compartido (url, titulo, descripcion, medio, nota, relacionadas, creado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
       ON CONFLICT(url) DO UPDATE SET titulo = coalesce(?2, titulo), descripcion = coalesce(?3, descripcion), medio = coalesce(?4, medio), nota = coalesce(?5, nota), relacionadas = ?6, creado = ?7`,
    )
      .bind(url, titulo, m.descripcion, m.medio, nota, JSON.stringify(rel), new Date().toISOString())
      .run();
    return json({ ok: true, compartidos: await listar(env) }, { status: 201, surface: 'private' });
  }

  const borrar = path.match(/^\/api\/private\/compartidos\/(\d{1,9})$/);
  if (borrar && metodo === 'DELETE') {
    await env.DB.prepare('DELETE FROM compartido WHERE id = ?').bind(Number(borrar[1])).run();
    return json({ ok: true, compartidos: await listar(env) }, { surface: 'private' });
  }
  return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
}
