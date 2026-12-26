import { expect, test } from '@playwright/test';

// 0.55 Captura, cierre y bitácora: la propuesta se ajusta y se confirma; la bitácora agrupa por frente. API interceptada.
test.use({ serviceWorkers: 'block' });

const entrada = { id: 7, texto: 'el lunes llamar al gremio de prueba', origen: 'siri', tipo: 'pendiente', titulo: 'Llamar al gremio de prueba', frente: 'red', cuando: '2030-01-07T10:00', creado: '2030-01-06T15:00:00.000Z' };

test('Siri abre la captura con el texto; la propuesta se cambia a logro y se confirma', async ({ page }) => {
  let confirmado: any = null;
  let pendientes: any[] = [];
  await page.route('**/api/private/captura**', async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    if (url.pathname.endsWith('/confirmar')) {
      confirmado = r.postDataJSON();
      pendientes = [];
      return route.fulfill({ json: { ok: true, destino: 'logro:1', pendientes, preguntas: [] } });
    }
    if (r.method() === 'POST') {
      pendientes = [entrada];
      return route.fulfill({ json: { ok: true, entrada, pendientes, preguntas: [] } });
    }
    return route.fulfill({ json: { ok: true, pendientes, preguntas: [] } });
  });
  await page.goto('/capturar?origen=siri&texto=el%20lunes%20llamar%20al%20gremio%20de%20prueba');
  await expect(page.getByLabel('Nueva captura')).toHaveValue('el lunes llamar al gremio de prueba');
  await page.getByRole('button', { name: 'Capturar', exact: true }).click();
  const p = page.getByRole('article', { name: /Propuesta/ });
  await expect(p.getByLabel('Título')).toHaveValue('Llamar al gremio de prueba');
  await p.getByRole('radio', { name: 'Logro' }).click();
  await p.getByLabel('Prueba (enlace o dato, opcional)').fill('https://ejemplo.test');
  await p.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText('Guardado en tu bitácora.')).toBeVisible();
  expect(confirmado).toMatchObject({ tipo: 'logro', frente: 'red', prueba: 'https://ejemplo.test', cuando: null });
});

test('Bitácora: agrupa por frente y valida al agregar', async ({ page }) => {
  const mes = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 7);
  const datos = { ok: true, mes, logros: [{ id: 1, fecha: `${mes}-03`, titulo: 'Clase de prueba', detalle: null, frente: 'escenario', prueba: null, origen: 'cierre' }], meses: [{ mes, n: 1 }] };
  await page.route('**/api/private/bitacora**', (route) => route.fulfill({ json: datos }));
  await page.goto('/explorar/bitacora');
  await expect(page.getByRole('region', { name: 'Escenario y docencia' })).toContainText('Clase de prueba');
  await page.getByLabel('Logro', { exact: true }).fill('Otro logro de prueba');
  await page.getByRole('button', { name: 'Guardar logro' }).click();
  await expect(page.getByText('Elige el frente.')).toBeVisible();
});

test('Cierre: sin texto suficiente avisa; con texto lleva a la bandeja', async ({ page }) => {
  await page.route('**/api/private/cierre', (route) => route.fulfill({ json: { ok: true, nuevas: [1], pendientes: [], preguntas: [] } }));
  await page.route('**/api/private/captura', (route) => route.fulfill({ json: { ok: true, pendientes: [], preguntas: [] } }));
  await page.goto('/cierre');
  await page.getByRole('button', { name: 'Proponer' }).click();
  await expect(page.getByText('Cuenta en unas frases')).toBeVisible();
  await page.getByLabel('Tu cierre').fill('Hoy terminé la propuesta de prueba. Mañana la envío.');
  await page.getByRole('button', { name: 'Proponer' }).click();
  await expect(page).toHaveURL(/\/capturar\?aviso=cierre/);
  await expect(page.getByText('Tu cierre ya está en la bandeja')).toBeVisible();
});
