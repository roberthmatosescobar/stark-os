// ARGOS 0.38 · Los PDF van a almacenes D1 aparte (la base principal tiene tope de 500 MB). Datos sintéticos.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
// @ts-expect-error módulo JS de pruebas
import { startServer, TEST_ARGOS_MAIL_TOKEN } from '../server.mjs';

let server: any;
let cookie = '';
const huella = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

beforeAll(async () => {
  server = await startServer(8879);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('Almacenes de PDF', () => {
  it('un PDF nuevo se guarda en un almacén (no en la base principal) y se sirve igual, también de más de un trozo', async () => {
    for (const largo of [40, 3_200_000]) {
      const b = new Uint8Array(largo).fill(65);
      b.set(new TextEncoder().encode('%PDF-1.4 '), 0);
      const sha = huella(b);
      const r = await fetch(`${server.url}/api/argos-mail/archivo/${sha}`, { method: 'PUT', body: b, headers: { Authorization: `Bearer ${TEST_ARGOS_MAIL_TOKEN}`, 'Content-Type': 'application/pdf', 'X-Nombre': 'sintetico.pdf' } });
      expect(r.status).toBe(200);
      const fila = server.sql(`SELECT almacen, partes, completo FROM ar_archivo WHERE sha = '${sha}'`)[0];
      expect(fila.completo).toBe(1);
      expect(fila.almacen).toBeGreaterThanOrEqual(1);
      expect(Number(server.sql(`SELECT COUNT(*) n FROM ar_archivo_parte WHERE sha = '${sha}'`)[0].n)).toBe(0);
      const v = await fetch(`${server.url}/api/private/argos/archivo/${sha}`, { headers: { Cookie: cookie } });
      expect(huella(new Uint8Array(await v.arrayBuffer()))).toBe(sha);
    }
  }, 60_000);

  it('los PDF que estaban en la base principal se mueven solos (cada minuto) y se siguen viendo', async () => {
    const b = new TextEncoder().encode('%PDF-1.4 archivo antiguo sintetico %%EOF');
    const sha = huella(b);
    const hex = Buffer.from(b).toString('hex');
    server.sql(`INSERT INTO ar_archivo (sha, nombre, mime, bytes, partes, completo, origen, creado) VALUES ('${sha}', 'antiguo.pdf', 'application/pdf', ${b.length}, 1, 1, 'paquete', '2026-12-01T00:00:00Z')`);
    server.sql(`INSERT INTO ar_archivo_parte (sha, n, datos) VALUES ('${sha}', 0, X'${hex}')`);
    let v = await fetch(`${server.url}/api/private/argos/archivo/${sha}`, { headers: { Cookie: cookie } });
    expect(huella(new Uint8Array(await v.arrayBuffer()))).toBe(sha); // antes de moverlo, se ve desde la base principal
    await fetch(`${server.url}/__scheduled?cron=${encodeURIComponent('* * * * *')}`);
    await expect.poll(() => server.sql(`SELECT almacen FROM ar_archivo WHERE sha = '${sha}'`)[0].almacen, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
    expect(Number(server.sql(`SELECT COUNT(*) n FROM ar_archivo_parte WHERE sha = '${sha}'`)[0].n)).toBe(0);
    v = await fetch(`${server.url}/api/private/argos/archivo/${sha}`, { headers: { Cookie: cookie } });
    expect(huella(new Uint8Array(await v.arrayBuffer()))).toBe(sha);
  }, 60_000);
});
