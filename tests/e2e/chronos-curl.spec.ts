import { expect, test } from '@playwright/test';

// Chronos 0.33.1: paso de página como el del Kindle (la hoja se dobla desde la esquina y sigue el dedo). Sintético.
const shots = process.env.SHOTS_DIR;
test.use({ serviceWorkers: 'block' });
test('la hoja se dobla como en el Kindle: sigue el dedo, vuelve si la sueltas antes y también al tocar el borde', async ({ page }) => {
  const ahora = '2027-01-11T15:00:00.000Z';
  const libro = {
    id: 'CH-A',
    titulo: 'El último secreto',
    autor: 'Dan Brown',
    subtitulo: null,
    edicion: null,
    isbn: null,
    idioma: null,
    etiquetas: [],
    formato: 'epub',
    ronda: 1,
    tiene_portada: false,
    archivado: null,
    borrado: null,
    creado: ahora,
    actualizado: ahora,
    colecciones: [],
    idea: null,
    n_notas: 0,
    n_ideas: 1,
    paginas_total: null,
    pagina_actual: 0,
    estado: 'leyendo',
    ultima_lectura: ahora,
    area: 'personal',
    paquete_id: 'CH-A',
    porcentaje: 12,
  };
  const txt =
    'Para ilustrar su argumento, cada año Langdon empezaba su seminario de primer año pidiéndoles a todos los alumnos que le proporcionaran su fecha exacta de nacimiento. Una semana después, les entregaba a todos un sobre cerrado con sus nombres.';
  const cap = { n: 0, titulo: 'Capítulo 3', bloques: [{ k: 'h', x: '3' }, ...Array.from({ length: 30 }, (_, i) => ({ k: 'p', x: `${i}. ${txt}` }))] };
  await page.route('**/api/private/chronos', (r) =>
    r.fulfill({
      json: { ok: true, libros: [libro], colecciones: [], semana: { desde: '2027-01-05', paginas: 0, sesiones: 0, dias: 0 }, notas: 0, sync: null, sync_configurado: true },
    }),
  );
  await page.route(/\/libro\/CH-A$/, (r) =>
    r.fulfill({
      json: {
        ok: true,
        libro,
        notas: [],
        sesiones: [],
        paginas_leidas: 0,
        plan_enviado: [],
        casos: [],
        parecidas: {},
        ritmo: null,
        paquete: null,
        lector: { disponible: true, capitulos: 1, origen: 'repo', incompleto: false, porcentaje: 12, resaltados: 0 },
      },
    }),
  );
  await page.route(/\/libro\/CH-A\/menciones$/, (r) => r.fulfill({ json: { ok: true, menciones: [], busqueda: null } }));
  await page.route(/\/libro\/CH-A\/texto$/, (r) =>
    r.fulfill({
      json: {
        ok: true,
        info: { origen: 'repo', capitulos: 1, recibidos: 1, caracteres: 7000, archivo: null, completo: ahora },
        indice: [{ n: 0, titulo: 'Capítulo 3', caracteres: 7000 }],
        posicion: null,
        resaltados: [{ id: 'r1', n: 0, b: 2, ini: 0, b2: 2, fin: 80, texto: 'x', color: 'verde', nota: null, creado: ahora, actualizado: ahora }],
        marcadores: [],
        paginas_total: null,
        titulo: libro.titulo,
        autor: libro.autor,
      },
    }),
  );
  await page.route(/\/libro\/CH-A\/texto\/0$/, (r) => r.fulfill({ json: { ok: true, ...cap } }));
  await page.route(/\/posicion$/, (r) => r.fulfill({ json: { ok: true, porcentaje: 0 } }));
  await page.addInitScript(() => {
    localStorage.setItem('chronos-lector-ajustes', JSON.stringify({ pagina: 'sepia' }));
    localStorage.setItem('chronos-lector-pista', '1');
  });
  await page.goto('/explorar/chronos?libro=CH-A&leer=1');
  await expect(page.locator('[data-b="3"]')).toBeAttached();
  await page.waitForTimeout(500);
  const toque = (tipo: string, x: number, y: number) =>
    page.evaluate(
      ([tipo, x, y]) =>
        document
          .querySelector('[data-testid="pagina-lector"]')!
          .dispatchEvent(new PointerEvent(tipo as string, { bubbles: true, clientX: x as number, clientY: y as number, pointerType: 'touch', pointerId: 7, isPrimary: true })),
      [tipo, x, y],
    );
  const arrastrar = async (de: [number, number], a: [number, number], fotos: string[] = []) => {
    await toque('pointerdown', ...de);
    for (let i = 1; i <= 12; i++) {
      await toque('pointermove', de[0] + ((a[0] - de[0]) * i) / 12, de[1] + ((a[1] - de[1]) * i) / 12);
      await page.waitForTimeout(16);
      if ([3, 7, 11].includes(i) && fotos.length) {
        const f = fotos.shift();
        if (shots) await page.screenshot({ path: `${shots}/curl-${f}.png` });
      }
      if (i === 6 && fotos.length === 2) await expect(page.getByTestId('hoja-gira')).toHaveCount(1); // la hoja está a medio doblar
    }
    await toque('pointerup', ...a);
    await page.waitForTimeout(700);
  };
  await arrastrar([410, 820], [60, 700], ['a', 'b', 'c']);
  await expect(page.getByTestId('pagina-lector')).toHaveAttribute('data-pag', '1');
  await expect(page.getByTestId('hoja-gira')).toHaveCount(0);
  await arrastrar([30, 420], [400, 430], ['d']);
  await expect(page.getByTestId('pagina-lector')).toHaveAttribute('data-pag', '0');
  // Si sueltas antes de un cuarto, la hoja vuelve a su lugar.
  await arrastrar([410, 820], [380, 815]);
  await expect(page.getByTestId('pagina-lector')).toHaveAttribute('data-pag', '0');
  // Tocar el borde derecho pasa la página con el doblez.
  await page.mouse.click(415, 500);
  await expect(page.getByTestId('hoja-gira')).toHaveCount(1);
  await expect(page.getByTestId('hoja-gira')).toHaveAttribute('data-zona', 'centro'); // a media altura: rollo vertical
  await page.waitForTimeout(600);
  await expect(page.getByTestId('pagina-lector')).toHaveAttribute('data-pag', '1');
  // 0.33.3: tomar la hoja a media altura la enrolla en vertical; el dorso es del mismo papel con el texto en espejo.
  await toque('pointerdown', 410, 450);
  for (let i = 1; i <= 6; i++) {
    await toque('pointermove', 410 - i * 30, 450 + i * 6);
    await page.waitForTimeout(16);
  }
  const hoja = page.getByTestId('hoja-gira');
  await expect(hoja).toHaveAttribute('data-zona', 'centro');
  const recorte = await hoja.evaluate((h) => (h.children[0] as HTMLElement).style.clipPath);
  const xs = [...new Set([...recorte.matchAll(/([\d.]+)px [\d.]+px/g)].map((m) => Math.round(Number(m[1]))))];
  expect(xs.length).toBe(2); // doblez recto: solo el borde izquierdo y la línea del doblez
  expect(Number(await page.getByTestId('dorso').evaluate((d) => (d as HTMLElement).style.opacity))).toBeGreaterThanOrEqual(0.35);
  if (shots) await page.screenshot({ path: `${shots}/curl-centro.png` });
  await toque('pointerup', 230, 486);
  await page.waitForTimeout(700);
  await expect(page.getByTestId('pagina-lector')).toHaveAttribute('data-pag', '2');
  // Desde la esquina de abajo, diagonal.
  await page.mouse.click(415, 800);
  await expect(page.getByTestId('hoja-gira')).toHaveAttribute('data-zona', 'abajo');
});
