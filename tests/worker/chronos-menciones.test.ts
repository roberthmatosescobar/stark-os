// Chronos 0.33 · libros que menciona cada libro: detección en el texto, verificación con Open Library y API. Datos sintéticos.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { DOMParser } from 'linkedom';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { candidatosMencion, elegirResultado, normalizarTitulo, type DocOL } from '../../worker/chronos-menciones';
import { conCursivas, validarCapitulo, type Bloque } from '../../worker/chronos-lector';
import { convertirEpub } from '../../src/lib/epub';

const cursiva = (x: string, t: string): Bloque => ({ k: 'p', x, c: [[x.indexOf(t), x.indexOf(t) + t.length]] });

describe('Cursivas', () => {
  it('el EPUB conserva qué partes van en cursiva y el capítulo las valida', () => {
    const epub = zipSync({
      'META-INF/container.xml': strToU8('<?xml version="1.0"?><container><rootfiles><rootfile full-path="c.opf"/></rootfiles></container>'),
      'c.opf': strToU8('<?xml version="1.0"?><package><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine></package>'),
      'a.xhtml': strToU8('<html><body><p>Leí  <i>El libro   sintético</i> de Ana Pérez y <span class="italic">otra</span> cosa.</p></body></html>'),
    });
    const b = convertirEpub(epub, new DOMParser() as never).capitulos[0].bloques[0];
    expect(b.x).toBe('Leí El libro sintético de Ana Pérez y otra cosa.');
    expect(b.c!.map(([a, z]) => b.x.slice(a, z))).toEqual(['El libro sintético', 'otra']);
    const v = validarCapitulo({ titulo: 'Uno', bloques: [b] });
    expect(typeof v === 'object' && v.bloques[0].c).toEqual(b.c);
    // Tramos fuera del texto se ignoran sin romper el capítulo.
    const malo = validarCapitulo({ titulo: 'Uno', bloques: [{ k: 'p', x: 'Hola', c: [[2, 9]] }] });
    expect(typeof malo === 'object' && malo.bloques[0].c).toBeUndefined();
  });
  it('parte un tramo en partes con y sin cursiva', () => {
    expect(conCursivas(0, 10, [[2, 4], [6, 12]])).toEqual([
      { desde: 0, hasta: 2, cursiva: false },
      { desde: 2, hasta: 4, cursiva: true },
      { desde: 4, hasta: 6, cursiva: false },
      { desde: 6, hasta: 10, cursiva: true },
    ]);
  });
});

describe('Detección de libros mencionados', () => {
  const caps = [
    {
      n: 0,
      titulo: 'Capítulo 1',
      bloques: [
        cursiva('Como explica en su libro Obra sintética conocida, todo empieza aquí.', 'Obra sintética conocida'),
        cursiva('Su novela Otra obra inventada (1987) es famosa.', 'Otra obra inventada'),
        cursiva('Miró el cuadro Paisaje sintético de Ana Pérez en el museo.', 'Paisaje sintético'),
        { k: 'p', x: '—¡Por favor, no! —gritó. Y luego escribió «Esto no es un título, es una frase larga que alguien dice».' } as Bloque,
        cursiva('Era un día muy bonito.', 'muy'),
        cursiva('El libro propio no se cuenta.', 'libro propio'),
      ],
    },
    { n: 1, titulo: 'Capítulo 2', bloques: [cursiva('Volvió a leer Obra sintética conocida de Ana Pérez.', 'Obra sintética conocida')] },
  ];
  it('encuentra títulos con pista cerca, cuenta repeticiones y descarta ruido', () => {
    const r = candidatosMencion(caps, 'Libro propio');
    expect(r.map((c) => c.titulo)).toEqual(['Obra sintética conocida', 'Otra obra inventada']);
    expect(r[0]).toMatchObject({ n: 0, b: 0, donde: 'Capítulo 1', veces: 2, autor: 'Ana Pérez' });
    expect(r[0].fragmento).toContain('en su libro');
    expect(r[1].puntos).toBeGreaterThanOrEqual(6); // «novela» + año entre paréntesis
  });
  it('normaliza títulos para comparar', () => {
    expect(normalizarTitulo('El Cisne negro: el impacto…')).toBe('cisne negro el impacto');
  });
  it('solo acepta un resultado de Open Library si coincide el título (o una edición) y el autor', () => {
    const docs: DocOL[] = [
      { key: '/works/OL1W', title: 'Otra cosa', author_name: ['Ana Pérez'] },
      { key: '/works/OL2W', title: 'Known Synthetic Work', author_name: ['Ana Pérez'], first_publish_year: 1999, editions: { docs: [{ title: 'Obra sintética conocida', publisher: ['Editorial'] }] } },
    ];
    expect(elegirResultado('Obra sintética conocida', 'Ana Pérez', docs)).toMatchObject({ autor: 'Ana Pérez', anio: 1999, enlace: 'https://openlibrary.org/works/OL2W', editorial: 'Editorial' });
    expect(elegirResultado('Obra sintética conocida', 'Luis Gómez', docs)).toBeNull(); // otro autor
    expect(elegirResultado('Obra', null, docs)).toBeNull(); // título distinto
    expect(elegirResultado('Obra sintética conocida', null, docs)).not.toBeNull(); // sin autor: título exacto de varias palabras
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
  server = await startServer(8861);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('API de libros mencionados', () => {
  let id = '';
  it('verifica candidatos: guarda con datos de Open Library o sin verificar (si la pista es fuerte) y no repite', async () => {
    id = (await post('/api/private/chronos/libro', { cliente_id: uid(), titulo: 'Libro con menciones', autor: 'Autora Sintética' })).body.libro.id;
    const base = `/api/private/chronos/libro/${id}`;
    const cands = [
      { titulo: 'Obra sintética conocida', autor: 'Autora Real Sintética', n: 0, b: 2, donde: 'Capítulo 1', fragmento: 'Como explica en su libro…', veces: 2, puntos: 5 },
      { titulo: 'Obra sin datos', autor: null, n: 1, b: 0, donde: 'Capítulo 2', fragmento: 'su novela…', veces: 1, puntos: 3 },
      { titulo: 'Ruido débil', autor: null, n: 1, b: 3, donde: 'Capítulo 2', fragmento: 'x', veces: 1, puntos: 2 },
    ];
    const r = (await post(`${base}/menciones/verificar`, { candidatos: cands, fin: true, total: 3 })).body;
    expect(r).toMatchObject({ nuevas: 2, verificados: 1 });
    const l = (await llamar(`${base}/menciones`)).body;
    expect(l.busqueda).toMatchObject({ candidatos: 3, verificados: 1 });
    const [a, b] = l.menciones;
    expect(a).toMatchObject({ titulo: 'Obra sintética conocida', autor: 'Autora Real Sintética', anio: 1999, titulo_ol: 'Known Synthetic Work', editorial: 'Editorial en español', isbn: '9780000000002', enlace: 'https://openlibrary.org/works/OL123W', verificado: true, estado: 'pendiente', origen: 'auto', n: 0, b: 2, veces: 2 });
    expect(b).toMatchObject({ titulo: 'Obra sin datos', anio: null, enlace: null, verificado: false });
    expect((await post(`${base}/menciones/verificar`, { candidatos: cands })).body.nuevas).toBe(0); // ya están
    expect((await post(`${base}/menciones/confirmar-verificadas`, {})).body.confirmadas).toBe(1);
    expect((await post(`/api/private/chronos/mencion/${b.id}`, { estado: 'descartado' })).body.estado).toBe('descartado');
    expect((await post(`/api/private/chronos/mencion/${b.id}`, { estado: 'inventado' })).status).toBe(400);
    const l2 = (await llamar(`${base}/menciones`)).body.menciones;
    expect(l2.map((m: any) => m.estado)).toEqual(['confirmado', 'descartado']);
  });

  it('búsqueda manual en Open Library y guardar desde el lector, con o sin datos', async () => {
    const base = `/api/private/chronos/libro/${id}`;
    const o = (await llamar('/api/private/chronos/obras?q=Obra%20sint%C3%A9tica%20conocida')).body.resultados;
    expect(o[0]).toMatchObject({ titulo: 'Obra sintética conocida', autor: 'Autora Real Sintética', anio: 1999, enlace: 'https://openlibrary.org/works/OL123W' });
    expect((await llamar('/api/private/chronos/obras?q=a')).status).toBe(400);
    const manual = await post(`${base}/mencion`, { cliente_id: uid(), titulo: 'Obra solo mía', n: 1, b: 4, donde: 'Capítulo 2', fragmento: 'Obra solo mía' });
    expect(manual.body.id).toBeTruthy();
    // Un enlace que no es de Open Library no se guarda.
    await post(`${base}/mencion`, { cliente_id: uid(), titulo: 'Otra manual', enlace: 'https://ejemplo.com/x' });
    const l = (await llamar(`${base}/menciones`)).body.menciones;
    expect(l.find((m: any) => m.titulo === 'Obra solo mía')).toMatchObject({ origen: 'manual', estado: 'confirmado', verificado: false, n: 1, b: 4 });
    expect(l.find((m: any) => m.titulo === 'Otra manual').enlace).toBeNull();
    // Marcar a mano una que ya existe (descartada) la confirma, sin duplicarla.
    expect((await post(`${base}/mencion`, { cliente_id: uid(), titulo: 'Obra sin datos' })).body.unida).toBe(true);
    const l2 = (await llamar(`${base}/menciones`)).body.menciones;
    expect(l2.filter((m: any) => m.titulo === 'Obra sin datos')).toHaveLength(1);
    expect(l2.find((m: any) => m.titulo === 'Obra sin datos').estado).toBe('confirmado');
    // Van en el respaldo.
    const resp = (await llamar('/api/private/chronos/respaldo')).body.respaldo;
    expect(resp.datos.ch_mencion.length).toBe(4);
    expect(resp.datos.ch_mencion_busqueda[0].libro_id).toBe(id);
  });
});
