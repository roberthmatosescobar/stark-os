// STARK OS 0.61 · Simulador de preguntas difíciles. Datos sintéticos; Gemini simulado por prefijo.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { elegir, validarEvaluacion } from '../../worker/simulador';

describe('simulador (pura)', () => {
  it('valida la evaluación: cinco criterios enteros de 1 a 4', () => {
    const ev = validarEvaluacion({ puntajes: { directo: 4, evidencia: 3, limites: 2, claridad: 1, mensaje: 4 }, comentario: 'c', mejor: 'm', seguimiento: 's' });
    expect(ev!.total).toBe(2.8);
    expect(validarEvaluacion({ puntajes: { directo: 5, evidencia: 3, limites: 2, claridad: 1, mensaje: 4 } })).toBeNull();
    expect(validarEvaluacion({ puntajes: { directo: 4, evidencia: 3, limites: 2, claridad: 1 } })).toBeNull();
    expect(validarEvaluacion({ puntajes: { directo: 2.5, evidencia: 3, limites: 2, claridad: 1, mensaje: 4 } })).toBeNull();
  });
  it('elige primero las débiles, luego las nuevas', () => {
    const p = (id: number, veces: number, promedio: number | null) => ({ id, charla_id: 1, texto: '', origen: 'propia', tipo: null, veces, promedio });
    const ids = elegir([p(1, 2, 3.5), p(2, 1, 1.8), p(3, 0, null), p(4, 1, 2.2), p(5, 0, null), p(6, 3, 3.9)], 4, () => 0.5);
    expect(ids.slice(0, 2)).toEqual([2, 4]);
    expect(ids.slice(2).sort()).toEqual([3, 5]);
  });
});

describe('API del simulador', () => {
  let server: any;
  let cookie = '';
  const llamar = (ruta: string, metodo = 'GET', cuerpo?: unknown) =>
    fetch(server.url + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) }).then(async (r) => ({
      status: r.status,
      body: (await r.json().catch(() => ({}))) as any,
    }));
  beforeAll(async () => {
    server = await startServer(8915);
    cookie = server.crearSesion();
  }, 120_000);
  afterAll(() => server?.stop());

  it('sin sesión no se ve nada', async () => {
    expect((await fetch(server.url + '/api/private/simulador')).status).toBe(401);
  });

  it('charla, banco (JARVIS, radar y propias), sesión, evaluación y progreso', async () => {
    let r = await llamar('/api/private/simulador');
    expect(r.body.activa).toBeNull();
    expect((await llamar('/api/private/simulador/charla', 'POST', { titulo: 'x' })).status).toBe(400);
    r = await llamar('/api/private/simulador/charla', 'POST', { titulo: 'Charla sintética', publico: 'Gerentes de prueba', mensaje: 'La IA rinde cuando se mide con un caso real.' });
    expect(r.status).toBe(201);
    const c = r.body.activa;
    expect((await llamar('/api/private/simulador/sesion', 'POST', { charla_id: c.id })).status).toBe(400); // banco vacío
    r = await llamar(`/api/private/simulador/charla/${c.id}/generar`, 'POST', {});
    expect(r.body.agregadas).toBe(2); // descarta la corta y la repetida
    server.sql("INSERT INTO rq_pregunta (texto, fuente, tema, veces, estado, creado, actualizado) VALUES ('¿Cómo empiezo con IA en una organización de prueba?', 'manual', 'Inicio', 1, 'abierta', '2030-01-01', '2030-01-01')");
    r = await llamar(`/api/private/simulador/charla/${c.id}/radar`, 'POST', {});
    expect(r.body.agregadas).toBe(1);
    expect((await llamar(`/api/private/simulador/charla/${c.id}/radar`, 'POST', {})).body.agregadas).toBe(0); // no duplica
    r = await llamar(`/api/private/simulador/charla/${c.id}/preguntas`, 'POST', { texto: '¿Esto reemplaza a mi equipo de prueba?' });
    expect(r.body.banco).toHaveLength(4);
    expect(r.body.banco.map((p: any) => p.origen).sort()).toEqual(['jarvis', 'jarvis', 'propia', 'radar']);

    r = await llamar('/api/private/simulador/sesion', 'POST', { charla_id: c.id });
    expect(r.status).toBe(201);
    const s = r.body.sesion;
    expect(s.preguntas).toHaveLength(4);
    const p0 = s.preguntas[0];
    expect((await llamar(`/api/private/simulador/sesion/${s.id}/respuesta`, 'POST', { pregunta_id: p0.id, texto: 'corta' })).status).toBe(400);
    expect((await llamar(`/api/private/simulador/sesion/${s.id}/respuesta`, 'POST', { pregunta_id: 99999, texto: 'Una respuesta suficientemente larga.' })).status).toBe(400);
    r = await llamar(`/api/private/simulador/sesion/${s.id}/respuesta`, 'POST', { pregunta_id: p0.id, texto: 'Depende del proceso; empezamos por uno y lo medimos antes y después.', modo: 'voz', segundos: 42 });
    expect(r.status).toBe(201);
    expect(r.body.evaluacion.total).toBe(2.8);
    expect(r.body.evaluacion.mejor).toContain('[dato a completar]');
    expect(r.body.sesion.respuestas).toHaveLength(1);
    expect((await llamar(`/api/private/simulador/sesion/${s.id}/respuesta`, 'POST', { pregunta_id: p0.id, texto: 'Otra vez la misma pregunta, no vale.' })).status).toBe(400);
    const prompt = server.ediciones.gemini.at(-1).cuerpo.contents[0].parts[0].text as string;
    expect(prompt).toContain('[dato a completar]');
    expect(prompt).toContain('42 s');

    r = await llamar(`/api/private/simulador/sesion/${s.id}/terminar`, 'POST', {});
    expect(r.body.sesion.promedio).toBe(2.8);
    expect(r.body.progreso).toHaveLength(1);
    expect(r.body.progreso[0].criterios).toMatchObject({ directo: 3, evidencia: 2, limites: 4 });
    expect(r.body.banco.find((p: any) => p.id === p0.id)).toMatchObject({ veces: 1, promedio: 2.8 });
    expect((await llamar(`/api/private/simulador/sesion/${s.id}/respuesta`, 'POST', { pregunta_id: s.preguntas[1].id, texto: 'Después de terminar no se acepta.' })).status).toBe(400);
  });
});
