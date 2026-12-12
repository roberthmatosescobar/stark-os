// Laboratorio de IA (0.19): prácticas privadas con prompt, respuesta y rúbrica; clases SAI en el Aula.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';

let server: { url: string; stop: () => void; crearSesion: () => string };
let cookie = '';

const llamar = (path: string, init: RequestInit = {}, conSesion = true) =>
  fetch(server.url + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', Origin: server.url, ...(conSesion ? { Cookie: cookie } : {}), ...(init.headers ?? {}) },
  }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => null)) as any }));
const enviar = (path: string, method: string, body: unknown, extra: RequestInit = {}) => llamar(path, { method, body: JSON.stringify(body), ...extra });

const completa = { exactitud: 3, fuentes: 2, pertinencia: 3, estructura: 2, utilidad: 3, riesgos: 1 };

beforeAll(async () => {
  server = await startServer(8803);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('laboratorio de IA', () => {
  it('es privado y otro origen no puede escribir', async () => {
    expect((await llamar('/api/private/ia-lab', {}, false)).status).toBe(401);
    const r = await enviar('/api/private/ia-lab', 'POST', { prompt: 'x', modelo: 'claude' }, { headers: { Origin: 'https://malicioso.example' } });
    expect(r.status).toBe(403);
  });

  it('valida prompt, modelo y rúbrica', async () => {
    expect((await enviar('/api/private/ia-lab', 'POST', { modelo: 'claude' })).status).toBe(400);
    expect((await enviar('/api/private/ia-lab', 'POST', { prompt: 'Hola', modelo: 'copilot' })).status).toBe(400);
    expect((await enviar('/api/private/ia-lab', 'POST', { prompt: 'Hola', modelo: 'claude', rubrica: { exactitud: 4 } })).status).toBe(400);
    expect((await enviar('/api/private/ia-lab', 'POST', { prompt: 'Hola', modelo: 'claude', rubrica: { estilo: 2 } })).status).toBe(400);
  });

  it('guarda una práctica de una clase, suma la rúbrica solo si está completa y permite editarla y borrarla', async () => {
    const r = await enviar('/api/private/ia-lab', 'POST', {
      prompt: 'Resume este contrato en 5 puntos',
      modelo: 'gemini',
      clase_id: 'SAI-003',
      ejercicio: 'Prompt con rol y formato',
      respuesta: 'Punto 1…',
      rubrica: { exactitud: 2 },
    });
    expect(r.status).toBe(201);
    expect(r.body.practica).toMatchObject({ clase_id: 'SAI-003', modelo: 'gemini', rubrica: { exactitud: 2 }, total: null });
    const id = r.body.practica.id;
    const p = await enviar(`/api/private/ia-lab/${id}`, 'PATCH', { rubrica: completa, nota: 'Pedir fuentes' });
    expect(p.body.practica).toMatchObject({ total: 14, nota: 'Pedir fuentes', respuesta: 'Punto 1…' });
    const lista = await llamar('/api/private/ia-lab');
    expect(lista.body.practicas).toHaveLength(1);
    expect((await enviar(`/api/private/ia-lab/${id}`, 'DELETE', {})).status).toBe(200);
    expect((await llamar('/api/private/ia-lab')).body.practicas).toHaveLength(0);
  });

  it('una clase SAI se importa y se abre en el Aula como las SEA', async () => {
    const md = [
      '# STARK Academy de IA — SAI-099 v1.0',
      '',
      '## Clase 99 — Prueba de programa',
      '',
      '- Código: SAI-099',
      '- Versión: 1.0',
      '',
      '# Agenda',
      '',
      '### Agenda académica',
      '',
      '| Unidad | Minutos |',
      '|---|---|',
      '| Teoría | 120 |',
      '| Práctica | 50 |',
      '| Descanso | 10 |',
      '',
      '# Teoría',
      '',
      'Texto.',
      '',
      '# Práctica',
      '',
      '**Practicar:** Prompt con rol y formato',
    ].join('\n');
    const v = await enviar('/api/private/executive/importar', 'POST', { markdown: md, confirmar: true });
    expect(v.status).toBe(201);
    expect(v.body.vista).toMatchObject({ id: 'SAI-099', titulo: 'Prueba de programa', advertencias: [] });
    const c = await llamar('/api/private/executive/clase/SAI-099');
    expect(c.body.clase.id).toBe('SAI-099');
    expect((await enviar('/api/private/executive/clase/SAI-099/progreso', 'PUT', { clave: 'seccion', valor: '1' })).status).toBe(200);
  });
});
