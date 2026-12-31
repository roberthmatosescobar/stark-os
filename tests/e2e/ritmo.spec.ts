import { expect, test } from '@playwright/test';

// 0.53 Ritmo diario: Hoy muestra tus tres metas y el briefing; los ajustes muestran la agenda del iPhone. API interceptada, datos sintéticos.
test.use({ serviceWorkers: 'block' });

const base = {
  ok: true,
  fecha: '2027-01-04',
  rutina: { pasos: [{ id: 'paso-a', titulo: 'Paso de prueba A', minutos: 2 }, { id: 'paso-b', titulo: 'Paso de prueba B', minutos: 0 }], hechos: [], completa: false, racha: 2 },
  metas: [
    { tipo: 'aprender', texto: 'Clase de prueba', enlace: '/explorar/ingles', hecha: false, editada: false },
    { tipo: 'probar', texto: 'Pendiente de prueba', enlace: '/caene', hecha: false, editada: false },
    { tipo: 'mostrar', texto: 'Pieza de prueba', enlace: '/mostrar?vista=contenido', hecha: false, editada: false },
  ],
  tarjetas: [{ id: 'carga', titulo: 'Día con espacio', texto: '9 h libres hoy.', nivel: 'verde' }],
  util: {},
  ajustes: { hora_briefing: '08:00', disponibilidad: { despertar: '07:30', dormir: '23:30', caene: { dias: [1, 2, 3, 4, 5], inicio: '12:00', fin: '18:00' }, universidad: { dias: [], inicio: '19:00', fin: '22:30', desde: '2027-03-01' } } },
  calendario_url: 'https://ejemplo.test/api/calendario/abcdefghijklmnopqrstuvwxyz012345.ics',
};

test('Hoy: tres metas que se marcan y briefing con útil / no útil', async ({ page }) => {
  let estado = structuredClone(base);
  await page.route('**/api/private/ritmo**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/meta/probar')) estado.metas[1].hecha = true;
    if (url.pathname.endsWith('/util')) estado.util = { carga: 1 };
    await route.fulfill({ json: estado });
  });
  await page.goto('/');
  const metas = page.getByRole('region', { name: 'Tus tres metas' });
  const hero = page.getByRole('region', { name: 'Metas de hoy' });
  await expect(metas).toContainText('Clase de prueba');
  // Diseño 2.0: el dato protagonista de Hoy son las metas cumplidas, con lo que falta.
  await expect(hero).toContainText('0de 3 metas');
  await expect(hero).toContainText('Te faltan Aprender, Probar y Mostrar.');
  await page.getByRole('button', { name: 'Marcar meta de Probar' }).click();
  await expect(hero).toContainText('1de 3 metas');
  await expect(hero).toContainText('Te faltan Aprender y Mostrar.');
  const briefing = page.getByRole('region', { name: 'Briefing' });
  await expect(briefing).toContainText('Día con espacio');
  await briefing.getByRole('button', { name: 'Útil', exact: true }).click();
  await expect(briefing).toContainText('Marcada útil');
});

test('Ritmo diario: rutina, horarios y agenda del iPhone', async ({ page }) => {
  await page.route('**/api/private/ritmo**', (route) => route.fulfill({ json: base }));
  await page.goto('/explorar/ritmo');
  await expect(page.getByRole('heading', { name: 'Ritmo diario' })).toBeVisible();
  await expect(page.getByLabel('Paso 1', { exact: true })).toHaveValue('Paso de prueba A');
  await expect(page.getByRole('region', { name: 'Agenda en tu iPhone' })).toContainText('Añadir calendario suscrito');
  await expect(page.getByRole('region', { name: 'Agenda en tu iPhone' })).toContainText('abcdefghijklmnopqrstuvwxyz012345.ics');
  await expect(page.getByRole('button', { name: 'Lun', exact: true }).first()).toHaveAttribute('aria-pressed', 'true');
});
