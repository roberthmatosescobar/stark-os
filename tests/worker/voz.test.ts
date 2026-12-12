// Laboratorio de voz (0.16): transcripción (Whisper simulado), guardado de cifras, línea base y privacidad.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';

let server: { url: string; stop: () => void; crearSesion: () => string; ediciones: any; sql: (c: string) => any[] };
let cookie = '';

const llamar = (path: string, init: RequestInit = {}, conSesion = true) =>
  fetch(server.url + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', Origin: server.url, ...(conSesion ? { Cookie: cookie } : {}), ...(init.headers ?? {}) },
  }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => null)) as any }));

/** WAV mínimo válido de n bytes de datos. */
const wav = (n = 32_000) => {
  const b = new Uint8Array(44 + n);
  b.set(new TextEncoder().encode('RIFF'), 0);
  b.set(new TextEncoder().encode('WAVE'), 8);
  return b;
};
const transcribir = (cuerpo: Uint8Array, tipo = 'audio/wav', conSesion = true, origen = '') =>
  llamar('/api/private/voz/transcribir', { method: 'POST', body: cuerpo, headers: { 'Content-Type': tipo, ...(origen ? { Origin: origen } : {}) } }, conSesion);

const medidas = { duracion_ms: 60_000, habla_ms: 48_000, pausas: 12, pausas_largas: 3, pausa_media_ms: 1000, volumen_db: -22.34 };
const tramos = Array.from({ length: 12 }, (_, i) => ({ inicio: 1000 + i * 4000, fin: 2000 + i * 4000 }));

beforeAll(async () => {
  server = await startServer(8796);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('laboratorio de voz', () => {
  it('sin sesión no hay acceso, y otro origen no puede escribir', async () => {
    expect((await llamar('/api/private/voz', {}, false)).status).toBe(401);
    expect((await transcribir(wav(), 'audio/wav', false)).status).toBe(401);
    expect((await transcribir(wav(), 'audio/wav', true, 'https://malicioso.example')).status).toBe(403);
  });

  it('transcribe el WAV con Whisper en español y cuenta palabras y muletillas, sin guardar nada', async () => {
    const r = await transcribir(wav());
    expect(r.status).toBe(200);
    expect(r.body.texto).toContain('mi propuesta es aprobar el piloto');
    expect(r.body.palabras).toBe(14);
    expect(r.body.muletillas).toEqual({ bueno: 1, este: 1, 'o sea': 1, '¿no?': 1 });
    expect(server.ediciones.whisper.at(-1)).toMatchObject({ language: 'es' });
    expect(server.ediciones.whisper.at(-1).bytes).toBeGreaterThanOrEqual(32_000);
    expect((await llamar('/api/private/voz')).body.grabaciones).toHaveLength(0);
  });

  it('rechaza formatos que no son WAV, audios vacíos y de más de 3 minutos', async () => {
    expect((await transcribir(wav(), 'audio/mp4')).status).toBe(415);
    expect((await transcribir(wav(100))).status).toBe(400);
    expect((await transcribir(wav(6 * 1024 * 1024 + 1))).status).toBe(413);
  });

  it('si se acaba la cuota gratuita del día, lo dice con la hora de renovación', async () => {
    server.ediciones.whisperModo = 'cuota';
    const r = await transcribir(wav());
    server.ediciones.whisperModo = 'ok';
    expect(r.status).toBe(429);
    expect(r.body.message).toContain('7:00 p. m.');
  });

  it('guarda las cifras; la primera línea base queda como referencia y se puede cambiar', async () => {
    let r = await llamar('/api/private/voz', { method: 'POST', body: JSON.stringify({ ejercicio: 'linea_base', ...medidas, tramos, texto: 'Bueno, o sea, son tres razones.', nota: 'Aceleré al final.' }) });
    expect(r.status).toBe(201);
    const primera = r.body.grabacion;
    expect(primera).toMatchObject({ ejercicio: 'linea_base', es_base: true, palabras: 6, volumen_db: -22.3, nota: 'Aceleré al final.' });
    expect(primera.muletillas).toEqual({ bueno: 1, 'o sea': 1 });
    expect(primera.tramos).toEqual(tramos);
    expect(primera).not.toHaveProperty('pausas_detalle');

    r = await llamar('/api/private/voz', { method: 'POST', body: JSON.stringify({ ejercicio: 'linea_base', ...medidas, pausas: 20, texto: null }) });
    const segunda = r.body.grabacion;
    expect(segunda).toMatchObject({ es_base: false, palabras: null, muletillas: null, tramos: null });

    // Otro ejercicio tiene su propia línea base.
    r = await llamar('/api/private/voz', { method: 'POST', body: JSON.stringify({ ejercicio: 'libre', clase_id: 'SEA-004', ...medidas }) });
    expect(r.body.grabacion).toMatchObject({ es_base: true, clase_id: 'SEA-004' });

    r = await llamar(`/api/private/voz/${segunda.id}`, { method: 'PATCH', body: JSON.stringify({ es_base: true, nota: 'Mejor ritmo.' }) });
    expect(r.body.grabacion).toMatchObject({ es_base: true, nota: 'Mejor ritmo.' });
    const lista = (await llamar('/api/private/voz')).body.grabaciones;
    expect(lista.filter((g: any) => g.ejercicio === 'linea_base' && g.es_base)).toHaveLength(1);
    expect(lista.find((g: any) => g.id === primera.id).es_base).toBe(false);

    expect((await llamar(`/api/private/voz/${primera.id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await llamar(`/api/private/voz/${primera.id}`, { method: 'DELETE' })).status).toBe(404);
  });

  it('valida las cifras', async () => {
    const mal = (extra: object) => llamar('/api/private/voz', { method: 'POST', body: JSON.stringify({ ejercicio: 'libre', ...medidas, ...extra }) });
    expect((await mal({ habla_ms: 70_000 })).status).toBe(400);
    expect((await mal({ pausas_largas: 13 })).status).toBe(400);
    expect((await mal({ duracion_ms: 10 * 60_000 })).status).toBe(400);
    expect((await mal({ ejercicio: '' })).status).toBe(400);
    expect((await mal({ volumen_db: 5 })).body.grabacion.volumen_db).toBeNull();
    // Momentos de pausa que no cuadran con el total o desordenados se descartan (las cifras se guardan igual).
    expect((await mal({ tramos: tramos.slice(1) })).body.grabacion.tramos).toBeNull();
    expect((await mal({ tramos: [...tramos].reverse() })).body.grabacion.tramos).toBeNull();
  });

  it('el audio nunca se guarda en la base de datos', async () => {
    const columnas = server.sql("SELECT name FROM pragma_table_info('voz_grabacion')").map((c: any) => c.name);
    expect(columnas).not.toContain('audio');
  });
});
