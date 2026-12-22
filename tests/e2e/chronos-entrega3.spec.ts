import { expect, test, type Page } from '@playwright/test';

// Chronos 0.31 (entrega 3): rutas de lectura, mapa de conexiones, laboratorio de casos con ARC, metas, resumen semanal,
// minutos por sesión y escaneo del ISBN. Todo sintético; la cámara y el lector de códigos se simulan.
test.use({ serviceWorkers: 'block' });
const shots = process.env.SHOTS_DIR;
const ahora = '2027-01-11T15:00:00.000Z';
const base = {
  subtitulo: null, edicion: null, isbn: null, idioma: null, etiquetas: [], formato: 'otro', ronda: 1, tiene_portada: false, archivado: null, borrado: null,
  creado: ahora, actualizado: ahora, colecciones: [], idea: null, n_notas: 0, n_ideas: 1, paginas_total: 200, pagina_actual: 50, estado: 'leyendo', ultima_lectura: ahora,
};
const libros = [
  { ...base, id: 'CH-A', titulo: 'Negociar con calma', autor: 'Autora A', area: 'corpcaene', paquete_id: 'CH-A' },
  { ...base, id: 'CH-B', titulo: 'Hablar menos', autor: 'Autor B', area: 'personal', paquete_id: 'CH-B' },
  { ...base, id: 'CH-C', titulo: 'Tercer libro', autor: 'Autora C', area: 'estudios', paquete_id: 'CH-C' },
];
const paquete = {
  formato: 'stark-chronos-libro/1', id: 'CH-A', version: '1.0', libro: { titulo: 'Negociar con calma', autor: 'Autora A' }, tesis: 'Tesis sintética.',
  ideas: [{ id: 'a1', titulo: 'Escucha táctica', materialidad: 'nucleo', que_dice: 'Escuchar para comprender.' }],
  rutas_lectura: [
    { minutos: 15, titulo: 'Lo esencial', pasos: ['Lee la tesis', 'Repasa la idea núcleo'] },
    { minutos: 240, titulo: 'Fin de semana', pasos: ['Lee los capítulos 3 y 4'] },
  ],
};

async function preparar(page: Page) {
  await page.addInitScript(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 48;
    HTMLMediaElement.prototype.play = async () => undefined; // sin cámara real: el cuadro no importa, el detector está simulado
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => (canvas as any).captureStream(5) }, configurable: true });
    (window as any).BarcodeDetector = class {
      detect = async () => [{ rawValue: '9780000000002' }];
    };
  });
  const env: { avance: any[]; metas: any[]; casos: any[]; editar: any[]; arc: any[]; isbn: string[] } = { avance: [], metas: [], casos: [], editar: [], arc: [], isbn: [] };
  const casos: any[] = [];
  const estado = () => ({
    ok: true, libros, colecciones: [], semana: { desde: '2027-01-05', paginas: 40, sesiones: 2, dias: 2, minutos: 90 }, metas: { horas_semana: 3, libros_anio: 12 }, notas: 0,
    sync: null, sync_configurado: true, aplicacion: { verificadas: 0, verificadas_30: 0, en_prueba: 0, pasos_enviados: 0, pasos_cumplidos: 0 },
  });
  await page.route('**/api/private/chronos', (r) => r.fulfill({ json: estado() }));
  await page.route('**/api/private/chronos/resumen-semanal', (r) => r.fulfill({ json: { ok: true, resumen: {}, texto: 'Leíste 40 páginas en 2 días (1 h 30 min de 3 h de meta).' } }));
  await page.route('**/api/private/chronos/metas', (r) => (env.metas.push(r.request().postDataJSON()), r.fulfill({ json: { ok: true, metas: r.request().postDataJSON() } })));
  await page.route('**/api/private/chronos/mapa', (r) =>
    r.fulfill({
      json: {
        ok: true, libros: libros.map(({ id, titulo, autor, area, tiene_portada, actualizado, estado: e }) => ({ id, titulo, autor, area, tiene_portada, actualizado, estado: e })),
        conexiones: [{ desde: 'CH-C', hacia: 'CH-A', relacion: 'complementa', porque: 'Se apoyan en la escucha.' }],
        parecidos: [{ desde: 'CH-A', hacia: 'CH-B', parecido: 0.4, ideas: ['Escucha táctica', 'Escuchar primero'] }],
      },
    }),
  );
  await page.route(/\/api\/private\/chronos\/libro\/CH-A$/, (r) =>
    r.fulfill({ json: { ok: true, libro: libros[0], paquete: { version: '1.0', origen: 'paquete', datos: paquete }, notas: [], sesiones: [], paginas_leidas: 50, plan_enviado: [], casos, parecidas: {}, ritmo: null } }),
  );
  await page.route(/\/api\/private\/chronos\/libro\/CH-A\/avance$/, (r) => (env.avance.push(r.request().postDataJSON()), r.fulfill({ json: { ok: true, pagina: 60, estado: 'leyendo', ronda: 1 } })));
  await page.route('**/api/private/chronos/casos', (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ json: { ok: true, casos: casos.map((c) => ({ ...c, libro_titulo: 'Negociar con calma' })) } });
    const b = r.request().postDataJSON();
    env.casos.push(b);
    const c = {
      id: b.cliente_id, libro_id: b.libro_id, idea_id: b.idea_id ?? null, ambito: b.ambito, titulo: b.titulo, problema: b.problema || null, concepto: b.concepto ?? null, alternativas: null,
      hipotesis: b.hipotesis || null, accion: null, indicador: null, meta: null, resultado: null, evidencia: null, decision: null, estado: 'propuesta', entrevistas: [], aviso_id: null,
      verificada: null, creado: ahora, actualizado: ahora,
    };
    casos.unshift(c);
    r.fulfill({ json: { ok: true, caso: c } });
  });
  await page.route(/\/api\/private\/chronos\/caso\/[^/]+\/arc$/, (r) => {
    env.arc.push(r.request().postDataJSON());
    casos[0].aviso_id = 'a-1';
    r.fulfill({ json: { ok: true, aviso_id: 'a-1', evento: ahora } });
  });
  await page.route(/\/api\/private\/chronos\/caso\/[^/]+$/, (r) => {
    const b = r.request().postDataJSON();
    env.editar.push(b);
    if (b.estado === 'prueba' && !(b.accion && b.indicador)) return r.fulfill({ status: 400, json: { ok: false, error: 'invalid', message: 'Para ponerlo a prueba define la acción y el indicador.' } });
    Object.assign(casos[0], b);
    r.fulfill({ json: { ok: true, caso: casos[0] } });
  });
  await page.route(/\/api\/private\/chronos\/isbn\?/, (r) => {
    env.isbn.push(new URL(r.request().url()).searchParams.get('isbn')!);
    r.fulfill({ json: { ok: true, fuente: 'Open Library', sugerencia: { isbn: '9780000000002', titulo: 'Libro escaneado', subtitulo: null, autor: 'Autora Escaneada', paginas_total: 240, edicion: null, portada: null } } });
  });
  return env;
}

test('registrar un libro escaneando el código de barras', async ({ page }) => {
  const env = await preparar(page);
  await page.goto('/explorar/chronos?nuevo=1');
  await page.getByRole('button', { name: 'Escanear el código de barras' }).click();
  await expect(page.getByLabel('ISBN (opcional)')).toHaveValue('9780000000002');
  await expect(page.getByRole('dialog', { name: 'Escanear el código de barras' })).toHaveCount(0);
  await expect(page.getByText('Datos de Open Library. Revísalos antes de guardar.')).toBeVisible();
  expect(env.isbn).toEqual(['9780000000002']);
});

test('Progreso: metas, resumen de la semana y acceso al laboratorio; Biblioteca: mapa de conexiones', async ({ page }) => {
  const env = await preparar(page);
  await page.goto('/explorar/chronos?ver=progreso');
  await expect(page.getByText('Esta semana:')).toBeVisible();
  await expect(page.getByText('1 h 30 min leídos de 3 h')).toBeVisible();
  await expect(page.getByText('Leíste 40 páginas en 2 días (1 h 30 min de 3 h de meta).')).toBeVisible();
  await page.getByRole('button', { name: 'Cambiar' }).click();
  await page.getByLabel('Horas por semana').fill('4,5');
  await page.getByRole('button', { name: 'Guardar metas' }).click();
  await expect(page.getByText('Metas guardadas.')).toBeVisible();
  expect(env.metas[0]).toEqual({ horas_semana: 4.5, libros_anio: 12 });
  if (shots) await page.screenshot({ path: `${shots}/39-chronos-metas.png`, fullPage: true });

  await page.goto('/explorar/chronos?ver=biblioteca');
  await page.getByRole('link', { name: /Mapa de conexiones/ }).click();
  await expect(page.getByRole('img', { name: 'Mapa de 3 libros y 2 conexiones' })).toBeVisible();
  const lista = page.getByRole('list', { name: 'Lista de conexiones' });
  await expect(lista.getByText('Se apoyan en la escucha.')).toBeVisible();
  await page.getByRole('button', { name: 'Hablar menos' }).click();
  await expect(lista.getByText('Se apoyan en la escucha.')).toHaveCount(0);
  await expect(lista.getByText('Ideas parecidas: «Escucha táctica» y «Escuchar primero».')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Abrir Hablar menos' })).toHaveAttribute('href', /libro=CH-B/);
  if (shots) await page.screenshot({ path: `${shots}/40-chronos-mapa.png`, fullPage: true });
});

test('ficha: rutas de lectura, minutos en el avance y un caso de la propuesta a la prueba con su pendiente en ARC', async ({ page }) => {
  const env = await preparar(page);
  await page.goto('/explorar/chronos?libro=CH-A');
  await page.locator('summary', { hasText: /^Rutas de lectura/ }).click();
  await expect(page.getByText('15 minutos')).toBeVisible();
  await expect(page.getByText('4 horas')).toBeVisible();

  await page.getByLabel('Voy en la página').fill('60');
  await page.getByLabel(/Minutos que leíste/).fill('35');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('Avance guardado.')).toBeVisible();
  expect(env.avance[0]).toMatchObject({ pagina: '60', minutos: 35 });

  await page.locator('summary', { hasText: /^Laboratorio de casos/ }).click();
  await page.getByRole('button', { name: '+ Nuevo caso' }).click();
  await page.getByLabel('Título del caso').fill('Cobranza con escucha');
  await page.getByLabel('Idea del libro').selectOption('a1');
  await page.getByLabel('Hipótesis').fill('Si etiqueto la preocupación, paga antes.');
  await page.getByRole('button', { name: 'Crear caso' }).click();
  expect(env.casos[0]).toMatchObject({ libro_id: 'CH-A', titulo: 'Cobranza con escucha', ambito: 'caene', idea_id: 'a1', concepto: 'Escucha táctica' });

  await page.getByText('Cobranza con escucha').click();
  await page.getByRole('button', { name: 'Poner a prueba' }).click();
  await expect(page.getByText('Para ponerlo a prueba define la acción y el indicador.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Acción' }).fill('Llamar usando etiquetas');
  await page.getByRole('textbox', { name: 'Indicador' }).fill('Días hasta el pago');
  await page.getByRole('button', { name: 'Poner a prueba' }).click();
  await expect(page.getByText('Estado: En prueba.')).toBeVisible();
  expect(env.editar.at(-1)).toMatchObject({ estado: 'prueba', accion: 'Llamar usando etiquetas', indicador: 'Días hasta el pago' });

  await page.getByLabel('Con quién').fill('Contadora del auspiciador');
  await page.getByRole('button', { name: 'Añadir' }).click();
  expect(env.editar.at(-1).entrevistas[0]).toMatchObject({ quien: 'Contadora del auspiciador', hecha: false });

  await page.getByLabel('Fecha del recordatorio').fill('2027-01-20');
  await page.getByRole('button', { name: 'Enviar siguiente paso a ARC' }).click();
  await expect(page.getByText('Listo: el siguiente paso quedó en ARC.')).toBeVisible();
  expect(env.arc[0]).toEqual({ fecha: '2027-01-20', hora: '09:00' });
  if (shots) await page.screenshot({ path: `${shots}/41-chronos-caso.png`, fullPage: true });

  await page.goto('/explorar/chronos?ver=casos');
  await expect(page.getByRole('heading', { name: 'En prueba (1)' })).toBeVisible();
  await expect(page.getByText('CAENE · Negociar con calma')).toBeVisible();
});
