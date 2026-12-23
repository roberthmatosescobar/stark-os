// Chronos 0.33 · lector como el Kindle: diccionario (Wikcionario), saltos por porcentaje, X-Ray básico, avance en %,
// sesiones del lector, marcadores, consulta y traducción. Datos sintéticos; Wikcionario y Wikipedia simulados.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { leerWikcionario, limpiarWiki } from '../../worker/chronos-consulta';
import { nombresFrecuentes, posicionDePorcentaje } from '../../src/components/LectorChronos';
import { avanceDe } from '../../src/lib/chronos';
import { paqueteMinimo } from './chronos.test';

describe('Diccionario (Wikcionario)', () => {
  it('limpia el wikitexto: enlaces, ámbitos, cursivas y referencias', () => {
    expect(limpiarWiki("{{csem|cantidad}}: Que se toma [[entero]] o en su [[totalidad|conjunto]]. ''Hola''<ref>x</ref>")).toBe('(cantidad): Que se toma entero o en su conjunto. Hola');
  });
  it('lee solo la sección en español, con etimología, categorías y acepciones', () => {
    const w =
      "== {{lengua|es}} ==\n=== Etimología ===\n{{etimología|la|totus|todo entero}}.\n=== {{adjetivo indefinido|es}} ===\n;1 {{csem|cantidad}}: Que se toma [[entero]].\n;2: Otra acepción.\n=== Traducciones ===\n;9: no cuenta\n== {{lengua|pt}} ==\n=== {{adjetivo|pt}} ===\n;1: Inteiro.\n";
    expect(leerWikcionario('todo', w)).toEqual({
      palabra: 'todo',
      etimologia: 'Del latín totus («todo entero»).',
      entradas: [{ categoria: 'Adjetivo indefinido', acepciones: ['(cantidad): Que se toma entero.', 'Otra acepción.'] }],
      lema: null,
    });
    expect(leerWikcionario('casa', '== {{lengua|en}} ==\n;1: House.')).toBeNull();
  });
  it('una forma flexiva apunta a su lema', () => {
    const w = '== {{lengua|es}} ==\n=== Forma flexiva ===\n==== {{forma adjetivo|es}} ====\n;1: {{f.adj2|todo|masculino plural}}.\n';
    expect(leerWikcionario('todos', w)?.lema).toBe('todo');
    const w2 = '== {{lengua|es}} ==\n=== Forma flexiva ===\n==== {{forma adjetivo|es}} ====\n;1: {{f.adj2|todo}}.\n';
    expect(leerWikcionario('todos', w2)?.lema).toBe('todo');
  });
});

describe('Saltos, X-Ray y avance', () => {
  it('un porcentaje del libro cae en su capítulo y carácter', () => {
    expect(posicionDePorcentaje([100, 300], 0)).toEqual({ n: 0, resto: 0 });
    expect(posicionDePorcentaje([100, 300], 50)).toEqual({ n: 1, resto: 100 });
    expect(posicionDePorcentaje([100, 300], 100)).toEqual({ n: 1, resto: 300 });
  });
  it('X-Ray: cuenta nombres propios que no abren oración y descarta palabras comunes', () => {
    const p = (x: string) => ({ k: 'p' as const, x });
    const caps = [
      { n: 0, bloques: [p('Ayer vio a Ana Pérez y luego a Ana Pérez otra vez.'), p('Dijo que Ana Pérez y Luis vendrían con Luis.')] },
      { n: 1, bloques: [p('Más tarde Ana Pérez llamó. Ana no contestó a Luis ni a Luis.')] },
    ];
    const x = nombresFrecuentes(caps);
    expect(x.map((y) => [y.nombre, y.veces])).toEqual([
      ['Ana Pérez', 4],
      ['Luis', 4],
    ]);
    expect(x[0].lugares).toEqual([
      { n: 0, b: 0 },
      { n: 0, b: 1 },
      { n: 1, b: 0 },
    ]);
  });
  it('avance: por páginas si hay total; si no, el porcentaje guardado', () => {
    expect(avanceDe({ pagina_actual: 50, paginas_total: 200, porcentaje: 99 })).toBe(25);
    expect(avanceDe({ pagina_actual: 0, paginas_total: null, porcentaje: 12.7 })).toBe(12);
    expect(avanceDe({ pagina_actual: 0, paginas_total: null, porcentaje: null })).toBeNull();
  });
});

let server: any;
let cookie = '';
const llamar = (path: string, init: RequestInit = {}) =>
  fetch(server.url + path, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie, ...(init.headers ?? {}) } }).then(
    async (r) => ({ status: r.status, body: (await r.json().catch(() => null)) as any }),
  );
const post = (path: string, body: unknown) => llamar(path, { method: 'POST', body: JSON.stringify(body) });
const uid = () => crypto.randomUUID();

beforeAll(async () => {
  server = await startServer(8871);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('API del lector como el Kindle', () => {
  it('avance en porcentaje (como la app de Kindle), con o sin total de páginas', async () => {
    const sin = (await post('/api/private/chronos/libro', { cliente_id: uid(), titulo: 'Sin total', autor: 'Autora Sintética' })).body.libro.id;
    let r = (await post(`/api/private/chronos/libro/${sin}/avance`, { cliente_id: uid(), porcentaje: '12,5'.replace(',', '.'), minutos: 20 })).body;
    expect(r).toMatchObject({ porcentaje: 12.5, estado: 'leyendo', pagina: 0 });
    expect((await post(`/api/private/chronos/libro/${sin}/avance`, { cliente_id: uid(), porcentaje: 140 })).status).toBe(400);
    const f = (await llamar(`/api/private/chronos/libro/${sin}`)).body;
    expect(f.libro.porcentaje).toBe(12.5);
    expect(f.sesiones[0].minutos).toBe(20);
    const con = (await post('/api/private/chronos/libro', { cliente_id: uid(), titulo: 'Con total', autor: 'Autora Sintética', paginas_total: 200 })).body.libro.id;
    r = (await post(`/api/private/chronos/libro/${con}/avance`, { cliente_id: uid(), porcentaje: 50 })).body;
    expect(r).toMatchObject({ pagina: 100, porcentaje: 50 });
    r = (await post(`/api/private/chronos/libro/${con}/avance`, { cliente_id: uid(), pagina: 150 })).body;
    expect(r.porcentaje).toBe(75);
    r = (await post(`/api/private/chronos/libro/${sin}/avance`, { cliente_id: uid(), terminar: true })).body;
    expect(r).toMatchObject({ estado: 'terminado', porcentaje: 100 });
  });

  it('marcadores: se ponen y se quitan en el mismo lugar; leer actualiza el % del libro', async () => {
    const paquete = paqueteMinimo({ id: 'CH-KINDLE', libro: { titulo: 'Libro Kindle sintético', autor: 'Autor Sintético' } });
    server.ediciones.chronos.push({ path: 'chronos/libros/CH-KINDLE.json', sha: 'k1', contenido: JSON.stringify(paquete) });
    const bloques = [
      { k: 'h', x: 'Uno' },
      { k: 'p', x: 'Texto sintético del capítulo uno con varias palabras.' },
    ];
    server.ediciones.textosDirs.push({ path: 'chronos/textos/CH-KINDLE', sha: 'kd1' });
    server.ediciones.textos.push({ path: 'chronos/textos/CH-KINDLE/indice.json', sha: 'ki', contenido: JSON.stringify({ formato: 'stark-chronos-texto/1', libro: 'CH-KINDLE', capitulos: [{ n: 0, titulo: 'Uno', caracteres: 56, archivo: 'c000.json' }, { n: 1, titulo: 'Dos', caracteres: 56, archivo: 'c001.json' }] }) });
    server.ediciones.textos.push({ path: 'chronos/textos/CH-KINDLE/c000.json', sha: 'k0', contenido: JSON.stringify({ titulo: 'Uno', bloques }) });
    server.ediciones.textos.push({ path: 'chronos/textos/CH-KINDLE/c001.json', sha: 'k01', contenido: JSON.stringify({ titulo: 'Dos', bloques }) });
    await post('/api/private/chronos/sincronizar', {});
    const id = (await llamar('/api/private/chronos')).body.libros.find((l: any) => l.paquete_id === 'CH-KINDLE').id;
    const base = `/api/private/chronos/libro/${id}`;
    const m = (await post(`${base}/marcador`, { cliente_id: uid(), n: 0, b: 1, texto: 'Texto sintético…' })).body.marcador;
    expect(m).toMatchObject({ n: 0, b: 1, texto: 'Texto sintético…' });
    expect((await llamar(`${base}/texto`)).body.marcadores).toHaveLength(1);
    expect((await post(`${base}/marcador`, { n: 0, b: 1 })).body.quitado).toBe(m.id);
    expect((await llamar(`${base}/texto`)).body.marcadores).toHaveLength(0);
    expect((await post(`${base}/marcador`, { n: -1, b: 0 })).status).toBe(400);
    await post(`${base}/marcador`, { cliente_id: uid(), n: 1, b: 1, texto: 'Otro' });
    // Leer en el lector deja el libro «leyendo» con su porcentaje (para la biblioteca y «Seguir leyendo»).
    await post(`${base}/posicion`, { n: 1, b: 0 });
    const l = (await llamar('/api/private/chronos')).body.libros.find((x: any) => x.id === id);
    expect(l).toMatchObject({ estado: 'leyendo', porcentaje: 50 });
    const resp = (await llamar('/api/private/chronos/respaldo')).body.respaldo;
    expect(resp.datos.ch_marcador).toHaveLength(1);
    expect(resp.datos.ch_libro.find((x: any) => x.id === id).porcentaje).toBe(50);
  });

  it('consulta: diccionario (sigue la forma flexiva a su lema), Wikipedia y traducción sin IA disponible', async () => {
    const d = (await llamar('/api/private/chronos/consulta?tipo=diccionario&q=Todos')).body;
    expect(d.diccionario).toMatchObject({ palabra: 'todo', forma: 'todos', etimologia: 'Del latín totus («todo entero»).' });
    expect(d.diccionario.entradas[0]).toEqual({ categoria: 'Adjetivo indefinido', acepciones: ['(cantidad): Que se toma entero o en su conjunto.', 'Usado para intensificar.'] });
    expect(d.enlace).toBe('https://es.wiktionary.org/wiki/todo');
    expect((await llamar('/api/private/chronos/consulta?tipo=diccionario&q=zzzz')).body.diccionario).toBeNull();
    const w = (await llamar('/api/private/chronos/consulta?tipo=wikipedia&q=Galileo%20Galilei')).body.wikipedia;
    expect(w).toEqual({ titulo: 'Galileo Galilei', resumen: 'Astrónomo sintético de prueba.', desambiguacion: false, enlace: 'https://es.m.wikipedia.org/wiki/Galileo_Galilei' });
    expect((await llamar('/api/private/chronos/consulta?tipo=wikipedia&q=Nada%20sint%C3%A9tico')).body.wikipedia).toBeNull();
    expect((await llamar('/api/private/chronos/consulta?tipo=otro&q=x')).status).toBe(400);
    const t = await post('/api/private/chronos/traducir', { texto: 'Hola', a: 'en' });
    expect(t.status).toBe(503);
    expect(t.body.message).toMatch(/no está disponible/);
  });
});

describe('Ritmo en % desde el lector', () => {
  it('la sesión del lector guarda de qué % a qué % leíste y la ficha estima cuándo terminas', async () => {
    const id = (await post('/api/private/chronos/libro', { cliente_id: uid(), titulo: 'EPUB sin páginas', autor: 'Autora Sintética' })).body.libro.id;
    await post(`/api/private/chronos/libro/${id}/avance`, { cliente_id: uid(), porcentaje: 10, porcentaje_desde: 0, minutos: 30 });
    await post(`/api/private/chronos/libro/${id}/avance`, { cliente_id: uid(), porcentaje: 24, porcentaje_desde: 10, minutos: 40 });
    const f = (await llamar(`/api/private/chronos/libro/${id}`)).body;
    expect(f.ritmo.pct_dia).toBe(1.7); // 24 % en 14 días
    expect(f.ritmo.fecha_estimada).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const resp = (await llamar('/api/private/chronos/respaldo')).body.respaldo;
    const s = resp.datos.ch_sesion.filter((x: any) => x.libro_id === id);
    expect(s.map((x: any) => [x.pct_desde, x.pct_hasta]).sort()).toEqual([
      [0, 10],
      [10, 24],
    ]);
  });
});
