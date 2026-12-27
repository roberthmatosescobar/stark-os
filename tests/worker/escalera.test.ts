// STARK OS 0.63 · Escalera de la IA. Contenido sintético: el real vive en la base privada.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { validarContenido } from '../../worker/escalera';
import { diagnosticar, type Respuesta } from '../../src/lib/escalera-calculo';

const crudo = JSON.parse(readFileSync(new URL('../fixtures/escalera-sintetica.json', import.meta.url), 'utf8'));
const todas = (v: Respuesta) => Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`q${i + 1}`, v])) as Record<string, Respuesta>;

describe('escalera (pura)', () => {
  const c = validarContenido(crudo)!;
  it('valida el contenido y rechaza lo incompleto', () => {
    expect(c.peldanos.map((p) => p.n)).toEqual([1, 2, 3, 4]);
    expect(validarContenido({ ...crudo, preguntas: crudo.preguntas.slice(1) })).toBeNull();
    expect(validarContenido({ ...crudo, barandas: [crudo.barandas[1], crudo.barandas[0]] })).toBeNull();
    expect(validarContenido({ ...crudo, pasos: { ...crudo.pasos, B: [] } })).toBeNull();
  });
  it('sin todas las respuestas no hay resultado', () => {
    const r = todas('si');
    delete r.q12;
    expect(diagnosticar(c, r)).toBeNull();
  });
  it('se sube solo con evidencia: «en parte» no cuenta y los peldaños son consecutivos', () => {
    expect(diagnosticar(c, todas('no'))!.peldano).toBe(0);
    expect(diagnosticar(c, todas('si'))!.peldano).toBe(4);
    expect(diagnosticar(c, { ...todas('si'), q3: 'parte' })!.peldano).toBe(1);
    expect(diagnosticar(c, { ...todas('no'), q1: 'si', q2: 'si', q5: 'si', q6: 'si' })!.peldano).toBe(1);
  });
  it('barandas, alerta y tres pasos', () => {
    const d = diagnosticar(c, { ...todas('si'), q5: 'no', q9: 'no', q10: 'no', q11: 'parte' })!;
    expect(d.peldano).toBe(2);
    expect(d.barandas).toEqual([
      { id: 'A', estado: 'falta' },
      { id: 'B', estado: 'parcial' },
    ]);
    expect(d.alerta).toContain('Baranda sintética A y Baranda sintética B');
    expect(d.pasos).toEqual(['Acción A a', 'Acción p3 a', 'Acción p3 b']);
    const ok = diagnosticar(c, { ...todas('no'), q1: 'si', q2: 'si', q9: 'si', q10: 'si', q11: 'si', q12: 'si' })!;
    expect(ok.alerta).toBeNull();
    expect(ok.pasos).toEqual(['Acción p2 a', 'Acción p2 b']);
  });
});

describe('API de la escalera', () => {
  let server: any;
  let cookie = '';
  const llamar = (metodo = 'GET', cuerpo?: unknown, origen = true) =>
    fetch(server.url + '/api/private/escalera', {
      method: metodo,
      headers: { 'Content-Type': 'application/json', Cookie: cookie, ...(origen ? { Origin: server.url } : {}) },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => ({}))) as any }));
  beforeAll(async () => {
    server = await startServer(8919);
    cookie = server.crearSesion();
  }, 120_000);
  afterAll(() => server?.stop());

  it('privada, vacía al inicio, guarda solo contenido válido', async () => {
    expect((await fetch(server.url + '/api/private/escalera')).status).toBe(401);
    expect((await llamar()).body.contenido).toBeNull();
    expect((await llamar('PUT', { ...crudo, version: '' })).status).toBe(400);
    expect((await llamar('PUT', crudo, false)).status).toBe(403);
    expect((await llamar('PUT', crudo)).status).toBe(200);
    const r = await llamar();
    expect(r.body.contenido.version).toBe('0.0-prueba');
    expect(r.body.contenido.preguntas).toHaveLength(12);
    expect((await llamar('POST', crudo)).status).toBe(405);
  });
});
