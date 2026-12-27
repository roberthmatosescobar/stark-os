import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

// 0.63 Escalera de la IA: privada, 12 preguntas, resultado en el navegador y nada se envía. Contenido sintético.
test.use({ serviceWorkers: 'block' });
const contenido = JSON.parse(readFileSync(new URL('../fixtures/escalera-sintetica.json', import.meta.url), 'utf8'));
contenido.peldanos = contenido.peldanos.map((p: any, i: number) => ({ ...p, n: i + 1 }));

test('autodiagnóstico: peldaño, barandas, pasos y nada se envía', async ({ page }) => {
  const otras: string[] = [];
  await page.route('**/api/private/escalera', (route) => {
    if (route.request().method() !== 'GET') otras.push(route.request().method());
    return route.fulfill({ json: { ok: true, contenido } });
  });
  await page.goto('/mostrar/escalera');
  await expect(page.getByRole('heading', { name: 'Escalera de la IA' })).toBeVisible();
  await expect(page.getByText('Versión 0.0-prueba · por validar con el Índice')).toBeVisible();
  await page.getByLabel('Empresa que diagnosticas (opcional, no se guarda)').fill('Empresa sintética');
  const marcar = async (n: number, opcion: string) => page.getByRole('group', { name: `Pregunta sintética ${n}`, exact: true }).getByText(opcion, { exact: true }).click();
  for (const n of [1, 2, 3, 4, 6, 7, 8, 12]) await marcar(n, 'Sí');
  await marcar(5, 'No');
  await marcar(9, 'No');
  await marcar(10, 'En parte');
  const resultado = page.getByRole('region', { name: 'Resultado' });
  await expect(resultado).toContainText('Falta 1 respuesta');
  await marcar(11, 'Sí');
  await expect(resultado).toContainText('Resultado · Empresa sintética');
  await expect(resultado).toContainText('Peldaño 2 · Dos');
  await expect(resultado).toContainText('Para llegar al peldaño 3: Paso sintético tres');
  await expect(resultado).toContainText('Baranda A · Baranda sintética A: Parcial');
  await expect(resultado).toContainText('Subió sin baranda: Baranda sintética A');
  await expect(resultado.getByRole('listitem').filter({ hasText: 'Acción' })).toHaveText(['Acción A a', 'Acción p3 a', 'Acción p3 b']);
  await resultado.getByRole('button', { name: 'Empezar otra empresa' }).click();
  await expect(resultado).toContainText('Faltan 12 respuestas');
  expect(otras).toEqual([]);
});

test('sin sesión pide la passkey', async ({ page }) => {
  await page.route('**/api/private/escalera', (route) => route.fulfill({ status: 401, json: { error: 'unauthenticated', message: 'x' } }));
  await page.goto('/mostrar/escalera');
  await expect(page.getByText('La Escalera es privada.')).toBeVisible();
});
