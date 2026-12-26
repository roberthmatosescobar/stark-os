// STARK OS 0.55 · Captura rápida, cierre del día y bitácora. Datos sintéticos; Gemini simulado por prefijo.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { cuandoIso, proponerSinIA, validarPropuestas } from '../../worker/captura';

let server: any;
let cookie = '';
const llamar = (ruta: string, init: RequestInit = {}) =>
  fetch(server.url + ruta, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie, ...(init.headers ?? {}) } }).then(async (r) => ({
    status: r.status,
    body: (await r.json().catch(() => ({}))) as any,
  }));
const enviar = (ruta: string, cuerpo: unknown, metodo = 'POST') => llamar(ruta, { method: metodo, body: JSON.stringify(cuerpo) });

beforeAll(async () => {
  server = await startServer(8903);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('reglas', () => {
  it('propuesta sin IA', () => {
    expect(proponerSinIA('Terminé el informe de prueba').tipo).toBe('logro');
    expect(proponerSinIA('¿Cómo mido el retorno de la IA?').tipo).toBe('pregunta');
    expect(proponerSinIA('Idea: charla de prueba')).toMatchObject({ tipo: 'idea', titulo: 'charla de prueba' });
    expect(proponerSinIA('Revisar el contrato de prueba').tipo).toBe('pendiente');
  });
  it('valida lo que propone la IA', () => {
    const p = validarPropuestas({ items: [{ tipo: 'logro', titulo: ' A ', frente: 'red', cuando: '2030-01-01T09:00' }, { tipo: 'x', titulo: 'B' }, { tipo: 'pendiente', titulo: '' }] });
    expect(p).toEqual([{ tipo: 'logro', titulo: 'A', frente: 'red', cuando: null }]);
  });
  it('hora de Lima a ISO', () => {
    expect(cuandoIso('2030-01-07T10:00')).toBe('2030-01-07T15:00:00.000Z');
    expect(cuandoIso('mañana')).toBeNull();
  });
});

describe('API', () => {
  it('sin sesión no responde', async () => {
    expect((await fetch(`${server.url}/api/private/captura`)).status).toBe(401);
  });

  it('captura: JARVIS propone y queda en la bandeja; confirmar crea el pendiente en ARC', async () => {
    expect((await enviar('/api/private/captura', { texto: ' ' })).status).toBe(400);
    const r = await enviar('/api/private/captura', { texto: 'el lunes a las 10 llamar al gremio de prueba' });
    expect(r.body.entrada).toMatchObject({ tipo: 'pendiente', titulo: 'Llamar al gremio de prueba', frente: 'red', cuando: '2030-01-07T10:00' });
    expect(r.body.pendientes).toHaveLength(1);
    const c = await enviar(`/api/private/captura/${r.body.entrada.id}/confirmar`, {});
    expect(c.body.destino).toMatch(/^arc:/);
    expect(c.body.pendientes).toHaveLength(0);
    const arc = await llamar('/api/private/avisos?origen=arc');
    expect(JSON.stringify(arc.body)).toContain('Llamar al gremio de prueba');
  });

  it('cierre: propone logros y pendientes válidos; un logro sin frente no se confirma', async () => {
    expect((await enviar('/api/private/cierre', { texto: 'hoy' })).status).toBe(400);
    const r = await enviar('/api/private/cierre', { texto: 'Hoy di una clase de prueba. Mañana envío el resumen de prueba.' });
    expect(r.body.nuevas).toHaveLength(2);
    const logro = r.body.pendientes.find((p: any) => p.tipo === 'logro');
    expect(logro).toMatchObject({ titulo: 'Di una clase de prueba', frente: 'escenario', origen: 'cierre' });
    expect((await enviar(`/api/private/captura/${logro.id}/confirmar`, { frente: null })).status).toBe(400);
    const ok = await enviar(`/api/private/captura/${logro.id}/confirmar`, { prueba: 'https://ejemplo.test/foto' });
    expect(ok.body.destino).toMatch(/^logro:/);
    const pend = r.body.pendientes.find((p: any) => p.tipo === 'pendiente');
    const d = await enviar(`/api/private/captura/${pend.id}/descartar`, {});
    expect(d.body.pendientes).toHaveLength(0);
  });

  it('bitácora: lista por mes, agrega a mano y borra', async () => {
    let b = await llamar('/api/private/bitacora');
    expect(b.body.logros).toHaveLength(1);
    expect(b.body.logros[0]).toMatchObject({ frente: 'escenario', prueba: 'https://ejemplo.test/foto' });
    expect((await enviar('/api/private/bitacora', { titulo: 'Logro de prueba' })).status).toBe(400);
    b = await enviar('/api/private/bitacora', { titulo: 'Logro de prueba', frente: 'presencia' });
    expect(b.body.logros).toHaveLength(2);
    const id = b.body.logros.find((l: any) => l.titulo === 'Logro de prueba').id;
    b = await llamar(`/api/private/bitacora/${id}`, { method: 'DELETE' });
    expect(b.body.logros).toHaveLength(1);
  });

  it('una idea confirmada va al banco de ideas; una pregunta queda guardada', async () => {
    const r = await enviar('/api/private/captura', { texto: 'charla sobre IA de prueba' });
    const c = await enviar(`/api/private/captura/${r.body.entrada.id}/confirmar`, { tipo: 'idea', titulo: 'Charla de prueba' });
    expect(c.body.destino).toMatch(/^idea/);
    const ideas = await llamar('/api/private/ideas');
    expect(JSON.stringify(ideas.body)).toContain('Charla de prueba');
    const q = await enviar('/api/private/captura', { texto: '¿cómo empiezo con IA?' });
    const cq = await enviar(`/api/private/captura/${q.body.entrada.id}/confirmar`, { tipo: 'pregunta', titulo: '¿Cómo empiezo con IA?' });
    expect(cq.body.preguntas[0].titulo).toBe('¿Cómo empiezo con IA?');
  });
});

describe('bot de EXPO', () => {
  it('un texto libre o /captura va a la bandeja; otro comando no', async () => {
    const { procesarExpo } = await import('../../worker/expo-bot');
    const capturados: string[] = [];
    const acciones: any = { capturar: async (t: string) => (capturados.push(t), 'ok'), semana: async () => '', comentar: async () => '' };
    const env: any = { TELEGRAM_CHAT_ID: '1' };
    const msg = (text: string) => ({ message: { chat: { type: 'private', id: 1 }, text } });
    await procesarExpo(env, msg('Llamar al gremio de prueba'), acciones);
    await procesarExpo(env, msg('/captura idea de prueba'), acciones);
    await procesarExpo(env, msg('/otro'), acciones);
    await procesarExpo(env, { message: { chat: { type: 'private', id: 2 }, text: 'ajeno' } }, acciones);
    expect(capturados).toEqual(['Llamar al gremio de prueba', 'idea de prueba']);
  });
});
