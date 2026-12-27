import { expect, test } from '@playwright/test';

// 0.43 Revisión semanal: la vista con cifras medidas, con la API interceptada (datos sintéticos).
test.use({ serviceWorkers: 'block' });

test('la revisión semanal muestra CAENE, finanzas, academias y productividad', async ({ page }) => {
  await page.route('**/api/private/revision*', (route) =>
    route.fulfill({
      json: {
        ok: true,
        semana: { desde: '2027-01-04', hasta: '2027-01-10' },
        estudio: { executive: 540, ia: 600, ingles: 1260, anterior: { executive: 600, ia: 600, ingles: 1000 } },
        finanzas: { gastos: 320, ingresos: 1000, categorias: [{ nombre: 'Pasajes', monto: 120 }], gastos_anterior: 400 },
        productividad: { arc_completados: 9, enfoque_min: 750, sesiones_lectura: 4 },
        caene: { cobrado: [{ moneda: 'PEN', monto: 5000, evidencias: 1 }], cobros_por_confirmar: 1, emitidas: [], por_hacer: 1, por_responsable: { Roberth: { atrasados: 0, criticos: 1, por_vencer: 0, sin_respuesta: 3 } } },
        brujula: {
          frentes: [
            { id: 'competencia', minutos: 180, acciones: 0 },
            { id: 'prueba', minutos: 50, acciones: 1 },
            { id: 'pensamiento', minutos: 0, acciones: 0 },
            { id: 'presencia', minutos: 0, acciones: 0 },
            { id: 'escenario', minutos: 0, acciones: 0 },
            { id: 'red', minutos: 0, acciones: 2 },
            { id: 'trayectoria', minutos: 300, acciones: 3 },
          ],
          sin_frente_min: 25,
          ingles: { minutos: 180, plan: 240 },
          alertas: ['Inglés por debajo del plan: 180 de 240 min.', 'Presencia quedó en cero esta semana.'],
        },
      },
    }),
  );
  await page.goto('/revision');
  await expect(page.getByRole('heading', { name: 'Revisión semanal' })).toBeVisible();
  await expect(page.getByText('Del 04/01/2027 al 10/01/2027')).toBeVisible();
  const caene = page.getByRole('region', { name: 'CAENE' });
  await expect(caene).toContainText('S/ 5,000');
  await expect(caene).toContainText('1 por confirmar');
  await expect(caene).toContainText('1 críticos · 3 sin respuesta');
  await expect(page.getByRole('region', { name: 'Finanzas · REACTOR' })).toContainText('-20 % vs. la semana anterior');
  await expect(page.getByRole('region', { name: 'Academias · tiempo real' })).toContainText('21 h');
  await expect(page.getByRole('region', { name: 'Productividad' })).toContainText('12 h 30 min');
  const brujula = page.getByRole('region', { name: /Brújula/ });
  await expect(brujula).toContainText('Presencia quedó en cero esta semana.');
  await expect(brujula).toContainText('Trayectoria ejecutiva');
  await expect(brujula).toContainText('5 h');
  await expect(brujula).toContainText('25 min de enfoque sin frente');
});
