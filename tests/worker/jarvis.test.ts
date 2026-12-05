// 0.5 JARVIS: respuestas con fuentes, motor esencial con cuota agotada, privacidad de memoria y perfil.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';

type Estado = { gemini: { url: string; key: string; cuerpo: any }[]; geminiModo: string };
let server: { url: string; stop: () => void; crearSesion: () => string; ediciones: Estado; fixture: any };
let cookie = '';
const llamar = (path: string, init: RequestInit = {}, conSesion = true) =>
  fetch(server.url + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', Origin: server.url, ...(conSesion ? { Cookie: cookie } : {}), ...(init.headers ?? {}) },
  }).then(async (r) => ({ status: r.status, headers: r.headers, body: (await r.json().catch(() => null)) as any }));
const enviar = (path: string, body: unknown, metodo = 'POST') => llamar(path, { method: metodo, body: JSON.stringify(body) });

beforeAll(async () => {
  server = await startServer(8797);
  await llamar('/api/public/edicion', {}, false);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('JARVIS', () => {
  it('solo con sesión y mismo origen', async () => {
    expect((await llamar('/api/private/jarvis/historial', {}, false)).status).toBe(401);
    expect((await llamar('/api/private/jarvis/preguntar', { method: 'POST', body: '{"pregunta":"hola"}', headers: { Origin: 'https://malicioso.example' } })).status).toBe(403);
  });

  it('responde con Gemini usando solo notas públicas y devuelve las fuentes', async () => {
    await enviar('/api/private/jarvis/memoria', { texto: 'DATO-PRIVADO-DE-MEMORIA' });
    await enviar('/api/private/jarvis/perfil', { perfil: 'PERFIL-PRIVADO-DE-PRUEBA' }, 'PUT');
    const r = await enviar('/api/private/jarvis/preguntar', { pregunta: '¿Qué pasó con OpenAI?' });
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toContain('no-store');
    expect(r.body.motor).toBe('gemini');
    expect(r.body.fuentes.length).toBeGreaterThan(0);
    expect(r.body.fuentes[0]).toMatchObject({ n: 1 });
    const enviado = JSON.stringify(server.ediciones.gemini.at(-1));
    expect(server.ediciones.gemini.at(-1)!.key).toBe('clave-de-prueba');
    expect(enviado).toContain('OpenAI');
    // Nada privado viaja a Gemini.
    expect(enviado).not.toContain('DATO-PRIVADO-DE-MEMORIA');
    expect(enviado).not.toContain('PERFIL-PRIVADO-DE-PRUEBA');
  });

  it('con la cuota agotada responde el motor esencial con el archivo', async () => {
    server.ediciones.geminiModo = 'cuota';
    const r = await enviar('/api/private/jarvis/preguntar', { pregunta: 'OpenAI' });
    expect(r.status).toBe(200);
    expect(r.body.motor).toBe('esencial');
    expect(r.body.aviso).toMatch(/cuota gratuita/);
    expect(r.body.respuesta).toMatch(/^Esto encontré en tus ediciones/);
    const l = await enviar('/api/private/jarvis/linkedin', { articuloId: server.fixture.articulos[0].id });
    expect(l.status).toBe(503);
    server.ediciones.geminiModo = 'ok';
  });

  it('profundizar sobre una nota la pone primera en el contexto', async () => {
    const id = server.fixture.articulos[3].id;
    const r = await enviar('/api/private/jarvis/preguntar', { pregunta: '¿Qué significa para mí?', articuloId: id });
    expect(r.body.fuentes[0].id).toBe(id);
  });

  it('borrador de LinkedIn a partir de la noticia', async () => {
    const r = await enviar('/api/private/jarvis/linkedin', { articuloId: server.fixture.articulos[0].id });
    expect(r.status).toBe(200);
    expect(r.body.borrador).toBeTruthy();
    expect(JSON.stringify(server.ediciones.gemini.at(-1))).not.toContain('PERFIL-PRIVADO-DE-PRUEBA');
  });

  it('historial, memoria y perfil privados; se pueden borrar', async () => {
    const h = await llamar('/api/private/jarvis/historial');
    expect(h.body.conversaciones.length).toBeGreaterThanOrEqual(3);
    expect(h.body.usoHoy).toBeGreaterThan(0);
    const m = await llamar('/api/private/jarvis/memoria');
    expect(m.body.memoria[0].texto).toBe('DATO-PRIVADO-DE-MEMORIA');
    expect((await llamar(`/api/private/jarvis/memoria/${m.body.memoria[0].id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await llamar('/api/private/jarvis/memoria')).body.memoria).toEqual([]);
    expect((await llamar('/api/private/jarvis/perfil')).body.perfil).toBe('PERFIL-PRIVADO-DE-PRUEBA');
    expect((await enviar('/api/private/jarvis/perfil', { perfil: 'x'.repeat(3001) }, 'PUT')).status).toBe(400);
    for (const c of h.body.conversaciones) expect((await llamar(`/api/private/jarvis/historial/${c.id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await llamar('/api/private/jarvis/historial')).body.conversaciones).toEqual([]);
  });

  it('nada de JARVIS aparece en rutas públicas', async () => {
    for (const ruta of ['/api/public/edicion', '/api/public/radar', '/api/public/ediciones']) {
      const t = await fetch(server.url + ruta).then((r) => r.text());
      expect(t).not.toMatch(/PRIVADO|jarvis/i);
    }
  });
});
