import { expect, test } from '@playwright/test';

// 0.60 IA en CAENE: registrar un uso con su cuestionario, ver su clasificación y pendientes, marcar un control y agregar una iniciativa.
// API interceptada, datos sintéticos.
test.use({ serviceWorkers: 'block' });

test('inventario con clasificación y portafolio con matriz', async ({ page }) => {
  let uso: any = null;
  let ini: any = null;
  let pedido: any = null;
  const estado = () => {
    const inventario = uso ? [uso] : [];
    const portafolio = ini ? [ini] : [];
    return {
      ok: true, inventario, portafolio, casos: [{ id: 3, nombre: 'Caso sintético', estado: 'diseno' }],
      resumen: { usos: inventario.length, alto: inventario.filter((u) => u.clasificacion.nivel === 'alto').length, indebido: 0, controles_pendientes: inventario.reduce((s, u) => s + u.clasificacion.pendientes.length, 0), revisiones_vencidas: 0, iniciativas: portafolio.length, con_caso: portafolio.filter((i) => i.caso_id).length },
    };
  };
  await page.route('**/api/private/inventario-ia**', async (route) => {
    const r = route.request();
    const ruta = new URL(r.url()).pathname;
    if (ruta.endsWith('/uso') && r.method() === 'POST') {
      pedido = r.postDataJSON();
      uso = {
        id: 1, nombre: pedido.nombre, herramienta: pedido.herramienta, area: null, proposito: null, responsable: null, estado: 'en_uso', datos: pedido.datos, preguntas: pedido.preguntas, controles: pedido.controles,
        revisado: '2027-01-04', proxima_revision: '2027-04-04', revision_vencida: false,
        clasificacion: { reglamento: 'alto', nivel: 'alto', requeridos: ['responsable', 'revision_humana', 'supervision'], pendientes: ['revision_humana', 'supervision'], motivos: ['Interviene en la evaluación o admisión de estudiantes.'] },
      };
    }
    if (ruta.endsWith('/uso/1') && r.method() === 'PATCH') {
      uso.controles = r.postDataJSON().controles;
      uso.clasificacion.pendientes = uso.clasificacion.requeridos.filter((c: string) => !uso.controles.includes(c));
    }
    if (ruta.endsWith('/iniciativa') && r.method() === 'POST') {
      const b = r.postDataJSON();
      ini = { id: 1, ...b, estado: 'idea', area: null, cuadrante: 'rapida' };
    }
    return route.fulfill({ status: r.method() === 'POST' ? 201 : 200, json: estado() });
  });

  await page.goto('/caene/ia');
  await expect(page.getByRole('heading', { name: 'IA en CAENE' })).toBeVisible();
  await page.getByText('+ Registrar un uso de IA').click();
  const f = page.getByRole('form', { name: 'Nuevo uso de IA' });
  await f.getByLabel('Uso', { exact: true }).fill('Corrección sintética de trabajos');
  await f.getByLabel('Herramienta').fill('Asistente sintético');
  await f.getByLabel('Personales (nombres, correos, DNI)').check();
  await f.getByLabel('¿Interviene en la evaluación o admisión de estudiantes?').check();
  await f.getByLabel('Responsable asignado').check();
  await f.getByRole('button', { name: 'Registrar uso' }).click();
  expect(pedido.preguntas).toEqual({ estudiantes: true });
  expect(pedido.datos).toEqual(['personales']);
  const tarjeta = page.getByRole('region', { name: 'Corrección sintética de trabajos' });
  await expect(tarjeta.getByText('Riesgo alto')).toBeVisible();
  await expect(tarjeta.getByText('Controles pendientes (2)')).toBeVisible();
  await tarjeta.getByLabel('Supervisión humana capaz de detener o corregir decisiones').click();
  await expect(tarjeta.getByText('Controles pendientes (1)')).toBeVisible();

  await page.getByRole('tab', { name: 'Portafolio' }).click();
  await page.getByText('+ Agregar iniciativa').click();
  const fi = page.getByRole('form', { name: 'Nueva iniciativa' });
  await fi.getByLabel('Iniciativa', { exact: true }).fill('Informe automático sintético');
  await fi.getByLabel('Valor (1 a 5)').selectOption('5');
  await fi.getByLabel('Esfuerzo (1 a 5)').selectOption('2');
  await fi.getByLabel('Caso medido').selectOption('3');
  await fi.getByRole('button', { name: 'Agregar iniciativa' }).click();
  const t2 = page.getByRole('region', { name: 'Informe automático sintético' });
  await expect(t2.getByText('Ganancia rápida')).toBeVisible();
  await expect(t2.getByRole('link', { name: /Ver el caso/ })).toBeVisible();
  await expect(page.getByRole('figure', { name: 'Matriz de valor y esfuerzo' })).toBeVisible();
});
