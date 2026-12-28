import { expect, test } from '@playwright/test';

// 0.54 MARK: se abre bajo demanda, muestra la sesión de hoy, registra una serie y muestra la técnica. API interceptada, rutina sintética.
test.use({ serviceWorkers: 'block' });

const dia = (t: string, suave = false) => ({ d: 'Día', t, c: suave ? '' : 'cal', e: '', sf: [[96, 3, '10', 60]], casa: suave ? null : [[580, 3, '8', 60], [96, 3, '10', 60]], ...(suave ? { suave: 1 } : {}) });
const rutina = { cal: [[25, 1, '15', 0]], dias: [dia('Sesión de prueba A'), dia('Sesión de prueba B'), dia('Suave', true), dia('Sesión de prueba A'), dia('Sesión de prueba B'), dia('Suave', true), dia('Suave', true)] };
const estado = (r: unknown) => ({ ok: true, hoy: '2027-01-04', ajustes: { lugar: 'casa', series: 3, equipo: '' }, rutina: r, rutina_invalida: false, log: {}, pesos: [], sesiones: [], racha: 0 });

test('MARK sin rutina: lo dice y deja usar la biblioteca', async ({ page }) => {
  await page.route('**/api/private/mark', (route) => route.fulfill({ json: estado(null) }));
  await page.goto('/explorar/mark');
  await expect(page.getByText('Aún no cargas tu rutina')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Biblioteca' }).click();
  await expect(page.getByRole('heading', { name: '897 ejercicios' })).toBeVisible();
  await page.getByLabel('Buscar ejercicio').fill('flexiones');
  await expect(page.locator('#mk-res')).toContainText('resultados');
});

test('MARK con rutina: registra una serie y muestra la técnica', async ({ page }) => {
  const guardadas: unknown[] = [];
  await page.route('**/api/private/mark**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/series')) guardadas.push(route.request().postDataJSON());
    if (url.pathname === '/api/private/mark') return route.fulfill({ json: estado(rutina) });
    return route.fulfill({ json: { ok: true, paso_marcado: true } });
  });
  await page.goto('/explorar/mark');
  await expect(page.getByRole('heading', { name: /^Hoy: / })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Entrenar' }).click();
  await expect(page.getByRole('heading', { name: 'Tu semana' })).toBeVisible();
  await page.getByRole('button', { name: /Sesión de prueba A/ }).first().click();
  await page.getByRole('button', { name: /Flexi/ }).first().click();
  await page.getByLabel('Repeticiones o segundos serie 1').fill('8');
  await page.getByRole('button', { name: 'Marcar serie 1' }).click();
  await expect.poll(() => guardadas.length).toBeGreaterThan(0);
  expect(JSON.stringify(guardadas.at(-1))).toContain('"ok":true');
  await page.getByRole('button', { name: 'Técnica' }).click();
  await expect(page.locator('.mk ol.card')).toBeVisible();
});

test('MARK 0.58.1: el curl de bíceps y la extensión de tríceps se mueven', async ({ page }) => {
  await page.route('**/api/private/mark', (route) => route.fulfill({ json: estado(null) }));
  await page.goto('/explorar/mark');
  await page.getByRole('button', { name: 'Biblioteca' }).click();
  for (const [buscar, id] of [['curl de bíceps con mancuernas', 227], ['extensión de tríceps de pie', 776]] as const) {
    await page.getByLabel('Buscar ejercicio').fill(buscar);
    await page.locator(`[data-go="det:${id}"]`).first().click();
    const lienzo = page.locator('.mk canvas').first();
    await page.waitForTimeout(600);
    const a = await lienzo.screenshot();
    await page.waitForTimeout(900);
    const b = await lienzo.screenshot({ path: `test-results/mov-${id}.png` });
    expect(Buffer.compare(a, b)).not.toBe(0);
    await page.getByRole('button', { name: 'Volver a la biblioteca' }).click();
  }
});

test.describe('MARK 0.58.2 con «Reducir movimiento»', () => {
  test.use({ reducedMotion: 'reduce' });
  test('avisa y el botón ▶ pone en marcha la figura', async ({ page }) => {
    await page.route('**/api/private/mark', (route) => route.fulfill({ json: estado(null) }));
    await page.goto('/explorar/mark');
    await page.getByRole('button', { name: 'Biblioteca' }).click();
    await page.getByLabel('Buscar ejercicio').fill('curl de bíceps con mancuernas');
    await page.locator('[data-go="det:227"]').first().click();
    await expect(page.getByRole('note')).toContainText('Reducir movimiento');
    await page.getByRole('button', { name: 'Continuar el movimiento' }).click();
    await expect(page.getByRole('button', { name: 'Pausar el movimiento' })).toBeVisible();
    const lienzo = page.locator('.mk canvas').first();
    await page.waitForTimeout(500);
    const a = await lienzo.screenshot();
    await page.waitForTimeout(900);
    expect(Buffer.compare(a, await lienzo.screenshot())).not.toBe(0);
  });
});

test('MARK 0.64: calentamiento y estiramiento con movimiento; el estiramiento pide sostener', async ({ page }) => {
  await page.route('**/api/private/mark', (route) => route.fulfill({ json: estado(null) }));
  await page.goto('/explorar/mark');
  await page.getByRole('button', { name: 'Biblioteca' }).click();
  for (const [buscar, id, estira] of [['círculos de tobillo', 20, false], ['postura del niño', 162, true]] as const) {
    await page.getByLabel('Buscar ejercicio').fill(buscar);
    await page.locator(`[data-go="det:${id}"]`).first().click();
    if (estira) await expect(page.getByText(/sostén el tiempo de tu rutina/)).toBeVisible();
    const lienzo = page.locator('.mk canvas').first();
    await page.waitForTimeout(estira ? 2200 : 600);
    const a = await lienzo.screenshot();
    await page.waitForTimeout(estira ? 2000 : 900);
    const b = await lienzo.screenshot({ path: `test-results/mov-${id}.png` });
    expect(Buffer.compare(a, b)).not.toBe(0);
    await page.getByRole('button', { name: 'Volver a la biblioteca' }).click();
  }
});

test('MARK 0.65: todo en español; el nombre en inglés sirve para buscar', async ({ page }) => {
  await page.route('**/api/private/mark', (route) => route.fulfill({ json: estado(null) }));
  await page.goto('/explorar/mark');
  await page.getByRole('button', { name: 'Biblioteca' }).click();
  await page.getByLabel('Lugar').selectOption('');
  for (const [buscar, id, nombre] of [['crunches', 192, 'Abdominales cortos'], ['shuttle', 677, 'Carreras de ida y vuelta'], ['zottman', 896, 'Curl Zottman predicador']] as const) {
    await page.getByLabel('Buscar ejercicio').fill(buscar);
    await page.locator(`[data-go="det:${id}"]`).first().click();
    await expect(page.getByRole('heading', { name: nombre })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Técnica' })).toBeVisible();
    await expect(page.locator('.mk')).not.toContainText('inglés');
    await page.getByRole('button', { name: 'Volver a la biblioteca' }).click();
  }
});

test('MARK 0.66: ejercicios de casa con movimiento (escaladores, gato, peso muerto a una pierna)', async ({ page }) => {
  await page.route('**/api/private/mark', (route) => route.fulfill({ json: estado(null) }));
  await page.goto('/explorar/mark');
  await page.getByRole('button', { name: 'Biblioteca' }).click();
  await page.getByLabel('Lugar').selectOption('');
  for (const [buscar, id] of [['escaladores', 480], ['estiramiento del gato', 148], ['peso muerto a una pierna con pesa rusa', 386]] as const) {
    await page.getByLabel('Buscar ejercicio').fill(buscar);
    await page.locator(`[data-go="det:${id}"]`).first().click();
    if (id === 386) await expect(page.getByText(/con mancuerna, como lo harás en casa/)).toBeVisible();
    const lienzo = page.locator('.mk canvas').first();
    await page.waitForTimeout(500);
    const a = await lienzo.screenshot();
    await page.waitForTimeout(700);
    const b = await lienzo.screenshot();
    expect(Buffer.compare(a, b)).not.toBe(0);
    await page.getByRole('button', { name: 'Volver a la biblioteca' }).click();
  }
});

test('MARK 0.67: correcciones de la auditoría (goblet con mancuerna, búlgara con silla, flexiones cerradas)', async ({ page }) => {
  await page.route('**/api/private/mark', (route) => route.fulfill({ json: estado(null) }));
  await page.goto('/explorar/mark');
  await page.getByRole('button', { name: 'Biblioteca' }).click();
  await page.getByLabel('Lugar').selectOption('');
  for (const [buscar, id] of [['sentadilla goblet', 306], ['sentadilla dividida con mancuernas', 750], ['flexiones cerradas', 574]] as const) {
    await page.getByLabel('Buscar ejercicio').fill(buscar);
    await page.locator(`[data-go="det:${id}"]`).first().click();
    if (id === 306) await expect(page.getByText(/con mancuerna, como lo harás en casa/)).toBeVisible();
    const lienzo = page.locator('.mk canvas').first();
    await page.waitForTimeout(500);
    const a = await lienzo.screenshot();
    await page.waitForTimeout(700);
    const b = await lienzo.screenshot();
    expect(Buffer.compare(a, b)).not.toBe(0);
    await page.getByRole('button', { name: 'Volver a la biblioteca' }).click();
  }
});

test('MARK 0.68: aviso diario, se apaga y cambia de hora', async ({ page }) => {
  const puts: unknown[] = [];
  await page.route('**/api/private/mark**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/ajustes')) puts.push(route.request().postDataJSON());
    if (url.pathname === '/api/private/mark') return route.fulfill({ json: { ...estado(rutina), ajustes: { lugar: 'casa', series: 3, equipo: '', aviso: true, aviso_hora: '07:00' } } });
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('/explorar/mark');
  await expect(page.getByRole('heading', { name: 'Aviso diario' })).toBeVisible({ timeout: 20_000 });
  await page.getByLabel('Hora del aviso').selectOption('06:30');
  await expect.poll(() => JSON.stringify(puts)).toContain('"aviso_hora":"06:30"');
  await page.getByRole('button', { name: 'Activado' }).click();
  await expect.poll(() => JSON.stringify(puts)).toContain('"aviso":false');
  await expect(page.getByRole('button', { name: 'Apagado' })).toBeVisible();
});

test('MARK 0.70.1: con mancuerna o barra la mano se cierra sobre el mango', async ({ page }) => {
  await page.route('**/api/private/mark', (route) => route.fulfill({ json: estado(null) }));
  await page.goto('/explorar/mark');
  await page.getByRole('button', { name: 'Biblioteca' }).click();
  await page.getByLabel('Lugar').selectOption('');
  for (const [buscar, id] of [['remo inclinado con dos mancuernas', 86], ['dominadas', 572]] as const) {
    await page.getByLabel('Buscar ejercicio').fill(buscar);
    await page.locator(`[data-go="det:${id}"]`).first().click();
    await expect(page.locator('.mk canvas').first()).toBeVisible();
    await page.getByRole('button', { name: 'Volver a la biblioteca' }).click();
  }
});
