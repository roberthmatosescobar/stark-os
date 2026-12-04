import type { Env } from '../env';
import { sha256 } from '../lib/crypto';

export const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1000;

/** Toda petición que cambia estado debe venir del mismo origen (defensa CSRF además de SameSite=Strict). */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('Origin');
  return origin !== null && origin === new URL(request.url).origin;
}

async function bucket(request: Request): Promise<string> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  const window = Math.floor(Date.now() / WINDOW_MS);
  return `${await sha256(ip)}:${window}`;
}

export async function isRateLimited(request: Request, env: Env): Promise<boolean> {
  const row = await env.DB.prepare('SELECT failures FROM auth_attempt WHERE bucket = ?')
    .bind(await bucket(request))
    .first<{ failures: number }>();
  return (row?.failures ?? 0) >= MAX_FAILURES;
}

export async function recordFailure(request: Request, env: Env): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO auth_attempt (bucket, failures, updated_at) VALUES (?, 1, ?)
     ON CONFLICT(bucket) DO UPDATE SET failures = failures + 1, updated_at = excluded.updated_at`,
  )
    .bind(await bucket(request), new Date().toISOString())
    .run();
}

export async function audit(env: Env, event: string, ok: boolean, detail?: string): Promise<void> {
  await env.DB.prepare('INSERT INTO auth_audit (at, event, ok, detail) VALUES (?, ?, ?, ?)')
    .bind(new Date().toISOString(), event, ok ? 1 : 0, detail ?? null)
    .run();
}
