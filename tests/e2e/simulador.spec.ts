import { expect, test } from '@playwright/test';

// 0.61 Simulador de preguntas difíciles: crear la charla, armar el banco, responder y ver la evaluación. API interceptada, datos sintéticos.
test.use({ serviceWorkers: 'block' });

test('charla, banco, sesión y evaluación', async ({ page }) => {
  let activa: any = null;
  const banco: any[] = [];
  let respuestas: any[] = [];
  let enviado: any = null;
  const criterios = [
    { id: 'directo', nombre: 'Responde en la primera frase' },
    { id: 'evidencia', nombre: 'Evidencia propia o con fuente' },
    { id: 'limites', nombre: 'Reconoce límites sin inventar' },
    { id: 'claridad', nombre: 'Claro y breve' },
    { id: 'mensaje', nombre: 'Vuelve a tu mensaje central' },
  ];
  const estado = () => ({ ok: true, charlas: activa ? [activa] : [], activa, banco, sesiones: [], progreso: respuestas.length ? [{ sesion: 1, criterios: respuestas[0].puntajes }] : [], criterios });
  const sesion = () => ({ id: 1, charla_id: 1, preguntas: banco.slice(0, 3), respuestas, promedio: null, terminado: null, creado: '' });
  await page.route('**/api/private/simulador**', async (route) => {
    const r = route.request();
    const ruta = new URL(r.url()).pathname;
    if (ruta.endsWith('/charla') && r.method() === 'POST') activa = { id: 1, activa: 1, ...r.postDataJSON() };
    if (ruta.endsWith('/generar')) ['¿Cuánto cuesta esto en una empresa de prueba?', '¿Qué pasa con los datos de prueba?', '¿Reemplaza a mi equipo de prueba?'].forEach((t, i) => banco.push({ id: i + 1, charla_id: 1, texto: t, origen: 'jarvis', tipo: null, veces: 0, promedio: null }));
    if (ruta.endsWith('/sesion') && r.method() === 'POST') return route.fulfill({ status: 201, json: { ok: true, sesion: sesion() } });
    if (ruta.endsWith('/respuesta')) {
      enviado = r.postDataJSON();
      respuestas = [{ id: 1, pregunta_id: enviado.pregunta_id, texto: enviado.texto, modo: 'texto', segundos: null, puntajes: { directo: 3, evidencia: 2, limites: 4, claridad: 3, mensaje: 2 }, total: 2.8, comentario: 'Respondes directo; falta un caso.', mejor: 'Depende del proceso. En nuestro caso [dato a completar].', seguimiento: '¿Y si no tengo datos?' }];
      return route.fulfill({ status: 201, json: { ok: true, sesion: sesion() } });
    }
    if (ruta.endsWith('/terminar')) return route.fulfill({ json: { ...estado(), sesion: { ...sesion(), terminado: 'x' } } });
    return route.fulfill({ status: r.method() === 'POST' ? 201 : 200, json: estado() });
  });

  await page.goto('/mostrar/simulador');
  await expect(page.getByRole('heading', { name: 'Simulador de preguntas' })).toBeVisible();
  await expect(page.getByLabel('Título de la charla')).toHaveValue('Más allá de ChatGPT');
  await page.getByLabel('Público').fill('Gerentes de prueba');
  await page.getByLabel('Mensaje central').fill('La IA rinde cuando se mide con un caso real.');
  await page.getByRole('button', { name: 'Guardar charla' }).click();
  await expect(page.getByRole('region', { name: 'Charla que ensayas' })).toContainText('Gerentes de prueba');
  await page.getByRole('button', { name: 'Generar con JARVIS' }).click();
  await expect(page.getByText('Banco de preguntas (3)')).toBeVisible();
  await page.getByRole('button', { name: 'Empezar sesión de 5 preguntas' }).click();
  const actual = page.getByRole('region', { name: 'Pregunta actual' });
  await expect(actual).toContainText('¿Cuánto cuesta esto en una empresa de prueba?');
  await page.getByLabel('Tu respuesta').fill('Depende del proceso; empezamos por uno y lo medimos antes y después.');
  await page.getByRole('button', { name: 'Enviar respuesta' }).click();
  const ev = page.getByRole('region', { name: 'Evaluación de JARVIS' });
  await expect(ev).toContainText('2.8 / 4');
  await expect(ev).toContainText('[dato a completar]');
  await expect(ev).toContainText('Repregunta del público');
  expect(enviado).toMatchObject({ pregunta_id: 1, modo: 'texto' });
  await expect(actual).toContainText('¿Qué pasa con los datos de prueba?');
  await page.getByRole('button', { name: 'Terminar la sesión aquí' }).click();
  await expect(page.getByRole('region', { name: 'Tu progreso' })).toBeVisible();
});
