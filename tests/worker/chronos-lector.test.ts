// Chronos 0.32 · lector: reglas puras, conversión de EPUB y API (texto subido, texto del repositorio, posición y
// resaltados de 5 colores). Solo datos sintéticos.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { DOMParser } from 'linkedom';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { COLORES, porcentajeLeido, rangosEnBloque, textoEntre, tramos, validarCapitulo, validarIndice, validarResaltado, type Bloque } from '../../worker/chronos-lector';
import { convertirEpub } from '../../src/lib/epub';
import { paqueteMinimo } from './chronos.test';
import { minutosRestantes, paginaEfectiva, ubicacion } from '../../src/components/LectorChronos';

const bloques: Bloque[] = [
  { k: 'h', x: 'Capítulo uno' },
  { k: 'p', x: 'Primer párrafo de prueba.' },
  { k: 'p', x: 'Segundo párrafo sintético.' },
];

describe('Reglas del lector', () => {
  it('los cinco colores del Kindle, en su orden', () => {
    expect(COLORES).toEqual(['aguamarina', 'rosa', 'naranja', 'amarillo', 'verde']);
  });
  it('valida capítulos: texto plano, tipos conocidos y caracteres contados', () => {
    const v = validarCapitulo({ titulo: 'Uno', bloques });
    expect(typeof v === 'object' && v.caracteres).toBe(bloques.reduce((a, b) => a + b.x.length, 0));
    expect(validarCapitulo({ titulo: 'Uno', bloques: [{ k: 'img', x: 'a' }] })).toMatch(/./);
    expect(validarCapitulo({ titulo: '', bloques })).toMatch(/./);
    expect(validarCapitulo({ titulo: 'Uno', bloques: [] })).toMatch(/./);
  });
  it('un resaltado guarda el texto exacto, aunque cruce párrafos, y exige uno de los 5 colores', () => {
    expect(textoEntre(bloques, 1, 7, 2, 7)).toBe('párrafo de prueba.\nSegundo');
    const v = validarResaltado({ n: 0, b: 1, ini: 0, b2: 1, fin: 6, color: 'rosa' }, bloques);
    expect(typeof v === 'object' && v.texto).toBe('Primer');
    expect(validarResaltado({ n: 0, b: 1, ini: 0, b2: 1, fin: 6, color: 'azul' }, bloques)).toBe('Elige aguamarina, rosa, naranja, amarillo o verde.');
    expect(validarResaltado({ n: 0, b: 1, ini: 5, b2: 1, fin: 2, color: 'rosa' }, bloques)).toMatch(/./);
    expect(validarResaltado({ n: 0, b: 1, ini: 0, b2: 9, fin: 2, color: 'rosa' }, bloques)).toMatch(/./);
  });
  it('tramos: el resaltado más reciente gana donde se cruzan', () => {
    const t = tramos(10, [
      { desde: 0, hasta: 6, id: 'a', color: 'amarillo' },
      { desde: 4, hasta: 8, id: 'b', color: 'verde' },
    ]);
    expect(t).toEqual([
      { desde: 0, hasta: 4, id: 'a', color: 'amarillo' },
      { desde: 4, hasta: 8, id: 'b', color: 'verde' },
      { desde: 8, hasta: 10 },
    ]);
    expect(rangosEnBloque(2, 26, [{ id: 'x', b: 1, ini: 3, b2: 3, fin: 4, color: 'rosa' }])).toEqual([{ id: 'x', color: 'rosa', desde: 0, hasta: 26 }]);
  });
  it('porcentaje leído por caracteres, como el Kindle', () => {
    expect(porcentajeLeido([100, 100], 0, 0, null)).toBe(0);
    expect(porcentajeLeido([100, 100], 1, 0, null)).toBe(50);
    expect(porcentajeLeido([100, 300], 1, 1, [{ k: 'p', x: 'x'.repeat(100) }, { k: 'p', x: 'y'.repeat(200) }])).toBe(50);
    expect(porcentajeLeido([], 0, 0, null)).toBe(0);
  });
  it('índice del repositorio: formato, id y capítulos en orden', () => {
    const ok = { formato: 'stark-chronos-texto/1', libro: 'CH-PRUEBA', capitulos: [{ n: 0, titulo: 'Uno', caracteres: 10, archivo: 'c000.json' }] };
    expect(typeof validarIndice(ok, 'chronos/textos/CH-PRUEBA')).toBe('object');
    expect(validarIndice({ ...ok, formato: 'otro' }, '')).toMatch(/formato/);
    expect(validarIndice({ ...ok, capitulos: [{ ...ok.capitulos[0], n: 1 }] }, '')).toMatch(/orden/);
    expect(validarIndice({ ...ok, capitulos: [{ ...ok.capitulos[0], archivo: '../x.json' }] }, '')).toMatch(/archivo/);
  });
  it('pie del lector: ubicación, tiempo solo con velocidad medida y página según el sistema', () => {
    expect(ubicacion(0)).toBe(1);
    expect(ubicacion(1500)).toBe(11);
    expect(minutosRestantes(10_000, { chars: 1000, ms: 60_000 })).toBeNull(); // poca lectura: aún aprende
    expect(minutosRestantes(10_000, { chars: 5000, ms: 5 * 60_000 })).toBe(10);
    expect(paginaEfectiva({ pagina: 'sepia', sistema: false }, true)).toBe('sepia');
    expect(paginaEfectiva({ pagina: 'sepia', sistema: true }, true)).toBe('negro');
    expect(paginaEfectiva({ pagina: 'sepia', sistema: true }, false)).toBe('blanco');
  });
});

export function epubSintetico(): Uint8Array {
  const xhtml = (t: string, p: string[]) =>
    `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title><style>p{}</style></head><body><h1>${t}</h1>${p.map((x) => `<p>${x}</p>`).join('')}<script>alert(1)</script></body></html>`;
  return zipSync({
    mimetype: strToU8('application/epub+zip'),
    'META-INF/container.xml': strToU8('<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>'),
    'OEBPS/content.opf': strToU8(
      `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Libro sintético</dc:title><dc:creator>Autora Sintética</dc:creator></metadata>
      <manifest><item id="c1" href="t/c1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="t/c2.xhtml" media-type="application/xhtml+xml"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/></manifest>
      <spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>`,
    ),
    'OEBPS/toc.ncx': strToU8('<?xml version="1.0"?><ncx><navMap><navPoint><navLabel><text>Primero</text></navLabel><content src="t/c1.xhtml"/></navPoint></navMap></ncx>'),
    'OEBPS/t/c1.xhtml': strToU8(xhtml('Capítulo uno', ['Uno <b>con</b> negrita.', 'Dos &amp; tres.'])),
    'OEBPS/t/c2.xhtml': strToU8(xhtml('Capítulo dos', ['Cuatro.', '<img src="x.png" onerror="alert(1)"/>Cinco.'])),
  });
}

describe('EPUB', () => {
  it('se convierte en capítulos de texto plano: sin HTML, sin scripts, con el índice', () => {
    const l = convertirEpub(epubSintetico(), new DOMParser() as never);
    expect(l.titulo).toBe('Libro sintético');
    expect(l.autor).toBe('Autora Sintética');
    expect(l.capitulos.map((c) => c.titulo)).toEqual(['Primero', 'Capítulo dos']);
    expect(l.capitulos[0].bloques).toEqual([
      { k: 'h', x: 'Capítulo uno' },
      { k: 'p', x: 'Uno con negrita.' },
      { k: 'p', x: 'Dos & tres.' },
    ]);
    expect(JSON.stringify(l)).not.toMatch(/alert|<|onerror/);
  });
  it('rechaza lo que no es un EPUB', () => {
    expect(() => convertirEpub(zipSync({ 'a.txt': strToU8('hola') }), new DOMParser() as never)).toThrow(/EPUB/);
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
  server = await startServer(8851);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('API del lector', () => {
  let id = '';
  it('sube el texto por capítulos, en orden, y lo lee de vuelta', async () => {
    id = (await post('/api/private/chronos/libro', { cliente_id: uid(), titulo: 'Libro sintético', autor: 'Autora Sintética', formato: 'epub', paginas_total: 100 })).body.libro.id;
    const base = `/api/private/chronos/libro/${id}`;
    expect((await llamar(`${base}`)).body.lector).toMatchObject({ disponible: false, capitulos: 0 });
    const carga = uid();
    const c0 = { carga, n: 0, total: 2, archivo: 'libro.epub', titulo: 'Uno', bloques };
    expect((await post(`${base}/texto`, { ...c0, n: 1 })).status).toBe(409); // falta el capítulo 1
    expect((await post(`${base}/texto`, c0)).body).toMatchObject({ recibidos: 1, completo: false });
    expect((await post(`${base}/texto`, { carga, n: 0, total: 2, titulo: 'Uno', bloques })).body.recibidos).toBe(1); // n=0 reinicia la carga
    expect((await post(`${base}/texto`, { carga: uid(), n: 1, total: 2, titulo: 'Dos', bloques })).status).toBe(409); // otra carga
    expect((await post(`${base}/texto`, { carga, n: 1, total: 2, titulo: 'Dos', bloques: [{ k: 'p', x: '<b>texto</b>' }] })).body).toMatchObject({ recibidos: 2, completo: true });
    const t = (await llamar(`${base}/texto`)).body;
    expect(t.info).toMatchObject({ origen: 'epub', capitulos: 2, recibidos: 2 });
    expect(t.indice.map((c: any) => c.titulo)).toEqual(['Uno', 'Dos']);
    const c1 = (await llamar(`${base}/texto/1`)).body;
    expect(c1.bloques[0].x).toBe('<b>texto</b>'); // se guarda como texto; la app lo dibuja como texto
    expect((await llamar(`${base}/texto/7`)).status).toBe(404);
    expect((await llamar(`${base}`)).body.lector).toMatchObject({ disponible: true, capitulos: 2, origen: 'epub' });
  });

  it('posición y porcentaje; resaltados con 5 colores, idempotentes, editables y borrables', async () => {
    const base = `/api/private/chronos/libro/${id}`;
    const p = (await post(`${base}/posicion`, { n: 1, b: 0 })).body;
    expect(p.porcentaje).toBeGreaterThan(40);
    expect((await post(`${base}/posicion`, { n: 9, b: 0 })).status).toBe(400);
    const cid = uid();
    const r = (await post(`${base}/resaltado`, { cliente_id: cid, n: 0, b: 1, ini: 0, b2: 1, fin: 6, color: 'aguamarina' })).body.resaltado;
    expect(r).toMatchObject({ id: cid, texto: 'Primer', color: 'aguamarina' });
    expect((await post(`${base}/resaltado`, { cliente_id: cid, n: 0, b: 1, ini: 0, b2: 1, fin: 6, color: 'aguamarina' })).body.repetido).toBe(true);
    expect((await post(`${base}/resaltado`, { cliente_id: uid(), n: 0, b: 1, ini: 0, b2: 1, fin: 6, color: 'morado' })).status).toBe(400);
    for (const color of ['rosa', 'naranja', 'amarillo', 'verde'])
      expect((await post(`/api/private/chronos/resaltado/${cid}`, { color })).body.resaltado.color).toBe(color);
    expect((await post(`/api/private/chronos/resaltado/${cid}`, { nota: 'Para CAENE' })).body.resaltado.nota).toBe('Para CAENE');
    const t = (await llamar(`${base}/texto`)).body;
    expect(t.posicion).toMatchObject({ n: 1, b: 0 });
    expect(t.resaltados).toHaveLength(1);
    expect((await llamar(`${base}`)).body.lector.resaltados).toBe(1);
    expect((await post(`/api/private/chronos/resaltado/${cid}`, { borrar: true })).body.borrado).toBe(true);
    expect((await llamar(`${base}/texto`)).body.resaltados).toHaveLength(0);
    await post(`/api/private/chronos/resaltado/${cid}`, { restaurar: true });
    // Los resaltados y la posición van en el respaldo.
    const resp = (await llamar('/api/private/chronos/respaldo')).body.respaldo;
    expect(resp.datos.ch_resaltado.map((x: any) => x.id)).toContain(cid);
    expect(resp.datos.ch_lectura.map((x: any) => x.libro_id)).toContain(id);
  });

  it('el texto de los libros que ya tienes llega del repositorio privado y cada capítulo se trae al abrirlo', async () => {
    const paquete = paqueteMinimo({ id: 'CH-LECTOR', libro: { titulo: 'Libro del repositorio', autor: 'Autor Sintético' } });
    server.ediciones.chronos.push({ path: 'chronos/libros/CH-LECTOR.json', sha: 'p1', contenido: JSON.stringify(paquete) });
    const indice = { formato: 'stark-chronos-texto/1', libro: 'CH-LECTOR', capitulos: [{ n: 0, titulo: 'Inicio', caracteres: 51, archivo: 'c000.json' }] };
    server.ediciones.textosDirs.push({ path: 'chronos/textos/CH-LECTOR', sha: 'd1' });
    server.ediciones.textos.push({ path: 'chronos/textos/CH-LECTOR/indice.json', sha: 'i1', contenido: JSON.stringify(indice) });
    server.ediciones.textos.push({ path: 'chronos/textos/CH-LECTOR/c000.json', sha: 'c1', contenido: JSON.stringify({ titulo: 'Inicio', bloques }) });
    const s = (await post('/api/private/chronos/sincronizar', {})).body.resultado;
    expect(s.cargados).toContain('CH-LECTOR (texto)');
    const libro = (await llamar('/api/private/chronos')).body.libros.find((l: any) => l.paquete_id === 'CH-LECTOR');
    const f = (await llamar(`/api/private/chronos/libro/${libro.id}`)).body;
    expect(f.lector).toMatchObject({ disponible: true, origen: 'repo', capitulos: 1 });
    const c = (await llamar(`/api/private/chronos/libro/${libro.id}/texto/0`)).body;
    expect(c.bloques).toEqual(bloques);
    // Sin cambios en el repositorio, no se vuelve a cargar.
    expect((await post('/api/private/chronos/sincronizar', {})).body.resultado.cargados).not.toContain('CH-LECTOR (texto)');
  });
});
