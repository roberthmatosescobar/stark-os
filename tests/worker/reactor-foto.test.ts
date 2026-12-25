// REACTOR · pagos desde una foto por Telegram (0.44). Cifras y nombres de prueba (sintéticos).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
// @ts-expect-error módulo JS de pruebas
import { startServer, TEST_TELEGRAM_CHAT, TEST_TELEGRAM_TOKEN } from '../server.mjs';
import { extraerJson, fechaISO, interpretarLectura, medioDe, montoACentimos } from '../../worker/reactor-foto-lectura';

describe('lectura del comprobante (funciones puras)', () => {
  it('convierte montos en soles a céntimos sin adivinar', () => {
    expect(montoACentimos('S/ 25.50')).toBe(2550);
    expect(montoACentimos('S/1,234.50')).toBe(123450);
    expect(montoACentimos('1.234,50')).toBe(123450);
    expect(montoACentimos('25')).toBe(2500);
    expect(montoACentimos('1,500')).toBe(150000);
    expect(montoACentimos('12,5')).toBe(1250);
    expect(montoACentimos(42.9)).toBe(4290);
    expect(montoACentimos('')).toBeNull();
    expect(montoACentimos('0')).toBeNull();
    expect(montoACentimos('1.2345')).toBeNull();
    expect(montoACentimos('200000')).toBeNull(); // más de S/ 100 000
  });
  it('lee fechas en orden peruano y rechaza las futuras o sin año', () => {
    const hoy = '2026-12-25';
    expect(fechaISO('24/12/2026', hoy)).toBe('2026-12-24');
    expect(fechaISO('2026-12-20', hoy)).toBe('2026-12-20');
    expect(fechaISO('24 dic. 2026', hoy)).toBe('2026-12-24');
    expect(fechaISO('3 de diciembre de 2026 - 10:15 a.m.', hoy)).toBe('2026-12-03');
    expect(fechaISO('26/12/2026', hoy)).toBeNull();
    expect(fechaISO('24 dic.', hoy)).toBeNull();
    expect(fechaISO('31/02/2026', hoy)).toBeNull();
  });
  it('reconoce el medio y extrae el JSON aunque venga con texto alrededor', () => {
    expect(medioDe('Yape')).toBe('yape');
    expect(medioDe('PLIN')).toBe('plin');
    expect(medioDe('Transferencia interbancaria')).toBe('transferencia');
    expect(medioDe('')).toBeNull();
    expect(extraerJson('Aquí está: {"monto":"10"} listo')).toEqual({ monto: '10' });
    expect(extraerJson('sin json')).toBeNull();
  });
  it('deja vacío lo que no se lee y no convierte dólares', () => {
    const l = interpretarLectura('{"es_comprobante":true,"monto":"25.00","moneda":"USD","fecha":"","contraparte":"Tienda Prueba","medio":"tarjeta de crédito","sentido":"pago","operacion":"00123"}', '2026-12-25');
    expect(l).toMatchObject({ comprobante: true, monto: null, moneda: 'USD', fecha: null, contraparte: 'Tienda Prueba', medio: 'credito', tipo: 'gasto', operacion: '00123' });
    expect(interpretarLectura('no pude', '2026-12-25')).toMatchObject({ monto: null, fecha: null, tipo: null });
  });
});

let server: any;
let cookie = '';
const clave = createHash('sha256').update(`stark-os:telegram:${TEST_TELEGRAM_TOKEN}`).digest('base64url');
const webhook = (update: unknown) =>
  fetch(`${server.url}/api/telegram`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': clave },
    body: JSON.stringify(update),
  }).then((r) => r.status);
const chat = { id: Number(TEST_TELEGRAM_CHAT), type: 'private' };
const foto = (n: number) => ({ update_id: n, message: { message_id: n, chat, photo: [{ file_id: `f-${n}-s`, file_size: 2 }, { file_id: `f-${n}-l`, file_size: 4 }] } });
const texto = (n: number, t: string) => ({ update_id: n, message: { message_id: n, chat, text: t } });
const toque = (n: number, data: string) => ({ update_id: n, callback_query: { id: `cb-${n}`, from: { id: chat.id }, data, message: { message_id: 900, chat } } });
const llamar = (path: string, init: RequestInit = {}) =>
  fetch(server.url + path, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie } }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => null)) as any }));

const tg = () => server.ediciones.telegram as { metodo: string; cuerpo: any }[];
/** La última ficha dibujada (mensaje nuevo o edición) con botones. */
const ficha = () => [...tg()].reverse().find((t) => t.cuerpo?.reply_markup?.inline_keyboard)!.cuerpo;
const botonCon = (txt: string) => ficha().reply_markup.inline_keyboard.flat().find((b: any) => b.text.includes(txt))?.callback_data as string;
const borrador = () => server.sql("SELECT id, estado, esperando, movimiento_id FROM reactor_foto ORDER BY creado DESC LIMIT 1")[0];

beforeAll(async () => {
  server = await startServer(8893);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('bot de pagos con foto', () => {
  it('sin REACTOR configurado pide configurarlo y no llama al modelo', async () => {
    expect(await webhook(foto(1))).toBe(200);
    expect(tg().at(-1)!.cuerpo.text).toContain('Primero configura REACTOR');
    expect(server.ediciones.vision).toHaveLength(0);
  });

  it('lee la foto, pide lo que falta y guarda solo tras confirmar, una sola vez', async () => {
    const r = await llamar('/api/private/reactor/configurar', {
      method: 'POST',
      body: JSON.stringify({
        cuentas: [
          { nombre: 'Banco Prueba', tipo: 'banco', saldo_inicial: 100_000 },
          { nombre: 'Efectivo', tipo: 'efectivo', saldo_inicial: 20_000 },
        ],
        categorias: [{ nombre: 'Alimentos', limite_mes: 40_000 }, { nombre: 'Pasajes' }],
      }),
    });
    expect(r.status).toBe(201);
    server.ediciones.visionTexto = 'Listo: {"es_comprobante":true,"monto":"S/ 38.90","moneda":"PEN","fecha":"","contraparte":"Bodega Ejemplo","medio":"Yape","sentido":"pago","operacion":"A0001"}';
    expect(await webhook(foto(2))).toBe(200);
    // Descargó la foto más grande y la mandó al modelo; la foto no queda guardada en la base.
    expect(tg().some((t) => t.metodo === 'getFile' && t.cuerpo.file_id === 'f-2-l')).toBe(true);
    expect(server.ediciones.vision).toHaveLength(1);
    const f0 = ficha();
    expect(f0.text).toContain('S/ 38.90');
    expect(f0.text).toContain('A Bodega Ejemplo');
    expect(f0.text).toContain('fecha sin leer');
    expect(f0.text).toMatch(/Falta la fecha, la cuenta y la categoría/);

    // Guardar antes de completar: no registra nada.
    await webhook(toque(3, botonCon('Guardar')));
    expect((await llamar('/api/private/reactor')).body.movimientos ?? []).toHaveLength(0);

    await webhook(toque(4, botonCon('Banco Prueba')));
    await webhook(toque(5, botonCon('Alimentos')));
    await webhook(toque(6, botonCon('Fecha')));
    expect(borrador().esperando).toBe('fecha');
    await webhook(texto(7, '31/12/2099')); // futura: se rechaza
    expect(tg().at(-1)!.cuerpo.text).toContain('No entendí la fecha');
    await webhook(texto(8, 'ayer'));
    expect(borrador().esperando).toBeNull();
    expect(ficha().text).toContain('Todo listo');

    await webhook(toque(9, botonCon('Guardar')));
    const b = borrador();
    expect(b.estado).toBe('guardado');
    const movs = server.sql("SELECT tipo, monto, concepto, medio, origen, cliente_id FROM reactor_movimiento WHERE origen = 'foto'");
    expect(movs).toEqual([{ tipo: 'gasto', monto: 3890, concepto: 'A Bodega Ejemplo', medio: 'yape', origen: 'foto', cliente_id: `foto-${b.id}` }]);
    // Un toque repetido no duplica el movimiento.
    await webhook(toque(10, `r:s:${b.id}`));
    expect(server.sql("SELECT COUNT(*) AS n FROM reactor_movimiento WHERE origen = 'foto'")[0].n).toBe(1);
    expect(server.sql('SELECT * FROM reactor_foto')[0].datos).not.toContain('base64');
  });

  it('avisa si el número de operación ya se guardó y permite descartar', async () => {
    expect(await webhook(foto(11))).toBe(200);
    expect(ficha().text).toContain('mismo número de operación');
    await webhook(toque(12, botonCon('Descartar')));
    expect(borrador().estado).toBe('descartado');
    expect(server.sql("SELECT COUNT(*) AS n FROM reactor_movimiento WHERE origen = 'foto'")[0].n).toBe(1);
  });

  it('un comprobante en dólares no se convierte y se pide el monto en soles', async () => {
    server.ediciones.visionTexto = '{"es_comprobante":true,"monto":"10.00","moneda":"USD","fecha":"20/12/2026","contraparte":"","medio":"","sentido":"","operacion":""}';
    await webhook(foto(13));
    const f = ficha();
    expect(f.text).toContain('monto sin leer');
    expect(f.text).toContain('REACTOR registra en soles');
    await webhook(toque(14, botonCon('Monto')));
    await webhook(texto(15, '37,40'));
    expect(ficha().text).toContain('S/ 37.40');
  });

  it('si se agota la lectura gratuita lo dice y no crea borrador', async () => {
    const antes = server.sql('SELECT COUNT(*) AS n FROM reactor_foto')[0].n;
    server.ediciones.visionModo = 'cuota';
    await webhook(foto(16));
    expect(tg().at(-1)!.cuerpo.text).toContain('Se agotó la lectura gratuita');
    expect(server.sql('SELECT COUNT(*) AS n FROM reactor_foto')[0].n).toBe(antes);
    server.ediciones.visionModo = 'ok';
  });
});
