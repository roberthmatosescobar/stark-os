import { expect, test } from '@playwright/test';

// Hoy (0.19.2): las dos academias aparecen, cada una con su clase actual, con la API interceptada.
test.use({ serviceWorkers: 'block' });

const clase = (id: string, titulo: string) => ({ id, version: '1.0', titulo, semana: 1, duracion: 180, bytes: 1000, importado: '2026-12-12T00:00:00Z' });

test('Hoy muestra la Executive Academy y la STARK Academy de IA', async ({ page }) => {
  await page.route('**/api/private/executive', (route) =>
    route.fulfill({
      json: {
        ok: true,
        clases: [clase('SEA-001', 'Founder Communication & Strategic Authority'), clase('SAI-001', 'Diagnóstico y línea base de 8 competencias')],
        progreso: { 'SEA-001': { seccion: '2' } },
        estudio: {},
        hoy: 50,
        hoy_por_programa: { SAI: 50 },
        sync: null,
        sync_configurado: true,
      },
    }),
  );
  await page.goto('/');
  const executive = page.getByRole('region', { name: 'Executive Academy' });
  await expect(executive).toContainText('Founder Communication & Strategic Authority');
  await expect(executive).toContainText('En progreso');
  await expect(executive.getByRole('link', { name: 'Abrir la clase' })).toHaveAttribute('href', '/explorar/executive/aula?clase=SEA-001');
  const ia = page.getByRole('region', { name: 'STARK Academy · IA' });
  await expect(ia).toContainText('SAI-001 · hoy llevas 50 min');
  await expect(ia).toContainText('Diagnóstico y línea base de 8 competencias');
  await expect(ia.getByRole('link', { name: 'Abrir la clase' })).toHaveAttribute('href', '/explorar/ia/aula?clase=SAI-001');
});
