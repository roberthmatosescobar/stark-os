// ARGOS 0.69 · Compromisos automáticos. Datos 100 % sintéticos (dominios .test, RUC ficticios, Gemini simulado).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
// @ts-expect-error módulo JS de pruebas
import { startServer, TEST_ARGOS_MAIL_TOKEN, TEST_ARGOS_BOT_TOKEN, TEST_ARGOS_CHAT } from '../server.mjs';
import { normalizar, validarPropuesta } from '../../worker/argos-compromisos';

describe('Validación de propuestas (pura)', () => {
  const correo = {
    fecha: '2026-12-21T10:00:00Z',
    asunto: 'Cotización',
    texto: 'Hola, por favor envíen la propuesta el 28 de diciembre. Gracias.',
  };
  it('exige que la cita esté en el correo y solo acepta la fecha si la cita la menciona', () => {
    expect(
      validarPropuesta(
        {
          parte: 'caene',
          tipo: 'entregable',
          descripcion: 'Enviar la propuesta',
          fecha: '2026-12-28',
          cita: 'envíen la propuesta el 28 de diciembre',
        },
        correo,
      )?.fecha,
    ).toBe('2026-12-28');
    expect(
      validarPropuesta(
        {
          parte: 'caene',
          tipo: 'entregable',
          descripcion: 'Enviar la propuesta',
          fecha: '2026-12-28',
          cita: 'por favor envíen la propuesta',
        },
        correo,
      )?.fecha,
    ).toBeNull();
    expect(
      validarPropuesta(
        {
          parte: 'caene',
          tipo: 'entregable',
          descripcion: 'Enviar la propuesta',
          fecha: null,
          cita: 'envíen el contrato firmado',
        },
        correo,
      ),
    ).toBeNull();
    expect(
      validarPropuesta(
        {
          parte: 'otro',
          tipo: 'entregable',
          descripcion: 'Enviar la propuesta',
          cita: 'envíen la propuesta',
        },
        correo,
      ),
    ).toBeNull();
    expect(
      validarPropuesta(
        {
          parte: 'caene',
          tipo: 'raro',
          descripcion: 'Enviar la propuesta',
          fecha: '2031-01-01',
          cita: 'ENVIEN la propuesta el 28',
        },
        correo,
      ),
    ).toMatchObject({ tipo: 'seguimiento', fecha: null });
    expect(normalizar('  «Envíen»   LA  propuesta ')).toBe('envien la propuesta');
  });
});

let server: any;
let cookie = '';
const mail = (ruta: string, body: unknown) =>
  fetch(server.url + ruta, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${TEST_ARGOS_MAIL_TOKEN}`,
    },
    body: JSON.stringify(body),
  }).then((r) => r.json() as Promise<any>);
const priv = (ruta: string, init: RequestInit = {}) =>
  fetch(server.url + ruta, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Origin: server.url,
      Cookie: cookie,
      ...(init.headers ?? {}),
    },
  }).then(async (r) => ({ status: r.status, body: (await r.json()) as any }));
const claveBot = createHash('sha256').update(`stark-os:argos-telegram:${TEST_ARGOS_BOT_TOKEN}`).digest('base64url');
const bot = (update: unknown) =>
  fetch(server.url + '/api/argos-telegram', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Telegram-Bot-Api-Secret-Token': claveBot,
    },
    body: JSON.stringify(update),
  });
const delBot = () => server.ediciones.telegram.filter((m: any) => m.url.includes(TEST_ARGOS_BOT_TOKEN));
const cron = () => fetch(`${server.url}/__scheduled?cron=${encodeURIComponent('*/30 * * * *')}`);
const llamadasG = () => server.ediciones.gemini.filter((g: any) => g.cuerpo?.contents?.[0]?.parts?.[0]?.text?.startsWith('STARK-ARGOS-COMPROMISOS'));
// Las tareas del cron corren después de responder (waitUntil): se espera a que terminen.
const esperar = async (listo: () => Promise<boolean>, ms = 20_000) => {
  for (const fin = Date.now() + ms; Date.now() < fin; await new Promise((r) => setTimeout(r, 300))) if (await listo()) return;
};
const hace = (dias: number) => new Date(Date.now() - dias * 864e5).toISOString();

beforeAll(async () => {
  server = await startServer(8931);
  cookie = server.crearSesion();
  await priv('/api/private/argos/importar', {
    method: 'POST',
    body: JSON.stringify({
      filas: [
        {
          empresa: 'CC',
          documento: 'CC-E001-9',
          tipo: 'FE',
          fecha: '2026-03-01',
          ruc: '20000000009',
          cliente: 'Empresa Sintética S.A.',
          grupo: 'G9',
          clase: 'organizacion',
          moneda: 'PEN',
          total: '1180',
          igv: '180',
        },
      ],
    }),
  });
  await priv('/api/private/argos/expediente', {
    method: 'POST',
    body: JSON.stringify({
      grupo: 'G9',
      contactos: [
        {
          id: 'g9-ana',
          nombre: 'Ana Sintética',
          correo: 'ana@empresa9.test',
          fuente: 'Prueba',
        },
      ],
    }),
  });
  const base = {
    responsable: 'Socio Dos',
    carpeta: 'INBOX',
    direccion: 'entrante',
    de_nombre: 'Ana',
    de_correo: 'ana@empresa9.test',
    etiquetas: [],
    adjuntos: [],
  };
  await mail('/api/argos-mail/mensaje', {
    ...base,
    buzon: 'socio.dos@caene.org.pe',
    uid: 1,
    message_id: '<c1@empresa9.test>',
    fecha: hace(1),
    para: ['socio.dos@caene.org.pe'],
    asunto: 'Taller sintético',
    extracto: 'Hola, ¿nos ayudan? Por favor envíen la cotización del taller el próximo viernes.',
  });
  // La misma copia en otro buzón: se revisa una sola vez.
  await mail('/api/argos-mail/mensaje', {
    ...base,
    buzon: 'socio.tres@caene.org.pe',
    responsable: 'Socio Tres',
    uid: 1,
    message_id: '<c1@empresa9.test>',
    fecha: hace(1),
    para: ['socio.tres@caene.org.pe'],
    asunto: 'Taller sintético',
    extracto: 'Hola, ¿nos ayudan? Por favor envíen la cotización del taller el próximo viernes.',
  });
  await mail('/api/argos-mail/mensaje', {
    ...base,
    buzon: 'socio.dos@caene.org.pe',
    uid: 2,
    message_id: '<c2@empresa9.test>',
    fecha: hace(2),
    para: ['socio.dos@caene.org.pe'],
    asunto: 'Orden sintética',
    extracto: 'Les enviaremos la OC firmada. ¿Nos confirman el monto?',
  });
  // Un dominio sin organización en ARGOS, pero al que CAENE ya escribió: entra y se enlaza al confirmar.
  const socio = { ...base, buzon: 'socio.dos@caene.org.pe', para: ['socio.dos@caene.org.pe'] };
  await mail('/api/argos-mail/mensaje', { ...socio, carpeta: 'Sent', uid: 7, message_id: '<s7@caene.test>', direccion: 'saliente', fecha: hace(30), de_correo: 'socio.dos@caene.org.pe', para: ['luis@nuevo9.test'], asunto: 'Propuesta sintética', extracto: 'Adjunto la propuesta.' });
  await mail('/api/argos-mail/mensaje', { ...socio, uid: 4, message_id: '<c4@nuevo9.test>', fecha: hace(3), de_nombre: 'Luis', de_correo: 'luis@nuevo9.test', asunto: 'Contrato sintético', extracto: '¿Nos ayudan? Por favor envíen el contrato sintético firmado.' });
  // Un boletín al que nunca se escribió y un aviso automático: no entran aunque pidan algo.
  await mail('/api/argos-mail/mensaje', { ...socio, uid: 5, message_id: '<c5@boletin9.test>', fecha: hace(1), de_correo: 'info@boletin9.test', asunto: 'BOLETIN-FUERA', extracto: '¿Te interesa? Por favor envíen el contrato sintético firmado.' });
  await mail('/api/argos-mail/mensaje', { ...socio, uid: 6, message_id: '<c6@nuevo9.test>', fecha: hace(1), de_correo: 'no-reply@nuevo9.test', asunto: 'AUTOMATICO-FUERA', extracto: '¿Nos confirma? Envíen el formulario.' });
  await mail('/api/argos-mail/mensaje', {
    ...base,
    buzon: 'socio.dos@caene.org.pe',
    uid: 3,
    message_id: '<c3@empresa9.test>',
    fecha: hace(20),
    para: ['socio.dos@caene.org.pe'],
    asunto: 'Antiguo sintético',
    extracto: '¿Nos envían el informe?',
  });
}, 120_000);
afterAll(() => server?.stop());

describe('Compromisos automáticos (cron, bot y STARK OS)', () => {
  it('propone solo lo que sostiene el correo, sin inventar fechas, y no repite correos', { timeout: 60_000 }, async () => {
    await cron();
    await esperar(async () => delBot().filter((m: any) => m.cuerpo?.text?.includes('¿Es un compromiso?')).length >= 3);
    const llamadas = llamadasG();
    expect(llamadas).toHaveLength(1);
    const prompt = llamadas[0].cuerpo.contents[0].parts[0].text as string;
    expect(prompt).toContain('CORREO 2');
    expect(prompt).toContain('CORREO 3');
    expect(prompt).not.toContain('CORREO 4'); // ni la copia, ni el correo de hace 20 días, ni el boletín, ni el automático
    expect(prompt).not.toContain('Antiguo sintético');
    expect(prompt).not.toContain('BOLETIN-FUERA');
    expect(prompt).not.toContain('AUTOMATICO-FUERA');
    const r = (await priv('/api/private/argos/propuestos')).body.propuestos;
    expect(r.map((p: any) => [p.descripcion, p.parte, p.fecha === null]).sort()).toEqual([
      ['Enviar el contrato sintético firmado', 'caene', true],
      ['Enviar la cotización sintética del taller', 'caene', false],
      ['Recibir la OC sintética firmada', 'contraparte', true],
    ]);
    const contrato = r.find((p: any) => p.descripcion.includes('contrato'));
    expect([contrato.grupo, contrato.organizacion]).toEqual(['dom:nuevo9.test', 'nuevo9.test']);
    // Responsable: el dueño del buzón que recibió el correo (cualquiera de las copias); la empresa no tiene responsable de CAENE.
    expect(['Socio Dos', 'Socio Tres']).toContain(r.find((p: any) => p.parte === 'caene').responsable);
    expect(r.find((p: any) => p.parte === 'contraparte').responsable).toBeNull();
    // El bot pregunta por cada una con botones de confirmar y descartar.
    const preguntas = delBot().filter((m: any) => m.cuerpo?.text?.includes('¿Es un compromiso?'));
    expect(preguntas).toHaveLength(3);
    const delTaller = preguntas.find((m: any) => m.cuerpo.text.includes('taller'));
    expect(JSON.stringify(delTaller.cuerpo.reply_markup)).toContain('cp:si:pc-');
    // Sin organización conocida, el bot manda a confirmar en STARK OS (ahí se elige la organización).
    const delContrato = preguntas.find((m: any) => m.cuerpo.text.includes('contrato'));
    expect(delContrato.cuerpo.text).toContain('aún no está enlazado');
    expect(JSON.stringify(delContrato.cuerpo.reply_markup)).not.toContain('cp:si:');
    // Las propuestas no cuentan en el seguimiento hasta confirmarlas.
    const s = (await priv('/api/private/argos/seguimiento')).body;
    expect(JSON.stringify(s.compromisos ?? [])).not.toContain('sintética del taller');
    // Una segunda corrida no vuelve a gastar cuota.
    await cron();
    await new Promise((r) => setTimeout(r, 4000));
    expect(llamadasG()).toHaveLength(1);
  });

  it('confirmar desde el bot la vuelve compromiso; descartar desde STARK OS la saca; nadie más decide', async () => {
    const r = (await priv('/api/private/argos/propuestos')).body.propuestos;
    const taller = r.find((p: any) => p.descripcion.includes('taller'));
    const oc = r.find((p: any) => p.descripcion.includes('OC'));
    const otro = {
      callback_query: {
        id: 'x1',
        data: `cp:si:${taller.id}`,
        message: { chat: { id: 999 } },
      },
    };
    await bot(otro); // otro chat: se ignora
    expect((await priv('/api/private/argos/propuestos')).body.propuestos).toHaveLength(3);
    await bot({
      callback_query: {
        id: 'x2',
        data: `cp:si:${taller.id}`,
        message: { chat: { id: Number(TEST_ARGOS_CHAT) } },
      },
    });
    expect(delBot().at(-1).cuerpo.text).toContain('Confirmado');
    const d = await priv('/api/private/argos/propuesto', {
      method: 'POST',
      body: JSON.stringify({ id: oc.id, accion: 'descartar' }),
    });
    expect(d.body.estado).toBe('descartado');
    expect(
      (
        await priv('/api/private/argos/propuesto', {
          method: 'POST',
          body: JSON.stringify({ id: oc.id, accion: 'confirmar' }),
        })
      ).status,
    ).toBe(400);
    expect((await priv('/api/private/argos/propuestos')).body.propuestos).toHaveLength(1);
    // El del dominio nuevo pide la organización; con ella, ARGOS aprende el dominio y enlaza sus correos.
    const contrato = (await priv('/api/private/argos/propuestos')).body.propuestos[0];
    const sinOrg = await priv('/api/private/argos/propuesto', { method: 'POST', body: JSON.stringify({ id: contrato.id, accion: 'confirmar' }) });
    expect(sinOrg.status).toBe(400);
    expect(JSON.stringify(sinOrg.body)).toContain('Elige a qué organización');
    expect((await priv('/api/private/argos/propuesto', { method: 'POST', body: JSON.stringify({ id: contrato.id, accion: 'confirmar', grupo: 'NO-EXISTE' }) })).status).toBe(400);
    expect((await priv('/api/private/argos/propuesto', { method: 'POST', body: JSON.stringify({ id: contrato.id, accion: 'confirmar', grupo: 'G9' }) })).body.estado).toBe('pendiente');
    expect((await priv('/api/private/argos/propuestos')).body.propuestos).toHaveLength(0);
    expect(JSON.stringify((await priv('/api/private/argos/org/G9')).body)).toContain('Enviar el contrato sintético firmado');
    const nuevo = await mail('/api/argos-mail/mensaje', { responsable: 'Socio Dos', carpeta: 'INBOX', direccion: 'entrante', de_nombre: 'Luis', etiquetas: [], adjuntos: [], buzon: 'socio.dos@caene.org.pe', uid: 8, message_id: '<c8@nuevo9.test>', fecha: hace(0), de_correo: 'luis@nuevo9.test', para: ['socio.dos@caene.org.pe'], asunto: 'Otro sintético', extracto: 'Gracias.' });
    expect(nuevo.grupo).toBe('G9');
    const ficha = (await priv('/api/private/argos/org/G9')).body;
    const obl = JSON.stringify(ficha);
    expect(obl).toContain('Enviar la cotización sintética del taller');
  });
});
