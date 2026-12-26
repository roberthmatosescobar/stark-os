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
