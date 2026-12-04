import type { Env } from '../env';
import { randomToken, sha256 } from '../lib/crypto';

export const SESSION_COOKIE = '__Host-stark_sid';
const SESSION_DAYS = 30;

export interface Session {
  idHash: string;
  createdAt: string;
  expiresAt: string;
  method: string;
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('Cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

export function sessionCookie(value: string, maxAgeSeconds: number): string {
  // __Host-: obliga a Secure, Path=/ y sin Domain, así la cookie no sale de este host exacto.
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeSeconds}`;
}

export function clearedSessionCookie(): string {
  return sessionCookie('', 0);
}

export async function createSession(env: Env, method: 'passkey' | 'recovery'): Promise<string> {
  const token = randomToken(32);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86_400_000);
  await env.DB.prepare(
    'INSERT INTO session (id_hash, created_at, expires_at, last_seen_at, method) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(await sha256(token), now.toISOString(), expires.toISOString(), now.toISOString(), method)
    .run();
  return sessionCookie(token, SESSION_DAYS * 86_400);
}

export async function getSession(request: Request, env: Env): Promise<Session | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token || token.length < 20 || token.length > 100) return null;
  const idHash = await sha256(token);
  const row = await env.DB.prepare('SELECT id_hash, created_at, expires_at, method FROM session WHERE id_hash = ?')
    .bind(idHash)
    .first<{ id_hash: string; created_at: string; expires_at: string; method: string }>();
  if (!row) return null;
  if (Date.parse(row.expires_at) <= Date.now()) {
    await env.DB.prepare('DELETE FROM session WHERE id_hash = ?').bind(idHash).run();
    return null;
  }
  await env.DB.prepare('UPDATE session SET last_seen_at = ? WHERE id_hash = ?')
    .bind(new Date().toISOString(), idHash)
    .run();
  return { idHash: row.id_hash, createdAt: row.created_at, expiresAt: row.expires_at, method: row.method };
}

export async function destroySession(request: Request, env: Env): Promise<void> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return;
  await env.DB.prepare('DELETE FROM session WHERE id_hash = ?').bind(await sha256(token)).run();
}
