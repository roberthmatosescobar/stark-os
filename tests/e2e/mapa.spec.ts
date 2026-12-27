import { expect, test } from '@playwright/test';

// 0.62 Mapa de autoridad: medidores por dimensión, «sin medir» sin estimar, evaluación de una charla y una mención. API interceptada, datos sintéticos.
test.use({ serviceWorkers: 'block' });

const dim = (id: string, nombre: string, progreso: number | null, estado: string, extra: Record<string, unknown> = {}) => ({
  id, nombre, indicador: `Indicador de ${nombre}`, meta: `Meta de ${nombre}`, progreso, estado, valores: [{ etiqueta: 'Valor sintético', valor: 1 }], falta: 'Algo sintético', nota: null, donde: { texto: 'EXPO', ruta: '/mostrar' }, ...extra,
});

test('mapa con medidores, detalle, evaluación y validación externa', async ({ page }) => {
  let evaluado: any = null;
  let mencion: any = null;
  const estado = () => ({
    ok: true,
    dimensiones: [
      dim('competencia', 'Competencia', null, 'sin_medir', { nota: 'STARK OS todavía no registra cuándo un módulo queda terminado.' }),
      dim('prueba', 'Prueba', 0.33, 'inicial'),
      dim('pensamiento', 'Pensamiento propio', 0, 'inicial'),
      dim('presencia', 'Presencia', null, 'linea_base'),
      dim('escenario', 'Escenario', evaluado ? 0.25 : 0, evaluado ? 'inicial' : 'inicial'),
      dim('validacion', 'Validación externa', mencion ? 1 : 0, mencion ? 'logrado' : 'inicial'),
      dim('integridad', 'Integridad', 0.5, 'avanza'),
    ],
    resumen: { medidas: 5, logradas: mencion ? 1 : 0, promedio: 0.3 },
    tendencia: [{ semana: '2027-01-04', datos: {} }],
    eventos: [{ id: 9, organizacion: 'Organización sintética', tipo: 'universidad', fecha: '2027-01-02', eval_n: null, eval_promedio: null, es_piloto: 0 }],
    menciones: mencion ? [{ id: 1, ...mencion, enlace: null, nota: null, sobre_indice: 1 }] : [],
  });
  await page.route('**/api/private/mapa**', async (route) => {
    const r = route.request();
    const ruta = new URL(r.url()).pathname;
    if (ruta.endsWith('/evento/9')) evaluado = r.postDataJSON();
    if (ruta.endsWith('/mencion') && r.method() === 'POST') mencion = { ...r.postDataJSON(), fecha: '2027-01-05' };
    return route.fulfill({ status: r.method() === 'POST' ? 201 : 200, json: estado() });
  });

  await page.goto('/mostrar/mapa');
  await expect(page.getByRole('heading', { name: 'Mapa de autoridad' })).toBeVisible();
  await expect(page.getByRole('meter', { name: 'Prueba: 33 % de la meta' })).toBeVisible();
  await expect(page.getByRole('meter', { name: 'Competencia: sin medir de la meta' })).toBeVisible();
  await expect(page.getByText('Midiendo línea base')).toBeVisible();
  await page.getByText('Indicador de Competencia').click();
  await expect(page.getByText('STARK OS todavía no registra cuándo un módulo queda terminado.')).toBeVisible();

  const f = page.getByRole('form', { name: 'Evaluación de Organización sintética' });
  await f.getByLabel('Personas que evaluaron en Organización sintética').fill('30');
  await f.getByLabel('Promedio de 1 a 5 en Organización sintética').fill('4,6');
  await f.getByLabel('Fue mi charla piloto').check();
  await f.getByRole('button', { name: 'Guardar evaluación' }).click();
  await expect(page.getByRole('status')).toContainText('Evaluación guardada');
  expect(evaluado).toEqual({ eval_n: 30, eval_promedio: 4.6, es_piloto: true });

  const m = page.getByRole('form', { name: 'Nueva validación externa' });
  await m.getByLabel('Tipo').selectOption('cita');
  await m.getByLabel('Quién').fill('Medio sintético');
  await m.getByLabel('Es sobre el Índice de Adopción de IA').check();
  await m.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByRole('meter', { name: 'Validación externa: 100 % de la meta' })).toBeVisible();
  expect(mencion).toMatchObject({ tipo: 'cita', fuente: 'Medio sintético', sobre_indice: true });
});
