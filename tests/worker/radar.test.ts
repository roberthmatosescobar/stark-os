// STARK OS 0.58 · Radar de preguntas y control de calidad. Datos sintéticos; Gemini simulado por prefijo.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { agrupar, riesgoBorrador, validarEvaluacion } from '../../worker/radar';

describe('control de calidad (pura)', () => {
  it('evidencia y riesgo', () => {
    expect(riesgoBorrador('El 70 % de las empresas ya usa IA.')).toEqual(['Evidencia: hay cifras sin fuente. Di de dónde salen (informe, estudio o tu propio caso).']);
    expect(riesgoBorrador('Según el informe de prueba, el 70 % ya usa IA.')).toEqual([]);
    const r = riesgoBorrador('Escríbeme a prueba@ejemplo.test o al 987 654 321. RUC 20123456789. Costó S/ 500.\u200B');
    expect(r.some((x) => x.includes('caracteres invisibles'))).toBe(true);
    expect(r.some((x) => x.includes('RUC'))).toBe(true);
    expect(r.some((x) => x.includes('correo'))).toBe(true);
    expect(r.some((x) => x.includes('teléfono'))).toBe(true);
    expect(r.some((x) => x.includes('montos'))).toBe(true);
    expect(riesgoBorrador('Hablé con la Empresa Vetada ayer.', ['Empresa Vetada'])[0]).toContain('Empresa Vetada');
  });
  it('valida la revisión de JARVIS: solo criterios conocidos', () => {
    const e = validarEvaluacion({ criterios: [{ nombre: 'Gancho claro', ok: true, nota: 'a' }, { nombre: 'Una sola idea central', ok: false, nota: 'b' }, { nombre: 'Invita a conversar', ok: true, nota: 'c' }, { nombre: 'Otro', ok: true }], resumen: 'r' });
    expect(e!.criterios.map((c) => c.nombre)).toEqual(['Gancho claro', 'Una sola idea central', 'Invita a conversar']);
    expect(validarEvaluacion({ criterios: [{ nombre: 'Gancho claro', ok: true }] })).toBeNull();
  });
  it('agrupa por tema y ordena por veces', () => {
    const p = (id: number, tema: string | null, veces: number) => ({ id, texto: `P${id}`, fuente: 'manual', tema, veces, estado: 'abierta', idea_id: null, frente: null, creado: '' });
    const g = agrupar([p(1, 'A', 1), p(2, null, 5), p(3, 'B', 3), p(4, 'A', 4)]);
    expect(g.map((x) => [x.tema, x.veces])).toEqual([['A', 5], ['B', 3], ['Sin tema', 5]]);
    expect(g[0].preguntas.map((x) => x.id)).toEqual([4, 1]);
  });
});

describe('API', () => {
  let server: any;
  let cookie = '';
  const llamar = (ruta: string, init: RequestInit = {}) =>
    fetch(server.url + ruta, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie, ...(init.headers ?? {}) } }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => ({}))) as any }));
  const enviar = (ruta: string, b: unknown, metodo = 'POST') => llamar(ruta, { method: metodo, body: JSON.stringify(b) });
  beforeAll(async () => {
    server = await startServer(8909);
    cookie = server.crearSesion();
  }, 120_000);
  afterAll(() => server?.stop());

  it('radar: desde la bandeja, a mano, agrupar con JARVIS, repetir y llevar al banco de ideas', async () => {
    expect((await fetch(`${server.url}/api/private/radar`)).status).toBe(401);
    // 1: una pregunta confirmada en la bandeja llega al radar.
    const q = await enviar('/api/private/captura', { texto: '¿Cómo mido el retorno de la IA de prueba?' });
    await enviar(`/api/private/captura/${q.body.entrada.id}/confirmar`, { tipo: 'pregunta', titulo: '¿Cómo mido el retorno de la IA de prueba?' });
    // 2 y 3: a mano.
    expect((await enviar('/api/private/radar', { texto: 'hola' })).status).toBe(400);
    await enviar('/api/private/radar', { texto: '¿Cuánto cuesta un piloto de IA de prueba?' });
    let r = await enviar('/api/private/radar', { texto: '¿Por dónde empiezo con IA en mi empresa de prueba?' });
    expect(r.body.total).toBe(3);
    r = await enviar('/api/private/radar/agrupar', {});
    expect(r.body.agrupadas).toBe(3);
    expect(r.body.grupos.map((g: any) => g.tema)).toEqual(['Retorno de la IA', 'Primeros pasos']);
    await enviar('/api/private/radar/3/repetir', {});
    r = await enviar('/api/private/radar/3/repetir', {});
    expect(r.body.grupos[0].tema).toBe('Primeros pasos');
    r = await enviar('/api/private/radar/3/idea', {});
    expect(r.body.idea_id).toBeTruthy();
    expect(r.body.usadas[0]).toMatchObject({ id: 3, estado: 'en_idea' });
    expect((await enviar('/api/private/radar/3/idea', {})).status).toBe(400);
    const ideas = await llamar('/api/private/ideas');
    expect(JSON.stringify(ideas.body)).toContain('me la hicieron 3 veces');
  });

  it('calidad: nombres vetados en la pieza y revisión de JARVIS guardada', async () => {
    let r = await enviar('/api/private/radar/vetados', { vetados: ['Empresa Vetada de Prueba', ' ', 'Empresa Vetada de Prueba'] }, 'PUT');
    expect(r.body.vetados).toEqual(['Empresa Vetada de Prueba']);
    const hoy = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
    r = await enviar('/api/private/expo/pieza', { tipo: 'post', titulo: 'Pieza de calidad', fecha: hoy });
    const p = r.body.piezas.find((x: any) => x.titulo === 'Pieza de calidad');
    expect((await enviar(`/api/private/expo/pieza/${p.id}/calidad`, {})).status).toBe(400);
    server.sql(`UPDATE ex_pieza SET borrador = 'Ayer hablé con Empresa Vetada de Prueba. El 70 % de las empresas usa IA.' WHERE id = ${p.id}`);
    const estado = await llamar('/api/private/expo');
    const conAvisos = estado.body.piezas.find((x: any) => x.id === p.id);
    expect(conAvisos.calidad.some((c: string) => c.includes('Empresa Vetada de Prueba'))).toBe(true);
    expect(conAvisos.calidad.some((c: string) => c.startsWith('Evidencia'))).toBe(true);
    r = await enviar(`/api/private/expo/pieza/${p.id}/calidad`, {});
    expect(r.body.evaluacion.criterios.map((c: any) => c.nombre)).toEqual(['Gancho claro', 'Una sola idea central', 'Evidencia o experiencia propia', 'Opinión marcada como opinión']);
    expect(r.body.evaluacion.resumen).toBe('Buen gancho; falta evidencia.');
    const despues = await llamar('/api/private/expo');
    expect(JSON.parse(despues.body.piezas.find((x: any) => x.id === p.id).evaluacion).criterios).toHaveLength(4);
  });
});
