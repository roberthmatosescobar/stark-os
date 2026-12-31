// ARGOS 0.36 · Cobranza con evidencia. Datos 100 % sintéticos (clientes, montos, cuentas y constancias inventados).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
// @ts-expect-error módulo JS de pruebas
import { startServer, TEST_ARGOS_MAIL_TOKEN, TEST_ARGOS_BOT_TOKEN, TEST_ARGOS_CHAT } from '../server.mjs';
import { centimos, estadoCobro, leerAviso, leerConstancia, leerFactura, montosDeAviso, referencias, type FacturaParaCobro } from '../../worker/argos-cobranza';

const PROPIO = '20000000009';
// Así sale el texto de la representación impresa de SUNAT (con datos inventados).
const factura = (ruc = PROPIO, num = '313') => `CORPORACION SINTETICA S.A.C.
FACTURA ELECTRONICA
RUC: ${ruc}
E001-${num}
Fecha de Emisión : 20/10/2026 Forma de pago: Crédito
Señor(es) : EMPRESA SINTETICA S.A.C.
RUC : 20111111111
Tipo de Moneda : SOLES
Observación : LA FACTURA SE ENCUENTRA AFECTA A UNA DETRACCION DEL 12%
1.00 UNIDAD 1 AUSPICIO EVENTO SINTETICO 25000.00
Sub Total Ventas : S/ 25,000.00
IGV : S/ 4,500.00
Importe Total : S/ 29,500.00
Información de la detracción
Nro. Cta. Banco de la Nación: 00000000000 Porcentaje de detracción: 12.00 Monto detracción: S/ 3540.00
Información del crédito
Monto neto pendiente de pago : S/ 25,960.00
Total de Cuotas : 1
Nº Cuota Fec. Venc. Monto
1 04/11/2026 25,960.00`;
const constancia = (ruc = PROPIO, monto = '3,540.00') => `CONSTANCIA DE DEPOSITO
Sistema de Pago de Obligaciones Tributarias
Número de Constancia: 900000001
Fecha y hora de pago: 28/10/2026 10:15
Proveedor: ${ruc} CORPORACION SINTETICA S.A.C.
Adquiriente: 20111111111 EMPRESA SINTETICA S.A.C.
Tipo de comprobante: 01 Factura
Serie: E001 Número: 00000313
Monto del depósito: S/ ${monto}`;

describe('Lectura de documentos (puro)', () => {
  it('montos, referencias y fechas', () => {
    expect([centimos('25,960.00'), centimos('3540.00'), centimos('25.960,00'), centimos('abc')]).toEqual([2596000, 354000, 2596000, null]);
    expect(referencias('Pago de F/ E001-00000313 y 01-E001-314; RUC 20111111111')).toEqual([
      { serie: 'E001', numero: 313 },
      { serie: 'E001', numero: 314 },
    ]);
  });
  it('factura: forma de pago, vencimiento (última cuota), detracción y neto; solo si la emite CAENE', () => {
    expect(leerFactura(factura(), [PROPIO])).toEqual({ clase: 'factura', ruc_emisor: PROPIO, serie: 'E001', numero: 313, forma_pago: 'credito', vencimiento: '2026-11-04', detraccion_c: 354000, neto_c: 2596000 });
    expect(leerFactura(factura('20999999999'), [PROPIO])).toBeNull();
    expect(leerAviso(factura())).toBeNull(); // la factura dice «pago», pero no es un aviso de pago
    expect(leerConstancia(factura(), [PROPIO])).toBeNull(); // dice «detracción», pero es la factura
  });
  it('constancia de detracción: comprobante, monto, fecha y número; sin el RUC de CAENE no sirve', () => {
    expect(leerConstancia(constancia(), [PROPIO])).toEqual({ clase: 'detraccion', serie: 'E001', numero: 313, ruc_proveedor: PROPIO, monto_c: 354000, fecha: '2026-10-28', constancia: '900000001' });
    expect(leerConstancia(constancia('20999999999'), [PROPIO])).toBeNull();
  });
  it('aviso de pago: pagado vs programado; sin factura citada no hay aviso', () => {
    const a = leerAviso('Estimados, se ha realizado el pago de la factura E001-313 por S/ 25,960.00. Número de operación: 123456')!;
    expect(a).toMatchObject({ programado: false, refs: [{ serie: 'E001', numero: 313 }], operacion: '123456' });
    expect(leerAviso('Le informamos la programación de pago de la factura E001-313 para el 15/11/2026')!.programado).toBe(true);
    expect(leerAviso('Se ha realizado el pago, gracias')).toBeNull();
    expect(leerAviso('Adjunto la factura E001-313')).toBeNull();
  });
  it('conformidad de una factura negociable (FNE): pago programado con su fecha', () => {
    const t = 'RE: CONFIRMACION DE FNE | GIRADOR: EMPRESA DEMO S.A.C. 20999999991\nEstimados, en atención a lo solicitado, les informo que se ha otorgado conformidad a la(s) factura(s) indicada(s).\nSOCIEDAD PROVEEDOR RUC NRO. DOCUMENTO MONEDA Monto FECHA DE PAGO CONFORME BENEFICIARIO\nCLIENTE DEMO EMPRESA DEMO S.A.C. 20999999991 01-E001-00000323 PEN 18,691.00 07.01.2027 SI BANCO DEMO';
    expect(leerAviso(t)).toMatchObject({ programado: true, refs: [{ serie: 'E001', numero: 323 }], fecha: '2027-01-07' });
  });
});

describe('Estado de cobro (puro)', () => {
  const f: FacturaParaCobro = { id: 'CC-E001-313', moneda: 'PEN', total_c: 2950000, notas_c: 0, detraccion_c: 354000, neto_c: 2596000, forma_pago: 'credito', vencimiento: '2026-11-04', fecha: '2026-10-20' };
  const ev = (o: Partial<Parameters<typeof estadoCobro>[1][number]>) => ({ tipo: 'pago' as const, monto_c: null, moneda: 'PEN', confianza: 'alta' as const, estado: 'detectado' as const, fecha: null, ...o });
  it('sin evidencia: por vencer o vencida (nunca «pagada» por estar emitida)', () => {
    expect(estadoCobro(f, [], '2026-11-01')).toMatchObject({ estado: 'por_vencer', falta_c: 2950000 });
    expect(estadoCobro(f, [], '2026-12-24')).toMatchObject({ estado: 'vencida', dias: 50 });
    expect(estadoCobro({ ...f, vencimiento: null, forma_pago: null }, [], '2026-12-24').estado).toBe('sin_evidencia');
  });
  it('detracción + neto = cobrada; solo detracción = parcial; dudosa = por confirmar; descartada no cuenta', () => {
    const det = ev({ tipo: 'detraccion', monto_c: 354000 });
    expect(estadoCobro(f, [det], '2026-12-24')).toMatchObject({ estado: 'parcial', cobrado_c: 354000, falta_c: 2596000 });
    expect(estadoCobro(f, [det, ev({ monto_c: 2596000 })], '2026-12-24')).toMatchObject({ estado: 'cobrada', falta_c: 0 });
    expect(estadoCobro(f, [ev({ confianza: 'media' })], '2026-12-24').estado).toBe('por_confirmar');
    expect(estadoCobro(f, [ev({ monto_c: 2950000, estado: 'descartado' })], '2026-12-24').estado).toBe('vencida');
    expect(estadoCobro(f, [ev({ tipo: 'programado', confianza: 'media' })], '2026-12-24').estado).toBe('programada');
    expect(estadoCobro({ ...f, notas_c: 2950000 }, [], '2026-12-24').estado).toBe('anulada');
  });
  it('factura en dólares: la detracción (en soles) cubre total − neto; un pago en otra moneda no se suma', () => {
    const usd = { ...f, moneda: 'USD' as const, total_c: 100000, neto_c: 88000, detraccion_c: 41652 };
    expect(estadoCobro(usd, [ev({ tipo: 'detraccion', monto_c: 41652 }), ev({ monto_c: 88000, moneda: 'USD' })], '2026-12-24').estado).toBe('cobrada');
    expect(estadoCobro(usd, [ev({ monto_c: 88000, moneda: 'PEN' })], '2026-12-24').cobrado_c).toBe(0);
  });
  it('montos de un aviso: solo si calzan con lo que debe la factura', () => {
    const a = leerAviso('Pago realizado: factura E001-313 S/ 25,960.00')!;
    expect(montosDeAviso(a, [f]).get(f.id)).toBe(2596000);
    const b = leerAviso('Pago realizado: factura E001-313 S/ 1,000.00')!;
    expect(montosDeAviso(b, [f]).get(f.id)).toBeNull();
  });
});

// —— API (base sintética) ——
let server: any;
let cookie = '';
const priv = (ruta: string, init: RequestInit = {}) =>
  fetch(server.url + ruta, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie, ...(init.headers ?? {}) } }).then(async (r) => ({ status: r.status, body: (await r.json()) as any }));
const mail = (ruta: string, cuerpo: unknown) =>
  fetch(server.url + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TEST_ARGOS_MAIL_TOKEN}` }, body: JSON.stringify(cuerpo) }).then((r) => r.json() as any);
const subir = async (contenido: string, nombre: string) => {
  const b = new TextEncoder().encode(`%PDF-1.4 ${contenido} %%EOF`);
  const sha = createHash('sha256').update(b).digest('hex');
  await fetch(`${server.url}/api/private/argos/archivo/${sha}`, { method: 'PUT', body: b, headers: { 'Content-Type': 'application/pdf', 'X-Nombre': nombre, Origin: server.url, Cookie: cookie } });
  return sha;
};
// RUC real de Corporación CAENE (público, ya está en el código); el cliente y los montos son inventados.
const CC = '20607075272';

beforeAll(async () => {
  server = await startServer(8876);
  cookie = server.crearSesion();
  const fila = (documento: string, total: string, igv: string, fecha: string, empresa = 'CC') => ({ empresa, documento, tipo: 'FE', fecha, ruc: '20111111111', cliente: 'Empresa Sintética S.A.C.', grupo: 'GS', clase: 'organizacion', moneda: 'PEN', total, igv });
  await priv('/api/private/argos/importar', {
    method: 'POST',
    body: JSON.stringify({ filas: [fila('CC-E001-313', '29500', '4500', '2026-10-20'), fila('CC-E001-314', '11800', '1800', '2026-11-02'), fila('CEE-E001-313', '5900', '900', '2026-10-01', 'CEE')] }),
  });
  await priv('/api/private/argos/expediente', { method: 'POST', body: JSON.stringify({ grupo: 'GS', contactos: [{ id: 'gs-1', nombre: 'Pagos Sintética', correo: 'pagos@sintetica.test', fuente: 'Prueba' }] }) });
}, 120_000);
afterAll(() => server?.stop());

describe('Cobranza (API)', () => {
  it('lee la factura, la constancia y el aviso, y la factura pasa de vencida a parcial y a cobrada', async () => {
    const sf = await subir('factura 313', 'CC-E001-313.pdf');
    expect((await priv('/api/private/argos/textos/pendientes')).body.total).toBe(1);
    const r = await priv('/api/private/argos/textos', { method: 'POST', body: JSON.stringify({ items: [{ sha: sf, texto: factura(CC) }] }) });
    expect(r.body.detalle).toEqual([{ sha: sf, clase: 'factura', cambios: 1 }]);
    expect((await priv('/api/private/argos/textos/pendientes')).body.total).toBe(0);
    let c = (await priv('/api/private/argos/org/GS')).body.comprobantes.find((x: any) => x.id === 'CC-E001-313').cobro;
    expect(c).toMatchObject({ estado: 'vencida', detraccion: 3540, forma_pago: 'credito', vence: '2026-11-04', evidencias: [] });

    // La constancia llega por correo (de la empresa) como PDF.
    const sc = await subir('constancia 313', 'Constancia detraccion.pdf');
    await mail('/api/argos-mail/mensaje', { buzon: 'socio.uno@caene.org.pe', carpeta: 'INBOX', uid: 501, message_id: '<d1@sintetica.test>', direccion: 'entrante', fecha: '2026-10-28T16:00:00Z', de_correo: 'pagos@sintetica.test', asunto: 'Constancia de detracción', etiquetas: ['pago'], adjuntos: [{ nombre: 'Constancia detraccion.pdf', bytes: 30, sha: sc }] });
    await mail('/api/argos-mail/texto', { items: [{ sha: sc, texto: constancia(CC) }] });
    c = (await priv('/api/private/argos/org/GS')).body.comprobantes.find((x: any) => x.id === 'CC-E001-313').cobro;
    expect(c).toMatchObject({ estado: 'parcial', cobrado: 3540, falta: 25960 });
    expect(c.evidencias[0]).toMatchObject({ tipo: 'detraccion', monto: 3540, referencia: '900000001', confianza: 'alta', archivo_sha: sc });
    expect(c.evidencias[0].fuente).toContain('Constancia de detracción (Constancia detraccion.pdf, 28/10/2026)');

    // Aviso de pago en el cuerpo del correo: el neto calza y la factura queda cobrada.
    await mail('/api/argos-mail/mensaje', { buzon: 'socio.uno@caene.org.pe', carpeta: 'INBOX', uid: 502, message_id: '<p1@sintetica.test>', direccion: 'entrante', fecha: '2026-11-05T15:00:00Z', de_correo: 'pagos@sintetica.test', asunto: 'Aviso de pago', etiquetas: ['pago'], cuerpo: 'Se ha realizado el pago de la factura E001-313 por S/ 25,960.00. Número de operación: 777001' });
    c = (await priv('/api/private/argos/org/GS')).body.comprobantes.find((x: any) => x.id === 'CC-E001-313').cobro;
    expect(c).toMatchObject({ estado: 'cobrada', falta: 0 });
    // La CEE-E001-313 (misma serie y número en otra empresa de CAENE) no se tocó.
    expect((await priv('/api/private/argos/org/GS')).body.comprobantes.find((x: any) => x.id === 'CEE-E001-313').cobro.evidencias).toEqual([]);
  });

  it('la laptop ve los PDF sin texto, los baja con su token y los completa', async () => {
    const sp = await subir('factura 314', 'CC-E001-314.pdf');
    const p = await mail('/api/argos-mail/pdf-pendientes', { limite: 10 });
    expect(p.pendientes.map((x: any) => x.sha)).toContain(sp);
    expect((await fetch(`${server.url}/api/argos-mail/pdf-pendientes`, { method: 'POST' })).status).toBe(401);
    const r = await fetch(`${server.url}/api/argos-mail/archivo/${sp}/parte/0`, { headers: { Authorization: `Bearer ${TEST_ARGOS_MAIL_TOKEN}` } });
    expect(r.status).toBe(200);
    expect(new TextDecoder().decode(await r.arrayBuffer())).toContain('factura 314');
    await mail('/api/argos-mail/texto', { items: [{ sha: sp, texto: 'texto leído en la laptop' }] });
    expect((await mail('/api/argos-mail/pdf-pendientes', { limite: 10 })).pendientes.map((x: any) => x.sha)).not.toContain(sp);
  });
  it('un aviso sin monto que calce queda por confirmar; tú confirmas con monto, descartas o registras con nota', async () => {
    await mail('/api/argos-mail/mensaje', { buzon: 'socio.uno@caene.org.pe', carpeta: 'INBOX', uid: 503, message_id: '<p2@sintetica.test>', direccion: 'entrante', fecha: '2026-12-01T15:00:00Z', de_correo: 'pagos@sintetica.test', asunto: 'Pago realizado', etiquetas: ['pago'], cuerpo: 'Hemos pagado la factura E001-314.' });
    let s = (await priv('/api/private/argos/cobranza?anio=2026')).body;
    expect(s.por_confirmar.map((x: any) => x.comprobante_id)).toEqual(['CC-E001-314']);
    const id = s.por_confirmar[0].id;
    expect((await priv('/api/private/argos/cobro', { method: 'POST', body: JSON.stringify({ accion: 'confirmar', id }) })).status).toBe(400); // sin monto no se confirma
    expect((await priv('/api/private/argos/cobro', { method: 'POST', body: JSON.stringify({ accion: 'confirmar', id, monto: 11800 }) })).body.ok).toBe(true);
    s = (await priv('/api/private/argos/cobranza?anio=2026')).body;
    expect(s.facturas).toMatchObject({ cobrada: 2, sin_evidencia: 1 });
    expect(s.totales).toMatchObject({ facturado: 47200, cobrado: 41300 });
    // Registrar sin nota no vale; con nota, sí.
    expect((await priv('/api/private/argos/cobro', { method: 'POST', body: JSON.stringify({ accion: 'registrar', comprobante_id: 'CEE-E001-313', monto: 5900 }) })).status).toBe(400);
    expect((await priv('/api/private/argos/cobro', { method: 'POST', body: JSON.stringify({ accion: 'registrar', comprobante_id: 'CEE-E001-313', monto: 5900, fecha: '2026-10-15', nota: 'estado de cuenta, abono del 15/10' }) })).body.ok).toBe(true);
    const f = (await priv('/api/private/argos/org/GS')).body.comprobantes.find((x: any) => x.id === 'CEE-E001-313').cobro;
    expect(f.estado).toBe('cobrada');
    expect(f.evidencias[0].fuente).toMatch(/^Registrado por ti el \d\d\/\d\d\/\d{4}: estado de cuenta, abono del 15\/10$/);
  });

  it('el bot responde /cobranza con lo vencido por empresa, sin llamar «deuda» a lo que no tiene evidencia', async () => {
    const clave = createHash('sha256').update(`stark-os:argos-telegram:${TEST_ARGOS_BOT_TOKEN}`).digest('base64url');
    const antes = server.ediciones.telegram.length;
    await fetch(server.url + '/api/argos-telegram', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': clave },
      body: JSON.stringify({ message: { chat: { id: Number(TEST_ARGOS_CHAT) }, text: '/cobranza' } }),
    });
    const m = server.ediciones.telegram.slice(antes).find((x: any) => x.url.includes(TEST_ARGOS_BOT_TOKEN))?.cuerpo;
    expect(m.text).toMatch(/<b>Cobranza \d{4}<\/b>/);
    expect(m.text).toContain('cobrado con evidencia');
    expect(m.text).toContain('«sin evidencia» no quiere decir que no se pagó');
    expect(m.reply_markup.inline_keyboard[0][0].text).toBe('Abrir cobranza');
  });
});
