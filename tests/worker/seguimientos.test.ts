// Seguimientos (0.3): privados, con sesión, coincidencias al crear y al llegar una edición nueva.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';

let server: { url: string; stop: () => void; crearSesion: () => string; ediciones: { respuesta: unknown; consultas: number }; fixture: any };
let cookie = '';

const llamar = (path: string, init: RequestInit = {}, conSesion = true) =>
  fetch(server.url + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', Origin: server.url, ...(conSesion ? { Cookie: cookie } : {}), ...(init.headers ?? {}) },
  }).then(async (r) => ({ status: r.status, headers: r.headers, body: (await r.json().catch(() => null)) as any }));

beforeAll(async () => {
  server = await startServer(8794);
  await llamar('/api/public/edicion', {}, false); // carga la edición de prueba en D1
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('seguimientos', () => {
  it('sin sesión no hay acceso', async () => {
    expect((await llamar('/api/private/seguimientos', {}, false)).status).toBe(401);
    expect((await llamar('/api/private/seguimientos', { method: 'POST', body: JSON.stringify({ termino: 'OpenAI' }) }, false)).status).toBe(401);
  });

  it('rechaza escrituras desde otro origen', async () => {
    const r = await llamar('/api/private/seguimientos', { method: 'POST', body: JSON.stringify({ termino: 'OpenAI' }), headers: { Origin: 'https://malicioso.example' } });
    expect(r.status).toBe(403);
  });

  it('crear un seguimiento busca enseguida en el archivo, sin caché', async () => {
    const r = await llamar('/api/private/seguimientos', { method: 'POST', body: JSON.stringify({ termino: '  OpenAI  ' }) });
    expect(r.status).toBe(201);
    expect(r.headers.get('cache-control')).toContain('no-store');
    // El relleno inicial mira el archivo de los últimos 7 días: las noticias del fixture más viejas que eso no cuentan.
    const desde = Date.now() - 7 * 86_400_000;
    const esperadas = server.fixture.articulos.filter(
      (a: any) => Date.parse(a.publicado) >= desde && /openai/i.test(`${a.titulo} ${a.tituloOriginal ?? ''} ${a.resumen ?? ''}`),
    ).length;
    expect(r.body.seguimientos).toHaveLength(1);
    expect(r.body.seguimientos[0]).toMatchObject({ termino: 'OpenAI', total: esperadas, nuevas: esperadas });
    if (esperadas) {
      expect(r.body.coincidencias[0].terminos).toEqual(['OpenAI']);
      expect(r.body.coincidencias[0].articulo.titulo).toBeTruthy();
    }
  });

  it('no repite ni acepta términos vacíos', async () => {
    expect((await llamar('/api/private/seguimientos', { method: 'POST', body: JSON.stringify({ termino: 'openai' }) })).status).toBe(409);
    expect((await llamar('/api/private/seguimientos', { method: 'POST', body: JSON.stringify({ termino: 'de la' }) })).status).toBe(400);
    expect((await llamar('/api/private/seguimientos', { method: 'POST', body: JSON.stringify({ termino: 'x' }) })).status).toBe(400);
    expect((await llamar('/api/private/seguimientos', { method: 'POST', body: '{' })).status).toBe(400);
  });

  it('los términos con sintaxis de búsqueda se tratan como palabras', async () => {
    const r = await llamar('/api/private/seguimientos', { method: 'POST', body: JSON.stringify({ termino: 'NEAR(" OR *' }) });
    expect([201, 400]).toContain(r.status);
  });

  it('resumen y marcar como vistas', async () => {
    expect((await llamar('/api/private/seguimientos/resumen')).body.nuevas).toBeGreaterThan(0);
    expect((await llamar('/api/private/seguimientos/vistas', { method: 'POST' })).status).toBe(200);
    expect((await llamar('/api/private/seguimientos/resumen')).body.nuevas).toBe(0);
  });

  it('una edición nueva crea coincidencias nuevas', async () => {
    const nueva = structuredClone(server.fixture);
    nueva.id = '2026-12-07-1200';
    nueva.slot = '1200';
    nueva.generado = new Date(Date.now() + 5000).toISOString();
    nueva.articulos = [
      { ...nueva.articulos[0], id: 'abcdef0123456789', titulo: 'OpenAI abre oficina en Lima', url: 'https://ejemplo.pe/openai-lima', relacionadas: [] },
      // Solo notas sin «OpenAI»: así la única coincidencia nueva es la nota agregada, sea cual sea la fecha de hoy
      // (las notas del fixture envejecen y dejan de entrar en el relleno inicial de 7 días).
      ...nueva.articulos.slice(1).filter((a: unknown) => !/openai/i.test(JSON.stringify(a))).slice(0, 4),
    ];
    server.ediciones.respuesta = nueva;
    await fetch(`${server.url}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent('*/30 * * * *')}`);
    let nuevas = 0;
    for (let i = 0; i < 40 && !nuevas; i++) {
      await new Promise((r) => setTimeout(r, 150));
      nuevas = (await llamar('/api/private/seguimientos/resumen')).body.nuevas;
    }
    expect(nuevas).toBe(1);
    const lista = await llamar('/api/private/seguimientos');
    expect(lista.body.coincidencias[0].articulo.titulo).toBe('OpenAI abre oficina en Lima');
    expect(lista.body.coincidencias[0].nueva).toBe(true);
  });

  it('los seguimientos nunca aparecen en rutas públicas', async () => {
    for (const ruta of ['/api/public/edicion', '/api/public/radar', '/api/public/ediciones', '/api/public/buscar?q=openai']) {
      const texto = await fetch(server.url + ruta).then((r) => r.text());
      expect(texto).not.toMatch(/seguimiento|coincidencia/i);
    }
  });

  it('dejar de seguir borra el tema y sus coincidencias', async () => {
    const lista = await llamar('/api/private/seguimientos');
    for (const s of lista.body.seguimientos) {
      const r = await llamar(`/api/private/seguimientos/${s.id}`, { method: 'DELETE' });
      expect(r.status).toBe(200);
    }
    const fin = await llamar('/api/private/seguimientos');
    expect(fin.body).toMatchObject({ seguimientos: [], coincidencias: [] });
  });
});

describe('guardados', () => {
  it('guardar, listar y quitar (privado)', async () => {
    const id = server.fixture.articulos[2].id;
    expect((await llamar(`/api/private/guardados/${id}`, { method: 'PUT' }, false)).status).toBe(401);
    expect((await llamar(`/api/private/guardados/${id}`, { method: 'PUT', headers: { Origin: 'https://malicioso.example' } })).status).toBe(403);
    expect((await llamar(`/api/private/guardados/${id}`, { method: 'PUT' })).status).toBe(200);
    expect((await llamar(`/api/private/guardados/${id}`, { method: 'PUT' })).status).toBe(200); // idempotente
    expect((await llamar('/api/private/guardados/ffffffffffffffff', { method: 'PUT' })).status).toBe(404);
    const lista = await llamar('/api/private/guardados');
    expect(lista.headers.get('cache-control')).toContain('no-store');
    expect(lista.body.ids).toEqual([id]);
    expect(lista.body.articulos[0].titulo).toBe(server.fixture.articulos[2].titulo);
    expect((await llamar(`/api/private/guardados/${id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await llamar('/api/private/guardados')).body.ids).toEqual([]);
  });
});

describe('academia (progreso privado)', () => {
  it('guarda hecho y nota por separado, solo con sesión y mismo origen', async () => {
    expect((await llamar('/api/private/academia', {}, false)).status).toBe(401);
    expect((await llamar('/api/private/academia/e1', { method: 'PUT', body: '{"hecho":true}', headers: { Origin: 'https://malicioso.example' } })).status).toBe(403);
    expect((await llamar('/api/private/academia/e1', { method: 'PUT', body: JSON.stringify({ nota: 'Mi explicación' }) })).status).toBe(200);
    expect((await llamar('/api/private/academia/e1', { method: 'PUT', body: JSON.stringify({ hecho: true }) })).status).toBe(200);
    expect((await llamar('/api/private/academia/s1-karpathy', { method: 'PUT', body: JSON.stringify({ hecho: true }) })).status).toBe(200);
    const r = await llamar('/api/private/academia');
    expect(r.headers.get('cache-control')).toContain('no-store');
    expect(r.body.progreso.e1).toMatchObject({ hecho: true, nota: 'Mi explicación' });
    expect(r.body.progreso['s1-karpathy'].hecho).toBe(true);
    expect((await llamar('/api/private/academia/e1', { method: 'PUT', body: JSON.stringify({ hecho: 'si' }) })).status).toBe(400);
    expect((await llamar('/api/private/academia/e1', { method: 'PUT', body: JSON.stringify({ nota: 'x'.repeat(4001) }) })).status).toBe(400);
    expect((await llamar('/api/private/academia/MAL_ID', { method: 'PUT', body: '{}' })).status).toBe(405);
  });
});
