import { expect, test } from '@playwright/test';

// Diseño 2.0 · revisión en un celular pequeño (360 × 740): nada se sale de la pantalla y la cabecera no se monta.
test.use({ viewport: { width: 360, height: 740 }, serviceWorkers: 'block' });

test('360 × 740: Hoy sin desborde horizontal y cabecera sin solaparse', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hoy', level: 1 })).toBeVisible();
  const { ancho, vista } = await page.evaluate(() => ({ ancho: document.documentElement.scrollWidth, vista: window.innerWidth }));
  expect(ancho).toBeLessThanOrEqual(vista);
  const buscar = (await page.getByRole('link', { name: 'Buscar noticias' }).boundingBox())!;
  const logo = (await page.getByRole('link', { name: /STARK OS Tu sistema personal de inteligencia/ }).boundingBox())!;
  const espacio = (await page.getByRole('link', { name: /^Seguimientos/ }).boundingBox())!;
  expect(buscar.x + buscar.width).toBeLessThanOrEqual(logo.x + 1);
  expect(logo.x + logo.width).toBeLessThanOrEqual(espacio.x + 1);
  // Botones de la cabecera: al menos 44 × 44.
  expect(Math.min(buscar.width, buscar.height, espacio.width, espacio.height)).toBeGreaterThanOrEqual(44);
});

test.describe('luz ambiental', () => {
  test.use({ colorScheme: 'light', viewport: { width: 428, height: 926 } });
  test('automático: claro de día y oscuro de noche; se puede fijar en Tu espacio personal', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-31T10:00:00-05:00'));
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro');
    await page.clock.setFixedTime(new Date('2026-12-31T21:00:00-05:00'));
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'oscuro');
    await page.goto('/explorar');
    const grupo = page.getByRole('radiogroup', { name: 'Tema de STARK OS' });
    await grupo.getByRole('radio', { name: 'Claro' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro');
    await page.getByRole('radiogroup', { name: 'Tema de STARK OS' }).getByRole('radio', { name: 'Automático' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'oscuro');
  });
});
