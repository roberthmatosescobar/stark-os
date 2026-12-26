// REACTOR · pagos desde una foto por Telegram (0.44). Cifras y nombres de prueba (sintéticos).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
// @ts-expect-error módulo JS de pruebas
import { startServer, TEST_REACTOR_BOT_TOKEN, TEST_TELEGRAM_CHAT, TEST_TELEGRAM_TOKEN } from '../server.mjs';
import { categoriaPorNota } from '../../worker/reactor-foto';
import { montoSospechoso, extraerJson, fechaISO, interpretarLectura, medioDe, montoACentimos } from '../../worker/reactor-foto-lectura';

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
  it('elige la categoría por lo escrito junto a la foto, sin adivinar', () => {
    const cats = [{ id: 'c1', nombre: 'Alimentos' }, { id: 'c2', nombre: 'Pasajes' }];
    const atajos = [{ nombre: 'Taxis', categoria_id: 'c2' }];
    expect(categoriaPorNota('pasaje al centro', cats, atajos)).toBe('c2');
    expect(categoriaPorNota('Taxi', cats, atajos)).toBe('c2');
    expect(categoriaPorNota('alimentos del día', cats, atajos)).toBe('c1');
    expect(categoriaPorNota('colectivo', cats, atajos)).toBeNull();
  });
  it('descarta un monto que en realidad es el celular, el código de seguridad o la operación', () => {
    const l = interpretarLectura('{"monto":"S/ 562","celular":"*** *** 562","codigo_seguridad":"341","operacion":"133341","fecha":"23 dic. 2026","sentido":"pago"}', '2026-12-25');
    expect(l.monto).toBeNull();
    expect(l.montoDudoso).toBe(true);
    expect(interpretarLectura('{"monto":"S/ 8","celular":"*** *** 562","codigo_seguridad":"341","operacion":"133341"}', '2026-12-25').monto).toBe(800);
    expect(montoSospechoso(34100, { codigo_seguridad: '3 4 1' })).toBe(true);
    expect(montoSospechoso(56250, { celular: '562' })).toBe(false); // con céntimos no se confunde
    expect(montoSospechoso(133300, { operacion: '1333410' })).toBe(true);
    expect(montoSospechoso(9110, { operacion: '00335678' })).toBe(false);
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
    expect(l).toMatchObject({ comprobante: true, monto: null, moneda: 'USD', fecha: null, contraparte: 'Tienda Prueba', medio: 'credito', tipo: 'gasto', operacion: '00123', detalle: null });
    // Un comprobante de servicio como el de la captura de Yape: «S/ 91.1».
    const y = interpretarLectura('{"es_comprobante":true,"monto":"S/ 91.1","moneda":"PEN","fecha":"25 dic. 2026","contraparte":"Empresa de Agua","medio":"Yape","sentido":"pago","operacion":"00000001","detalle":"Consumo de Agua"}', '2026-12-25');
    expect(y).toMatchObject({ monto: 9110, fecha: '2026-12-25', medio: 'yape', tipo: 'gasto', detalle: 'Consumo de Agua' });
    expect(interpretarLectura('no pude', '2026-12-25')).toMatchObject({ monto: null, fecha: null, tipo: null });
  });
});

let server: any;
let cookie = '';
const clave = createHash('sha256').update(`stark-os:reactor-telegram:${TEST_REACTOR_BOT_TOKEN}`).digest('base64url');
const claveArc = createHash('sha256').update(`stark-os:telegram:${TEST_TELEGRAM_TOKEN}`).digest('base64url');
const webhook = (update: unknown, ruta = '/api/reactor-telegram', secreto = clave) =>
  fetch(`${server.url}${ruta}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secreto },
    body: JSON.stringify(update),
  }).then((r) => r.status);
const chat = { id: Number(TEST_TELEGRAM_CHAT), type: 'private' };
const foto = (n: number, caption?: string) => ({ update_id: n, message: { message_id: n, chat, ...(caption ? { caption } : {}), photo: [{ file_id: `f-${n}-s`, file_size: 2 }, { file_id: `f-${n}-l`, file_size: 4 }] } });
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
  it('es un bot propio: exige su clave, y el bot de ARC no registra fotos', async () => {
    expect(await webhook(foto(90), '/api/reactor-telegram', claveArc)).toBe(401);
    const antes = tg().length;
    expect(await webhook(foto(91), '/api/telegram', claveArc)).toBe(200);
    const nuevos = tg().slice(antes);
    expect(nuevos).toHaveLength(1);
    expect(nuevos[0].cuerpo.text).toContain('bot de REACTOR');
    expect((nuevos[0] as any).url).toContain(TEST_TELEGRAM_TOKEN);
    expect(server.ediciones.vision).toHaveLength(0);
  });

  it('sin REACTOR configurado pide configurarlo y no llama al modelo', async () => {
    expect(await webhook(foto(1))).toBe(200);
    expect(tg().at(-1)!.cuerpo.text).toContain('Primero configura REACTOR');
    expect(server.ediciones.vision).toHaveLength(0);
  });

  it('lee la foto, pide lo que falta y guarda solo tras confirmar, una sola vez', async () => {
    const antesBot = tg().length;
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
    server.ediciones.visionTexto = 'Listo: {"es_comprobante":true,"monto":"S/ 38.9","moneda":"PEN","fecha":"","contraparte":"Agua Ejemplo","medio":"Yape","sentido":"pago","operacion":"A0001","detalle":"Consumo de Agua"}';
    expect(await webhook(foto(2))).toBe(200);
    // Descargó la foto más grande y la mandó al modelo; la foto no queda guardada en la base.
    expect(tg().some((t) => t.metodo === 'getFile' && t.cuerpo.file_id === 'f-2-l')).toBe(true);
    expect(server.ediciones.vision).toHaveLength(1);
    const f0 = ficha();
    expect(f0.text).toContain('S/ 38.90');
    expect(f0.text).toContain('Agua Ejemplo · Consumo de Agua');
    // Todo lo envía el bot de REACTOR, nunca el de ARC.
    expect(tg().slice(antesBot).every((t: any) => t.url.includes(TEST_REACTOR_BOT_TOKEN))).toBe(true);
    expect(f0.text).toContain('fecha sin leer');
    expect(f0.text).toMatch(/Falta la fecha y la categoría/);
    expect(f0.text).toContain('Cuenta: Banco Prueba'); // como en la app: la primera cuenta para gastar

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
    await webhook(toque(81, botonCon('Concepto')));
    expect(tg().at(-1)!.cuerpo.text).toContain('Ahora dice: «Agua Ejemplo · Consumo de Agua»');
    await webhook(texto(82, '+ recibo de noviembre'));
    expect(borrador().esperando).toBeNull();
    expect(ficha().text).toContain('Todo listo');

    await webhook(toque(9, botonCon('Guardar')));
    const b = borrador();
    expect(b.estado).toBe('guardado');
    const movs = server.sql("SELECT tipo, monto, concepto, medio, origen, cliente_id FROM reactor_movimiento WHERE origen = 'foto'");
    expect(movs).toEqual([{ tipo: 'gasto', monto: 3890, concepto: 'Agua Ejemplo · Consumo de Agua · recibo de noviembre', medio: 'yape', origen: 'foto', cliente_id: `foto-${b.id}` }]);
    // Un toque repetido no duplica el movimiento.
    await webhook(toque(10, `r:s:${b.id}`));
    expect(server.sql("SELECT COUNT(*) AS n FROM reactor_movimiento WHERE origen = 'foto'")[0].n).toBe(1);
    expect(server.sql('SELECT * FROM reactor_foto')[0].datos).not.toContain('base64');
    // Escribir al bot sin un borrador pendiente muestra la ayuda.
    await webhook(texto(83, 'hola'));
    expect(tg().at(-1)!.cuerpo.text).toContain('Soy el bot de REACTOR');
  });

  it('avisa si el número de operación ya se guardó, propone la cuenta y categoría de la última vez y permite descartar', async () => {
    expect(await webhook(foto(11))).toBe(200);
    const f = ficha();
    expect(f.text).toContain('mismo número de operación');
    expect(f.text).toContain('Cuenta: Banco Prueba');
    expect(f.text).toContain('Categoría: Alimentos');
    expect(f.text).toContain('último pago a la misma contraparte');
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

  it('ficha rápida: lo escrito junto a la foto es el concepto, un toque guarda y se recuerda la próxima vez', async () => {
    server.ediciones.visionTexto = '{"es_comprobante":true,"monto":"S/ 8","moneda":"PEN","fecha":"23 dic. 2026","contraparte":"Persona Ejemplo","medio":"Yape","sentido":"pago","operacion":"B0001","detalle":""}';
    await webhook(foto(20, 'pasaje'));
    let f = ficha();
    expect(f.text).toContain('S/ 8.00 · Yape · 23/12/2026');
    expect(f.text).toContain('Pasaje · Persona Ejemplo');
    expect(f.text).toContain('🗂 Pasajes');
    expect(f.text).toContain('Elegí la categoría por lo que escribiste');
    await webhook(toque(19, botonCon('Guardar en Pasajes')));
    expect(borrador().estado).toBe('guardado');
    expect(tg().at(-1)!.cuerpo.text).toContain('✅ Guardado en REACTOR');
    expect(botonCon('Deshacer')).toBeTruthy();
    server.ediciones.visionTexto = server.ediciones.visionTexto.replace('B0001', 'B0002').replace('Persona Ejemplo', 'Otra Persona');
    await webhook(foto(21, 'colectivo'));
    f = ficha();
    expect(f.text).toContain('Colectivo · Otra Persona');
    expect(f.text).toContain('¿en qué fue?');
    await webhook(toque(22, botonCon('⚡ Pasajes')));
    expect(borrador().estado).toBe('guardado');
    server.ediciones.visionTexto = server.ediciones.visionTexto.replace('B0002', 'B0003').replace('Otra Persona', 'Tercera Persona');
    await webhook(foto(25, 'Colectivo'));
    f = ficha();
    expect(f.text).toContain('🗂 Pasajes');
    expect(f.text).toContain('la última vez que escribiste');
    await webhook(toque(27, botonCon('🗑')));
    server.ediciones.visionTexto = server.ediciones.visionTexto.replace('B0003', 'B0004').replace('Tercera Persona', 'Cuarta Persona');
    await webhook(foto(26));
    expect(ficha().text).toContain('escribe junto a la foto para qué fue');
    await webhook(toque(28, botonCon('🗑')));
  });

  it('tus atajos de REACTOR guardan con un toque, y «Deshacer» borra el movimiento', async () => {
    const cat = server.sql("SELECT id FROM reactor_categoria WHERE nombre = 'Pasajes'")[0].id;
    server.sql(`INSERT INTO reactor_config (clave, valor) VALUES ('atajos', '[{"nombre":"Taxis","categoria_id":"${cat}"}]') ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor`);
    server.ediciones.visionTexto = '{"es_comprobante":true,"monto":"S/ 12","moneda":"PEN","fecha":"22 dic. 2026","contraparte":"Conductor Ejemplo","medio":"Yape","sentido":"pago","operacion":"T0001","detalle":""}';
    await webhook(foto(40));
    await webhook(toque(41, botonCon('⚡ Taxis')));
    const b = borrador();
    expect(b.estado).toBe('guardado');
    expect(server.sql(`SELECT concepto, categoria_id FROM reactor_movimiento WHERE cliente_id = 'foto-${b.id}'`)[0]).toEqual({ concepto: 'Taxis · Conductor Ejemplo', categoria_id: cat });
    await webhook(toque(42, `r:u:${b.id}`));
    expect(server.sql(`SELECT COUNT(*) AS n FROM reactor_movimiento WHERE cliente_id = 'foto-${b.id}'`)[0].n).toBe(0);
    expect(borrador().estado).toBe('descartado');
    expect(tg().at(-1)!.cuerpo.text).toContain('Deshecho');
    server.sql("DELETE FROM reactor_config WHERE clave = 'atajos'");
  });

  it('sugiere la categoría solo de tu lista, y pone la etiqueta que nombras', async () => {
    server.ediciones.visionTexto = '{"es_comprobante":true,"monto":"S/ 9.40","moneda":"PEN","fecha":"19 dic. 2026","contraparte":"Tienda de Embutidos","medio":"Yape","sentido":"pago","operacion":"C0001","detalle":"","categoria":"Alimentos"}';
    await webhook(foto(30));
    let f = ficha();
    expect(server.ediciones.vision.at(-1).prompt).toContain('"Alimentos", "Pasajes"');
    expect(f.text).toContain('🗂 Alimentos');
    expect(f.text).toContain('Categoría sugerida por el comprobante');
    await webhook(toque(36, botonCon('🗑')));
    server.ediciones.visionTexto = server.ediciones.visionTexto.replace('C0001', 'C0002').replace('"Alimentos"}', '"Salud"}');
    await webhook(foto(31));
    f = ficha();
    expect(f.text).toContain('¿en qué fue?');
    expect(f.text).not.toContain('sugerida');
    await webhook(toque(37, botonCon('🗑')));
    const eid = crypto.randomUUID();
    server.sql(`INSERT INTO reactor_etiqueta (id, nombre, archivada, creado) VALUES ('${eid}', 'Benji', 0, '2026-12-01T00:00:00Z')`);
    server.ediciones.visionTexto = server.ediciones.visionTexto.replace('C0002', 'C0003');
    await webhook(foto(32, 'almuerzo Benji'));
    f = ficha();
    expect(f.text).toContain('🏷 Benji');
    expect(botonCon('✓ 🏷 Benji')).toBeTruthy();
    await webhook(toque(35, botonCon('⚡ Alimentos')));
    expect(server.sql(`SELECT etiqueta_id FROM reactor_movimiento WHERE cliente_id = 'foto-${borrador().id}'`)[0].etiqueta_id).toBe(eid);
  });

  it('la ficha completa muestra todas tus categorías y cuentas, como la app', async () => {
    const ahora = '2026-12-01T00:00:00Z';
    const filas = Array.from({ length: 12 }, (_, k) => `('cat-extra-${k + 1}', 'Extra ${k + 1}', NULL, ${101 + k}, 0, '${ahora}')`).join(', ');
    server.sql(`INSERT INTO reactor_categoria (id, nombre, limite_mes, orden, archivada, creado) VALUES ${filas}`);
    server.ediciones.visionTexto = '{"es_comprobante":true,"monto":"S/ 3","moneda":"PEN","fecha":"","contraparte":"Persona Doce","medio":"Yape","sentido":"pago","operacion":"Z0001","detalle":""}';
    await webhook(foto(60));
    expect(botonCon('Extra 12')).toBeTruthy();
    expect(botonCon('Banco Prueba')).toBeTruthy();
    await webhook(toque(61, botonCon('🗑')));
    server.sql("DELETE FROM reactor_categoria WHERE id LIKE 'cat-extra-%'");
  });

  it('«¿Es la cuota de…?»: un pago fijo nombrado en el comprobante se propone marcado y queda pagado', async () => {
    const cat = server.sql("SELECT id FROM reactor_categoria WHERE nombre = 'Alimentos'")[0].id;
    server.sql(`INSERT INTO reactor_compromiso (id, nombre, monto, dias, desde, hasta, categoria_id, activo, creado) VALUES ('comp-luz', 'Luz Ejemplo', 4550, '[20]', '2026-12-20', '2026-12-20', '${cat}', 1, '2026-12-01T00:00:00Z')`);
    server.ediciones.visionTexto = '{"es_comprobante":true,"monto":"S/ 45.50","moneda":"PEN","fecha":"22 dic. 2026","contraparte":"Luz Ejemplo","medio":"Yape","sentido":"pago","operacion":"L0001","detalle":"Consumo de energía"}';
    await webhook(foto(70, 'recibo de luz'));
    const f = ficha();
    expect(f.text).toContain('Paga la cuota de Luz Ejemplo · 20 dic');
    expect(f.text).toContain('Recibo de luz · Luz Ejemplo'); // concepto corto: tu texto y a quién
    expect(f.text).not.toContain('Consumo de energía');
    await webhook(toque(71, botonCon('Guardar como cuota')));
    const id = borrador().id;
    expect(server.sql(`SELECT compromiso_id, periodo, categoria_id, monto FROM reactor_movimiento WHERE cliente_id = 'foto-${id}'`)[0]).toEqual({ compromiso_id: 'comp-luz', periodo: '2026-12-20', categoria_id: cat, monto: 4550 });
    expect(tg().at(-1)!.cuerpo.text).toContain('Cuota de Luz Ejemplo · 20 dic pagada');
    // Ya pagada: la siguiente foto no la vuelve a ofrecer.
    server.ediciones.visionTexto = server.ediciones.visionTexto.replace('L0001', 'L0002');
    await webhook(foto(72, 'recibo de luz'));
    expect(ficha().text).not.toContain('cuota');
    await webhook(toque(73, botonCon('🗑')));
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
