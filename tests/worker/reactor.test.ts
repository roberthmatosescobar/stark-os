// REACTOR (0.20–0.21): finanzas personales. Las pruebas de aceptación del plan, con cifras de prueba.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { calendarioMes, estadoSobre, finDeMes, hoyLima, ocurrencias, semanasDelMes, sumarDias, type Compromiso } from '../../worker/reactor-calculo';

let server: { url: string; stop: () => void; crearSesion: () => string; ahora: () => number };
let cookie = '';

const llamar = (path: string, init: RequestInit = {}, conSesion = true) =>
  fetch(server.url + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', Origin: server.url, ...(conSesion ? { Cookie: cookie } : {}), ...(init.headers ?? {}) },
  }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => null)) as any }));
const enviar = (path: string, method: string, body: unknown, extra: RequestInit = {}) => llamar(path, { method, body: JSON.stringify(body), ...extra });
const estado = async () => (await llamar('/api/private/reactor')).body;
const uid = () => crypto.randomUUID();

// Cerca de la medianoche de Lima el Worker de pruebas corre con el reloj atrasado (ver tests/server.mjs):
// «hoy» se calcula con su misma hora en cuanto arranca.
let hoy = hoyLima();
let ids: Record<string, string> = {};

beforeAll(async () => {
  server = await startServer(8805);
  hoy = hoyLima(server.ahora());
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('cálculos puros', () => {
  const c = (dias: number[], desde: string, hasta: string | null = null): Compromiso => ({
    id: 'x', nombre: 'x', monto: 100, dias: JSON.stringify(dias), desde, hasta, categoria_id: null, activo: 1,
  });
  it('una cuota el día 31 cae el último día de cada mes; la quincenal tiene dos por mes y respeta el cierre', () => {
    expect(ocurrencias(c([31], '2027-01-01'), '2027-01-01', '2027-03-31')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
    expect(ocurrencias(c([15, 30], '2027-02-01', '2027-06-15'), '2027-05-01', '2027-07-31')).toEqual(['2027-05-15', '2027-05-30', '2027-06-15']);
    expect(ocurrencias(c([15, 30], '2027-02-01'), '2027-02-01', '2027-02-28')).toEqual(['2027-02-15', '2027-02-28']);
  });
  it('el calendario de un mes muestra todas las cuotas, pagadas o no, y suma lo pagado y lo que falta', () => {
    const base = { activo: 1, categoria_id: null, etiqueta_id: null, creado: '', flexible: 0 } as const;
    const junta = { ...base, id: 'j', nombre: 'Junta', monto: 15_000, dias: '[15,31]', desde: '2026-12-13', hasta: '2027-06-30' } as unknown as Compromiso;
    const benji = { ...base, id: 'b', nombre: 'Benji', monto: null, dias: '[12]', desde: '2026-12-12', hasta: null } as unknown as Compromiso;
    const viejo = { ...base, id: 'v', nombre: 'Gym', monto: 9_000, dias: '[5]', desde: '2026-01-01', hasta: null, activo: 0 } as unknown as Compromiso;
    const pagoBenji = { id: 'm1', compromiso_id: 'b', periodo: '2026-12-12', monto: 158_193, fecha: '2026-12-12' } as any;
    const dic = calendarioMes([junta, benji, viejo], [pagoBenji], '2026-12', '2026-12-16');
    expect(dic.cuotas.map((q) => `${q.nombre} ${q.fecha.slice(8)} ${q.pagada ? 'pagada' : q.vencido ? 'vencida' : 'pendiente'}`)).toEqual([
      'Benji 12 pagada', 'Junta 15 vencida', 'Junta 31 pendiente',
    ]);
    expect(dic).toMatchObject({ pagado: 158_193, falta: 30_000, total: 188_193, por_confirmar: 0 });
    // Enero: Benji por confirmar (no suma) y las dos cuotas de la junta; el Gym terminado no aparece.
    const ene = calendarioMes([junta, benji, viejo], [pagoBenji], '2027-01', '2026-12-16');
    expect(ene.cuotas).toHaveLength(3);
    expect(ene).toMatchObject({ pagado: 0, falta: 30_000, por_confirmar: 1 });
    // Julio: la junta ya cerró en junio.
    expect(calendarioMes([junta], [], '2027-07', '2026-12-16').cuotas).toHaveLength(0);
  });

  it('las semanas van de lunes a domingo dentro del mes; la primera y la última pueden ser cortas', () => {
    expect(semanasDelMes('2026-12-13')).toEqual([
      { desde: '2026-12-01', hasta: '2026-12-06' },
      { desde: '2026-12-07', hasta: '2026-12-13' },
      { desde: '2026-12-14', hasta: '2026-12-20' },
      { desde: '2026-12-21', hasta: '2026-12-27' },
      { desde: '2026-12-28', hasta: '2026-12-31' },
    ]);
    // Febrero de 2027 empieza lunes y termina domingo: 4 semanas completas.
    expect(semanasDelMes('2027-02-10')).toHaveLength(4);
    // Mayo de 2027 empieza sábado: 6 tramos, el primero de 2 días.
    const mayo = semanasDelMes('2027-05-01');
    expect(mayo).toHaveLength(6);
    expect(mayo[0]).toEqual({ desde: '2027-05-01', hasta: '2027-05-02' });
    expect(mayo[5]).toEqual({ desde: '2027-05-31', hasta: '2027-05-31' });
  });
  it('semáforo de sobres: frente a lo que va del mes, con 15 puntos de margen', () => {
    expect(estadoSobre(30, 40)).toBe('va_bien');
    expect(estadoSobre(50, 40)).toBe('atento');
    expect(estadoSobre(78, 39)).toBe('adelantado');
    expect(estadoSobre(100, 90)).toBe('agotado');
  });
});

describe('REACTOR', () => {
  it('es privado y otro origen no puede escribir', async () => {
    expect((await llamar('/api/private/reactor', {}, false)).status).toBe(401);
    const r = await enviar('/api/private/reactor/configurar', 'POST', { cuentas: [] }, { headers: { Origin: 'https://malicioso.example' } });
    expect(r.status).toBe(403);
  });

  it('empieza vacío, sin cifras de ejemplo, y se configura una sola vez', async () => {
    const e0 = await estado();
    expect(e0.configurado).toBe(false);
    expect(e0.cuentas).toEqual([]);
    expect(e0.resumen.disponible).toBe(0);
    expect((await enviar('/api/private/reactor/configurar', 'POST', { cuentas: [] })).status).toBe(400);
    const r = await enviar('/api/private/reactor/configurar', 'POST', {
      cuentas: [
        { nombre: 'BCP · Gasto diario', tipo: 'banco', saldo_inicial: 90_000 },
        { nombre: 'BCP · Ingresos', tipo: 'banco', saldo_inicial: 150_000 },
        { nombre: 'Efectivo', tipo: 'efectivo', saldo_inicial: 40_000 },
        { nombre: 'Ahorro', tipo: 'ahorro', saldo_inicial: 50_000 },
        { nombre: 'Tarjeta', tipo: 'credito', saldo_inicial: 0, en_disponible: 1 },
      ],
      categorias: [
        { nombre: 'Alimentos', limite_mes: 45_000 },
        { nombre: 'Pasajes', limite_mes: 18_000 },
        { nombre: 'Juntas', limite_mes: null },
        { nombre: 'Benji' },
      ],
      atajos: [{ nombre: 'Almuerzos', categoria: 'alimentos' }, { nombre: 'Taxis', categoria: 'Pasajes' }, { nombre: 'Nada', categoria: 'No existe' }],
    });
    expect(r.status).toBe(201);
    expect((await enviar('/api/private/reactor/configurar', 'POST', { cuentas: [{ nombre: 'X', tipo: 'banco' }] })).status).toBe(409);
    const e = await estado();
    ids = Object.fromEntries([...e.cuentas, ...e.categorias].map((x: any) => [x.nombre, x.id]));
    // El ahorro no cuenta para gastar: 900 + 1500 + 400 = 2800 disponibles.
    expect(e.resumen.calculo.efectivo).toBe(280_000);
    expect(e.resumen.disponible).toBe(280_000);
    expect(e.resumen.tengo).toBe(330_000);
    expect(e.cuentas.find((c: any) => c.nombre === 'Ahorro').en_disponible).toBe(0);
    expect(e.atajos).toEqual([
      { nombre: 'Almuerzos', categoria_id: ids.Alimentos },
      { nombre: 'Taxis', categoria_id: ids.Pasajes },
    ]);
    expect((await enviar('/api/private/reactor/config', 'PATCH', { atajos: [{ nombre: 'X', categoria_id: uid() }] })).status).toBe(400);
  });

  it('un gasto de S/ 25 por Yape baja un solo saldo, el Disponible y suma a su categoría; reenviarlo no lo duplica', async () => {
    const cliente = uid();
    const gasto = { cliente_id: cliente, fecha: hoy, tipo: 'gasto', monto: 2_500, cuenta_id: ids['BCP · Gasto diario'], categoria_id: ids.Pasajes, concepto: 'Pasaje', medio: 'yape', origen: 'atajo' };
    const r1 = await enviar('/api/private/reactor/movimientos', 'POST', gasto);
    expect(r1.status).toBe(201);
    const r2 = await enviar('/api/private/reactor/movimientos', 'POST', gasto);
    expect(r2.status).toBe(200);
    expect(r2.body.repetido).toBe(true);
    expect(r2.body.movimiento.id).toBe(r1.body.movimiento.id);
    const e = await estado();
    expect(e.cuentas.find((c: any) => c.nombre === 'BCP · Gasto diario').saldo).toBe(87_500);
    expect(e.cuentas.find((c: any) => c.nombre === 'BCP · Ingresos').saldo).toBe(150_000);
    expect(e.resumen.disponible).toBe(277_500);
    expect(e.resumen.sobres.find((s: any) => s.nombre === 'Pasajes')).toMatchObject({ gastado: 2_500, queda: 15_500 });
    // Dos compras distintas del mismo monto sí se conservan.
    await enviar('/api/private/reactor/movimientos', 'POST', { ...gasto, cliente_id: uid() });
    expect((await estado()).resumen.sobres.find((s: any) => s.nombre === 'Pasajes').gastado).toBe(5_000);
  });

  it('valida el gasto: monto, categoría y cuenta', async () => {
    const base = { cliente_id: uid(), fecha: hoy, tipo: 'gasto', monto: 1_000, cuenta_id: ids.Efectivo, categoria_id: ids.Alimentos };
    expect((await enviar('/api/private/reactor/movimientos', 'POST', { ...base, monto: 0 })).status).toBe(400);
    expect((await enviar('/api/private/reactor/movimientos', 'POST', { ...base, monto: 10.5 })).status).toBe(400);
    expect((await enviar('/api/private/reactor/movimientos', 'POST', { ...base, categoria_id: null })).status).toBe(400);
    expect((await enviar('/api/private/reactor/movimientos', 'POST', { ...base, cuenta_id: uid() })).status).toBe(400);
    expect((await enviar('/api/private/reactor/movimientos', 'POST', { ...base, cliente_id: 'x' })).status).toBe(400);
  });

  it('una transferencia entre tus cuentas no cambia el total ni el Disponible', async () => {
    const antes = await estado();
    const r = await enviar('/api/private/reactor/movimientos', 'POST', {
      cliente_id: uid(), fecha: hoy, tipo: 'transferencia', monto: 10_000, cuenta_id: ids['BCP · Ingresos'], destino_id: ids.Efectivo,
    });
    expect(r.status).toBe(201);
    const e = await estado();
    expect(e.resumen.tengo).toBe(antes.resumen.tengo);
    expect(e.resumen.disponible).toBe(antes.resumen.disponible);
    expect(e.cuentas.find((c: any) => c.nombre === 'Efectivo').saldo).toBe(50_000);
  });

  it('comprar S/ 50 con tarjeta sube la deuda y reserva el pago; pagar la tarjeta baja caja y deuda sin duplicar el gasto', async () => {
    const antes = await estado();
    await enviar('/api/private/reactor/movimientos', 'POST', {
      cliente_id: uid(), fecha: hoy, tipo: 'gasto', monto: 5_000, cuenta_id: ids.Tarjeta, categoria_id: ids.Alimentos, concepto: 'Mercado', medio: 'yape',
    });
    const e1 = await estado();
    expect(e1.resumen.debo).toBe(5_000);
    expect(e1.resumen.calculo.efectivo).toBe(antes.resumen.calculo.efectivo);
    expect(e1.resumen.disponible).toBe(antes.resumen.disponible - 5_000);
    expect(e1.resumen.sobres.find((s: any) => s.nombre === 'Alimentos').gastado).toBe(5_000);
    expect(e1.recientes[0].medio).toBe('credito');
    await enviar('/api/private/reactor/movimientos', 'POST', {
      cliente_id: uid(), fecha: hoy, tipo: 'transferencia', monto: 5_000, cuenta_id: ids['BCP · Ingresos'], destino_id: ids.Tarjeta, concepto: 'Pago de tarjeta',
    });
    const e2 = await estado();
    expect(e2.resumen.debo).toBe(0);
    expect(e2.resumen.calculo.efectivo).toBe(antes.resumen.calculo.efectivo - 5_000);
    expect(e2.resumen.disponible).toBe(e1.resumen.disponible);
    expect(e2.resumen.sobres.find((s: any) => s.nombre === 'Alimentos').gastado).toBe(5_000);
  });

  it('una junta quincenal reservada: pagar la cuota baja la caja y deja igual el Disponible; no se paga dos veces', async () => {
    const r = await enviar('/api/private/reactor/compromisos', 'POST', {
      nombre: 'Junta quincenal', monto: 15_000, dias: [15, 30], desde: hoy, hasta: sumarDias(hoy, 200), categoria_id: ids.Juntas,
    });
    expect(r.status).toBe(201);
    const corte = sumarDias(hoy, 20);
    expect((await enviar('/api/private/reactor/config', 'PATCH', { corte })).status).toBe(200);
    const e1 = await estado();
    expect(e1.resumen.corte).toBe(corte);
    const cuotas = e1.resumen.pendientes.filter((p: any) => p.compromiso_id === r.body.id);
    expect(cuotas.length).toBeGreaterThanOrEqual(1);
    expect(e1.resumen.calculo.pendientes).toBe(cuotas.length * 15_000);
    const periodo = cuotas[0].fecha;
    const pago = await enviar(`/api/private/reactor/compromisos/${r.body.id}/pagar`, 'POST', { cliente_id: uid(), periodo, cuenta_id: ids['BCP · Ingresos'], medio: 'transferencia' });
    expect(pago.status).toBe(201);
    const e2 = await estado();
    expect(e2.resumen.calculo.efectivo).toBe(e1.resumen.calculo.efectivo - 15_000);
    expect(e2.resumen.calculo.pendientes).toBe(e1.resumen.calculo.pendientes - 15_000);
    expect(e2.resumen.disponible).toBe(e1.resumen.disponible);
    const otra = await enviar(`/api/private/reactor/compromisos/${r.body.id}/pagar`, 'POST', { cliente_id: uid(), periodo, cuenta_id: ids.Efectivo });
    expect(otra.status).toBe(400);
    // El historial del compromiso: el pago con su fecha y su cuota.
    const hist = await llamar(`/api/private/reactor/movimientos?compromiso_id=${r.body.id}`);
    expect(hist.body.movimientos).toHaveLength(1);
    expect(hist.body.movimientos[0]).toMatchObject({ periodo, monto: 15_000, origen: 'compromiso' });
    // Las cuotas de compromisos no se mezclan con el gasto del día a día por semana.
    const semanas = e2.resumen.semanas.reduce((a: number, s: any) => a + s.total, 0);
    expect(semanas).toBe(5_000 + 5_000);
    // Una fecha que no es cuota del compromiso se rechaza.
    expect((await enviar(`/api/private/reactor/compromisos/${r.body.id}/pagar`, 'POST', { cliente_id: uid(), periodo: '2020-01-03', cuenta_id: ids.Efectivo })).status).toBe(400);
  });

  it('Benji, con monto por confirmar: avisa, no se resta a ciegas y al pagar pide el monto', async () => {
    const antes = await estado();
    const r = await enviar('/api/private/reactor/compromisos', 'POST', { nombre: 'Benji', monto: null, dias: [Number(hoy.slice(8, 10))], desde: hoy, categoria_id: ids.Benji });
    expect(r.status).toBe(201);
    const e = await estado();
    expect(e.resumen.calculo.por_confirmar).toBe(1);
    expect(e.resumen.disponible).toBe(antes.resumen.disponible);
    expect((await enviar(`/api/private/reactor/compromisos/${r.body.id}/pagar`, 'POST', { cliente_id: uid(), periodo: hoy, cuenta_id: ids.Efectivo })).status).toBe(400);
    const p = await enviar(`/api/private/reactor/compromisos/${r.body.id}/pagar`, 'POST', { cliente_id: uid(), periodo: hoy, cuenta_id: ids.Efectivo, monto: 12_000, medio: 'efectivo' });
    expect(p.status).toBe(201);
    expect((await estado()).resumen.calculo.por_confirmar).toBe(0);
  });

  it('¿Me alcanza? calcula el efecto sin guardar nada', async () => {
    const e = await estado();
    const r = await enviar('/api/private/reactor/alcanza', 'POST', { monto: 3_000, categoria_id: ids.Alimentos });
    expect(r.body.resultado).toMatchObject({ alcanza: true, disponible_despues: e.resumen.disponible - 3_000, sobre: { nombre: 'Alimentos', queda_despues: 45_000 - 5_000 - 3_000 } });
    const grande = await enviar('/api/private/reactor/alcanza', 'POST', { monto: 9_000_000 });
    expect(grande.body.resultado.alcanza).toBe(false);
    expect((await estado()).resumen.disponible).toBe(e.resumen.disponible);
  });

  it('editar y borrar un movimiento recalcula todo', async () => {
    const e = await estado();
    const mov = e.recientes.find((m: any) => m.concepto === 'Pasaje');
    const p = await enviar(`/api/private/reactor/movimientos/${mov.id}`, 'PATCH', { monto: 3_500 });
    expect(p.status).toBe(200);
    expect((await estado()).resumen.disponible).toBe(e.resumen.disponible - 1_000);
    expect((await enviar(`/api/private/reactor/movimientos/${mov.id}`, 'DELETE', {})).status).toBe(200);
    expect((await estado()).resumen.disponible).toBe(e.resumen.disponible + 2_500);
  });

  it('la fecha de corte vuelve a fin de mes si la quitas y no acepta el pasado', async () => {
    expect((await enviar('/api/private/reactor/config', 'PATCH', { corte: sumarDias(hoy, -1) })).status).toBe(400);
    await enviar('/api/private/reactor/config', 'PATCH', { corte: null });
    expect((await estado()).resumen.corte).toBe(finDeMes(hoy));
  });

  it('por cobrar: no suma al Disponible; cobrar por partes crea el ingreso y baja lo pendiente; borrar el cobro lo devuelve', async () => {
    const antes = await estado();
    expect((await enviar('/api/private/reactor/por-cobrar', 'POST', { concepto: 'CAENE', monto: 0 })).status).toBe(400);
    const r = await enviar('/api/private/reactor/por-cobrar', 'POST', { concepto: 'CAENE · resto del sueldo', monto: 80_000, fecha_esperada: sumarDias(hoy, 5) });
    expect(r.status).toBe(201);
    const e1 = await estado();
    expect(e1.resumen.disponible).toBe(antes.resumen.disponible);
    expect(e1.resumen.por_cobrar).toBe(80_000);
    expect(e1.por_cobrar).toHaveLength(1);
    // Cobras una parte: S/ 500 entran al BCP y quedan S/ 300 por cobrar. Reenviar el mismo cobro no descuenta dos veces.
    const cobro = { cliente_id: uid(), monto: 50_000, cuenta_id: ids['BCP · Ingresos'] };
    const c1 = await enviar(`/api/private/reactor/por-cobrar/${r.body.id}/cobrar`, 'POST', cobro);
    expect(c1.status).toBe(201);
    expect((await enviar(`/api/private/reactor/por-cobrar/${r.body.id}/cobrar`, 'POST', cobro)).body.repetido).toBe(true);
    const e2 = await estado();
    expect(e2.resumen.disponible).toBe(antes.resumen.disponible + 50_000);
    expect(e2.resumen.por_cobrar).toBe(30_000);
    expect((await enviar(`/api/private/reactor/por-cobrar/${r.body.id}/cobrar`, 'POST', { cliente_id: uid(), monto: 40_000, cuenta_id: ids['BCP · Ingresos'] })).status).toBe(400);
    // No se corrige el monto de un cobro editándolo: se borra y vuelve a «Por cobrar».
    expect((await enviar(`/api/private/reactor/movimientos/${c1.body.movimiento.id}`, 'PATCH', { monto: 1_000 })).status).toBe(400);
    expect((await enviar(`/api/private/reactor/movimientos/${c1.body.movimiento.id}`, 'DELETE', {})).status).toBe(200);
    const e3 = await estado();
    expect(e3.resumen.por_cobrar).toBe(80_000);
    expect(e3.resumen.disponible).toBe(antes.resumen.disponible);
    // Cobrar el total lo cierra.
    await enviar(`/api/private/reactor/por-cobrar/${r.body.id}/cobrar`, 'POST', { cliente_id: uid(), cuenta_id: ids['BCP · Ingresos'] });
    const e4 = await estado();
    expect(e4.resumen.por_cobrar).toBe(0);
    expect(e4.por_cobrar).toHaveLength(0);
    // Anular un monto que ya no vas a cobrar.
    const x = await enviar('/api/private/reactor/por-cobrar', 'POST', { concepto: 'Préstamo a un amigo', monto: 10_000 });
    await enviar(`/api/private/reactor/por-cobrar/${x.body.id}`, 'PATCH', { anular: true });
    expect((await estado()).resumen.por_cobrar).toBe(0);
  });

  it('etiquetas: Benji suma su pago fijo y los gastos etiquetados de cualquier categoría, sin duplicar el total del mes', async () => {
    const t = await enviar('/api/private/reactor/etiquetas', 'POST', { nombre: 'Benji' });
    expect(t.status).toBe(201);
    expect((await enviar('/api/private/reactor/etiquetas', 'POST', { nombre: 'benji' })).body).toMatchObject({ id: t.body.id, existente: true });
    // Modo salida: se guarda y se apaga.
    await enviar('/api/private/reactor/config', 'PATCH', { salida: t.body.id });
    expect((await estado()).salida).toBe(t.body.id);
    expect((await enviar('/api/private/reactor/config', 'PATCH', { salida: uid() })).status).toBe(400);
    await enviar('/api/private/reactor/config', 'PATCH', { salida: null });
    expect((await estado()).salida).toBeNull();
    const antes = await estado();
    const gastoTotal = (e: any) => e.resumen.sobres.reduce((a: number, s: any) => a + s.gastado, 0);
    // Un taxi y un gusto con Benji: cuentan en Pasajes/Alimentos y también en Benji.
    await enviar('/api/private/reactor/movimientos', 'POST', { cliente_id: uid(), fecha: hoy, tipo: 'gasto', monto: 1_800, cuenta_id: ids.Efectivo, categoria_id: ids.Pasajes, concepto: 'Taxi', etiqueta_id: t.body.id });
    await enviar('/api/private/reactor/movimientos', 'POST', { cliente_id: uid(), fecha: hoy, tipo: 'gasto', monto: 2_500, cuenta_id: ids.Efectivo, categoria_id: ids.Alimentos, concepto: 'Helado', etiqueta_id: t.body.id });
    const e1 = await estado();
    expect(gastoTotal(e1)).toBe(gastoTotal(antes) + 4_300);
    expect(e1.resumen.disponible).toBe(antes.resumen.disponible - 4_300);
    // El pago fijo de Benji: al etiquetarlo, sus pagos anteriores (S/ 120 de la prueba previa) entran al total.
    const benji = e1.compromisos.find((c: any) => c.nombre === 'Benji');
    expect((await enviar(`/api/private/reactor/compromisos/${benji.id}`, 'PATCH', { etiqueta_id: t.body.id })).status).toBe(200);
    const e2 = await estado();
    const resumenBenji = e2.resumen.etiquetas.find((x: any) => x.nombre === 'Benji');
    expect(resumenBenji).toMatchObject({ total: 1_800 + 2_500 + 12_000, gastos: 3 });
    expect(resumenBenji.por_categoria).toEqual([
      { categoria_id: ids.Benji, total: 12_000 },
      { categoria_id: ids.Alimentos, total: 2_500 },
      { categoria_id: ids.Pasajes, total: 1_800 },
    ]);
    // La lista de lo gastado con Benji.
    expect((await llamar(`/api/private/reactor/movimientos?etiqueta_id=${t.body.id}`)).body.movimientos).toHaveLength(3);
    // Quitar la etiqueta de un gasto lo saca del total de Benji.
    const taxi = e2.recientes.find((m: any) => m.concepto === 'Taxi');
    await enviar(`/api/private/reactor/movimientos/${taxi.id}`, 'PATCH', { etiqueta_id: null });
    expect((await estado()).resumen.etiquetas[0].total).toBe(2_500 + 12_000);
    // Un ingreso no se etiqueta; una etiqueta inexistente se rechaza.
    expect((await enviar('/api/private/reactor/movimientos', 'POST', { cliente_id: uid(), fecha: hoy, tipo: 'gasto', monto: 100, cuenta_id: ids.Efectivo, categoria_id: ids.Pasajes, etiqueta_id: uid() })).status).toBe(400);
  });

  it('0.21 · le debo a una persona: la deuda baja al pagarle una parte, sube si te presta más y no reserva todo por defecto', async () => {
    const antes = await estado();
    const r = await enviar('/api/private/reactor/cuentas', 'POST', { nombre: 'Debo a mamá', tipo: 'persona', saldo_inicial: 39_020, fecha_meta: '2027-03-31' });
    expect(r.status).toBe(201);
    expect((await enviar('/api/private/reactor/cuentas', 'POST', { nombre: 'X', tipo: 'persona', saldo_inicial: 100, fecha_meta: 'pronto' })).status).toBe(400);
    const e1 = await estado();
    const mama = e1.cuentas.find((c: any) => c.id === r.body.id);
    expect(mama).toMatchObject({ tipo: 'persona', saldo: 39_020, en_disponible: 0, fecha_meta: '2027-03-31' });
    expect(e1.resumen.debo).toBe(antes.resumen.debo + 39_020);
    expect(e1.resumen.disponible).toBe(antes.resumen.disponible); // por partes: no baja de golpe
    // Pagarle una parte: «Entre cuentas» desde tu caja hacia la deuda.
    await enviar('/api/private/reactor/movimientos', 'POST', { cliente_id: uid(), fecha: hoy, tipo: 'transferencia', monto: 10_000, cuenta_id: ids.Efectivo, destino_id: mama.id });
    const e2 = await estado();
    expect(e2.cuentas.find((c: any) => c.id === mama.id).saldo).toBe(29_020);
    expect(e2.resumen.tengo).toBe(e1.resumen.tengo - 10_000);
    // Te prestó más (pagó algo por ti): un gasto con esa «cuenta» sube la deuda, sin medio de pago.
    const g = await enviar('/api/private/reactor/movimientos', 'POST', { cliente_id: uid(), fecha: hoy, tipo: 'gasto', monto: 5_000, cuenta_id: mama.id, categoria_id: ids.Alimentos, medio: 'yape', concepto: 'Mercado' });
    expect(g.body.movimiento.medio).toBeNull();
    expect((await estado()).cuentas.find((c: any) => c.id === mama.id).saldo).toBe(34_020);
    // Un ingreso no entra a una deuda; la fecha meta se puede quitar.
    expect((await enviar('/api/private/reactor/movimientos', 'POST', { cliente_id: uid(), fecha: hoy, tipo: 'ingreso', monto: 100, cuenta_id: mama.id })).status).toBe(400);
    await enviar(`/api/private/reactor/cuentas/${mama.id}`, 'PATCH', { fecha_meta: null, en_disponible: 1 });
    const e3 = await estado();
    expect(e3.cuentas.find((c: any) => c.id === mama.id).fecha_meta).toBeNull();
    // Si pides reservarla, se resta del Disponible como una tarjeta.
    expect(e3.resumen.calculo.reserva_tarjetas).toBe(e2.resumen.calculo.reserva_tarjetas + 34_020);
    await enviar(`/api/private/reactor/cuentas/${mama.id}`, 'PATCH', { archivada: 1 });
  });

  it('0.21 · fecha aproximada: una cuota de hace 3 días no sale vencida; una de fecha fija sí', async () => {
    const f = sumarDias(hoy, -3);
    const base = { monto: 1_000, dias: [Number(f.slice(8, 10))], desde: f, categoria_id: ids.Juntas };
    const flex = await enviar('/api/private/reactor/compromisos', 'POST', { ...base, nombre: 'Junta Fam. Matos', flexible: true });
    const fija = await enviar('/api/private/reactor/compromisos', 'POST', { ...base, nombre: 'Junta fija' });
    const e = await estado();
    const p = (id: string) => e.resumen.pendientes.find((x: any) => x.compromiso_id === id && x.fecha === f);
    expect(p(flex.body.id)).toMatchObject({ vencido: false, flexible: true });
    expect(p(fija.body.id)).toMatchObject({ vencido: true, flexible: false });
    expect(e.compromisos.find((c: any) => c.id === flex.body.id).flexible).toBe(1);
    // Se puede cambiar después.
    await enviar(`/api/private/reactor/compromisos/${flex.body.id}`, 'PATCH', { flexible: false });
    expect((await estado()).resumen.pendientes.find((x: any) => x.compromiso_id === flex.body.id && x.fecha === f).vencido).toBe(true);
    for (const id of [flex.body.id, fija.body.id]) await enviar(`/api/private/reactor/compromisos/${id}`, 'PATCH', { activo: 0 });
  });

  it('0.21 · un gasto suelto se enlaza a la cuota de su pago fijo: deja de reservarse y no se cuenta dos veces', async () => {
    const c = await enviar('/api/private/reactor/compromisos', 'POST', { nombre: 'Junta Sra. Amparo', monto: 15_000, dias: [Number(hoy.slice(8, 10))], desde: hoy, categoria_id: ids.Juntas });
    const gasto = await enviar('/api/private/reactor/movimientos', 'POST', { cliente_id: uid(), fecha: hoy, tipo: 'gasto', monto: 15_000, cuenta_id: ids.Efectivo, categoria_id: ids.Juntas, concepto: 'Junta Amparo' });
    const e1 = await estado();
    expect(e1.resumen.pendientes.some((p: any) => p.compromiso_id === c.body.id)).toBe(true);
    const ruta = `/api/private/reactor/movimientos/${gasto.body.movimiento.id}/enlazar`;
    expect((await enviar(ruta, 'POST', { compromiso_id: c.body.id, periodo: sumarDias(hoy, 1) })).status).toBe(400);
    const r = await enviar(ruta, 'POST', { compromiso_id: c.body.id, periodo: hoy });
    expect(r.status).toBe(200);
    expect(r.body.movimiento).toMatchObject({ compromiso_id: c.body.id, periodo: hoy });
    const e2 = await estado();
    expect(e2.resumen.pendientes.some((p: any) => p.compromiso_id === c.body.id)).toBe(false);
    expect(e2.resumen.disponible).toBe(e1.resumen.disponible + 15_000); // ya no se reserva: se pagó con ese gasto
    expect(e2.compromisos.find((x: any) => x.id === c.body.id).pagadas).toBe(1);
    // No se enlaza dos veces ni un ingreso.
    expect((await enviar(ruta, 'POST', { compromiso_id: c.body.id, periodo: hoy })).status).toBe(400);
    const ing = await enviar('/api/private/reactor/movimientos', 'POST', { cliente_id: uid(), fecha: hoy, tipo: 'ingreso', monto: 100, cuenta_id: ids.Efectivo });
    expect((await enviar(`/api/private/reactor/movimientos/${ing.body.movimiento.id}/enlazar`, 'POST', { compromiso_id: c.body.id, periodo: hoy })).status).toBe(400);
    // Pagar una cuota desde «Registrar» guarda el concepto que escribiste.
    const sig = e2.compromisos.find((x: any) => x.id === c.body.id).proxima;
    const pago = await enviar(`/api/private/reactor/compromisos/${c.body.id}/pagar`, 'POST', { cliente_id: uid(), periodo: sig, cuenta_id: ids.Efectivo, medio: 'yape', concepto: 'Junta de diciembre' });
    expect(pago.body.movimiento).toMatchObject({ concepto: 'Junta de diciembre', compromiso_id: c.body.id, periodo: sig });
    await enviar(`/api/private/reactor/compromisos/${c.body.id}`, 'PATCH', { activo: 0 });
  });

  it('0.23 · historial de una deuda: fecha en que empezó, préstamos nuevos y pagos, en el mismo listado', async () => {
    const ayer = sumarDias(hoy, -1);
    expect((await enviar('/api/private/reactor/cuentas', 'POST', { nombre: 'X', tipo: 'persona', saldo_inicial: 100, fecha_inicio: sumarDias(hoy, 1) })).status).toBe(400);
    const r = await enviar('/api/private/reactor/cuentas', 'POST', { nombre: 'Miluska', tipo: 'persona', saldo_inicial: 9_020, fecha_inicio: sumarDias(hoy, -10) });
    expect(r.status).toBe(201);
    // Te prestó más: sale de la deuda y entra a tu efectivo; la deuda y tu caja suben.
    const antes = await estado();
    await enviar('/api/private/reactor/movimientos', 'POST', { cliente_id: uid(), fecha: ayer, tipo: 'transferencia', monto: 2_000, cuenta_id: r.body.id, destino_id: ids.Efectivo, concepto: 'Préstamo de Miluska' });
    await enviar('/api/private/reactor/movimientos', 'POST', { cliente_id: uid(), fecha: hoy, tipo: 'transferencia', monto: 5_000, cuenta_id: ids.Efectivo, destino_id: r.body.id });
    const e = await estado();
    const deuda = e.cuentas.find((c: any) => c.id === r.body.id);
    expect(deuda).toMatchObject({ saldo: 6_020, fecha_inicio: sumarDias(hoy, -10) });
    expect(e.cuentas.find((c: any) => c.id === ids.Efectivo).saldo).toBe(antes.cuentas.find((c: any) => c.id === ids.Efectivo).saldo - 3_000);
    const hist = (await llamar(`/api/private/reactor/movimientos?cuenta_id=${r.body.id}`)).body.movimientos;
    expect(hist.map((m: any) => [m.fecha, m.monto])).toEqual([[hoy, 5_000], [ayer, 2_000]]);
    // La fecha de la deuda se corrige después.
    await enviar(`/api/private/reactor/cuentas/${r.body.id}`, 'PATCH', { fecha_inicio: sumarDias(hoy, -20) });
    expect((await estado()).cuentas.find((c: any) => c.id === r.body.id).fecha_inicio).toBe(sumarDias(hoy, -20));
    await enviar(`/api/private/reactor/cuentas/${r.body.id}`, 'PATCH', { archivada: 1 });
  });

  it('0.22 · el calendario de un mes por la API y editar un pago fijo sin crearlo de nuevo', async () => {
    const mes = hoy.slice(0, 7);
    const c = await enviar('/api/private/reactor/compromisos', 'POST', { nombre: 'Junta Fam. Matos', monto: 40_000, dias: [15], desde: `${mes}-01`, categoria_id: ids.Juntas });
    const cal = await llamar(`/api/private/reactor/calendario?mes=${mes}`);
    expect(cal.status).toBe(200);
    expect(cal.body.calendario.cuotas.some((q: any) => q.compromiso_id === c.body.id && q.fecha === `${mes}-15`)).toBe(true);
    expect((await llamar('/api/private/reactor/calendario?mes=2026-13')).status).toBe(400);
    expect((await llamar('/api/private/reactor/calendario?mes=2040-01')).status).toBe(400);
    // Editar: monto, nombre y día; la cuota del calendario cambia sin duplicarse.
    const r = await enviar(`/api/private/reactor/compromisos/${c.body.id}`, 'PATCH', { nombre: 'Junta Matos', monto: 25_000, dias: [20] });
    expect(r.status).toBe(200);
    const cuotas = (await llamar(`/api/private/reactor/calendario?mes=${mes}`)).body.calendario.cuotas.filter((q: any) => q.compromiso_id === c.body.id);
    expect(cuotas).toEqual([expect.objectContaining({ nombre: 'Junta Matos', fecha: `${mes}-20`, monto: 25_000 })]);
    await enviar(`/api/private/reactor/compromisos/${c.body.id}`, 'PATCH', { activo: 0 });
  });

  it('0.21 · el modo salida guarda el día en que empezó: hoy sigue activo', async () => {
    const t = (await estado()).etiquetas.find((x: any) => x.nombre === 'Benji');
    await enviar('/api/private/reactor/config', 'PATCH', { salida: t.id });
    expect((await estado()).salida).toBe(t.id);
    const { respaldo } = (await llamar('/api/private/reactor/respaldo')).body;
    expect(respaldo.config).toMatchObject({ salida: t.id, salida_fecha: hoy });
    await enviar('/api/private/reactor/config', 'PATCH', { salida: null });
    expect((await llamar('/api/private/reactor/respaldo')).body.respaldo.config.salida_fecha).toBeUndefined();
  });

  it('el respaldo completo se restaura igual, muestra un resumen antes y guarda una copia de lo anterior', async () => {
    const antes = await estado();
    const { respaldo } = (await llamar('/api/private/reactor/respaldo')).body;
    expect(respaldo).toMatchObject({ esquema: 'stark-reactor', version: 1, moneda: 'PEN' });
    // Un cambio después del respaldo…
    await enviar('/api/private/reactor/movimientos', 'POST', { cliente_id: uid(), fecha: hoy, tipo: 'gasto', monto: 99_00, cuenta_id: ids.Efectivo, categoria_id: ids.Alimentos });
    expect((await enviar('/api/private/reactor/respaldo/restaurar', 'POST', { respaldo: { esquema: 'otro' } })).status).toBe(400);
    expect((await enviar('/api/private/reactor/respaldo/restaurar', 'POST', { respaldo: { ...respaldo, version: 9 } })).status).toBe(400);
    const vista = await enviar('/api/private/reactor/respaldo/restaurar', 'POST', { respaldo });
    // 0.21 y 0.23 suman las deudas con mamá y Miluska (archivadas) y cuatro pagos fijos de prueba (ya terminados).
    expect(vista.body.vista).toMatchObject({ cuentas: 7, categorias: 4, compromisos: 6, por_cobrar: 2, etiquetas: 1 });
    expect(vista.body.restaurado).toBeUndefined();
    const hecho = await enviar('/api/private/reactor/respaldo/restaurar', 'POST', { respaldo, confirmar: true });
    expect(hecho.body.restaurado).toBe(true);
    const despues = await estado();
    expect(despues.resumen.disponible).toBe(antes.resumen.disponible);
    expect(despues.cuentas.map((c: any) => c.saldo)).toEqual(antes.cuentas.map((c: any) => c.saldo));
    // Lo nuevo de 0.21 también vuelve igual: la fecha meta de la deuda y la fecha aproximada de un pago fijo.
    expect(despues.cuentas.map((c: any) => c.fecha_meta ?? null)).toEqual(antes.cuentas.map((c: any) => c.fecha_meta ?? null));
    expect(despues.cuentas.map((c: any) => c.fecha_inicio ?? null)).toEqual(antes.cuentas.map((c: any) => c.fecha_inicio ?? null));
    expect(despues.compromisos.map((c: any) => c.flexible)).toEqual(antes.compromisos.map((c: any) => c.flexible));
    const copia = await llamar('/api/private/reactor/respaldo/copia');
    expect(copia.body.respaldo.movimientos.length).toBe(respaldo.movimientos.length + 1);
  });
});
