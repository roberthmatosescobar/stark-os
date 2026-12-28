// STARK OS 0.56 · Presupuesto de avisos y Brújula. Funciones puras y la revisión semanal con datos sintéticos.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { decidirEnvio, enSilencio, PRESUPUESTO_BASE } from '../../worker/seguimientos';
import { armarBrujula, frenteDeBloque } from '../../worker/brujula';

describe('presupuesto de avisos', () => {
  it('silencio de 0:00 a 7:00 y rangos que cruzan la medianoche', () => {
    expect(enSilencio(3 * 60, PRESUPUESTO_BASE)).toBe(true);
    expect(enSilencio(7 * 60, PRESUPUESTO_BASE)).toBe(false);
    const noche = { max: 8, silencioInicio: '23:00', silencioFin: '06:00' };
    expect(enSilencio(23 * 60 + 30, noche)).toBe(true);
    expect(enSilencio(5 * 60, noche)).toBe(true);
    expect(enSilencio(12 * 60, noche)).toBe(false);
    expect(enSilencio(3 * 60, { max: 8, silencioInicio: '00:00', silencioFin: '00:00' })).toBe(false);
  });
  it('los urgentes siempre salen; los demás respetan silencio y máximo', () => {
    expect(decidirEnvio('urgente', 3 * 60, 99, PRESUPUESTO_BASE)).toBe('enviar');
    expect(decidirEnvio('normal', 3 * 60, 0, PRESUPUESTO_BASE)).toBe('guardar');
    expect(decidirEnvio('normal', 12 * 60, 7, PRESUPUESTO_BASE)).toBe('enviar');
    expect(decidirEnvio('normal', 12 * 60, 8, PRESUPUESTO_BASE)).toBe('guardar');
  });
});

describe('Brújula', () => {
  it('frente de un bloque: pendiente, academia o tema de CAENE', () => {
    expect(frenteDeBloque({ frente: 'red', clase_id: null, tema: null })).toBe('red');
    expect(frenteDeBloque({ frente: null, clase_id: 'ia-01', tema: null })).toBe('competencia');
    expect(frenteDeBloque({ frente: null, clase_id: null, tema: 'ele' })).toBe('trayectoria');
    expect(frenteDeBloque({ frente: null, clase_id: null, tema: 'personal' })).toBeNull();
  });
  it('suma minutos y acciones; alerta frentes clave en cero e inglés bajo el plan', () => {
    const b = armarBrujula({
      bloques: [{ frente: 'prueba', clase_id: null, tema: null, m: 50 }, { frente: null, clase_id: null, tema: 'personal', m: 25 }],
      acciones: [{ frente: 'red', n: 2 }],
      ingles: { minutos: 60, plan: 120 },
    });
    expect(b.frentes.find((f) => f.id === 'competencia')!.minutos).toBe(60);
    expect(b.frentes.find((f) => f.id === 'prueba')!.minutos).toBe(50);
    expect(b.frentes.find((f) => f.id === 'red')!.acciones).toBe(2);
    expect(b.sin_frente_min).toBe(25);
    expect(b.alertas).toEqual(['Inglés por debajo del plan: 60 de 120 min.', 'Presencia quedó en cero esta semana.']);
  });
});

describe('API', () => {
  let server: any;
  let cookie = '';
  const llamar = (ruta: string, init: RequestInit = {}) =>
    fetch(server.url + ruta, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie, ...(init.headers ?? {}) } }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => ({}))) as any }));
  beforeAll(async () => {
    server = await startServer(8905);
    cookie = server.crearSesion();
  }, 120_000);
  afterAll(() => server?.stop());

  it('un pendiente con frente, completado, suma en la Brújula; los ajustes de avisos se validan', async () => {
    const c = await llamar('/api/private/avisos', { method: 'POST', body: JSON.stringify({ origen: 'arc', titulo: 'Pendiente de prueba', evento: null, frente: 'red' }) });
    expect(c.status).toBe(201);
    const id = c.body.aviso?.id ?? c.body.id;
    expect((await llamar(`/api/private/avisos/${id}`, { method: 'PATCH', body: JSON.stringify({ frente: 'otro' }) })).status).toBe(400);
    await llamar(`/api/private/avisos/${id}/accion`, { method: 'POST', body: JSON.stringify({ accion: 'hecho' }) });
    const hoy = new Date(server.ahora() - 5 * 3600e3).toISOString().slice(0, 10);
    const r = await llamar(`/api/private/revision?semana=${hoy}`);
    expect(r.body.brujula.frentes.find((f: any) => f.id === 'red').acciones).toBe(1);
    expect(Array.isArray(r.body.brujula.alertas)).toBe(true);
    expect((await llamar('/api/private/ritmo/ajustes', { method: 'PUT', body: JSON.stringify({ avisos: { max: 0 } }) })).status).toBe(400);
    const a = await llamar('/api/private/ritmo/ajustes', { method: 'PUT', body: JSON.stringify({ avisos: { max: 6, silencioInicio: '23:30', silencioFin: '06:30' } }) });
    expect(a.body.ajustes.avisos).toEqual({ max: 6, silencioInicio: '23:30', silencioFin: '06:30' });
  });
});
