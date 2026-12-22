import { expect, test, type Page } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';

// Chronos 0.32: lector del libro completo con las opciones del Kindle (5 colores, color de página, progreso) y
// subida del EPUB. Todo sintético.
test.use({ serviceWorkers: 'block' });
const shots = process.env.SHOTS_DIR;
const ahora = '2027-01-11T15:00:00.000Z';
const libro = {
  id: 'CH-L', titulo: 'Libro sintético', autor: 'Autora Sintética', subtitulo: null, edicion: null, isbn: null, idioma: null, etiquetas: [], formato: 'epub', ronda: 1, tiene_portada: false,
  archivado: null, borrado: null, creado: ahora, actualizado: ahora, colecciones: [], idea: null, n_notas: 0, n_ideas: 1, paginas_total: 200, pagina_actual: 0, estado: 'leyendo',
  ultima_lectura: ahora, area: 'personal', paquete_id: 'CH-L',
};
const parrafo = (i: number) => `Párrafo sintético número ${i} con texto de relleno para leer y resaltar en la prueba del lector de Chronos.`;
const capitulos = [
  { n: 0, titulo: 'Uno', bloques: [{ k: 'h', x: 'Capítulo uno' }, ...Array.from({ length: 30 }, (_, i) => ({ k: 'p', x: parrafo(i) }))] },
  { n: 1, titulo: 'Dos', bloques: [{ k: 'h', x: 'Capítulo dos' }, { k: 'p', x: parrafo(99) }] },
];
const caracteres = capitulos.map((c) => c.bloques.reduce((a, b) => a + b.x.length, 0));
const palabras = (n: number) => Array.from({ length: n }, (_, i) => `palabra${i}`).join(' ');

async function preparar(page: Page, conTexto: boolean) {
  const env: { resaltados: any[]; posicion: any[]; subidos: any[] } = { resaltados: [], posicion: [], subidos: [] };
  await page.route('**/api/private/chronos', (r) => r.fulfill({ json: { ok: true, libros: [libro], colecciones: [], semana: { desde: '2027-01-05', paginas: 0, sesiones: 0, dias: 0 }, notas: 0, sync: null, sync_configurado: true } }));
  await page.route(/\/api\/private\/chronos\/libro\/CH-L$/, (r) =>
    r.fulfill({
      json: {
        ok: true, libro, notas: [], sesiones: [], paginas_leidas: 0, plan_enviado: [], casos: [], parecidas: {}, ritmo: null,
        paquete: { version: '1.1', origen: 'paquete', datos: { formato: 'stark-chronos-libro/1', id: 'CH-L', version: '1.1', libro: { titulo: libro.titulo, autor: libro.autor }, tesis: 'Tesis.', ideas: [{ id: 'i', titulo: 'Idea', materialidad: 'nucleo', que_dice: 'x' }], resumen_extenso: [{ n: '1', titulo: 'Parte uno', texto: palabras(6500) }] } },
        lector: conTexto || env.subidos.length ? { disponible: true, capitulos: 2, origen: conTexto ? 'repo' : 'epub', incompleto: false, porcentaje: null, resaltados: 0 } : { disponible: false, capitulos: 0, origen: null, incompleto: false, porcentaje: null, resaltados: 0 },
      },
    }),
  );
  await page.route(/\/api\/private\/chronos\/libro\/CH-L\/texto$/, (r) => {
    if (r.request().method() === 'POST') {
      env.subidos.push(r.request().postDataJSON());
      const b = r.request().postDataJSON();
      return r.fulfill({ json: { ok: true, recibidos: b.n + 1, completo: b.n + 1 === b.total } });
    }
    return r.fulfill({
      json: { ok: true, info: { origen: 'repo', capitulos: 2, recibidos: 2, caracteres: caracteres[0] + caracteres[1], archivo: null, completo: ahora }, indice: capitulos.map((c, i) => ({ n: c.n, titulo: c.titulo, caracteres: caracteres[i] })), posicion: null, resaltados: env.resaltados, paginas_total: 200, titulo: libro.titulo, autor: libro.autor },
    });
  });
  await page.route(/\/api\/private\/chronos\/libro\/CH-L\/texto\/(\d+)$/, (r) => r.fulfill({ json: { ok: true, ...capitulos[Number(r.request().url().split('/').pop())] } }));
  await page.route(/\/api\/private\/chronos\/libro\/CH-L\/posicion$/, (r) => (env.posicion.push(r.request().postDataJSON()), r.fulfill({ json: { ok: true, porcentaje: 0 } })));
  await page.route(/\/api\/private\/chronos\/libro\/CH-L\/resaltado$/, (r) => {
    const b = r.request().postDataJSON();
    const cap = capitulos[b.n];
    const res = { id: b.cliente_id, n: b.n, b: b.b, ini: b.ini, b2: b.b2, fin: b.fin, texto: cap.bloques[b.b].x.slice(b.ini, b.fin), color: b.color, nota: b.nota ?? null, creado: ahora, actualizado: ahora };
    env.resaltados.push(res);
    return r.fulfill({ json: { ok: true, resaltado: res } });
  });
  await page.route(/\/api\/private\/chronos\/resaltado\/[^/]+$/, (r) => {
    const id = r.request().url().split('/').pop()!;
    const b = r.request().postDataJSON();
    const res = env.resaltados.find((x) => x.id === id);
    if (b.borrar) return r.fulfill({ json: { ok: true, borrado: true } });
    Object.assign(res, b);
    return r.fulfill({ json: { ok: true, resaltado: res } });
  });
  return env;
}

async function seleccionar(page: Page, b: number, desde: number, hasta: number) {
  await page.evaluate(
    ([b, desde, hasta]) => {
      const el = document.querySelector(`[data-b="${b}"]`)!;
      const nodo = el.firstChild!.firstChild!; // <span>texto</span>
      const r = document.createRange();
      r.setStart(nodo, desde);
      r.setEnd(nodo, hasta);
      const s = document.getSelection()!;
      s.removeAllRanges();
      s.addRange(r);
    },
    [b, desde, hasta],
  );
}

test('lee el libro: 5 colores del Kindle, color de página, porcentaje y progreso', async ({ page }) => {
  const env = await preparar(page, true);
  await page.goto('/explorar/chronos?libro=CH-L');
  await expect(page.getByTestId('extension-resumen')).toHaveText(/6[.,]500 palabras · unas 19 páginas/);
  await page.getByRole('button', { name: 'Leer', exact: true }).click();
  const lector = page.getByRole('dialog', { name: 'Leer Libro sintético' });
  await expect(lector.getByText('Capítulo uno')).toBeVisible();
  await expect(page.getByTestId('porcentaje')).toHaveText('0 %');

  // Resaltar con cada uno de los 5 colores.
  const colores = ['aguamarina', 'rosa', 'naranja', 'amarillo', 'verde'];
  for (const [i, c] of colores.entries()) {
    await seleccionar(page, i + 1, 0, 8);
    await page.getByRole('button', { name: `Resaltar en ${c}` }).click();
    await expect(lector.locator(`mark[data-color="${c}"]`)).toHaveCount(1);
  }
  expect(env.resaltados.map((r) => r.color)).toEqual(colores);
  expect(env.resaltados[0]).toMatchObject({ n: 0, b: 1, ini: 0, fin: 8, texto: 'Párrafo ' });

  // Tocar un resaltado: cambiar color y quitarlo.
  await lector.locator('mark[data-color="verde"]').click();
  await page.getByRole('button', { name: 'Cambiar a rosa' }).click();
  await expect(lector.locator('mark[data-color="rosa"]')).toHaveCount(2);
  await page.getByRole('button', { name: 'Quitar resaltado' }).click();
  await expect(lector.locator('mark[data-color="rosa"]')).toHaveCount(1);

  // Color de página como el Kindle.
  await page.getByRole('button', { name: 'Ajustes de lectura' }).click();
  await page.getByRole('tab', { name: 'Diseño' }).click();
  await page.getByRole('button', { name: 'Página sepia' }).click();
  await expect(lector).toHaveAttribute('data-pagina', 'sepia');
  await expect(lector).toHaveCSS('background-color', 'rgb(251, 240, 218)');
  await page.getByRole('button', { name: 'Página menta' }).click();
  await expect(lector).toHaveCSS('background-color', 'rgb(197, 230, 211)');
  await page.getByRole('button', { name: 'Página negro' }).click();
  await expect(lector).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await page.getByLabel('Actualizar página mediante el tema del sistema').check();
  await expect(lector).toHaveAttribute('data-pagina', 'negro'); // el sistema de la prueba está en modo oscuro
  if (shots) await page.screenshot({ path: `${shots}/lector-diseno.png` });

  // Progreso de lectura como el Kindle.
  await page.getByRole('tab', { name: 'Más' }).click();
  await page.getByLabel('Ubicación en el libro').check();
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Cambiar la información de progreso' })).toHaveText(/Ubicación 1 de \d+/);
  await page.getByRole('button', { name: 'Cambiar la información de progreso' }).click();
  await expect(page.getByRole('button', { name: 'Cambiar la información de progreso' })).toHaveText('Aprendiendo tu velocidad de lectura');

  // Avanzar: el porcentaje sube y la posición se guarda.
  await page.getByRole('button', { name: 'Índice' }).click();
  await page.getByRole('button', { name: /Dos/ }).click();
  await expect(lector.getByText('Capítulo dos')).toBeVisible();
  await expect(page.getByTestId('porcentaje')).not.toHaveText('0 %');
  await expect.poll(() => env.posicion.some((p) => p.n === 1)).toBe(true);
  if (shots) await page.screenshot({ path: `${shots}/lector-capitulo.png` });

  // Mis resaltados, con filtro por color.
  await page.getByRole('button', { name: 'Mis resaltados' }).click();
  await page.getByRole('button', { name: 'Solo aguamarina' }).click();
  await expect(page.getByRole('dialog', { name: /Mis resaltados/ }).getByRole('listitem')).toHaveCount(1);
});

test('sube el EPUB desde la ficha: se convierte en el iPhone y llega por capítulos', async ({ page }) => {
  const env = await preparar(page, false);
  await page.goto('/explorar/chronos?libro=CH-L');
  await expect(page.getByText('Agrega el EPUB para leerlo aquí')).toBeVisible();
  const xhtml = (t: string, p: string) => `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><body><h1>${t}</h1><p>${p}</p><script>alert(1)</script></body></html>`;
  const epub = zipSync({
    mimetype: strToU8('application/epub+zip'),
    'META-INF/container.xml': strToU8('<?xml version="1.0"?><container><rootfiles><rootfile full-path="c.opf"/></rootfiles></container>'),
    'c.opf': strToU8(
      '<?xml version="1.0"?><package xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Libro sintético</dc:title></metadata><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/><item id="b" href="b.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>',
    ),
    'a.xhtml': strToU8(xhtml('Uno', 'Texto uno.')),
    'b.xhtml': strToU8(xhtml('Dos', 'Texto dos.')),
  });
  await page.locator('input[type=file][accept*="epub"]').first().setInputFiles({ name: 'libro.epub', mimeType: 'application/epub+zip', buffer: Buffer.from(epub) });
  await expect(page.getByText(/Listo: 2 secciones cargadas/)).toBeVisible();
  expect(env.subidos.map((s) => [s.n, s.total, s.titulo])).toEqual([
    [0, 2, 'Uno'],
    [1, 2, 'Dos'],
  ]);
  expect(JSON.stringify(env.subidos)).not.toContain('alert');
  expect(new Set(env.subidos.map((s) => s.carga)).size).toBe(1);
});
