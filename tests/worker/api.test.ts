// Pruebas de la API contra un Worker local real (wrangler dev + D1 local temporal).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';

let server: { url: string; stop: () => void };
const json = (body: unknown, origin?: string) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) },
  body: JSON.stringify(body),
});

beforeAll(async () => {
  server = await startServer(8791);
}, 120_000);
afterAll(() => server?.stop());

describe('superficie pública', () => {
  it('responde sin sesión y declara caché pública y noindex', async () => {
    const res = await fetch(`${server.url}/api/public/fixture`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('public');
    expect(res.headers.get('x-robots-tag')).toContain('noindex');
    const data = await res.json();
    expect(data.fixture).toBe(true);
    expect(JSON.stringify(data)).not.toContain('FIXTURE-PRIVADO');
  });
});

describe('superficie privada', () => {
  for (const path of ['/api/private/whoami', '/api/private/fixture']) {
    it(`${path} niega el acceso sin sesión, sin datos y sin caché`, async () => {
      const res = await fetch(server.url + path);
      expect(res.status).toBe(401);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(await res.text()).not.toContain('FIXTURE-PRIVADO');
    });
  }

  it('rechaza una cookie de sesión inventada', async () => {
    const res = await fetch(`${server.url}/api/private/fixture`, {
      headers: { Cookie: '__Host-stark_sid=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' },
    });
    expect(res.status).toBe(401);
  });
});

describe('autenticación', () => {
  it('informa el estado sin sesión y con alta abierta', async () => {
    const res = await fetch(`${server.url}/api/auth/state`);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toMatchObject({ authenticated: false, enrolled: false, enrollmentOpen: true });
  });

  it('rechaza peticiones sin Origin o de otro origen', async () => {
    expect((await fetch(`${server.url}/api/auth/login/options`, json({}))).status).toBe(403);
    expect((await fetch(`${server.url}/api/auth/login/options`, json({}, 'https://atacante.example'))).status).toBe(403);
  });

  it('rechaza un código de alta incorrecto', async () => {
    const res = await fetch(`${server.url}/api/auth/enroll/options`, json({ code: 'codigo-incorrecto-123' }, server.url));
    expect(res.status).toBe(403);
  });

  it('rechaza un código de recuperación inexistente', async () => {
    const res = await fetch(`${server.url}/api/auth/recover`, json({ code: 'ABCD-EFGH-JKMN-PQRS' }, server.url));
    expect(res.status).toBe(401);
  });

  it('rechaza un desafío inventado', async () => {
    const res = await fetch(`${server.url}/api/auth/enroll/verify`, json({ challengeId: 'inventado', response: {} }, server.url));
    expect(res.status).toBe(400);
  });

  it('bloquea tras 10 intentos fallidos (se ejecuta al final)', async () => {
    let last = 0;
    for (let i = 0; i < 12; i++) {
      last = (await fetch(`${server.url}/api/auth/enroll/options`, json({ code: `malo-${i}-xxxxxxxx` }, server.url))).status;
    }
    expect(last).toBe(429);
  });
});
