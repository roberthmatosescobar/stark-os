import { expect, test, type Page } from '@playwright/test';

// Stark English Academy 0.26 (entrega 2): shadowing con revisión, sonidos difíciles, lectura en voz alta,
// conversación con JARVIS, diccionario y subtítulos opcionales. API interceptada; micrófono simulado de Chrome.
test.skip(process.env.NAVEGADOR === 'webkit', 'Sin micrófono simulado en WebKit');
test.use({
  serviceWorkers: 'block',
  permissions: ['microphone'],
  launchOptions: {
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  },
});

const leccion = {
  id: 'ENG-A1-900', nivel: 'A1', titulo: 'Lección de prueba',
  bloques: [{ id: 'academico', actividades: [{ id: 'a1', tipo: 'lectura', titulo: 'Leer un diálogo', minutos: 20, texto: '**Anna:** Hello, where is my wallet?\n\n**Tom:** It is in your bag.' }] }],
  tarjetas: [],
};

async function api(page: Page) {
  const enviados: Record<string, any[]> = { toma: [], conversar: [], diccionario: [] };
  await page.route('**/api/private/ingles', (r) => r.fulfill({ json: { ok: true, lecciones: [{ id: 'ENG-A1-900', nivel: 'A1' }] } }));
  await page.route('**/api/private/ingles/leccion/ENG-A1-900', (r) => r.fulfill({ json: { ok: true, leccion, progreso: {}, items: [], tomas: [] } }));
  await page.route('**/api/private/ingles/laboratorio', (r) => r.fulfill({ json: { ok: true, tomas: [] } }));
  await page.route('**/api/private/ingles/voz', (r) => r.fulfill({ status: 503, json: { ok: false, error: 'sin_servicio', message: 'Sin voz en pruebas.' } }));
  await page.route('**/api/private/ingles/transcribir', (r) =>
    r.fulfill({
      json: {
        ok: true, texto: 'I leave in Lima', palabras: 4,
        ritmo: { pausas: [{ despues: 'in', segundos: 0.8, entreIdeas: false }], entreIdeas: 0, aMitad: 1, palabrasPorMinuto: 96 },
        muletillas: { total: 1, detalle: { um: 1 } },
      },
    }),
  );
  await page.route('**/api/private/ingles/toma', async (r) => {
    enviados.toma.push(r.request().postDataJSON());
    await r.fulfill({ json: { ok: true, id: 'x', faltan: null, palabras: 4, reconocido: 75 } });
  });
  await page.route('**/api/private/ingles/conversaciones', (r) =>
    r.fulfill({ json: { ok: true, max_turnos: 8, conversaciones: [], escenarios: [{ id: 'networking', titulo: 'Networking en un evento', objetivo: 'Preséntate.', apertura: "Hi there! I'm Emma. What's your name?" }] } }),
  );
  await page.route('**/api/private/ingles/conversar', async (r) => {
    const b = r.request().postDataJSON();
    enviados.conversar.push(b);
    const apertura = { rol: 'jarvis', texto: "Hi there! I'm Emma. What's your name?", creado: '' };
    await r.fulfill({
      json: b.texto
        ? { ok: true, id: 'conv-1', terminado: false, mensajes: [apertura, { rol: 'yo', texto: b.texto, creado: '' }, { rol: 'jarvis', texto: 'Nice to meet you. Where are you from?', creado: '' }] }
        : { ok: true, id: 'conv-1', terminado: false, mensajes: [apertura] },
    });
  });
  await page.route('**/api/private/ingles/conversar/cierre', (r) =>
    r.fulfill({
      json: {
        ok: true,
        cierre: { bien: 'Te presentaste.', objetivo_cumplido: true, errores: [{ dijiste: 'I from Lima', mejor: "I'm from Lima.", por_que: 'Falta el verbo to be.' }], frases_utiles: [{ en: 'What do you do?', es: '¿A qué te dedicas?' }], siguiente: 'Haz una pregunta.' },
      },
    }),
  );
  await page.route('**/api/private/ingles/diccionario**', async (r) => {
    enviados.diccionario.push(new URL(r.request().url()).searchParams.get('p'));
    await r.fulfill({ json: { ok: true, entrada: { palabra: 'wallet', fonetica: '/ˈwɔː.lɪt/', es: 'billetera, cartera', significados: [{ tipo: 'noun', definicion: 'A small case for money.', ejemplo: 'My wallet is in my bag.' }], fuente: 'Wiktionary vía Free Dictionary API (CC BY-SA)' } } });
  });
  return enviados;
}

const abrir = async (page: Page, ejercicio: RegExp) => {
  await page.goto('/explorar/ingles/laboratorio');
  await page.getByRole('list', { name: 'Ejercicios' }).getByRole('button', { name: ejercicio }).click();
};

test('shadowing con revisión: compara palabra por palabra, muestra ritmo y guarda lo esperado', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  const enviados = await api(page);
  await abrir(page, /Shadowing con revisión/);
  await expect(page.getByTestId('lab-explicacion')).toContainText('Comparar: modelo y luego yo');
  await page.getByLabel('Frase en inglés').fill('I live in Lima.');
  await page.getByRole('button', { name: /Grabarme repitiendo/ }).click();
  await page.waitForTimeout(3000);
  await page.getByRole('button', { name: /Detener/ }).click();
  const dif = page.getByTestId('ingles-diferencias').first();
  await expect(dif).toContainText('75%', { timeout: 15_000 });
  await expect(dif).toContainText('Se oyó: «leave» en vez de «live»');
  await expect(page.getByTestId('ingles-ritmo')).toContainText('96 palabras por minuto');
  await expect(page.getByTestId('ingles-ritmo')).toContainText('Muletillas: um ×1');
  await expect(page.getByTestId('ingles-comparar')).toBeVisible();
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/ingles-shadowing-revision.png`, fullPage: true });
  await page.getByRole('button', { name: 'Usar esta toma' }).click();
  await expect.poll(() => enviados.toma.length).toBe(1);
  expect(enviados.toma[0]).toMatchObject({ leccion_id: 'LIBRE', actividad_id: 'shadowing', esperado: 'I live in Lima.', tipo: 'shadowing', texto: 'I leave in Lima' });
  expect(errores).toEqual([]);
});

test('sonidos difíciles: explicación, pares y prueba de oído', async ({ page }) => {
  await api(page);
  await abrir(page, /Sonidos difíciles/);
  await expect(page.getByText(/En español solo hay una i/)).toBeVisible();
  await expect(page.getByText('sheep', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '▶ Escuchar una de las dos' }).click();
  await page.getByRole('region', { name: 'Sonidos difíciles' }).getByRole('button', { name: 'ship', exact: true }).click();
  await expect(page.getByRole('status')).toContainText(/Llevas [01]\/1/);
  await page.getByRole('button', { name: 'b / v' }).click();
  await expect(page.getByText('vest', { exact: true })).toBeVisible();
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/ingles-sonidos.png`, fullPage: true });
});

test('lectura en voz alta con diccionario al tocar una palabra', async ({ page }) => {
  const enviados = await api(page);
  await abrir(page, /Lectura en voz alta/);
  await page.getByRole('combobox').selectOption({ label: 'ENG-A1-900 · Leer un diálogo' });
  await page.getByRole('button', { name: 'wallet', exact: true }).click();
  const dic = page.getByRole('dialog', { name: 'Diccionario: wallet' });
  await expect(dic).toContainText('billetera, cartera');
  await expect(dic).toContainText('/ˈwɔː.lɪt/');
  await expect(dic).toContainText('Wiktionary');
  expect(enviados.diccionario).toEqual(['wallet']);
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/ingles-diccionario.png` });
  await dic.getByRole('button', { name: 'Cerrar diccionario' }).click();
  await expect(dic).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Grabar la lectura/ })).toBeVisible();
});

test('conversación con JARVIS: turno escrito y devolución final', async ({ page }) => {
  const enviados = await api(page);
  await abrir(page, /Conversación con JARVIS/);
  await page.getByRole('button', { name: /Networking en un evento/ }).click();
  const msgs = page.getByTestId('conversacion-mensajes');
  await expect(msgs).toContainText("I'm Emma");
  await page.getByLabel('Respuesta escrita').fill("I'm Roberth, I from Lima");
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(msgs).toContainText('Where are you from?');
  expect(enviados.conversar.at(-1)).toMatchObject({ id: 'conv-1', escenario: 'networking', nivel: 'A1', texto: "I'm Roberth, I from Lima" });
  await page.getByRole('button', { name: 'Terminar y ver devolución' }).click();
  const c = page.getByTestId('conversacion-cierre');
  await expect(c).toContainText('Cumpliste el objetivo');
  await expect(c).toContainText("I'm from Lima.");
  await expect(c).toContainText('What do you do?');
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/ingles-conversacion.png`, fullPage: true });
});

test('subtítulos en vivo: apagados por defecto y se recuerdan si los activas', async ({ page }) => {
  await api(page);
  await page.goto('/explorar/ingles/laboratorio');
  const caja = page.getByRole('checkbox', { name: /Subtítulos en vivo/ });
  await expect(caja).not.toBeChecked();
  await caja.check();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: /Subtítulos en vivo/ })).toBeChecked();
});
