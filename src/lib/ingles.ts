// Stark English Academy (0.24): tipos, API, voz en inglés del iPhone y cronómetro de tiempo real.
import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import type { Lectura } from '../../worker/ingles-lecturas';
import { turnos, type Leccion } from '../../worker/ingles-leccion';
import type { TipoPractica } from '../../worker/ingles-calculo';

export type { Leccion, Actividad, Item, Bloque, Kit, ErrorTipico, RecursoInmersion } from '../../worker/ingles-leccion';

const base = '/api/private/ingles';
export const BASE_INGLES = '/explorar/ingles';

export interface ResumenIngles {
  total_ms: number;
  pomodoro_hoy: { minutos: number; pomodoros: number };
  lecciones: { id: string; version: string; titulo: string; nivel: string; semana: number; dia: number; minutos: number; actividades: number; hechas: number }[];
  cursor: { leccion_id: string; actividad_id: string; item: number; actualizado: string } | null;
  hoy: { fecha: string; plan: [number, number, number]; por_bloque: Record<string, number> };
  semana: { desde: string; por_tipo: Partial<Record<TipoPractica, number>>; total: number; inmersion_min: number };
  plan: { inicio: string; metaEnglishIV: string; horasSemana: number; inmersionSemana: number; dia_del_plan: number | null; empieza_en: number; resumen: { dias: number; semanas: number; horas: number; inmersion: number } };
  repasos_hoy: number;
  errores: { abiertos: number; hoy: number };
  sync: { estado: string; cargados: string[]; errores: { archivo: string; motivo: string }[]; momento: string } | null;
  sync_configurado: boolean;
}
export interface ProgresoActividad {
  actividad_id: string;
  estado: 'en_curso' | 'hecha';
  item: number;
  borrador: string | null;
  datos: Record<string, unknown> | null;
}
export interface Correccion {
  bien: string;
  marcas: { fragmento: string; tipo: string; pista: string }[];
  corregido: string;
  explicacion: string;
  siguiente: string;
}
export interface Toma {
  id: string;
  actividad_id: string;
  item_id: string | null;
  ronda: number | null;
  duracion_ms: number;
  habla_ms: number;
  pausas: number;
  texto: string | null;
  palabras: number | null;
  faltan: string[] | null;
  correccion: Correccion | null;
  creado: string;
  esperado?: string | null;
  reconocido?: number | null;
  muletillas?: number | null;
  tipo?: string | null;
}
export interface DetalleLeccion {
  leccion: Leccion;
  progreso: Record<string, ProgresoActividad>;
  items: { actividad_id: string; item_id: string; correcto: number | null; ayuda: number; intentos: number }[];
  tomas: Toma[];
}
export interface Practica {
  hoy: string;
  tarjetas: { id: string; leccion_id: string; es: string; paso: number; vence: string }[];
  futuras: { n: number; proxima: string | null };
  errores: {
    id: string; leccion_id: string; actividad_id: string; item_id: string; habilidad: string; enunciado: string; esperado: string;
    ultima_respuesta: string; aciertos: string[]; cerrado: boolean; recurrencia: number; siguiente: string; toca_hoy: boolean;
  }[];
}
export interface ProgresoIngles {
  total_ms: number;
  por_dia: Record<string, number>;
  por_tipo: Partial<Record<TipoPractica, number>>;
  balance: { total: number; partes: Record<TipoPractica, number> | null; falta: TipoPractica | null };
  por_habilidad: Record<string, number>;
  primer_intento: { modo: string; correcto: number; n: number }[];
  errores_por_habilidad: { habilidad: string; cerrados: number; total: number }[];
  habla_ms: number;
  tomas: number;
  inmersion: { fecha: string; m: number }[];
  evaluacion: Record<string, number | null>;
}

export const inglesApi = {
  resumen: () => api.get<ResumenIngles>(base),
  leccion: (id: string) => api.get<DetalleLeccion>(`${base}/leccion/${id}`),
  sincronizar: () => api.post<{ sync: ResumenIngles['sync'] }>(`${base}/sincronizar`),
  progreso: (b: { leccion_id: string; actividad_id: string; item?: number; estado?: 'hecha'; borrador?: string; datos?: Record<string, unknown> }) =>
    api.post<{ tarjetas_nuevas: number }>(`${base}/progreso`, b),
  intento: (b: { cliente_id: string; leccion_id: string; actividad_id: string; item_id: string; respuesta: string; ayuda?: boolean; origen?: 'clase' | 'error' }) =>
    api.post<{ correcto: boolean | null; modo: string; error: { cerrado: boolean; aciertos: number } | null; solucion: string | null; explicacion: string | null }>(`${base}/intento`, b),
  practica: () => api.get<Practica>(`${base}/practica`),
  tarjeta: (id: string, respuesta: string, ayuda = false) =>
    api.post<{ correcto: boolean; respuestas: string[]; vence: string; otra_vez_hoy: boolean }>(`${base}/tarjeta/${encodeURIComponent(id)}`, { respuesta, ayuda }),
  toma: (b: Record<string, unknown>) => api.post<{ id: string; faltan: string[] | null; palabras: number | null; reconocido: number | null }>(`${base}/toma`, b),
  corregir: (b: { leccion_id: string; actividad_id: string; item_id?: string; texto: string; oral: boolean; toma_id?: string; tema?: string }) =>
    api.post<{ correccion: Correccion }>(`${base}/corregir`, b),
  inmersion: (b: { cliente_id: string; minutos: number; tipo: string; detalle?: string; fecha?: string }) => api.post<{ ok: true }>(`${base}/inmersion`, b),
  estadisticas: () => api.get<ProgresoIngles>(`${base}/progreso`),
  laboratorio: () => api.get<{ tomas: (Toma & { leccion_id: string; cliente_id: string })[] }>(`${base}/laboratorio`),
  conversaciones: () => api.get<{ escenarios: EscenarioIngles[]; conversaciones: ConversacionIngles[]; max_turnos: number }>(`${base}/conversaciones`),
  conversar: (b: { id?: string; escenario: string; nivel?: string; texto?: string }) =>
    api.post<{ id: string; mensajes: MensajeConversacion[]; terminado: boolean }>(`${base}/conversar`, b),
  cierre: (id: string) => api.post<{ cierre: CierreConversacion }>(`${base}/conversar/cierre`, { id }),
  diccionario: (p: string) => api.get<{ entrada: EntradaDiccionario }>(`${base}/diccionario?p=${encodeURIComponent(p)}`),
  cuaderno: () => api.get<{ frases: FraseCuaderno[] }>(`${base}/cuaderno`),
  guardarFrase: (b: { cliente_id: string; en: string; es?: string | null; nota?: string; origen: FraseCuaderno['origen']; repasar?: boolean }) =>
    api.post<{ id: string; repetido?: true; repasar?: boolean }>(`${base}/cuaderno`, b),
  editarFrase: (id: string, b: { es?: string; repasar?: boolean }) => api.post<Record<string, never>>(`${base}/cuaderno/${id}`, b),
  borrarFrase: (id: string) => api.del<Record<string, never>>(`${base}/cuaderno/${id}`),
  lecturas: () => api.get<{ lecturas: ResumenLectura[] }>(`${base}/lecturas`),
  lectura: (id: string) => api.get<{ lectura: LecturaSinRespuestas }>(`${base}/lectura/${id}`),
  lecturaHecha: (id: string, b: { cliente_id: string; respuestas: Record<string, number> }) =>
    api.post<{ aciertos: number; total: number; resultado: { id: string; correcta: number; elegida: number; explicacion: string }[] }>(`${base}/lectura/${id}/hecha`, b),
  muestras: () => api.get<{ muestras: MuestraVoz[]; cada_dias: number }>(`${base}/muestras`),
  semanal: () => api.get<{ resumenes: ResumenSemanal[] }>(`${base}/semanal`),
  generarSemanal: (semana?: string) => api.post<ResumenSemanal & { aviso?: string }>(`${base}/semanal`, semana ? { semana } : {}),
  avisos: () => api.get<{ avisos: AjustesAvisos; ntfy: boolean }>(`${base}/avisos`),
  guardarAvisos: (b: Partial<AjustesAvisos>) => api.post<{ avisos: AjustesAvisos }>(`${base}/avisos`, b),
  probarAviso: () => api.post<{ enviado: boolean }>(`${base}/avisos/probar`),
};

export interface FraseCuaderno {
  id: string;
  en: string;
  es: string | null;
  nota: string | null;
  origen: 'manual' | 'diccionario' | 'conversacion' | 'correccion' | 'lectura';
  repasar: boolean;
  creado: string;
}
export interface ResumenLectura {
  id: string;
  nivel: string;
  titulo: string;
  tema: string;
  palabras: number;
  veces: number;
  mejor: number | null;
}
export type LecturaSinRespuestas = Omit<Lectura, 'preguntas'> & { preguntas: { id: string; enunciado: string; opciones: string[] }[] };
export interface MuestraVoz {
  cliente_id: string;
  actividad_id: 'muestra-lectura' | 'muestra-habla';
  duracion_ms: number;
  habla_ms: number;
  pausas: number;
  palabras: number | null;
  reconocido: number | null;
  ppm: number | null;
  pausas_mitad: number | null;
  muletillas: number | null;
  texto: string | null;
  creado: string;
}
export interface DatosSemana {
  semana: string;
  hasta: string;
  dias_con_estudio: number;
  estudio_min: number;
  plan_min: number;
  por_tipo_min: Record<string, number>;
  inmersion_min: number;
  tomas: number;
  habla_min: number;
  reconocido_medio: number | null;
  muletillas: number;
  primer_intento: { aciertos: number; total: number };
  errores_nuevos: number;
  errores_cerrados: number;
  tarjetas_repasadas: number;
  lecturas: number;
  conversaciones: number;
}
export interface ResumenSemanal {
  semana: string;
  datos: DatosSemana;
  texto: string | null;
  foco: string | null;
}
export interface AjustesAvisos {
  activo: boolean;
  estudio: string;
  repasos: string;
}

export interface EscenarioIngles {
  id: string;
  titulo: string;
  objetivo: string;
  apertura: string;
}
export interface MensajeConversacion {
  rol: 'jarvis' | 'yo';
  texto: string;
  creado: string;
}
export interface CierreConversacion {
  bien: string;
  objetivo_cumplido: boolean;
  errores: { dijiste: string; mejor: string; por_que: string }[];
  frases_utiles: { en: string; es: string }[];
  siguiente: string;
}
export interface ConversacionIngles {
  id: string;
  escenario: string;
  nivel: string;
  mensajes: MensajeConversacion[];
  cierre: CierreConversacion | null;
  creado: string;
}
export interface EntradaDiccionario {
  palabra: string;
  fonetica: string | null;
  significados: { tipo: string; definicion: string; ejemplo: string | null }[];
  es: string | null;
  fuente: string;
}

// ── Subtítulos en vivo (opcional, apagado por defecto) ─────────────────────────
// Usan el reconocimiento de voz de Safari, que envía el audio a Apple mientras grabas.
const CLAVE_SUBTITULOS = 'stark-ingles-subtitulos';
export function leerSubtitulos(): boolean {
  try {
    return localStorage.getItem(CLAVE_SUBTITULOS) === '1';
  } catch {
    return false;
  }
}
export function guardarSubtitulos(v: boolean) {
  try {
    localStorage.setItem(CLAVE_SUBTITULOS, v ? '1' : '0');
  } catch {
    /* sin almacenamiento */
  }
}
type Reconocedor = { lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onerror: (() => void) | null; start: () => void; stop: () => void };
export function subtitulosDisponibles(): boolean {
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return !!(w.SpeechRecognition || w.webkitSpeechRecognition);
}
/** Inicia el reconocimiento en inglés británico y devuelve una función para detenerlo. */
export function iniciarSubtitulos(onTexto: (t: string) => void): (() => void) | null {
  const w = window as unknown as { SpeechRecognition?: new () => Reconocedor; webkitSpeechRecognition?: new () => Reconocedor };
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!C) return null;
  try {
    const r = new C();
    r.lang = 'en-GB';
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => onTexto(Array.from(e.results, (x) => x[0]?.transcript ?? '').join(' ').replace(/\s+/g, ' ').trim());
    r.onerror = () => undefined;
    r.start();
    return () => {
      try {
        r.stop();
      } catch {
        /* ya detenido */
      }
    };
  } catch {
    return null;
  }
}

export const uid = () => crypto.randomUUID();
export const minutos = (ms: number) => Math.round(ms / 60_000);
export const reloj = (ms: number) => {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
};

// ── Audio en inglés ──────────────────────────────────────────────────────────
// 1) Audio del servidor (voz británica por defecto, como Speakout) reproducido con <audio>: suena aunque el iPhone
//    esté en silencio. 2) Si no hay, la voz del iPhone. Los diálogos usan una voz por personaje.
export type Acento = 'gb' | 'us';
const CLAVE_ACENTO = 'stark-ingles-acento';
export function leerAcento(): Acento {
  try {
    return localStorage.getItem(CLAVE_ACENTO) === 'us' ? 'us' : 'gb';
  } catch {
    return 'gb';
  }
}
export function guardarAcento(a: Acento) {
  try {
    localStorage.setItem(CLAVE_ACENTO, a);
  } catch {
    /* sin almacenamiento: queda en británico */
  }
  avisar();
}

// Se prefieren voces mejoradas del iPhone (Ajustes → Accesibilidad → Contenido leído → Voces → Inglés).
const CALIDAD = /premium|enhanced|mejorada|neural|natural/i;
export function vozIngles(voces: SpeechSynthesisVoice[], acento: Acento = 'gb'): SpeechSynthesisVoice | undefined {
  const en = voces.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const region = acento === 'gb' ? /en-gb/i : /en-us/i;
  const puntaje = (v: SpeechSynthesisVoice) => (CALIDAD.test(v.name) || CALIDAD.test(v.voiceURI) ? 50 : 0) + (region.test(v.lang) ? 20 : 0);
  return en.sort((a, b) => puntaje(b) - puntaje(a))[0];
}

type Segmento = { texto: string; voz: string };
/** Turnos del texto con su voz: la primera persona que habla es mujer, la segunda hombre, y así. */
export function segmentos(texto: string, acento: Acento = leerAcento()): Segmento[] {
  const t = turnos(texto);
  const hablantes = [...new Set(t.map((x) => x.hablante))];
  return t.map((x) => ({ texto: x.texto, voz: `${acento}-${hablantes.indexOf(x.hablante) % 2 ? 'm' : 'f'}` }));
}

let hablandoId: string | null = null;
let cargandoId: string | null = null;
let aviso = '';
let ultimoId: string | null = null;
let turnoReproduccion = 0;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());
const cacheAudio = new Map<string, Promise<string | null>>();
/** Audios ya descargados (para reproducir dentro del mismo toque, sin esperar). */
const listos = new Map<string, string>();
let reproductor: HTMLAudioElement | null = null;
let silencio = '';

function elReproductor(): HTMLAudioElement {
  reproductor ??= new Audio();
  reproductor.preload = 'auto';
  return reproductor;
}
function wavSilencio(): string {
  if (silencio) return silencio;
  const n = 800;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const txt = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  txt(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  txt(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  txt(36, 'data');
  v.setUint32(40, n * 2, true);
  silencio = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  return silencio;
}

/** Pide (una sola vez) el MP3 de una frase; null si el servidor no puede generarlo. */
export function obtenerAudio(texto: string, voz: string): Promise<string | null> {
  const clave = `${voz}|${texto}`;
  let p = cacheAudio.get(clave);
  if (!p) {
    p = fetch('/api/private/ingles/voz', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texto, voz }) })
      .then(async (r) => (r.ok && (r.headers.get('content-type') ?? '').includes('audio') ? URL.createObjectURL(await r.blob()) : null))
      .catch(() => null);
    p.then((url) => url && listos.set(clave, url));
    p.then((url) => url === null && cacheAudio.delete(clave));
    cacheAudio.set(clave, p);
  }
  return p;
}

/** Deja listos los audios de una pantalla para que suenen al primer toque (de dos en dos). */
export async function precargar(textos: (string | undefined)[]) {
  // Solo lo primero de la pantalla: precargar demasiado compite con el audio que tocas.
  const pendientes = textos.filter((t): t is string => !!t && !!t.trim()).flatMap((t) => segmentos(t)).slice(0, 8);
  const trabajar = async () => {
    for (let s = pendientes.shift(); s; s = pendientes.shift()) await obtenerAudio(s.texto, s.voz);
  };
  await Promise.all([trabajar(), trabajar()]);
}

/** Precarga los audios de lo que está en pantalla, apenas aparece. */
export function usePrecargarAudio(textos: (string | undefined)[]) {
  const clave = textos.filter(Boolean).join('\u0000');
  useEffect(() => {
    if (clave) void precargar(clave.split('\u0000'));
  }, [clave]);
}

function detenerTodo() {
  turnoReproduccion++;
  reproductor?.pause();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  hablandoId = null;
  cargandoId = null;
}

/** Voz del iPhone (respaldo): no suena con el interruptor de silencio activado. */
function hablarDispositivo(id: string, texto: string, velocidad: number, turno: number) {
  aviso = 'No llegó el audio del servidor: se usa la voz del iPhone, que solo suena sin el modo silencio.';
  avisar();
  if (!('speechSynthesis' in window)) {
    if (turno === turnoReproduccion) ((hablandoId = null), (aviso = 'No se pudo reproducir el audio.'), avisar());
    return;
  }
  const s = window.speechSynthesis;
  const u = new SpeechSynthesisUtterance(texto.replace(/\*\*[^*]+:\*\*/g, ''));
  const voz = vozIngles(s.getVoices(), leerAcento());
  if (voz) u.voice = voz;
  u.lang = voz?.lang ?? (leerAcento() === 'gb' ? 'en-GB' : 'en-US');
  u.rate = velocidad * 0.95;
  u.onend = u.onerror = () => {
    if (turno === turnoReproduccion && hablandoId === id) ((hablandoId = null), avisar());
  };
  // El aviso se mantiene visible mientras suene la voz del iPhone.
  s.speak(u);
  window.setTimeout(() => {
    if (turno === turnoReproduccion && hablandoId === id && !s.speaking) {
      hablandoId = null;
      aviso = 'El audio del servidor no llegó y la voz del iPhone no sonó: quita el modo silencio (interruptor lateral), sube el volumen y vuelve a tocar. Si sigue igual, usa «Revisar el audio» en Ruta.';
      avisar();
    }
  }, 2500);
}

function conLimite<T>(p: Promise<T>, ms: number): Promise<T | 'tarde'> {
  return Promise.race([p, new Promise<'tarde'>((r) => window.setTimeout(() => r('tarde'), ms))]);
}

function tocar(a: HTMLAudioElement, url: string, velocidad: number): Promise<void> {
  return new Promise((resolve, reject) => {
    a.onended = () => resolve();
    a.onerror = () => reject(new Error('audio'));
    a.src = url;
    a.defaultPlaybackRate = velocidad;
    a.playbackRate = velocidad;
    a.play().catch(reject);
  });
}

/** Reproduce un audio propio (tu toma) en el mismo reproductor ya desbloqueado; resuelve al terminar. */
export function reproducirToma(url: string): Promise<void> {
  detenerTodo();
  return tocar(elReproductor(), url, 1).catch(() => undefined);
}

/**
 * Lee un texto en inglés (si es un diálogo, cada personaje con su voz). Hay que llamarlo dentro de un toque:
 * el iPhone solo permite sonar si el audio nace del toque, así que el reproductor se «desbloquea» con un silencio
 * cuyo final se ignora, y luego suena el audio cuando llega (o al instante si ya estaba precargado).
 */
export function useHablar(id: string) {
  const [, setV] = useState(0);
  useEffect(() => {
    const f = () => setV((v) => v + 1);
    oyentes.add(f);
    return () => {
      oyentes.delete(f);
      if (hablandoId === id) detenerTodo();
    };
  }, [id]);
  async function hablar(texto: string, velocidad = 1) {
    // Mientras carga, otro toque no cancela (antes eso obligaba a tocar 3 veces): se sigue esperando.
    if (cargandoId === id) return;
    if (hablandoId === id) {
      detenerTodo();
      return avisar();
    }
    detenerTodo();
    const turno = turnoReproduccion;
    const a = elReproductor();
    hablandoId = id;
    ultimoId = id;
    aviso = '';
    const partes = segmentos(texto);
    const listo = listos.get(`${partes[0].voz}|${partes[0].texto}`);
    const primero = listo ? Promise.resolve(listo) : obtenerAudio(partes[0].texto, partes[0].voz);
    // Si el audio ya está descargado, suena dentro del mismo toque. Si no, se «desbloquea» el reproductor
    // con un silencio (su «ended» no cuenta porque tocar() reemplaza los manejadores) y suena al llegar.
    const inmediato = listo ? tocar(a, listo, velocidad) : null;
    inmediato?.catch(() => undefined);
    if (!listo) {
      a.onended = a.onerror = null;
      a.src = wavSilencio();
      void a.play().catch(() => undefined);
      cargandoId = id;
    }
    avisar();
    try {
      for (let i = 0; i < partes.length; i++) {
        const url = await conLimite(i === 0 ? primero : obtenerAudio(partes[i].texto, partes[i].voz), 15_000);
        if (turno !== turnoReproduccion) return;
        if (url === 'tarde') {
          // El audio sigue descargándose: el próximo toque sonará al instante.
          hablandoId = null;
          cargandoId = null;
          aviso = 'El audio está tardando en generarse (solo pasa la primera vez). Toca «Escuchar» otra vez en unos segundos.';
          return avisar();
        }
        if (!url) throw new Error('sin audio');
        aviso = '';
        if (i + 1 < partes.length) void obtenerAudio(partes[i + 1].texto, partes[i + 1].voz);
        cargandoId = null;
        avisar();
        await (i === 0 && inmediato ? inmediato : tocar(a, url, velocidad));
        if (turno !== turnoReproduccion) return;
      }
      if (turno === turnoReproduccion) ((hablandoId = null), avisar());
    } catch {
      if (turno !== turnoReproduccion) return;
      cargandoId = null;
      avisar();
      hablarDispositivo(id, texto, velocidad, turno);
    }
  }
  return { hablar: (t: string, v = 1) => void hablar(t, v), hablando: hablandoId === id, cargando: cargandoId === id, disponible: true, aviso: ultimoId === id ? aviso : '' };
}

// ── Tiempo real ──────────────────────────────────────────────────────────────
/**
 * Mide el tiempo con la actividad en pantalla. Cada 15 s envía un latido que alarga el intervalo.
 * Si el iPhone se bloquea o cambias de app, el intervalo se cierra; al volver empieza otro.
 */
export function useTiempoReal(leccionId: string, actividadId: string | null) {
  const [ms, setMs] = useState(0);
  const intervalo = useRef<{ id: string; inicio: number } | null>(null);
  const acumulado = useRef(0);
  useEffect(() => {
    if (!actividadId) return;
    acumulado.current = 0;
    setMs(0);
    const enviar = (fin = Date.now()) => {
      const i = intervalo.current;
      if (!i || fin - i.inicio < 1000) return;
      void api
        .post(`${base}/sesion`, { id: i.id, leccion_id: leccionId, actividad_id: actividadId, inicio: new Date(i.inicio).toISOString(), fin: new Date(fin).toISOString() })
        .catch(() => undefined);
    };
    const abrir = () => {
      if (document.visibilityState === 'visible' && !intervalo.current) intervalo.current = { id: uid(), inicio: Date.now() };
    };
    const cerrar = () => {
      const i = intervalo.current;
      if (!i) return;
      enviar();
      acumulado.current += Date.now() - i.inicio;
      intervalo.current = null;
    };
    const visibilidad = () => (document.visibilityState === 'visible' ? abrir() : cerrar());
    abrir();
    document.addEventListener('visibilitychange', visibilidad);
    window.addEventListener('pagehide', cerrar);
    const latido = window.setInterval(() => enviar(), 15_000);
    const tic = window.setInterval(() => setMs(acumulado.current + (intervalo.current ? Date.now() - intervalo.current.inicio : 0)), 1000);
    return () => {
      cerrar();
      document.removeEventListener('visibilitychange', visibilidad);
      window.removeEventListener('pagehide', cerrar);
      window.clearInterval(latido);
      window.clearInterval(tic);
    };
  }, [leccionId, actividadId]);
  return ms;
}
