// ARGOS Mail, seguimiento y bot de ARGOS. Datos 100 % sintéticos (dominios .test, RUC ficticios).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
// @ts-expect-error módulo JS de pruebas
import { startServer, TEST_ARGOS_MAIL_TOKEN, TEST_ARGOS_BOT_TOKEN, TEST_ARGOS_CHAT } from '../server.mjs';
// @ts-expect-error módulo JS del lector
import { adjuntoUtil, carpetasPermitidas, clasificar, etiquetas, firma } from '../../herramientas/argos-mail/clasificar.mjs';
import { asuntoBase, datosDeFirma, diasHabiles, nivel, sinRespuesta, tocaAvisar } from '../../worker/argos-seguimiento';

describe('Seguimiento (puro)', () => {
  it('días hábiles, niveles escalonados y cuándo avisar', () => {
    expect(diasHabiles('2026-12-18', '2026-12-22')).toBe(2); // vie → mar: lun y mar
    expect(nivel('2026-12-30', '2026-12-23')).toBe('por_vencer');
    expect(nivel('2027-01-09', '2026-12-23')).toBeNull();
    expect(nivel('2026-12-23', '2026-12-23')).toBe('hoy');
    expect(nivel('2026-12-20', '2026-12-23')).toBe('atrasado');
    expect(nivel('2026-12-10', '2026-12-23')).toBe('critico');
    expect(['2026-12-30', '2026-12-26', '2026-12-23', '2026-12-22'].map((f) => tocaAvisar(f, '2026-12-23'))).toEqual([true, true, true, true]);
    expect(tocaAvisar('2026-12-28', '2026-12-23')).toBe(false);
  });
  it('agrupa respuestas y reenvíos, y detecta lo que espera respuesta de CAENE', () => {
    expect(asuntoBase('RE: RV: Fw:  Orden de compra 123')).toBe('orden de compra 123');
    const c = (direccion: 'entrante' | 'saliente', fecha: string, hilo: string, responsable = 'Socio Dos', masivo = 0) => ({
      hilo,
      direccion,
      fecha,
      masivo,
      responsable,
      grupo: 'G1',
      asunto: hilo,
      de_correo: 'x@empresa.test',
      dominio: 'empresa.test',
    });
    const r = sinRespuesta(
      [
        c('entrante', '2026-12-10T10:00:00Z', 'a'),
        c('saliente', '2026-12-11T10:00:00Z', 'a'), // respondido
        c('entrante', '2026-12-15T10:00:00Z', 'b'),
        c('entrante', '2026-12-15T10:00:30Z', 'b', 'Socio Tres'), // misma copia en otro buzón
        c('entrante', '2026-12-22T10:00:00Z', 'c'), // aún no cumple 2 días hábiles
        c('entrante', '2026-12-01T10:00:00Z', 'd', 'Socio Dos', 1), // masivo
      ],
      '2026-12-23',
    );
    expect(r.map((x) => [x.hilo, x.responsables.sort(), x.dias_habiles])).toEqual([['b', ['Socio Dos', 'Socio Tres'], 6]]);
  });
  it('solo cuenta seguimiento con empresas: ni publicidad, ni avisos automáticos, ni correos internos', () => {
    const base = { direccion: 'entrante', fecha: '2026-12-10T10:00:00Z', masivo: 0, responsable: 'Socio Dos', asunto: 'x' };
    const r = sinRespuesta(
      [
        { ...base, hilo: 'cliente', grupo: 'G1', de_correo: 'ana@empresa.test', dominio: 'empresa.test' }, // organización de ARGOS
        { ...base, hilo: 'publicidad', grupo: null, de_correo: 'ofertas@tienda.test', dominio: 'tienda.test' }, // nunca le escribimos
        { ...base, hilo: 'prospecto', grupo: null, de_correo: 'luis@prospecto.test', dominio: 'prospecto.test', fecha: '2026-12-11T10:00:00Z' },
        { ...base, hilo: 'prospecto', grupo: null, de_correo: 'socio@caene.test', dominio: 'prospecto.test', direccion: 'saliente', fecha: '2026-12-10T09:00:00Z' }, // CAENE ya escribió
        { ...base, hilo: 'aviso', grupo: 'G1', de_correo: 'no-reply@empresa.test', dominio: 'empresa.test' }, // automático
        { ...base, hilo: 'interno', grupo: null, de_correo: 'socio@caene.test', dominio: null }, // entre socios
      ] as any,
      '2026-12-23',
    );
    expect(r.map((x) => x.hilo).sort()).toEqual(['cliente', 'prospecto']);
  });
});

describe('Seguimiento cruzado (puro)', () => {
  const base = { direccion: 'entrante', masivo: 0, responsable: 'Socio Dos', grupo: 'G1', de_correo: 'ana@empresa.test', dominio: 'empresa.test' };
  it('no es pendiente si la empresa cierra, entrega lo pedido, reacciona o responde sola', () => {
    const casos = [
      ['cierre', 'Muchas gracias, Franco. Te aviso cualquier duda. Saludos.'],
      ['entrega', 'Estimado: Detallo los datos solicitados: 1. DNI 00000000 2. Placa ABC-123'],
      ['reaccion', '[like] Ana Sintética reacted to your message: ____'],
      ['recibido', 'Recibido, muchas gracias. El lun, 1 dic 2026, Socio Dos escribió: > ¿Pueden confirmar?'],
    ] as const;
    const r = sinRespuesta(casos.map(([hilo, extracto]) => ({ ...base, hilo, fecha: '2026-12-01T10:00:00Z', asunto: hilo, extracto })) as any, '2026-12-23');
    expect(r).toEqual([]);
    expect(sinRespuesta([{ ...base, hilo: 'auto', fecha: '2026-12-01T10:00:00Z', asunto: 'Respuesta automática: Re: Auspicio', extracto: 'Me encuentro fuera de oficina' }] as any, '2026-12-23')).toEqual([]);
  });
  it('sí es pendiente si la empresa pide algo y nadie de CAENE le escribió después, desde ningún buzón ni asunto', () => {
    const pide = { ...base, hilo: 'contrato', fecha: '2026-12-01T10:00:00Z', asunto: 'RE: Propuesta 2027', extracto: 'Adjunto el contrato firmado. Por favor, podrían coordinar el recojo del ejemplar.' };
    expect(sinRespuesta([pide] as any, '2026-12-23').map((x) => x.hilo)).toEqual(['contrato']);
    // Otro socio le escribió a la empresa después, con otro asunto: ya está atendido.
    const otro = { ...base, hilo: 'otro', direccion: 'saliente', responsable: 'Socio Tres', fecha: '2026-12-03T10:00:00Z', asunto: 'Recojo del contrato', para: '["ana@empresa.test"]' };
    expect(sinRespuesta([pide, otro] as any, '2026-12-23')).toEqual([]);
  });
});

describe('Seguimiento: lo que CAENE no puede olvidar (puro)', () => {
  const e = (x: Record<string, unknown>) => ({ direccion: 'entrante', masivo: 0, responsable: 'Socio Dos', grupo: null, fecha: '2026-12-21T10:00:00Z', ...x });
  it('un pedido dirigido a CAENE por su nombre, aunque sea la primera vez que escriben (evaluación de proveedor)', () => {
    const r = sinRespuesta([e({ hilo: 'ev', asunto: 'RE: Solicitud documentos CORPORACION CAENE S.A.C.', de_correo: 'ana@mx.empresa.test', dominio: 'mx.empresa.test', extracto: 'Estimado proveedor, ¿nos podrían confirmar si revisaron los formatos y avanzar con la documentación?' })] as any, '2026-12-24');
    expect(r.map((x) => [x.hilo, x.motivo])).toEqual([['ev', 'pedido']]);
  });
  it('un enlace de pago reenviado sale el mismo día como «por hacer»; la publicidad de enlaces de pago no', () => {
    const r = sinRespuesta(
      [
        e({ hilo: 'pago', fecha: '2026-12-24T14:00:00Z', asunto: 'Fwd: Enlace de pago disponible para la compra de boletos', de_correo: 'agente@agencia.test', dominio: 'agencia.test', extracto: 'Hola, el link de pago para que tengas visibilidad.' }),
        e({ hilo: 'publi', asunto: '¡Crea tu primer link de pago!', de_correo: 'info@pagos.test', dominio: 'pagos.test', extracto: 'Descubre cómo cobrar con un link de pago.', masivo: 1 }),
        e({ hilo: 'agencia', fecha: '2026-12-22T10:00:00Z', asunto: 'Re: Solicitud de pasajes CAENE', de_correo: 'agente@agencia.test', dominio: 'agencia.test', extracto: 'Te comparto los tickets.' }),
        e({ hilo: 'personal', asunto: 'AVISO DE VENCIMIENTO DE CUOTA - programa de estudios', de_correo: 'pagos@universidad.test', dominio: 'universidad.test', extracto: 'Su cuota vence el 30 de diciembre.' }),
      ] as any,
      '2026-12-24',
    );
    expect(r.filter((x) => x.motivo === 'accion').map((x) => [x.hilo, x.nivel])).toEqual([['pago', 'critico']]); // la cuota personal no aparece
    expect(r.map((x) => x.hilo)).not.toContain('personal');
  });
  it('la publicidad de una universidad cliente («tu beneficio vence hoy», «últimas horas») no es «por hacer»', () => {
    const base = { de_correo: 'promo@universidad.test', dominio: 'universidad.test' };
    const r = sinRespuesta(
      [
        e({ ...base, hilo: 'caene', fecha: '2026-12-01T10:00:00Z', asunto: 'Convenio CAENE', extracto: 'Propuesta de convenio con CAENE.' }),
        e({ ...base, hilo: 'p1', fecha: '2026-12-29T10:00:00Z', asunto: '⏰ Ana, ¡ÚLTIMAS HORAS! Tu beneficio vence hoy 29/12: mira tus cursos virtuales', extracto: 'Aprovecha.' }),
        e({ ...base, hilo: 'p2', fecha: '2026-12-27T10:00:00Z', asunto: '⏰ Ana, ¡HOY es el último día! Aprovecha tu beneficio hasta agotar cupos', extracto: 'Vence hoy.' }),
      ] as any,
      '2026-12-30',
    );
    expect(r.filter((x) => x.motivo === 'accion')).toEqual([]);
  });
  it('un enlace de pago ya no es «por hacer» si después llegan los boletos o la tarjeta de embarque de esa marca', () => {
    const pago = e({ hilo: 'pago', fecha: '2026-12-24T14:00:00Z', asunto: 'Fwd: Enlace de pago disponible para la compra de boletos de AEROSINT.', de_correo: 'agente@agencia.test', dominio: 'agencia.test', extracto: 'Hola, el link de pago.' });
    const embarque = e({ hilo: 'emb', direccion: 'entrante', fecha: '2026-12-26T10:00:00Z', asunto: 'Aquí está la tarjeta de embarque para Cusco', de_correo: 'info@aerosint.test', dominio: 'aerosint.test', extracto: 'Tu vuelo.', masivo: 1 });
    const otra = e({ hilo: 'otra', direccion: 'entrante', fecha: '2026-12-26T10:00:00Z', asunto: 'Tu tarjeta de embarque', de_correo: 'info@otraaerolinea.test', dominio: 'otraaerolinea.test', extracto: 'Tu vuelo.', masivo: 1 });
    const agencia = e({ hilo: 'agencia', fecha: '2026-12-22T10:00:00Z', asunto: 'Re: Solicitud de pasajes CAENE', de_correo: 'agente@agencia.test', dominio: 'agencia.test', extracto: 'Te comparto los tickets.' });
    expect(sinRespuesta([agencia, pago, otra] as any, '2026-12-30').filter((x) => x.motivo === 'accion').map((x) => x.hilo)).toEqual(['pago']);
    expect(sinRespuesta([agencia, pago, embarque] as any, '2026-12-30').filter((x) => x.motivo === 'accion')).toEqual([]);
  });
  it('orden: pagos y plazos primero; luego del más reciente al más antiguo', () => {
    const base = { grupo: 'G9', de_correo: 'ana@empresa.test', dominio: 'empresa.test', asunto: 'RE: Propuesta', extracto: '¿Podrían confirmarnos?' };
    const r = sinRespuesta(
      [
        e({ ...base, hilo: 'viejo', fecha: '2026-11-02T10:00:00Z', asunto: 'RE: Propuesta vieja' }),
        e({ ...base, hilo: 'nuevo', fecha: '2026-12-18T10:00:00Z', asunto: 'RE: Propuesta nueva' }),
        e({ ...base, hilo: 'pago', fecha: '2026-12-01T10:00:00Z', asunto: 'Enlace de pago de la inscripción CAENE', extracto: 'Link de pago disponible.' }),
      ] as any,
      '2026-12-24',
    );
    expect(r.map((x) => x.hilo)).toEqual(['pago', 'nuevo', 'viejo']);
  });
  it('en un auspicio, el traspaso a otra persona queda en manos de CAENE; un «gracias, recibido» no', () => {
    const base = { grupo: 'G9', de_correo: 'gerente@instituto.test', dominio: 'instituto.test' };
    const r = sinRespuesta(
      [
        e({ ...base, hilo: 'auspicio', asunto: 'RE: Coordinación de auspicio', extracto: 'Estimado Roberth, muchas gracias por tu comunicación, te pongo en contacto con Claudio, que estará coordinando los siguientes pasos.' }),
        e({ ...base, hilo: 'recibido', asunto: 'RE: Propuesta 2027', extracto: 'Estimado Roberth, muchas gracias, recibido.' }),
      ] as any,
      '2026-12-24',
    );
    expect(r.map((x) => x.hilo)).toEqual(['auspicio']);
  });
});

describe('Cargos desde la firma (puro)', () => {
  it('toma la línea bajo el nombre como cargo y el teléfono; corta la respuesta citada', () => {
    const texto = 'Estimados, adjunto la OC.\n\nSaludos,\nAna María Sintética\nJefa de Compras\nEmpresa Sintética S.A.\nCel. +51 900 000 001\n\nEl lun, 1 dic 2026, Socio Dos escribió:\n> Hola Ana\n> Socio Dos\n> Director';
    const f = firma(texto);
    expect(f).toContain('Jefa de Compras');
    expect(f).not.toContain('Director');
    expect(datosDeFirma(f, 'Ana María Sintética')).toEqual({ cargo: 'Jefa de Compras', telefono: '+51 900 000 001' });
  });
  it('si no está seguro, no inventa', () => {
    expect(datosDeFirma('Saludos\nAna Sintética\nav. Siempre Viva 123', 'Ana Sintética').cargo).toBeNull();
    expect(datosDeFirma('Gracias\nEquipo de ventas', 'Ana Sintética')).toEqual({ cargo: null, telefono: null });
    expect(datosDeFirma(null, 'Ana Sintética')).toEqual({ cargo: null, telefono: null });
  });
});

describe('Clasificador del lector (puro)', () => {
  const env = { sent_mailbox: 'INBOX.Sent', junk_mailbox: 'INBOX.Junk', trash_mailbox: 'INBOX.Trash', drafts_mailbox: 'INBOX.Drafts' };
  it('nunca abre Spam, Papelera, Borradores ni carpetas sospechosas; sí Entrada, Enviados y empresas', () => {
    const todas = ['INBOX', 'INBOX.Drafts', 'INBOX.Sent', 'INBOX.Junk', 'INBOX.Trash', 'INBOX.SPAM viejo', 'INBOX.Phishing reportado', 'INBOX.AAP - Empresa Sintética', 'INBOX.Eliminados 2020'];
    expect(carpetasPermitidas(todas, env)).toEqual(['INBOX', 'INBOX.Sent', 'INBOX.AAP - Empresa Sintética']);
  });
  it('lo personal no sale; conversación con empresa sí; masivo solo si trae un documento', () => {
    const base = { carpeta: 'INBOX', env, para: ['socio.uno@caene.org.pe'], cc: [], texto: '', adjuntos: [], cabeceras: {} };
    expect(clasificar({ ...base, de: 'amigo@gmail.com', asunto: 'Cumpleaños el sábado' }).relevante).toBe(false);
    // Una reserva de pasajes de un remitente automático sí entra: prueba que la compra se hizo.
    expect(clasificar({ ...base, de: 'noreply@reservas.test', asunto: 'Booking/Listing Confirmation', texto: 'Referencia de reserva: ABC123', cabeceras: {} })).toMatchObject({ relevante: true, etiquetas: ['viaje'] });
    expect(clasificar({ ...base, de: 'noreply@tienda.test', asunto: 'Ofertas de la semana', cabeceras: {} }).relevante).toBe(false);
    expect(etiquetas('RE: CONFIRMACION DE FNE | se ha otorgado conformidad a la(s) factura(s)')).toContain('pago');
    expect(clasificar({ ...base, de: 'ana@empresa.test', asunto: 'Reunión de auspicio' })).toMatchObject({ relevante: true, direccion: 'entrante', etiquetas: ['propuesta'] });
    expect(clasificar({ ...base, de: 'news@tienda.test', asunto: 'Ofertas', cabeceras: { 'list-unsubscribe': '<x>' } }).relevante).toBe(false);
    expect(
      clasificar({ ...base, de: 'no-reply@portal.test', asunto: 'Nuevo comentario en Factura E001-9', adjuntos: [{ nombre: 'factura.pdf', bytes: 1000 }], cabeceras: {} }),
    ).toMatchObject({ relevante: true, masivo: true, etiquetas: ['factura'] });
    expect(clasificar({ ...base, carpeta: 'INBOX.Sent', de: 'socio.uno@caene.org.pe', para: ['ana@empresa.test'], asunto: 'RE: OC 4600000001' })).toMatchObject({
      relevante: true,
      direccion: 'saliente',
    });
    expect(clasificar({ ...base, carpeta: 'INBOX.AAP - Empresa', de: 'amigo@gmail.com', asunto: 'hola' }).relevante).toBe(true);
    // Solo PDF de verdad: ni fotos, ni videos, ni un .exe renombrado a .pdf.
    const pdf = new TextEncoder().encode('%PDF-1.4 x');
    expect(adjuntoUtil({ nombre: 'OC.pdf', bytes: 10, contenido: pdf })).toBe(true);
    expect(adjuntoUtil({ nombre: 'foto.jpg', bytes: 10 })).toBe(false);
    expect(adjuntoUtil({ nombre: 'video.mp4', bytes: 10 })).toBe(false);
    expect(adjuntoUtil({ nombre: 'falso.pdf', bytes: 10, contenido: new TextEncoder().encode('MZ....') })).toBe(false);
    expect(etiquetas('Adjunto la HES 1011000001 y la orden de compra')).toEqual(['oc', 'hes']);
  });
});

let server: any;
let cookie = '';
const mail = (ruta: string, init: RequestInit = {}, token = TEST_ARGOS_MAIL_TOKEN) =>
  fetch(server.url + ruta, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } }).then(async (r) => ({
    status: r.status,
    body: (await r.json().catch(() => ({}))) as any,
  }));
const priv = (ruta: string, init: RequestInit = {}) =>
  fetch(server.url + ruta, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie, ...(init.headers ?? {}) } }).then(async (r) => (await r.json()) as any);
const claveBot = createHash('sha256').update(`stark-os:argos-telegram:${TEST_ARGOS_BOT_TOKEN}`).digest('base64url');
const bot = (update: unknown, clave = claveBot) =>
  fetch(server.url + '/api/argos-telegram', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': clave }, body: JSON.stringify(update) });
const delBot = () => server.ediciones.telegram.filter((m: any) => m.url.includes(TEST_ARGOS_BOT_TOKEN));

beforeAll(async () => {
  server = await startServer(8874);
  cookie = server.crearSesion();
  // Base sintética: una empresa con factura, contacto (su dominio enlaza los correos) y un compromiso atrasado de Socio Dos.
  await priv('/api/private/argos/importar', {
    method: 'POST',
    body: JSON.stringify({
      filas: [{ empresa: 'CC', documento: 'CC-E001-1', tipo: 'FE', fecha: '2026-03-01', ruc: '20000000001', cliente: 'Empresa Sintética S.A.', grupo: 'G1', clase: 'organizacion', moneda: 'PEN', total: '11800', igv: '1800' }],
    }),
  });
  await priv('/api/private/argos/expediente', {
    method: 'POST',
    body: JSON.stringify({
      grupo: 'G1',
      contactos: [{ id: 'g1-ana', nombre: 'Ana Sintética', correo: 'ana@empresa.test', fuente: 'Prueba' }],
      obligaciones: [{ id: 'g1-oc', tipo: 'documento', parte: 'caene', descripcion: 'Pedir la OC sintética', fecha: '2026-01-05', estado: 'pendiente', responsable: 'Socio Dos' }],
    }),
  });
}, 120_000);
afterAll(() => server?.stop());

describe('ARGOS Mail (API del lector)', () => {
  it('sin el token correcto no entra nada', async () => {
    expect((await mail('/api/argos-mail/conocidos', { method: 'POST', body: '{}' }, 'otro-token-cualquiera-de-mas-de-32-caracteres')).status).toBe(401);
    expect((await fetch(server.url + '/api/argos-mail/conocidos', { method: 'POST' })).status).toBe(401);
  });

  it('guarda el correo, lo enlaza a la empresa por su dominio, pide solo los adjuntos que faltan y no duplica', async () => {
    const pdf = new TextEncoder().encode('%PDF-1.4 oc sintetica %%EOF');
    const sha = createHash('sha256').update(pdf).digest('hex');
    const msg = {
      buzon: 'socio.dos@caene.org.pe',
      responsable: 'Socio Dos',
      carpeta: 'INBOX',
      uid: 41,
      message_id: '<m1@empresa.test>',
      direccion: 'entrante',
      fecha: '2026-12-01T15:00:00Z',
      de_nombre: 'Ana',
      de_correo: 'ana@empresa.test',
      para: ['socio.dos@caene.org.pe'],
      asunto: 'Orden de compra 4600000001',
      extracto: 'Adjuntamos la OC.',
      etiquetas: ['oc'],
      adjuntos: [{ nombre: 'OC.pdf', bytes: pdf.length, mime: 'application/pdf', sha }],
    };
    const r = (await mail('/api/argos-mail/mensaje', { method: 'POST', body: JSON.stringify(msg) })).body;
    expect(r).toMatchObject({ grupo: 'G1', adjuntos_faltantes: [sha] });
    const put = await fetch(`${server.url}/api/argos-mail/archivo/${sha}`, { method: 'PUT', headers: { Authorization: `Bearer ${TEST_ARGOS_MAIL_TOKEN}`, 'Content-Type': 'application/pdf' }, body: pdf });
    expect(put.status).toBe(200);
    expect((await mail('/api/argos-mail/mensaje', { method: 'POST', body: JSON.stringify(msg) })).body.adjuntos_faltantes).toEqual([]);
    expect((await mail('/api/argos-mail/conocidos', { method: 'POST', body: JSON.stringify({ buzon: 'socio.dos@caene.org.pe', carpeta: 'INBOX' }) })).body.uids).toEqual([41]);
    expect((await mail('/api/argos-mail/mensaje', { method: 'POST', body: JSON.stringify({ ...msg, buzon: 'alguien@otro.test' }) })).status).toBe(400);
    const f = await priv('/api/private/argos/org/G1');
    expect(f.correos).toHaveLength(1);
    expect(f.correos[0]).toMatchObject({ asunto: 'Orden de compra 4600000001', responsable: 'Socio Dos', adjuntos: [{ sha, nombre: 'OC.pdf', disponible: true }] });
  });

  it('seguimiento: el correo sin responder y el compromiso vencido salen por responsable', async () => {
    const s = await priv('/api/private/argos/seguimiento');
    expect(s.sin_respuesta.map((x: any) => [x.asunto, x.responsables, x.nombre])).toEqual([['Orden de compra 4600000001', ['Socio Dos'], 'Empresa Sintética S.A.']]);
    expect(s.compromisos.map((x: any) => [x.descripcion, x.responsable, x.nivel])).toEqual([['Pedir la OC sintética', 'Socio Dos', 'critico']]);
    expect(s.por_responsable['Socio Dos']).toEqual({ atrasados: 0, criticos: 1, por_vencer: 0, sin_respuesta: 1 });
    // Cada buzón leído aparece con su último correo, tenga o no pendientes.
    expect(s.buzones['Socio Dos'].ultimo.slice(0, 10)).toBe('2026-12-01');
    // Atendido fuera del correo (WhatsApp): pide una nota, sale de la lista y queda registrado; se puede deshacer.
    const p = s.sin_respuesta[0];
    const marcar = (b: unknown) => fetch(`${server.url}/api/private/argos/seguimiento/atendido`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie }, body: JSON.stringify(b) });
    expect((await marcar({ hilo: p.hilo, desde: p.desde, nota: '' })).status).toBe(400);
    expect((await marcar({ hilo: p.hilo, desde: p.desde, nota: 'Confirmado por WhatsApp', asunto: p.asunto, grupo: p.grupo })).status).toBe(200);
    let s2 = await priv('/api/private/argos/seguimiento');
    expect(s2.sin_respuesta).toEqual([]);
    expect(s2.atendidos.map((a: any) => [a.asunto, a.nota])).toEqual([['Orden de compra 4600000001', 'Confirmado por WhatsApp']]);
    await marcar({ hilo: p.hilo, deshacer: true });
    s2 = await priv('/api/private/argos/seguimiento');
    expect(s2.sin_respuesta).toHaveLength(1);
    expect(s2.atendidos).toEqual([]);
    // Una respuesta desde CAENE cierra el hilo.
    await mail('/api/argos-mail/mensaje', {
      method: 'POST',
      body: JSON.stringify({ buzon: 'socio.dos@caene.org.pe', responsable: 'Socio Dos', carpeta: 'INBOX.Sent', uid: 7, message_id: '<r1@caene>', direccion: 'saliente', fecha: '2026-12-02T15:00:00Z', de_correo: 'socio.dos@caene.org.pe', para: ['ana@empresa.test'], asunto: 'RE: Orden de compra 4600000001' }),
    });
    expect((await priv('/api/private/argos/seguimiento')).sin_respuesta).toEqual([]);
  });

  it('cargos: la firma llena el cargo, el más reciente gana, lo que escribes a mano manda y re-importar no lo borra', async () => {
    const base = { buzon: 'socio.dos@caene.org.pe', responsable: 'Socio Dos', carpeta: 'INBOX', direccion: 'entrante', de_correo: 'ana@empresa.test', de_nombre: 'Ana Sintética', para: ['socio.dos@caene.org.pe'], asunto: 'Consulta' };
    const enviar = (uid: number, fecha: string, cargo: string) =>
      mail('/api/argos-mail/mensaje', { method: 'POST', body: JSON.stringify({ ...base, uid, message_id: `<c${uid}@empresa.test>`, fecha, firma: `Saludos\nAna Sintética\n${cargo}` }) });
    const ana = async () => (await priv('/api/private/argos/org/G1')).contactos.find((c: any) => c.id === 'g1-ana');
    await enviar(60, '2026-11-01T10:00:00Z', 'Analista de Compras');
    expect(await ana()).toMatchObject({ cargo: 'Analista de Compras', cargo_fuente: 'firma del correo del 01/11/2026' });
    await enviar(61, '2026-12-05T10:00:00Z', 'Jefa de Compras');
    await enviar(62, '2026-10-01T10:00:00Z', 'Practicante'); // más antiguo: no pisa
    expect((await ana()).cargo).toBe('Jefa de Compras');
    // Un remitente nuevo de la misma empresa entra como contacto con su fuente.
    await mail('/api/argos-mail/mensaje', { method: 'POST', body: JSON.stringify({ ...base, uid: 63, message_id: '<c63@empresa.test>', fecha: '2026-12-06T10:00:00Z', de_correo: 'luis@empresa.test', de_nombre: 'Luis Sintético', firma: 'Luis Sintético\nGerente General' }) });
    const nuevo = (await priv('/api/private/argos/org/G1')).contactos.find((c: any) => c.correo === 'luis@empresa.test');
    expect(nuevo).toMatchObject({ nombre: 'Luis Sintético', cargo: 'Gerente General', fuente: 'Remitente de correos de la empresa (desde el 06/12/2026)' });
    // A mano: manda sobre las firmas y sobre una re-importación.
    expect((await priv('/api/private/argos/contacto', { method: 'POST', body: JSON.stringify({ id: 'g1-ana', cargo: 'Gerenta de Logística', telefono: null }) })).id).toBe('g1-ana');
    await enviar(64, '2026-12-20T10:00:00Z', 'Otro Cargo');
    await priv('/api/private/argos/expediente', { method: 'POST', body: JSON.stringify({ grupo: 'G1', contactos: [{ id: 'g1-ana', nombre: 'Ana Sintética', correo: 'ana@empresa.test', fuente: 'Prueba' }] }) });
    expect(await ana()).toMatchObject({ cargo: 'Gerenta de Logística', cargo_manual: 1 });
    expect((await ana()).cargo_fuente).toMatch(/^ingresado por ti el \d\d\/\d\d\/\d{4}$/);
    expect((await priv('/api/private/argos/contacto', { method: 'POST', body: JSON.stringify({ id: 'no-existe', cargo: 'x' }) })).error).toBeTruthy();
  });

  it('una alerta de lectura o sesión vencida avisa por el bot de ARGOS', async () => {
    const antes = delBot().length;
    await mail('/api/argos-mail/corrida', { method: 'POST', body: JSON.stringify({ id: 'c1', estado: 'alerta_lectura', detalle: { x: 1 } }) });
    const m = delBot().slice(antes);
    expect(m).toHaveLength(1);
    expect(m[0].cuerpo).toMatchObject({ chat_id: TEST_ARGOS_CHAT });
    expect(m[0].cuerpo.text).toContain('se detuvo por seguridad');
  });
});

describe('Bot de ARGOS', () => {
  it('rechaza el webhook sin la clave y no responde a otros chats', async () => {
    expect((await bot({}, 'clave-falsa')).status).toBe(401);
    const antes = delBot().length;
    await bot({ message: { chat: { id: 999 }, text: '/atrasados' } });
    expect(delBot().length).toBe(antes);
  });
  it('atrasados por responsable con botón «Recordar», y la ficha de una empresa por nombre', async () => {
    await priv('/api/private/argos/expediente', {
      method: 'POST',
      body: JSON.stringify({ grupo: 'G1', obligaciones: [{ id: 'g1-oc', tipo: 'documento', parte: 'caene', descripcion: 'Pedir la OC sintética', fecha: '2026-01-05', estado: 'pendiente', responsable: 'Socio Dos' }] }),
    });
    let antes = delBot().length;
    await bot({ message: { chat: { id: Number(TEST_ARGOS_CHAT) }, text: '/atrasados' } });
    const a = delBot().slice(antes)[0].cuerpo;
    expect(a.text).toContain('<b>Socio Dos</b>');
    expect(a.text).toContain('CRÍTICO: Pedir la OC sintética');
    expect(a.reply_markup.inline_keyboard[0][0]).toMatchObject({ text: 'Recordar a Socio Dos' });
    expect(a.reply_markup.inline_keyboard[0][0].url).toMatch(/^https:\/\/wa\.me\/\?text=/);
    antes = delBot().length;
    await bot({ message: { chat: { id: Number(TEST_ARGOS_CHAT) }, text: 'sintética' } });
    const f = delBot().slice(antes)[0].cuerpo;
    expect(f.text).toContain('Empresa Sintética S.A.');
    expect(f.text).toContain('S/ 10,000');
    expect(f.text).toContain('Es facturación');
    expect(f.text).toContain('Ana Sintética');
  });
});
