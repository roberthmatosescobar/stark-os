// Laboratorio de voz (0.16): transcripción con Whisper (Workers AI) y mediciones de cada grabación. PRIVADO.
// El audio llega solo para transcribirlo y no se guarda: ni en D1 ni en ningún otro lugar.
import { CODIGO_CLASE } from './programas';
import { tiemposDeWhisper, type TiempoPalabra } from './ingles-voz';
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { contarMuletillas, contarPalabras } from './voz-texto';

const MODELO = '@cf/openai/whisper-large-v3-turbo';
/** 3 minutos de WAV a 16 kHz, mono, 16 bits ≈ 5,8 MB. */
export const MAX_AUDIO_BYTES = 6 * 1024 * 1024;
const MAX_DURACION_MS = 3 * 60_000 + 5_000;

interface FilaGrabacion {
  id: string;
  creado: string;
  ejercicio: string;
  clase_id: string | null;
  duracion_ms: number;
  habla_ms: number;
  pausas: number;
  pausas_largas: number;
  pausa_media_ms: number | null;
  volumen_db: number | null;
  texto: string | null;
  palabras: number | null;
  muletillas: string | null;
  nota: string | null;
  es_base: number;
  pausas_detalle: string | null;
}

const publica = ({ pausas_detalle, ...f }: FilaGrabacion) => ({
  ...f,
  muletillas: f.muletillas ? (JSON.parse(f.muletillas) as Record<string, number>) : null,
  es_base: f.es_base === 1,
  tramos: pausas_detalle ? (JSON.parse(pausas_detalle) as [number, number][]).map(([inicio, fin]) => ({ inicio, fin })) : null,
});

/** Momentos de las pausas: pares [inicio, fin] en ms, crecientes y dentro de la grabación. */
function tramosValidos(v: unknown, pausas: number): string | null {
  if (!Array.isArray(v) || v.length !== pausas || v.length > 2000) return null;
  const pares: [number, number][] = [];
  let anterior = -1;
  for (const t of v) {
    const inicio = (t as { inicio?: unknown })?.inicio;
    const fin = (t as { fin?: unknown })?.fin;
    if (typeof inicio !== 'number' || typeof fin !== 'number' || !Number.isInteger(inicio) || !Number.isInteger(fin)) return null;
    if (inicio < anterior || fin <= inicio || fin > MAX_DURACION_MS + 60_000) return null;
    pares.push([inicio, fin]);
    anterior = fin;
  }
  return JSON.stringify(pares);
}

function aBase64(datos: ArrayBuffer): string {
  const bytes = new Uint8Array(datos);
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binario);
}

/** Envía el WAV a Whisper. En pruebas locales, WHISPER_API apunta a un servidor simulado. */
export async function transcribir(env: Env, audio: ArrayBuffer, idioma: 'es' | 'en' = 'es'): Promise<{ ok: true; texto: string; tiempos: TiempoPalabra[] | null } | { ok: false; codigo: string }> {
  const base64 = aBase64(audio);
  const entrada = { audio: base64, language: idioma, condition_on_previous_text: false };
  try {
    if (env.WHISPER_API) {
      const r = await fetch(`${env.WHISPER_API}/whisper`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entrada) });
      if (r.status === 429) return { ok: false, codigo: 'cuota' };
      if (!r.ok) return { ok: false, codigo: 'servicio' };
      const d = (await r.json()) as { text?: string };
      return { ok: true, texto: (d.text ?? '').trim(), tiempos: tiemposDeWhisper(d) };
    }
    if (!env.AI) return { ok: false, codigo: 'sin_servicio' };
    const d = (await env.AI.run(MODELO as Parameters<Ai['run']>[0], entrada as never)) as { text?: string };
    return { ok: true, texto: (d.text ?? '').trim(), tiempos: tiemposDeWhisper(d) };
  } catch (e) {
    const m = e instanceof Error ? e.message : '';
    // Al agotar la asignación gratuita del día, Workers AI responde con un error de límite (se reinicia a las 00:00 UTC).
    if (/limit|quota|neuron|429|capacity/i.test(m)) return { ok: false, codigo: 'cuota' };
    console.error(JSON.stringify({ level: 'warn', evento: 'whisper', detalle: m.slice(0, 200) }));
    return { ok: false, codigo: 'servicio' };
  }
}

export const MENSAJES: Record<string, [number, string]> = {
  cuota: [429, 'Se acabó la transcripción gratuita de hoy. Se renueva a las 7:00 p. m. (hora de Lima). Tus mediciones de pausas y volumen se guardan igual.'],
  servicio: [502, 'Whisper no respondió. Tus mediciones de pausas y volumen se guardan igual; puedes transcribir más tarde.'],
  sin_servicio: [503, 'La transcripción no está disponible en este entorno.'],
};

const entero = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null);

export async function rutasVoz(request: Request, env: Env, path: string): Promise<Response | null> {
  if (path !== '/api/private/voz' && !path.startsWith('/api/private/voz/')) return null;
  if (request.method !== 'GET' && !sameOrigin(request)) return error(403, 'forbidden_origin', 'private', 'Origen no permitido.');
  const invalido = (m: string) => error(400, 'invalid', 'private', m);

  // Transcripción: recibe el WAV y devuelve el texto con sus conteos. No guarda nada.
  if (path === '/api/private/voz/transcribir' && request.method === 'POST') {
    const tipo = request.headers.get('Content-Type') ?? '';
    if (!/^audio\/(wav|x-wav)/.test(tipo)) return error(415, 'formato', 'private', 'Envía el audio como WAV.');
    const largo = Number(request.headers.get('Content-Length') ?? '0');
    if (largo > MAX_AUDIO_BYTES) return error(413, 'muy_grande', 'private', 'La grabación supera los 3 minutos.');
    const audio = await request.arrayBuffer();
    if (audio.byteLength > MAX_AUDIO_BYTES) return error(413, 'muy_grande', 'private', 'La grabación supera los 3 minutos.');
    if (audio.byteLength < 1000) return invalido('La grabación está vacía.');
    const r = await transcribir(env, audio);
    if (!r.ok) {
      const [estado, mensaje] = MENSAJES[r.codigo];
      return error(estado, r.codigo, 'private', mensaje);
    }
    return json({ ok: true, texto: r.texto, palabras: contarPalabras(r.texto), muletillas: contarMuletillas(r.texto) }, { surface: 'private' });
  }

  if (path === '/api/private/voz' && request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM voz_grabacion ORDER BY creado DESC LIMIT 200').all<FilaGrabacion>();
    return json({ ok: true, grabaciones: results.map(publica) }, { surface: 'private' });
  }

  // Guardar una grabación: las cifras medidas en el iPhone y, si hubo, el texto (los conteos se recalculan aquí).
  if (path === '/api/private/voz' && request.method === 'POST') {
    const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const ejercicio = typeof b.ejercicio === 'string' ? b.ejercicio.trim().slice(0, 120) : '';
    if (!ejercicio) return invalido('Falta el ejercicio.');
    const clase = typeof b.clase_id === 'string' && CODIGO_CLASE.test(b.clase_id) ? b.clase_id : null;
    const duracion = entero(b.duracion_ms, 500, MAX_DURACION_MS);
    const habla = entero(b.habla_ms, 0, MAX_DURACION_MS);
    const pausas = entero(b.pausas, 0, 2000);
    const largas = entero(b.pausas_largas, 0, 2000);
    if (duracion === null || habla === null || pausas === null || largas === null || habla > duracion || largas > pausas)
      return invalido('Las mediciones no son válidas.');
    const media = b.pausa_media_ms === null || b.pausa_media_ms === undefined ? null : entero(b.pausa_media_ms, 0, MAX_DURACION_MS);
    const volumen = typeof b.volumen_db === 'number' && b.volumen_db >= -120 && b.volumen_db <= 0 ? Math.round(b.volumen_db * 10) / 10 : null;
    const texto = typeof b.texto === 'string' && b.texto.trim() ? b.texto.trim().slice(0, 20_000) : null;
    const nota = typeof b.nota === 'string' && b.nota.trim() ? b.nota.trim().slice(0, 2000) : null;
    const detalle = tramosValidos(b.tramos, pausas);
    const id = crypto.randomUUID();
    // La primera línea base pasa a ser la referencia; después solo cambia si la eliges.
    const hayBase = await env.DB.prepare('SELECT 1 FROM voz_grabacion WHERE es_base = 1 AND ejercicio = ?1 LIMIT 1').bind(ejercicio).first();
    await env.DB.prepare(
      `INSERT INTO voz_grabacion (id, creado, ejercicio, clase_id, duracion_ms, habla_ms, pausas, pausas_largas, pausa_media_ms, volumen_db, texto, palabras, muletillas, nota, es_base, pausas_detalle)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)`,
    )
      .bind(
        id,
        new Date().toISOString(),
        ejercicio,
        clase,
        duracion,
        habla,
        pausas,
        largas,
        media,
        volumen,
        texto,
        texto ? contarPalabras(texto) : null,
        texto ? JSON.stringify(contarMuletillas(texto)) : null,
        nota,
        hayBase ? 0 : 1,
        detalle,
      )
      .run();
    const fila = await env.DB.prepare('SELECT * FROM voz_grabacion WHERE id = ?1').bind(id).first<FilaGrabacion>();
    return json({ ok: true, grabacion: publica(fila!) }, { status: 201, surface: 'private' });
  }

  const m = /^\/api\/private\/voz\/([0-9a-f-]{36})$/.exec(path);
  if (m) {
    const fila = await env.DB.prepare('SELECT * FROM voz_grabacion WHERE id = ?1').bind(m[1]).first<FilaGrabacion>();
    if (!fila) return error(404, 'not_found', 'private', 'La grabación no existe.');
    if (request.method === 'DELETE') {
      await env.DB.prepare('DELETE FROM voz_grabacion WHERE id = ?1').bind(m[1]).run();
      return json({ ok: true }, { surface: 'private' });
    }
    if (request.method === 'PATCH') {
      const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
      if ('nota' in b) {
        const nota = typeof b.nota === 'string' && b.nota.trim() ? b.nota.trim().slice(0, 2000) : null;
        await env.DB.prepare('UPDATE voz_grabacion SET nota = ?2 WHERE id = ?1').bind(m[1], nota).run();
      }
      if ('texto' in b) {
        const texto = typeof b.texto === 'string' && b.texto.trim() ? b.texto.trim().slice(0, 20_000) : null;
        await env.DB.prepare('UPDATE voz_grabacion SET texto = ?2, palabras = ?3, muletillas = ?4 WHERE id = ?1')
          .bind(m[1], texto, texto ? contarPalabras(texto) : null, texto ? JSON.stringify(contarMuletillas(texto)) : null)
          .run();
      }
      if (b.es_base === true) {
        await env.DB.batch([
          env.DB.prepare('UPDATE voz_grabacion SET es_base = 0 WHERE ejercicio = ?1').bind(fila.ejercicio),
          env.DB.prepare('UPDATE voz_grabacion SET es_base = 1 WHERE id = ?1').bind(m[1]),
        ]);
      }
      const nueva = await env.DB.prepare('SELECT * FROM voz_grabacion WHERE id = ?1').bind(m[1]).first<FilaGrabacion>();
      return json({ ok: true, grabacion: publica(nueva!) }, { surface: 'private' });
    }
    return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
  }
  return error(404, 'not_found', 'private', 'Ruta no encontrada.');
}
