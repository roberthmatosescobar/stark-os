// Radar de casos (público) y banco de ideas con destino (privado), con borradores de LinkedIn sin cifras inventadas.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { cifras, revisarBorrador } from '../../worker/ideas';

type Estado = { gemini: { url: string; key: string; cuerpo: any }[]; geminiModo: string };
let server: { url: string; stop: () => void; crearSesion: () => string; ediciones: Estado };
let cookie = '';
const llamar = (path: string, init: RequestInit = {}, conSesion = true) =>
  fetch(server.url + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', Origin: server.url, ...(conSesion ? { Cookie: cookie } : {}), ...(init.headers ?? {}) },
  }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => null)) as any }));
const enviar = (path: string, body: unknown, metodo = 'POST') => llamar(path, { method: metodo, body: JSON.stringify(body) });

beforeAll(async () => {
  server = await startServer(8800);
  await llamar('/api/public/edicion', {}, false);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('revisión de borradores', () => {
  it('detecta cifras que no están en la fuente y limpia rayas largas y negritas', () => {
    expect(cifras('Creció 40% y US$ 3,5 millones; 1.200 clientes')).toEqual(['4', '35', '12']);
    const fuente = 'El banco redujo en 40% el tiempo de atención.';
    const largo = ' Más contexto para que el texto tenga una extensión razonable de post.'.repeat(4);
    expect(revisarBorrador(`**Dato** — el banco redujo 40% el tiempo.${largo}`, fuente)).toMatchObject({ ok: true, inventadas: [] });
    expect(revisarBorrador(`**Dato** — el banco redujo 40% el tiempo.${largo}`, fuente).texto.startsWith('Dato, el banco')).toBe(true);
    expect(revisarBorrador(`El 87% quedó feliz.${largo}`, fuente)).toMatchObject({ ok: false, inventadas: ['87'] });
  });
});

describe('radar de casos', () => {
  it('guarda solo los casos válidos y prioriza Perú', async () => {
    const r = await llamar('/api/public/casos', {}, false);
    expect(r.status).toBe(200);
    expect(r.body.casos.map((c: any) => c.id)).toEqual(['c0a5e0000000c001', 'c0a5e0000000c002', 'c0a5e0000000c003']);
    expect(r.body.porRegion).toEqual({ PE: 1, LATAM: 1, INT: 1 });
    for (const c of r.body.casos) expect(c.resultado).toContain(c.cifra);
  });
  it('filtra por región y sector, e ignora valores desconocidos', async () => {
    expect((await llamar('/api/public/casos?region=LATAM', {}, false)).body.casos.map((c: any) => c.id)).toEqual(['c0a5e0000000c002']);
    expect((await llamar('/api/public/casos?sector=finanzas', {}, false)).body.casos).toHaveLength(2);
    expect((await llamar("/api/public/casos?sector=x' OR 1=1--", {}, false)).body.casos).toHaveLength(3);
  });
});

describe('banco de ideas', () => {
  it('es privado y exige mismo origen', async () => {
    expect((await llamar('/api/private/ideas', {}, false)).status).toBe(401);
    const otro = await llamar('/api/private/ideas', { method: 'POST', body: '{}', headers: { Origin: 'https://malicioso.example' } });
    expect(otro.status).toBe(403);
  });

  let idCaso = 0;
  it('crea ideas desde una nota, un caso o de cero, sin duplicar', async () => {
    const a = await enviar('/api/private/ideas', { origen: { tipo: 'articulo', id: 'af9b8a8afeb11c62' }, destino: 'linkedin' });
    expect(a.status).toBe(201);
    expect((await enviar('/api/private/ideas', { origen: { tipo: 'articulo', id: 'af9b8a8afeb11c62' }, destino: 'linkedin' })).body.creada).toBe(false);
    const c = await enviar('/api/private/ideas', { origen: { tipo: 'caso', id: 'c0a5e0000000c001' } });
    expect(c.status).toBe(201);
    idCaso = c.body.ideas.find((i: any) => i.origen.tipo === 'caso').id;
    expect(c.body.ideas.find((i: any) => i.id === idCaso)).toMatchObject({ titulo: expect.stringContaining('40%'), destino: 'linkedin', estado: 'idea', medio: 'Gestión' });
    const l = await enviar('/api/private/ideas', { origen: { tipo: 'libre' }, titulo: 'Por qué los pilotos de IA no escalan', destino: 'conferencia' });
    expect(l.status).toBe(201);
    expect((await enviar('/api/private/ideas', { origen: { tipo: 'libre' }, titulo: '  ' })).status).toBe(400);
    expect((await enviar('/api/private/ideas', { origen: { tipo: 'articulo', id: 'ffffffffffffffff' } })).status).toBe(404);
    expect((await enviar('/api/private/ideas', { origen: { tipo: 'otro', id: 'af9b8a8afeb11c62' } })).status).toBe(400);
    expect((await llamar('/api/private/ideas')).body.ideas).toHaveLength(3);
  });

  it('redacta un borrador para LinkedIn con la fuente pública y el comentario', async () => {
    await enviar(`/api/private/ideas/${idCaso}`, { nota: 'Sin rediseño de procesos, la IA no rinde.' }, 'PATCH');
    server.ediciones.geminiModo = 'post';
    const antes = server.ediciones.gemini.length;
    const r = await llamar(`/api/private/ideas/${idCaso}/borrador`, { method: 'POST' });
    expect(r.status).toBe(200);
    const idea = r.body.ideas.find((i: any) => i.id === idCaso);
    expect(idea.estado).toBe('borrador');
    expect(idea.borrador).toContain('40%');
    const prompt = server.ediciones.gemini.at(-1)!.cuerpo.contents[0].parts[0].text as string;
    expect(server.ediciones.gemini.length).toBe(antes + 1);
    expect(prompt).toContain('Banco peruano redujo en 40%');
    expect(prompt).toContain('Sin rediseño de procesos');
  });

  it('no guarda un borrador con cifras inventadas (reintenta una vez)', async () => {
    const previo = (await llamar('/api/private/ideas')).body.ideas.find((i: any) => i.id === idCaso).borrador;
    server.ediciones.geminiModo = 'post_inventado';
    const antes = server.ediciones.gemini.length;
    const r = await llamar(`/api/private/ideas/${idCaso}/borrador`, { method: 'POST' });
    expect(r.status).toBe(422);
    expect(r.body.message).toContain('87');
    expect(server.ediciones.gemini.length).toBe(antes + 2);
    expect((await llamar('/api/private/ideas')).body.ideas.find((i: any) => i.id === idCaso).borrador).toBe(previo);
    server.ediciones.geminiModo = 'ok';
  });

  it('solo redacta para LinkedIn y marca la publicación con su enlace', async () => {
    const libre = (await llamar('/api/private/ideas')).body.ideas.find((i: any) => i.origen.tipo === 'libre');
    expect((await llamar(`/api/private/ideas/${libre.id}/borrador`, { method: 'POST' })).status).toBe(400);
    expect((await enviar(`/api/private/ideas/${idCaso}`, { estado: 'publicada', enlace: 'javascript:alert(1)' }, 'PATCH')).status).toBe(400);
    const ok = await enviar(`/api/private/ideas/${idCaso}`, { estado: 'publicada', enlace: 'https://www.linkedin.com/posts/ejemplo' }, 'PATCH');
    expect(ok.body.ideas.find((i: any) => i.id === idCaso)).toMatchObject({ estado: 'publicada', enlace: 'https://www.linkedin.com/posts/ejemplo' });
    const d = await llamar(`/api/private/ideas/${libre.id}`, { method: 'DELETE' });
    expect(d.body.ideas).toHaveLength(2);
  });

  it('nada del banco de ideas aparece en las rutas públicas', async () => {
    for (const ruta of ['/api/public/edicion', '/api/public/casos', '/api/public/radar']) {
      const r = await fetch(server.url + ruta).then((x) => x.text());
      expect(r).not.toContain('Sin rediseño de procesos');
      expect(r).not.toContain('linkedin.com/posts/ejemplo');
    }
  });
});
