import { expect, test, type Page } from '@playwright/test';

// REACTOR (0.20–0.21): configuración guiada, atajos de gasto hormiga, registro sin señal, detalle al tocar y la tarjeta en Hoy.
// Con la API interceptada y cifras de prueba.
test.use({ serviceWorkers: 'block' });

const ID = {
  diario: '11111111-1111-4111-8111-111111111111',
  ingresos: '22222222-2222-4222-8222-222222222222',
  alimentos: '33333333-3333-4333-8333-333333333333',
  pasajes: '44444444-4444-4444-8444-444444444444',
  junta: '55555555-5555-4555-8555-555555555555',
  benji: '77777777-7777-4777-8777-777777777777',
  juntas: '88888888-8888-4888-8888-888888888888',
  mama: '99999999-9999-4999-8999-999999999999',
};
const modo: { salida: string | null } = { salida: null };
const hoy = new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
const mes = hoy.slice(0, 7);

const movs = [
  { id: 'a1111111-1111-4111-8111-111111111111', cliente_id: 'c1', fecha: `${mes}-01`, tipo: 'gasto', monto: 1_500, cuenta_id: ID.diario, destino_id: null, categoria_id: ID.alimentos, concepto: 'Almuerzo', medio: 'yape', origen: 'atajo', compromiso_id: null, periodo: null, creado: `${mes}-01T17:00:00Z` },
  { id: 'a2222222-2222-4222-8222-222222222222', cliente_id: 'c2', fecha: `${mes}-02`, tipo: 'gasto', monto: 350, cuenta_id: ID.diario, destino_id: null, categoria_id: ID.pasajes, concepto: 'Pasaje', medio: 'efectivo', origen: 'atajo', compromiso_id: null, periodo: null, creado: `${mes}-02T13:00:00Z` },
];
const pago = { ...movs[0], id: 'a3333333-3333-4333-8333-333333333333', cliente_id: 'c3', fecha: `${mes}-02`, monto: 15_000, categoria_id: null, concepto: 'Junta quincenal', medio: 'transferencia', origen: 'compromiso', compromiso_id: ID.junta, periodo: `${mes}-01` };

function estadoConfigurado() {
  return {
    ok: true,
    configurado: true,
    cuentas: [
      { id: ID.diario, nombre: 'BCP · Gasto diario', tipo: 'banco', saldo_inicial: 90_000, saldo: 88_150, en_disponible: 1, archivada: 0 },
      { id: ID.ingresos, nombre: 'BCP · Ingresos', tipo: 'banco', saldo_inicial: 190_000, saldo: 175_000, en_disponible: 1, archivada: 0 },
      { id: ID.mama, nombre: 'Debo a mamá', tipo: 'persona', saldo_inicial: 39_020, saldo: 34_020, en_disponible: 0, archivada: 0, fecha_meta: null, fecha_inicio: `${mes}-01` },
    ],
    categorias: [
      { id: ID.alimentos, nombre: 'Alimentos', limite_mes: 45_000, archivada: 0 },
      { id: ID.pasajes, nombre: 'Pasajes', limite_mes: 18_000, archivada: 0 },
      { id: ID.juntas, nombre: 'Juntas', limite_mes: null, archivada: 0 },
    ],
    compromisos: [{ id: ID.junta, nombre: 'Junta quincenal', monto: 15_000, dias: [1, 16], desde: `${mes}-01`, hasta: null, categoria_id: ID.juntas, activo: 1, proxima: `${mes}-16`, pendientes: 1, pagadas: 1, ultimo_pago: pago }],
    etiquetas: [{ id: ID.benji, nombre: 'Benji', archivada: 0 }],
    salida: modo.salida,
    por_cobrar: [{ id: '66666666-6666-4666-8666-666666666666', concepto: 'CAENE · resto del sueldo', monto: 80_000, fecha_esperada: null, cobrado_total: 0 }],
    atajos: [
      { nombre: 'Pasajes', categoria_id: ID.pasajes },
      { nombre: 'Almuerzos', categoria_id: ID.alimentos },
    ],
    resumen: {
      hoy, corte: `${mes}-28`, corte_manual: false, dias: 10, disponible: 248_150, por_dia: 24_815,
      calculo: { efectivo: 263_150, pendientes: 15_000, reserva_tarjetas: 0, por_confirmar: 0 },
      // Una junta quincenal: la cuota de la quincena y la de fin de mes, cada una por separado (0.21).
      pendientes: [
        { compromiso_id: ID.junta, nombre: 'Junta quincenal', fecha: `${mes}-16`, monto: 15_000, vencido: false },
        { compromiso_id: ID.junta, nombre: 'Junta quincenal', fecha: `${mes}-28`, monto: 15_000, vencido: false },
      ],
      ritmo: 40,
      sobres: [
        { categoria_id: ID.alimentos, nombre: 'Alimentos', limite: 45_000, gastado: 1_500, queda: 43_500, pct: 3, estado: 'va_bien' },
        { categoria_id: ID.pasajes, nombre: 'Pasajes', limite: 18_000, gastado: 15_000, queda: 3_000, pct: 83, estado: 'adelantado' },
      ],
      semanas: [
        { n: 1, desde: `${mes}-01`, hasta: `${mes}-07`, total: 1_850, futura: false },
        { n: 2, desde: `${mes}-08`, hasta: `${mes}-14`, total: 0, futura: `${mes}-08` > hoy },
        { n: 3, desde: `${mes}-15`, hasta: `${mes}-21`, total: 0, futura: `${mes}-15` > hoy },
        { n: 4, desde: `${mes}-22`, hasta: `${mes}-28`, total: 0, futura: `${mes}-22` > hoy },
      ],
      etiquetas: [{ etiqueta_id: ID.benji, nombre: 'Benji', total: 13_800, gastos: 2, mes_anterior: 15_000, por_categoria: [{ categoria_id: null, total: 12_000 }, { categoria_id: ID.pasajes, total: 1_800 }] }],
      tengo: 263_150,
      debo: 0,
      por_cobrar: 80_000,
    },
    recientes: movs,
  };
}

const red = { caida: false };
async function api(page: Page, opciones: { configurado: boolean }) {
  const enviados: { ruta: string; cuerpo: Record<string, any> }[] = [];
  red.caida = false;
  modo.salida = null;
  let configurado = opciones.configurado;
  await page.route('**/api/private/reactor**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const ruta = url.pathname.replace('/api/private/reactor', '') || '/';
    if (red.caida) return route.abort('internetdisconnected');
    if (req.method() !== 'GET') enviados.push({ ruta, cuerpo: req.postDataJSON() ?? {} });
    if (ruta === '/' && req.method() === 'GET')
      return route.fulfill({ json: configurado ? estadoConfigurado() : { ...estadoConfigurado(), configurado: false, cuentas: [], categorias: [], compromisos: [], atajos: [], por_cobrar: [], etiquetas: [], salida: null, recientes: [] } });
    if (ruta === '/configurar') {
      configurado = true;
      return route.fulfill({ status: 201, json: { ok: true } });
    }
    if (ruta === '/movimientos' && req.method() === 'GET') {
      const q = url.searchParams;
      // Historial de la deuda con mamá (0.23): un préstamo más el 5 y dos pagos, el 3 y el 6.
      if (q.get('cuenta_id') === ID.mama) {
        const t = (id: string, fecha: string, monto: number, desde: string, hacia: string, concepto: string) => ({ ...movs[0], id, cliente_id: id, fecha, monto, tipo: 'transferencia', cuenta_id: desde, destino_id: hacia, categoria_id: null, concepto, medio: null, etiqueta_id: null });
        return route.fulfill({ json: { ok: true, movimientos: [
          t('d3333333-3333-4333-8333-333333333333', `${mes}-06`, 4_000, ID.diario, ID.mama, 'Transferencia entre cuentas'),
          t('d2222222-2222-4222-8222-222222222222', `${mes}-05`, 2_000, ID.mama, ID.ingresos, 'Para el pasaje'),
          t('d1111111-1111-4111-8111-111111111111', `${mes}-03`, 3_000, ID.diario, ID.mama, 'Transferencia entre cuentas'),
        ] } });
      }
      const lista = q.get('compromiso_id') ? [pago] : q.get('etiqueta_id') ? [{ ...movs[1], etiqueta_id: ID.benji, concepto: 'Taxi con Benji' }] : movs.filter((m) => (!q.get('categoria_id') || m.categoria_id === q.get('categoria_id')) && (!q.get('desde') || m.fecha >= q.get('desde')!));
      return route.fulfill({ json: { ok: true, movimientos: lista } });
    }
    if (ruta === '/movimientos' && req.method() === 'POST') {
      const b = req.postDataJSON();
      return route.fulfill({ status: 201, json: { ok: true, movimiento: { ...movs[0], ...b, id: 'b1111111-1111-4111-8111-111111111111' }, repetido: false } });
    }
    if (ruta === '/calendario') {
      // Todas las cuotas del mes pedido (0.22): este mes con la del 1 ya pagada; los siguientes, todo por pagar.
      const m = url.searchParams.get('mes')!;
      const cuota = (f: string, pagada: boolean) => ({ compromiso_id: ID.junta, nombre: 'Junta quincenal', fecha: f, monto: 15_000, flexible: false, vencido: false, pagada: pagada ? { movimiento_id: pago.id, monto: 15_000, fecha: pago.fecha } : null });
      const cuotas = m === mes ? [cuota(`${m}-01`, true), cuota(`${m}-16`, false), cuota(`${m}-28`, false)] : [cuota(`${m}-01`, false), cuota(`${m}-16`, false)];
      const pagado = cuotas.filter((q) => q.pagada).length * 15_000;
      const falta = cuotas.filter((q) => !q.pagada).length * 15_000;
      return route.fulfill({ json: { ok: true, calendario: { mes: m, cuotas, pagado, falta, total: pagado + falta, por_confirmar: 0 } } });
    }
    if (ruta.endsWith('/pagar') && req.method() === 'POST') {
      const b = req.postDataJSON();
      return route.fulfill({ status: 201, json: { ok: true, movimiento: { ...pago, ...b, id: 'b2222222-2222-4222-8222-222222222222' }, repetido: false } });
    }
    if (ruta === '/config' && req.method() === 'PATCH') {
      const b = req.postDataJSON();
      if ('salida' in b) modo.salida = b.salida;
      return route.fulfill({ json: { ok: true } });
    }
    if (ruta === '/alcanza')
      return route.fulfill({ json: { ok: true, resultado: { monto: 30_000, alcanza: true, disponible_despues: 218_150, por_dia_despues: 21_815, por_dia_antes: 24_815, sobre: { nombre: 'Pasajes', queda_despues: -27_000, limite: 18_000 } } } });
    return route.fulfill({ json: { ok: true } });
  });
  return enviados;
}

test('la configuración guiada guarda saldos reales en céntimos, sin cifras de ejemplo', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  const enviados = await api(page, { configurado: false });
  await page.goto('/reactor');
  await expect(page.getByText('Tus cuentas y saldos de hoy')).toBeVisible();
  await page.getByLabel('Saldo de BCP · Gasto diario (Yape)').fill('900');
  await page.getByLabel('Saldo de BCP · Ingresos y compromisos').fill('1,500.50');
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.getByText('Tus categorías y sobres')).toBeVisible();
  await page.getByLabel('Límite de Alimentos').fill('450');
  await page.getByRole('button', { name: 'Empezar a usar REACTOR' }).click();
  await expect(page.getByText('Revisa el saldo de BCP · Ingresos y compromisos.')).toBeVisible();
  await page.getByRole('button', { name: 'Atrás' }).click();
  await page.getByLabel('Saldo de BCP · Ingresos y compromisos').fill('1500.50');
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('button', { name: 'Empezar a usar REACTOR' }).click();
  await expect(page.getByText('Disponible para gastar')).toBeVisible();
  const conf = enviados.find((e) => e.ruta === '/configurar')!.cuerpo;
  expect(conf.cuentas).toEqual([
    { nombre: 'BCP · Ingresos y compromisos', tipo: 'banco', saldo_inicial: 150_050 },
    { nombre: 'BCP · Gasto diario (Yape)', tipo: 'banco', saldo_inicial: 90_000 },
    { nombre: 'Efectivo', tipo: 'efectivo', saldo_inicial: 0 },
    { nombre: 'Ahorro', tipo: 'ahorro', saldo_inicial: 0 },
  ]);
  expect(conf.categorias[0]).toEqual({ nombre: 'Alimentos', limite_mes: 45_000 });
  expect(conf.categorias.find((c: any) => c.nombre === 'Benji')).toEqual({ nombre: 'Benji', limite_mes: null });
  expect(conf.atajos.map((a: any) => a.nombre)).toEqual(['Pasajes', 'Almuerzos', 'Gustos', 'Extras', 'Taxis']);
  expect(errores).toEqual([]);
});

test('un atajo registra el gasto hormiga en dos toques, y sin señal queda guardado y se envía al volver', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  const enviados = await api(page, { configurado: true });
  await page.goto('/reactor');
  await expect(page.getByText('S/ 2,481.50')).toBeVisible();
  await expect(page.getByText('◆ Te estás adelantando · 83%')).toBeVisible();

  await page.getByRole('button', { name: 'Almuerzos', exact: true }).click();
  await page.getByLabel('Monto en soles').fill('15.50');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Deshacer' })).toBeVisible();
  const g = enviados.find((e) => e.ruta === '/movimientos')!.cuerpo;
  expect(g).toMatchObject({ tipo: 'gasto', monto: 1_550, categoria_id: ID.alimentos, concepto: 'Almuerzos', origen: 'atajo', cuenta_id: ID.diario });
  expect(g.cliente_id).toMatch(/^[0-9a-f-]{36}$/);

  // Sin señal: el registro queda en el iPhone y se reenvía con el mismo identificador.
  red.caida = true;
  await page.getByRole('button', { name: 'Pasajes', exact: true }).click();
  await page.getByLabel('Monto en soles').fill('3.50');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('1 registro guardado en tu iPhone sin señal')).toBeVisible();
  red.caida = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText('1 registro guardado en tu iPhone sin señal')).toBeHidden();
  const reenviado = enviados.filter((e) => e.ruta === '/movimientos').at(-1)!.cuerpo;
  expect(reenviado).toMatchObject({ monto: 350, origen: 'sin_senal', categoria_id: ID.pasajes });
  expect(errores).toEqual([]);
});

test('cada cifra se abre: semana día por día, historial de la junta, cálculo del Disponible y ¿Me alcanza?', async ({ page }) => {
  await api(page, { configurado: true });
  await page.goto('/reactor');
  await page.getByRole('button', { name: /Semana 1, del/ }).click();
  await expect(page.getByRole('dialog', { name: /Semana 1/ })).toBeVisible();
  await expect(page.getByRole('dialog').getByText('En qué se fue')).toBeVisible();
  await expect(page.getByRole('dialog').getByText('Almuerzo')).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar' }).click();

  await page.getByRole('button', { name: /Junta quincenal/ }).first().click();
  const hoja = page.getByRole('dialog', { name: 'Junta quincenal' });
  await expect(hoja.getByText('Historial de pagos')).toBeVisible();
  await expect(hoja.getByText(`Cuota del ${Number('01')} `, { exact: false })).toBeVisible();
  await expect(hoja.getByText(/1 día tarde/)).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar' }).click();

  await page.getByRole('button', { name: /Disponible para gastar/ }).click();
  await expect(page.getByRole('dialog', { name: 'Así se calcula tu Disponible' }).getByText('= Disponible')).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar' }).click();

  await page.getByRole('button', { name: '¿Me alcanza?' }).click();
  await page.getByLabel('Monto de la compra').fill('300');
  await page.getByLabel('Sobre que usarías').selectOption({ label: 'Pasajes' });
  await page.getByRole('button', { name: 'Calcular' }).click();
  await expect(page.getByText('● Sí te alcanza')).toBeVisible();
  await expect(page.getByText('te pasarías S/ 270')).toBeVisible();
});

test('en Hoy de STARK OS los montos de REACTOR empiezan ocultos y se muestran con un toque', async ({ page }) => {
  await api(page, { configurado: true });
  await page.route('**/api/private/arc**', (route) => route.fulfill({ json: { ok: true, avisos: [] } }));
  await page.route('**/api/private/executive/resumen', (route) => route.fulfill({ status: 401, json: { ok: false } }));
  await page.goto('/');
  const tarjeta = page.getByRole('region', { name: 'REACTOR · Finanzas' });
  await expect(tarjeta.getByText('S/ ••••').first()).toBeVisible();
  await expect(tarjeta.getByText('S/ 2,481.50')).toHaveCount(0);
  await tarjeta.getByRole('button', { name: 'Mostrar' }).click();
  await expect(tarjeta.getByText('S/ 2,481.50')).toBeVisible();
  await expect(tarjeta.getByText(/Pasajes: te estás adelantando/)).toBeVisible();
});

test('por cobrar: se ve aparte del Disponible y «Ya me pagaron» registra un cobro parcial', async ({ page }) => {
  const enviados = await api(page, { configurado: true });
  await page.goto('/reactor');
  await expect(page.getByText('Por cobrar · no suma a tu Disponible')).toBeVisible();
  await page.getByRole('button', { name: /Por cobrar · no suma/ }).click();
  // Con un solo monto también se abre la lista, para poder agregar otro (0.21).
  const lista = page.getByRole('dialog', { name: 'Por cobrar' });
  await expect(lista.getByRole('button', { name: '+ Agregar otro' })).toBeVisible();
  await lista.getByRole('button', { name: /CAENE · resto del sueldo/ }).click();
  const hoja = page.getByRole('dialog', { name: 'CAENE · resto del sueldo' });
  await expect(hoja.getByText('S/ 800')).toBeVisible();
  await hoja.getByLabel('Monto cobrado').fill('500');
  await hoja.getByRole('button', { name: 'Registrar el cobro' }).click();
  await expect(page.getByText(/quedan S\/ 300 por cobrar/)).toBeVisible();
  const c = enviados.find((e) => e.ruta.endsWith('/cobrar'))!;
  expect(c.ruta).toBe('/por-cobrar/66666666-6666-4666-8666-666666666666/cobrar');
  expect(c.cuerpo).toMatchObject({ monto: 50_000, cuenta_id: ID.diario });
  expect(c.cuerpo.cliente_id).toMatch(/^[0-9a-f-]{36}$/);
});

test('etiquetas: «Estoy con Benji» etiqueta solo los gastos y «Para quién» muestra el total del mes por categoría', async ({ page }) => {
  const enviados = await api(page, { configurado: true });
  await page.goto('/reactor');
  await page.getByRole('button', { name: 'Estoy con Benji' }).click();
  await expect(page.getByText('● Con Benji')).toBeVisible();
  expect(enviados.find((e) => e.ruta === '/config')!.cuerpo).toEqual({ salida: ID.benji });
  await page.getByRole('button', { name: 'Pasajes', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Benji', pressed: true })).toBeVisible();
  await page.getByLabel('Monto en soles').fill('18');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Deshacer' })).toBeVisible();
  expect(enviados.find((e) => e.ruta === '/movimientos')!.cuerpo).toMatchObject({ monto: 1_800, categoria_id: ID.pasajes, etiqueta_id: ID.benji });
  await page.getByRole('button', { name: /^Benji\s/ }).click();
  const hoja = page.getByRole('dialog', { name: /Benji ·/ });
  await expect(hoja.getByText('S/ 138')).toBeVisible();
  await expect(hoja.getByText('▼ S/ 12 menos que el mes pasado')).toBeVisible();
  await expect(hoja.getByText('Taxi con Benji')).toBeVisible();
  // Cada gasto muestra su fecha (0.21).
  await expect(hoja.getByText(/^2 \S+\. · Pasajes/)).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await page.getByRole('button', { name: 'Terminar' }).click();
  await expect(page.getByRole('button', { name: 'Estoy con Benji' })).toBeVisible();
});

test('0.21: pestañas como en un banco, cada cuota quincenal por separado, la cuota desde Registrar y «Le debo a»', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  const enviados = await api(page, { configurado: true });
  await page.goto('/reactor');
  const nav = page.getByRole('navigation', { name: 'Secciones de REACTOR' });
  await expect(nav.getByRole('button')).toHaveText(['Inicio', 'Movimientos', 'Pagos fijos', 'Cuentas', 'Ajustes']);
  // El recuadro del Disponible muestra también el saldo en tus cuentas.
  const recuadro = page.getByRole('button', { name: /Disponible para gastar/ });
  await expect(recuadro.getByText('En tus cuentas')).toBeVisible();
  await expect(recuadro.getByText('S/ 2,631.50')).toBeVisible();
  // Próximos pagos muestra todo el mes: la cuota ya pagada, la de la quincena y la de fin de mes (0.22).
  const proximos = page.getByRole('region', { name: 'Próximos pagos' });
  await expect(proximos.getByRole('button', { name: /Junta quincenal/ })).toHaveCount(3);
  await expect(proximos.getByText(/✓ Pagado el 2 /)).toBeVisible();
  await expect(page.getByText('No incluye juntas ni pagos fijos: solo lo que gastas cada día.')).toBeVisible();

  // «Registrar» abre con Gasto elegido; al elegir Juntas ofrece marcarlo como la cuota.
  await page.getByRole('button', { name: 'Registrar', exact: true }).click();
  const hoja = page.getByRole('dialog', { name: 'Registrar' });
  await expect(hoja.getByRole('button', { name: 'Gasto', pressed: true })).toBeVisible();
  await hoja.getByRole('button', { name: 'Juntas', exact: true }).click();
  await hoja.getByRole('button', { name: /Junta quincenal · 16/ }).click();
  await expect(hoja.getByLabel('Monto en soles')).toHaveValue('150.00');
  await hoja.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText(/Cuota de Junta quincenal pagada/)).toBeVisible();
  const pago = enviados.find((e) => e.ruta.endsWith('/pagar'))!;
  expect(pago.ruta).toBe(`/compromisos/${ID.junta}/pagar`);
  expect(pago.cuerpo).toMatchObject({ periodo: `${mes}-16`, monto: 15_000, origen: 'compromiso' });

  // Pagos fijos: las dos cuotas por pagar del mes.
  await nav.getByRole('button', { name: 'Pagos fijos' }).click();
  await expect(page.getByText(/Por pagar: 16 \S+ · 28 \S+/)).toBeVisible();

  // Cuentas: «Le debo a» con «Pagar una parte», que abre «Entre cuentas» hacia esa deuda.
  await nav.getByRole('button', { name: 'Cuentas' }).click();
  const deudas = page.getByRole('region', { name: 'Le debo a' });
  await expect(deudas.getByText('Debo a mamá')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Tus cuentas' }).getByText('Debo a mamá')).toHaveCount(0);
  await deudas.getByRole('button', { name: 'Pagar una parte' }).click();
  const pagar = page.getByRole('dialog', { name: 'Registrar' });
  await expect(pagar.getByRole('button', { name: 'Entre cuentas', pressed: true })).toBeVisible();
  await expect(pagar.locator('select').nth(1)).toHaveValue(ID.mama);
  await page.getByRole('button', { name: 'Cerrar' }).click();

  // Movimientos: el mes con una sola mayúscula y el filtro «Entre cuentas».
  await nav.getByRole('button', { name: 'Movimientos' }).click();
  await expect(page.getByText(/^[A-ZÁÉÍÓÚ][a-záéíóú]+ de \d{4}$/)).toBeVisible();
  await page.getByRole('button', { name: 'Entre cuentas' }).click();
  await expect(page.getByText('No moviste plata entre tus cuentas este mes.')).toBeVisible();
  expect(errores).toEqual([]);
});

test('0.22: pagos del mes con meses para programarte y «Editar pago fijo»', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  const enviados = await api(page, { configurado: true });
  await page.goto('/reactor?vista=plan');
  const delMes = page.getByRole('region', { name: 'Pagos del mes' });
  await expect(delMes.getByRole('button', { name: 'Este mes', pressed: true })).toBeVisible();
  await expect(delMes.getByText('S/ 450')).toBeVisible(); // total del mes: 3 cuotas de S/ 150
  // Tocar «Pagado» o «Falta pagar» muestra solo esas cuotas; «Ver todo» vuelve a la lista completa (0.22.1).
  await delMes.getByRole('button', { name: /Pagado · 1/ }).click();
  await expect(delMes.getByRole('button', { name: /Junta quincenal/ })).toHaveCount(1);
  await delMes.getByRole('button', { name: /Falta pagar · 2/ }).click();
  await expect(delMes.getByRole('button', { name: /Junta quincenal/ })).toHaveCount(2);
  await expect(delMes.getByText('Solo lo que falta pagar')).toBeVisible();
  await delMes.getByRole('button', { name: 'Ver todo' }).click();
  await expect(delMes.getByRole('button', { name: /Junta quincenal/ })).toHaveCount(3);
  // El mes siguiente: dos cuotas por pagar, nada pagado.
  await delMes.getByRole('group', { name: 'Mes' }).getByRole('button').nth(1).click();
  await expect(delMes.getByRole('button', { name: /Junta quincenal/ })).toHaveCount(2);
  await expect(delMes.getByText('Por pagar')).toHaveCount(2);
  await expect(delMes.getByText('S/ 300')).toHaveCount(2); // total y lo que falta
  // Editar el pago fijo: el formulario llega lleno y guarda solo con PATCH.
  await delMes.getByRole('button', { name: /Junta quincenal/ }).first().click();
  await page.getByRole('button', { name: 'Editar pago fijo' }).click();
  const hoja = page.getByRole('dialog', { name: 'Editar pago fijo' });
  await expect(hoja.getByPlaceholder('Junta quincenal, Gym, Benji…')).toHaveValue('Junta quincenal');
  await expect(hoja.getByPlaceholder('S/ 150')).toHaveValue('150.00');
  await expect(hoja.getByRole('button', { name: 'Quincenal', pressed: true })).toBeVisible();
  await hoja.getByPlaceholder('S/ 150').fill('250');
  await hoja.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('Junta quincenal: cambios guardados.')).toBeVisible();
  const cambio = enviados.find((x) => x.ruta === `/compromisos/${ID.junta}`)!;
  expect(cambio.cuerpo).toMatchObject({ nombre: 'Junta quincenal', monto: 25_000, dias: [1, 16] });
  expect(errores).toEqual([]);
});

test('0.23: el historial de una deuda muestra su fecha, cada pago y cada préstamo con lo que quedó', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  const enviados = await api(page, { configurado: true });
  await page.goto('/reactor?vista=patrimonio');
  await page.getByRole('region', { name: 'Le debo a' }).getByRole('button', { name: /Debo a mamá/ }).click();
  const hoja = page.getByRole('dialog', { name: 'Le debo a Debo a mamá' });
  await expect(hoja.getByText(/^Desde el 1 /)).toBeVisible();
  await expect(hoja.getByText('S/ 340.20', { exact: true })).toBeVisible();
  // Pagaste 70 de 410.20 (390.20 iniciales + 20 que te prestó después).
  await expect(hoja.getByText('Pagaste S/ 70 de S/ 410.20 (17%)')).toBeVisible();
  const filas = hoja.getByRole('listitem');
  await expect(filas).toHaveCount(4);
  await expect(filas.nth(0)).toContainText('Pago');
  await expect(filas.nth(0)).toContainText('Quedó en S/ 340.20');
  await expect(filas.nth(1)).toContainText('Te prestó más');
  await expect(filas.nth(1)).toContainText('Para el pasaje');
  await expect(filas.nth(1)).toContainText('Quedó en S/ 380.20');
  await expect(filas.nth(2)).toContainText('Quedó en S/ 360.20');
  await expect(filas.nth(3)).toContainText('Deuda inicial');

  // «Subió la deuda»: un préstamo nuevo queda como movimiento con su fecha.
  await hoja.getByRole('button', { name: 'Subió la deuda' }).click();
  const subio = page.getByRole('dialog', { name: 'Subió la deuda con Debo a mamá' });
  await subio.getByLabel('Monto en soles').fill('50');
  await subio.getByRole('button', { name: 'Guardar', exact: true }).click();
  const prestamo = enviados.find((x) => x.ruta === '/movimientos')!;
  expect(prestamo.cuerpo).toMatchObject({ tipo: 'transferencia', monto: 5_000, cuenta_id: ID.mama, destino_id: ID.diario });
  expect(errores).toEqual([]);
});
