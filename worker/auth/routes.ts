import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import type { Env } from '../env';
import { error, json } from '../http/headers';
import { base64url, normalizeCode, randomToken, recoveryCode, safeEqual, sha256 } from '../lib/crypto';
import { audit, isRateLimited, recordFailure, sameOrigin } from './guards';
import { clearedSessionCookie, createSession, destroySession, getSession } from './session';

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const OWNER_USER_ID: Uint8Array<ArrayBuffer> = Uint8Array.from(new TextEncoder().encode('stark-os-owner'));
const RECOVERY_CODES = 8;

type Kind = 'enroll' | 'login' | 'add';

function rp(request: Request) {
  const url = new URL(request.url);
  return { rpID: url.hostname, origin: url.origin };
}

async function readJson<T>(request: Request): Promise<T | null> {
  if (!(request.headers.get('Content-Type') ?? '').includes('application/json')) return null;
  const text = await request.text();
  if (text.length > 20_000) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function saveChallenge(env: Env, kind: Kind, challenge: string): Promise<string> {
  const id = randomToken(16);
  await env.DB.prepare('DELETE FROM auth_challenge WHERE expires_at < ?').bind(new Date().toISOString()).run();
  await env.DB.prepare('INSERT INTO auth_challenge (id, kind, challenge, expires_at) VALUES (?, ?, ?, ?)')
    .bind(id, kind, challenge, new Date(Date.now() + CHALLENGE_TTL_MS).toISOString())
    .run();
  return id;
}

/** Recupera y consume el desafío: solo sirve una vez. */
async function takeChallenge(env: Env, id: unknown, kind: Kind): Promise<string | null> {
  if (typeof id !== 'string' || id.length > 64) return null;
  const row = await env.DB.prepare('SELECT challenge, expires_at FROM auth_challenge WHERE id = ? AND kind = ?')
    .bind(id, kind)
    .first<{ challenge: string; expires_at: string }>();
  await env.DB.prepare('DELETE FROM auth_challenge WHERE id = ?').bind(id).run();
  if (!row || Date.parse(row.expires_at) < Date.now()) return null;
  return row.challenge;
}

async function enrollmentOpen(env: Env): Promise<boolean> {
  if (!env.ENROLL_CODE || env.ENROLL_CODE.length < 12) return false;
  const used = await env.DB.prepare('SELECT 1 FROM enrollment_code_used WHERE code_hash = ?')
    .bind(await sha256(env.ENROLL_CODE))
    .first();
  return !used;
}

async function credentialCount(env: Env): Promise<number> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM passkey_credential').first<{ n: number }>();
  return row?.n ?? 0;
}

async function registrationOptions(request: Request, env: Env, kind: Kind) {
  const { rpID } = rp(request);
  const existing = await env.DB.prepare('SELECT id, transports FROM passkey_credential').all<{ id: string; transports: string | null }>();
  const options = await generateRegistrationOptions({
    rpName: env.RP_NAME,
    rpID,
    userName: 'propietario',
    userDisplayName: 'Propietario de STARK OS',
    userID: OWNER_USER_ID,
    attestationType: 'none',
    excludeCredentials: existing.results.map((c) => ({ id: c.id, transports: c.transports ? JSON.parse(c.transports) : undefined })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
  const challengeId = await saveChallenge(env, kind, options.challenge);
  return { options, challengeId };
}

async function storeCredential(request: Request, env: Env, challenge: string, response: RegistrationResponseJSON): Promise<boolean> {
  const { rpID, origin } = rp(request);
  const result = await verifyRegistrationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true,
  });
  if (!result.verified) return false;
  const info = result.registrationInfo;
  await env.DB.prepare(
    `INSERT INTO passkey_credential (id, public_key, counter, transports, device_type, backed_up, rp_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      info.credential.id,
      base64url(info.credential.publicKey),
      info.credential.counter,
      JSON.stringify(info.credential.transports ?? []),
      info.credentialDeviceType,
      info.credentialBackedUp ? 1 : 0,
      rpID,
      new Date().toISOString(),
    )
    .run();
  return true;
}

async function newRecoveryCodes(env: Env): Promise<string[]> {
  await env.DB.prepare('DELETE FROM recovery_code').run();
  const codes = Array.from({ length: RECOVERY_CODES }, recoveryCode);
  const now = new Date().toISOString();
  for (const code of codes) {
    await env.DB.prepare('INSERT INTO recovery_code (code_hash, created_at) VALUES (?, ?)')
      .bind(await sha256(normalizeCode(code)), now)
      .run();
  }
  return codes;
}

function fromBase64url(value: string): Uint8Array<ArrayBuffer> {
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4);
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export async function handleAuth(request: Request, env: Env, path: string): Promise<Response> {
  if (path === '/api/auth/state' && request.method === 'GET') {
    const session = await getSession(request, env);
    return json(
      {
        ok: true,
        authenticated: Boolean(session),
        enrolled: (await credentialCount(env)) > 0,
        enrollmentOpen: await enrollmentOpen(env),
      },
      { surface: 'auth' },
    );
  }

  if (request.method !== 'POST') return error(405, 'method_not_allowed', 'auth', 'Método no permitido.');
  if (!sameOrigin(request)) {
    await audit(env, 'origin_rejected', false, path);
    return error(403, 'bad_origin', 'auth', 'Origen no permitido.');
  }
  if (path !== '/api/auth/logout' && (await isRateLimited(request, env))) {
    await audit(env, 'rate_limited', false, path);
    return error(429, 'too_many_attempts', 'auth', 'Demasiados intentos. Espera 15 minutos.');
  }

  switch (path) {
    case '/api/auth/enroll/options': {
      const body = await readJson<{ code?: unknown }>(request);
      const code = typeof body?.code === 'string' ? body.code.trim() : '';
      if (!(await enrollmentOpen(env)) || !env.ENROLL_CODE || !(await safeEqual(code, env.ENROLL_CODE))) {
        await recordFailure(request, env);
        await audit(env, 'enroll_code', false);
        return error(403, 'enrollment_denied', 'auth', 'Código de alta no válido o alta cerrada.');
      }
      return json({ ok: true, ...(await registrationOptions(request, env, 'enroll')) }, { surface: 'auth' });
    }

    case '/api/auth/enroll/verify': {
      const body = await readJson<{ challengeId?: unknown; response?: RegistrationResponseJSON }>(request);
      const challenge = await takeChallenge(env, body?.challengeId, 'enroll');
      if (!challenge || !body?.response || !(await enrollmentOpen(env)) || !env.ENROLL_CODE) {
        await recordFailure(request, env);
        return error(400, 'invalid_challenge', 'auth', 'El alta caducó o ya no está abierta.');
      }
      let ok = false;
      try {
        ok = await storeCredential(request, env, challenge, body.response);
      } catch {
        ok = false;
      }
      if (!ok) {
        await recordFailure(request, env);
        await audit(env, 'enroll_verify', false);
        return error(400, 'verification_failed', 'auth', 'No se pudo verificar la passkey.');
      }
      // El código queda consumido: el alta se cierra hasta que exista un código nuevo.
      await env.DB.prepare('INSERT OR IGNORE INTO enrollment_code_used (code_hash, used_at) VALUES (?, ?)')
        .bind(await sha256(env.ENROLL_CODE), new Date().toISOString())
        .run();
      const recoveryCodes = await newRecoveryCodes(env);
      await audit(env, 'enroll_verify', true);
      return json(
        { ok: true, recoveryCodes },
        { surface: 'auth', headers: { 'Set-Cookie': await createSession(env, 'passkey') } },
      );
    }

    case '/api/auth/login/options': {
      if ((await credentialCount(env)) === 0) return error(409, 'not_enrolled', 'auth', 'Aún no hay passkeys registradas.');
      const { rpID } = rp(request);
      const options = await generateAuthenticationOptions({ rpID, userVerification: 'required', allowCredentials: [] });
      return json({ ok: true, options, challengeId: await saveChallenge(env, 'login', options.challenge) }, { surface: 'auth' });
    }

    case '/api/auth/login/verify': {
      const body = await readJson<{ challengeId?: unknown; response?: AuthenticationResponseJSON }>(request);
      const challenge = await takeChallenge(env, body?.challengeId, 'login');
      const credentialId = body?.response?.id;
      const row =
        challenge && typeof credentialId === 'string'
          ? await env.DB.prepare('SELECT id, public_key, counter, transports FROM passkey_credential WHERE id = ?')
              .bind(credentialId)
              .first<{ id: string; public_key: string; counter: number; transports: string | null }>()
          : null;
      if (!challenge || !row || !body?.response) {
        await recordFailure(request, env);
        await audit(env, 'login', false, 'unknown_credential_or_challenge');
        return error(401, 'login_failed', 'auth', 'No se pudo iniciar sesión.');
      }
      const { rpID, origin } = rp(request);
      let verified = false;
      let newCounter = row.counter;
      try {
        const result = await verifyAuthenticationResponse({
          response: body.response,
          expectedChallenge: challenge,
          expectedOrigin: origin,
          expectedRPID: rpID,
          requireUserVerification: true,
          credential: {
            id: row.id,
            publicKey: fromBase64url(row.public_key),
            counter: row.counter,
            transports: row.transports ? JSON.parse(row.transports) : undefined,
          },
        });
        verified = result.verified;
        newCounter = result.authenticationInfo.newCounter;
      } catch {
        verified = false;
      }
      if (!verified) {
        await recordFailure(request, env);
        await audit(env, 'login', false, 'verification_failed');
        return error(401, 'login_failed', 'auth', 'No se pudo iniciar sesión.');
      }
      await env.DB.prepare('UPDATE passkey_credential SET counter = ?, last_used_at = ? WHERE id = ?')
        .bind(newCounter, new Date().toISOString(), row.id)
        .run();
      await audit(env, 'login', true);
      return json({ ok: true }, { surface: 'auth', headers: { 'Set-Cookie': await createSession(env, 'passkey') } });
    }

    case '/api/auth/recover': {
      const body = await readJson<{ code?: unknown }>(request);
      const code = typeof body?.code === 'string' ? normalizeCode(body.code) : '';
      const hash = await sha256(code);
      const row = code
        ? await env.DB.prepare('SELECT code_hash FROM recovery_code WHERE code_hash = ? AND used_at IS NULL').bind(hash).first()
        : null;
      if (!row) {
        await recordFailure(request, env);
        await audit(env, 'recover', false);
        return error(401, 'recovery_failed', 'auth', 'Código de recuperación no válido o ya usado.');
      }
      await env.DB.prepare('UPDATE recovery_code SET used_at = ? WHERE code_hash = ?').bind(new Date().toISOString(), hash).run();
      await audit(env, 'recover', true);
      return json({ ok: true }, { surface: 'auth', headers: { 'Set-Cookie': await createSession(env, 'recovery') } });
    }

    case '/api/auth/passkey/add/options': {
      if (!(await getSession(request, env))) return error(401, 'unauthenticated', 'auth', 'Inicia sesión primero.');
      return json({ ok: true, ...(await registrationOptions(request, env, 'add')) }, { surface: 'auth' });
    }

    case '/api/auth/passkey/add/verify': {
      if (!(await getSession(request, env))) return error(401, 'unauthenticated', 'auth', 'Inicia sesión primero.');
      const body = await readJson<{ challengeId?: unknown; response?: RegistrationResponseJSON }>(request);
      const challenge = await takeChallenge(env, body?.challengeId, 'add');
      let ok = false;
      if (challenge && body?.response) {
        try {
          ok = await storeCredential(request, env, challenge, body.response);
        } catch {
          ok = false;
        }
      }
      await audit(env, 'passkey_add', ok);
      return ok ? json({ ok: true }, { surface: 'auth' }) : error(400, 'verification_failed', 'auth', 'No se pudo registrar la passkey.');
    }

    case '/api/auth/logout': {
      await destroySession(request, env);
      await audit(env, 'logout', true);
      return json({ ok: true }, { surface: 'auth', headers: { 'Set-Cookie': clearedSessionCookie() } });
    }
  }
  return error(404, 'not_found', 'auth', 'Ruta no encontrada.');
}
