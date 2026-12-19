// Stark English Academy (0.24). PRIVADO.
// - Las lecciones se sincronizan desde el repositorio privado (academia/ingles/*.json) y viven en D1.
// - Las respuestas se corrigen aquí, con la respuesta esperada de la lección: la app no decide si acertaste.
// - El tiempo es real: intervalos con la actividad abierta y en primer plano, sumados sin solapes.
// - El audio nunca llega a D1: solo se envía a Whisper para transcribir (en inglés) y se descarta.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { gemini } from './jarvis';
import { MINUTOS_SQL } from './pomodoro';
import { MAX_AUDIO_BYTES, MENSAJES, transcribir } from './voz';
import { contarPalabras } from './voz-texto';
import {
  HABILIDADES, PLAN, TIPOS_PRACTICA, actualizarError, balanceTipos, diasEntre, esFecha, faltantes, fechaLima, mismaRespuesta,
  nuevasPermitidas, planDelDia, resumenPlan, siguienteRepaso, sumarDias, tiempoEfectivo, type EstadoError,
} from './ingles-calculo';
import { alinear, contarMuletillas, pausasDeTiempos } from './ingles-voz';
import { actividadVirtual, guardarLectura, rutasInglesExtra } from './ingles-extra';
import { esFormatoLectura } from './ingles-lecturas';
import { PATRON_LECCION, actividades, analizarLeccion, turnos, corregirItem, esperado, minutosLeccion, type Actividad, type Leccion } from './ingles-leccion';

const CARPETA = 'academia/ingles';
const iso = () => new Date().toISOString();
const MAX_SESION_MS = 4 * 3_600_000;

// ── Sincronización desde el repositorio privado ─────────────────────────────────
export interface ResultadoSyncIngles {
  estado: 'sin_token' | 'ok' | 'error';
  revisados: number;
  cargados: string[];
  errores: { archivo: string; motivo: string }[];
  momento: string;
}

export async function guardarLeccion(env: Env, crudo: string, ahora = iso()): Promise<Leccion | string> {
  const l = analizarLeccion(crudo);
  if (typeof l === 'string') return l;
  await env.DB.batch([
    env.DB.prepare('UPDATE in_leccion SET vigente = 0 WHERE id = ?1 AND version != ?2').bind(l.id, l.version),
    env.DB.prepare(
      `INSERT INTO in_leccion (id, version, titulo, nivel, semana, dia, minutos, contenido, vigente, importado)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, ?9)
       ON CONFLICT(id, version) DO UPDATE SET titulo = excluded.titulo, nivel = excluded.nivel, semana = excluded.semana,
         dia = excluded.dia, minutos = excluded.minutos, contenido = excluded.contenido, vigente = 1, importado = excluded.importado`,
    ).bind(l.id, l.version, l.titulo, l.nivel, l.semana, l.dia, minutosLeccion(l), JSON.stringify(l), ahora),
  ]);
  return l;
}

export async function sincronizarIngles(env: Env): Promise<ResultadoSyncIngles> {
  const momento = iso();
  const r: ResultadoSyncIngles = { estado: 'ok', revisados: 0, cargados: [], errores: [], momento };
  if (!env.GH_PRIVADO_TOKEN) return { ...r, estado: 'sin_token' };
  const api = env.GITHUB_API ?? 'https://api.github.com';
  const repo = env.CLASES_REPO ?? 'roberthmatosescobar/stark-os-privado';
  const cab = { Authorization: `Bearer ${env.GH_PRIVADO_TOKEN}`, 'User-Agent': 'stark-os', 'X-GitHub-Api-Version': '2022-11-28' };
  try {
    const res = await fetch(`${api}/repos/${repo}/contents/${CARPETA}`, { headers: { ...cab, Accept: 'application/vnd.github+json' } });
    if (!res.ok) throw new Error(res.status === 404 ? 'No encontré la carpeta de inglés o el token no tiene acceso.' : `GitHub respondió ${res.status}.`);
    const lista = ((await res.json()) as { name: string; path: string; sha: string; type: string }[]).filter((f) => f.type === 'file' && /\.json$/i.test(f.name));
    const previos = await env.DB.prepare('SELECT archivo, sha FROM in_fuente').all<{ archivo: string; sha: string }>();
    const conocido = new Map(previos.results.map((p) => [p.archivo, p.sha]));
    for (const f of lista) {
      r.revisados++;
      if (conocido.get(f.path) === f.sha) continue;
      const raw = await fetch(`${api}/repos/${repo}/contents/${f.path.split('/').map(encodeURIComponent).join('/')}`, {
        headers: { ...cab, Accept: 'application/vnd.github.raw' },
      });
      let resultado = 'ok';
      let id: string | null = null;
      let version: string | null = null;
      if (!raw.ok) resultado = `GitHub respondió ${raw.status}.`;
      else {
        const crudo = await raw.text();
        const l = esFormatoLectura(crudo) ? await guardarLectura(env, crudo, momento) : await guardarLeccion(env, crudo, momento);
        if (typeof l === 'string') resultado = l;
        else ((id = l.id), (version = l.version), r.cargados.push(`${l.id} v${l.version}`));
      }
      if (resultado !== 'ok') r.errores.push({ archivo: f.name, motivo: resultado });
      await env.DB.prepare(
        `INSERT INTO in_fuente (archivo, sha, leccion_id, version, resultado, actualizado) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(archivo) DO UPDATE SET sha = excluded.sha, leccion_id = excluded.leccion_id, version = excluded.version,
           resultado = excluded.resultado, actualizado = excluded.actualizado`,
      )
        .bind(f.path, resultado === 'ok' ? f.sha : `error:${f.sha}`, id, version, resultado, momento)
        .run();
    }
  } catch (e) {
    r.estado = 'error';
    r.errores.push({ archivo: CARPETA, motivo: e instanceof Error ? e.message : 'error' });
  }
  await env.DB.prepare(
    `INSERT INTO sistema_estado (clave, valor, actualizado) VALUES ('ingles_sync', ?1, ?2)
     ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado`,
  )
    .bind(JSON.stringify(r), momento)
    .run();
  return r;
}

async function estadoSyncIngles(env: Env): Promise<ResultadoSyncIngles | null> {
  const f = await env.DB.prepare("SELECT valor FROM sistema_estado WHERE clave = 'ingles_sync'").first<{ valor: string }>();
  return f ? (JSON.parse(f.valor) as ResultadoSyncIngles) : null;
}

// ── Lectura ─────────────────────────────────────────────────────────────────────
/** Práctica libre del laboratorio: no pertenece a ninguna lección. */
export const LIBRE = 'LIBRE';
const ACTIVIDAD_LIBRE = {
  id: 'libre', bloque: 'comunicacion', tipo: 'produccion', modo: 'oral', practica: 'output', habilidad: 'speaking', titulo: 'Práctica libre', minutos: 0,
  objetivo: 'Hablar en inglés sobre el tema que elijas.', ensenanza: '', ejemplo: { en: '', es: '' }, pista: '', solucion: '', ejemplo2: { en: '', es: '' },
  evidencia: '', consigna: 'Habla en inglés sobre el tema que elegiste.', claves: [] as string[],
} as unknown as Actividad & { bloque: string };
async function actividadDe(env: Env, leccionId: unknown, actividadId: unknown): Promise<{ l: Leccion | null; act: (Actividad & { bloque: string }) | undefined; nivel: string }> {
  if (leccionId === LIBRE) return { l: null, act: ACTIVIDAD_LIBRE, nivel: 'A1' };
  const l = typeof leccionId === 'string' ? await leccion(env, leccionId) : null;
  return { l, act: l ? actividades(l).find((a) => a.id === actividadId) : undefined, nivel: l?.nivel ?? 'A1' };
}

async function leccion(env: Env, id: string): Promise<Leccion | null> {
  const f = await env.DB.prepare('SELECT contenido FROM in_leccion WHERE id = ?1 AND vigente = 1').bind(id).first<{ contenido: string }>();
  return f ? (JSON.parse(f.contenido) as Leccion) : null;
}

interface FilaSesion {
  leccion_id: string;
  bloque_id: string;
  actividad_id: string;
  practica: string;
  habilidad: string;
  inicio: string;
  fin: string;
  fecha: string;
}
/** Tiempo efectivo (ms) agrupado por una clave, sin contar dos veces intervalos que se solapan. */
function sumarPor(filas: FilaSesion[], clave: (f: FilaSesion) => string) {
  const grupos = new Map<string, { inicio: number; fin: number }[]>();
  for (const f of filas) {
    const k = clave(f);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k)!.push({ inicio: Date.parse(f.inicio), fin: Date.parse(f.fin) });
  }
  return Object.fromEntries([...grupos].map(([k, v]) => [k, tiempoEfectivo(v)]));
}

function inicioSemana(hoy: string) {
  const dow = new Date(`${hoy}T00:00:00Z`).getUTCDay();
  return sumarDias(hoy, -((dow + 6) % 7));
}

// ── Corrección con JARVIS (Gemini gratuito) ─────────────────────────────────────
function instruccionesCorreccion(d: { texto: string; consigna: string; claves: string[]; nivel: string; oral: boolean }) {
  return `STARK-ENGLISH-CORRECCION
Eres JARVIS, tutor de inglés de un estudiante hispanohablante de nivel ${d.nivel}. Corrige su ${d.oral ? 'respuesta hablada (es una transcripción automática: puede tener errores del reconocimiento, no del alumno; si algo parece error de transcripción, dilo así)' : 'texto escrito'}.
Consigna: ${d.consigna}
Debía usar: ${d.claves.join(', ') || '(libre)'}
${d.oral ? 'No evalúes el acento ni la pronunciación: solo gramática, vocabulario, orden y si cumplió la consigna.' : ''}
Primero quiero AUTOCORREGIRME: en "marcas" señala cada error con el fragmento exacto y una pista en español que NO revele la corrección.
Responde SOLO JSON con esta forma:
{"bien": "lo que hizo bien, en español, una frase", "marcas": [{"fragmento": "…", "tipo": "gramatica|vocabulario|orden|ortografia|consigna", "pista": "…"}], "corregido": "su texto corregido en inglés natural, cambiando lo mínimo", "explicacion": "por qué, en español, máximo 3 frases", "siguiente": "un consejo concreto para el próximo intento"}
No inventes datos personales. Si no hay errores, "marcas" va vacío.

Respuesta del alumno:
"""${d.texto}"""`;
}

function leerCorreccion(t: string) {
  try {
    const d = JSON.parse(t.replace(/^```(json)?|```$/g, '').trim());
    if (!Array.isArray(d.marcas) || typeof d.corregido !== 'string') return null;
    return {
      bien: String(d.bien ?? '').slice(0, 400),
      marcas: d.marcas.slice(0, 12).map((m: any) => ({ fragmento: String(m.fragmento ?? '').slice(0, 200), tipo: String(m.tipo ?? ''), pista: String(m.pista ?? '').slice(0, 300) })),
      corregido: d.corregido.slice(0, 3000),
      explicacion: String(d.explicacion ?? '').slice(0, 800),
      siguiente: String(d.siguiente ?? '').slice(0, 400),
    };
  } catch {
    return null;
  }
}

// ── Voz en inglés (Workers AI, dentro de la asignación gratuita diaria) ─────────
// Voz principal: Deepgram Aura-2 con acento británico (Pandora, Draco), porque USIL enseña con Speakout (inglés británico).
// Cada frase se genera una sola vez por voz y se guarda en D1. Para no salir de la asignación gratuita
// (10.000 neuronas/día, compartidas con Whisper), Aura-2 tiene un tope diario de caracteres; pasado el tope
// se usa MeloTTS, que cuesta mucho menos, y si tampoco hay, la app usa la voz del iPhone.
export const VOCES = {
  'gb-f': { modelo: '@cf/deepgram/aura-2-en', speaker: 'pandora', nombre: 'Británica (mujer)' },
  'gb-m': { modelo: '@cf/deepgram/aura-2-en', speaker: 'draco', nombre: 'Británica (hombre)' },
  'us-f': { modelo: '@cf/deepgram/aura-2-en', speaker: 'thalia', nombre: 'Estadounidense (mujer)' },
  'us-m': { modelo: '@cf/deepgram/aura-2-en', speaker: 'apollo', nombre: 'Estadounidense (hombre)' },
} as const;
export type Voz = keyof typeof VOCES;
export const esVoz = (v: unknown): v is Voz => typeof v === 'string' && v in VOCES;
/** Caracteres de Aura-2 por día (≈2.727 neuronas por 1.000): deja margen para Whisper dentro de las 10.000 gratuitas. */
export const TOPE_AURA_DIA = 3000;
const RESPALDOS = ['@cf/deepgram/aura-1', '@cf/myshell-ai/melotts'];

function deBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function aBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
/** Los modelos responden de formas distintas: flujo binario, bytes o JSON con «audio» en base64. */
async function bytesDe(r: unknown): Promise<Uint8Array | null> {
  if (!r) return null;
  if (r instanceof ReadableStream) return new Uint8Array(await new Response(r).arrayBuffer());
  if (r instanceof ArrayBuffer) return new Uint8Array(r);
  if (r instanceof Uint8Array) return r;
  if (r instanceof Response) return new Uint8Array(await r.arrayBuffer());
  const audio = (r as { audio?: unknown }).audio;
  if (typeof audio === 'string') return deBase64(audio);
  if (audio && typeof audio === 'object') return bytesDe(audio);
  return null;
}
/** Formato real de los bytes: solo se acepta audio que el iPhone pueda reproducir. */
export function formatoAudio(b: Uint8Array): 'audio/mpeg' | 'audio/wav' | 'audio/ogg' | null {
  if (b.length < 4) return null;
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) return 'audio/mpeg'; // ID3
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return 'audio/mpeg'; // cuadro MPEG
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46) return 'audio/wav'; // RIFF
  if (b[0] === 0x4f && b[1] === 0x67 && b[2] === 0x67 && b[3] === 0x53) return 'audio/ogg'; // OggS
  return null;
}

async function claveTexto(t: string) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
/** Día UTC: la asignación gratuita de Workers AI se reinicia a las 00:00 UTC. */
async function auraUsadaHoy(env: Env, ahora = new Date()): Promise<number> {
  const desde = `${ahora.toISOString().slice(0, 10)}T00:00:00.000Z`;
  const r = await env.DB.prepare("SELECT COALESCE(SUM(LENGTH(texto)), 0) AS c FROM in_audio WHERE modelo LIKE '%aura%' AND creado >= ?1").bind(desde).first<{ c: number }>();
  return r?.c ?? 0;
}

async function generar(env: Env, modelo: string, texto: string, speaker?: string): Promise<Uint8Array | null> {
  if (env.WHISPER_API) {
    // Pruebas locales: servidor simulado.
    const r = await fetch(`${env.WHISPER_API}/tts`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ modelo, prompt: texto, speaker }) });
    if (r.status === 429) throw new Error('429 quota');
    return r.ok ? await bytesDe(await r.json()) : null;
  }
  if (!env.AI) return null;
  if (modelo.includes('melotts')) return bytesDe(await env.AI.run(modelo as Parameters<Ai['run']>[0], { prompt: texto, lang: 'en' } as never));
  // Deepgram (Aura): como en la documentación de Cloudflare, respuesta HTTP cruda con el MP3.
  const entrada: Record<string, string> = { text: texto };
  if (speaker) entrada.speaker = speaker;
  const r = (await env.AI.run(modelo as Parameters<Ai['run']>[0], entrada as never, { returnRawResponse: true } as never)) as unknown;
  if (r instanceof Response) {
    if (!r.ok) throw new Error(`${modelo} respondió ${r.status}: ${(await r.text().catch(() => '')).slice(0, 160)}`);
    const tipo = r.headers.get('content-type') ?? '';
    if (tipo.includes('json')) throw new Error(`${modelo} devolvió JSON: ${(await r.text().catch(() => '')).slice(0, 160)}`);
    return new Uint8Array(await r.arrayBuffer());
  }
  return bytesDe(r);
}

/** Último problema de la voz, para el diagnóstico en la app. */
async function anotarFallo(env: Env, modelo: string, mensaje: string) {
  await env.DB.prepare(
    `INSERT INTO sistema_estado (clave, valor, actualizado) VALUES ('ingles_voz_fallo', ?1, ?2)
     ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado`,
  )
    .bind(JSON.stringify({ modelo, mensaje: mensaje.slice(0, 300) }), iso())
    .run()
    .catch(() => undefined);
}

export async function vozIngles(
  env: Env,
  texto: string,
  voz: Voz = 'gb-f',
  opciones: { soloAura?: boolean } = {},
): Promise<{ ok: true; mp3: Uint8Array; modelo: string } | { ok: false; codigo: 'cuota' | 'servicio' | 'sin_servicio' }> {
  const limpio = texto.replace(/\s+/g, ' ').trim();
  const v = VOCES[voz];
  const clave = await claveTexto(`${voz}|${limpio}`);
  const guardado = await env.DB.prepare('SELECT mp3, modelo FROM in_audio WHERE clave = ?1').bind(clave).first<{ mp3: string; modelo: string }>();
  // Un audio de respaldo (MeloTTS) se reemplaza por la voz buena cuando vuelve a haber cupo.
  const cupo = (await auraUsadaHoy(env)) + limpio.length <= TOPE_AURA_DIA;
  if (guardado && (guardado.modelo === v.modelo || !cupo)) return { ok: true, mp3: deBase64(guardado.mp3), modelo: guardado.modelo };
  if (!env.WHISPER_API && !env.AI) return { ok: false, codigo: 'sin_servicio' };
  const respaldos = RESPALDOS.filter((m) => cupo || m.includes('melotts'));
  const intentos = opciones.soloAura ? (cupo ? [v.modelo] : []) : cupo ? [v.modelo, ...respaldos] : respaldos;
  let ultimo: 'cuota' | 'servicio' = 'cuota';
  for (const modelo of intentos) {
    try {
      const bytes = await generar(env, modelo, limpio, modelo === v.modelo ? v.speaker : modelo.includes('aura-1') ? (voz.endsWith('m') ? 'orion' : 'luna') : undefined);
      if (bytes && bytes.length > 200) {
        await env.DB.prepare('INSERT OR REPLACE INTO in_audio (clave, texto, modelo, mp3, bytes, creado) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
          .bind(clave, limpio, modelo, aBase64(bytes), bytes.length, iso())
          .run();
        return { ok: true, mp3: bytes, modelo };
      }
      ultimo = 'servicio';
      await anotarFallo(env, modelo, bytes ? `audio demasiado corto (${bytes.length} bytes)` : 'sin audio en la respuesta');
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      ultimo = /limit|quota|neuron|429|capacity/i.test(m) ? 'cuota' : 'servicio';
      console.error(JSON.stringify({ level: 'warn', evento: 'tts', modelo, detalle: m.slice(0, 200) }));
      await anotarFallo(env, modelo, m);
    }
  }
  if (guardado) return { ok: true, mp3: deBase64(guardado.mp3), modelo: guardado.modelo };
  return { ok: false, codigo: ultimo };
}

/** Textos que se escuchan en una lección (ejemplos, ítems, lecturas, frases y tarjetas), con su voz. */
export function textosDeAudio(l: Leccion, acento: 'gb' | 'us' = 'gb'): { texto: string; voz: Voz }[] {
  const f = `${acento}-f` as Voz;
  const m = `${acento}-m` as Voz;
  const out: { texto: string; voz: Voz }[] = [];
  const agregar = (t: string | undefined) => {
    if (!t) return;
    turnos(t).forEach((x, _i, todos) => {
      const hablantes = [...new Set(todos.map((y) => y.hablante))];
      out.push({ texto: x.texto, voz: hablantes.indexOf(x.hablante) % 2 ? m : f });
    });
  };
  for (const t of l.tarjetas) agregar(t.en[0]);
  for (const a of actividades(l)) {
    agregar(a.ejemplo?.en);
    agregar(a.ejemplo2?.en);
    if (a.texto) agregar(a.texto);
    for (const fr of a.frases ?? []) agregar(fr);
    for (const it of a.guiada ?? []) agregar(it.audio);
  }
  const vistos = new Set<string>();
  return out.filter((x) => x.texto && !vistos.has(`${x.voz}|${x.texto}`) && vistos.add(`${x.voz}|${x.texto}`));
}

/**
 * Cron: deja listo el audio británico de la clase que toca (y la siguiente), sin pasar el tope diario.
 * Nunca usa el respaldo: si no hay cupo hoy, sigue mañana.
 */
export async function pregenerarAudios(env: Env, maxFrases = 40): Promise<number> {
  const filas = await env.DB.prepare(
    'SELECT contenido FROM in_leccion WHERE vigente = 1 ORDER BY semana, dia, id',
  ).all<{ contenido: string }>();
  const hechas = new Map(
    (await env.DB.prepare("SELECT leccion_id, COUNT(*) AS n FROM in_progreso WHERE estado = 'hecha' GROUP BY leccion_id").all<{ leccion_id: string; n: number }>()).results.map((r) => [r.leccion_id, r.n]),
  );
  const pendientes = filas.results.map((f) => JSON.parse(f.contenido) as Leccion).filter((l) => (hechas.get(l.id) ?? 0) < actividades(l).length).slice(0, 2);
  let n = 0;
  for (const l of pendientes) {
    for (const t of textosDeAudio(l)) {
      if (n >= maxFrases) return n;
      const clave = await claveTexto(`${t.voz}|${t.texto.replace(/\s+/g, ' ').trim()}`);
      const ya = await env.DB.prepare('SELECT modelo FROM in_audio WHERE clave = ?1').bind(clave).first<{ modelo: string }>();
      if (ya?.modelo.includes('aura')) continue;
      const r = await vozIngles(env, t.texto, t.voz, { soloAura: true });
      if (!r.ok) return n;
      n++;
    }
  }
  return n;
}

// ── Conversación con JARVIS (role-play por voz) ───────────────────────────────
export const ESCENARIOS = [
  {
    id: 'networking',
    titulo: 'Networking en un evento',
    objetivo: 'Preséntate, di de dónde eres y a qué te dedicas, y haz al menos una pregunta.',
    rol: 'You are Emma, a friendly British marketing manager from Manchester, meeting the student at a business networking event in London.',
    apertura: "Hi there! I'm Emma. I don't think we've met. What's your name?",
  },
  {
    id: 'hotel',
    titulo: 'Registro en un hotel',
    objetivo: 'Haz el registro: nombre, deletreo del apellido, nacionalidad y motivo del viaje.',
    rol: 'You are a polite receptionist at a hotel in Edinburgh. The student is a guest checking in.',
    apertura: 'Good evening, welcome to the Kingsway Hotel. Have you got a reservation?',
  },
  {
    id: 'colega',
    titulo: 'Café con un colega nuevo',
    objetivo: 'Conversa sobre tu trabajo, tu ciudad y tu día.',
    rol: 'You are Tom, a new British colleague from Bristol having a coffee with the student in the office kitchen.',
    apertura: "Morning! I'm Tom, I'm new here. Coffee? So, what do you do here?",
  },
  {
    id: 'caene',
    titulo: 'Presentar CAENE',
    objetivo: 'Explica en frases simples qué es CAENE y qué haces tú allí.',
    rol: 'You are Sarah, a British university director interested in partnerships, meeting the student, who works at CAENE, a Peruvian organisation that connects young people with the business world.',
    apertura: "Nice to meet you. So, you're from CAENE? What is CAENE, exactly?",
  },
  {
    id: 'aeropuerto',
    titulo: 'En el aeropuerto',
    objetivo: 'Responde preguntas de control: de dónde vienes, por qué viajas y dónde te alojas.',
    rol: 'You are a friendly UK Border Force officer at Heathrow airport asking the student simple arrival questions.',
    apertura: 'Good afternoon. Passport, please. Where are you travelling from today?',
  },
] as const;
export type Escenario = (typeof ESCENARIOS)[number]['id'];
const MAX_TURNOS = 8;

function promptTurno(e: (typeof ESCENARIOS)[number], nivel: string, mensajes: { rol: string; texto: string }[]) {
  return `STARK-ENGLISH-CONVERSACION
${e.rol}
The student is a Spanish speaker learning British English at CEFR level ${nivel}. Speak British English.
Rules: reply in 1–2 short, natural sentences that a ${nivel} learner can understand, and usually end with a simple question to keep the conversation going.
Do not correct mistakes during the conversation (feedback comes at the end). If you cannot understand the student, politely ask them to say it again.
The student's messages are speech transcriptions: ignore small transcription errors.
Never invent personal data about the student. Stay in your role.
Reply ONLY with JSON: {"respuesta": "your reply", "terminado": false}. Set "terminado" to true only if the conversation has reached a natural end.

Conversation so far:
${mensajes.map((m) => `${m.rol === 'jarvis' ? 'YOU' : 'STUDENT'}: ${m.texto}`).join('\n')}`;
}

function promptCierre(e: (typeof ESCENARIOS)[number], nivel: string, mensajes: { rol: string; texto: string }[]) {
  return `STARK-ENGLISH-CIERRE
Eres JARVIS, tutor de inglés británico. El alumno (hispanohablante, nivel ${nivel}) tuvo esta conversación de práctica: «${e.titulo}». Objetivo: ${e.objetivo}
Sus mensajes son transcripciones automáticas de voz: no penalices errores que parezcan del reconocimiento ni el acento.
Devuelve SOLO JSON:
{"bien": "qué hizo bien, en español, 1–2 frases",
 "objetivo_cumplido": true,
 "errores": [{"dijiste": "frase exacta del alumno", "mejor": "versión natural en inglés británico", "por_que": "explicación breve en español"}],
 "frases_utiles": [{"en": "frase útil para esta situación", "es": "traducción"}],
 "siguiente": "un consejo concreto en español para la próxima vez"}
Máximo 4 errores (los más importantes) y 4 frases útiles. Si no hay errores, "errores" va vacío.

Conversación:
${mensajes.map((m) => `${m.rol === 'jarvis' ? 'INTERLOCUTOR' : 'ALUMNO'}: ${m.texto}`).join('\n')}`;
}

const json5 = (t: string) => {
  try {
    return JSON.parse(t.replace(/^```(json)?|```$/g, '').trim()) as Record<string, unknown>;
  } catch {
    return null;
  }
};

// ── Diccionario ──────────────────────────────────────────────────────────────
export interface EntradaDiccionario {
  palabra: string;
  fonetica: string | null;
  significados: { tipo: string; definicion: string; ejemplo: string | null }[];
  es: string | null;
  fuente: string;
}
async function buscarPalabra(env: Env, palabra: string): Promise<EntradaDiccionario | null | 'error'> {
  const base = env.DICCIONARIO_API ?? 'https://api.dictionaryapi.dev';
  let d: unknown;
  try {
    const r = await fetch(`${base}/api/v2/entries/en/${encodeURIComponent(palabra)}`, { headers: { Accept: 'application/json', 'User-Agent': 'stark-os' } });
    if (r.status === 404) return null;
    if (!r.ok) return 'error';
    d = await r.json();
  } catch {
    return 'error';
  }
  const entradas = Array.isArray(d) ? (d as { phonetics?: { text?: string; audio?: string }[]; phonetic?: string; meanings?: { partOfSpeech?: string; definitions?: { definition?: string; example?: string }[] }[] }[]) : [];
  if (!entradas.length) return null;
  const fon = entradas.flatMap((e) => e.phonetics ?? []);
  // Preferimos la pronunciación británica (las grabaciones «-uk» indican la variante).
  const fonetica = fon.find((f) => /-uk\.mp3|_gb_/.test(f.audio ?? '') && f.text)?.text ?? entradas.find((e) => e.phonetic)?.phonetic ?? fon.find((f) => f.text)?.text ?? null;
  const significados = entradas
    .flatMap((e) => e.meanings ?? [])
    .filter((m) => m.definitions?.[0]?.definition)
    .slice(0, 3)
    .map((m) => ({ tipo: String(m.partOfSpeech ?? ''), definicion: String(m.definitions![0].definition).slice(0, 300), ejemplo: m.definitions![0].example ? String(m.definitions![0].example).slice(0, 200) : null }));
  let es: string | null = null;
  const g = await gemini(env, `STARK-ENGLISH-DICCIONARIO\nTraduce al español la palabra inglesa «${palabra}» en 1 a 4 palabras (las acepciones más comunes, separadas por coma). Responde SOLO JSON: {"es": "..."}`, { json: true, max: 60 });
  if (g.ok) es = String(json5(g.respuesta)?.es ?? '').slice(0, 80) || null;
  return { palabra, fonetica, significados, es, fuente: 'Wiktionary vía Free Dictionary API (CC BY-SA)' };
}

const entero = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null);
const idCliente = (v: unknown) => (typeof v === 'string' && /^[\w-]{8,64}$/.test(v) ? v : null);

export async function rutasIngles(request: Request, env: Env, path: string): Promise<Response | null> {
  if (path !== '/api/private/ingles' && !path.startsWith('/api/private/ingles/')) return null;
  if (request.method !== 'GET' && !sameOrigin(request)) return error(403, 'forbidden_origin', 'private', 'Origen no permitido.');
  const invalido = (m: string) => error(400, 'invalid', 'private', m);
  const ok = (d: Record<string, unknown>) => json({ ok: true, ...d }, { surface: 'private' });
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, any>;
  const hoy = fechaLima();
  const extra = await rutasInglesExtra(request, env, path);
  if (extra) return extra;

  // Resumen: lecciones, avance, dónde quedaste, tiempo real de hoy y de la semana, repasos y errores pendientes.
  if (path === '/api/private/ingles' && request.method === 'GET') {
    const lecciones = await env.DB.prepare('SELECT id, version, titulo, nivel, semana, dia, minutos, contenido FROM in_leccion WHERE vigente = 1 ORDER BY semana, dia, id').all<{
      id: string; version: string; titulo: string; nivel: string; semana: number; dia: number; minutos: number; contenido: string;
    }>();
    const prog = await env.DB.prepare("SELECT leccion_id, COUNT(*) AS hechas FROM in_progreso WHERE estado = 'hecha' GROUP BY leccion_id").all<{ leccion_id: string; hechas: number }>();
    const hechas = new Map(prog.results.map((p) => [p.leccion_id, p.hechas]));
    const lunes = inicioSemana(hoy);
    const sesiones = await env.DB.prepare('SELECT * FROM in_sesion WHERE fecha >= ?1').bind(lunes).all<FilaSesion>();
    const deHoy = sesiones.results.filter((s) => s.fecha === hoy);
    const cursor = await env.DB.prepare("SELECT leccion_id, actividad_id, item, actualizado FROM in_cursor WHERE clave = 'actual'").first();
    const repasos = await env.DB.prepare('SELECT COUNT(*) AS n FROM in_tarjeta WHERE vence <= ?1').bind(hoy).first<{ n: number }>();
    const errores = await env.DB.prepare('SELECT COUNT(*) AS abiertos, SUM(CASE WHEN siguiente <= ?1 THEN 1 ELSE 0 END) AS hoy FROM in_error WHERE cerrado = 0').bind(hoy).first<{ abiertos: number; hoy: number | null }>();
    const inmersion = await env.DB.prepare('SELECT COALESCE(SUM(minutos), 0) AS m FROM in_inmersion WHERE fecha >= ?1').bind(lunes).first<{ m: number }>();
    const dia = diasEntre(PLAN.inicio, hoy);
    const todas = await env.DB.prepare('SELECT inicio, fin FROM in_sesion').all<{ inicio: string; fin: string }>();
    const inicioHoy = new Date(Date.parse(`${hoy}T00:00:00-05:00`)).toISOString();
    const pomodoro = await env.DB.prepare(
      `SELECT COALESCE(SUM(${MINUTOS_SQL}), 0) AS m, COUNT(*) AS n FROM pomodoro WHERE clase_id LIKE 'ENG-%' AND tipo = 'enfoque' AND estado = 'completado' AND inicio >= ?1`,
    )
      .bind(inicioHoy)
      .first<{ m: number; n: number }>();
    return ok({
      pomodoro_hoy: { minutos: Math.round(pomodoro?.m ?? 0), pomodoros: pomodoro?.n ?? 0 },
      total_ms: tiempoEfectivo(todas.results.map((s) => ({ inicio: Date.parse(s.inicio), fin: Date.parse(s.fin) }))),
      lecciones: lecciones.results.map(({ contenido, ...l }) => ({
        ...l,
        actividades: actividades(JSON.parse(contenido) as Leccion).length,
        hechas: hechas.get(l.id) ?? 0,
      })),
      cursor: cursor ?? null,
      hoy: { fecha: hoy, plan: planDelDia(hoy), por_bloque: sumarPor(deHoy, (s) => s.bloque_id) },
      semana: {
        desde: lunes,
        por_tipo: sumarPor(sesiones.results, (s) => s.practica),
        total: tiempoEfectivo(sesiones.results.map((s) => ({ inicio: Date.parse(s.inicio), fin: Date.parse(s.fin) }))),
        inmersion_min: inmersion?.m ?? 0,
      },
      plan: { ...PLAN, dia_del_plan: dia >= 0 ? dia + 1 : null, empieza_en: dia < 0 ? -dia : 0, resumen: resumenPlan() },
      repasos_hoy: repasos?.n ?? 0,
      errores: { abiertos: errores?.abiertos ?? 0, hoy: errores?.hoy ?? 0 },
      sync: await estadoSyncIngles(env),
      sync_configurado: Boolean(env.GH_PRIVADO_TOKEN),
    });
  }

  if (path === '/api/private/ingles/sincronizar' && request.method === 'POST') return ok({ sync: await sincronizarIngles(env) });

  // Una lección con tu avance en cada actividad y tus grabaciones (solo metadatos).
  const mLeccion = /^\/api\/private\/ingles\/leccion\/(ENG-[A-Z0-9]{2}-\d{3})$/.exec(path);
  if (mLeccion && request.method === 'GET') {
    const l = await leccion(env, mLeccion[1]);
    if (!l) return error(404, 'not_found', 'private', 'La lección todavía no está cargada.');
    const prog = await env.DB.prepare('SELECT actividad_id, estado, item, borrador, datos, actualizado FROM in_progreso WHERE leccion_id = ?1').bind(l.id).all();
    const tomas = await env.DB.prepare(
      'SELECT id, actividad_id, item_id, ronda, duracion_ms, habla_ms, pausas, texto, palabras, faltan, correccion, creado, esperado, reconocido, muletillas, tipo FROM in_toma WHERE leccion_id = ?1 ORDER BY creado',
    )
      .bind(l.id)
      .all<Record<string, any>>();
    const resueltos = await env.DB.prepare(
      `SELECT actividad_id, item_id, MAX(correcto) AS correcto, MAX(CASE WHEN modo = 'asistido' THEN 1 ELSE 0 END) AS ayuda, COUNT(*) AS intentos
       FROM in_intento WHERE leccion_id = ?1 AND origen = 'clase' GROUP BY actividad_id, item_id`,
    )
      .bind(l.id)
      .all();
    return ok({
      leccion: l,
      progreso: Object.fromEntries(prog.results.map((p: any) => [p.actividad_id, { ...p, datos: p.datos ? JSON.parse(p.datos) : null }])),
      items: resueltos.results,
      tomas: tomas.results.map((t) => ({ ...t, faltan: t.faltan ? JSON.parse(t.faltan) : null, correccion: t.correccion ? JSON.parse(t.correccion) : null })),
    });
  }

  // Guardar dónde quedaste, tu borrador o marcar una actividad como hecha.
  if (path === '/api/private/ingles/progreso' && request.method === 'POST') {
    const b = await cuerpo();
    const l = typeof b.leccion_id === 'string' ? await leccion(env, b.leccion_id) : null;
    if (!l) return invalido('La lección no existe.');
    const act = actividades(l).find((a) => a.id === b.actividad_id);
    if (!act) return invalido('La actividad no existe.');
    const item = entero(b.item, 0, 500) ?? 0;
    const estado = b.estado === 'hecha' ? 'hecha' : 'en_curso';
    const borrador = typeof b.borrador === 'string' ? b.borrador.slice(0, 8000) : null;
    const datos = b.datos && typeof b.datos === 'object' ? JSON.stringify(b.datos).slice(0, 4000) : null;
    const ahora = iso();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO in_progreso (leccion_id, actividad_id, estado, item, borrador, datos, actualizado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(leccion_id, actividad_id) DO UPDATE SET
           estado = CASE WHEN in_progreso.estado = 'hecha' THEN 'hecha' ELSE excluded.estado END,
           item = excluded.item, borrador = COALESCE(excluded.borrador, in_progreso.borrador),
           datos = COALESCE(excluded.datos, in_progreso.datos), actualizado = excluded.actualizado`,
      ).bind(l.id, act.id, estado, item, borrador, datos, ahora),
      env.DB.prepare(
        `INSERT INTO in_cursor (clave, leccion_id, actividad_id, item, actualizado) VALUES ('actual', ?1, ?2, ?3, ?4)
         ON CONFLICT(clave) DO UPDATE SET leccion_id = excluded.leccion_id, actividad_id = excluded.actividad_id, item = excluded.item, actualizado = excluded.actualizado`,
      ).bind(l.id, act.id, item, ahora),
    ]);
    // Al terminar todas las actividades, las tarjetas de la lección entran al repaso (máximo 15 nuevas por día).
    let tarjetasNuevas = 0;
    const total = actividades(l).length;
    const hechas = await env.DB.prepare("SELECT COUNT(*) AS n FROM in_progreso WHERE leccion_id = ?1 AND estado = 'hecha'").bind(l.id).first<{ n: number }>();
    if ((hechas?.n ?? 0) >= total) {
      const yaHoy = await env.DB.prepare('SELECT COUNT(*) AS n FROM in_tarjeta WHERE introducida = ?1').bind(hoy).first<{ n: number }>();
      const vencidos = await env.DB.prepare('SELECT COUNT(*) AS n FROM in_tarjeta WHERE vence <= ?1').bind(hoy).first<{ n: number }>();
      const cupo = Math.max(0, nuevasPermitidas(vencidos?.n ?? 0) - (yaHoy?.n ?? 0));
      const existentes = await env.DB.prepare('SELECT id FROM in_tarjeta WHERE leccion_id = ?1').bind(l.id).all<{ id: string }>();
      const tiene = new Set(existentes.results.map((e) => e.id));
      const nuevas = l.tarjetas.filter((t) => !tiene.has(`${l.id}|${t.id}`)).slice(0, cupo);
      if (nuevas.length)
        await env.DB.batch(
          nuevas.map((t) =>
            env.DB.prepare('INSERT OR IGNORE INTO in_tarjeta (id, leccion_id, es, en, paso, vence, introducida) VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6)').bind(
              `${l.id}|${t.id}`, l.id, t.es, JSON.stringify(t.en), sumarDias(hoy, 1), hoy,
            ),
          ),
        );
      tarjetasNuevas = nuevas.length;
    }
    return ok({ tarjetas_nuevas: tarjetasNuevas });
  }

  // Responder un ítem de clase o de Mis errores. El servidor corrige y decide el modo del intento.
  if (path === '/api/private/ingles/intento' && request.method === 'POST') {
    const b = await cuerpo();
    const cid = idCliente(b.cliente_id);
    if (!cid) return invalido('Falta el id del intento.');
    const previo = await env.DB.prepare('SELECT correcto, modo FROM in_intento WHERE cliente_id = ?1').bind(cid).first<{ correcto: number | null; modo: string }>();
    if (previo) return ok({ correcto: previo.correcto === null ? null : previo.correcto === 1, modo: previo.modo, repetido: true });
    const l = typeof b.leccion_id === 'string' ? await leccion(env, b.leccion_id) : null;
    const act = l ? (actividades(l).find((a) => a.id === b.actividad_id) as Actividad | undefined) : undefined;
    const it = act?.guiada?.find((x) => x.id === b.item_id);
    if (!l || !act || !it) return invalido('El ítem no existe.');
    const respuesta = typeof b.respuesta === 'string' ? b.respuesta.trim().slice(0, 2000) : '';
    if (!respuesta) return invalido('Escribe una respuesta.');
    const ayuda = b.ayuda === true;
    const origen = b.origen === 'error' ? 'error' : 'clase';
    const correcto = corregirItem(act, it, respuesta);
    const antes = await env.DB.prepare('SELECT COUNT(*) AS n FROM in_intento WHERE leccion_id = ?1 AND actividad_id = ?2 AND item_id = ?3')
      .bind(l.id, act.id, it.id)
      .first<{ n: number }>();
    const modo = ayuda ? 'asistido' : (antes?.n ?? 0) > 0 ? 'posterior' : 'primero';
    const ahora = iso();
    await env.DB.prepare(
      'INSERT INTO in_intento (id, cliente_id, leccion_id, actividad_id, item_id, respuesta, correcto, modo, origen, fecha, creado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)',
    )
      .bind(crypto.randomUUID(), cid, l.id, act.id, it.id, respuesta, correcto === null ? null : correcto ? 1 : 0, modo, origen, hoy, ahora)
      .run();
    // Banco de errores.
    let error_estado: { cerrado: boolean; aciertos: number } | null = null;
    if (correcto !== null) {
      const clave = `${l.id}|${act.id}|${it.id}`;
      const e = await env.DB.prepare('SELECT * FROM in_error WHERE clave = ?1').bind(clave).first<Record<string, any>>();
      const resultado = !correcto ? 'fallo' : ayuda ? 'ayuda' : 'autonomo';
      if (e) {
        // En clase, un acierto el mismo día en que fallaste no cierra nada: cuenta lo que haces en Mis errores o días después.
        const previoEstado: EstadoError = { aciertos: JSON.parse(e.aciertos), cerrado: e.cerrado === 1, recurrencia: e.recurrencia, siguiente: e.siguiente };
        if (resultado === 'fallo' && previoEstado.cerrado === false && fechaLima(Date.parse(e.actualizado)) === hoy && origen === 'clase') {
          await env.DB.prepare('UPDATE in_error SET ultima_respuesta = ?1, actualizado = ?2 WHERE id = ?3').bind(respuesta, ahora, e.id).run();
          error_estado = { cerrado: false, aciertos: previoEstado.aciertos.length };
        } else {
          const n = actualizarError(previoEstado, hoy, resultado);
          await env.DB.prepare('UPDATE in_error SET aciertos = ?1, cerrado = ?2, recurrencia = ?3, siguiente = ?4, ultima_respuesta = ?5, actualizado = ?6 WHERE id = ?7')
            .bind(JSON.stringify(n.aciertos), n.cerrado ? 1 : 0, n.recurrencia, n.siguiente, respuesta, ahora, e.id)
            .run();
          error_estado = { cerrado: n.cerrado, aciertos: n.aciertos.length };
        }
      } else if (!correcto) {
        await env.DB.prepare(
          `INSERT INTO in_error (id, clave, leccion_id, actividad_id, item_id, habilidad, enunciado, esperado, ultima_respuesta, siguiente, creado, actualizado)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)`,
        )
          .bind(crypto.randomUUID(), clave, l.id, act.id, it.id, act.habilidad, it.enunciado ?? it.audio ?? '', esperado(act, it), respuesta, sumarDias(hoy, 1), ahora)
          .run();
        error_estado = { cerrado: false, aciertos: 0 };
      }
    }
    return ok({
      correcto,
      modo,
      error: error_estado,
      // La solución solo se devuelve después de responder.
      solucion: correcto === false ? esperado(act, it) : null,
      explicacion: it.explicacion ?? null,
    });
  }

  // Práctica: repasos que vencen hoy y el banco de errores.
  if (path === '/api/private/ingles/practica' && request.method === 'GET') {
    const tarjetas = await env.DB.prepare('SELECT id, leccion_id, es, paso, vence FROM in_tarjeta WHERE vence <= ?1 ORDER BY vence, id LIMIT 100').bind(hoy).all();
    const total = await env.DB.prepare('SELECT COUNT(*) AS n, MIN(vence) AS proxima FROM in_tarjeta WHERE vence > ?1').bind(hoy).first();
    const errores = await env.DB.prepare(
      'SELECT id, leccion_id, actividad_id, item_id, habilidad, enunciado, esperado, ultima_respuesta, aciertos, cerrado, recurrencia, siguiente, creado FROM in_error ORDER BY cerrado, siguiente, creado DESC LIMIT 200',
    ).all<Record<string, any>>();
    return ok({
      hoy,
      tarjetas: tarjetas.results,
      futuras: total,
      errores: errores.results.map((e) => ({ ...e, aciertos: JSON.parse(e.aciertos), cerrado: e.cerrado === 1, toca_hoy: e.cerrado === 0 && e.siguiente <= hoy })),
    });
  }

  // Responder una tarjeta (del español al inglés). Fallo o ayuda → mañana otra vez.
  const mTarjeta = /^\/api\/private\/ingles\/tarjeta\/(.+)$/.exec(path);
  if (mTarjeta && request.method === 'POST') {
    const t = await env.DB.prepare('SELECT * FROM in_tarjeta WHERE id = ?1').bind(decodeURIComponent(mTarjeta[1])).first<Record<string, any>>();
    if (!t) return error(404, 'not_found', 'private', 'La tarjeta no existe.');
    const b = await cuerpo();
    const respuesta = typeof b.respuesta === 'string' ? b.respuesta.trim().slice(0, 500) : '';
    const aceptadas = JSON.parse(t.en) as string[];
    const correcto = respuesta ? aceptadas.some((r) => mismaRespuesta(r, respuesta)) : false;
    const resultado = !correcto ? 'fallo' : b.ayuda === true ? 'ayuda' : 'autonomo';
    // Una tarjeta que aún no vence se puede practicar, pero no avanza.
    const n = siguienteRepaso({ paso: t.paso, vence: t.vence }, hoy, resultado);
    await env.DB.prepare('UPDATE in_tarjeta SET paso = ?1, vence = ?2, ultima = ?3, aciertos = aciertos + ?4, fallos = fallos + ?5 WHERE id = ?6')
      .bind(n.paso, n.vence, hoy, correcto ? 1 : 0, correcto ? 0 : 1, t.id)
      .run();
    return ok({ correcto, respuestas: aceptadas, vence: n.vence, otra_vez_hoy: n.otraVezHoy });
  }

  // Tiempo: la app manda un intervalo al empezar y lo extiende con un latido mientras la actividad está en pantalla.
  if (path === '/api/private/ingles/sesion' && request.method === 'POST') {
    const b = await cuerpo();
    const id = idCliente(b.id);
    const inicio = typeof b.inicio === 'string' ? Date.parse(b.inicio) : NaN;
    const fin = typeof b.fin === 'string' ? Date.parse(b.fin) : NaN;
    const ahora = Date.now();
    if (!id || Number.isNaN(inicio) || Number.isNaN(fin) || fin <= inicio) return invalido('El intervalo no es válido.');
    if (fin > ahora + 60_000 || fin - inicio > MAX_SESION_MS || inicio < ahora - 2 * 86_400_000) return invalido('El intervalo está fuera de rango.');
    // Plan B, laboratorio y lecturas graduadas no pertenecen a una lección, pero su tiempo también es real.
    const virtual = actividadVirtual(b.leccion_id, b.actividad_id);
    const l = !virtual && typeof b.leccion_id === 'string' ? await leccion(env, b.leccion_id) : null;
    const act = virtual ? { ...virtual, id: b.actividad_id as string } : l ? actividades(l).find((a) => a.id === b.actividad_id) : undefined;
    if (!act) return invalido('La actividad no existe.');
    await env.DB.prepare(
      `INSERT INTO in_sesion (id, leccion_id, bloque_id, actividad_id, practica, habilidad, inicio, fin, fecha) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
       ON CONFLICT(id) DO UPDATE SET fin = MAX(in_sesion.fin, excluded.fin)`,
    )
      .bind(id, l?.id ?? b.leccion_id, act.bloque, act.id, act.practica, act.habilidad, new Date(inicio).toISOString(), new Date(fin).toISOString(), fechaLima(inicio))
      .run();
    return ok({});
  }

  // Audio de una frase en inglés (MP3). Se genera una vez y queda guardado.
  if (path === '/api/private/ingles/voz' && request.method === 'POST') {
    const b = await cuerpo();
    const texto = typeof b.texto === 'string' ? b.texto.trim() : '';
    if (!texto || texto.length > 600) return invalido('El texto debe tener entre 1 y 600 caracteres.');
    const r = await vozIngles(env, texto, esVoz(b.voz) ? b.voz : 'gb-f');
    if (!r.ok) {
      const m = { cuota: [429, 'Se acabó el audio gratuito de hoy; se usará la voz del iPhone.'], servicio: [502, 'El servicio de voz no respondió.'], sin_servicio: [503, 'La voz no está disponible en este entorno.'] }[r.codigo] as [number, string];
      return error(m[0], r.codigo, 'private', m[1]);
    }
    return new Response(r.mp3, {
      headers: { 'Content-Type': formatoAudio(r.mp3) ?? 'audio/mpeg', 'Cache-Control': 'private, max-age=604800', 'X-Content-Type-Options': 'nosniff', 'X-Modelo-Voz': r.modelo },
    });
  }

  // Diagnóstico de la voz: prueba cada modelo con una frase corta (sin usar lo guardado) y dice qué pasó.
  if (path === '/api/private/ingles/voz/probar' && request.method === 'POST') {
    const resultados: { modelo: string; ok: boolean; bytes: number; ms: number; error: string | null }[] = [];
    for (const [modelo, speaker] of [
      ['@cf/deepgram/aura-2-en', 'pandora'],
      ['@cf/deepgram/aura-1', 'luna'],
      ['@cf/myshell-ai/melotts', undefined],
    ] as const) {
      const t0 = Date.now();
      try {
        const b = await generar(env, modelo, 'Hello.', speaker);
        resultados.push({ modelo, ok: !!b && b.length > 200, bytes: b?.length ?? 0, ms: Date.now() - t0, error: b && b.length > 200 ? null : 'sin audio' });
      } catch (e) {
        resultados.push({ modelo, ok: false, bytes: 0, ms: Date.now() - t0, error: (e instanceof Error ? e.message : String(e)).slice(0, 300) });
      }
    }
    const fallo = await env.DB.prepare("SELECT valor, actualizado FROM sistema_estado WHERE clave = 'ingles_voz_fallo'").first<{ valor: string; actualizado: string }>();
    const guardados = await env.DB.prepare('SELECT modelo, COUNT(*) AS n FROM in_audio GROUP BY modelo').all<{ modelo: string; n: number }>();
    return ok({
      resultados,
      ultimo_fallo: fallo ? { ...JSON.parse(fallo.valor), momento: fallo.actualizado } : null,
      aura_usada_hoy: await auraUsadaHoy(env),
      tope_aura: TOPE_AURA_DIA,
      guardados: guardados.results,
      ai_configurado: Boolean(env.AI),
    });
  }

  // Conversación con JARVIS: escenarios disponibles y conversaciones anteriores.
  if (path === '/api/private/ingles/conversaciones' && request.method === 'GET') {
    const filas = await env.DB.prepare('SELECT id, escenario, nivel, mensajes, cierre, creado FROM in_conversacion ORDER BY creado DESC LIMIT 20').all<Record<string, string>>();
    return ok({
      escenarios: ESCENARIOS.map(({ id, titulo, objetivo, apertura }) => ({ id, titulo, objetivo, apertura })),
      conversaciones: filas.results.map((c) => ({ ...c, mensajes: JSON.parse(c.mensajes), cierre: c.cierre ? JSON.parse(c.cierre) : null })),
      max_turnos: MAX_TURNOS,
    });
  }

  // Un turno: guarda lo que dijiste y devuelve la respuesta del personaje.
  if (path === '/api/private/ingles/conversar' && request.method === 'POST') {
    const b = await cuerpo();
    const e = ESCENARIOS.find((x) => x.id === b.escenario);
    if (!e) return invalido('Elige una situación.');
    const nivel = typeof b.nivel === 'string' && /^(A1|A2|B1|B2|C1|C2)$/.test(b.nivel) ? b.nivel : 'A1';
    const ahora = iso();
    let id = idCliente(b.id);
    let mensajes: { rol: 'jarvis' | 'yo'; texto: string; creado: string }[] = [];
    if (id) {
      const c = await env.DB.prepare('SELECT mensajes, cierre FROM in_conversacion WHERE id = ?1').bind(id).first<{ mensajes: string; cierre: string | null }>();
      if (c?.cierre) return invalido('Esta conversación ya terminó.');
      if (c) mensajes = JSON.parse(c.mensajes);
    }
    if (!mensajes.length) mensajes = [{ rol: 'jarvis', texto: e.apertura, creado: ahora }];
    const texto = typeof b.texto === 'string' ? b.texto.trim().slice(0, 1000) : '';
    if (!texto) {
      // Inicio: solo la frase de apertura.
      id ??= crypto.randomUUID();
      await env.DB.prepare('INSERT OR IGNORE INTO in_conversacion (id, escenario, nivel, mensajes, creado, actualizado) VALUES (?1, ?2, ?3, ?4, ?5, ?5)').bind(id, e.id, nivel, JSON.stringify(mensajes), ahora).run();
      return ok({ id, mensajes, terminado: false });
    }
    if (!id) return invalido('Falta la conversación.');
    if (mensajes.filter((m) => m.rol === 'yo').length >= MAX_TURNOS) return invalido('Llegaste al máximo de turnos: termina la conversación para ver tu devolución.');
    mensajes.push({ rol: 'yo', texto, creado: ahora });
    const g = await gemini(env, promptTurno(e, nivel, mensajes), { json: true, max: 200 });
    if (!g.ok) {
      const m = { sin_clave: [503, 'JARVIS no está configurado.'], cuota: [429, 'Se agotó la cuota gratuita de JARVIS por ahora. Intenta más tarde.'], error: [502, 'JARVIS no respondió.'] }[g.motivo] as [number, string];
      return error(m[0], g.motivo, 'private', m[1]);
    }
    const d = json5(g.respuesta);
    const respuesta = typeof d?.respuesta === 'string' ? d.respuesta.trim().slice(0, 400) : '';
    if (!respuesta) return error(502, 'respuesta_invalida', 'private', 'JARVIS respondió en un formato que no entendí. Intenta de nuevo.');
    mensajes.push({ rol: 'jarvis', texto: respuesta, creado: iso() });
    await env.DB.prepare('UPDATE in_conversacion SET mensajes = ?1, actualizado = ?2 WHERE id = ?3').bind(JSON.stringify(mensajes), iso(), id).run();
    const turnosUsados = mensajes.filter((m) => m.rol === 'yo').length;
    return ok({ id, mensajes, terminado: d?.terminado === true || turnosUsados >= MAX_TURNOS });
  }

  // Cierre: devolución de JARVIS sobre toda la conversación.
  if (path === '/api/private/ingles/conversar/cierre' && request.method === 'POST') {
    const b = await cuerpo();
    const id = idCliente(b.id);
    const c = id ? await env.DB.prepare('SELECT escenario, nivel, mensajes, cierre FROM in_conversacion WHERE id = ?1').bind(id).first<{ escenario: string; nivel: string; mensajes: string; cierre: string | null }>() : null;
    if (!c) return invalido('La conversación no existe.');
    if (c.cierre) return ok({ cierre: JSON.parse(c.cierre) });
    const mensajes = JSON.parse(c.mensajes) as { rol: string; texto: string }[];
    if (!mensajes.some((m) => m.rol === 'yo')) return invalido('Di al menos una frase antes de terminar.');
    const e = ESCENARIOS.find((x) => x.id === c.escenario)!;
    const g = await gemini(env, promptCierre(e, c.nivel, mensajes), { json: true, max: 900 });
    if (!g.ok) return error(g.motivo === 'cuota' ? 429 : 502, g.motivo, 'private', g.motivo === 'cuota' ? 'Se agotó la cuota gratuita de JARVIS por ahora.' : 'JARVIS no respondió.');
    const d = json5(g.respuesta);
    if (!d || !Array.isArray(d.errores)) return error(502, 'respuesta_invalida', 'private', 'JARVIS respondió en un formato que no entendí. Intenta de nuevo.');
    const cierre = {
      bien: String(d.bien ?? '').slice(0, 400),
      objetivo_cumplido: d.objetivo_cumplido === true,
      errores: (d.errores as Record<string, unknown>[]).slice(0, 4).map((x) => ({ dijiste: String(x.dijiste ?? '').slice(0, 300), mejor: String(x.mejor ?? '').slice(0, 300), por_que: String(x.por_que ?? '').slice(0, 300) })),
      frases_utiles: (Array.isArray(d.frases_utiles) ? (d.frases_utiles as Record<string, unknown>[]) : []).slice(0, 4).map((x) => ({ en: String(x.en ?? '').slice(0, 200), es: String(x.es ?? '').slice(0, 200) })),
      siguiente: String(d.siguiente ?? '').slice(0, 400),
    };
    await env.DB.prepare('UPDATE in_conversacion SET cierre = ?1, actualizado = ?2 WHERE id = ?3').bind(JSON.stringify(cierre), iso(), id).run();
    return ok({ cierre });
  }

  // Diccionario al tocar una palabra.
  if (path === '/api/private/ingles/diccionario' && request.method === 'GET') {
    const palabra = (new URL(request.url).searchParams.get('p') ?? '').toLowerCase().replace(/[’']s$/, '').replace(/[^a-z'-]/g, '');
    if (!/^[a-z][a-z'-]{0,30}$/.test(palabra)) return invalido('Palabra no válida.');
    const guardada = await env.DB.prepare('SELECT datos FROM in_diccionario WHERE palabra = ?1').bind(palabra).first<{ datos: string }>();
    if (guardada) return ok({ entrada: JSON.parse(guardada.datos) });
    const r = await buscarPalabra(env, palabra);
    if (r === 'error') return error(502, 'servicio', 'private', 'El diccionario no respondió. Intenta otra vez.');
    if (!r) return error(404, 'not_found', 'private', 'No encontré esa palabra en el diccionario.');
    await env.DB.prepare('INSERT OR REPLACE INTO in_diccionario (palabra, datos, creado) VALUES (?1, ?2, ?3)').bind(palabra, JSON.stringify(r), iso()).run();
    return ok({ entrada: r });
  }

  // Laboratorio: tus últimas tomas (todas las lecciones y la práctica libre).
  if (path === '/api/private/ingles/laboratorio' && request.method === 'GET') {
    const tomas = await env.DB.prepare(
      'SELECT id, cliente_id, leccion_id, actividad_id, item_id, ronda, duracion_ms, habla_ms, pausas, texto, palabras, faltan, correccion, creado, esperado, reconocido, muletillas, tipo FROM in_toma ORDER BY creado DESC LIMIT 60',
    ).all<Record<string, any>>();
    return ok({ tomas: tomas.results.map((t) => ({ ...t, faltan: t.faltan ? JSON.parse(t.faltan) : null, correccion: t.correccion ? JSON.parse(t.correccion) : null })) });
  }

  // Transcripción en inglés. El audio no se guarda.
  if (path === '/api/private/ingles/transcribir' && request.method === 'POST') {
    const tipo = request.headers.get('Content-Type') ?? '';
    if (!/^audio\/(wav|x-wav)/.test(tipo)) return error(415, 'formato', 'private', 'Envía el audio como WAV.');
    const audio = await request.arrayBuffer();
    if (audio.byteLength > MAX_AUDIO_BYTES) return error(413, 'muy_grande', 'private', 'La grabación supera los 3 minutos.');
    if (audio.byteLength < 1000) return invalido('La grabación está vacía.');
    const r = await transcribir(env, audio, 'en');
    if (!r.ok) {
      const [estado, mensaje] = MENSAJES[r.codigo];
      return error(estado, r.codigo, 'private', mensaje);
    }
    return ok({ texto: r.texto, palabras: contarPalabras(r.texto), ritmo: r.tiempos ? pausasDeTiempos(r.tiempos) : null, tiempos: r.tiempos, muletillas: contarMuletillas(r.texto) });
  }

  // Guardar una toma: mediciones del iPhone y, si hubo, la transcripción. Se revisan las palabras clave.
  if (path === '/api/private/ingles/toma' && request.method === 'POST') {
    const b = await cuerpo();
    const cid = idCliente(b.cliente_id);
    if (!cid) return invalido('Falta el id de la toma.');
    const ya = await env.DB.prepare('SELECT id FROM in_toma WHERE cliente_id = ?1').bind(cid).first<{ id: string }>();
    if (ya) return ok({ id: ya.id, repetido: true });
    const { act } = await actividadDe(env, b.leccion_id, b.actividad_id);
    if (!act) return invalido('La actividad no existe.');
    // Hasta 5 min y medio: las tomas largas (3–5 min) se transcriben por tramos.
    const duracion = entero(b.duracion_ms, 500, 330_000);
    const habla = entero(b.habla_ms, 0, 330_000);
    const pausas = entero(b.pausas, 0, 2000);
    if (duracion === null || habla === null || pausas === null || habla > duracion) return invalido('Las mediciones no son válidas.');
    const it = typeof b.item_id === 'string' ? act.guiada?.find((x) => x.id === b.item_id) : undefined;
    const texto = typeof b.texto === 'string' && b.texto.trim() ? b.texto.trim().slice(0, 10_000) : null;
    const claves = it?.claves ?? act.claves ?? [];
    const id = crypto.randomUUID();
    const esperadoTexto = typeof b.esperado === 'string' && b.esperado.trim() ? b.esperado.trim().slice(0, 1200) : null;
    const reconocido = esperadoTexto && texto ? alinear(esperadoTexto, texto).reconocido : null;
    const tipoToma = ['clase', 'shadowing', 'lectura', 'sonidos', 'libre', 'muestra', 'larga'].includes(b.tipo) ? b.tipo : 'clase';
    await env.DB.prepare(
      `INSERT INTO in_toma (id, cliente_id, leccion_id, actividad_id, item_id, ronda, duracion_ms, habla_ms, pausas, texto, palabras, faltan, creado, esperado, reconocido, muletillas, tipo, ppm, pausas_mitad)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)`,
    )
      .bind(
        id, cid, b.leccion_id, b.leccion_id === LIBRE && typeof b.actividad_id === 'string' && /^[\w-]{1,40}$/.test(b.actividad_id) ? b.actividad_id : act.id,
        it?.id ?? null, entero(b.ronda, 1, 3), duracion, habla, pausas, texto,
        texto ? contarPalabras(texto) : null, texto ? JSON.stringify(faltantes(texto, claves)) : null, iso(),
        esperadoTexto, reconocido, texto ? contarMuletillas(texto).total : null, tipoToma, entero(b.ppm, 1, 400), entero(b.pausas_mitad, 0, 500),
      )
      .run();
    return ok({ id, faltan: texto ? faltantes(texto, claves) : null, palabras: texto ? contarPalabras(texto) : null, reconocido });
  }

  // JARVIS corrige un texto escrito o la transcripción de una toma. Primero marca, después corrige.
  if (path === '/api/private/ingles/corregir' && request.method === 'POST') {
    const b = await cuerpo();
    const { act, nivel } = await actividadDe(env, b.leccion_id, b.actividad_id);
    if (!act) return invalido('La actividad no existe.');
    const texto = typeof b.texto === 'string' ? b.texto.trim().slice(0, 4000) : '';
    const tema = typeof b.tema === 'string' ? b.tema.trim().slice(0, 200) : '';
    if (contarPalabras(texto) < 2) return invalido('Escribe o graba algo primero.');
    const oral = b.oral === true;
    const it = typeof b.item_id === 'string' ? act.guiada?.find((x) => x.id === b.item_id) : undefined;
    const r = await gemini(
      env,
      instruccionesCorreccion({ texto, consigna: tema ? `Hablar sobre: ${tema}` : (act.consigna ?? it?.audio ?? act.objetivo), claves: it?.claves ?? act.claves ?? [], nivel, oral }),
      { json: true, max: 1200 },
    );
    if (!r.ok) {
      const m = { sin_clave: [503, 'JARVIS no está configurado.'], cuota: [429, 'Se agotó la cuota gratuita de JARVIS por ahora. Intenta más tarde.'], error: [502, 'JARVIS no respondió.'] }[r.motivo] as [number, string];
      return error(m[0], r.motivo, 'private', m[1]);
    }
    const c = leerCorreccion(r.respuesta);
    if (!c) return error(502, 'respuesta_invalida', 'private', 'JARVIS respondió en un formato que no entendí. Intenta de nuevo.');
    const toma = idCliente(b.toma_id);
    if (toma) await env.DB.prepare('UPDATE in_toma SET correccion = ?1 WHERE cliente_id = ?2').bind(JSON.stringify(c), toma).run();
    return ok({ correccion: c });
  }

  // Inmersión: registro manual.
  if (path === '/api/private/ingles/inmersion' && request.method === 'POST') {
    const b = await cuerpo();
    const cid = idCliente(b.cliente_id);
    const minutos = entero(b.minutos, 1, 600);
    const fecha = esFecha(b.fecha) ? b.fecha : hoy;
    if (!cid || minutos === null) return invalido('Indica los minutos (1 a 600).');
    if (fecha > hoy) return invalido('La fecha no puede ser futura.');
    if (!['escuchar', 'leer', 'ver', 'conversar'].includes(b.tipo)) return invalido('Elige qué hiciste.');
    await env.DB.prepare('INSERT OR IGNORE INTO in_inmersion (id, cliente_id, fecha, minutos, tipo, detalle, creado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
      .bind(crypto.randomUUID(), cid, fecha, minutos, b.tipo, typeof b.detalle === 'string' ? b.detalle.slice(0, 300) : null, iso())
      .run();
    return ok({});
  }

  // Progreso: solo cifras medidas. Lo que no se evaluó queda «sin evaluar».
  if (path === '/api/private/ingles/progreso' && request.method === 'GET') {
    const desde = sumarDias(hoy, -13);
    const sesiones = await env.DB.prepare('SELECT * FROM in_sesion').all<FilaSesion>();
    const recientes = sesiones.results.filter((s) => s.fecha >= desde);
    const intentos = await env.DB.prepare(
      "SELECT modo, correcto, COUNT(*) AS n FROM in_intento WHERE correcto IS NOT NULL AND origen = 'clase' GROUP BY modo, correcto",
    ).all<{ modo: string; correcto: number; n: number }>();
    const habilidad = await env.DB.prepare(
      `SELECT e.habilidad AS habilidad, SUM(e.cerrado) AS cerrados, COUNT(*) AS total FROM in_error e GROUP BY e.habilidad`,
    ).all<{ habilidad: string; cerrados: number; total: number }>();
    const tomas = await env.DB.prepare('SELECT COUNT(*) AS n, SUM(habla_ms) AS habla FROM in_toma').first<{ n: number; habla: number | null }>();
    const inmersion = await env.DB.prepare('SELECT fecha, SUM(minutos) AS m FROM in_inmersion WHERE fecha >= ?1 GROUP BY fecha').bind(desde).all();
    const total = tiempoEfectivo(sesiones.results.map((s) => ({ inicio: Date.parse(s.inicio), fin: Date.parse(s.fin) })));
    const porTipo = sumarPor(sesiones.results, (s) => s.practica);
    return ok({
      total_ms: total,
      por_dia: sumarPor(recientes, (s) => s.fecha),
      por_tipo: porTipo,
      balance: balanceTipos(porTipo),
      por_habilidad: sumarPor(sesiones.results, (s) => s.habilidad),
      primer_intento: intentos.results,
      errores_por_habilidad: habilidad.results,
      habla_ms: tomas?.habla ?? 0,
      tomas: tomas?.n ?? 0,
      inmersion: inmersion.results,
      // Nada de esto es una evaluación: las pruebas de nivel aún no existen.
      evaluacion: Object.fromEntries(HABILIDADES.map((h) => [h, null])),
      tipos: TIPOS_PRACTICA,
    });
  }

  if (/^\/api\/private\/ingles\/leccion\//.test(path) && !PATRON_LECCION.test(path.split('/').pop() ?? '')) return error(404, 'not_found', 'private', 'La lección no existe.');
  return error(404, 'not_found', 'private', 'Ruta no encontrada.');
}
