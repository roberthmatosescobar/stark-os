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
      body: JSON.stringify({ origen: 'arc', titulo: 'x', programado: hace(0) }),
      headers: { Origin: 'https://malicioso.example' },
    });
    expect(r.status).toBe(403);
  });

  it('valida los datos de un aviso nuevo', async () => {
    expect((await crear({ origen: 'arc', titulo: '  ', programado: hace(0) })).status).toBe(400);
    expect((await crear({ origen: 'arc', titulo: 'Reunión', programado: 'mañana' })).status).toBe(400);
    expect((await crear({ origen: 'sistema', titulo: 'Reunión', programado: hace(0) })).status).toBe(400);
    expect((await crear({ origen: 'arc', titulo: 'Reunión', programado: hace(0), repetir: 'cada hora' })).status).toBe(400);
    expect((await crear({ origen: 'arc', titulo: 'Reunión', programado: hace(60 * 48) })).status).toBe(400);
    const ok = await crear({ origen: 'arc', titulo: 'Reunión con socios', programado: new Date(Date.now() + 3_600_000).toISOString() });
    expect(ok.status).toBe(201);
    expect(ok.headers.get('cache-control')).toContain('no-store');
    expect(ok.body.aviso).toMatchObject({ canal: 'telegram', estado: 'pendiente', confirmar: true });
  });

  it('un pendiente de ARC sale por Telegram una sola vez, a tu chat y con botones', async () => {
    const { body } = await crear({ origen: 'arc', titulo: 'Seguimiento factura A', detalle: 'Revisar pago', programado: hace(1) });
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
    const { body } = await crear({ origen: 'arc', titulo: 'Llamar a patrocinador B', programado: hace(1) });
    expect(await webhook(boton(body.aviso.id, 'hecho'), 'clave-falsa')).toBe(401);
    expect(await webhook(boton(body.aviso.id, 'hecho'), '')).toBe(401);
    expect(await webhook(boton(body.aviso.id, 'hecho', '999'))).toBe(200);
    expect((await leer(body.aviso.id)).estado).toBe('pendiente');
    const antes = server.ediciones.telegram.length;
    expect(await webhook(mensaje('/start', '999'))).toBe(200);
    expect(server.ediciones.telegram.length).toBe(antes);
  });

  it('«Hecho» cierra el pendiente y edita el mensaje', async () => {
    const { body } = await crear({ origen: 'arc', titulo: 'Enviar propuesta C', programado: hace(1) });
    await motor();
    await esperar(() => enviosCon('Enviar propuesta C').length === 1);
    expect(await webhook(boton(body.aviso.id, 'hecho'))).toBe(200);
    expect((await leer(body.aviso.id)).estado).toBe('confirmado');
    expect(server.ediciones.telegram.some((t: any) => t.metodo === 'answerCallbackQuery' && t.cuerpo.text === '✓ Hecho')).toBe(true);
    expect(server.ediciones.telegram.some((t: any) => t.metodo === 'editMessageText' && String(t.cuerpo.text).includes('✓ Hecho'))).toBe(true);
  });

  it('«Pospón 1 h» lo reprograma', async () => {
    const { body } = await crear({ origen: 'arc', titulo: 'Revisar contrato D', programado: hace(1) });
    await motor();
    await esperar(() => enviosCon('Revisar contrato D').length === 1);
    expect(await webhook(boton(body.aviso.id, 'posponer1h'))).toBe(200);
    const a = await leer(body.aviso.id);
    expect(a.estado).toBe('pendiente');
    expect(Math.abs(Date.parse(a.programado) - (Date.now() + 3_600_000))).toBeLessThan(120_000);
  });

  it('un seguimiento vuelve hasta que lo cierras, y «hecho esta vez» no lo cierra', async () => {
    const base = hace(2);
    const { body } = await crear({ origen: 'arc', titulo: 'Factura auspiciador E', programado: base, repetir: 'diario' });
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
    const { body } = await crear({ origen: 'arc', titulo: 'Dato confidencial F', programado: hace(1) });
    await motor();
    await esperar(() => enviosCon('Dato confidencial F').length === 1);
    const antes = ntfyCon('ARC · Tienes un pendiente sin confirmar').length;
    server.sql(`UPDATE aviso SET enviado = '${hace(31)}' WHERE id = '${body.aviso.id}'`);
    await motor();
    await esperar(() => ntfyCon('ARC · Tienes un pendiente sin confirmar').length === antes + 1);
    expect(JSON.stringify(server.ediciones.ntfy)).not.toContain('Dato confidencial F');
    await motor();
    expect(ntfyCon('ARC · Tienes un pendiente sin confirmar')).toHaveLength(antes + 1);
  });

  it('los avisos de la Academia salen por ntfy', async () => {
    const { body } = await crear({ origen: 'academia', titulo: 'Clase SEA-001 en 15 minutos', programado: hace(1) });
    expect(body.aviso.canal).toBe('ntfy');
    expect(body.aviso.confirmar).toBe(false);
    await motor();
    await esperar(() => ntfyCon('Clase SEA-001 en 15 minutos').length === 1);
    expect(enviosCon('Clase SEA-001')).toHaveLength(0);
  });

  it('reintenta con espera y, tras 5 fallos, avisa sin detalles', async () => {
    server.ediciones.telegramModo = 'error';
    try {
      const { body } = await crear({ origen: 'arc', titulo: 'Aviso que falla G', programado: hace(1) });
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
    const { body } = await crear({ origen: 'arc', titulo: 'Cancelado H', programado: hace(1) });
    expect((await llamar(`/api/private/avisos/${body.aviso.id}`, { method: 'DELETE' })).status).toBe(200);
    await motor();
    expect(enviosCon('Cancelado H')).toHaveLength(0);
    expect((await leer(body.aviso.id)).estado).toBe('cancelado');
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
    expect(enviosCon('El motor de avisos está funcionando').length).toBeGreaterThanOrEqual(1);
  });
});
