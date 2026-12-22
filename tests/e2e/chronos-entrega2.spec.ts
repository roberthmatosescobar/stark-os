import { expect, test, type Page } from '@playwright/test';

// Chronos 0.30 (entrega 2): tres medidas, alerta de ritmo, repaso por tema, ideas parecidas, JARVIS con contexto,
// importación de Kindle y aplicación verificada. Todo sintético y con la API interceptada.
test.use({ serviceWorkers: 'block' });
const shots = process.env.SHOTS_DIR;
const ahora = '2027-01-11T15:00:00.000Z';

const base = {
  subtitulo: null, edicion: null, isbn: null, idioma: null, etiquetas: [], formato: 'otro', ronda: 1, tiene_portada: false, archivado: null, borrado: null,
  creado: ahora, actualizado: ahora, colecciones: [], idea: null, n_notas: 0, n_ideas: 1,
};
const libros = [
  { ...base, id: 'CH-A', titulo: 'Negociar con calma', autor: 'Autora A', area: 'corpcaene', paginas_total: 300, pagina_actual: 100, estado: 'leyendo', paquete_id: 'CH-A', ultima_lectura: ahora },
  { ...base, id: 'CH-B', titulo: 'Hablar menos', autor: 'Autor B', area: 'personal', paginas_total: 200, pagina_actual: 40, estado: 'leyendo', paquete_id: 'CH-B', ultima_lectura: '2027-01-01T15:00:00.000Z' },
];
const paqueteA = {
  formato: 'stark-chronos-libro/1', id: 'CH-A', version: '1.0', libro: { titulo: 'Negociar con calma', autor: 'Autora A' }, tesis: 'Tesis sintética.',
  ideas: [{ id: 'a1', titulo: 'Escucha táctica', materialidad: 'nucleo', que_dice: 'Escuchar para que el otro se sienta comprendido.' }],
};
const KINDLE = `<div class='bookTitle'>Negociar con calma: edición de prueba</div><div class='authors'>Autora A</div>
<div class='noteHeading'>Subrayado (<span class='highlight_yellow'>amarillo</span>) - Página 23 · Posición 345</div><div class='noteText'>Primera frase subrayada.</h3>
<div class='noteHeading'>Nota - Posición 346</div><div class='noteText'>Mi comentario.</div>`;

async function preparar(page: Page) {
  const env: { tema: string[]; jarvis: any[]; lote: any[]; verificar: any[] } = { tema: [], jarvis: [], lote: [], verificar: [] };
  const notas: any[] = [{ id: 'n-ap-000001', tipo: 'aplicacion', texto: 'Escuchar al aliado antes de proponer.', pagina: null, verificada: null, resultado: null, evidencia: null, origen: null, creado: ahora, actualizado: ahora }];
  const medicion = { aciertos: 8, intentos: 10, porcentaje: 80 };
  await page.route('**/api/private/chronos', (r) =>
    r.fulfill({
      json: {
        ok: true, libros, colecciones: [], semana: { desde: '2027-01-05', paginas: 70, sesiones: 3, dias: 2 }, notas: notas.length, sync: null, sync_configurado: true,
        repaso: { pendientes: 3, vencidas: 1, nuevas_hoy: 2, en_repaso: 5, total: 8, medicion: { dias7: medicion, dias30: medicion } },
        aplicacion: { verificadas: 2, verificadas_30: 1, en_prueba: 3, pasos_enviados: 6, pasos_cumplidos: 4 },
        ritmo: {
          'CH-A': { paginas_dia: 5, dias_sin_leer: 0, fecha_estimada: '2027-02-20', alerta: false },
          'CH-B': { paginas_dia: 0, dias_sin_leer: 10, fecha_estimada: null, alerta: true },
        },
      },
    }),
  );
  await page.route(/\/api\/private\/chronos\/libro\/CH-A$/, (r) =>
    r.fulfill({
      json: {
        ok: true, libro: libros[0], paquete: { version: '1.0', origen: 'paquete', datos: paqueteA }, notas, sesiones: [], paginas_leidas: 100, plan_enviado: [], repaso: null,
        parecidas: { a1: [{ libro_id: 'CH-B', libro_titulo: 'Hablar menos', idea_id: 'b1', titulo: 'Escuchar antes de hablar', parecido: 0.4 }] },
        ritmo: { paginas_dia: 5, dias_sin_leer: 0, fecha_estimada: '2027-02-20', alerta: false },
      },
    }),
  );
  await page.route(/\/api\/private\/chronos\/repaso(\?.*)?$/, (r) => {
    const t = new URL(r.request().url()).searchParams.get('tema');
    env.tema.push(t);
    const cola = [
      { paquete_id: 'CH-A', libro_id: 'CH-A', libro_titulo: 'Negociar con calma', tarjeta_id: 't1', pregunta: '¿Pregunta de negociación?', respuesta: 'R1.', idea: null, nueva: false },
      { paquete_id: 'CH-B', libro_id: 'CH-B', libro_titulo: 'Hablar menos', tarjeta_id: 't2', pregunta: '¿Pregunta de comunicación?', respuesta: 'R2.', idea: null, nueva: true },
    ].filter((x) => !t || (t === 'negociación' ? x.tarjeta_id === 't1' : x.tarjeta_id === 't2'));
    r.fulfill({
      json: {
        ok: true, cola, vencidas: 1, nuevas_hoy: 1, nuevas_sin_empezar: 1, en_repaso: 5, total: 8, medicion: { dias7: medicion, dias30: medicion },
        temas: [{ nombre: 'negociación', total: 4 }, { nombre: 'comunicación', total: 4 }],
      },
    });
  });
  await page.route('**/api/private/chronos/jarvis', (r) => {
    env.jarvis.push(r.request().postDataJSON());
    r.fulfill({ json: { ok: true, respuesta: 'La escucha táctica busca que el otro se sienta comprendido [1].', motor: 'workers-ai', aviso: null, fuentes: [{ n: 1, etiqueta: 'Idea: Escucha táctica', libro: 'Negociar con calma', libro_id: 'CH-A' }] } });
  });
  await page.route(/\/api\/private\/chronos\/libro\/CH-A\/notas-lote$/, (r) => {
    const b = r.request().postDataJSON();
    env.lote.push(b);
    r.fulfill({ json: { ok: true, nuevas: b.notas.length, repetidas: 0 } });
  });
  await page.route(/\/api\/private\/chronos\/nota\/[^/]+$/, (r) => {
    const b = r.request().postDataJSON();
    env.verificar.push(b);
    Object.assign(notas[0], { verificada: ahora, ...b.verificar });
    r.fulfill({ json: { ok: true, verificada: ahora } });
  });
  return env;
}

test('Inicio avisa el ritmo y el libro quieto; Progreso separa lectura, memoria y aplicación', async ({ page }) => {
  await preparar(page);
  await page.goto('/explorar/chronos');
  await expect(page.getByText('A tu ritmo (5 págs. por día) lo terminas el 20 feb.')).toBeVisible();
  const alerta = page.getByRole('region', { name: 'Alerta de ritmo' });
  await expect(alerta.getByText('Hablar menos')).toBeVisible();
  await expect(alerta.getByText('· 10 días sin avanzar')).toBeVisible();
  await page.getByRole('button', { name: 'Progreso' }).click();
  const medidas = page.getByRole('group', { name: 'Lectura, memoria y aplicación' });
  await expect(medidas.getByText('70', { exact: true })).toBeVisible();
  await expect(medidas.getByText('80 %')).toBeVisible();
  await expect(medidas.getByText('verificadas en 30 días · 4 de 6 pasos del plan')).toBeVisible();
  await expect(page.getByText(/tienes 3 en prueba/)).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/37-chronos-progreso.png`, fullPage: true });
});

test('repaso por tema: los temas filtran la cola', async ({ page }) => {
  const env = await preparar(page);
  await page.goto('/explorar/chronos?ver=repaso');
  const temas = page.getByRole('navigation', { name: 'Repasar por tema' });
  await expect(temas.getByRole('link', { name: 'negociación (4)' })).toBeVisible();
  await expect(page.getByText('Tarjeta 1 de 2')).toBeVisible();
  await temas.getByRole('link', { name: 'negociación (4)' }).click();
  await expect(page.getByText('Tarjeta 1 de 1')).toBeVisible();
  await expect(page.getByRole('heading', { name: '¿Pregunta de negociación?' })).toBeVisible();
  expect(env.tema).toContain('negociación');
});

test('ficha: idea parecida en otro libro, JARVIS con contexto, Kindle y aplicación verificada', async ({ page }) => {
  const env = await preparar(page);
  await page.goto('/explorar/chronos?libro=CH-A');
  await page.locator('summary', { hasText: /^Ideas clave/ }).click();
  await expect(page.getByText('Parecida en otro libro:')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Escuchar antes de hablar' })).toHaveAttribute('href', /libro=CH-B/);

  await page.locator('summary', { hasText: /^Pregúntale a JARVIS/ }).click();
  await page.getByLabel('Tu pregunta para JARVIS').fill('¿Qué es la escucha táctica?');
  await page.getByRole('button', { name: 'Preguntar a JARVIS' }).click();
  await expect(page.getByText('La escucha táctica busca que el otro se sienta comprendido [1].')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Fuentes de la respuesta' }).getByText('[1] Idea: Escucha táctica')).toBeVisible();
  expect(env.jarvis[0]).toEqual({ pregunta: '¿Qué es la escucha táctica?', libro: 'CH-A' });

  await page.getByText('Importar subrayados de Kindle').click();
  await page.getByLabel('Archivo de Kindle').setInputFiles({ name: 'cuaderno.html', mimeType: 'text/html', buffer: Buffer.from(KINDLE) });
  await expect(page.getByText('2 subrayados (1 notas tuyas). Vista previa:')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Vista previa de subrayados' }).getByText('(p. 23)')).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/38-chronos-kindle.png`, fullPage: true });
  await page.getByRole('button', { name: 'Importar 2' }).click();
  await expect(page.getByText('Listo: 2 subrayados nuevos.')).toBeVisible();
  expect(env.lote[0].origen).toBe('kindle');
  expect(env.lote[0].notas.map((n: any) => [n.tipo, n.texto, n.pagina])).toEqual([
    ['cita', 'Primera frase subrayada.', 'p. 23'],
    ['nota', 'Mi comentario.', 'Pos. 346'],
  ]);
  expect(env.lote[0].notas[0].cliente_id).toMatch(/^k[0-9a-f]{40}$/);

  await page.getByRole('button', { name: 'La apliqué: registrar resultado' }).click();
  await page.getByLabel('¿Qué resultado tuvo?').fill('El aliado aceptó la reunión.');
  await expect(page.getByRole('button', { name: 'Marcar como verificada' })).toBeDisabled();
  await page.getByLabel(/¿Cuál es la evidencia?/).fill('Correo del 5 de enero.');
  await page.getByRole('button', { name: 'Marcar como verificada' }).click();
  await expect(page.getByText(/✓ Aplicación verificada/)).toBeVisible();
  expect(env.verificar[0]).toEqual({ verificar: { resultado: 'El aliado aceptó la reunión.', evidencia: 'Correo del 5 de enero.' } });
});
