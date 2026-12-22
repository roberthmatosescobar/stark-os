import { expect, test, type Page } from '@playwright/test';

// Chronos 0.33: «Libros que menciona», sección propia de cada libro. Búsqueda en el texto (sin IA), verificación en
// Open Library (simulada), confirmar o descartar, «Ver en el libro» y «Es un libro» desde el lector. Todo sintético.
test.use({ serviceWorkers: 'block' });
const shots = process.env.SHOTS_DIR;
const ahora = '2027-01-11T15:00:00.000Z';
const libro = {
  id: 'CH-M', titulo: 'Libro sintético', autor: 'Autora Sintética', subtitulo: null, edicion: null, isbn: null, idioma: null, etiquetas: [], formato: 'epub', ronda: 1, tiene_portada: false,
  archivado: null, borrado: null, creado: ahora, actualizado: ahora, colecciones: [], idea: null, n_notas: 0, n_ideas: 0, paginas_total: 200, pagina_actual: 0, estado: 'leyendo',
  ultima_lectura: ahora, area: 'personal', paquete_id: null,
};
const x1 = 'Como explica en su libro Obra sintética conocida, todo empieza con un paso.';
const x2 = 'Su novela Otra obra inventada (1987) es famosa entre sus lectores.';
const capitulos = [
  { n: 0, titulo: 'Uno', bloques: [{ k: 'h', x: 'Capítulo uno' }, { k: 'p', x: x1, c: [[25, 48]] }, ...Array.from({ length: 20 }, (_, i) => ({ k: 'p', x: `Relleno ${i} del primer capítulo, sin títulos de obras.` }))] },
  { n: 1, titulo: 'Dos', bloques: [{ k: 'h', x: 'Capítulo dos' }, { k: 'p', x: x2, c: [[10, 29]] }, { k: 'p', x: 'Aquí se nombra Un ensayo marcado a mano por el lector.' }] },
];

async function preparar(page: Page) {
  const env: { verificar: any[]; manual: any[]; estados: any[]; menciones: any[]; busqueda: any; posicion: any[] } = { verificar: [], manual: [], estados: [], menciones: [], busqueda: null, posicion: [] };
  await page.route('**/api/private/chronos', (r) => r.fulfill({ json: { ok: true, libros: [libro], colecciones: [], semana: { desde: '2027-01-05', paginas: 0, sesiones: 0, dias: 0 }, notas: 0, sync: null, sync_configurado: true } }));
  await page.route(/\/api\/private\/chronos\/libro\/CH-M$/, (r) =>
    r.fulfill({ json: { ok: true, libro, notas: [], sesiones: [], paginas_leidas: 0, plan_enviado: [], casos: [], parecidas: {}, ritmo: null, paquete: null, lector: { disponible: true, capitulos: 2, origen: 'epub', incompleto: false, porcentaje: null, resaltados: 0 } } }),
  );
  await page.route(/\/api\/private\/chronos\/libro\/CH-M\/texto$/, (r) =>
    r.fulfill({ json: { ok: true, info: { origen: 'epub', capitulos: 2, recibidos: 2, caracteres: 3000, archivo: null, completo: ahora }, indice: capitulos.map((c) => ({ n: c.n, titulo: c.titulo, caracteres: 1500 })), posicion: null, resaltados: [], paginas_total: 200, titulo: libro.titulo, autor: libro.autor } }),
  );
  await page.route(/\/api\/private\/chronos\/libro\/CH-M\/texto\/(\d+)$/, (r) => r.fulfill({ json: { ok: true, ...capitulos[Number(r.request().url().split('/').pop())] } }));
  await page.route(/\/api\/private\/chronos\/libro\/CH-M\/posicion$/, (r) => (env.posicion.push(r.request().postDataJSON()), r.fulfill({ json: { ok: true, porcentaje: 0 } })));
  await page.route(/\/api\/private\/chronos\/libro\/CH-M\/menciones$/, (r) => r.fulfill({ json: { ok: true, menciones: env.menciones, busqueda: env.busqueda } }));
  await page.route(/\/api\/private\/chronos\/libro\/CH-M\/menciones\/verificar$/, (r) => {
    const b = r.request().postDataJSON();
    env.verificar.push(b);
    for (const c of b.candidatos) {
      const ok = c.titulo === 'Obra sintética conocida';
      env.menciones.push({
        id: `m-${env.menciones.length}-xxxxxxxx`, titulo: c.titulo, autor: ok ? 'Autora Real Sintética' : c.autor, anio: ok ? 1999 : null, titulo_ol: ok ? 'Known Synthetic Work' : null, editorial: ok ? 'Editorial en español' : null,
        isbn: null, enlace: ok ? 'https://openlibrary.org/works/OL123W' : null, olid: ok ? '/works/OL123W' : null, n: c.n, b: c.b, donde: c.donde, fragmento: c.fragmento, veces: c.veces, origen: 'auto', estado: 'pendiente', verificado: ok, creado: ahora, actualizado: ahora,
      });
    }
    if (b.fin) env.busqueda = { fecha: ahora, candidatos: b.total, verificados: 1 };
    return r.fulfill({ json: { ok: true, nuevas: b.candidatos.length, verificados: 1 } });
  });
  await page.route(/\/api\/private\/chronos\/libro\/CH-M\/menciones\/confirmar-verificadas$/, (r) => {
    env.menciones.filter((m) => m.verificado && m.estado === 'pendiente').forEach((m) => (m.estado = 'confirmado'));
    return r.fulfill({ json: { ok: true, confirmadas: 1 } });
  });
  await page.route(/\/api\/private\/chronos\/mencion\/[^/]+$/, (r) => {
    const b = r.request().postDataJSON();
    env.estados.push(b);
    const m = env.menciones.find((x) => r.request().url().endsWith(x.id));
    if (m && b.estado) m.estado = b.estado;
    return r.fulfill({ json: { ok: true, estado: b.estado } });
  });
  await page.route(/\/api\/private\/chronos\/obras\?/, (r) =>
    r.fulfill({ json: { ok: true, resultados: [{ titulo: 'Un ensayo marcado', autor: 'Autor Real', anio: 2001, titulo_ol: 'A Marked Essay', editorial: 'Editorial Dos', isbn: null, enlace: 'https://openlibrary.org/works/OL9W', olid: '/works/OL9W' }] } }),
  );
  await page.route(/\/api\/private\/chronos\/libro\/CH-M\/mencion$/, (r) => {
    const b = r.request().postDataJSON();
    env.manual.push(b);
    env.menciones.push({ id: b.cliente_id, titulo: b.titulo, autor: b.autor ?? null, anio: b.anio ?? null, titulo_ol: b.titulo_ol ?? null, editorial: b.editorial ?? null, isbn: null, enlace: b.enlace ?? null, olid: null, n: b.n ?? null, b: b.b ?? null, donde: b.donde ?? null, fragmento: b.fragmento ?? null, veces: 1, origen: 'manual', estado: 'confirmado', verificado: !!b.enlace, creado: ahora, actualizado: ahora });
    return r.fulfill({ json: { ok: true, id: b.cliente_id } });
  });
  return env;
}

test('busca los libros mencionados, los verifica y se revisan en su propia sección', async ({ page }) => {
  const env = await preparar(page);
  await page.goto('/explorar/chronos?libro=CH-M');
  const sec = page.getByTestId('menciones');
  await expect(sec.getByRole('heading', { name: /Libros que menciona/ })).toBeVisible();
  await sec.getByRole('button', { name: 'Buscar libros mencionados' }).click();
  await expect(sec.getByText(/revisé 2 posibles obras y 1 coinciden con Open Library/)).toBeVisible();
  expect(env.verificar[0].candidatos.map((c: any) => [c.titulo, c.n, c.b])).toEqual([
    ['Obra sintética conocida', 0, 1],
    ['Otra obra inventada', 1, 1],
  ]);
  // Por revisar: la verificada trae autor, año y Open Library; la otra avisa que no tiene datos.
  await expect(sec.getByRole('tab', { name: 'Por revisar (2)' })).toHaveAttribute('aria-selected', 'true');
  await expect(sec.getByText('Autora Real Sintética · 1999')).toBeVisible();
  await expect(sec.getByText(/Sin datos verificados/)).toBeVisible();
  await expect(sec.getByRole('link', { name: 'Open Library ↗' })).toHaveAttribute('href', 'https://openlibrary.org/works/OL123W');
  await sec.getByRole('button', { name: 'Confirmar las 1 verificadas' }).click();
  await expect(sec.getByRole('tab', { name: 'Por revisar (1)' })).toBeVisible();
  await sec.getByRole('button', { name: 'Descartar' }).click();
  await expect(sec.getByRole('tab', { name: 'Por revisar (0)' })).toBeVisible();
  await sec.getByRole('tab', { name: /Confirmados/ }).click();
  await expect(sec.getByText('Obra sintética conocida', { exact: true })).toBeVisible();
  await expect(sec.getByText('Aparece en: Uno · 1 vez').or(sec.getByText('Aparece en: Uno'))).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/menciones.png`, fullPage: true });

  // «Ver en el libro» abre el lector donde aparece la mención.
  await sec.getByRole('button', { name: 'Ver en el libro' }).click();
  const lector = page.getByRole('dialog', { name: 'Leer Libro sintético' });
  await expect(lector.locator('em', { hasText: 'Obra sintética conocida' })).toBeVisible(); // la cursiva del libro se ve
});

test('«Es un libro» desde el lector: busca en Open Library y lo guarda con su lugar', async ({ page }) => {
  const env = await preparar(page);
  await page.goto('/explorar/chronos?libro=CH-M');
  await page.getByRole('button', { name: 'Leer', exact: true }).click();
  const lector = page.getByRole('dialog', { name: 'Leer Libro sintético' });
  await expect(lector.getByText('Capítulo uno')).toBeVisible();
  await page.mouse.click(214, 470); // el centro muestra los menús, como en el Kindle
  await page.getByRole('button', { name: 'Índice' }).click();
  await page.getByRole('button', { name: /Dos/ }).click();
  await expect(lector.getByText('Capítulo dos')).toBeVisible();
  await page.evaluate(() => {
    const el = document.querySelector('[data-b="2"]')!;
    const nodo = el.firstChild!.firstChild!;
    const r = document.createRange();
    r.setStart(nodo, 15);
    r.setEnd(nodo, 33);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
  });
  await page.getByRole('button', { name: 'Es un libro' }).click();
  const hoja = page.getByRole('dialog', { name: 'Agregar un libro mencionado' });
  await expect(hoja.getByLabel('Título')).toHaveValue('Un ensayo marcado');
  await hoja.getByRole('button', { name: /Un ensayo marcado.*Autor Real/ }).click();
  await expect(page.getByText('«Un ensayo marcado» quedó en «Libros que menciona».')).toBeVisible();
  expect(env.manual[0]).toMatchObject({ titulo: 'Un ensayo marcado', autor: 'Autor Real', anio: 2001, enlace: 'https://openlibrary.org/works/OL9W', n: 1, b: 2, donde: 'Dos' });
});
