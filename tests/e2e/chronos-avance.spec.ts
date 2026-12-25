import { expect, test, type Page } from '@playwright/test';

// Chronos 0.33: «Tu avance» (lector + registro manual por página o %), secciones que se cierran desde el título fijo,
// barra «Seguir leyendo» y animación de pasar página. Todo sintético.
test.use({ serviceWorkers: 'block' });
const ahora = '2027-01-11T15:00:00.000Z';
const libro = {
  id: 'CH-A', titulo: 'Libro de avance', autor: 'Autora Sintética', subtitulo: null, edicion: null, isbn: null, idioma: null, etiquetas: [], formato: 'epub', ronda: 1, tiene_portada: false,
  archivado: null, borrado: null, creado: ahora, actualizado: ahora, colecciones: [], idea: null, n_notas: 0, n_ideas: 1, paginas_total: null, pagina_actual: 0, estado: 'leyendo',
  ultima_lectura: ahora, area: 'personal', paquete_id: 'CH-A', porcentaje: 12,
};
const larga = Array.from({ length: 60 }, (_, i) => `Párrafo ${i} del resumen extenso sintético, con texto suficiente para ocupar la pantalla del iPhone.`).join('\n\n');
const capitulo = { n: 0, titulo: 'Uno', bloques: [{ k: 'h', x: 'Capítulo uno' }, ...Array.from({ length: 40 }, (_, i) => ({ k: 'p', x: `Texto ${i} sintético para llenar varias páginas del lector con palabras.` }))] };

async function preparar(page: Page) {
  const env: { avance: any[] } = { avance: [] };
  await page.route('**/api/private/chronos', (r) => r.fulfill({ json: { ok: true, libros: [libro], colecciones: [], semana: { desde: '2027-01-05', paginas: 0, sesiones: 0, dias: 0 }, notas: 0, sync: null, sync_configurado: true } }));
  await page.route(/\/api\/private\/chronos\/libro\/CH-A$/, (r) =>
    r.fulfill({
      json: {
        ok: true, libro, notas: [], sesiones: [], paginas_leidas: 0, plan_enviado: [], casos: [], parecidas: {}, ritmo: null,
        paquete: { version: '1.1', origen: 'paquete', datos: { formato: 'stark-chronos-libro/1', id: 'CH-A', version: '1.1', libro: { titulo: libro.titulo, autor: libro.autor }, tesis: 'Tesis.', ideas: [{ id: 'i', titulo: 'Idea', materialidad: 'nucleo', que_dice: 'x' }], resumen_extenso: [{ n: '1', titulo: 'Parte uno', texto: larga }] } },
        lector: { disponible: true, capitulos: 1, origen: 'repo', incompleto: false, porcentaje: 12, resaltados: 0 },
      },
    }),
  );
  await page.route(/\/api\/private\/chronos\/libro\/CH-A\/avance$/, (r) => (env.avance.push(r.request().postDataJSON()), r.fulfill({ json: { ok: true, pagina: 0, estado: 'leyendo', porcentaje: 30 } })));
  await page.route(/\/api\/private\/chronos\/libro\/CH-A\/menciones$/, (r) => r.fulfill({ json: { ok: true, menciones: [], busqueda: null } }));
  await page.route(/\/api\/private\/chronos\/libro\/CH-A\/texto$/, (r) =>
    r.fulfill({ json: { ok: true, info: { origen: 'repo', capitulos: 1, recibidos: 1, caracteres: 3000, archivo: null, completo: ahora }, indice: [{ n: 0, titulo: 'Uno', caracteres: 3000 }], posicion: null, resaltados: [], marcadores: [], paginas_total: null, titulo: libro.titulo, autor: libro.autor } }),
  );
  await page.route(/\/api\/private\/chronos\/libro\/CH-A\/texto\/0$/, (r) => r.fulfill({ json: { ok: true, ...capitulo } }));
  await page.route(/\/api\/private\/chronos\/libro\/CH-A\/posicion$/, (r) => r.fulfill({ json: { ok: true, porcentaje: 0 } }));
  await page.route('**/api/private/chronos/resumen-semanal', (r) => r.fulfill({ json: { ok: true, resumen: {}, texto: '' } }));
  return env;
}

test('«Tu avance»: lector y registro manual en %, como el de la app de Kindle', async ({ page }) => {
  const env = await preparar(page);
  await page.goto('/explorar/chronos?libro=CH-A');
  const av = page.locator('#avance');
  await expect(av.getByRole('heading', { name: 'Tu avance' })).toBeVisible();
  await expect(av.getByTestId('avance-texto')).toHaveText('12 % leído');
  await expect(av.getByRole('button', { name: 'Seguir leyendo' })).toBeVisible();
  // Sin total de páginas, el registro manual arranca en %.
  await av.getByText('¿Leíste fuera de Chronos? Regístralo').click();
  await expect(av.getByRole('radio', { name: '% (como en el Kindle)' })).toHaveAttribute('aria-checked', 'true');
  await av.getByLabel('Voy en el %').fill('30');
  await av.getByLabel(/Minutos que leíste/).fill('25');
  await av.getByRole('button', { name: 'Guardar' }).click();
  await expect(av.getByText('Avance guardado.')).toBeVisible();
  expect(env.avance[0]).toMatchObject({ porcentaje: '30', minutos: 25 });
  await av.getByRole('button', { name: 'Marcar como terminado' }).click();
  await expect.poll(() => env.avance.some((a) => a.terminar)).toBe(true);
});

test('las secciones se cierran desde su título fijo arriba o con «Cerrar sección», sin buscar la flecha', async ({ page }) => {
  await preparar(page);
  await page.goto('/explorar/chronos?libro=CH-A');
  const sec = page.locator('details', { has: page.locator('summary', { hasText: 'Resumen extenso' }) });
  await sec.locator('summary').click();
  await expect(sec).toHaveAttribute('open', '');
  // A mitad de la lectura, el título sigue a la vista (fijo arriba).
  await page.getByText('Párrafo 30 del resumen extenso').scrollIntoViewIfNeeded();
  const titulo = sec.locator('summary');
  await expect(titulo).toBeInViewport();
  await titulo.click();
  await expect(sec).not.toHaveAttribute('open', '');
  await expect(titulo).toBeInViewport(); // te deja al inicio de la sección
  await titulo.click();
  await sec.getByRole('button', { name: '▴ Cerrar sección' }).click();
  await expect(sec).not.toHaveAttribute('open', '');
});

test('barra «Seguir leyendo» con el porcentaje y animación de pasar página', async ({ page }) => {
  await preparar(page);
  await page.goto('/explorar/chronos?ver=biblioteca');
  const barra = page.getByTestId('seguir-leyendo');
  await expect(barra).toContainText('Libro de avance');
  await expect(barra).toContainText('12 %');
  await barra.click();
  const lector = page.getByRole('dialog', { name: 'Leer Libro de avance' });
  await expect(lector.getByText('Capítulo uno')).toBeVisible();
  // El toque solo pasa página cuando el capítulo ya está paginado (en la CI a veces llegaba antes de medirlo).
  await expect(page.getByTestId('pagina-lector')).not.toHaveAttribute('data-paginas', '1');
  await page.mouse.click(415, 470);
  await expect(lector).toHaveAttribute('data-giros', '1'); // la hoja se dobló
  await expect(page.getByTestId('pagina-lector')).toHaveAttribute('data-pag', '1');
  await expect(page.getByTestId('hoja-gira')).not.toBeAttached();
});
