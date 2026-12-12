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

describe('atajo de iPhone con llave (0.18)', () => {
  const atajo = (consulta: string, llave?: string, init: RequestInit = {}) =>
    fetch(`${server.url}/api/compartir${consulta}`, {
      method: 'POST',
      ...init,
      headers: { ...(llave ? { Authorization: `Bearer ${llave}` } : {}), ...(init.headers ?? {}) },
    }).then(async (r) => ({ status: r.status, tipo: r.headers.get('content-type') ?? '', cache: r.headers.get('cache-control'), texto: await r.text() }));
  const destino = encodeURIComponent('https://ejemplo.invalid/indecopi-atajo?utm_source=safari');

  it('sin llave creada o con una llave falsa no guarda nada', async () => {
    const r = await atajo(`?url=${destino}`, 'stark_llave-falsa-de-prueba-0000');
    expect(r.status).toBe(401);
    expect(r.tipo).toMatch(/text\/plain/);
    expect(r.cache).toBe('no-store');
    expect((await atajo(`?url=${destino}`)).status).toBe(401);
  });

  it('la llave se crea con passkey, se muestra una vez y guarda el enlace en la bandeja', async () => {
    expect((await llamar('/api/private/compartir/llave', { method: 'POST' }, false)).status).toBe(401);
    const creada = await enviar('/api/private/compartir/llave', {});
    expect(creada.status).toBe(201);
    const llave: string = creada.body.llaveNueva;
    expect(llave).toMatch(/^stark_[A-Za-z0-9_-]{40,}$/);
    expect(creada.body.llave).toMatchObject({ activa: true, usada: null });
    const estado = await llamar('/api/private/compartir/llave');
    expect(JSON.stringify(estado.body)).not.toContain(llave);

    expect((await atajo('', llave, { method: 'GET' })).status).toBe(405);
    const r = await atajo(`?url=${destino}&title=${encodeURIComponent('Indecopi y el atajo')}`, llave);
    expect(r.status).toBe(201);
    expect(r.texto).toContain('Guardado en tu bandeja de STARK OS');
    const lista = (await llamar('/api/private/compartidos')).body.compartidos;
    expect(lista[0]).toMatchObject({ url: 'https://ejemplo.invalid/indecopi-atajo', titulo: 'Indecopi y el atajo' });
    expect((await llamar('/api/private/compartir/llave')).body.llave.usada).toBeTruthy();

    // También acepta el enlace en el cuerpo JSON y rechaza lo que no es https público.
    const json = await atajo('', llave, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://ejemplo.invalid/otra-nota' }) });
    expect(json.status).toBe(201);
    expect((await atajo(`?url=${encodeURIComponent('http://inseguro.pe/x')}`, llave)).status).toBe(400);

    // Cambiar la llave invalida la anterior; desactivarla corta el atajo.
    const otra = (await enviar('/api/private/compartir/llave', {})).body.llaveNueva;
    expect(otra).not.toBe(llave);
    expect((await atajo(`?url=${destino}`, llave)).status).toBe(401);
    expect((await atajo(`?url=${destino}`, otra)).status).toBe(201);
    const fuera = await llamar('/api/private/compartir/llave', { method: 'DELETE' });
    expect(fuera.body.llave.activa).toBe(false);
    expect((await atajo(`?url=${destino}`, otra)).status).toBe(401);

    for (const c of (await llamar('/api/private/compartidos')).body.compartidos) await llamar(`/api/private/compartidos/${c.id}`, { method: 'DELETE' });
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
