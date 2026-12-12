// Motor de avisos (0.10): ARC por Telegram, Academia por ntfy, reintentos, respaldo y seguridad del webhook.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
// @ts-expect-error módulo JS de pruebas
import { startServer, TEST_TELEGRAM_CHAT, TEST_TELEGRAM_TOKEN } from '../server.mjs';

let server: any;
let cookie = '';

const llamar = (path: string, init: RequestInit = {}, conSesion = true) =>
  fetch(server.url + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', Origin: server.url, ...(conSesion ? { Cookie: cookie } : {}), ...(init.headers ?? {}) },
  }).then(async (r) => ({ status: r.status, headers: r.headers, body: (await r.json().catch(() => null)) as any }));

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function esperar(condicion: () => boolean | Promise<boolean>, ms = 10_000) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    if (await condicion()) return;
    await pausa(200);
  }
  throw new Error('Tiempo de espera agotado');
}

/** Una vuelta del motor (wrangler dev --test-scheduled) y una pausa para que termine. */
async function motor() {
  await fetch(`${server.url}/__scheduled?cron=${encodeURIComponent('* * * * *')}`);
  await pausa(1500);
}

const clave = createHash('sha256').update(`stark-os:telegram:${TEST_TELEGRAM_TOKEN}`).digest('base64url');
const webhook = (update: unknown, secreto = clave) =>
  fetch(`${server.url}/api/telegram`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secreto },
    body: JSON.stringify(update),
  }).then((r) => r.status);

const boton = (id: string, accion: string, chat = TEST_TELEGRAM_CHAT) => ({
  update_id: Date.now(),
  callback_query: {
    id: `cb-${accion}-${id}`,
    from: { id: Number(chat) },
    data: `a:${accion}:${id}`,
    message: { message_id: 7, text: 'Aviso', chat: { id: Number(chat), type: 'private' } },
  },
});
const mensaje = (texto: string, chat = TEST_TELEGRAM_CHAT) => ({
  update_id: Date.now(),
  message: { message_id: 8, text: texto, chat: { id: Number(chat), type: 'private' } },
});

const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const crear = (datos: Record<string, unknown>) => llamar('/api/private/avisos', { method: 'POST', body: JSON.stringify(datos) });
const leer = async (id: string) => (await llamar('/api/private/avisos')).body.avisos.find((a: any) => a.id === id);
const enviosCon = (texto: string) =>
  server.ediciones.telegram.filter((t: any) => t.metodo === 'sendMessage' && String(t.cuerpo.text).includes(texto));
const ntfyCon = (titulo: string) => server.ediciones.ntfy.filter((n: any) => n.title === titulo);


const ultimoBot = () => [...server.ediciones.telegram].reverse().find((t: any) => t.metodo === 'sendMessage' || t.metodo === 'editMessageText');
const datosBotones = (t: any): string[] => (t?.cuerpo.reply_markup?.inline_keyboard ?? []).flat().map((b: any) => b.callback_data);
let cbN = 0;
const callback = (data: string) =>
  webhook({
    update_id: Date.now(),
    callback_query: {
      id: `cbw-${++cbN}`,
      from: { id: Number(TEST_TELEGRAM_CHAT) },
      data,
      message: { message_id: 900 + cbN, text: 'Borrador', chat: { id: Number(TEST_TELEGRAM_CHAT), type: 'private' } },
    },
  });
/** Fecha de Lima dentro de n días, y su texto dd/mm/aaaa. */
function fechaLima(n: number) {
  const d = new Date(Date.now() - 5 * 3_600_000 + n * 86_400_000);
  const f = { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
  return { ...f, texto: `${String(f.d).padStart(2, '0')}/${String(f.m).padStart(2, '0')}/${f.y}` };
}
const isoLima = (f: { y: number; m: number; d: number }, h: number, min: number) => new Date(Date.UTC(f.y, f.m - 1, f.d, h + 5, min)).toISOString();

beforeAll(async () => {
  server = await startServer(8802);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('motor de avisos', () => {
  it('sin sesión no hay acceso y otro origen no puede escribir', async () => {
    expect((await llamar('/api/private/avisos', {}, false)).status).toBe(401);
    const r = await llamar('/api/private/avisos', {
      method: 'POST',
      body: JSON.stringify({ origen: 'arc', titulo: 'x', evento: hace(0) }),
      headers: { Origin: 'https://malicioso.example' },
    });
    expect(r.status).toBe(403);
  });

  it('valida los datos de un aviso nuevo', async () => {
    expect((await crear({ origen: 'arc', titulo: '  ', evento: hace(0) })).status).toBe(400);
    expect((await crear({ origen: 'arc', titulo: 'Reunión', evento: 'mañana' })).status).toBe(400);
    expect((await crear({ origen: 'sistema', titulo: 'Reunión', evento: hace(0) })).status).toBe(400);
    expect((await crear({ origen: 'arc', titulo: 'Reunión', evento: hace(0), repetir: 'cada hora' })).status).toBe(400);
    expect((await crear({ origen: 'arc', titulo: 'Reunión', evento: hace(60 * 48) })).status).toBe(400);
    const ok = await crear({ origen: 'arc', titulo: 'Reunión con socios', evento: new Date(Date.now() + 3_600_000).toISOString() });
    expect(ok.status).toBe(201);
    expect(ok.headers.get('cache-control')).toContain('no-store');
    expect(ok.body.aviso).toMatchObject({ canal: 'telegram', estado: 'pendiente', confirmar: true });
  });

  it('un pendiente de ARC sale por Telegram una sola vez, a tu chat y con botones', async () => {
    const { body } = await crear({ origen: 'arc', titulo: 'Seguimiento factura A', detalle: 'Revisar pago', evento: hace(1) });
    await motor();
    await esperar(() => enviosCon('Seguimiento factura A').length === 1);
    const envio = enviosCon('Seguimiento factura A')[0];
    expect(String(envio.cuerpo.chat_id)).toBe(TEST_TELEGRAM_CHAT);
    expect(envio.url).toContain(`/bot${TEST_TELEGRAM_TOKEN}/sendMessage`);
    const datos = envio.cuerpo.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data);
    expect(datos).toEqual([`a:hecho:${body.aviso.id}`, `a:posponer1h:${body.aviso.id}`, `a:manana:${body.aviso.id}`]);
    expect((await leer(body.aviso.id)).estado).toBe('enviado');
    await motor();
    expect(enviosCon('Seguimiento factura A')).toHaveLength(1);
  });

  it('el webhook exige la clave secreta y solo atiende tu chat', async () => {
    const { body } = await crear({ origen: 'arc', titulo: 'Llamar a patrocinador B', evento: hace(1) });
    expect(await webhook(boton(body.aviso.id, 'hecho'), 'clave-falsa')).toBe(401);
    expect(await webhook(boton(body.aviso.id, 'hecho'), '')).toBe(401);
    expect(await webhook(boton(body.aviso.id, 'hecho', '999'))).toBe(200);
    expect((await leer(body.aviso.id)).estado).toBe('pendiente');
    const antes = server.ediciones.telegram.length;
    expect(await webhook(mensaje('/start', '999'))).toBe(200);
    expect(server.ediciones.telegram.length).toBe(antes);
  });

  it('«Hecho» cierra el pendiente y edita el mensaje', async () => {
    const { body } = await crear({ origen: 'arc', titulo: 'Enviar propuesta C', evento: hace(1) });
    await motor();
    await esperar(() => enviosCon('Enviar propuesta C').length === 1);
    expect(await webhook(boton(body.aviso.id, 'hecho'))).toBe(200);
    expect((await leer(body.aviso.id)).estado).toBe('confirmado');
    expect(server.ediciones.telegram.some((t: any) => t.metodo === 'answerCallbackQuery' && t.cuerpo.text === '¡Listo! Marcado como hecho.')).toBe(true);
    expect(server.ediciones.telegram.some((t: any) => t.metodo === 'editMessageText' && String(t.cuerpo.text).includes('✅ ¡Listo! Lo marqué como hecho.'))).toBe(true);
  });

  it('«Pospón 1 h» lo reprograma', async () => {
    const { body } = await crear({ origen: 'arc', titulo: 'Revisar contrato D', evento: hace(1) });
    await motor();
    await esperar(() => enviosCon('Revisar contrato D').length === 1);
    expect(await webhook(boton(body.aviso.id, 'posponer1h'))).toBe(200);
    const a = await leer(body.aviso.id);
    expect(a.estado).toBe('pendiente');
    expect(Math.abs(Date.parse(a.programado) - (Date.now() + 3_600_000))).toBeLessThan(120_000);
  });

  it('un seguimiento vuelve hasta que lo cierras, y «hecho esta vez» no lo cierra', async () => {
    const base = hace(2);
    const { body } = await crear({ origen: 'arc', titulo: 'Factura auspiciador E', evento: base, repetir: 'diario' });
    await motor();
    await esperar(() => enviosCon('Factura auspiciador E').length === 1);
    let a = await leer(body.aviso.id);
    expect(a.estado).toBe('pendiente');
    expect(Date.parse(a.programado)).toBe(Date.parse(base) + 86_400_000);
    const teclado = enviosCon('Factura auspiciador E')[0].cuerpo.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data);
    expect(teclado).toContain(`a:cerrar:${body.aviso.id}`);
    expect(await webhook(boton(body.aviso.id, 'hecho'))).toBe(200);
    a = await leer(body.aviso.id);
    expect(a.estado).toBe('pendiente');
    expect(a.respondido).toBeTruthy();
    expect(await webhook(boton(body.aviso.id, 'cerrar'))).toBe(200);
    expect((await leer(body.aviso.id)).estado).toBe('confirmado');
  });

  it('si no respondes en 30 minutos, llega un respaldo por ntfy sin detalles, una sola vez', async () => {
    const { body } = await crear({ origen: 'arc', titulo: 'Dato confidencial F', evento: hace(1) });
    await motor();
    await esperar(() => enviosCon('Dato confidencial F').length === 1);
    const antes = ntfyCon('ARC · Tienes un pendiente sin confirmar').length;
    server.sql(`UPDATE aviso SET enviado = '${hace(31)}' WHERE id = '${body.aviso.id}'`);
    await motor();
    await esperar(() => ntfyCon('ARC · Tienes un pendiente sin confirmar').length === antes + 1);
    expect(JSON.stringify(server.ediciones.ntfy)).not.toContain('Dato confidencial F');
    // Al tocar la alerta se abre ese pendiente en ARC, no la pantalla principal.
    const respaldo = ntfyCon('ARC · Tienes un pendiente sin confirmar').at(-1);
    expect(respaldo.click).toMatch(new RegExp(`/arc\\?aviso=${body.aviso.id}$`));
    await motor();
    expect(ntfyCon('ARC · Tienes un pendiente sin confirmar')).toHaveLength(antes + 1);
  });

  it('los avisos de la Academia salen por ntfy', async () => {
    const { body } = await crear({ origen: 'academia', titulo: 'Clase SEA-001 en 15 minutos', evento: hace(1) });
    expect(body.aviso.canal).toBe('ntfy');
    expect(body.aviso.confirmar).toBe(false);
    await motor();
    await esperar(() => ntfyCon('Clase SEA-001 en 15 minutos').length === 1);
    expect(enviosCon('Clase SEA-001')).toHaveLength(0);
  });

  it('reintenta con espera y, tras 5 fallos, avisa sin detalles', async () => {
    server.ediciones.telegramModo = 'error';
    try {
      const { body } = await crear({ origen: 'arc', titulo: 'Aviso que falla G', evento: hace(1) });
      await motor();
      await esperar(async () => (await leer(body.aviso.id)).intentos === 1);
      let a = await leer(body.aviso.id);
      expect(a.estado).toBe('pendiente');
      expect(Date.parse(a.programado)).toBeGreaterThan(Date.now());
      server.sql(`UPDATE aviso SET intentos = 4, programado = '${hace(1)}' WHERE id = '${body.aviso.id}'`);
      await motor();
      await esperar(async () => (await leer(body.aviso.id)).estado === 'fallido');
      await esperar(() => ntfyCon('STARK OS · Un aviso no se pudo entregar').length >= 1);
      expect(JSON.stringify(server.ediciones.ntfy)).not.toContain('Aviso que falla G');
    } finally {
      server.ediciones.telegramModo = 'ok';
    }
  });

  it('un aviso cancelado no sale', async () => {
    const { body } = await crear({ origen: 'arc', titulo: 'Cancelado H', evento: hace(1) });
    expect((await llamar(`/api/private/avisos/${body.aviso.id}`, { method: 'DELETE' })).status).toBe(200);
    await motor();
    expect(enviosCon('Cancelado H')).toHaveLength(0);
    // Borrado: ya no aparece en tu lista.
    expect(await leer(body.aviso.id)).toBeUndefined();
  });

  it('el latido público muestra solo la hora de la última vuelta', async () => {
    await motor();
    const r = await llamar('/api/public/motor', {}, false);
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(['atrasado', 'ok', 'ultimo']);
    expect(r.body.atrasado).toBe(false);
  });

  it('/prueba programa un aviso de prueba y /estado informa el motor', async () => {
    expect(await webhook(mensaje('/prueba'))).toBe(200);
    const avisos = (await llamar('/api/private/avisos')).body.avisos;
    expect(avisos.some((a: any) => a.titulo === 'Prueba de ARC' && a.estado === 'pendiente')).toBe(true);
    expect(await webhook(mensaje('/estado'))).toBe(200);
    expect(enviosCon('Los avisos funcionan con normalidad').length).toBeGreaterThanOrEqual(1);
  });
});

describe('temas y avisos previos', () => {
  it('llega primero el aviso previo (solo con «Hecho») y luego el de la hora', async () => {
    const ev0 = new Date(Date.now() + 30 * 60_000).toISOString();
    const { body } = await crear({ origen: 'arc', tema: 'ele', titulo: 'Reunión previa I', evento: ev0, previos: [15] });
    expect(body.aviso).toMatchObject({ tema: 'ele', previos: [15] });
    expect(Date.parse(body.aviso.programado)).toBe(Date.parse(ev0) - 15 * 60_000);
    // Se adelanta el reloj: el aviso previo (15 min antes) vence ahora.
    const ev = new Date(Date.now() + 14 * 60_000).toISOString();
    server.sql(`UPDATE aviso SET evento = '${ev}', programado = '${hace(1)}' WHERE id = '${body.aviso.id}'`);
    await motor();
    await esperar(() => enviosCon('Reunión previa I').length === 1);
    const envio = enviosCon('Reunión previa I')[0];
    expect(envio.cuerpo.text).toContain('⏳ Recordatorio · faltan');
    expect(envio.cuerpo.text).toContain('🤝 Encuentro de Líderes Empresariales');
    expect(datosBotones(envio)).toEqual([`a:hecho:${body.aviso.id}`]);
    const a = await leer(body.aviso.id);
    expect(a).toMatchObject({ estado: 'pendiente', ultimo_tipo: 'previo' });
    expect(a.programado).toBe(ev);
    expect(await webhook(boton(body.aviso.id, 'hecho'))).toBe(200);
    expect((await leer(body.aviso.id)).estado).toBe('confirmado');
  });

  it('en una serie, «Hecho» desde el aviso previo salta a la siguiente ocurrencia', async () => {
    const { body } = await crear({ origen: 'arc', tema: 'personal', titulo: 'Serie previa J', evento: new Date(Date.now() + 30 * 60_000).toISOString(), previos: [15], repetir: 'diario' });
    const ev = new Date(Date.now() + 14 * 60_000).toISOString();
    server.sql(`UPDATE aviso SET evento = '${ev}', programado = '${hace(1)}' WHERE id = '${body.aviso.id}'`);
    await motor();
    await esperar(() => enviosCon('Serie previa J').length === 1);
    expect(await webhook(boton(body.aviso.id, 'hecho'))).toBe(200);
    const a = await leer(body.aviso.id);
    expect(a.estado).toBe('pendiente');
    expect(Date.parse(a.evento)).toBe(Date.parse(ev) + 86_400_000);
    expect(Date.parse(a.programado)).toBe(Date.parse(ev) + 86_400_000 - 15 * 60_000);
  });

  it('rechaza temas y avisos previos inválidos', async () => {
    expect((await crear({ origen: 'arc', titulo: 'x', evento: hace(0), tema: 'otro' })).status).toBe(400);
    expect((await crear({ origen: 'arc', titulo: 'x', evento: hace(0), previos: [15, 60, 120, 1440] })).status).toBe(400);
    expect((await crear({ origen: 'arc', titulo: 'x', evento: hace(0), previos: [-5] })).status).toBe(400);
  });
});

describe('crear pendientes desde Telegram', () => {
  it('atajo rápido: una línea, sin importar mayúsculas, y solo confirmar', async () => {
    await webhook(mensaje('/cancelar'));
    const f = fechaLima(2);
    await webhook(mensaje(`${f.texto} 16:45 Factura auspiciador Z #CORPcaene | preguntar por la orden`));
    const r = ultimoBot();
    expect(r.cuerpo.text).toContain('📋 Revisa antes de guardar');
    expect(r.cuerpo.text).toContain('🏛️ Corporación CAENE S.A.C.');
    expect(r.cuerpo.text).toContain('📝 preguntar por la orden');
    expect(datosBotones(r)).toEqual(['w:ok', 'w:cambiar', 'w:cancel']);
    expect(await callback('w:ok')).toBe(200);
    expect(ultimoBot().cuerpo.text).toContain('✅ ¡Guardado!');
    const a = (await llamar('/api/private/avisos')).body.avisos.find((x: any) => x.titulo === 'Factura auspiciador Z');
    expect(a).toMatchObject({ tema: 'corpcaene', detalle: 'preguntar por la orden', previos: [], repetir: null, evento: isoLima(f, 16, 45) });
  });

  it('paso a paso, con fecha, hora y aviso previo escritos a mano, y cambiar antes de guardar', async () => {
    await webhook(mensaje('Llamar a la universidad aliada'));
    expect(datosBotones(ultimoBot())).toContain('w:tema:caeneeducacion');
    await callback('w:tema:caeneeducacion');
    expect(datosBotones(ultimoBot())).toContain('w:fecha:otra');
    await callback('w:fecha:otra');
    expect(ultimoBot().cuerpo.text).toContain('Escribe la fecha');
    const f = fechaLima(3);
    await webhook(mensaje(f.texto));
    expect(ultimoBot().cuerpo.text).toContain('¿A qué hora?');
    await callback('w:hora:otra');
    await webhook(mensaje('4:45 PM'));
    expect(ultimoBot().cuerpo.text).toContain('¿Quieres que te avise antes?');
    expect(ultimoBot().cuerpo.text).toContain('Paso 5 de 7');
    await callback('w:prev:otro');
    await webhook(mensaje('1 DÍA y 15 MIN'));
    expect(ultimoBot().cuerpo.text).toContain('¿Se repite?');
    await callback('w:rep:semanal');
    expect(ultimoBot().cuerpo.text).toContain('¿Quieres añadir una nota?');
    await webhook(mensaje('Llevar la propuesta'));
    let r = ultimoBot().cuerpo.text;
    expect(r).toContain('🎓 CAENE Educación Ejecutiva');
    expect(r).toContain('1 día y 15 min antes y a la hora exacta');
    expect(r).toContain('↻ Se repite cada semana');
    expect(r).toContain('📝 Llevar la propuesta');
    await callback('w:cambiar');
    expect(ultimoBot().cuerpo.text).toContain('¿Qué quieres cambiar?');
    await callback('w:edit:prev');
    expect(ultimoBot().cuerpo.text).toContain('¿Quieres que te avise antes?');
    await callback('w:prev:60');
    r = ultimoBot().cuerpo.text;
    expect(r).toContain('1 h antes y a la hora exacta');
    await callback('w:ok');
    const a = (await llamar('/api/private/avisos')).body.avisos.find((x: any) => x.titulo === 'Llamar a la universidad aliada');
    expect(a).toMatchObject({ tema: 'caeneeducacion', previos: [60], repetir: 'semanal', detalle: 'Llevar la propuesta', evento: isoLima(f, 16, 45) });
  });

  it('#Trabajo pregunta la empresa, una fecha pasada se rechaza y /cancelar descarta', async () => {
    await webhook(mensaje(`${fechaLima(-1).texto} 10:00 Revisar contrato #TRABAJO`));
    let r = ultimoBot();
    expect(r.cuerpo.text).toContain('Esa fecha ya pasó');
    expect(r.cuerpo.text).toContain('¿De qué empresa es?');
    expect(datosBotones(r)).toEqual(['w:tema:corpcaene', 'w:tema:caeneeducacion', 'w:tema:ele']);
    await callback('w:tema:corpcaene');
    expect(ultimoBot().cuerpo.text).toContain('¿Para qué día?');
    await webhook(mensaje('/cancelar'));
    expect(ultimoBot().cuerpo.text).toContain('descarté');
    await callback('w:ok');
    expect(server.ediciones.telegram.some((t: any) => t.metodo === 'answerCallbackQuery' && t.cuerpo.text === 'Ese pendiente ya no está en curso. Escríbeme uno nuevo.')).toBe(true);
  });
  // ── 0.11: ARC al estilo Focus To-Do y Todoist ────────────────────────────────
  const editar = (id: string, datos: Record<string, unknown>) => llamar(`/api/private/avisos/${id}`, { method: 'PATCH', body: JSON.stringify(datos) });
  const accion = (id: string, a: string) => llamar(`/api/private/avisos/${id}/accion`, { method: 'POST', body: JSON.stringify({ accion: a }) });

  it('sin fecha queda en la bandeja de entrada y nunca sale por Telegram', async () => {
    const r = await crear({ origen: 'arc', titulo: 'Idea bandeja I', evento: null, prioridad: 2 });
    expect(r.status).toBe(201);
    expect(r.body.aviso).toMatchObject({ evento: null, programado: null, estado: 'pendiente', prioridad: 2, subtareas: [], completado: null });
    expect((await crear({ origen: 'arc', titulo: 'x', evento: null, repetir: 'diario' })).status).toBe(400);
    expect((await crear({ origen: 'arc', titulo: 'x', evento: null, previos: [15] })).status).toBe(400);
    expect((await crear({ origen: 'arc', titulo: 'x', evento: null, prioridad: 5 })).status).toBe(400);
    await motor();
    expect(enviosCon('Idea bandeja I')).toHaveLength(0);
    expect(await accion(r.body.aviso.id, 'posponer1h')).toMatchObject({ status: 404 });
  });

  it('alta en lenguaje natural: fecha, hora, tema, prioridad y nota en una línea', async () => {
    const f = fechaLima(1);
    const vista = await llamar('/api/private/avisos/interpretar', { method: 'POST', body: JSON.stringify({ texto: 'mañana 10:00 Llamar a BCP #CORPcaene !ALTA | llevar la factura' }) });
    expect(vista.body).toMatchObject({ titulo: 'Llamar a BCP', tema: 'corpcaene', prioridad: 3, detalle: 'llevar la factura', evento: isoLima(f, 10, 0) });
    const r = await crear({ origen: 'arc', texto: 'mañana 10:00 Llamar a BCP #CORPcaene !ALTA | llevar la factura' });
    expect(r.body.aviso).toMatchObject({ titulo: 'Llamar a BCP', tema: 'corpcaene', prioridad: 3, detalle: 'llevar la factura', evento: isoLima(f, 10, 0) });
    // Lo explícito manda sobre el texto; sin fecha en el texto, queda en la bandeja.
    const b = await crear({ origen: 'arc', texto: 'Revisar portal de proveedores #ELE', prioridad: 1 });
    expect(b.body.aviso).toMatchObject({ titulo: 'Revisar portal de proveedores', tema: 'ele', prioridad: 1, evento: null });
    // La fecha de la vista («Hoy») solo se usa si el texto no trae otra.
    const defecto = isoLima(fechaLima(0), 23, 0);
    const c = await crear({ origen: 'arc', texto: 'Enviar acta #ELE', eventoDefecto: defecto });
    expect(c.body.aviso.evento).toBe(defecto);
    const d = await crear({ origen: 'arc', texto: 'mañana 10:00 Enviar acta 2 #ELE', eventoDefecto: defecto });
    expect(d.body.aviso.evento).toBe(isoLima(f, 10, 0));
  });

  it('editar: prioridad, título, fecha y quitar la fecha vuelven a programar los avisos', async () => {
    const { body } = await crear({ origen: 'arc', titulo: 'Editar J', evento: null });
    const id = body.aviso.id;
    const f = fechaLima(2);
    let r = await editar(id, { titulo: 'Editar J2', prioridad: 3, evento: isoLima(f, 9, 30), previos: [15], tema: 'estudios' });
    expect(r.status).toBe(200);
    expect(r.body.aviso).toMatchObject({ titulo: 'Editar J2', prioridad: 3, tema: 'estudios', evento: isoLima(f, 9, 30), previos: [15], estado: 'pendiente' });
    expect(Date.parse(r.body.aviso.programado)).toBe(Date.parse(isoLima(f, 9, 30)) - 15 * 60_000);
    r = await editar(id, { evento: null });
    expect(r.body.aviso).toMatchObject({ evento: null, programado: null, previos: [], repetir: null });
    expect((await editar(id, { repetir: 'diario' })).status).toBe(400);
    expect((await editar(id, { titulo: '' })).status).toBe(400);
    expect((await editar(id, {})).status).toBe(400);
    expect((await editar('00000000-0000-0000-0000-000000000000', { titulo: 'x' })).status).toBe(404);
  });

  it('subtareas: agregar, marcar y borrar', async () => {
    const { body } = await crear({ origen: 'arc', titulo: 'Factura K', evento: null });
    const id = body.aviso.id;
    let r = await llamar(`/api/private/avisos/${id}/subtareas`, { method: 'POST', body: JSON.stringify({ texto: 'Enviar factura' }) });
    expect(r.status).toBe(201);
    r = await llamar(`/api/private/avisos/${id}/subtareas`, { method: 'POST', body: JSON.stringify({ texto: 'Confirmar pago' }) });
    expect(r.body.aviso.subtareas.map((s: any) => s.texto)).toEqual(['Enviar factura', 'Confirmar pago']);
    const [s1, s2] = r.body.aviso.subtareas;
    r = await llamar(`/api/private/avisos/${id}/subtareas/${s1.id}`, { method: 'PATCH', body: JSON.stringify({ hecho: true }) });
    expect(r.body.aviso.subtareas[0].hecho).toBe(true);
    r = await llamar(`/api/private/avisos/${id}/subtareas/${s2.id}`, { method: 'DELETE' });
    expect(r.body.aviso.subtareas).toHaveLength(1);
    expect((await llamar(`/api/private/avisos/${id}/subtareas`, { method: 'POST', body: JSON.stringify({ texto: ' ' }) })).status).toBe(400);
    expect((await leer(id)).subtareas).toEqual([{ id: s1.id, texto: 'Enviar factura', hecho: true }]);
  });

  it('completar desde la app lo pasa a Completados y «reabrir» lo devuelve', async () => {
    const { body } = await crear({ origen: 'arc', titulo: 'Completar L', evento: new Date(Date.now() + 7_200_000).toISOString() });
    const id = body.aviso.id;
    let r = await accion(id, 'hecho');
    expect(r.body.aviso.estado).toBe('confirmado');
    expect(r.body.aviso.completado).toBeTruthy();
    r = await accion(id, 'reabrir');
    expect(r.body.aviso).toMatchObject({ estado: 'pendiente', completado: null });
    expect(r.body.aviso.programado).toBe(r.body.aviso.evento);
    expect((await accion(id, 'reabrir')).status).toBe(404);
  });

  it('los completados se pueden eliminar uno por uno o todos a la vez, sin tocar los abiertos', async () => {
    const a = (await crear({ origen: 'arc', titulo: 'Hecho N1', evento: null })).body.aviso.id;
    const b = (await crear({ origen: 'arc', titulo: 'Hecho N2', evento: null })).body.aviso.id;
    const c = (await crear({ origen: 'arc', titulo: 'Abierto N3', evento: null })).body.aviso.id;
    await accion(a, 'hecho');
    await accion(b, 'hecho');
    expect((await llamar(`/api/private/avisos/${a}`, { method: 'DELETE' })).status).toBe(200);
    expect(await leer(a)).toBeUndefined();
    const r = await llamar('/api/private/avisos/limpiar-completados', { method: 'POST', body: '{}' });
    expect(r.body.eliminados).toBeGreaterThanOrEqual(1);
    expect(await leer(b)).toBeUndefined();
    expect((await leer(c)).estado).toBe('pendiente');
    expect((await llamar('/api/private/avisos', {})).body.avisos.some((x: any) => x.estado === 'confirmado')).toBe(false);
  });

  it('«Reprogramar» mueve las vencidas a mañana, a la misma hora', async () => {
    const { body } = await crear({ origen: 'arc', titulo: 'Vencida M', evento: hace(90) });
    const hora = new Date(Date.parse(body.aviso.evento) - 5 * 3_600_000);
    const r = await llamar('/api/private/avisos/reprogramar', { method: 'POST', body: JSON.stringify({ a: 'manana' }) });
    expect(r.status).toBe(200);
    expect(r.body.movidos).toBeGreaterThanOrEqual(1);
    const a = await leer(body.aviso.id);
    const nueva = new Date(Date.parse(a.evento) - 5 * 3_600_000);
    const manana = fechaLima(1);
    expect([nueva.getUTCFullYear(), nueva.getUTCMonth() + 1, nueva.getUTCDate()]).toEqual([manana.y, manana.m, manana.d]);
    expect([nueva.getUTCHours(), nueva.getUTCMinutes(), nueva.getUTCSeconds()]).toEqual([hora.getUTCHours(), hora.getUTCMinutes(), hora.getUTCSeconds()]);
    expect(a.estado).toBe('pendiente');
    expect((await llamar('/api/private/avisos/reprogramar', { method: 'POST', body: JSON.stringify({ a: 'ayer' }) })).status).toBe(400);
  });

  it('Telegram: !alta en el atajo, «Sin fecha» va a la bandeja y /pendientes la muestra', async () => {
    await webhook(mensaje('Revisar convenio UNAJ #Estudios !alta'));
    expect(datosBotones(ultimoBot())).toContain('w:fecha:sin');
    await callback('w:fecha:sin');
    expect(ultimoBot().cuerpo.text).toContain('¿Quieres añadir una nota?');
    expect(ultimoBot().cuerpo.text).toContain('Paso 4 de 4');
    await callback('w:obs:no');
    let r = ultimoBot().cuerpo.text;
    expect(r).toContain('🔴 Prioridad alta');
    expect(r).toContain('📥 Sin fecha');
    await callback('w:ok');
    expect(ultimoBot().cuerpo.text).toContain('No tiene día, así que no te enviaré aviso');
    const a = (await llamar('/api/private/avisos')).body.avisos.find((x: any) => x.titulo === 'Revisar convenio UNAJ');
    expect(a).toMatchObject({ tema: 'estudios', prioridad: 3, evento: null, programado: null });
    await webhook(mensaje('/pendientes'));
    r = ultimoBot().cuerpo.text;
    expect(r).toContain('📥 SIN FECHA');
    expect(r).toMatch(/\d+\) Revisar convenio UNAJ\n +📘 Estudios · 🔴 Prioridad alta/);
    // Cada número tiene su botón ✓; tocarlo lo marca como hecho y redibuja la lista.
    const msg = ultimoBot();
    const boton = msg.cuerpo.reply_markup.inline_keyboard.flat().find((b: any) => b.callback_data === `l:p:${a.id}`);
    expect(boton.text).toMatch(/^✓ \d+$/);
    await callback(`l:p:${a.id}`);
    expect((await leer(a.id)).estado).toBe('confirmado');
    const edit = server.ediciones.telegram.filter((t: any) => t.metodo === 'editMessageText').at(-1);
    expect(edit.cuerpo.text).toContain('✅ ¡Listo! Marqué «Revisar convenio UNAJ» como hecho.');
    expect(edit.cuerpo.text).not.toContain('Revisar convenio UNAJ\n');
    // /hoy y /semana
    await webhook(mensaje('/hoy'));
    expect(ultimoBot().cuerpo.text).toContain('📋 Tus pendientes de hoy');
    await webhook(mensaje('/semana'));
    expect(ultimoBot().cuerpo.text).toContain('📋 Tu semana');
  });

  it('Telegram: cambiar la prioridad antes de guardar', async () => {
    await webhook(mensaje(`${fechaLima(4).texto} 11:00 Pagar SUNAT #CorpCAENE`));
    await callback('w:cambiar');
    expect(datosBotones(ultimoBot())).toContain('w:edit:pri');
    await callback('w:edit:pri');
    expect(datosBotones(ultimoBot())).toEqual(['w:pri:3', 'w:pri:2', 'w:pri:1', 'w:pri:0']);
    await callback('w:pri:2');
    expect(ultimoBot().cuerpo.text).toContain('🟡 Prioridad media');
    await callback('w:ok');
    const a = (await llamar('/api/private/avisos')).body.avisos.find((x: any) => x.titulo === 'Pagar SUNAT');
    expect(a.prioridad).toBe(2);
  });
});

// Estas pruebas mueven bloques hasta 50 minutos al pasado y luego miran el día de hoy en Lima. En la primera hora
// después de la medianoche de Lima esos bloques caen en el día anterior y las cifras de «hoy» dan 0: en esa
// franja se omiten (el Worker aún no tiene un reloj simulable para pruebas).
const cercaDeMedianocheLima = (Date.now() - 5 * 3_600_000) % 86_400_000 < 65 * 60_000;

describe.skipIf(cercaDeMedianocheLima)('Pomodoro y Reportes (0.12)', () => {
  const pom = (ruta = '', datos?: unknown, method = 'POST') =>
    llamar(`/api/private/pomodoro${ruta}`, datos === undefined ? {} : { method, body: JSON.stringify(datos) });
  const hoyLima = () => new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
  /** Adelanta el reloj: el bloque en curso empezó hace `min` minutos y ya terminó. */
  const terminarYa = (min: number) => {
    server.sql(`UPDATE pomodoro SET inicio = '${hace(min)}', fin_previsto = '${hace(0.05)}' WHERE estado = 'en_curso'`);
    server.sql(`UPDATE aviso SET programado = '${hace(0.05)}', evento = '${hace(0.05)}' WHERE origen = 'sistema' AND estado = 'pendiente'`);
  };

  it('el botón de Pomodoro funciona aunque el id del pendiente empiece con «c»', async () => {
    const { body } = await crear({ origen: 'arc', titulo: 'Pendiente con c', evento: null });
    const id = 'c' + body.aviso.id.slice(1);
    server.sql(`UPDATE aviso SET id = '${id}' WHERE id = '${body.aviso.id}'`);
    await callback(`p:e:${id}`);
    await esperar(async () => (await pom()).body.activo?.aviso_id === id);
    expect((await pom()).body.activo).toMatchObject({ tipo: 'enfoque', aviso_id: id, titulo: 'Pendiente con c' });
    // Se descarta y se espera a que quede cerrado, para no dejar un bloque abierto a las pruebas siguientes.
    await callback('p:x:-');
    await esperar(async () => (await pom()).body.activo === null);
  });

  it('un Pomodoro sobre un pendiente: corre en el servidor, avisa por Telegram al terminar y cuenta en el pendiente', async () => {
    const { body } = await crear({ origen: 'arc', titulo: 'Leer SEA-001 P', tema: 'estudios', evento: null });
    const id = body.aviso.id;
    let r = await pom('/iniciar', { tipo: 'enfoque', aviso_id: id });
    expect(r.status).toBe(200);
    expect(r.body.activo).toMatchObject({ tipo: 'enfoque', minutos: 25, aviso_id: id, titulo: 'Leer SEA-001 P', tema: 'estudios', estado: 'en_curso' });
    expect(Date.parse(r.body.activo.fin_previsto) - Date.parse(r.body.activo.inicio)).toBe(25 * 60_000);
    terminarYa(25);
    await motor();
    await esperar(() => enviosCon('⏱️ ¡Pomodoro terminado!').length >= 1);
    const m = enviosCon('⏱️ ¡Pomodoro terminado!').at(-1);
    expect(m.cuerpo.text).toContain('📌 Leer SEA-001 P');
    expect(m.cuerpo.text).toContain('📘 Estudios');
    expect(m.cuerpo.text).toMatch(/📊 Hoy llevas \d+ pomodoros? · /);
    expect(datosBotones(m)).toEqual([`p:d:${id}`, `p:e:${id}`, `a:hecho:${id}`]);
    r = await pom();
    expect(r.body.activo).toBeNull();
    expect(r.body.hoy.pomodoros).toBeGreaterThanOrEqual(1);
    expect((await leer(id)).pomodoros_hechos).toBe(1);
    // Desde Telegram: descanso y luego descartarlo.
    await callback(`p:d:${id}`);
    // Otro mensaje del motor puede llegar después del callback: se busca el del descanso, no el último.
    await esperar(() =>
      server.ediciones.telegram.some(
        (t: any) => (t.metodo === 'sendMessage' || t.metodo === 'editMessageText') && String(t.cuerpo.text).includes('☕ Descanso en marcha'),
      ),
    );
    expect((await pom()).body.activo).toMatchObject({ tipo: 'descanso', aviso_id: id });
    await callback('p:x:-');
    expect((await pom()).body.activo).toBeNull();
    expect(server.ediciones.telegram.filter((t: any) => t.metodo === 'answerCallbackQuery').at(-1).cuerpo.text).toContain('Descartado');
  });

  it('terminar antes registra el tiempo real; menos de 1 minuto no cuenta; descartar no cuenta', async () => {
    await pom('/iniciar', { tipo: 'enfoque', titulo: 'Enfoque libre Q', minutos: 50 });
    let r = await pom('/terminar', { modo: 'registrar' });
    expect(r.body.activo).toBeNull();
    await pom('/iniciar', { tipo: 'enfoque', titulo: 'Enfoque libre Q2' });
    server.sql(`UPDATE pomodoro SET inicio = '${hace(12)}' WHERE estado = 'en_curso'`);
    r = await pom('/terminar', { modo: 'registrar' });
    const rep = (await llamar(`/api/private/pomodoro/reporte?desde=${hoyLima()}&hasta=${hoyLima()}`)).body;
    const q2 = rep.pendientes.find((p: any) => p.titulo === 'Enfoque libre Q2');
    expect(q2.minutos).toBe(12);
    expect(rep.pendientes.some((p: any) => p.titulo === 'Enfoque libre Q')).toBe(false);
    // El aviso de fin de un bloque terminado antes no se envía.
    const antes = enviosCon('Pomodoro terminado').length;
    await motor();
    expect(enviosCon('Pomodoro terminado').length).toBe(antes);
    expect((await pom('/iniciar', { tipo: 'enfoque', minutos: 0 })).status).toBe(400);
    expect((await pom('/iniciar', { tipo: 'siesta' })).status).toBe(400);
  });

  it('reporte por días y áreas, con meta semanal y comparación con el período anterior', async () => {
    let r = await pom('/ajustes', { meta_semanal: 26 * 60, enfoque: 30 }, 'PUT');
    expect(r.body.ajustes).toMatchObject({ meta_semanal: 1560, enfoque: 30 });
    expect((await pom('/ajustes', { cada: 20 }, 'PUT')).status).toBe(400);
    const rep = (await llamar(`/api/private/pomodoro/reporte?desde=${hoyLima()}&hasta=${hoyLima()}`)).body;
    expect(rep.dias).toHaveLength(1);
    expect(rep.total.minutos).toBe(rep.dias[0].minutos);
    expect(rep.total.minutos).toBeGreaterThanOrEqual(37);
    expect(rep.temas.find((t: any) => t.tema === 'estudios').minutos).toBeGreaterThanOrEqual(25);
    expect(rep.anterior).toMatchObject({ minutos: 0, pomodoros: 0 });
    expect(rep.meta_semanal).toBe(1560);
    expect((await llamar('/api/private/pomodoro/reporte?desde=2026-12-10&hasta=2026-12-01')).status).toBe(400);
    await pom('/ajustes', { enfoque: 25 }, 'PUT');
  });

  it('Telegram: /pomodoro con texto, ⏹ Terminar ya, y /reporte', async () => {
    await webhook(mensaje('/pomodoro Preparar conferencia'));
    let t = ultimoBot();
    expect(t.cuerpo.text).toContain('⏱️ Pomodoro en marcha · 25 min');
    expect(t.cuerpo.text).toContain('📌 Preparar conferencia');
    expect(datosBotones(t)).toEqual(['p:p:-', 'p:t:-', 'p:x:-']);
    server.sql(`UPDATE pomodoro SET inicio = '${hace(10)}' WHERE estado = 'en_curso'`);
    await callback('p:t:-');
    expect(ultimoBot().cuerpo.text).toContain('⏹ Terminado. Registré 10 min.');
    await webhook(mensaje('/reporte'));
    t = ultimoBot();
    expect(t.cuerpo.text).toContain('📊 Tu reporte de enfoque');
    expect(t.cuerpo.text).toContain('🎯 Meta:');
    expect(t.cuerpo.text).toContain('📘 Estudios:');
  });

  it('pausa y continuar: el reloj se detiene, el aviso se reprograma y las pausas no cuentan como enfoque', async () => {
    await pom('/iniciar', { tipo: 'enfoque', titulo: 'Pausa S' });
    const ini = hace(15);
    const finPrev = new Date(Date.now() + 10 * 60_000).toISOString();
    server.sql(`UPDATE pomodoro SET inicio = '${ini}', fin_previsto = '${finPrev}' WHERE estado = 'en_curso'`);
    let r = await pom('/pausar', {});
    expect(r.body.activo.pausado).toBeTruthy();
    const avisoViejo = r.body.activo.aviso_fin;
    server.sql(`UPDATE pomodoro SET pausado = '${hace(5)}' WHERE estado = 'en_curso'`);
    r = await pom('/reanudar', {});
    expect(r.body.activo.pausado).toBeNull();
    expect(r.body.activo.pausa_ms).toBeGreaterThanOrEqual(5 * 60_000 - 2000);
    expect(Date.parse(r.body.activo.fin_previsto) - Date.parse(finPrev)).toBeGreaterThanOrEqual(5 * 60_000 - 2000);
    expect(r.body.activo.aviso_fin).not.toBe(avisoViejo);
    await pom('/terminar', { modo: 'registrar' });
    const rep = (await llamar(`/api/private/pomodoro/reporte?desde=${hoyLima()}&hasta=${hoyLima()}`)).body;
    expect(rep.pendientes.find((p: any) => p.titulo === 'Pausa S').minutos).toBe(10);
    expect((await pom('/pausar', {})).status).toBe(400);
  });

  it('series: los bloques se encadenan solos (pomodoro → descanso → pomodoro) y Telegram lo cuenta', async () => {
    let r = await pom('/iniciar', { tipo: 'enfoque', titulo: 'Serie T', minutos: 25, serie: 3 });
    expect(r.body.activo).toMatchObject({ serie_total: 3, serie_n: 1, serie_minutos: 25 });
    expect((await pom('/iniciar', { tipo: 'enfoque', serie: 20 })).status).toBe(400);
    // Se adelanta el reloj: el primer pomodoro acaba de terminar.
    server.sql(`UPDATE pomodoro SET inicio = '${hace(25.5)}', fin_previsto = '${hace(0.5)}' WHERE estado = 'en_curso'`);
    server.sql(`UPDATE aviso SET programado = '${hace(0.5)}', evento = '${hace(0.5)}' WHERE origen = 'sistema' AND estado = 'pendiente'`);
    r = await pom();
    expect(r.body.activo).toMatchObject({ tipo: 'descanso', serie_n: 1, serie_total: 3, titulo: 'Serie T' });
    await motor();
    await esperar(() => enviosCon('Pomodoro 1 de 3 terminado').length >= 1);
    const m = enviosCon('Pomodoro 1 de 3 terminado').at(-1);
    expect(m.cuerpo.text).toContain('Ya empezó tu descanso de 5 min');
    expect(m.cuerpo.text).toContain('Después sigue el pomodoro 2 de 3');
    expect(datosBotones(m)).toEqual(['p:p:-', 'p:t:-']);
    // Desde Telegram: pausar y continuar, y luego detener la serie.
    await callback('p:p:-');
    expect(ultimoBot().cuerpo.text).toContain('⏸ En pausa');
    expect(datosBotones(ultimoBot())).toContain('p:r:-');
    await callback('p:r:-');
    expect(ultimoBot().cuerpo.text).toContain('☕ Descanso en marcha');
    await callback('p:t:-');
    expect((await pom()).body.activo).toBeNull();
  });

  it('el reporte trae el detalle de bloques y completados; borrar uno actualiza los totales', async () => {
    const hoy = hoyLima();
    let rep = (await llamar(`/api/private/pomodoro/reporte?desde=${hoy}&hasta=${hoy}`)).body;
    expect(rep.bloques.length).toBe(rep.total.pomodoros);
    expect(rep.completados_lista.length).toBe(rep.total.completados);
    const b0 = rep.bloques[0];
    expect(b0).toMatchObject({ id: expect.any(String), minutos: expect.any(Number), inicio: expect.any(String) });
    expect((await llamar(`/api/private/pomodoro/bloque/${b0.id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await llamar(`/api/private/pomodoro/bloque/${b0.id}`, { method: 'DELETE' })).status).toBe(404);
    let otro = (await llamar(`/api/private/pomodoro/reporte?desde=${hoy}&hasta=${hoy}`)).body;
    expect(otro.total.pomodoros).toBe(rep.total.pomodoros - 1);
    expect(otro.total.minutos).toBe(rep.total.minutos - b0.minutos);
    // Un pendiente completado que se elimina deja de contar.
    const { body } = await crear({ origen: 'arc', titulo: 'Contar U', evento: null });
    await llamar(`/api/private/avisos/${body.aviso.id}/accion`, { method: 'POST', body: JSON.stringify({ accion: 'hecho' }) });
    rep = (await llamar(`/api/private/pomodoro/reporte?desde=${hoy}&hasta=${hoy}`)).body;
    expect(rep.completados_lista.some((c: any) => c.titulo === 'Contar U')).toBe(true);
    await llamar(`/api/private/avisos/${body.aviso.id}`, { method: 'DELETE' });
    otro = (await llamar(`/api/private/pomodoro/reporte?desde=${hoy}&hasta=${hoy}`)).body;
    expect(otro.total.completados).toBe(rep.total.completados - 1);
    expect(otro.completados_lista.some((c: any) => c.titulo === 'Contar U')).toBe(false);
  });

  it('pomodoros estimados en el pendiente', async () => {
    const { body } = await crear({ origen: 'arc', titulo: 'Estimar R', evento: null });
    const r = await llamar(`/api/private/avisos/${body.aviso.id}`, { method: 'PATCH', body: JSON.stringify({ pomodoros: 4 }) });
    expect(r.body.aviso).toMatchObject({ pomodoros: 4, pomodoros_hechos: 0 });
    expect((await llamar(`/api/private/avisos/${body.aviso.id}`, { method: 'PATCH', body: JSON.stringify({ pomodoros: 99 }) })).status).toBe(400);
  });
});

describe('STARK Executive Academy (0.13)', () => {
  // Clase de prueba genérica (sin datos personales): mismo formato que las clases reales.
  const clase = (version = '1.0', minutos = [60, 10, 110]) => `# STARK Executive Academy — SEA-099 v${version}

# STARK EXECUTIVE ACADEMY
## Clase 099 — Clase de prueba del importador

- Código: SEA-099.
- Versión académica: ${version}.
- Duración: 180 minutos.
- Semana: 3.

## Agenda académica

| Unidad | Minutos | Intervalo |
|---|---:|---|
| Teoría | ${minutos[0]} | |
| Descanso | ${minutos[1]} | |
| Práctica | ${minutos[2]} | |
| Total | ${minutos.reduce((a, b) => a + b, 0)} | |

# UNIDAD 1. Teoría

Texto de la unidad con <script>alert(1)</script> que nunca se ejecuta.

# UNIDAD 2. Práctica

- [ ] Primera actividad.
`;
  const importar = (markdown: string, extra: Record<string, unknown> = {}) =>
    llamar('/api/private/executive/importar', { method: 'POST', body: JSON.stringify({ markdown, ...extra }) });

  it('vista previa, validación y confirmación de la importación', async () => {
    let r = await importar(clase());
    expect(r.status).toBe(200);
    expect(r.body.vista).toMatchObject({ id: 'SEA-099', version: '1.0', titulo: 'Clase de prueba del importador', semana: 3, duracion: 180 });
    expect(r.body.vista.agenda).toHaveLength(3);
    expect(r.body.vista.advertencias).toEqual(['El archivo contiene etiquetas <script>: se mostrarán como texto y nunca se ejecutarán.']);
    expect(r.body.conflicto).toBeNull();
    // La vista previa no guarda nada.
    expect((await llamar('/api/private/executive/clase/SEA-099')).status).toBe(404);
    expect((await importar('# Otra cosa\n\ntexto')).status).toBe(400);
    expect((await importar('')).status).toBe(400);
    const corta = await importar(clase('1.0', [60, 10, 100]));
    expect(corta.body.vista.advertencias.join(' ')).toContain('suma 170 min');
    r = await importar(clase(), { confirmar: true });
    expect(r.status).toBe(201);
    const c = await llamar('/api/private/executive/clase/SEA-099');
    expect(c.body.clase).toMatchObject({ id: 'SEA-099', version: '1.0' });
    expect(c.body.clase.markdown).toContain('# UNIDAD 2. Práctica');
    expect((await importar(clase(), { confirmar: true })).status).toBe(409);
    expect((await importar(clase(), { confirmar: true, reemplazar: true })).status).toBe(201);
    expect((await importar(clase('1.1'))).body.conflicto).toBe('otra_version');
    await importar(clase('1.1'), { confirmar: true });
    expect((await llamar('/api/private/executive/clase/SEA-099')).body.clase.version).toBe('1.1');
    const resumen = await llamar('/api/private/executive');
    expect(resumen.body.clases.filter((x: any) => x.id === 'SEA-099')).toHaveLength(1);
  });

  it('las clases llegan solas desde el repositorio privado: solo se trae lo que cambió', async () => {
    server.ediciones.clases = [
      { path: 'academia/clases/SEA-098_v1.0.md', sha: 'a1', contenido: clase('1.0').replace(/SEA-099/g, 'SEA-098').replace('Clase 099', 'Clase 098') },
      { path: 'academia/clases/roto.md', sha: 'b1', contenido: 'no es una clase' },
      { path: 'academia/clases/LEEME.txt', sha: 'c1', contenido: 'ignorado' },
    ];
    let r = await llamar('/api/private/executive/sincronizar', { method: 'POST', body: '{}' });
    expect(r.body.sync).toMatchObject({ estado: 'ok', revisados: 2, cargados: ['SEA-098 v1.0'] });
    expect(r.body.sync.errores).toEqual([{ archivo: 'roto.md', motivo: expect.stringContaining('primera línea') }]);
    expect((await llamar('/api/private/executive/clase/SEA-098')).body.clase.version).toBe('1.0');
    // Sin cambios: no se vuelve a cargar.
    r = await llamar('/api/private/executive/sincronizar', { method: 'POST', body: '{}' });
    expect(r.body.sync.cargados).toEqual([]);
    // Nueva versión en el repositorio: pasa a ser la vigente.
    server.ediciones.clases[0] = { path: 'academia/clases/SEA-098_v1.0.md', sha: 'a2', contenido: clase('1.1').replace(/SEA-099/g, 'SEA-098') };
    r = await llamar('/api/private/executive/sincronizar', { method: 'POST', body: '{}' });
    expect(r.body.sync.cargados).toEqual(['SEA-098 v1.1']);
    const resumen = await llamar('/api/private/executive');
    expect(resumen.body.sync_configurado).toBe(true);
    expect(resumen.body.sync.estado).toBe('ok');
    expect(resumen.body.clases.find((c: any) => c.id === 'SEA-098').version).toBe('1.1');
  });

  it('progreso y apuntes separados del contenido; el estudio real sale del Pomodoro', async () => {
    const put = (sub: string, datos: unknown) => llamar(`/api/private/executive/clase/SEA-099/${sub}`, { method: 'PUT', body: JSON.stringify(datos) });
    expect((await put('progreso', { clave: 'agenda:0', valor: '1' })).status).toBe(200);
    expect((await put('progreso', { clave: 'seccion', valor: '3' })).status).toBe(200);
    expect((await put('progreso', { clave: 'mal clave!', valor: '1' })).status).toBe(400);
    expect((await put('nota', { seccion: 'UNIDAD 1. Teoría', texto: 'Mi apunte' })).status).toBe(200);
    let c = await llamar('/api/private/executive/clase/SEA-099');
    expect(c.body.progreso).toMatchObject({ 'agenda:0': '1', seccion: '3' });
    expect(c.body.notas[0]).toMatchObject({ seccion: 'UNIDAD 1. Teoría', texto: 'Mi apunte' });
    await put('progreso', { clave: 'agenda:0', valor: null });
    // Pomodoro de estudio sobre la clase.
    const p = await llamar('/api/private/pomodoro/iniciar', { method: 'POST', body: JSON.stringify({ tipo: 'enfoque', clase_id: 'SEA-099' }) });
    expect(p.body.activo).toMatchObject({ clase_id: 'SEA-099', tema: 'estudios', titulo: 'SEA-099 · Clase de prueba del importador' });
    server.sql(`UPDATE pomodoro SET inicio = '${hace(25)}' WHERE estado = 'en_curso'`);
    await llamar('/api/private/pomodoro/terminar', { method: 'POST', body: JSON.stringify({ modo: 'registrar' }) });
    c = await llamar('/api/private/executive/clase/SEA-099');
    expect(c.body.progreso['agenda:0']).toBeUndefined();
    expect(c.body.estudio).toEqual({ pomodoros: 1, minutos: 25 });
    expect((await llamar('/api/private/pomodoro/iniciar', { method: 'POST', body: JSON.stringify({ tipo: 'enfoque', clase_id: 'SEA-404' }) })).status).toBe(400);
  });
});
