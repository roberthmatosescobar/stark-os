// STARK OS 0.62 · Mapa de autoridad. Datos sintéticos.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { estadoDe, lunes } from '../../worker/mapa';

describe('mapa (pura)', () => {
  it('estado y lunes de la semana', () => {
    expect(estadoDe(null)).toBe('sin_medir');
    expect(estadoDe(0.2)).toBe('inicial');
    expect(estadoDe(0.5)).toBe('avanza');
    expect(estadoDe(1)).toBe('logrado');
    expect(lunes('2027-01-06')).toBe('2027-01-04'); // miércoles → lunes
    expect(lunes('2027-01-10')).toBe('2027-01-04'); // domingo → lunes anterior
    expect(lunes('2027-01-04')).toBe('2027-01-04');
  });
});

describe('API del mapa', () => {
  let server: any;
  let cookie = '';
  const llamar = (ruta: string, metodo = 'GET', cuerpo?: unknown) =>
    fetch(server.url + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) }).then(async (r) => ({
      status: r.status,
      body: (await r.json().catch(() => ({}))) as any,
    }));
  const dim = (b: any, id: string) => b.dimensiones.find((d: any) => d.id === id);
  beforeAll(async () => {
    server = await startServer(8917);
    cookie = server.crearSesion();
  }, 120_000);
  afterAll(() => server?.stop());

  it('sin sesión no se ve nada', async () => {
    expect((await fetch(server.url + '/api/private/mapa')).status).toBe(401);
  });

  it('siete dimensiones; sin datos quedan vacías o en cero, nunca estimadas', async () => {
    const r = await llamar('/api/private/mapa');
    expect(r.status).toBe(200);
    expect(r.body.dimensiones.map((d: any) => d.id)).toEqual(['competencia', 'prueba', 'pensamiento', 'presencia', 'escenario', 'validacion', 'integridad']);
    expect(dim(r.body, 'competencia')).toMatchObject({ progreso: null, estado: 'sin_medir' });
    expect(dim(r.body, 'competencia').nota).toContain('no registra');
    expect(dim(r.body, 'prueba')).toMatchObject({ progreso: 0, estado: 'inicial' });
    expect(dim(r.body, 'integridad').progreso).toBeNull();
    expect(r.body.tendencia).toHaveLength(1);
  });

  it('cuenta casos, charlas evaluadas, menciones e integridad con datos reales de la base', async () => {
    const ahora = '2030-01-01';
    server.sql(`INSERT INTO cs_caso (nombre, pregunta, estado, creado, actualizado) VALUES ('C1', '¿P?', 'cerrado', '${ahora}', '${ahora}'), ('C2', '¿P?', 'linea_base', '${ahora}', '${ahora}')`);
    server.sql(`INSERT INTO ex_evento (organizacion, tipo, estado, fecha, creado, actualizado) VALUES ('Organización sintética', 'universidad', 'dictado', '2026-12-01', '${ahora}', '${ahora}')`);
    server.sql(`INSERT INTO ex_pieza (tipo, titulo, fecha, estado, borrador, creado, actualizado) VALUES ('post', 'A', '2026-12-01', 'publicado', 'El 40% de empresas lo usa.', '${ahora}', '${ahora}'), ('post', 'B', '2026-12-02', 'publicado', 'Según el informe X, el 40% lo usa.', '${ahora}', '${ahora}')`);
    let r = await llamar('/api/private/mapa');
    expect(dim(r.body, 'prueba')).toMatchObject({ progreso: 0.33 });
    expect(dim(r.body, 'prueba').valores[1].valor).toBe(1);
    expect(dim(r.body, 'escenario').valores[2].valor).toBe(1); // dictada sin evaluación
    expect(dim(r.body, 'integridad')).toMatchObject({ progreso: 0.5 });
    const ev = r.body.eventos[0];
    expect((await llamar(`/api/private/mapa/evento/${ev.id}`, 'PATCH', { eval_n: 30, eval_promedio: 6 })).status).toBe(400);
    expect((await llamar(`/api/private/mapa/evento/${ev.id}`, 'PATCH', { eval_n: 30, eval_promedio: null })).status).toBe(400);
    r = await llamar(`/api/private/mapa/evento/${ev.id}`, 'PATCH', { eval_n: 30, eval_promedio: 4.6, es_piloto: true });
    expect(dim(r.body, 'escenario')).toMatchObject({ progreso: 0.25, estado: 'inicial' });
    expect(dim(r.body, 'escenario').valores[0].valor).toBe(1);

    expect((await llamar('/api/private/mapa/mencion', 'POST', { tipo: 'otro', fuente: 'X' })).status).toBe(400);
    expect((await llamar('/api/private/mapa/mencion', 'POST', { tipo: 'cita', fuente: 'Medio sintético', enlace: 'http://x' })).status).toBe(400);
    r = await llamar('/api/private/mapa/mencion', 'POST', { tipo: 'cita', fuente: 'Medio sintético', enlace: 'https://ejemplo.test/nota', sobre_indice: true, fecha: '2027-05-02' });
    expect(r.status).toBe(201);
    expect(dim(r.body, 'validacion')).toMatchObject({ progreso: 1, estado: 'logrado' });
    expect(r.body.resumen.logradas).toBe(1);
    r = await llamar(`/api/private/mapa/mencion/${r.body.menciones[0].id}`, 'DELETE');
    expect(dim(r.body, 'validacion').progreso).toBe(0);
  });
});
