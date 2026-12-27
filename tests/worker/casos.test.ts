// STARK OS 0.57 · Laboratorio de casos: diseño fijado antes de medir, mediciones por fase, resumen y ficha. Datos sintéticos.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { mediana, resumir } from '../../worker/casos';

describe('cálculos', () => {
  it('mediana y resumen con veredicto solo con muestra suficiente', () => {
    expect(mediana([30, 10, 20])).toBe(20);
    expect(mediana([10, 20, 30, 40])).toBe(25);
    expect(mediana([])).toBeNull();
    const m = [
      ...[100, 120, 140].map((s) => ({ fase: 'base' as const, segundos: s, correcto: 1 })),
      ...[40, 60, 50].map((s, i) => ({ fase: 'asistida' as const, segundos: s, correcto: i ? 1 : 0 })),
    ];
    const r = resumir(m, 3);
    expect(r.base).toMatchObject({ n: 3, mediana_s: 120, acierto: 100 });
    expect(r.asistida).toMatchObject({ n: 3, mediana_s: 50, acierto: 66.7 });
    expect(r.cambio_tiempo).toBe(-58.3);
    expect(r.cambio_acierto).toBe(-33.3);
    expect(r.suficiente).toBe(true);
    expect(resumir(m, 10).suficiente).toBe(false);
  });
});

describe('API', () => {
  let server: any;
  let cookie = '';
  const llamar = (ruta: string, init: RequestInit = {}) =>
    fetch(server.url + ruta, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie, ...(init.headers ?? {}) } }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => ({}))) as any }));
  const enviar = (ruta: string, b: unknown, metodo = 'POST') => llamar(ruta, { method: metodo, body: JSON.stringify(b) });
  beforeAll(async () => {
    server = await startServer(8907);
    cookie = server.crearSesion();
  }, 120_000);
  afterAll(() => server?.stop());

  it('un caso completo: diseño, fijar, medir en dos fases, hallazgo adverso y ficha', async () => {
    expect((await fetch(`${server.url}/api/private/casos`)).status).toBe(401);
    const lista = await llamar('/api/private/casos');
    expect(lista.body.plantilla.nombre).toBe('Caso 1 · ARGOS');
    expect((await enviar('/api/private/casos', { nombre: 'Sin pregunta' })).status).toBe(400);
    const c = await enviar('/api/private/casos', { nombre: 'Caso de prueba', pregunta: '¿Ayuda la herramienta de prueba?' });
    const id = c.body.caso.id;
    // Sin tarea ni criterio no se puede empezar a medir.
    expect((await enviar(`/api/private/casos/${id}/estado`, { estado: 'linea_base' })).status).toBe(400);
    await enviar(`/api/private/casos/${id}`, { tarea: 'Buscar un documento de prueba', criterio: 'Baja 50 %', muestra_min: 3 }, 'PATCH');
    expect((await enviar(`/api/private/casos/${id}/mediciones`, { tarea: 'x', segundos: 10, correcto: true })).status).toBe(400);
    let r = await enviar(`/api/private/casos/${id}/estado`, { estado: 'linea_base' });
    expect(r.body.caso.fijado).toBeTruthy();
    // Fijado: el criterio ya no cambia; las limitaciones sí.
    expect((await enviar(`/api/private/casos/${id}`, { criterio: 'Otro' }, 'PATCH')).status).toBe(400);
    expect((await enviar(`/api/private/casos/${id}`, { limitaciones: 'Una sola persona midió.' }, 'PATCH')).status).toBe(200);
    for (const s of [100, 120, 140]) await enviar(`/api/private/casos/${id}/mediciones`, { tarea: 'Documento de prueba', segundos: s, correcto: true });
    expect((await enviar(`/api/private/casos/${id}/mediciones`, { tarea: 'x', segundos: 10 })).status).toBe(400);
    await enviar(`/api/private/casos/${id}/estado`, { estado: 'asistida' });
    for (const s of [40, 50, 60]) r = await enviar(`/api/private/casos/${id}/mediciones`, { tarea: 'Documento de prueba', segundos: s, correcto: s !== 40 });
    expect(r.body.resumen).toMatchObject({ suficiente: true, cambio_tiempo: -58.3 });
    r = await enviar(`/api/private/casos/${id}/hallazgos`, { tipo: 'adverso', texto: 'Falló con documentos escaneados.' });
    expect(r.body.ficha).toContain('Adverso: Falló con documentos escaneados.');
    expect(r.body.ficha).toContain('Cambio en la mediana de tiempo: -58.3 %');
    expect(r.body.ficha).toContain('Una sola persona midió.');
    expect((await enviar(`/api/private/casos/${id}/estado`, { estado: 'diseno' })).status).toBe(400);
    r = await enviar(`/api/private/casos/${id}/estado`, { estado: 'cerrado' });
    expect(r.body.caso.estado).toBe('cerrado');
  });
});
