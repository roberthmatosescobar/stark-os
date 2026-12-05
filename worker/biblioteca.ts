// Biblioteca semanal (pública): libros, novedades, cursos, podcasts y canales.
// Sale de biblioteca/ultima.json del repositorio (generado cada lunes). Las imágenes pasan por STARK OS
// para que el iPhone no contacte a terceros, y solo se sirven las que figuran en la biblioteca vigente.
import type { Env } from './env';
import { error, json } from './http/headers';

const HOSTS = /(^|\.)(openlibrary\.org|archive\.org|mzstatic\.com|ytimg\.com|ggpht\.com|googleusercontent\.com)$/;
const TIPOS = /^image\/(jpeg|png|webp|avif)$/;
const MAX = 4_000_000;

type Item = Record<string, any>;

const urlHttps = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
};

async function cargar(env: Env): Promise<Item | null> {
  const url = env.BIBLIOTECA_URL ?? env.EDICION_URL.replace('/ediciones/ultima.json', '/biblioteca/ultima.json');
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'STARK-OS-worker' }, cf: { cacheTtl: 600 } } as RequestInit);
    if (!res.ok) return null;
    const d = (await res.json()) as Item;
    return d?.formato === 1 ? d : null;
  } catch {
    return null;
  }
}

/** Todas las imágenes de la biblioteca, por identificador propio. */
function imagenes(d: Item): Map<string, string> {
  const m = new Map<string, string>();
  const poner = (id: unknown, url: unknown) => {
    const u = urlHttps(url);
    if (typeof id === 'string' && /^[a-z0-9-]{3,40}$/.test(id) && u && HOSTS.test(new URL(u).hostname)) m.set(id, u);
  };
  for (const l of [...(d.libros ?? []), d.especial].filter(Boolean)) poner(l.id, l.portada);
  for (const n of d.novedades ?? []) poner(n.id, n.portada);
  for (const g of ['podcasts', 'canales'])
    for (const lista of Object.values(d[g] ?? {}) as Item[][])
      for (const x of lista ?? []) {
        poner(x.id, x.imagen);
        poner(`${x.id}-v`, x.ultimo?.miniatura);
      }
  return m;
}

/** Versión para la app: las imágenes apuntan a STARK OS. */
function publica(d: Item) {
  const ruta = (id: string, url: unknown) => (urlHttps(url) ? `/api/public/biblioteca/imagen/${id}` : null);
  const map = (x: Item) => ({ ...x, portada: ruta(x.id, x.portada) });
  const grupo = (g: Item) =>
    Object.fromEntries(
      Object.entries(g ?? {}).map(([r, lista]) => [
        r,
        ((lista as Item[]) ?? []).map((x) => ({ ...x, imagen: ruta(x.id, x.imagen), ultimo: x.ultimo ? { ...x.ultimo, miniatura: ruta(`${x.id}-v`, x.ultimo.miniatura) } : null })),
      ]),
    );
  return {
    semana: d.semana,
    generado: d.generado,
    tema: d.tema,
    libros: (d.libros ?? []).map(map),
    especial: d.especial ? map(d.especial) : null,
    novedades: (d.novedades ?? []).map(map),
    cursos: d.cursos ?? [],
    podcasts: grupo(d.podcasts),
    canales: grupo(d.canales),
  };
}

const sinImagen = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' } });

async function servir(request: Request, env: Env, ctx: ExecutionContext, id: string): Promise<Response> {
  const cache = caches.default;
  const clave = new Request(new URL(request.url).toString(), { method: 'GET' });
  const hit = await cache.match(clave);
  if (hit) return hit;
  const d = await cargar(env);
  const origen = d ? imagenes(d).get(id) : undefined;
  if (!origen) return sinImagen();
  let res: Response;
  try {
    res = await fetch(origen, {
      headers: { Accept: 'image/avif,image/webp,image/jpeg,image/png', 'User-Agent': 'STARK-OS-worker' },
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    } as RequestInit);
  } catch {
    return sinImagen();
  }
  // Tras redirecciones, el destino final también debe ser un host permitido.
  if (!HOSTS.test(new URL(res.url || origen).hostname)) return sinImagen();
  const tipo = (res.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
  if (!res.ok || !TIPOS.test(tipo)) return sinImagen();
  const cuerpo = await res.arrayBuffer();
  if (cuerpo.byteLength > MAX || cuerpo.byteLength < 500) return sinImagen();
  const salida = new Response(cuerpo, {
    headers: {
      'Content-Type': tipo,
      'Cache-Control': 'public, max-age=604800',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Robots-Tag': 'noindex',
      'Cross-Origin-Resource-Policy': 'same-origin',
    },
  });
  ctx.waitUntil(cache.put(clave, salida.clone()));
  return salida;
}

export async function rutasBiblioteca(request: Request, env: Env, ctx: ExecutionContext, path: string): Promise<Response | null> {
  if (path === '/api/public/biblioteca') {
    const d = await cargar(env);
    if (!d) return json({ ok: true, biblioteca: null, mensaje: 'La biblioteca de esta semana todavía no está lista.' }, { surface: 'public' });
    return json({ ok: true, biblioteca: publica(d) }, { surface: 'public' });
  }
  const m = path.match(/^\/api\/public\/biblioteca\/imagen\/([a-z0-9-]{3,40})$/);
  if (m) return servir(request, env, ctx, m[1]);
  if (path.startsWith('/api/public/biblioteca')) return error(404, 'not_found', 'public', 'Ruta no encontrada.');
  return null;
}
