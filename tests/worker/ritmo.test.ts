// STARK OS 0.53 · Ritmo diario: rutina de mañana, tres metas, briefing, ajustes y agenda ICS. Datos sintéticos.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { aMin, armarIcs, cargaDelDia, DISPONIBILIDAD_BASE, racha } from '../../worker/ritmo';

let server: any;
let cookie = '';
const llamar = (ruta: string, init: RequestInit = {}) =>
  fetch(server.url + ruta, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie, ...(init.headers ?? {}) } }).then(async (r) => ({
    status: r.status,
    body: (await r.json().catch(() => ({}))) as any,
  }));
const enviar = (ruta: string, cuerpo: unknown, metodo = 'POST') => llamar(ruta, { method: metodo, body: JSON.stringify(cuerpo) });

beforeAll(async () => {
  server = await startServer(8899);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('cálculos', () => {
  it('carga del día: CAENE de lunes a viernes y universidad solo desde su fecha', () => {
    // 2027-01-04 es lunes: 7:30 a 23:30 = 16 h, menos 6 h de CAENE y 2 pendientes de 30 min = 9 h.
    const lunes = cargaDelDia(DISPONIBILIDAD_BASE, '2027-01-04', 2, 150);
    expect(lunes).toMatchObject({ libres: 9, nivel: 'verde', caene: true, universidad: false, enfoque_semana: 2.5 });
    // Sábado: sin CAENE.
    expect(cargaDelDia(DISPONIBILIDAD_BASE, '2027-01-02', 0, 0).libres).toBe(16);
    // Universidad lunes desde marzo: 6 h + 3,5 h ocupadas y 8 pendientes = rojo.
    const conClases = { ...DISPONIBILIDAD_BASE, universidad: { dias: [1], inicio: '19:00', fin: '22:30', desde: '2027-03-01' } };
    expect(cargaDelDia(conClases, '2027-03-01', 8, 0)).toMatchObject({ libres: 2.5, nivel: 'rojo', universidad: true });
    expect(cargaDelDia(conClases, '2027-02-22', 0, 0).universidad).toBe(false);
    expect(aMin('07:30')).toBe(450);
  });
  it('racha de mañanas completas: cuenta hasta hoy o ayer', () => {
    expect(racha(['2027-01-03', '2027-01-04', '2027-01-05'], '2027-01-05')).toBe(3);
    expect(racha(['2027-01-03', '2027-01-04'], '2027-01-05')).toBe(2);
    expect(racha(['2027-01-01', '2027-01-03'], '2027-01-05')).toBe(0);
  });
  it('ICS válido: eventos con hora y de día completo, texto escapado', () => {
    const ics = armarIcs(
      [
        { uid: 'a', titulo: 'Reunión, con coma; y punto y coma', inicio: '2027-01-04T15:00:00.000Z', minutos: 30 },
        { uid: 'b', titulo: 'Publicar: post', dia: '2027-01-05' },
      ],
      '2027-01-01T00:00:00.000Z',
    );
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('DTSTART:20270104T150000Z');
    expect(ics).toContain('DTEND:20270104T153000Z');
    expect(ics).toContain('DTSTART;VALUE=DATE:20270105');
    expect(ics).toContain('DTEND;VALUE=DATE:20270106');
    expect(ics).toContain('SUMMARY:Reunión\\, con coma\\; y punto y coma');
    expect(ics.trim().endsWith('END:VCALENDAR')).toBe(true);
  });
});

describe('ritmo diario', () => {
  it('sin sesión no responde', async () => {
    const r = await fetch(`${server.url}/api/private/ritmo`);
    expect(r.status).toBe(401);
  });

  it('arma el día: rutina, tres metas, cuatro tarjetas y el enlace de la agenda', async () => {
    const r = await llamar('/api/private/ritmo');
    expect(r.status).toBe(200);
    expect(r.body.rutina.pasos).toHaveLength(5);
    expect(r.body.rutina.hechos).toEqual([]);
    expect(r.body.metas.map((m: any) => m.tipo)).toEqual(['aprender', 'probar', 'mostrar']);
    expect(r.body.tarjetas.map((t: any) => t.id)).toEqual(['carga', 'agenda', 'repaso', 'autoridad']);
    expect(['verde', 'amarillo', 'rojo']).toContain(r.body.tarjetas[0].nivel);
    expect(r.body.calendario_url).toMatch(/\/api\/calendario\/[A-Za-z0-9_-]{32}\.ics$/);
    expect(r.body.ajustes.hora_briefing).toBe('08:00');
  });

  it('marcar todos los pasos completa la mañana y suma racha', async () => {
    const pasos = (await llamar('/api/private/ritmo')).body.rutina.pasos as { id: string }[];
    let r: any;
    for (const p of pasos) r = await enviar(`/api/private/ritmo/paso/${p.id}`, {});
    expect(r.body.rutina.completa).toBe(true);
    expect(r.body.rutina.racha).toBe(1);
    // Desmarcar uno la deja incompleta.
    r = await enviar(`/api/private/ritmo/paso/${pasos[0].id}`, {});
    expect(r.body.rutina.completa).toBe(false);
    expect((await enviar('/api/private/ritmo/paso/no-existe', {})).status).toBe(400);
  });

  it('edita y cumple una meta; «actualizar» conserva lo editado', async () => {
    let r = await enviar('/api/private/ritmo/meta/probar', { texto: 'Medir el tiempo de búsqueda en ARGOS' }, 'PUT');
    expect(r.body.metas[1]).toMatchObject({ texto: 'Medir el tiempo de búsqueda en ARGOS', editada: true, hecha: false });
    r = await enviar('/api/private/ritmo/meta/probar', { hecha: true }, 'PUT');
    expect(r.body.metas[1].hecha).toBe(true);
    r = await enviar('/api/private/ritmo/actualizar', {});
    expect(r.body.metas[1].texto).toBe('Medir el tiempo de búsqueda en ARGOS');
    expect((await enviar('/api/private/ritmo/meta/probar', { texto: '   ' }, 'PUT')).status).toBe(400);
  });

  it('útil / no útil queda guardado por tarjeta', async () => {
    const r = await enviar('/api/private/ritmo/util', { tarjeta: 'repaso', util: -1 });
    expect(r.body.util).toEqual({ repaso: -1 });
    expect((await enviar('/api/private/ritmo/util', { tarjeta: 'repaso', util: 5 })).status).toBe(400);
  });

  it('ajustes: hora, disponibilidad y rutina propia, con validación', async () => {
    expect((await enviar('/api/private/ritmo/ajustes', { hora_briefing: '8 am' }, 'PUT')).status).toBe(400);
    expect((await enviar('/api/private/ritmo/ajustes', { disponibilidad: { despertar: '08:00', dormir: '07:00' } }, 'PUT')).status).toBe(400);
    expect((await enviar('/api/private/ritmo/ajustes', { disponibilidad: { caene: { inicio: '18:00', fin: '12:00' } } }, 'PUT')).status).toBe(400);
    const r = await enviar(
      '/api/private/ritmo/ajustes',
      {
        hora_briefing: '07:45',
        disponibilidad: { despertar: '07:00', dormir: '23:00', universidad: { dias: [1, 3, 5], inicio: '19:00', fin: '22:30', desde: '2027-03-01' } },
        rutina: [{ titulo: 'Paso uno', minutos: 2 }, { titulo: 'Paso uno', minutos: 3 }, { titulo: '' }],
      },
      'PUT',
    );
    expect(r.status).toBe(200);
    expect(r.body.ajustes.hora_briefing).toBe('07:45');
    expect(r.body.ajustes.disponibilidad.universidad.dias).toEqual([1, 3, 5]);
    expect(r.body.rutina.pasos.map((p: any) => p.id)).toEqual(['paso-uno', 'paso-uno-2']);
    expect((await enviar('/api/private/ritmo/ajustes', { rutina: [] }, 'PUT')).status).toBe(400);
  });

  it('agenda ICS: responde con el enlace secreto; renovar invalida el anterior', async () => {
    const url1 = (await llamar('/api/private/ritmo')).body.calendario_url as string;
    const ruta1 = new URL(url1).pathname;
    const ok = await fetch(server.url + ruta1);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toContain('text/calendar');
    expect(await ok.text()).toContain('BEGIN:VCALENDAR');
    expect((await fetch(`${server.url}/api/calendario/${'x'.repeat(32)}.ics`)).status).toBe(404);
    const url2 = (await enviar('/api/private/ritmo/calendario/renovar', {})).body.calendario_url as string;
    expect(url2).not.toBe(url1);
    expect((await fetch(server.url + ruta1)).status).toBe(404);
    expect((await fetch(server.url + new URL(url2).pathname)).status).toBe(200);
  });
});
