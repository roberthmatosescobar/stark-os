// ARGOS 0.34 · cálculo, importación idempotente, documentos y privacidad. Datos 100 % sintéticos (RUC y montos ficticios).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { aCentimos, alMismoCorte, calcular, deFila, movimientosCartera, soles, type Comprobante } from '../../worker/argos-calculo';
import { leerCsv } from '../../src/lib/argos';

// Casos de aceptación del paquete (03_PRUEBAS): A suma 3,001 entre dos emisores; B queda en 3,000 tras su NC.
const DEMO = `empresa,documento,tipo,fecha,ruc,cliente,grupo,clase,moneda,total,igv,referencia,archivo,sha256
CC,CC-E001-1,FE,2025-01-01,20000000001,"Demo A, S.A.",A,organizacion,PEN,2360,360,,,
CEE,CEE-E001-1,FE,2025-05-01,20000000001,"Demo A, S.A.",A,organizacion,PEN,1181.18,180.18,,,
CC,CC-E001-2,FE,2025-03-01,20000000002,Demo B,B,organizacion,PEN,4720,720,,,
CC,CC-NC-E001-1,NC,2026-01-01,20000000002,Demo B,B,organizacion,PEN,1180,180,CC-E001-2,,`;
const demo = () => leerCsv(DEMO).map((r) => deFila(r) as Comprobante);

describe('Cálculo de ARGOS', () => {
  it('lee el CSV con comillas y montos sin redondeos ocultos', () => {
    expect(leerCsv(DEMO)[0].cliente).toBe('Demo A, S.A.');
    expect(aCentimos('1181.18')).toBe(118118);
    expect(aCentimos('10.5')).toBe(1050);
    expect(aCentimos('1,000.00')).toBeNull();
    expect(aCentimos('-5')).toBeNull();
  });
  it('la NC se resta en el año de su factura; la cartera exige MÁS de S/ 3,000 (3,000 justos queda fuera)', () => {
    const r = calcular(demo());
    expect(r.incidencias).toEqual([]);
    expect(r.anios.map((a) => [a.anio, soles(a.eq_mc)])).toEqual([[2025, 6001]]);
    expect(r.cartera[2025]).toEqual(['A']);
    // Al 31/12/2025 la NC (2026) aún no existe: ambas en cartera.
    const c = calcular(demo(), '2025-12-31');
    expect(soles(c.total_mc)).toBe(7001);
    expect(c.cartera[2025].sort()).toEqual(['A', 'B']);
  });
  it('dólares al tipo de cambio del informe y sin perder céntimos', () => {
    const usd = deFila({ empresa: 'CC', documento: 'CC-E001-9', tipo: 'FE', fecha: '2024-02-01', ruc: '20000000003', cliente: 'C', grupo: 'C', clase: 'organizacion', moneda: 'USD', total: '118.00', igv: '18.00' }) as Comprobante;
    const r = calcular([usd]);
    expect(soles(r.total_mc)).toBe(347.1);
    expect(r.anios[0]).toMatchObject({ usd_c: 10000, pen_c: 0 });
  });
  it('NC huérfana, de otra moneda o que excede su factura: incidencia visible, no se certifica', () => {
    const base = demo();
    const huerfana = { ...base[3], id: 'CC-NC-E001-2', referencia: 'CC-E001-99' };
    const otraMoneda = { ...base[3], id: 'CC-NC-E001-3', moneda: 'USD' as const };
    const exceso = { ...base[3], id: 'CC-NC-E001-4', total_c: 900_000, igv_c: 0 };
    const motivos = calcular([...base, huerfana, otraMoneda, exceso]).incidencias.map((i) => i.motivo);
    expect(motivos).toContain('Nota de crédito sin factura de referencia en el lote');
    expect(motivos).toContain('Emisor, cliente o moneda distintos a su factura');
    expect(motivos).toContain('La nota de crédito excede el saldo de su factura');
  });
  it('estados de cartera sin afirmar pérdidas, y comparación al mismo corte', () => {
    const f = (id: string, fecha: string, grupo: string, total: string) =>
      deFila({ empresa: 'CC', documento: id, tipo: 'FE', fecha, ruc: '20000000009', cliente: grupo, grupo, clase: 'organizacion', moneda: 'PEN', total, igv: '0' }) as Comprobante;
    const comps = [
      f('CC-E001-1', '2023-03-01', 'X', '5000'),
      f('CC-E001-2', '2024-03-01', 'X', '5000'),
      f('CC-E001-3', '2024-03-01', 'Y', '5000'),
      f('CC-E001-4', '2023-02-01', 'Z', '5000'),
      f('CC-E001-5', '2025-03-01', 'Z', '5000'),
      f('CC-E001-6', '2025-03-01', 'W', '5000'),
      f('CC-E001-7', '2025-11-01', 'W', '9000'),
    ];
    const r = calcular(comps);
    const m = Object.fromEntries(movimientosCartera(r, 2025).map((x) => [x.grupo, x.estado]));
    expect(m).toEqual({ Z: 'regresa', W: 'primera vez en registros', X: 'fuera del umbral', Y: 'fuera del umbral' });
    expect(alMismoCorte(comps, '2025-06-30').map((x) => [x.anio, soles(x.eq_mc)])).toEqual([
      [2023, 10000],
      [2024, 10000],
      [2025, 10000],
    ]);
  });
  it('rechaza filas mal formadas con su motivo', () => {
    expect(deFila({ empresa: 'XX' })).toBe('Emisor desconocido');
    expect(deFila({ empresa: 'CC', tipo: 'NC', documento: 'CC-NC-E001-1', fecha: '2025-01-01', ruc: '20000000001', moneda: 'PEN', total: '10', igv: '0' })).toBe(
      'Nota de crédito sin factura de referencia',
    );
  });
});

let server: any;
let cookie = '';
const llamar = (path: string, init: RequestInit = {}, sesion = true) =>
  fetch(server.url + path, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, ...(sesion ? { Cookie: cookie } : {}), ...(init.headers ?? {}) } }).then(async (r) => ({
    status: r.status,
    headers: r.headers,
    body: (r.headers.get('content-type') ?? '').includes('json') ? ((await r.json()) as any) : new Uint8Array(await r.arrayBuffer()),
  }));
const post = (path: string, body: unknown) => llamar(path, { method: 'POST', body: JSON.stringify(body) });

beforeAll(async () => {
  server = await startServer(8873);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('API de ARGOS', () => {
  const pdf = new TextEncoder().encode('%PDF-1.4\n% factura sintetica de prueba\n%%EOF');
  const sha = createHash('sha256').update(pdf).digest('hex');
  const filas = () => leerCsv(DEMO).map((f) => (f.documento === 'CC-E001-1' ? { ...f, sha256: sha } : f));

  it('sin passkey no se ve nada: resumen, ficha ni documentos', async () => {
    expect((await llamar('/api/private/argos', {}, false)).status).toBe(401);
    expect((await llamar('/api/private/argos/org/A', {}, false)).status).toBe(401);
    expect((await llamar(`/api/private/argos/archivo/${sha}`, {}, false)).status).toBe(401);
    expect((await llamar('/api/private/argos')).body).toMatchObject({ ok: true, importado: false });
  });

  it('simula, importa y en la segunda importación no duplica nada', async () => {
    const sim = (await post('/api/private/argos/importar', { filas: filas(), simular: true })).body;
    expect(sim).toMatchObject({ simulacion: true, nuevos: 4, repetidos: 0, conflictos: 0 });
    expect((await llamar('/api/private/argos')).body.importado).toBe(false); // la simulación no guarda
    const uno = (await post('/api/private/argos/importar', { filas: filas() })).body;
    expect(uno).toMatchObject({ nuevos: 4, repetidos: 0, conflictos: 0, pdf_pendientes: [sha] });
    const dos = (await post('/api/private/argos/importar', { filas: filas() })).body;
    expect(dos).toMatchObject({ nuevos: 0, repetidos: 4, conflictos: 0 });
    const r = (await llamar('/api/private/argos')).body;
    expect(r).toMatchObject({ importado: true, total: 6001, certificado: true, cartera: { anio: 2025, total: 1 }, sin_pdf: 4 });
  });

  it('lo distinto no se sobrescribe: va a revisión; la NC huérfana tampoco entra', async () => {
    const cambiada = filas().map((f) => (f.documento === 'CC-E001-2' ? { ...f, total: '9999' } : f));
    const huerfana = { ...filas()[3], documento: 'CC-NC-E001-7', referencia: 'CC-E001-77' };
    const r = (await post('/api/private/argos/importar', { filas: [...cambiada, huerfana] })).body;
    expect(r).toMatchObject({ nuevos: 0, repetidos: 3, conflictos: 2 });
    expect(r.rechazos.map((x: any) => x.documento).sort()).toEqual(['CC-E001-2', 'CC-NC-E001-7']);
    expect((await llamar('/api/private/argos')).body).toMatchObject({ total: 6001, revisiones: 2 });
  });

  it('guarda el PDF solo si su huella coincide, y lo sirve para ver o descargar', async () => {
    const malo = await llamar(`/api/private/argos/archivo/${'0'.repeat(64)}`, { method: 'PUT', body: pdf, headers: { 'Content-Type': 'application/pdf' } });
    expect(malo.status).toBe(400);
    const ok = await llamar(`/api/private/argos/archivo/${sha}`, { method: 'PUT', body: pdf, headers: { 'Content-Type': 'application/pdf', 'X-Nombre': 'CC-E001-1.pdf' } });
    expect(ok.body).toMatchObject({ guardado: true });
    expect((await llamar(`/api/private/argos/archivo/${sha}`, { method: 'PUT', body: pdf })).body).toMatchObject({ repetido: true });
    const ver = await llamar(`/api/private/argos/archivo/${sha}`);
    expect(ver.headers.get('content-type')).toBe('application/pdf');
    expect(ver.headers.get('content-disposition')).toMatch(/^inline/);
    expect(ver.headers.get('cache-control')).toContain('no-store');
    expect(Buffer.from(ver.body as Uint8Array).equals(Buffer.from(pdf))).toBe(true);
    expect((await llamar(`/api/private/argos/archivo/${sha}?descargar=1`)).headers.get('content-disposition')).toMatch(/^attachment/);
  });

  it('ficha con facturas, NC enlazadas, expediente, compromisos y contactos con fuente', async () => {
    const e = (
      await post('/api/private/argos/expediente', {
        grupo: 'B',
        org: { nombre_comercial: 'Demo B', categoria: 'Oro', tipo: 'empresa' },
        documentos: [
          { id: 'b-prop', tipo: 'propuesta', estado: 'propuesto', titulo: 'Propuesta 2026', fecha: '2026-01-10', monto: 4000, moneda: 'PEN', renovacion_automatica: false, fuente: 'Correo sintético' },
          { id: 'b-oc', tipo: 'oc', estado: 'citado', titulo: 'OC 4600000001', numero: '4600000001', comprobante_id: 'CC-E001-2', fuente: 'Citada en la factura' },
          { id: 'b-malo', tipo: 'inventado', estado: 'firmado', titulo: 'No entra', fuente: 'x' },
        ],
        obligaciones: [{ id: 'b-cobro', tipo: 'cobro', parte: 'contraparte', descripcion: 'Cuota sintética', fecha: '2026-01-20', monto: 3000, moneda: 'PEN', estado: 'sin_verificar' }],
        contactos: [
          { id: 'b-c1', nombre: 'Persona Sintética', correo: 'persona@ejemplo.test', fuente: 'Destinataria de la propuesta' },
          { id: 'b-c2', nombre: 'Sin fuente' },
        ],
      })
    ).body;
    expect(e).toMatchObject({ documentos: 2, obligaciones: 1, contactos: 1 });
    // Repetir el expediente lo actualiza, no lo duplica.
    await post('/api/private/argos/expediente', { grupo: 'B', documentos: [{ id: 'b-prop', tipo: 'propuesta', estado: 'negociado', titulo: 'Propuesta 2026', fuente: 'Correo sintético' }] });
    const f = (await llamar('/api/private/argos/org/B')).body;
    expect(f).toMatchObject({ nombre: 'Demo B', total: 3000, org: { categoria: 'Oro' } });
    expect(f.comprobantes[0]).toMatchObject({ id: 'CC-E001-2', base: 4000, notas: [{ id: 'CC-NC-E001-1', base: 1000 }] });
    expect(f.documentos.map((d: any) => [d.id, d.estado])).toEqual([
      ['b-prop', 'negociado'],
      ['b-oc', 'citado'],
    ]);
    expect(f.contactos).toHaveLength(1);
    expect(f.obligaciones[0]).toMatchObject({ monto: 3000, estado: 'sin_verificar' });
    const a = (await llamar('/api/private/argos/org/A')).body;
    expect(a.comprobantes.find((c: any) => c.id === 'CC-E001-1').pdf).toBe(sha);
    const lista = (await llamar('/api/private/argos/organizaciones?q=demo%20a')).body;
    expect(lista.organizaciones.map((o: any) => o.grupo)).toEqual(['A']);
    expect((await llamar('/api/private/argos/organizaciones?cartera=1')).body.organizaciones.map((o: any) => o.grupo)).toEqual(['A']);
  });

  it('desde otro origen no se puede escribir', async () => {
    const r = await fetch(server.url + '/api/private/argos/importar', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://otro.test', Cookie: cookie }, body: '{}' });
    expect(r.status).toBe(403);
  });
});
