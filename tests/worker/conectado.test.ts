// 0.7 Connected: bandeja de compartidos, señales de interés, y filtros de Inicio (solo IA y en español).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { leerMetadatos, urlCompartida } from '../../worker/conectado';

let server: { url: string; stop: () => void; crearSesion: () => string };
let cookie = '';
const llamar = (path: string, init: RequestInit = {}, conSesion = true) =>
  fetch(server.url + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', Origin: server.url, ...(conSesion ? { Cookie: cookie } : {}), ...(init.headers ?? {}) },
  }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => null)) as any }));
const enviar = (path: string, body: unknown, metodo = 'POST') => llamar(path, { method: metodo, body: JSON.stringify(body) });

beforeAll(async () => {
  server = await startServer(8799);
  await llamar('/api/public/edicion', {}, false);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('utilidades', () => {
  it('solo acepta https a dominios públicos y limpia el rastreo', () => {
    expect(urlCompartida('https://www.gestion.pe/nota?utm_source=x&id=2#a')).toBe('https://www.gestion.pe/nota?id=2');
    expect(urlCompartida('', 'Mira esto https://andina.pe/agencia/noticia-1.aspx')).toBe('https://andina.pe/agencia/noticia-1.aspx');
    for (const mala of ['http://gestion.pe', 'https://localhost/x', 'https://10.0.0.1/', 'https://user:pw@x.pe/', 'javascript:alert(1)', 'https://intranet/x'])
      expect(urlCompartida(mala)).toBeNull();
  });
  it('lee título y descripción sin HTML', () => {
    const m = leerMetadatos('<title>Otro</title><meta property="og:title" content="Título &amp; más"><meta name="description" content="&lt;b&gt;Desc&lt;/b&gt;"><meta property="og:site_name" content="Medio">');
    expect(m).toEqual({ titulo: 'Título & más', descripcion: 'Desc', medio: 'Medio' });
  });
});

describe('Inicio y Radar', () => {
  it('Inicio solo muestra notas de IA y en español', async () => {
    const r = await llamar('/api/public/edicion', {}, false);
    const todas = [...r.body.portada, ...r.body.destacadas];
    expect(todas.length).toBeGreaterThan(0);
    for (const a of todas) {
      expect(a.temas).toContain('ia');
      expect(a.idioma === 'es' || a.traducida).toBe(true);
    }
  });
});

describe('privado', () => {
  it('requiere sesión', async () => {
    expect((await llamar('/api/private/compartidos', {}, false)).status).toBe(401);
    expect((await llamar('/api/private/intereses', {}, false)).status).toBe(401);
  });

  it('guarda un enlace compartido con notas relacionadas', async () => {
    expect((await enviar('/api/private/compartidos', { url: 'http://inseguro.pe/x' })).status).toBe(400);
    const r = await enviar('/api/private/compartidos', { texto: 'https://ejemplo.invalid/indecopi-multas', titulo: 'Indecopi cambia sus multas' });
    expect(r.status).toBe(201);
    const c = r.body.compartidos[0];
    expect(c).toMatchObject({ url: 'https://ejemplo.invalid/indecopi-multas', titulo: 'Indecopi cambia sus multas', medio: 'ejemplo.invalid' });
    expect(c.relacionadas.some((a: any) => a.id === '4e1ce115ecb2972c')).toBe(true);
    const b = await llamar(`/api/private/compartidos/${c.id}`, { method: 'DELETE' });
    expect(b.body.compartidos).toEqual([]);
  });

  it('las señales suman intereses por tema y se pueden restablecer', async () => {
    expect((await enviar('/api/private/senales', { articuloId: 'zz', tipo: 'guardar' })).status).toBe(400);
    expect((await enviar('/api/private/senales', { articuloId: 'af9b8a8afeb11c62', tipo: 'hackear' })).status).toBe(400);
    await enviar('/api/private/senales', { articuloId: 'af9b8a8afeb11c62', tipo: 'guardar' });
    await enviar('/api/private/senales', { articuloId: 'af9b8a8afeb11c62', tipo: 'guardar' }); // repetida el mismo día: no suma
    await enviar('/api/private/senales', { articuloId: '686a69aebeda3db0', tipo: 'ampliar' });
    const p = await llamar('/api/private/intereses');
    expect(p.body.senales).toBe(2);
    expect(p.body.temas.ia).toBe(3);
    expect(p.body.temas.economia).toBe(4);
    const r = await llamar('/api/private/intereses', { method: 'DELETE' });
    expect(r.body.senales).toBe(0);
  });
});

describe('biblioteca semanal', () => {
  it('sirve libros, especial, cursos, podcasts y canales con imágenes propias', async () => {
    const r = await llamar('/api/public/biblioteca', {}, false);
    expect(r.status).toBe(200);
    const b = r.body.biblioteca;
    expect(b.libros).toHaveLength(7);
    expect(b.especial).toBeTruthy();
    expect(b.cursos.length).toBeGreaterThan(0);
    for (const l of b.libros) expect(l.portada).toMatch(/^\/api\/public\/biblioteca\/imagen\/[a-z0-9-]+$/);
    expect(Object.keys(b.podcasts).sort()).toEqual(['INT', 'LATAM', 'PE']);
    expect(JSON.stringify(b)).not.toMatch(/covers\.openlibrary\.org|mzstatic|ytimg/);
  });
  it('no sirve imágenes que no estén en la biblioteca vigente', async () => {
    const res = await fetch(`${server.url}/api/public/biblioteca/imagen/no-existe`);
    expect(res.status).toBe(404);
  });
});
