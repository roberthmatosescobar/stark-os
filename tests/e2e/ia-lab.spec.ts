import { expect, test } from '@playwright/test';

// STARK Academy de IA (0.19): Aula para clases SAI, botón «Practicar» y Laboratorio de IA, con la API interceptada.
test.use({ serviceWorkers: 'block' });

const markdown = [
  '# STARK Academy de IA — SAI-003 v1.0',
  '',
  '# Práctica',
  '',
  'Escribe el prompt con rol, contexto, tarea y formato.',
  '',
  '**Practicar:** Prompt con rol y formato',
].join('\n');

test('la clase SAI abre el laboratorio, se guarda una práctica evaluada y se compara por modelo', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  const practicas: Record<string, unknown>[] = [
    {
      id: '22222222-2222-4222-8222-222222222222',
      creado: '2026-12-14T15:00:00Z',
      clase_id: 'SAI-003',
      ejercicio: 'Prompt con rol y formato',
      modelo: 'chatgpt',
      prompt: 'Prompt anterior',
      respuesta: 'Respuesta anterior',
      rubrica: { exactitud: 2, fuentes: 2, pertinencia: 2, estructura: 2, utilidad: 2, riesgos: 2 },
      total: 12,
      nota: null,
    },
  ];
  let enviado: Record<string, unknown> | null = null;
  await page.route('**/api/private/executive/clase/SAI-003', (route) =>
    route.fulfill({
      json: {
        ok: true,
        clase: { id: 'SAI-003', version: '1.0', titulo: 'Prompting profesional', semana: 1, duracion: 180, bytes: markdown.length, importado: '2026-12-12T00:00:00Z', markdown },
        progreso: {},
        notas: [],
        estudio: { pomodoros: 0, minutos: 0 },
      },
    }),
  );
  await page.route('**/api/private/pomodoro**', (route) => route.fulfill({ json: { ok: true, activo: null, hoy: { pomodoros: 0, minutos: 0 }, ajustes: {} } }));
  await page.route('**/api/private/ia-lab', async (route) => {
    if (route.request().method() === 'POST') {
      enviado = route.request().postDataJSON();
      practicas.unshift({ id: '33333333-3333-4333-8333-333333333333', creado: '2026-12-14T16:00:00Z', respuesta: null, nota: null, ...enviado, total: 15 });
      return route.fulfill({ status: 201, json: { ok: true, practica: practicas[0] } });
    }
    return route.fulfill({ json: { ok: true, practicas } });
  });

  await page.goto('/explorar/ia/aula?clase=SAI-003');
  await expect(page.getByRole('link', { name: '← STARK Academy' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Sección de la clase' }).selectOption({ label: '2/2 · Práctica' });
  const boton = page.getByRole('link', { name: /Practicar en el Laboratorio de IA/ });
  await expect(boton).toContainText('Prompt con rol y formato · 1 práctica guardada');
  await boton.click();
  await expect(page).toHaveURL(/\/explorar\/ia\/laboratorio\?clase=SAI-003&ejercicio=/);
  await expect(page.getByRole('heading', { name: 'Laboratorio de IA', level: 1 })).toBeVisible();
  await expect(page.getByText('Ejercicio de SAI-003: Prompt con rol y formato')).toBeVisible();

  await page.getByRole('button', { name: 'Claude' }).click();
  await page.getByLabel('1 · Tu prompt').fill('Actúa como CFO y resume en 5 puntos.');
  await expect(page.getByRole('link', { name: 'Abrir Claude ↗' })).toHaveAttribute('href', 'https://claude.ai/new');
  await page.getByLabel('2 · La respuesta del modelo').fill('1. Liquidez…');
  for (const c of ['Exactitud', 'Fuentes', 'Pertinencia']) await page.getByRole('group', { name: c }).getByRole('button', { name: /^3/ }).click();
  for (const c of ['Estructura', 'Utilidad', 'Riesgos y límites']) await page.getByRole('group', { name: c }).getByRole('button', { name: /^2/ }).click();
  await expect(page.getByText('Total: 15 de 18')).toBeVisible();
  await page.getByRole('button', { name: 'Guardar práctica' }).click();
  await expect(page.getByText(/Práctica guardada/)).toBeVisible();
  expect(enviado).toMatchObject({
    modelo: 'claude',
    clase_id: 'SAI-003',
    ejercicio: 'Prompt con rol y formato',
    rubrica: { exactitud: 3, fuentes: 3, pertinencia: 3, estructura: 2, utilidad: 2, riesgos: 2 },
  });
  const comparacion = page.getByRole('region', { name: 'Comparación por modelo' });
  await expect(comparacion).toContainText('Claude');
  await expect(comparacion).toContainText('15/18');
  await expect(comparacion).toContainText('12/18');
  expect(errores).toEqual([]);
});
