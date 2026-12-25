// Respaldo cifrado de ARGOS y ARGOS en JARVIS. Datos 100 % sintéticos.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-expect-error módulo JS de pruebas
import { startServer, TEST_ARGOS_MAIL_TOKEN } from '../server.mjs';
// @ts-expect-error módulo JS del lector
import { cifrar, descifrar, hacerRespaldo, nuevaClave, restaurar, TABLAS, tocaRespaldo } from '../../herramientas/argos-mail/respaldo.mjs';
import { TABLAS_RESPALDO } from '../../worker/argos-mail';

describe('Cifrado del respaldo (puro)', () => {
  it('ida y vuelta; con otra clave o alterado no abre', () => {
    const k = nuevaClave();
    const c = cifrar(Buffer.from('dato sintético'), k);
    expect(c.subarray(0, 7).toString()).toBe('ARGOS1\n');
    expect(c.includes(Buffer.from('sintético'))).toBe(false);
    expect(descifrar(c, k).toString()).toBe('dato sintético');
    expect(() => descifrar(c, nuevaClave())).toThrow();
    const alterado = Buffer.from(c);
    alterado[alterado.length - 1] ^= 1;
    expect(() => descifrar(alterado, k)).toThrow();
    expect(() => cifrar(Buffer.from('x'), 'corta')).toThrow(/no es válida/);
  });
  it('el lector respalda exactamente las tablas que el servidor permite', () => {
    expect([...TABLAS].sort()).toEqual([...TABLAS_RESPALDO].sort());
  });
});

let server: any;
let cookie = '';
const priv = (ruta: string, init: RequestInit = {}) =>
  fetch(server.url + ruta, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie, ...(init.headers ?? {}) } }).then(async (r) => ({ status: r.status, body: (await r.json()) as any }));
const mail = (ruta: string, cuerpo: unknown, token = TEST_ARGOS_MAIL_TOKEN) =>
  fetch(server.url + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(cuerpo) }).then(async (r) => ({ status: r.status, body: (await r.json()) as any }));
const pdf = new TextEncoder().encode('%PDF-1.4 factura sintética %%EOF');
const sha = createHash('sha256').update(pdf).digest('hex');

beforeAll(async () => {
  server = await startServer(8878);
  cookie = server.crearSesion();
  const fila = (documento: string, fecha: string, total: string) => ({ empresa: 'CC', documento, tipo: 'FE', fecha, ruc: '20222222222', cliente: 'Minera Sintética Andina S.A.', grupo: 'GM', clase: 'organizacion', moneda: 'PEN', total, igv: String(Math.round(Number(total) * 0.18 / 1.18)) });
  await priv('/api/private/argos/importar', { method: 'POST', body: JSON.stringify({ filas: [fila('CC-E001-50', '2025-05-10', '23600'), fila('CC-E001-51', '2026-03-10', '11800')] }) });
  await fetch(`${server.url}/api/private/argos/archivo/${sha}`, { method: 'PUT', body: pdf, headers: { 'Content-Type': 'application/pdf', 'X-Nombre': 'CC-E001-50.pdf', Origin: server.url, Cookie: cookie } });
}, 120_000);
afterAll(() => server?.stop());

describe('Respaldo (API del lector)', () => {
  it('sin token no hay respaldo; solo tablas de ARGOS; por páginas; y el PDF se baja con el token', async () => {
    expect((await mail('/api/argos-mail/respaldo', { tabla: 'ar_comprobante' }, 'x'.repeat(48))).status).toBe(401);
    expect((await mail('/api/argos-mail/respaldo', { tabla: 'sesion' })).status).toBe(400);
    const p1 = (await mail('/api/argos-mail/respaldo', { tabla: 'ar_comprobante', limite: 1 })).body;
    expect(p1.filas).toHaveLength(1);
    expect(p1.siguiente).toBeTypeOf('number');
    const p2 = (await mail('/api/argos-mail/respaldo', { tabla: 'ar_comprobante', desde: p1.siguiente, limite: 1 })).body;
    expect(p2.filas[0].id).not.toBe(p1.filas[0].id);
    expect((await mail('/api/argos-mail/respaldo/archivos', {})).body.archivos.map((a: any) => a.sha)).toContain(sha);
    const r = await fetch(`${server.url}/api/argos-mail/archivo/${sha}`, { headers: { Authorization: `Bearer ${TEST_ARGOS_MAIL_TOKEN}` } });
    expect(Buffer.from(await r.arrayBuffer()).equals(Buffer.from(pdf))).toBe(true);
  });

  it('respaldo completo cifrado en la carpeta, incremental, y se restaura igual', async () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'argos-respaldo-'));
    const k = nuevaClave();
    const api = async (ruta: string, cuerpo: unknown) => (await mail(ruta, cuerpo)).body;
    const bajar = async (s: string) => Buffer.from(await (await fetch(`${server.url}/api/argos-mail/archivo/${s}`, { headers: { Authorization: `Bearer ${TEST_ARGOS_MAIL_TOKEN}` } })).arrayBuffer());
    expect(tocaRespaldo(carpeta)).toBe(true);
    // Un corte al bajar un PDF («terminated») no tumba el respaldo: guarda los datos, anota lo pendiente y la próxima lectura lo completa.
    const roto = await hacerRespaldo({ api, bajar: async () => { throw new TypeError('terminated'); }, carpeta, claveB64: k });
    expect(roto).toMatchObject({ pdf_nuevos: 0, pdf_pendientes: 1 });
    expect(readdirSync(carpeta).some((n) => n.startsWith('datos-'))).toBe(true);
    expect(tocaRespaldo(carpeta)).toBe(true);
    const r1 = await hacerRespaldo({ api, bajar, carpeta, claveB64: k });
    expect(r1.pdf_pendientes).toBe(0);
    expect(readdirSync(carpeta)).not.toContain('pendiente.txt');
    expect(r1.filas.ar_comprobante).toBe(2);
    expect(r1.pdf_nuevos).toBe(1);
    expect(tocaRespaldo(carpeta)).toBe(false);
    const archivo = readdirSync(carpeta).find((n) => n.startsWith('datos-'))!;
    expect(readFileSync(join(carpeta, archivo)).includes(Buffer.from('Minera Sintética'))).toBe(false); // cifrado de verdad
    expect((await hacerRespaldo({ api, bajar, carpeta, claveB64: k })).pdf_nuevos).toBe(0); // lo ya respaldado no se repite
    // Copias viejas: se quedan las últimas 8.
    for (let d = 1; d <= 9; d++) writeFileSync(join(carpeta, `datos-2020-01-0${d}.argos`), cifrar(Buffer.from('{}'), k));
    await hacerRespaldo({ api, bajar, carpeta, claveB64: k });
    expect(readdirSync(carpeta).filter((n) => n.startsWith('datos-'))).toHaveLength(8);
    const destino = mkdtempSync(join(tmpdir(), 'argos-restaurado-'));
    const res = restaurar({ carpeta, claveB64: k, destino });
    expect(res.pdf).toBe(1);
    expect(res.tablas.ar_comprobante).toBe(2);
    expect(readFileSync(join(destino, 'pdf', readdirSync(join(destino, 'pdf'))[0])).equals(Buffer.from(pdf))).toBe(true);
    expect(() => restaurar({ carpeta, claveB64: nuevaClave(), destino })).toThrow();
  });
});

describe('ARGOS en JARVIS', () => {
  const preguntar = async (pregunta: string) => (await priv('/api/private/jarvis/preguntar', { method: 'POST', body: JSON.stringify({ pregunta }) })).body;
  it('responde con los datos de ARGOS sin pasar por Gemini, con enlace a la ficha', async () => {
    const antes = server.ediciones.gemini.length;
    const r = await preguntar('¿Cuánto nos facturó Minera Sintética en 2025?');
    expect(r.motor).toBe('argos');
    expect(r.respuesta).toContain('Minera Sintética Andina S.A.');
    expect(r.respuesta).toContain('En 2025: S/ 20,000 sin IGV (1 facturas)');
    expect(r.respuesta).not.toMatch(/<\/?b>/);
    expect(r.enlaces[0]).toEqual({ texto: 'Abrir la ficha', url: '/argos?org=GM' });
    const c = await preguntar('¿Quién nos debe?');
    expect(c.motor).toBe('argos');
    expect(c.respuesta).toContain('Cobranza');
    expect(c.enlaces[0].url).toBe('/argos?vista=cobranza');
    expect((await preguntar('¿Quién está atrasado?')).motor).toBe('argos');
    expect(server.ediciones.gemini.length).toBe(antes); // nada de CAENE salió a la IA
  });
  it('las preguntas que no son de CAENE siguen con el JARVIS de siempre', async () => {
    const r = await preguntar('¿Qué pasó con OpenAI esta semana?');
    expect(r.motor).not.toBe('argos');
  });
});
