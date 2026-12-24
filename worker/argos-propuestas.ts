// ARGOS · Propuestas comerciales de CAENE en versión liviana. Solo las que CAENE envió a sus clientes:
// facturas, órdenes de compra, contratos, constancias y todo lo demás se guardan siempre tal cual (valor de prueba).
import type { Env } from './env';
import { baseDe } from './argos-almacen';

const NO_ES = /factura|\bE0\d\d\b|\bF0\d\d\b|[EF]0\d\d[-_ ]\d|orden de compra|\bOC\b|\bHES\b|contrato|convenio|constancia|detracc|nota de cr/i;
/** ¿Es una propuesta comercial? (la misma regla que usa el lector en la laptop: clasificar.mjs → esPropuesta). */
export function esPropuesta(nombre: string, asunto: string): boolean {
  const n = String(nombre ?? ''),
    a = String(asunto ?? '');
  if (!/\.pdf$/i.test(n) || NO_ES.test(n)) return false;
  return /propuesta|cotizaci[oó]n|proposal/i.test(n) || (/propuesta|cotizaci[oó]n/i.test(a) && !NO_ES.test(a));
}

/** Propuestas ya guardadas (de correos enviados) que aún no se han aligerado. */
export async function propuestasPendientes(env: Env, limite = 20) {
  const filas = (
    await env.DB.prepare(
      `SELECT DISTINCT f.sha, f.nombre, f.bytes, c.asunto FROM ar_correo_adjunto a
         JOIN ar_correo c ON c.id = a.correo_id
         JOIN ar_archivo f ON f.sha = a.sha
       WHERE c.direccion = 'saliente' AND f.completo = 1 AND f.optimizado IS NULL AND f.bytes > 300000
       ORDER BY f.bytes DESC LIMIT 400`,
    ).all<{ sha: string; nombre: string; bytes: number; asunto: string | null }>()
  ).results;
  return filas.filter((f) => esPropuesta(f.nombre, f.asunto ?? '')).slice(0, limite);
}

/** La versión liviana reemplaza a la original en todas partes y la original se borra de su almacén. */
export async function reemplazarPropuesta(env: Env, viejo: string, nuevo: string) {
  const v = await env.DB.prepare('SELECT sha, almacen, nombre FROM ar_archivo WHERE sha = ? AND completo = 1').bind(viejo).first<{ sha: string; almacen: number | null; nombre: string }>();
  const n = await env.DB.prepare('SELECT sha FROM ar_archivo WHERE sha = ? AND completo = 1 AND sha_original = ?').bind(nuevo, viejo).first();
  if (!v || !n) return { error: 'No encontré la propuesta original o su versión liviana.' };
  await env.DB.batch([
    env.DB.prepare('UPDATE OR IGNORE ar_correo_adjunto SET sha = ? WHERE sha = ?').bind(nuevo, viejo),
    env.DB.prepare('DELETE FROM ar_correo_adjunto WHERE sha = ?').bind(viejo),
    env.DB.prepare('UPDATE ar_documento SET archivo_sha = ? WHERE archivo_sha = ?').bind(nuevo, viejo),
    env.DB.prepare('UPDATE ar_comprobante SET archivo_sha = ? WHERE archivo_sha = ?').bind(nuevo, viejo),
    env.DB.prepare('UPDATE ar_cobro SET archivo_sha = ? WHERE archivo_sha = ?').bind(nuevo, viejo),
    env.DB.prepare('DELETE FROM ar_archivo_texto WHERE sha = ?').bind(viejo),
    env.DB.prepare('DELETE FROM ar_archivo WHERE sha = ?').bind(viejo),
  ]);
  await baseDe(env, v.almacen).prepare('DELETE FROM ar_archivo_parte WHERE sha = ?').bind(viejo).run();
  return { reemplazado: viejo, por: nuevo };
}

/** Ya era liviana (o no se pudo aligerar): queda tal cual y no se vuelve a intentar. */
export const marcarRevisada = (env: Env, sha: string) => env.DB.prepare('UPDATE ar_archivo SET optimizado = 0 WHERE sha = ? AND optimizado IS NULL').bind(sha).run();
