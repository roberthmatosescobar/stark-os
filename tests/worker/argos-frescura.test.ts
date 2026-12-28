// ARGOS 0.70 · Vigencia de los datos. Datos sintéticos; los RUC son los emisores de CAENE que ya están en el código.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer, TEST_ARGOS_MAIL_TOKEN, TEST_ARGOS_BOT_TOKEN } from '../server.mjs';
import { comprobanteDeAdjunto } from '../../worker/argos-frescura';

describe('Comprobante desde el nombre del adjunto (puro)', () => {
  it('reconoce los PDF/XML de SUNAT de los emisores de CAENE y nada más', () => {
    expect(comprobanteDeAdjunto('PDF-DOC-E001-32420607075272.pdf')).toBe('CC-E001-324');
    expect(comprobanteDeAdjunto('FACTURAE001-3520609081229.xml')).toBe('CEE-E001-35');
    expect(comprobanteDeAdjunto('FACTURAE001-3510000000001.pdf')).toBeNull(); // otro RUC: factura recibida
    expect(comprobanteDeAdjunto('propuesta.pdf')).toBeNull();
  });
});

let server: any;
let cookie = '';
const mail = (body: unknown) =>
  fetch(server.url + '/api/argos-mail/mensaje', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TEST_ARGOS_MAIL_TOKEN}` }, body: JSON.stringify(body) }).then((r) => r.json());
const priv = (ruta: string, init: RequestInit = {}) =>
  fetch(server.url + ruta, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie, ...(init.headers ?? {}) } }).then((r) => r.json() as Promise<any>);
const delBot = () => server.ediciones.telegram.filter((m: any) => m.url.includes(TEST_ARGOS_BOT_TOKEN) && /no est(á|án) en ARGOS/.test(m.cuerpo?.text ?? ''));
const cron = () => fetch(`${server.url}/__scheduled?cron=${encodeURIComponent('*/30 * * * *')}`);
const hace = (d: number) => new Date(Date.now() - d * 864e5).toISOString();
const sha = (n: number) => n.toString(16).padStart(64, 'a');

beforeAll(async () => {
  server = await startServer(8937);
  cookie = server.crearSesion();
  await priv('/api/private/argos/importar', {
    method: 'POST',
    body: JSON.stringify({ filas: [{ empresa: 'CC', documento: 'CC-E001-1', tipo: 'FE', fecha: hace(5).slice(0, 10), ruc: '20000000001', cliente: 'Empresa Sintética S.A.', grupo: 'G1', clase: 'organizacion', moneda: 'PEN', total: '1180', igv: '180' }] }),
  });
  const base = { buzon: 'socio.uno@caene.org.pe', responsable: 'Socio Uno', carpeta: 'INBOX', direccion: 'entrante', de_correo: 'avisos@sunat.test', para: ['socio.uno@caene.org.pe'], etiquetas: ['factura'] };
  const adj = (nombre: string, n: number) => [{ nombre, bytes: 2000, mime: 'application/pdf', sha: sha(n) }];
  await mail({ ...base, uid: 1, message_id: '<f1@sunat.test>', fecha: hace(5), asunto: 'ASUNTO-PRIVADO 1', adjuntos: adj('PDF-DOC-E001-120607075272.pdf', 1) }); // ya está en ARGOS
  await mail({ ...base, uid: 2, message_id: '<f2@sunat.test>', fecha: hace(2), asunto: 'ASUNTO-PRIVADO 2', adjuntos: adj('PDF-DOC-E001-220607075272.pdf', 2) }); // falta
  await mail({ ...base, uid: 3, message_id: '<f3@sunat.test>', fecha: hace(1), asunto: 'ASUNTO-PRIVADO 3', adjuntos: adj('FACTURAE001-3510000000001.pdf', 3) }); // recibida
}, 120_000);
afterAll(() => server?.stop());

describe('Vigencia de ARGOS', () => {
  it('el resumen dice la última factura y lo que llegó al correo y falta, sin asuntos', async () => {
    const r = await priv('/api/private/argos');
    expect(r.frescura.ultima.id).toBe('CC-E001-1');
    expect(r.frescura.sin_importar.map((x: any) => x.id)).toEqual(['CC-E001-2']);
    expect(JSON.stringify(r.frescura)).not.toContain('ASUNTO-PRIVADO');
  });
  it('el bot avisa una sola vez por factura faltante', { timeout: 60_000 }, async () => {
    await cron();
    for (let i = 0; i < 60 && !delBot().length; i++) await new Promise((r) => setTimeout(r, 300));
    expect(delBot()).toHaveLength(1);
    expect(delBot()[0].cuerpo.text).toContain('CC-E001-2');
    await cron();
    await new Promise((r) => setTimeout(r, 4000));
    expect(delBot()).toHaveLength(1);
  });
});
