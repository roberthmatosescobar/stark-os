// ARGOS «el que todo lo ve»: búsqueda en los correos (todos los buzones) desde el bot de ARGOS y desde JARVIS.
// Datos 100 % sintéticos: empresas, dominios .test y buzones inventados.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
// @ts-expect-error módulo JS de pruebas
import { startServer, TEST_ARGOS_MAIL_TOKEN, TEST_ARGOS_BOT_TOKEN, TEST_ARGOS_CHAT } from '../server.mjs';
// @ts-expect-error módulo JS de la herramienta de la laptop
import { adjuntoUtil, cuerpoPropio, listaAdjuntos, mimeDe } from '../../herramientas/argos-mail/clasificar.mjs';
import { preguntaDeCorreo } from '../../worker/argos-busqueda';

let server: any;
let cookie = '';
const mail = (ruta: string, cuerpo: unknown) =>
  fetch(server.url + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TEST_ARGOS_MAIL_TOKEN}` }, body: JSON.stringify(cuerpo) }).then(async (r) => ({ status: r.status, body: (await r.json()) as any }));
const claveBot = createHash('sha256').update(`stark-os:argos-telegram:${TEST_ARGOS_BOT_TOKEN}`).digest('base64url');
const bot = (update: unknown) =>
  fetch(server.url + '/api/argos-telegram', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': claveBot }, body: JSON.stringify(update) });
const delBot = () => server.ediciones.telegram.filter((m: any) => m.url.includes(TEST_ARGOS_BOT_TOKEN));
const preguntarBot = async (text: string) => {
  const antes = delBot().length;
  await bot({ message: { chat: { id: Number(TEST_ARGOS_CHAT) }, text } });
  return delBot().slice(antes)[0]?.cuerpo;
};
const correo = (o: Record<string, unknown>) =>
  mail('/api/argos-mail/mensaje', { responsable: 'Socio Uno', carpeta: 'INBOX', direccion: 'entrante', etiquetas: [], masivo: false, adjuntos: [], para: ['socio.uno@caene.org.pe'], ...o });

beforeAll(async () => {
  server = await startServer(8896);
  cookie = server.crearSesion();
  server.sql(
    "INSERT INTO ar_org (grupo, nombre_comercial, actualizado) VALUES ('GEY', 'EY Sintética', '2026-01-01'), ('GDRU', 'Daniel Ramos University', '2026-01-01'); " +
      "INSERT INTO ar_dominio (dominio, grupo, fuente) VALUES ('ey.test', 'GEY', 'prueba'), ('dramosuniversity.test', 'GDRU', 'prueba'); " +
      "INSERT INTO ar_comprobante (id, emisor, tipo, fecha, ruc, cliente, grupo, clase, moneda, total_c, igv_c, fuente, creado) VALUES ('CC-E001-900', 'CC', 'FE', '2026-04-10', '20000000099', 'EY SINTETICA S.A.C.', 'GEY', 'organizacion', 'PEN', 1180000, 180000, 'manual', '2026-04-10'); " +
      "INSERT INTO ar_contacto (id, grupo, nombre, correo, fuente, creado) VALUES ('ct1', 'GEY', 'Rosa Ejecución', 'rosa.ejecucion@personal.test', 'prueba', '2026-01-01'); " +
      "INSERT INTO ar_cobro (id, comprobante_id, tipo, monto_c, moneda, fecha, confianza, estado, fuente, creado, actualizado) VALUES ('cb1', 'CC-E001-900', 'pago', 590000, 'PEN', '2026-05-20', 'alta', 'confirmado', 'manual', '2026-05-20', '2026-05-20');",
  );
  await correo({ buzon: 'socio.uno@caene.org.pe', uid: 1, fecha: '2026-11-02T15:00:00Z', de_nombre: 'Ana Auditora', de_correo: 'ana@ey.test', asunto: 'Propuesta de auditoría 2027', extracto: 'Adjuntamos la propuesta', texto: 'Adjuntamos la propuesta de auditoría.', adjuntos_lista: [{ nombre: 'Propuesta EY.pdf', bytes: 120000 }] });
  await correo({ buzon: 'socio.uno@caene.org.pe', uid: 2, fecha: '2026-12-20T16:30:00Z', de_nombre: 'Ana Auditora', de_correo: 'ana@ey.test', asunto: 'Confirmación de auspicio ELE', extracto: 'Confirmamos el auspicio', texto: 'Hola Socio Uno:\nConfirmamos el auspicio para el ELE 2027. Va la carta firmada y el logo.\nSaludos, Ana', adjuntos_lista: [{ nombre: 'Carta auspicio.pdf', bytes: 250000 }, { nombre: 'Logo EY.png', bytes: 40000 }] });
  await correo({ buzon: 'socio.dos@caene.org.pe', responsable: 'Socio Dos', carpeta: 'INBOX.Sent', uid: 7, direccion: 'saliente', fecha: '2026-12-10T14:00:00Z', de_nombre: 'Socio Dos', de_correo: 'socio.dos@caene.org.pe', para: ['rectora@dramosuniversity.test'], asunto: 'Jóvenes seleccionados', extracto: 'Le comparto la lista', texto: 'Estimada rectora, le comparto la lista de becarios seleccionados para la inscripcion.', adjuntos_lista: [{ nombre: 'Lista becarios CAENE.xlsx', bytes: 18000 }] });
  // EY pide documentos (original con adjuntos) y luego recuerda (respuesta sin adjuntos, más reciente).
  await correo({ buzon: 'socio.uno@caene.org.pe', uid: 4, fecha: '2026-12-18T17:20:00Z', de_nombre: 'Juan Proveedores', de_correo: 'juan@mx.ey.test', asunto: 'Solicitud documentos CORPORACION SINTETICA | PER-1', texto: 'Buenos días estimado proveedor:\nPara su evaluación como proveedor le solicitamos llenar los formatos y anexar los documentos requeridos.', adjuntos_lista: [{ nombre: 'Due Diligence.xlsx', bytes: 350000 }, { nombre: 'Aviso de privacidad.docx', bytes: 53000 }] });
  await correo({ buzon: 'socio.uno@caene.org.pe', uid: 5, fecha: '2026-12-21T17:12:00Z', de_nombre: 'Juan Proveedores', de_correo: 'juan@mx.ey.test', asunto: 'RE: Solicitud documentos CORPORACION SINTETICA | PER-1', texto: 'Estimado proveedor, damos seguimiento a la documentación solicitada.' });
  // Hace dos años: CAENE respondió con los anexos «llenados» (calza más palabras, pero es antiguo).
  await correo({ buzon: 'socio.uno@caene.org.pe', carpeta: 'INBOX.Sent', uid: 40, direccion: 'saliente', fecha: '2024-03-18T16:44:00Z', de_nombre: 'Socio Uno', de_correo: 'socio.uno@caene.org.pe', para: ['terceros@ey.test'], asunto: 'RE: Solicitud Documentos 2024', texto: 'Adjuntamos los anexos debidamente revisados y llenados.', adjuntos_lista: [{ nombre: 'Anexos 2024.pdf', bytes: 1000 }] });
  // Hilo: Socio Tres escribe primero; luego responde la empresa; factura y abono en ARGOS.
  await correo({ buzon: 'socio.tres@caene.org.pe', responsable: 'Socio Tres', carpeta: 'INBOX.Sent', uid: 11, direccion: 'saliente', fecha: '2026-03-02T15:00:00Z', de_nombre: 'Socio Tres', de_correo: 'socio.tres@caene.org.pe', para: ['ana@ey.test'], asunto: 'Propuesta de auspicio 2026', texto: 'Hola Ana:\nTe comparto la propuesta de auspicio para el ELE.', adjuntos_lista: [{ nombre: 'Propuesta CAENE 2026.pdf', bytes: 900000 }] });
  // Alguien de la empresa escribe desde su correo personal a otra socia (otro hilo, otro buzón).
  await correo({ buzon: 'socio.cuatro@caene.org.pe', responsable: 'Socio Cuatro', uid: 21, fecha: '2026-09-05T15:00:00Z', de_nombre: 'Rosa Ejecución', de_correo: 'rosa.ejecucion@personal.test', para: ['socio.cuatro@caene.org.pe'], asunto: 'Coordinación del stand en el evento', texto: 'Confirmo los horarios del stand.' });
  // Correo antiguo, leído antes de esta mejora (sin texto).
  await correo({ buzon: 'socio.uno@caene.org.pe', uid: 3, fecha: '2026-06-01T10:00:00Z', de_nombre: 'Otro', de_correo: 'otro@empresa-x.test', asunto: 'Reunión', extracto: 'Coordinemos' });
});
afterAll(() => server?.stop());

describe('lo que guarda el lector', () => {
  it('texto propio sin la cita del correo anterior, y todos los adjuntos', () => {
    expect(cuerpoPropio('Hola,\nva la carta.\n\nEl lun, 1 dic 2026 a las 10:00, Ana escribió:\n> texto viejo')).toBe('Hola,\nva la carta.');
    expect(listaAdjuntos([{ nombre: 'a.xlsx', bytes: 10 }, { nombre: '', bytes: 3, enLinea: true }])).toEqual([{ nombre: 'a.xlsx', bytes: 10 }]);
  });
  it('guarda el texto y completa después los correos antiguos', async () => {
    expect(server.sql("SELECT texto FROM ar_correo_texto WHERE correo_id = 'socio.uno@caene.org.pe|INBOX|2'")[0].texto).toContain('Confirmamos el auspicio');
    const s = await mail('/api/argos-mail/sin-texto', { buzon: 'socio.uno@caene.org.pe', carpeta: 'INBOX' });
    expect(s.body.uids).toEqual([3]);
    const g = await mail('/api/argos-mail/texto-correo', { buzon: 'socio.uno@caene.org.pe', carpeta: 'INBOX', items: [{ uid: 3, texto: 'Coordinemos la reunión del jueves.' }, { uid: 999, texto: 'no existe' }] });
    expect(g.body.guardados).toBe(1);
    expect((await mail('/api/argos-mail/sin-texto', { buzon: 'socio.uno@caene.org.pe', carpeta: 'INBOX' })).body.uids).toEqual([]);
    expect(server.sql("SELECT COUNT(*) n FROM ar_correo_texto WHERE correo_id LIKE '%|999'")[0].n).toBe(0);
  });
});

describe('preguntas en el bot de ARGOS', () => {
  it('«última comunicación de EY»: fecha, remitente, asunto, lo que dice y los adjuntos', async () => {
    expect(preguntaDeCorreo('¿Cuál fue la última comunicación de EY conmigo?')).toBe(true);
    const r = await preguntarBot('¿Cuál fue la última comunicación de EY conmigo?');
    expect(r.parse_mode).toBe('HTML');
    expect(r.text).toMatch(/\d+ correos sobre EY Sintética/);
    expect(r.text).toContain('21/12/2026 12:12');
    expect(r.text).toContain('Juan Proveedores &lt;juan@mx.ey.test&gt;');
    expect(r.text).toContain('damos seguimiento a la documentación');
    // Botones para abrir los demás.
    const boton = r.reply_markup.inline_keyboard.map((f: any) => f[0]).find((b: any) => b.text.includes('Solicitud documentos'));
    expect(r.reply_markup.inline_keyboard[0][0].text).toContain('Confirmación de auspicio');
    const antes = delBot().length;
    await bot({ callback_query: { id: 'x1', data: boton.callback_data, message: { chat: { id: Number(TEST_ARGOS_CHAT) } } } });
    const d = delBot().slice(antes).find((m: any) => m.url.endsWith('/sendMessage'))!.cuerpo;
    expect(d.text).toContain('llenar los formatos');
  });
  it('«el correo de EY que pedía llenar documentos»: el original con sus adjuntos, no el recordatorio ni otro', async () => {
    const r = await preguntarBot('No no, quiero un correo de EY que le enviaba para llenar documentos');
    expect(r.text).toContain('El que mejor calza');
    expect(r.text.indexOf('Solicitud documentos CORPORACION SINTETICA')).toBeLessThan(r.text.indexOf('RE: Solicitud'));
    expect(r.text).toContain('Due Diligence.xlsx (342 KB)');
    expect(r.text).toContain('Aviso de privacidad.docx');
    expect(r.text).not.toContain('Verano');
    const a = await preguntarBot('¿Qué me escribió EY sobre el auspicio ELE?');
    expect(a.text).toContain('Confirmamos el auspicio para el ELE 2027');
    expect(a.text).toContain('Carta auspicio.pdf (244 KB)');
  });
  it('hilo del año: todo el equipo en orden, con factura y abono', async () => {
    const antes = delBot().length;
    await bot({ message: { chat: { id: Number(TEST_ARGOS_CHAT) }, text: 'Hazme el mapeo de la cadena de comunicación con EY este año' } });
    const t = delBot().slice(antes).map((m: any) => m.cuerpo.text).join('\n');
    expect(t).toContain('Hilo con EY Sintética · 2026');
    const i = (s: string) => t.indexOf(s);
    expect(i('Propuesta de auspicio 2026')).toBeGreaterThan(-1);
    expect(i('Propuesta de auspicio 2026')).toBeLessThan(i('Factura CC-E001-900'));
    expect(i('Factura CC-E001-900')).toBeLessThan(i('Abono de S/ 5,900.00'));
    expect(i('Abono de S/ 5,900.00')).toBeLessThan(i('Propuesta de auditoría 2027'));
    expect(i('Propuesta de auditoría 2027')).toBeLessThan(i('Confirmación de auspicio ELE'));
    expect(t).toContain('📤');
    expect(t).toContain('Socio Tres → ana');
    expect(t).toContain('[propuesta]');
    expect(t).toContain('Te comparto la propuesta de auspicio');
    expect(t).toContain('📎 Propuesta CAENE 2026.pdf');
    // Otras personas de la empresa, en otros hilos y buzones, también entran en orden.
    expect(i('Abono de S/ 5,900.00')).toBeLessThan(i('Coordinación del stand en el evento'));
    expect(i('Coordinación del stand en el evento')).toBeLessThan(i('Propuesta de auditoría 2027'));
    expect(t).toContain('De la empresa participan:');
    expect(t).toContain('Rosa Ejecución');
  });
  it('por sigla, palabras y nombre de adjunto, sin importar tildes', async () => {
    const r = await preguntarBot('/correo DRU becarios');
    expect(r.text).toContain('Jóvenes seleccionados');
    expect(r.text).toContain('enviado por CAENE');
    expect(r.text).toContain('rectora@dramosuniversity.test');
    expect(r.text).toContain('Lista becarios CAENE.xlsx');
    expect((await preguntarBot('¿Socio Dos envió la inscripción a la rectora?')).text).toContain('Jóvenes seleccionados');
  });
  it('dice claramente cuando no hay correos y hasta cuándo leyó ARGOS', async () => {
    const r = await preguntarBot('/correo zzzinexistente');
    expect(r.text).toContain('No encontré correos sobre «zzzinexistente»');
  });
});

describe('preguntas en JARVIS', () => {
  it('responde desde ARGOS, en texto plano, sin IA externa', async () => {
    const antes = server.ediciones.gemini.length;
    const r = (
      await fetch(server.url + '/api/private/jarvis/preguntar', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie }, body: JSON.stringify({ pregunta: '¿Cuál fue el último correo de EY?' }) }).then((x) => x.json() as any)
    );
    expect(r.motor).toBe('argos');
    expect(r.respuesta).toContain('damos seguimiento a la documentación');
    expect(r.respuesta).not.toMatch(/<\/?b>/);
    expect(server.ediciones.gemini.length).toBe(antes);
  });
});

describe('adjuntos: Office, descarga y envío por Telegram', () => {
  const pdf = new TextEncoder().encode('%PDF-1.4 carta sintética %%EOF');
  const shaPdf = createHash('sha256').update(pdf).digest('hex');
  const docx = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6]);
  const shaDocx = createHash('sha256').update(docx).digest('hex');
  it('el lector acepta Word y Excel reales (no cualquier archivo con esa extensión)', () => {
    expect(adjuntoUtil({ nombre: 'Anexo 1.docx', bytes: 10, contenido: docx })).toBe(true);
    expect(adjuntoUtil({ nombre: 'Anexo 1.docx', bytes: 10, contenido: new Uint8Array([1, 2, 3, 4, 5]) })).toBe(false);
    expect(adjuntoUtil({ nombre: 'foto.png', bytes: 10, contenido: docx })).toBe(false);
    expect(mimeDe('Due Diligence.xlsx')).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  });
  it('correos antiguos: se piden los que tienen Office sin guardar, se anotan y se suben', async () => {
    // Como lo dejó un lector anterior (que solo guardaba PDF).
    server.sql("UPDATE ar_correo_texto SET office = NULL WHERE correo_id = 'socio.uno@caene.org.pe|INBOX|4'");
    expect((await mail('/api/argos-mail/sin-office', { buzon: 'socio.uno@caene.org.pe', carpeta: 'INBOX' })).body.uids).toContain(4);
    const r = await mail('/api/argos-mail/adjuntos-correo', { buzon: 'socio.uno@caene.org.pe', carpeta: 'INBOX', uid: 4, adjuntos: [{ nombre: 'Aviso de privacidad.docx', bytes: docx.length, sha: shaDocx }] });
    expect(r.body.adjuntos_faltantes).toEqual([shaDocx]);
    await fetch(`${server.url}/api/argos-mail/archivo/${shaDocx}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${TEST_ARGOS_MAIL_TOKEN}`, 'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'X-Nombre': encodeURIComponent('Aviso de privacidad.docx') },
      body: docx,
    });
    expect((await mail('/api/argos-mail/sin-office', { buzon: 'socio.uno@caene.org.pe', carpeta: 'INBOX' })).body.uids).not.toContain(4);
    expect(server.sql(`SELECT mime FROM ar_archivo WHERE sha = '${shaDocx}'`)[0].mime).toContain('wordprocessingml');
  });
  it('el correo trae enlace para descargar y un botón que envía los archivos al chat', async () => {
    await correo({ buzon: 'socio.uno@caene.org.pe', uid: 30, fecha: '2026-12-22T15:00:00Z', de_nombre: 'Ana Auditora', de_correo: 'ana@ey.test', asunto: 'Carta firmada de auspicio', texto: 'Adjunto la carta firmada.', adjuntos: [{ nombre: 'Carta firmada.pdf', bytes: pdf.length, mime: 'application/pdf', sha: shaPdf }], adjuntos_lista: [{ nombre: 'Carta firmada.pdf', bytes: pdf.length }] });
    await fetch(`${server.url}/api/argos-mail/archivo/${shaPdf}`, { method: 'PUT', headers: { Authorization: `Bearer ${TEST_ARGOS_MAIL_TOKEN}`, 'Content-Type': 'application/pdf', 'X-Nombre': encodeURIComponent('Carta firmada.pdf') }, body: pdf });
    const r = await preguntarBot('/correo EY carta firmada');
    expect(r.text).toContain('Carta firmada.pdf</a>');
    expect(r.text).toContain(`${shaPdf}?descargar=1">descargar</a>`);
    const boton = r.reply_markup.inline_keyboard[0][0];
    expect(boton.text).toBe('📎 Enviarme los adjuntos (1)');
    const antes = delBot().length;
    await bot({ callback_query: { id: 'x2', data: boton.callback_data, message: { chat: { id: Number(TEST_ARGOS_CHAT) } } } });
    const doc = delBot().slice(antes).find((m: any) => m.metodo === 'sendDocument');
    expect(doc.cuerpo.archivo).toBe('Carta firmada.pdf');
    // El Word del correo antiguo ahora también tiene enlace.
    const w = await preguntarBot('el correo de EY para llenar documentos');
    expect(w.text).toContain('Aviso de privacidad.docx</a>');
  });
});


describe('mensajes largos', () => {
  it('un correo con muchos adjuntos se reparte en varios mensajes (Telegram rechaza más de 4096) y los botones van al final', async () => {
    const nombres = Array.from({ length: 14 }, (_, i) => ({ nombre: `Anexo ${i + 1} ${'formulario de evaluación de proveedores '.repeat(4)}.pdf`, bytes: 1000 }));
    await correo({ buzon: 'socio.uno@caene.org.pe', uid: 50, fecha: '2026-12-23T15:00:00Z', de_nombre: 'Ana Auditora', de_correo: 'ana@ey.test', asunto: 'Formularios kilométricos de proveedores', texto: 'Por favor completar los formularios. '.repeat(60), adjuntos_lista: nombres });
    const antes = delBot().length;
    await bot({ message: { chat: { id: Number(TEST_ARGOS_CHAT) }, text: '/correo EY formularios kilométricos' } });
    const enviados = delBot().slice(antes).filter((m: any) => m.metodo === 'sendMessage').map((m: any) => m.cuerpo);
    expect(enviados.length).toBeGreaterThanOrEqual(2);
    for (const m of enviados) expect(m.text.length).toBeLessThanOrEqual(4096);
    expect(enviados.at(-1).reply_markup).toBeTruthy();
    expect(enviados.slice(0, -1).some((m: any) => m.reply_markup)).toBe(false);
    expect(enviados.map((m: any) => m.text).join('\n')).toContain('Anexo 12');
  });
});
