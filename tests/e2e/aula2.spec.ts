import { expect, test } from '@playwright/test';

// Academias 2.0 (0.40): bloques interactivos en el Aula y repaso diario unificado, con la API interceptada. Datos sintéticos.
test.use({ serviceWorkers: 'block' });

const f = (lang: string, v: unknown) => ['```' + lang, typeof v === 'string' ? v : JSON.stringify(v), '```', ''].join('\n');
const markdown = [
  '# STARK Executive Academy — SEA-001 v2.0',
  '',
  '- Formato: 2.0',
  '',
  '# Teoría',
  '',
  f('comprueba', {
    id: 'u1',
    preguntas: [
      { id: 'a', enunciado: '¿Qué va primero?', opciones: ['La conclusión', 'Los detalles'], correcta: 0, explicacion: 'Primero la idea.' },
      { id: 'b', enunciado: 'Pregunta b', opciones: ['Sí', 'No'], correcta: 0, explicacion: 'Explicación b.' },
      { id: 'c', enunciado: 'Pregunta c', opciones: ['Sí', 'No'], correcta: 1, explicacion: 'Explicación c.' },
    ],
  }),
  f('dato', { texto: 'Dato sintético de prueba.', fuente: 'Fuente sintética', url: 'https://example.org/dato' }),
  f('tip', 'Haz una pausa.\nFuente: Guía sintética | https://example.org/guia'),
  f('ejercicio', {
    id: 'e1', titulo: 'Abre con la conclusión', minutos: 20, consigna: 'Graba 60 segundos.', pista: 'Una frase.', solucion: 'Modelo sintético.', lab: 'voz',
    rubrica: [{ criterio: 'Claridad', niveles: ['Confusa', 'Aceptable', 'Clara'] }, { criterio: 'Pausas', niveles: ['Ninguna', 'Algunas', 'Bien puestas'] }],
  }),
  f('tarjetas', [{ id: 't1', frente: '¿Regla de la pirámide?', reverso: 'Conclusión primero.' }]),
].join('\n');

test('el Aula muestra los bloques 2.0 y guarda respuestas y rúbrica', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  const guardados: { clave: string; valor: string | null }[] = [];
  let añadidas = false;
  await page.route('**/api/private/executive/clase/SEA-001', (route) =>
    route.fulfill({
      json: {
        ok: true,
        clase: { id: 'SEA-001', version: '2.0', titulo: 'Prueba 2.0', semana: 1, duracion: 180, bytes: markdown.length, importado: '2026-12-24T00:00:00Z', markdown },
        progreso: {},
        notas: [],
        estudio: { pomodoros: 0, minutos: 0 },
      },
    }),
  );
  await page.route('**/api/private/executive/clase/SEA-001/progreso', (route) => {
    guardados.push(route.request().postDataJSON());
    return route.fulfill({ json: { ok: true } });
  });
  await page.route('**/api/private/aula/clase/SEA-001/tarjetas', (route) => {
    if (route.request().method() === 'POST') {
      añadidas = true;
      return route.fulfill({ json: { ok: true, añadidas: 1, primer_repaso: '2026-12-25' } });
    }
    return route.fulfill({ json: { ok: true, activas: [] } });
  });
  await page.route('**/api/private/pomodoro**', (route) => route.fulfill({ json: { ok: true, activo: null, hoy: { pomodoros: 0, minutos: 0 }, ajustes: {} } }));
  await page.route('**/api/private/voz**', (route) => route.fulfill({ json: { ok: true, grabaciones: [] } }));

  await page.goto('/explorar/executive/aula?clase=SEA-001');
  await page.getByRole('combobox', { name: 'Sección de la clase' }).selectOption({ label: '2/2 · Teoría' });
  await page.getByRole('button', { name: 'La conclusión' }).click();
  await expect(page.getByText('✓ Correcto.')).toBeVisible();
  await expect(page.getByText('Primero la idea.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Fuente sintética' })).toHaveAttribute('href', 'https://example.org/dato');
  await expect(page.getByRole('link', { name: 'Guía sintética' })).toBeVisible();
  await page.getByRole('button', { name: 'Nivel 3: Clara' }).click();
  await page.getByRole('button', { name: 'Ver respuesta modelo' }).click();
  await expect(page.getByText('Modelo sintético.')).toBeVisible();
  await expect(page.getByRole('link', { name: /Grabar en el Laboratorio de voz/ })).toBeVisible();
  await page.getByRole('button', { name: /Añadir estas tarjetas/ }).click();
  await expect(page.getByText(/1 tarjetas en tu repaso/)).toBeVisible();
  expect(añadidas).toBe(true);
  expect(guardados).toEqual(expect.arrayContaining([{ clave: 'cq:u1.a', valor: '0' }, { clave: 'rub:e1.0', valor: '2' }]));
  expect(errores).toEqual([]);
});

test('el repaso diario intercala Executive e inglés y califica cada tarjeta', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  const respuestas: unknown[] = [];
  await page.route('**/api/private/aula/repaso', (route) =>
    route.fulfill({
      json: {
        ok: true,
        hoy: '2026-12-28',
        tarjetas: [{ id: 'SEA-001|t1', clase_id: 'SEA-001', frente: '¿Regla de la pirámide?', reverso: 'Conclusión primero.', paso: 0, vence: '2026-12-28' }],
        por_academia: { SEA: 1, SAI: 0, ENG: 1, CHRONOS: 2 },
        proxima: null,
        programadas: 0,
      },
    }),
  );
  await page.route('**/api/private/aula/tarjeta/**', (route) => {
    respuestas.push(route.request().postDataJSON());
    return route.fulfill({ json: { ok: true, vence: '2026-12-31', otra_vez_hoy: false } });
  });
  await page.route('**/api/private/ingles/practica', (route) =>
    route.fulfill({ json: { ok: true, hoy: '2026-12-28', tarjetas: [{ id: 'ENG|t1', leccion_id: 'ENG-A1-001', es: 'Mucho gusto.', paso: 0, vence: '2026-12-28' }], futuras: { n: 0, proxima: null }, errores: [] } }),
  );
  await page.route('**/api/private/ingles/tarjeta/**', (route) => route.fulfill({ json: { ok: true, correcto: true, respuestas: ['Nice to meet you'], vence: '2026-12-31', otra_vez_hoy: false } }));

  await page.goto('/explorar/repaso');
  await expect(page.getByText('¿Regla de la pirámide?')).toBeVisible();
  await expect(page.getByRole('link', { name: /2 tarjetas de tus libros en Chronos/ })).toBeVisible();
  await page.getByRole('button', { name: /voltear/ }).click();
  await page.getByRole('button', { name: 'La sabía', exact: true }).click();
  await expect(page.getByText('Mucho gusto.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Tu respuesta en inglés' }).fill('Nice to meet you');
  await page.getByRole('button', { name: 'Comprobar' }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.getByText('¡Listo! Repasaste 2 tarjetas.')).toBeVisible();
  expect(respuestas).toEqual([{ resultado: 'autonomo' }]);
  expect(errores).toEqual([]);
});
