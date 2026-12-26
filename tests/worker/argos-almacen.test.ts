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

  it('un PDF grande sube por trozos (cada pedido chico) y un correo con un PDF que no llegó aparece en «faltantes» hasta que llega', async () => {
    const b = new Uint8Array(3_000_000);
    for (let i = 0; i < b.length; i++) b[i] = (i * 31) & 255;
    b.set(new TextEncoder().encode('%PDF-1.4 '), 0);
    const sha = huella(b);
    const auth = { Authorization: `Bearer ${TEST_ARGOS_MAIL_TOKEN}` };
    const mensaje = () =>
      fetch(`${server.url}/api/argos-mail/mensaje`, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ buzon: 'socio.dos@caene.org.pe', carpeta: 'INBOX', uid: 77, message_id: '<g77@sintetica.test>', direccion: 'entrante', fecha: '2026-12-02T10:00:00Z', de_correo: 'x@sintetica.test', asunto: 'Estudio', adjuntos: [{ nombre: 'Estudio grande.pdf', bytes: b.length, sha }] }),
      }).then((r) => r.json() as any);
    expect((await mensaje()).adjuntos_faltantes).toEqual([sha]);
    const faltantes = async () => (await (await fetch(`${server.url}/api/argos-mail/faltantes`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ buzon: 'socio.dos@caene.org.pe' }) })).json()).correos;
    expect(await faltantes()).toEqual([{ carpeta: 'INBOX', uid: 77 }]);
    const T = 1_400_000;
    const total = Math.ceil(b.length / T);
    let ultimo: any = null;
    for (let n = 0; n < total; n++) {
      const r = await fetch(`${server.url}/api/argos-mail/archivo/${sha}/parte/${n}`, { method: 'PUT', body: b.subarray(n * T, (n + 1) * T), headers: { ...auth, 'X-Partes': String(total), 'X-Nombre': 'Estudio%20grande.pdf' } });
      ultimo = await r.json();
    }
    expect(ultimo).toMatchObject({ ok: true, completo: true, recibidos: total });
    expect(server.sql(`SELECT bytes, completo FROM ar_archivo WHERE sha = '${sha}'`)[0]).toEqual({ bytes: b.length, completo: 1 });
    const v = await fetch(`${server.url}/api/private/argos/archivo/${sha}`, { headers: { Cookie: cookie } });
    expect(huella(new Uint8Array(await v.arrayBuffer()))).toBe(sha);
    expect(await faltantes()).toEqual([]);
    // Descarga por trozos (respaldo de la laptop): cada trozo por separado y juntos dan el mismo archivo.
    const t0 = await fetch(`${server.url}/api/argos-mail/archivo/${sha}/parte/0`, { headers: auth });
    const partes = Number(t0.headers.get('X-Partes'));
    expect(partes).toBe(total);
    const trozos = [new Uint8Array(await t0.arrayBuffer())];
    for (let n = 1; n < partes; n++) trozos.push(new Uint8Array(await (await fetch(`${server.url}/api/argos-mail/archivo/${sha}/parte/${n}`, { headers: auth })).arrayBuffer()));
    const junto = new Uint8Array(trozos.reduce((t, x) => t + x.length, 0));
    trozos.reduce((o, x) => (junto.set(x, o), o + x.length), 0);
    expect(huella(junto)).toBe(sha);
    expect((await fetch(`${server.url}/api/argos-mail/archivo/${sha}/parte/${partes}`, { headers: auth })).status).toBe(404);
    expect((await mensaje()).adjuntos_faltantes).toEqual([]); // al volver a leerlo, ya no falta nada
    const bad = await fetch(`${server.url}/api/argos-mail/archivo/${sha}/parte/0`, { method: 'PUT', body: new Uint8Array(1_600_000), headers: { ...auth, 'X-Partes': '3' } });
    expect(bad.status).toBe(400); // un trozo de más de 1,5 MB no se acepta
  }, 60_000);
});
