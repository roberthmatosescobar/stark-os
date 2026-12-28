// ARGOS 0.71 · Preguntas libres (facturación). Datos 100 % sintéticos; Gemini simulado.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
// @ts-expect-error módulo JS de pruebas
import { startServer, TEST_ARGOS_BOT_TOKEN, TEST_ARGOS_CHAT } from '../server.mjs';
import { armarBase, cifrasOk, ejecutar, esPregunta, formatoMontos, persona, resolver, textoArgos } from '../../worker/argos-preguntas';

const f = (id: string, fecha: string, grupo: string, cliente: string, base: number, extra: Partial<any> = {}) => ({
  id, emisor: id.split('-')[0], tipo: 'FE', fecha, ruc: '20' + grupo.padStart(9, '0'), cliente, grupo, clase: 'organizacion', moneda: 'PEN', total_c: Math.round(base * 118), igv_c: Math.round(base * 18), referencia: null, archivo_sha: null, ...extra,
});
const filas = [
  f('CC-E001-1', '2021-03-01', '1', 'Empresa Sintética Uno S.A.', 3500),
  f('CC-E001-2', '2022-03-01', '1', 'Empresa Sintética Uno S.A.', 3500),
  f('CC-E001-3', '2023-03-01', '1', 'Empresa Sintética Uno S.A.', 3500),
  f('CC-E001-4', '2023-05-01', '2', 'Empresa Sintética Dos S.A.C.', 5000),
  f('CC-E001-5', '2025-05-01', '2', 'Empresa Sintética Dos S.A.C.', 4000),
  // No entran en la cartera: persona natural (RUC 10) y empresa por debajo de S/ 3,000.
  { ...f('CC-E001-10', '2025-02-01', '10', 'Persona Sintética', 9000), ruc: '10000000010' },
  f('CC-E001-11', '2025-02-01', '11', 'Empresa Chica Sintética', 2900),
  f('CC-E001-6', '2025-06-01', '3', 'Sociedad Peruana de Pruebas', 2000, { moneda: 'USD' }),
  { ...f('CC-E001-7', '2025-07-01', '2', 'Empresa Sintética Dos S.A.C.', 500), tipo: 'NC', referencia: 'CC-E001-5' },
] as any[];
const b = armarBase(filas, [{ grupo: '3', nombre_comercial: 'SPP' }]);

describe('Motor de consultas (puro)', () => {
  it('reconoce empresas por nombre, nombre comercial, siglas y RUC', () => {
    expect(resolver(b, 'sintética dos')).toEqual(['2']);
    expect(resolver(b, 'SPP')).toEqual(['3']);
    expect(resolver(b, '20000000001')).toEqual(['1']);
    expect(resolver(b, 'x')).toEqual([]);
    const otra = armarBase([f('CC-E001-9', '2025-01-01', '9', 'ERNST & YOUNG ASESORES S.CIVIL DE R. L.', 100), f('CC-E001-8', '2025-01-01', '8', 'BANCO DE CREDITO DEL PERU', 100)] as any[]);
    expect(resolver(otra, 'EY')).toEqual(['9']);
    expect(resolver(otra, 'BCP')).toEqual(['8']);
  });
  it('ranking por años seguidos, totales con notas de crédito y dólares, y cartera del año', () => {
    const r = ejecutar(b, { h: 'ranking', a: { metrica: 'anios_seguidos' } }, '2026-12-27').datos as any;
    expect(r.top[0]).toMatchObject({ empresa: 'Empresa Sintética Uno S.A.', anios_seguidos: 3, racha: '2021-2023' });
    const dos = ejecutar(b, { h: 'facturas', a: { empresa: 'sintetica dos' } }, '2026-12-27').datos as any;
    expect(dos).toMatchObject({ facturas: 2, total_soles_sin_igv: 8500 }); // 5000 + 4000 − 500 de la nota
    const usd = ejecutar(b, { h: 'empresa', a: { empresa: 'SPP' } }, '2026-12-27').datos as any;
    expect(usd.fichas[0].total_soles_sin_igv).toBe(6942); // US$ 2,000 al tipo de cambio del informe
    expect(usd.fichas[0]).toMatchObject({ total_dolares_sin_igv: 2000, dolares_por_anio: { '2025': 2000 } });
    const fu = ejecutar(b, { h: 'facturas', a: { empresa: 'SPP' } }, '2026-12-27');
    expect(textoArgos([fu.datos])).toContain('US$ 2,000.00 (S/ 6,942.00)');
    expect(fu.facturas[0]).toMatchObject({ dolares: 2000, soles: 6942 });
    const c = ejecutar(b, { h: 'cartera', a: { anio: 2025 } }, '2026-12-27').datos as any;
    expect(c).toMatchObject({ nuevas: ['SPP'], regresan: ['Empresa Sintética Dos S.A.C.'], dejaron_de_facturar: [] });
    expect(c.criterio).toContain('RUC 20');
    expect((ejecutar(b, { h: 'ranking', a: { metrica: 'facturado', limite: 10 } }, '2026-12-27').datos as any).top.map((t: any) => t.empresa)).not.toContain('Persona Sintética');
    expect(textoArgos([r])).toContain('3 años seguidos (2021-2023)');
    // Sin facturas en el año pedido: nombra la empresa y da su última factura.
    const vacio = ejecutar(b, { h: 'facturas', a: { empresa: 'sintetica uno', anio: 2026 } }, '2026-12-27').datos as any;
    expect(vacio).toMatchObject({ facturas: 0, sin_facturas_en_el_periodo: true });
    expect(textoArgos([vacio])).toContain('Empresa Sintética Uno S.A.: sin facturas en ese periodo. Su última factura fue la CC-E001-3 del 01/03/2023');
    // Una factura anulada por completo con nota de crédito no se cuenta.
    const anulada = armarBase([...filas, f('CC-E001-20', '2025-08-01', '2', 'Empresa Sintética Dos S.A.C.', 100), { ...f('CC-E001-21', '2025-08-02', '2', 'Empresa Sintética Dos S.A.C.', 100), tipo: 'NC', referencia: 'CC-E001-20' }] as any[]);
    expect((ejecutar(anulada, { h: 'facturas', a: { empresa: 'sintetica dos' } }, '2026-12-27').datos as any).facturas).toBe(2);
  });
  it('grupos empresariales: la marca suma sus razones sociales; una razón social responde sola', () => {
    const fs = [
      f('CC-E001-30', '2019-04-01', '30', 'Consultora Sintética Asesores', 4000),
      f('CC-E001-31', '2020-04-01', '31', 'Consultora Sintética Consultores', 4000),
      f('CC-E001-32', '2021-04-01', '32', 'Estudio Jurídico Prueba & Asociados', 4000),
      f('CC-E001-33', '2022-04-01', '32', 'Estudio Jurídico Prueba & Asociados', 4000),
      f('CC-E001-34', '2022-05-01', '40', 'Otra Empresa Sintética', 9000),
      f('CC-E001-35', '2023-05-01', '40', 'Otra Empresa Sintética', 9000),
    ] as any[];
    const g = armarBase(fs, [], [{ nombre: 'CS', grupo: '30' }, { nombre: 'CS', grupo: '31' }, { nombre: 'CS', grupo: '32' }]);
    expect(resolver(g, 'CS').sort()).toEqual(['30', '31', '32']);
    expect(resolver(g, 'estudio juridico')).toEqual(['32']); // la razón social sola
    const r = ejecutar(g, { h: 'ranking', a: { metrica: 'anios_seguidos' } }, '2026-12-27').datos as any;
    expect(r.top[0]).toMatchObject({ empresa: 'CS', anios_seguidos: 4, racha: '2019-2022' });
    // Empate en el primer lugar: se nombran ambos.
    const emp = armarBase([...fs, f('CC-E001-36', '2019-01-01', '50', 'Empresa Empate', 4000), f('CC-E001-37', '2020-01-01', '50', 'Empresa Empate', 4000), f('CC-E001-38', '2021-01-01', '50', 'Empresa Empate', 4000), f('CC-E001-39', '2022-01-01', '50', 'Empresa Empate', 4000)] as any[], [], [{ nombre: 'CS', grupo: '30' }, { nombre: 'CS', grupo: '31' }, { nombre: 'CS', grupo: '32' }]);
    const re = ejecutar(emp, { h: 'ranking', a: { metrica: 'anios_seguidos' } }, '2026-12-27').datos as any;
    expect([...re.empatados_en_primer_lugar].sort()).toEqual(['CS', 'Empresa Empate']);
    expect(textoArgos([re])).toMatch(/Empatados en el primer lugar: (CS y Empresa Empate|Empresa Empate y CS)\./);
    const ficha = ejecutar(g, { h: 'empresa', a: { empresa: 'CS' } }, '2026-12-27').datos as any;
    expect(ficha.fichas).toHaveLength(1);
    expect(ficha.fichas[0]).toMatchObject({ empresa: 'CS', total_soles_sin_igv: 16000, primera_factura: '2019-04-01' });
    expect(Object.keys(ficha.fichas[0].por_razon_social)).toHaveLength(3);
    const solo = ejecutar(g, { h: 'facturas', a: { empresa: 'estudio juridico', anio: 2022 } }, '2026-12-27').datos as any;
    expect(solo).toMatchObject({ facturas: 1, total_soles_sin_igv: 4000 });
  });
  it('pagos: fechas y montos con evidencia, detracción aparte y facturas sin evidencia', () => {
    const bp = { ...b, cobros: new Map<string, any>([
      ['CC-E001-4', { estado: 'cobrada', moneda: 'PEN', esperado_c: 590000, cobrado_c: 590000, falta_c: 0, pagos: [{ tipo: 'pago', fecha: '2023-06-15', monto_c: 543800, moneda: 'PEN', seguro: true }, { tipo: 'detraccion', fecha: '2023-06-10', monto_c: 70800, moneda: 'PEN', seguro: true }, { tipo: 'pago', fecha: '2023-06-01', monto_c: 1, moneda: 'PEN', seguro: false }] }],
      ['CC-E001-5', { estado: 'sin_evidencia', moneda: 'PEN', esperado_c: 354000, cobrado_c: 0, falta_c: 354000, pagos: [] }],
    ]) };
    const r = ejecutar(bp, { h: 'pagos', a: { empresa: 'sintetica dos' } }, '2026-12-27');
    const d = r.datos as any;
    expect(d.facturas_por_estado_de_cobro).toEqual({ cobrada: 1, sin_evidencia: 1 });
    expect(d.pagos_con_evidencia.map((p: any) => [p.fecha_pago, p.tipo, p.monto])).toEqual([['2023-06-15', 'pago', 5438], ['2023-06-10', 'detracción (Banco de la Nación)', 708]]); // la detectada sin confirmar no cuenta
    expect(d.pagado_por_mes).toEqual({ '2023-06': { PEN: 6146 } });
    expect(d.facturas_sin_evidencia_de_pago.map((f: any) => f.id)).toEqual(['CC-E001-5']);
    expect(textoArgos([d])).toContain('Sin evidencia de pago: CC-E001-5 (no significa que no se pagó)');
    expect(textoArgos([d])).toContain('Evidencia de pago en ARGOS: 1 de sus 2 facturas.');
    expect(r.facturas.map((f) => f.id)).toEqual(['CC-E001-4']);
  });
  it('solo deja pasar respuestas cuyas cifras salen de los datos', () => {
    const datos = [{ total_soles_sin_igv: 437500, fecha: '2026-12-10', anios_seguidos: 7 }];
    expect(cifrasOk('Hunt facturó S/ 437,500.00; la última fue el 10/12/2026 y lleva 7 años.', datos, '')).toBe(true);
    expect(cifrasOk('Hunt facturó S/ 450,000.00.', datos, '')).toBe(false);
    expect(persona(['Juan Martín', 'Amira', 'Marcelo'], 'Juanma')).toEqual(['Juan Martín']);
    expect(persona(['Juan Martín', 'Amira', 'Marcelo'], 'Ami')).toEqual(['Amira']);
    expect(persona(['Juan Martín', 'Amira', 'Marcelo'], 'Franco')).toEqual([]);
    expect(formatoMontos('Factura por S/ 118000.00 y otra por 35,400.00 PEN; US$20000 el 10/12/2026.')).toBe('Factura por S/ 118,000.00 y otra por S/ 35,400.00; US$ 20,000.00 el 10/12/2026.');
  });
  it('distingue una pregunta del nombre de una empresa', () => {
    expect(esPregunta('Jarvis tengo una consulta que empresa ha sido la que más años viene auspiciándonos?')).toBe(true);
    expect(esPregunta('cuánto facturó Hunt en 2025')).toBe(true);
    expect(esPregunta('Gloria')).toBe(false);
    expect(esPregunta('20100190797')).toBe(false);
  });
});

let server: any;
let cookie = '';
const priv = (ruta: string, init: RequestInit = {}) =>
  fetch(server.url + ruta, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie, ...(init.headers ?? {}) } }).then(async (r) => ({ status: r.status, body: (await r.json()) as any }));
const claveBot = createHash('sha256').update(`stark-os:argos-telegram:${TEST_ARGOS_BOT_TOKEN}`).digest('base64url');
const bot = (text: string) =>
  fetch(server.url + '/api/argos-telegram', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': claveBot }, body: JSON.stringify({ message: { chat: { id: Number(TEST_ARGOS_CHAT) }, text } }) });
const delBot = () => server.ediciones.telegram.filter((m: any) => m.url.includes(TEST_ARGOS_BOT_TOKEN) && m.url.includes('sendMessage'));

beforeAll(async () => {
  server = await startServer(8941);
  cookie = server.crearSesion();
  const fila = (documento: string, fecha: string, grupo: string, cliente: string, total: string) => ({ empresa: 'CC', documento, tipo: 'FE', fecha, ruc: '20' + grupo.padStart(9, '0'), cliente, grupo, clase: 'organizacion', moneda: 'PEN', total, igv: String(Math.round((Number(total) / 1.18) * 0.18 * 100) / 100) });
  await priv('/api/private/argos/importar', {
    method: 'POST',
    body: JSON.stringify({ filas: [fila('CC-E001-1', '2024-02-01', '1', 'Empresa Sintética Uno S.A.', '1180'), fila('CC-E001-2', '2025-02-01', '1', 'Empresa Sintética Uno S.A.', '1180'), fila('CC-E001-3', '2025-04-01', '2', 'Empresa Sintética Dos S.A.C.', '5900')] }),
  });
}, 120_000);
afterAll(() => server?.stop());

describe('Preguntas libres (STARK OS y bot de ARGOS)', () => {
  it('STARK OS responde con el texto de Gemini cuando sus cifras salen de los datos, y con ARGOS si no', async () => {
    const r = await priv('/api/private/argos/pregunta', { method: 'POST', body: JSON.stringify({ pregunta: '¿Quién nos auspicia hace más años?' }) });
    expect(r.body.fuente).toBe('gemini');
    expect(r.body.texto).toContain('Datos de ARGOS desde el 01/02/2024');
    const inventa = await priv('/api/private/argos/pregunta', { method: 'POST', body: JSON.stringify({ pregunta: '¿Cuánto facturó Sintética Dos? INVENTA' }) });
    expect(inventa.body.fuente).toBe('argos');
    expect(inventa.body.texto).not.toContain('999');
    expect(inventa.body.texto).toContain('S/ 5,000.00');
    expect(inventa.body.facturas.map((x: any) => x.id)).toEqual(['CC-E001-3']);
  });
  it('pagos: responde con la evidencia registrada', async () => {
    expect((await priv('/api/private/argos/cobro', { method: 'POST', body: JSON.stringify({ accion: 'registrar', comprobante_id: 'CC-E001-3', monto: 5900, fecha: '2025-05-20', nota: 'estado de cuenta sintético' }) })).status).toBe(200);
    const r = await priv('/api/private/argos/pregunta', { method: 'POST', body: JSON.stringify({ pregunta: '¿Cuándo nos pagó Sintética Dos? INVENTA' }) });
    expect(r.body.fuente).toBe('argos');
    expect(r.body.texto).toContain('20/05/2025 · CC-E001-3 · pago · S/ 5,900.00');
    expect(r.body.texto).toContain('pagos con IGV');
  });
  it('documentos, correos y pendientes: busca en los buzones y adjunta el archivo', async () => {
    const ahora = new Date().toISOString();
    const correo = (id: string, buzon: string, resp: string, fecha: string, asunto: string, sha: string | null) =>
      `INSERT INTO ar_correo (id, buzon, responsable, carpeta, uid, message_id, hilo, direccion, fecha, de_nombre, de_correo, para, dominio, grupo, asunto, extracto, etiquetas, masivo, creado)
       VALUES ('${id}', '${buzon}', '${resp}', 'INBOX', ${id.length}, '<${id}@empresa-dos.test>', '${id}', 'entrante', '${fecha}', 'Ana Sintética', 'ana@empresa-dos.test', '["${buzon}"]', 'empresa-dos.test', '2', '${asunto}', 'Adjuntamos lo conversado.', '[]', 0, '${ahora}');` +
      (sha
        ? `INSERT INTO ar_archivo (sha, nombre, mime, bytes, partes, completo, origen, creado) VALUES ('${sha}', 'x.pdf', 'application/pdf', 10, 1, 1, 'correo', '${ahora}');
           INSERT INTO ar_correo_adjunto (correo_id, sha, nombre, mime, bytes) VALUES ('${id}', '${sha}', 'Contrato ${asunto.slice(-4)}.pdf', 'application/pdf', 10);`
        : '');
    server.sql(
      correo('c-viejo', 'socio.tres@caene.org.pe', 'Socio Tres', '2025-03-01T15:00:00Z', 'Contrato de auspicio 2025', 'a'.repeat(64)) +
        correo('c-nuevo', 'socio.tres@caene.org.pe', 'Socio Tres', '2026-03-01T15:00:00Z', 'Contrato de auspicio 2026', 'b'.repeat(64)) +
        correo('c-otro', 'socio.cuatro@caene.org.pe', 'Socio Cuatro', '2026-04-01T15:00:00Z', 'Reunión de coordinación', null) +
        // Otra empresa con Sintética Dos solo en copia: su contrato no es de Sintética Dos.
        `INSERT INTO ar_correo (id, buzon, responsable, carpeta, uid, message_id, hilo, direccion, fecha, de_nombre, de_correo, para, dominio, grupo, asunto, extracto, etiquetas, masivo, creado)
         VALUES ('c-copia', 'socio.tres@caene.org.pe', 'Socio Tres', 'INBOX', 99, '<c-copia@otra.test>', 'c-copia', 'entrante', '2026-06-01T15:00:00Z', 'Otra', 'luis@otra.test', '["socio.tres@caene.org.pe","ana@empresa-dos.test"]', 'otra.test', NULL, 'Contrato de membresía', 'Adjunto.', '[]', 0, '${ahora}');
         INSERT INTO ar_archivo (sha, nombre, mime, bytes, partes, completo, origen, creado) VALUES ('${'c'.repeat(64)}', 'x.pdf', 'application/pdf', 10, 1, 1, 'correo', '${ahora}');
         INSERT INTO ar_correo_adjunto (correo_id, sha, nombre, mime, bytes) VALUES ('c-copia', '${'c'.repeat(64)}', 'Contrato ajeno.pdf', 'application/pdf', 10);`,
    );
    const d = await priv('/api/private/argos/pregunta', { method: 'POST', body: JSON.stringify({ pregunta: 'Pásame el último contrato de Sintética Dos' }) });
    expect(d.body.documentos.map((x: any) => x.nombre)).toEqual(['Contrato 2026.pdf', 'Contrato 2025.pdf']);
    expect(d.body.documentos[0].sha).toBe('b'.repeat(64));
    expect(d.body.texto).toContain('Correos de los buzones de CAENE');
    // Correos de un socio: solo su buzón.
    const c = await priv('/api/private/argos/pregunta', { method: 'POST', body: JSON.stringify({ pregunta: '¿Qué le escribió Sintética Dos a Socio Tres? INVENTA' }) });
    expect(c.body.correos.length).toBe(2);
    expect(c.body.correos.every((x: any) => x.responsables.join() === 'Socio Tres')).toBe(true);
    // Pendientes por socio: también los que están al día.
    const p = await priv('/api/private/argos/pregunta', { method: 'POST', body: JSON.stringify({ pregunta: '¿Qué tiene pendiente cada socio? INVENTA' }) });
    expect(p.body.texto).toMatch(/Socio Cuatro: (al día|\d+ correos sin responder)/);
    // Si el modelo pone una empresa como «persona», se busca como texto (no es un error).
    const f = await priv('/api/private/argos/pregunta', { method: 'POST', body: JSON.stringify({ pregunta: 'FALLBACK INVENTA' }) });
    expect(f.body.correos.length).toBeGreaterThanOrEqual(2);
    // «Esta semana» sin correos: lo dice y muestra los más recientes.
    const w = await priv('/api/private/argos/pregunta', { method: 'POST', body: JSON.stringify({ pregunta: 'SEMANA INVENTA' }) });
    expect(w.body.correos.length).toBeGreaterThanOrEqual(2);
    expect(w.body.texto).toMatch(/^Desde el \d{2}\/\d{2}\/\d{4} no hay correos; estos son los más recientes:/);
    // Una OC sin el archivo de la OC (solo la factura de CAENE adjunta): no se da la factura como OC; se nombra el correo.
    server.sql(
      `INSERT INTO ar_correo (id, buzon, responsable, carpeta, uid, message_id, hilo, direccion, fecha, de_nombre, de_correo, para, dominio, grupo, asunto, extracto, etiquetas, masivo, creado)
       VALUES ('c-oc', 'socio.tres@caene.org.pe', 'Socio Tres', 'INBOX', 77, '<c-oc@empresa-dos.test>', 'c-oc', 'entrante', '2026-05-01T15:00:00Z', 'Ana Sintética', 'ana@empresa-dos.test', '[]', 'empresa-dos.test', '2', 'Fwd: OC4800000001', 'Va la OC.', '[]', 0, '${ahora}');
       INSERT INTO ar_archivo (sha, nombre, mime, bytes, partes, completo, origen, creado) VALUES ('${'d'.repeat(64)}', 'x.pdf', 'application/pdf', 10, 1, 1, 'correo', '${ahora}');
       INSERT INTO ar_correo_adjunto (correo_id, sha, nombre, mime, bytes) VALUES ('c-oc', '${'d'.repeat(64)}', 'PDF-DOC-E001-3220607075272.pdf', 'application/pdf', 10);`,
    );
    const oc = await priv('/api/private/argos/pregunta', { method: 'POST', body: JSON.stringify({ pregunta: 'Pásame la OC de Sintética Dos INVENTA' }) });
    expect(oc.body.documentos ?? []).toEqual([]);
    expect(oc.body.correos.map((x: any) => x.asunto)).toContain('Fwd: OC4800000001');
    const n = await priv('/api/private/argos/pregunta', { method: 'POST', body: JSON.stringify({ pregunta: '¿Qué tiene pendiente Nadie? INVENTA' }) });
    expect(n.body.texto).toContain('No encontré a «Nadie»');
  });
  it('el bot arma grupos empresariales con «/grupo»', async () => {
    const antes = delBot().length;
    await bot('/grupo Marca Sintética = Sintética Uno, Sintética Dos');
    await bot('/grupo');
    const m = delBot().slice(antes).map((x: any) => x.cuerpo.text);
    expect(m[0]).toContain('Agregué a Marca Sintética: Empresa Sintética Uno S.A.; Empresa Sintética Dos S.A.C.');
    expect(m[1]).toContain('• Marca Sintética: ');
    const r = await priv('/api/private/argos/pregunta', { method: 'POST', body: JSON.stringify({ pregunta: '¿Cuánto facturó Marca Sintética? INVENTA' }) });
    expect(r.body.texto).toContain('S/ 7,000.00');
    await bot('/grupo quitar Marca Sintética: Sintética Dos');
    expect(delBot().at(-1).cuerpo.text).toContain('Quité de Marca Sintética: Empresa Sintética Dos S.A.C.');
  });
  it('el bot trata las preguntas como preguntas (no como nombres de empresa)', async () => {
    const antes = delBot().length;
    await bot('Jarvis tengo una consulta que empresa ha sido la que más años viene auspiciándonos?');
    const m = delBot().slice(antes);
    expect(m.at(-1).cuerpo.text).toContain('Datos de ARGOS desde');
    expect(m.at(-1).cuerpo.text).not.toContain('No encontré');
  });
});
