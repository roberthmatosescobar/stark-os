import { expect, test } from '@playwright/test';

// Prueba de voz (0.15.3): con el micrófono simulado de Chrome, la página graba 5 s y deja escucharla.
// WebKit en Linux no tiene micrófono simulado: esta prueba corre solo en Chromium.
test.skip(process.env.NAVEGADOR === 'webkit', 'Sin micrófono simulado en WebKit');
test.use({
  permissions: ['microphone'],
  launchOptions: {
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  },
});

test('prueba de voz: graba, deja escuchar y permite el micrófono solo al sitio', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  await page.goto('/diagnostico');
  await expect(page.getByRole('heading', { name: 'Prueba de voz' })).toBeVisible();
  await page.getByRole('button', { name: 'Probar grabación (5 s)' }).click();
  await expect(page.getByRole('meter', { name: 'Nivel del micrófono' })).toBeVisible();
  await expect(page.getByTestId('voz-grabacion')).toContainText('Funciona', { timeout: 15_000 });
  await expect(page.locator('audio')).toHaveCount(1);
  await expect(page.locator('dd').filter({ hasText: / KB$/ })).toBeVisible();
  // La política del sitio permite el micrófono solo para el propio sitio.
  const cabeceras = (await page.request.get('/')).headers();
  expect(cabeceras['permissions-policy']).toContain('microphone=(self)');
  expect(cabeceras['content-security-policy']).toContain("media-src 'self' blob:");
  expect(errores).toEqual([]);
});

// Laboratorio de voz (0.16): flujo completo con el micrófono simulado de Chrome (pitidos periódicos) y la API
// interceptada aquí mismo, para no depender de una sesión con passkey.
test.describe('laboratorio de voz', () => {
  test.use({ serviceWorkers: 'block' });

  test('graba, mide pausas, transcribe, compara con la línea base y guarda', async ({ page }) => {
    const errores: string[] = [];
    page.on('pageerror', (e) => errores.push(String(e)));
    const base = {
      id: '11111111-1111-4111-8111-111111111111',
      creado: '2026-12-10T15:00:00.000Z',
      ejercicio: 'linea_base',
      clase_id: null,
      duracion_ms: 4000,
      habla_ms: 3000,
      pausas: 1,
      pausas_largas: 0,
      pausa_media_ms: 400,
      volumen_db: -30,
      texto: 'Bueno, son tres razones.',
      palabras: 4,
      muletillas: { bueno: 1 },
      nota: null,
      es_base: true,
    };
    let enviado: { tipo: string; bytes: number } | null = null;
    let guardado: any = null;
    await page.route('**/api/private/voz/transcribir', async (route) => {
      const cuerpo = route.request().postDataBuffer()!;
      enviado = { tipo: route.request().headers()['content-type'], bytes: cuerpo.length };
      await route.fulfill({ json: { ok: true, texto: 'Mi propuesta es aprobar el piloto, ¿no?', palabras: 7, muletillas: { '¿no?': 1 } } });
    });
    await page.route('**/api/private/voz', async (route) => {
      if (route.request().method() === 'POST') {
        guardado = route.request().postDataJSON();
        await route.fulfill({ status: 201, json: { ok: true, grabacion: { ...base, ...guardado, id: '22222222-2222-4222-8222-222222222222', es_base: false, palabras: 7, muletillas: { '¿no?': 1 } } } });
      } else await route.fulfill({ json: { ok: true, grabaciones: guardado ? [{ ...base, id: '2', es_base: false }, base] : [base] } });
    });

    await page.goto('/explorar/executive/laboratorio');
    await expect(page.getByRole('heading', { name: 'Laboratorio de voz' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Ejercicio' })).toHaveValue('linea_base');
    await expect(page.getByRole('combobox', { name: 'Ejercicio' })).toContainText('2 min');
    await page.getByRole('button', { name: 'Empezar a grabar' }).click();
    await expect(page.getByRole('meter', { name: 'Nivel del micrófono' })).toBeVisible();
    await page.waitForTimeout(4500);
    await page.getByRole('button', { name: 'Detener y analizar' }).click();

    await expect(page.getByText('Hoy frente a tu línea base')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('voz-texto')).toHaveText('Mi propuesta es aprobar el piloto, ¿no?');
    await expect(page.getByRole('list', { name: 'Muletillas encontradas' })).toContainText('«¿no?» × 1');
    expect(enviado!.tipo).toBe('audio/wav');
    expect(enviado!.bytes).toBeGreaterThan(44);
    const cifras = page.getByTestId('voz-cifras');
    await expect(cifras).toContainText('Base: 4,0 s');
    await expect(cifras).toContainText('pal/min');

    // Fichas: cada cifra se abre con su explicación, tu dato y referencias publicadas con su fuente.
    await cifras.getByRole('button', { name: /Velocidad/ }).click();
    const ficha = page.getByTestId('voz-ficha');
    await expect(ficha).toContainText('Con qué compararlo');
    await expect(ficha).toContainText('Schwab (2015)');
    await expect(ficha.getByRole('link', { name: /Schwab/ }).first()).toHaveAttribute('href', /redalyc/);
    await cifras.getByRole('button', { name: /Muletillas/ }).click();
    await expect(ficha).toContainText('Cuáles fueron');
    await expect(ficha.locator('mark')).toHaveText(['¿no?']);
    await cifras.getByRole('button', { name: /Volumen/ }).click();
    await expect(ficha).toContainText('No existe un valor «correcto» en dBFS');
    if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/laboratorio-voz.png`, fullPage: true });
    await page.getByRole('button', { name: 'Cerrar ficha' }).click();
    await expect(ficha).toHaveCount(0);
    await page.getByLabel('¿Qué notaste al escucharte?').fill('Más pausas antes de la cifra.');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Guardada en tu historial.')).toBeVisible();
    expect(guardado).toMatchObject({ ejercicio: 'linea_base', nota: 'Más pausas antes de la cifra.', texto: 'Mi propuesta es aprobar el piloto, ¿no?' });
    expect(guardado.duracion_ms).toBeGreaterThan(1000);
    expect(guardado.habla_ms).toBeLessThanOrEqual(guardado.duracion_ms);
    expect(guardado.pausas).toBeGreaterThanOrEqual(guardado.pausas_largas);
    expect(guardado.tramos).toHaveLength(guardado.pausas);
    // El audio queda en este teléfono: el panel de almacenamiento lo cuenta.
    await expect(page.getByTestId('voz-uso')).toContainText('1 audio');
    expect(errores).toEqual([]);
  });
});

// 0.17: en el Aula, «**Grabar:** ejercicio» se convierte en un botón que abre el laboratorio con la clase y el ejercicio.
test.describe('botón Grabar en las clases', () => {
  test.use({ serviceWorkers: 'block' });

  test('lleva al laboratorio con la clase y el ejercicio, y cuenta las grabaciones', async ({ page }) => {
    const markdown = [
      '# STARK Executive Academy — SEA-099 v1.0',
      '',
      '# UNIDAD 6. Laboratorio',
      '',
      '## 6.2. Tres velocidades — 5 minutos',
      '',
      'Lee el párrafo tres veces.',
      '',
      '**Grabar:** 6.2 Tres velocidades',
    ].join('\n');
    await page.route('**/api/private/executive/clase/SEA-099', (route) =>
      route.fulfill({
        json: {
          ok: true,
          clase: { id: 'SEA-099', version: '1.0', titulo: 'Clase de prueba', semana: 1, duracion: 180, bytes: markdown.length, importado: '2026-12-12T00:00:00Z', markdown },
          progreso: {},
          notas: [],
          estudio: { pomodoros: 0, minutos: 0 },
        },
      }),
    );
    await page.route('**/api/private/voz', (route) =>
      route.fulfill({ json: { ok: true, grabaciones: [{ ejercicio: '6.2 Tres velocidades', clase_id: 'SEA-099' }, { ejercicio: '6.2 Tres velocidades', clase_id: 'SEA-099' }, { ejercicio: 'otro', clase_id: 'SEA-001' }] } }),
    );
    await page.route('**/api/private/pomodoro**', (route) => route.fulfill({ json: { ok: true, activo: null, hoy: { pomodoros: 0, minutos: 0 }, ajustes: {} } }));
    await page.goto('/explorar/executive/aula?clase=SEA-099');
    const seccion = page.getByRole('combobox').first();
    const valor = await seccion.evaluate((s: HTMLSelectElement) => [...s.options].find((o) => o.text.includes('UNIDAD 6'))?.value);
    if (valor) await seccion.selectOption(valor);
    const boton = page.getByRole('link', { name: /Grabar este ejercicio/ });
    await expect(boton).toContainText('6.2 Tres velocidades · 2 grabaciones en el laboratorio');
    await expect(boton).toHaveAttribute('href', '/explorar/executive/laboratorio?clase=SEA-099&ejercicio=6.2%20Tres%20velocidades');

    // 0.23.1: el laboratorio explica en qué consiste el ejercicio, con el texto de la clase.
    await page.unroute('**/api/private/voz');
    await page.route('**/api/private/voz', (route) => route.fulfill({ json: { ok: true, grabaciones: [] } }));
    await boton.click();
    const consigna = page.getByRole('region', { name: 'Qué tienes que hacer' });
    await expect(consigna).toContainText('6.2. Tres velocidades');
    await expect(consigna).toContainText('De SEA-099 · 5 minutos');
    await expect(consigna).toContainText('Lee el párrafo tres veces.');
    if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/laboratorio-consigna.png` });
    // Al cambiar de ejercicio, cambia la consigna.
    await page.getByRole('combobox', { name: 'Ejercicio' }).selectOption('libre');
    await expect(consigna).toContainText('Práctica libre');
    await expect(consigna).toContainText('habla sin leer');
    await consigna.getByRole('button').click();
    await expect(consigna).not.toContainText('habla sin leer');
  });
});
