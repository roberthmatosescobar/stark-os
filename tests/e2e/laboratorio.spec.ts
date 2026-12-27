import { expect, test } from '@playwright/test';

// 0.57 Laboratorio de casos: la plantilla crea el caso ARGOS; el diseño se fija; el cronómetro registra una medición. API interceptada.
test.use({ serviceWorkers: 'block' });

const caso = (estado: string, fijado: string | null) => ({
  id: 1, nombre: 'Caso 1 · ARGOS', pregunta: '¿Pregunta de prueba?', hipotesis: 'Hipótesis de prueba', tarea: 'Tarea de prueba', criterio: 'Criterio de prueba',
  muestra_min: 10, permiso: 'Permiso de prueba', estado, limitaciones: '', conclusion: '', fijado,
});
const detalle = (estado: string, fijado: string | null, mediciones: unknown[] = []) => ({
  ok: true, caso: caso(estado, fijado), mediciones, hallazgos: [],
  resumen: { base: { n: mediciones.length, mediana_s: mediciones.length ? 95 : null, media_s: null, acierto: mediciones.length ? 100 : null }, asistida: { n: 0, mediana_s: null, media_s: null, acierto: null }, suficiente: false, cambio_tiempo: null, cambio_acierto: null },
  ficha: '# Caso 1 · ARGOS',
});

test('plantilla, fijar diseño y medir una tarea', async ({ page }) => {
  let estado = 'diseno';
  let fijado: string | null = null;
  let mediciones: unknown[] = [];
  let medido: any = null;
  page.on('dialog', (d) => d.accept());
  await page.route('**/api/private/casos**', async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    if (url.pathname === '/api/private/casos' && r.method() === 'GET')
      return route.fulfill({ json: { ok: true, casos: [], plantilla: { nombre: 'Caso 1 · ARGOS', pregunta: '¿Pregunta de prueba?', hipotesis: '', tarea: '', criterio: '', permiso: '' } } });
    if (url.pathname.endsWith('/estado')) {
      estado = r.postDataJSON().estado;
      fijado = '2027-01-04T15:00:00.000Z';
    }
    if (url.pathname.endsWith('/mediciones')) {
      medido = r.postDataJSON();
      mediciones = [{ id: 1, fase: 'base', tarea: medido.tarea, segundos: medido.segundos, correcto: medido.correcto ? 1 : 0, nota: null, fecha: '2027-01-04' }];
    }
    return route.fulfill({ json: detalle(estado, fijado, mediciones) });
  });
  await page.goto('/mostrar/laboratorio');
  await page.getByRole('button', { name: 'Crear el caso ARGOS con esta plantilla' }).click();
  await expect(page.getByRole('heading', { name: 'Caso 1 · ARGOS' })).toBeVisible();
  await page.getByRole('button', { name: 'Fijar y medir la línea base' }).click();
  await expect(page.getByText(/fijado el 2027-01-04/)).toBeVisible();
  await page.getByLabel('Qué buscas (en pocas palabras)').fill('Documento de prueba');
  await page.getByRole('button', { name: 'Empezar cronómetro' }).click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Detener' }).click();
  await page.getByRole('button', { name: 'Encontré el correcto' }).click();
  await expect(page.getByText('Medición guardada.')).toBeVisible();
  expect(medido).toMatchObject({ tarea: 'Documento de prueba', correcto: true });
  expect(medido.segundos).toBeGreaterThanOrEqual(1);
  await expect(page.getByRole('region', { name: 'Mediciones' })).toContainText('Documento de prueba');
});
