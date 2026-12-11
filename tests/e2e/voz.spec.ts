import { expect, test } from '@playwright/test';

// Prueba de voz (0.15.3): con el micrófono simulado de Chrome, la página graba 5 s y deja escucharla.
// WebKit en Linux no tiene micrófono simulado: esta prueba corre solo en Chromium.
test.skip(process.env.NAVEGADOR === 'webkit', 'Sin micrófono simulado en WebKit');
test.use({
  permissions: ['microphone'],
  launchOptions: {
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  },
});

test('prueba de voz: graba, deja escuchar y permite el micrófono solo al sitio', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  await page.goto('/diagnostico');
  await expect(page.getByRole('heading', { name: 'Prueba de voz' })).toBeVisible();
  await page.getByRole('button', { name: 'Probar grabación (5 s)' }).click();
  await expect(page.getByRole('meter', { name: 'Nivel del micrófono' })).toBeVisible();
  await expect(page.getByTestId('voz-grabacion')).toContainText('Funciona', { timeout: 15_000 });
  await expect(page.locator('audio')).toHaveCount(1);
  await expect(page.locator('dd').filter({ hasText: / KB$/ })).toBeVisible();
  // La política del sitio permite el micrófono solo para el propio sitio.
  const cabeceras = (await page.request.get('/')).headers();
  expect(cabeceras['permissions-policy']).toContain('microphone=(self)');
  expect(cabeceras['content-security-policy']).toContain("media-src 'self' blob:");
  expect(errores).toEqual([]);
});
