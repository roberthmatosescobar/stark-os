// 0.2 Intelligence: sincronización GitHub → D1, edición, radar, búsqueda y degradación ante caída.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';

type Estado = { respuesta: unknown; consultas: number; imagenes: number; disparos: { url: string; auth: string; cuerpo: any }[] };
let server: { url: string; stop: () => void; ediciones: Estado; fixture: any };
// Dispara el Cron Trigger como lo haría Cloudflare (wrangler dev --test-scheduled).
const cron = async (expresion = '*/30 * * * *') => {
  const antes = server.ediciones.consultas;
  await fetch(`${server.url}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent(expresion)}`);
  for (let i = 0; i < 40 && server.ediciones.consultas === antes; i++) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => setTimeout(r, 300));
  return server.ediciones.consultas - antes;
};
const get = (path: string) => fetch(server.url + path).then(async (r) => ({ status: r.status, headers: r.headers, body: (await r.json()) as any }));

beforeAll(async () => {
  server = await startServer(8793);
}, 120_000);
afterAll(() => server?.stop());

describe('edición', () => {
  it('la primera consulta trae la edición desde el repositorio y la guarda en D1', async () => {
    const { status, headers, body } = await get('/api/public/edicion');
    expect(status).toBe(200);
    expect(headers.get('cache-control')).toContain('public');
    expect(body.edicion.id).toBe(server.fixture.id);
    expect(body.edicion.fuentes.fallidas).toEqual([{ id: 'epoch-ai', nombre: 'Epoch AI', motivo: 'HTTP 503' }]);
    // Inicio: solo IA y en español.
    const enInicio = (a: any) => a.temas.includes('ia') && (a.idioma === 'es' || a.traducida);
    expect(body.portada).toHaveLength(server.fixture.articulos.filter((a: any) => a.portada && enInicio(a)).length);
    expect(body.destacadas.length).toBe(server.fixture.articulos.filter((a: any) => a.destacada && !a.portada && enInicio(a)).length);
    const primera = server.fixture.articulos.find((a: any) => a.portada && enInicio(a));
    expect(body.portada[0]).toMatchObject({ id: primera.id, titulo: primera.titulo, url: primera.url, medio: primera.medio, region: primera.region });
    expect(body.edicion.antiguedadMin).toBeGreaterThanOrEqual(0);
  });

  it('solo expone campos públicos', async () => {
    const { body } = await get('/api/public/edicion');
    expect(Object.keys(body.portada[0]).sort()).toEqual(
      ['destacada', 'enlace', 'fuente', 'id', 'idioma', 'imagen', 'medio', 'profundo', 'pais', 'portada', 'publicado', 'region', 'relacionadas', 'resumen', 'resumenGenerado', 'temas', 'titulo', 'tituloOriginal', 'traducida', 'url'].sort(),
    );
  });

  it('incluye el reverso validado y nunca texto del medio', async () => {
    const { body } = await get('/api/public/edicion');
    const a = body.portada.find((x: any) => x.id === server.fixture.articulos[0].id);
    expect(a.profundo).toEqual(server.fixture.articulos[0].profundo);
    expect(JSON.stringify(body)).not.toMatch(/textoFuente|textoCompleto/);
  });

  it('si GitHub cae, conserva la última edición válida', async () => {
    server.ediciones.respuesta = 'error';
    expect(await cron()).toBe(1);
    const { status, body } = await get('/api/public/edicion');
    expect(status).toBe(200);
    expect(body.edicion.id).toBe(server.fixture.id);
    server.ediciones.respuesta = server.fixture;
  });
});

describe('imágenes', () => {
  it('la app recibe una ruta propia, nunca la URL del medio', async () => {
    const { body } = await get('/api/public/radar');
    const conImagen = body.articulos.find((a: any) => a.id === server.fixture.articulos[0].id);
    expect(conImagen.imagen).toBe(`/api/public/imagen/${conImagen.id}`);
    expect(JSON.stringify(body)).not.toContain('/img.jpg');
    const visible = server.fixture.articulos.find((a: any) => !a.imagen && (a.idioma === 'es' || a.traducida));
    const sinImagen = body.articulos.find((a: any) => a.id === visible.id);
    expect(sinImagen.imagen).toBeNull();
  });

  it('el Worker sirve la imagen con tipo, caché y cabeceras seguras', async () => {
    const res = await fetch(`${server.url}/api/public/imagen/${server.fixture.articulos[0].id}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(res.headers.get('cache-control')).toContain('max-age=604800');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(1000);
  });

  it('no sirve lo que no es imagen, ni ids desconocidos, ni rutas raras', async () => {
    expect((await fetch(`${server.url}/api/public/imagen/${server.fixture.articulos[1].id}`)).status).toBe(404);
    // El Worker olvida la imagen rechazada: la app ya no la pide.
    await new Promise((r) => setTimeout(r, 300));
    const { body } = await get('/api/public/radar');
    expect(body.articulos.find((a: any) => a.id === server.fixture.articulos[1].id).imagen).toBeNull();
    expect((await fetch(`${server.url}/api/public/imagen/0000000000000000`)).status).toBe(404);
    expect((await fetch(`${server.url}/api/public/imagen/..%2F..%2Fetc`)).status).toBe(404);
  });
});

describe('radar', () => {
  it('cuenta por región y filtra', async () => {
    const todo = await get('/api/public/radar');
    // Radar muestra todo lo que está en español (lo no traducido nunca se ve).
    const visibles = server.fixture.articulos.filter((a: any) => a.idioma === 'es' || a.traducida);
    expect(todo.body.articulos).toHaveLength(visibles.length);
    const esperado = (r: string) => visibles.filter((a: any) => a.region === r).length;
    expect(todo.body.conteo).toEqual({ PE: esperado('PE'), LATAM: esperado('LATAM'), INT: esperado('INT') });
    const pe = await get('/api/public/radar?region=PE');
    expect(pe.body.articulos.every((a: any) => a.region === 'PE')).toBe(true);
    expect(pe.body.articulos).toHaveLength(esperado('PE'));
    const malo = await get('/api/public/radar?region=XX');
    expect(malo.body.region).toBeNull();
  });
});

describe('búsqueda', () => {
  it('encuentra por palabra sin importar tildes ni mayúsculas', async () => {
    const objetivo = server.fixture.articulos.find((a: any) => /openai/i.test(a.titulo));
    const { body } = await get('/api/public/buscar?q=OPENAI');
    expect(body.resultados.map((r: any) => r.id)).toContain(objetivo.id);
    const sunat = await get('/api/public/buscar?q=recaudacion');
    expect(sunat.body.resultados.some((r: any) => /recaudación/i.test(r.titulo))).toBe(true);
  });

  it('no deja pasar sintaxis de FTS ni consultas vacías', async () => {
    // Operadores de FTS5 se buscan como palabras comunes, sin error.
    expect((await get('/api/public/buscar?q=%22%20OR%20*%20NEAR(')).status).toBe(200);
    expect((await get('/api/public/buscar?q=%22%2A%22')).status).toBe(400);
    expect((await get('/api/public/buscar?q=a')).status).toBe(400);
    const raro = await get('/api/public/buscar?q=' + encodeURIComponent('openai" OR titulo:*'));
    expect(raro.status).toBe(200);
  });
});

describe('archivo y validación', () => {
  it('una edición nueva por el cron pasa a ser la actual', async () => {
    const nueva = structuredClone(server.fixture);
    nueva.id = '2026-12-05-0600';
    nueva.slot = '06:00';
    nueva.generado = new Date().toISOString();
    nueva.articulos = nueva.articulos.slice(5);
    server.ediciones.respuesta = nueva;
    expect(await cron()).toBe(1);
    const { body } = await get('/api/public/edicion');
    expect(body.edicion.id).toBe('2026-12-05-0600');
    expect(body.edicion.articulos).toBe(nueva.articulos.length);
    // Repetir el cron con la misma edición no duplica nada.
    await cron();
    const lista = await get('/api/public/ediciones');
    expect(lista.body.ediciones.filter((e: any) => e.id === '2026-12-05-0600')).toHaveLength(1);
    server.ediciones.respuesta = server.fixture;
  });

  it('lista las ediciones sincronizadas', async () => {
    const { body } = await get('/api/public/ediciones');
    expect(body.ediciones.map((e: any) => e.id)).toContain(server.fixture.id);
  });

  it('rechaza una instantánea con URL peligrosa y mantiene la anterior', async () => {
    const mala = structuredClone(server.fixture);
    mala.id = '2026-12-31-2359';
    mala.generado = '2026-12-31T23:59:00.000Z';
    mala.articulos[0].url = 'javascript:alert(1)';
    server.ediciones.respuesta = mala;
    expect(await cron()).toBe(1);
    const { body } = await get('/api/public/ediciones');
    expect(body.ediciones.map((e: any) => e.id)).not.toContain('2026-12-31-2359');
    server.ediciones.respuesta = server.fixture;
  });
});

describe('seis ediciones (0.3)', () => {
  it('el Cron Trigger lanza el workflow de la edición con el token del Worker', async () => {
    for (const expresion of ['52 9,16,23 * * *', '22 4,13,20 * * *']) {
      const antes = server.ediciones.disparos.length;
      await fetch(`${server.url}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent(expresion)}`);
      for (let i = 0; i < 40 && server.ediciones.disparos.length === antes; i++) await new Promise((r) => setTimeout(r, 100));
      const d = server.ediciones.disparos.at(-1)!;
      expect(d.url).toBe('/repos/roberthmatosescobar/stark-os/actions/workflows/edicion.yml/dispatches');
      expect(d.auth).toBe('Bearer token-de-prueba');
      expect(d.cuerpo).toEqual({ ref: 'main', inputs: { slot: 'auto' } });
    }
    await new Promise((r) => setTimeout(r, 300));
    const { body } = await get('/api/public/ediciones');
    expect(body.reloj.ultimoDisparo).toMatch(/ok \(intento 1\)$/);
    expect(JSON.stringify(body)).not.toContain('token-de-prueba');
  });

  it('«esperar» trae al instante la edición recién publicada', async () => {
    const nueva = structuredClone(server.fixture);
    nueva.id = '2026-12-06-0830';
    nueva.slot = '0830';
    nueva.generado = new Date(Date.now() + 1000).toISOString();
    server.ediciones.respuesta = nueva;
    await new Promise((r) => setTimeout(r, 21_000)); // respeta la pausa mínima de 20 s entre consultas
    const { body } = await get('/api/public/edicion?esperar=2026-12-06-0830');
    expect(body.edicion.id).toBe('2026-12-06-0830');
    expect(body.edicion.slot).toBe('0830');
    server.ediciones.respuesta = server.fixture;
  }, 40_000);
});
