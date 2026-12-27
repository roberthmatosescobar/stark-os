import { expect, test } from '@playwright/test';

// 0.59 OKR y Consejo: crear un objetivo con un resultado clave, registrar avance y preguntar al consejo. API interceptada, datos sintéticos.
test.use({ serviceWorkers: 'block' });

const mentores = [
  { slug: 'mollick', nombre: 'Mentor Uno', enfoque: 'Adopción', marcos: [{ nombre: 'Marco A', idea: 'Idea sintética del marco A para la prueba.' }], fuentes: [{ id: 'f1', titulo: 'Libro Uno', anio: 2024 }], pregunta: '¿Probaste?', activo: true, propio: false },
  { slug: 'ng', nombre: 'Mentor Dos', enfoque: 'Estrategia', marcos: [{ nombre: 'Marco B', idea: 'Idea sintética del marco B para la prueba.' }], fuentes: [{ id: 'f2', titulo: 'Libro Dos', anio: 2018 }], pregunta: null, activo: true, propio: false },
];

test('OKR: objetivo, resultado clave y avance; consejo con lecturas rotuladas', async ({ page }) => {
  type O = { id: number; trimestre: string; titulo: string; por_que: string | null; frente: null; tipo: string; estado: string; nota_cierre: null; krs: any[]; nota: number; lectura: string };
  const objetivos: O[] = [];
  const estado = () => ({ ok: true, trimestre: '2027-T1', actual: '2027-T1', trimestres: ['2027-T1'], guia: { fuente: 'Fuente sintética', reglas: ['Regla uno', 'Regla dos'] }, objetivos });
  let pedido: any = null;
  await page.route('**/api/private/okr**', async (route) => {
    const r = route.request();
    const ruta = new URL(r.url()).pathname;
    if (ruta === '/api/private/okr' && r.method() === 'POST') {
      objetivos.push({ id: 1, trimestre: '2027-T1', titulo: r.postDataJSON().titulo, por_que: null, frente: null, tipo: 'aspiracional', estado: 'activo', nota_cierre: null, krs: [], nota: 0, lectura: 'rezagado' });
    }
    if (ruta.endsWith('/kr') && r.method() === 'POST') {
      const b = r.postDataJSON();
      objetivos[0].krs.push({ id: 5, texto: b.texto, inicio: b.inicio, meta: b.meta, actual: b.inicio, unidad: b.unidad ?? null, progreso: 0, avances: [] });
    }
    if (ruta.endsWith('/avance')) {
      const k = objetivos[0].krs[0];
      k.actual = r.postDataJSON().valor;
      k.progreso = (k.actual - k.inicio) / (k.meta - k.inicio);
      objetivos[0].nota = k.progreso;
      objetivos[0].lectura = k.progreso >= 0.7 ? 'logrado' : 'avanza';
    }
    return route.fulfill({ status: r.method() === 'POST' ? 201 : 200, json: estado() });
  });
  await page.route('**/api/private/consejo**', async (route) => {
    const r = route.request();
    if (r.method() === 'POST') {
      pedido = r.postDataJSON();
      return route.fulfill({
        status: 201,
        json: {
          ok: true, mentores, sesiones: [],
          respuesta: { lecturas: [{ mentor: 'mollick', marco: 'Marco A', lectura: 'Lectura sintética del primer mentor para la prueba.', pregunta: '¿Qué probaste esta semana?', fuente: 'f1' }], coinciden: 'Empezar pequeño.', difieren: 'El ritmo.', siguiente_paso: 'Medir una tarea.' },
        },
      });
    }
    return route.fulfill({ json: { ok: true, mentores, sesiones: [] } });
  });

  await page.goto('/aprender/consejo');
  await expect(page.getByRole('heading', { name: 'OKR y Consejo' })).toBeVisible();
  await page.getByLabel('Objetivo', { exact: true }).fill('Objetivo sintético de prueba');
  await page.getByRole('button', { name: 'Crear objetivo' }).click();
  const tarjeta = page.getByRole('region', { name: 'Objetivo sintético de prueba' });
  await expect(tarjeta).toBeVisible();
  await tarjeta.getByText('+ Agregar resultado clave').click();
  await tarjeta.getByLabel('Resultado clave', { exact: true }).fill('Piezas publicadas');
  await tarjeta.getByLabel('Valor de inicio').fill('0');
  await tarjeta.getByLabel('Meta').fill('10');
  await tarjeta.getByLabel('Unidad').fill('piezas');
  await tarjeta.getByRole('button', { name: 'Agregar', exact: true }).click();
  await expect(tarjeta.getByText('0 piezas de 10 piezas')).toBeVisible();
  await tarjeta.getByLabel('Valor actual de Piezas publicadas').fill('7');
  await tarjeta.getByRole('button', { name: 'Registrar' }).click();
  await expect(tarjeta.getByText('0.70 · Logrado')).toBeVisible();

  await page.getByRole('tab', { name: 'Consejo de mentores' }).click();
  await expect(page.getByText('interpretación de JARVIS')).toBeVisible();
  await page.getByRole('button', { name: 'Mentor Dos' }).click(); // sacarlo de esta pregunta
  await page.getByLabel('Pregunta para el consejo').fill('¿Cuál es mi primer proyecto de prueba?');
  await page.getByRole('button', { name: 'Preguntar al consejo' }).click();
  const resp = page.getByRole('region', { name: 'Respuesta del consejo' });
  await expect(resp.getByText('Lectura según Mentor Uno')).toBeVisible();
  await expect(resp.getByText('Marco: Marco A · Fuente: Libro Uno (2024)')).toBeVisible();
  await expect(resp.getByText('Medir una tarea.')).toBeVisible();
  expect(pedido.mentores).toEqual(['mollick']);
});
