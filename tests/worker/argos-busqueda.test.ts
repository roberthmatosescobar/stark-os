// ARGOS «el que todo lo ve»: búsqueda en los correos (todos los buzones) desde el bot de ARGOS y desde JARVIS.
// Datos 100 % sintéticos: empresas, dominios .test y buzones inventados.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
// @ts-expect-error módulo JS de pruebas
import { startServer, TEST_ARGOS_MAIL_TOKEN, TEST_ARGOS_BOT_TOKEN, TEST_ARGOS_CHAT } from '../server.mjs';
// @ts-expect-error módulo JS de la herramienta de la laptop
import { cuerpoPropio, listaAdjuntos } from '../../herramientas/argos-mail/clasificar.mjs';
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
      "INSERT INTO ar_dominio (dominio, grupo, fuente) VALUES ('ey.test', 'GEY', 'prueba'), ('dramosuniversity.test', 'GDRU', 'prueba');",
  );
  await correo({ buzon: 'socio.uno@caene.org.pe', uid: 1, fecha: '2026-11-02T15:00:00Z', de_nombre: 'Ana Auditora', de_correo: 'ana@ey.test', asunto: 'Propuesta de auditoría 2027', extracto: 'Adjuntamos la propuesta', texto: 'Adjuntamos la propuesta de auditoría.', adjuntos_lista: [{ nombre: 'Propuesta EY.pdf', bytes: 120000 }] });
  await correo({ buzon: 'socio.uno@caene.org.pe', uid: 2, fecha: '2026-12-20T16:30:00Z', de_nombre: 'Ana Auditora', de_correo: 'ana@ey.test', asunto: 'Confirmación de auspicio ELE', extracto: 'Confirmamos el auspicio', texto: 'Hola Socio Uno:\nConfirmamos el auspicio para el ELE 2027. Va la carta firmada y el logo.\nSaludos, Ana', adjuntos_lista: [{ nombre: 'Carta auspicio.pdf', bytes: 250000 }, { nombre: 'Logo EY.png', bytes: 40000 }] });
  await correo({ buzon: 'socio.dos@caene.org.pe', responsable: 'Socio Dos', carpeta: 'INBOX.Sent', uid: 7, direccion: 'saliente', fecha: '2026-12-10T14:00:00Z', de_nombre: 'Socio Dos', de_correo: 'socio.dos@caene.org.pe', para: ['rectora@dramosuniversity.test'], asunto: 'Jóvenes seleccionados', extracto: 'Le comparto la lista', texto: 'Estimada rectora, le comparto la lista de becarios seleccionados para la inscripcion.', adjuntos_lista: [{ nombre: 'Lista becarios CAENE.xlsx', bytes: 18000 }] });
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
    expect(r.text).toContain('2 correos sobre EY Sintética');
    expect(r.text).toContain('20/12/2026 11:30');
    expect(r.text).toContain('Ana Auditora &lt;ana@ey.test&gt;');
    expect(r.text).toContain('Confirmación de auspicio ELE');
    expect(r.text).toContain('Confirmamos el auspicio para el ELE 2027');
    expect(r.text).toContain('Carta auspicio.pdf (244 KB)');
    expect(r.text).toContain('Logo EY.png');
    expect(r.text.indexOf('Confirmación de auspicio')).toBeLessThan(r.text.indexOf('Propuesta de auditoría'));
    // Botón para abrir el otro correo.
    const boton = r.reply_markup.inline_keyboard[0][0];
    expect(boton.text).toContain('Propuesta de auditoría');
    const antes = delBot().length;
    await bot({ callback_query: { id: 'x1', data: boton.callback_data, message: { chat: { id: Number(TEST_ARGOS_CHAT) } } } });
    const d = delBot().slice(antes).find((m: any) => m.url.endsWith('/sendMessage'))!.cuerpo;
    expect(d.text).toContain('Adjuntamos la propuesta de auditoría.');
    expect(d.text).toContain('Propuesta EY.pdf');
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
    expect(r.respuesta).toContain('Confirmamos el auspicio');
    expect(r.respuesta).not.toMatch(/<\/?b>/);
    expect(server.ediciones.gemini.length).toBe(antes);
  });
});
