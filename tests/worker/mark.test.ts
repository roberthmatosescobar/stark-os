// STARK OS 0.54 · MARK: ajustes, series, sesión (marca «Ejercicio» en Tu mañana), peso, racha y récords. Datos sintéticos.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { limpiarSeries, rachaDias, records, rutinaValida } from '../../worker/mark';

let server: any;
let cookie = '';
const llamar = (ruta: string, init: RequestInit = {}) =>
  fetch(server.url + ruta, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie, ...(init.headers ?? {}) } }).then(async (r) => ({
    status: r.status,
    body: (await r.json().catch(() => ({}))) as any,
  }));
const enviar = (ruta: string, cuerpo: unknown, metodo = 'POST') => llamar(ruta, { method: metodo, body: JSON.stringify(cuerpo) });

beforeAll(async () => {
  server = await startServer(8901);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('cálculos', () => {
  it('rutina válida: siete días con nombre y título', () => {
    const dias = Array.from({ length: 7 }, (_, i) => ({ d: `Día ${i}`, t: 'Prueba' }));
    expect(rutinaValida({ dias })).toBe(true);
    expect(rutinaValida({ dias: dias.slice(1) })).toBe(false);
    expect(rutinaValida(null)).toBe(false);
  });
  it('limpia series: números simples, máximo 10', () => {
    expect(limpiarSeries([{ kg: '7,5', n: '12', ok: true }, { kg: 'x', n: '-3', ok: 'si' }])).toEqual([
      { kg: '7.5', n: '12', ok: true },
      { kg: '', n: '', ok: false },
    ]);
    expect(limpiarSeries(Array.from({ length: 11 }, () => ({})))).toBeNull();
  });
  it('racha y récords', () => {
    expect(rachaDias(['2027-01-03', '2027-01-04'], '2027-01-05')).toBe(2);
    const r = records([
      { ejercicio: 5, fecha: '2027-01-01', series: JSON.stringify([{ kg: '6', n: '12', ok: true }]) },
      { ejercicio: 5, fecha: '2027-01-03', series: JSON.stringify([{ kg: '8', n: '8', ok: true }, { kg: '10', n: '5', ok: false }]) },
    ]);
    expect(r[5]).toEqual({ kg: 8, n: 8, fecha: '2027-01-03' });
  });
});

describe('API de MARK', () => {
  it('sin sesión no responde', async () => {
    expect((await fetch(`${server.url}/api/private/mark`)).status).toBe(401);
  });

  it('estado inicial: sin rutina, ajustes por defecto', async () => {
    const r = await llamar('/api/private/mark');
    expect(r.status).toBe(200);
    expect(r.body.rutina).toBeNull();
    expect(r.body.ajustes).toMatchObject({ lugar: 'casa', series: 3 });
  });

  it('guarda ajustes con validación', async () => {
    expect((await enviar('/api/private/mark/ajustes', { lugar: 'luna' }, 'PUT')).status).toBe(400);
    expect((await enviar('/api/private/mark/ajustes', { series: 5 }, 'PUT')).status).toBe(400);
    expect((await enviar('/api/private/mark/ajustes', { lugar: 'sf', series: 4 }, 'PUT')).status).toBe(200);
    expect((await llamar('/api/private/mark')).body.ajustes).toMatchObject({ lugar: 'sf', series: 4 });
  });

  it('series: guarda, reemplaza y cuenta para la racha', async () => {
    const hoy = (await llamar('/api/private/mark')).body.hoy;
    expect((await enviar('/api/private/mark/series', { fecha: 'ayer', ejercicio: 1, series: [] }, 'PUT')).status).toBe(400);
    let r = await enviar('/api/private/mark/series', { fecha: hoy, ejercicio: 580, series: [{ kg: '', n: '10', ok: true }, { kg: '', n: '', ok: false }] }, 'PUT');
    expect(r.body.hechas).toBe(1);
    r = await enviar('/api/private/mark/series', { fecha: hoy, ejercicio: 580, series: [{ kg: '', n: '10', ok: true }, { kg: '', n: '9', ok: true }] }, 'PUT');
    expect(r.body.hechas).toBe(2);
    const e = (await llamar('/api/private/mark')).body;
    expect(e.log[hoy]['580']).toHaveLength(2);
    expect(e.racha).toBe(1);
  });

  it('terminar sesión marca «Ejercicio» en Tu mañana', async () => {
    const r = await enviar('/api/private/mark/sesion', { dia: 'Prueba', lugar: 'casa' });
    expect(r.body).toMatchObject({ ok: true, series: 2, paso_marcado: true });
    const ritmo = await llamar('/api/private/ritmo');
    expect(ritmo.body.rutina.hechos).toContain('ejercicio');
    expect((await llamar('/api/private/mark')).body.sesiones).toHaveLength(1);
  });

  it('peso con validación', async () => {
    expect((await enviar('/api/private/mark/peso', { kg: '5' })).status).toBe(400);
    expect((await enviar('/api/private/mark/peso', { kg: '70,4' })).status).toBe(200);
    expect((await llamar('/api/private/mark')).body.pesos.at(-1)[1]).toBe(70.4);
  });

  it('la Revisión semanal suma entrenos y series', async () => {
    const hoy = (await llamar('/api/private/mark')).body.hoy;
    const r = await llamar(`/api/private/revision?semana=${hoy}`);
    expect(r.body.productividad).toMatchObject({ entrenos: 1, series_entreno: 2 });
  });
});
