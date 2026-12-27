// STARK OS 0.68 · MARK M4.4: aviso diario de entrenamiento por ntfy. Rutina sintética.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { horaAvisoOk, textoAviso } from '../../worker/mark';

const dia = (t: string, suave = false) => ({ d: 'Día', t, c: suave ? '' : 'cal', e: '', sf: [[96, 3, '10', 60]], casa: suave ? null : [[580, 4, '8', 60], [96, 3, '10', 60]], ...(suave ? { suave: 1 } : {}) });
const rutina = { dias: [dia('Prueba A'), dia('Prueba B'), dia('Suave', true), dia('Prueba A'), dia('Prueba B'), dia('Suave', true), dia('Suave', true)] };

describe('textos del aviso', () => {
  it('título, ejercicios y series del día; día suave', () => {
    expect(textoAviso(rutina as any, 0, 'casa')).toEqual({ title: 'MARK · Hoy: Prueba A', message: '2 ejercicios · 7 series · con calentamiento y estiramiento.' });
    expect(textoAviso(rutina as any, 2, 'casa')!.message).toBe('Día suave · 1 ejercicios.');
    expect(textoAviso(rutina as any, 0, 'sf')!.message).toContain('1 ejercicios · 3 series');
  });
  it('horas válidas: de 4:00 a 23:30, en punto o y media', () => {
    expect(['07:00', '04:00', '12:30', '23:30'].every(horaAvisoOk)).toBe(true);
    expect(['7:00', '07:15', '24:00', '03:30', 7].some(horaAvisoOk)).toBe(false);
  });
});

let server: any;
let cookie = '';
const llamar = (ruta: string, init: RequestInit = {}) =>
  fetch(server.url + ruta, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie, ...(init.headers ?? {}) } }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => ({}))) as any }));

beforeAll(async () => {
  server = await startServer(8923);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('ajustes del aviso', () => {
  it('activado a las 7:00 por defecto; se apaga y cambia de hora', async () => {
    let r = await llamar('/api/private/mark');
    expect(r.body.ajustes).toMatchObject({ aviso: true, aviso_hora: '07:00' });
    expect((await llamar('/api/private/mark/ajustes', { method: 'PUT', body: JSON.stringify({ aviso_hora: '07:15' }) })).status).toBe(400);
    expect((await llamar('/api/private/mark/ajustes', { method: 'PUT', body: JSON.stringify({ aviso: 'no' }) })).status).toBe(400);
    await llamar('/api/private/mark/ajustes', { method: 'PUT', body: JSON.stringify({ aviso: false, aviso_hora: '06:30' }) });
    r = await llamar('/api/private/mark');
    expect(r.body.ajustes).toMatchObject({ aviso: false, aviso_hora: '06:30' });
  });

  // El cron solo avisa dentro de las 3 h siguientes a la hora elegida (4:00–23:30): se prueba si la hora de Lima lo permite.
  const lima = new Date(Date.now() - 5 * 3600e3);
  const min = lima.getUTCHours() * 60 + lima.getUTCMinutes();
  const hora = `${String(lima.getUTCHours()).padStart(2, '0')}:${lima.getUTCMinutes() >= 30 ? '30' : '00'}`;
  it.skipIf(!horaAvisoOk(hora) || min % 30 > 25)('un solo aviso al día, y ninguno si la sesión ya está terminada', async () => {
    server.sql(`INSERT INTO mk_ajuste (clave, valor, actualizado) VALUES ('rutina', '${JSON.stringify(rutina)}', '2027-01-01') ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor`);
    await llamar('/api/private/mark/ajustes', { method: 'PUT', body: JSON.stringify({ aviso: true, aviso_hora: hora }) });
    const cron = async () => {
      await fetch(`${server.url}/__scheduled?cron=${encodeURIComponent('*/30 * * * *')}`);
      await new Promise((res) => setTimeout(res, 2500));
    };
    const antes = server.ediciones.ntfy.length;
    await cron();
    await cron();
    const nuevos = server.ediciones.ntfy.slice(antes).filter((n: any) => String(n.title).startsWith('MARK · Hoy:'));
    expect(nuevos).toHaveLength(1);
    expect(nuevos[0].click).toContain('/explorar/mark');
  });
});
