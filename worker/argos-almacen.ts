// ARGOS 0.38 · Almacenes de PDF. Cada base D1 gratuita tiene un tope de 500 MB; los PDF se reparten entre varias
// («stark-os-archivos-1..4», 2 GB más) y la base principal guarda solo sus datos (nombre, tamaño, en qué almacén está).
import type { Env } from './env';

export const PARTE = 1_500_000; // bytes por fila de D1

/** Almacenes disponibles (1..4). Sin ninguno (por ejemplo, antes del primer despliegue), se usa la base principal. */
function almacenes(env: Env): number[] {
  return [1, 2, 3, 4].filter((i) => (env as unknown as Record<string, unknown>)[`ARCHIVOS_${i}`]);
}
export const baseDe = (env: Env, almacen: number | null | undefined): D1Database =>
  (almacen ? ((env as unknown as Record<string, D1Database>)[`ARCHIVOS_${almacen}`] ?? env.DB) : env.DB);

/** Orden de almacenes para un archivo: primero el que le toca por su huella, luego los demás (por si uno se llena). */
export function orden(env: Env, sha: string): number[] {
  const a = almacenes(env);
  if (!a.length) return [];
  const k = parseInt(sha.slice(0, 2), 16) % a.length;
  return [...a.slice(k), ...a.slice(0, k)];
}

/** Guarda los trozos en un almacén y devuelve cuál (null = base principal). */
export async function guardarPartes(env: Env, sha: string, buf: Uint8Array): Promise<number | null> {
  const partes = Math.ceil(buf.length / PARTE);
  const stmts = (db: D1Database) => [
    db.prepare('DELETE FROM ar_archivo_parte WHERE sha = ?').bind(sha),
    ...Array.from({ length: partes }, (_, i) => db.prepare('INSERT INTO ar_archivo_parte (sha, n, datos) VALUES (?,?,?)').bind(sha, i, buf.slice(i * PARTE, (i + 1) * PARTE))),
  ];
  let ultimo: unknown = null;
  for (const a of orden(env, sha)) {
    try {
      await baseDe(env, a).batch(stmts(baseDe(env, a)));
      return a;
    } catch (e) {
      ultimo = e; // almacén lleno o caído: se prueba el siguiente
    }
  }
  if (ultimo) throw ultimo;
  await env.DB.batch(stmts(env.DB));
  return null;
}

/** Un solo trozo de un archivo (para descargarlo por partes sin juntar todo en memoria). */
export async function leerParte(env: Env, sha: string, almacen: number | null, n: number): Promise<Uint8Array | null> {
  const f = await baseDe(env, almacen).prepare('SELECT datos FROM ar_archivo_parte WHERE sha = ? AND n = ?').bind(sha, n).first<{ datos: ArrayBuffer }>();
  return f ? new Uint8Array(f.datos) : null;
}

export async function leerPartes(env: Env, sha: string, almacen: number | null, bytes: number): Promise<Uint8Array> {
  const filas = await baseDe(env, almacen).prepare('SELECT datos FROM ar_archivo_parte WHERE sha = ? ORDER BY n').bind(sha).all<{ datos: ArrayBuffer }>();
  const out = new Uint8Array(bytes);
  let o = 0;
  for (const p of filas.results) {
    const b = new Uint8Array(p.datos);
    out.set(b, o);
    o += b.length;
  }
  return out;
}

/**
 * Mueve, de a pocos, los PDF que aún están en la base principal a los almacenes (corre cada minuto, sin hacer nada si
 * ya no queda ninguno). Primero copia y comprueba; recién entonces borra de la base principal. Así libera espacio.
 */
export async function moverAlAlmacen(env: Env, max = 8): Promise<number> {
  if (!almacenes(env).length) return 0;
  const pendientes = (
    await env.DB.prepare('SELECT sha, bytes, partes FROM ar_archivo WHERE almacen IS NULL AND completo = 1 LIMIT ?').bind(max).all<{ sha: string; bytes: number; partes: number }>()
  ).results;
  let movidos = 0;
  for (const a of pendientes) {
    const datos = await leerPartes(env, a.sha, null, a.bytes);
    const destino = await guardarPartes(env, a.sha, datos);
    if (destino == null) break;
    const n = await baseDe(env, destino).prepare('SELECT COUNT(*) n FROM ar_archivo_parte WHERE sha = ?').bind(a.sha).first<{ n: number }>();
    if ((n?.n ?? 0) !== a.partes) continue; // no se borra nada si la copia no está completa
    // Primero se borra (libera espacio) y luego se anota el almacén, en una sola transacción: si la base está llena, igual entra.
    await env.DB.batch([
      env.DB.prepare('DELETE FROM ar_archivo_parte WHERE sha = ?').bind(a.sha),
      env.DB.prepare('UPDATE ar_archivo SET almacen = ? WHERE sha = ?').bind(destino, a.sha),
    ]);
    movidos++;
  }
  return movidos;
}

/**
 * Subida por partes (archivos grandes desde la laptop): cada pedido trae un trozo de hasta 1,5 MB, así ningún pedido
 * supera el poco tiempo de cálculo del plan gratuito. Cuando llegan todos, el archivo queda completo.
 */
export async function guardarTrozo(
  env: Env,
  d: { sha: string; n: number; total: number; datos: Uint8Array; nombre: string; mime: string; origen: string; shaOriginal: string | null; bytesOriginal: number | null },
): Promise<{ completo: boolean; recibidos: number }> {
  if (d.n === 0) {
    const destino = orden(env, d.sha)[0] ?? null;
    await env.DB.prepare(
      `INSERT INTO ar_archivo (sha, nombre, mime, bytes, partes, completo, origen, creado, almacen, sha_original, bytes_original, optimizado)
       VALUES (?,?,?,0,?,0,?,?,?,?,?,?)
       ON CONFLICT(sha) DO UPDATE SET partes = excluded.partes, almacen = excluded.almacen WHERE ar_archivo.completo = 0`,
    )
      .bind(d.sha, d.nombre, d.mime, d.total, d.origen, new Date().toISOString(), destino, d.shaOriginal, d.bytesOriginal, d.shaOriginal ? 1 : null)
      .run();
  }
  const meta = await env.DB.prepare('SELECT almacen, partes, completo FROM ar_archivo WHERE sha = ?').bind(d.sha).first<{ almacen: number | null; partes: number; completo: number }>();
  if (!meta) throw new Error('Falta el primer trozo.');
  if (meta.completo) return { completo: true, recibidos: meta.partes };
  const db = baseDe(env, meta.almacen);
  await db.prepare('INSERT INTO ar_archivo_parte (sha, n, datos) VALUES (?,?,?) ON CONFLICT(sha, n) DO UPDATE SET datos = excluded.datos').bind(d.sha, d.n, d.datos).run();
  const c = await db.prepare('SELECT COUNT(*) n, SUM(length(datos)) b FROM ar_archivo_parte WHERE sha = ?').bind(d.sha).first<{ n: number; b: number }>();
  const recibidos = c?.n ?? 0;
  if (recibidos >= meta.partes) {
    await env.DB.prepare('UPDATE ar_archivo SET completo = 1, bytes = ? WHERE sha = ?').bind(c?.b ?? 0, d.sha).run();
    return { completo: true, recibidos };
  }
  return { completo: false, recibidos };
}
