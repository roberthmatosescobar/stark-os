// Grabadora de la English Academy: igual que el laboratorio de voz.
// El audio se queda en el iPhone (IndexedDB); al servidor van la transcripción (Whisper, en inglés) y las mediciones.
// La toma anterior se conserva hasta que confirmas la nueva.
import { useEffect, useRef, useState } from 'react';
import { aMono16k, aWav, audiosLocales, formatoGrabacion, nuevoContexto } from '../lib/voz-audio';
import { medir, type Medicion } from '../lib/voz-analisis';
import { iniciarSubtitulos, inglesApi, leerSubtitulos, uid } from '../lib/ingles';
import { Diferencias, EscuchaComparada, RitmoHabla, type Ritmo } from './HablaIngles';
import { contarMuletillas, pausasDeTiempos, type TiempoPalabra } from '../../worker/ingles-voz';

const HZ = 16_000;
/** Whisper recibe hasta ~3 min por envío: las tomas largas se parten en tramos de 2,5 min, cortando en el momento más silencioso. */
const TRAMO = 150 * HZ;
function cortes(pcm: Float32Array, desde: number, hasta: number): [number, number][] {
  const out: [number, number][] = [];
  let i = desde;
  while (i < hasta) {
    let fin = Math.min(hasta, i + TRAMO);
    if (fin < hasta) {
      // Ventanas de 20 ms en los últimos 2 s del tramo: se corta en la más baja.
      let mejor = fin;
      let menor = Infinity;
      for (let w = fin - 2 * HZ; w < fin; w += 320) {
        let e = 0;
        for (let k = w; k < w + 320; k++) e += pcm[k] * pcm[k];
        if (e < menor) ((menor = e), (mejor = w + 160));
      }
      fin = mejor;
    }
    out.push([i, fin]);
    i = fin;
  }
  return out;
}

async function transcribirTramos(pcm: Float32Array, desde: number, hasta: number) {
  const textos: string[] = [];
  let palabras = 0;
  let tiempos: TiempoPalabra[] | null = [];
  let ritmoServidor: Ritmo | null = null;
  let muletillasServidor: ReturnType<typeof contarMuletillas> | null = null;
  const tramos = cortes(pcm, desde, hasta);
  for (const [a, b] of tramos) {
    const res = await fetch('/api/private/ingles/transcribir', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'audio/wav' }, body: aWav(pcm.subarray(a, b)) });
    const d = (await res.json().catch(() => ({}))) as { texto?: string; palabras?: number; message?: string; ritmo?: Ritmo | null; tiempos?: TiempoPalabra[] | null; muletillas?: ReturnType<typeof contarMuletillas> };
    if (!res.ok) throw new Error(d.message ?? 'No se pudo transcribir.');
    textos.push(d.texto ?? '');
    palabras += d.palabras ?? 0;
    ritmoServidor = d.ritmo ?? null;
    muletillasServidor = d.muletillas ?? null;
    const desfase = (a - desde) / HZ;
    tiempos = tiempos && d.tiempos ? [...tiempos, ...d.tiempos.map((t) => ({ ...t, inicio: t.inicio + desfase, fin: t.fin + desfase }))] : null;
  }
  const texto = textos.join(' ').replace(/\s+/g, ' ').trim();
  const ritmo: Ritmo | null = tiempos?.length ? pausasDeTiempos(tiempos) : tramos.length === 1 ? ritmoServidor : null;
  // Con un solo tramo vale lo que midió el servidor; con varios, se cuentan sobre el texto completo.
  return { texto, palabras, ritmo, muletillas: tramos.length === 1 && muletillasServidor ? muletillasServidor : contarMuletillas(texto) };
}

export interface TomaGuardada {
  cliente_id: string;
  texto: string | null;
  faltan: string[] | null;
  palabras: number | null;
  habla_ms: number;
  duracion_ms: number;
  pausas: number;
  reconocido: number | null;
  ritmo: Ritmo | null;
  muletillas: { total: number; detalle: Record<string, number> } | null;
  url: string;
}
type Muletillas = TomaGuardada['muletillas'];

const seg = (ms: number) => `${Math.floor(ms / 1000)} s`;

export function GrabadoraIngles({
  leccionId, actividadId, itemId, ronda, limiteMs = 120_000, etiqueta = 'Grabar', onGuardada, esperado, tipo, comparar = false, guardarTexto = 'Usar esta toma',
}: {
  leccionId: string;
  actividadId: string;
  itemId?: string;
  ronda?: number;
  limiteMs?: number;
  etiqueta?: string;
  onGuardada: (t: TomaGuardada) => void;
  /** Lo que debías decir: muestra la comparación palabra por palabra y el % reconocido. */
  esperado?: string;
  tipo?: 'clase' | 'shadowing' | 'lectura' | 'sonidos' | 'libre' | 'muestra' | 'larga';
  /** Ofrece «modelo y luego yo» con el texto esperado. */
  comparar?: boolean;
  guardarTexto?: string;
}) {
  const [fase, setFase] = useState<'lista' | 'grabando' | 'analizando' | 'revisar'>('lista');
  const [ms, setMs] = useState(0);
  const [aviso, setAviso] = useState('');
  const [nueva, setNueva] = useState<{ blob: Blob; url: string; m: Medicion; texto: string | null; palabras: number | null; nota: string; ritmo: Ritmo | null; muletillas: Muletillas } | null>(null);
  const [vivo, setVivo] = useState('');
  const pararSubtitulos = useRef<(() => void) | null>(null);
  const [guardando, setGuardando] = useState(false);
  const detener = useRef<() => void>(() => {});
  const limpiar = useRef<() => void>(() => {});
  useEffect(() => () => limpiar.current(), []);
  useEffect(() => () => void (nueva && URL.revokeObjectURL(nueva.url)), [nueva]);

  async function empezar() {
    setAviso('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return setAviso('Este navegador no permite grabar audio.');
    let stream: MediaStream;
    try {
      // El permiso se pide solo aquí, al tocar «Grabar».
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      return setAviso(
        (e as DOMException).name === 'NotAllowedError'
          ? 'El micrófono está bloqueado. Actívalo en Ajustes → Safari → Micrófono y vuelve a intentarlo.'
          : 'No se pudo usar el micrófono.',
      );
    }
    const ctx = nuevoContexto();
    const formato = formatoGrabacion();
    const grabador = formato ? new MediaRecorder(stream, { mimeType: formato }) : new MediaRecorder(stream);
    const partes: Blob[] = [];
    grabador.ondataavailable = (e) => e.data.size && partes.push(e.data);
    const inicio = performance.now();
    const t = window.setInterval(() => {
      const transcurrido = performance.now() - inicio;
      setMs(transcurrido);
      if (transcurrido >= limiteMs && grabador.state === 'recording') grabador.stop();
    }, 200);
    // Subtítulos en vivo: solo si los activaste (envían el audio a Apple mientras grabas).
    setVivo('');
    pararSubtitulos.current = leerSubtitulos() ? iniciarSubtitulos(setVivo) : null;
    limpiar.current = () => {
      pararSubtitulos.current?.();
      pararSubtitulos.current = null;
      window.clearInterval(t);
      stream.getTracks().forEach((x) => x.stop());
      void ctx.close().catch(() => undefined);
    };
    grabador.onstop = () => {
      limpiar.current();
      void analizar(new Blob(partes, { type: grabador.mimeType || formato || 'audio/mp4' }));
    };
    detener.current = () => grabador.state === 'recording' && grabador.stop();
    grabador.start();
    setMs(0);
    setFase('grabando');
  }

  async function analizar(blob: Blob) {
    setFase('analizando');
    let pcm: Float32Array;
    try {
      pcm = await aMono16k(blob);
    } catch {
      setAviso('No se pudo leer la grabación. Inténtalo de nuevo.');
      return setFase('lista');
    }
    const m = medir(pcm, 16_000);
    if (!m || m.duracion_ms < 800) {
      setAviso('No se detectó voz. Habla cerca del micrófono.');
      return setFase('lista');
    }
    let texto: string | null = null;
    let palabras: number | null = null;
    let nota = '';
    let ritmo: Ritmo | null = null;
    let muletillas: Muletillas = null;
    try {
      const desde = Math.floor((m.inicio_ms / 1000) * HZ);
      const hasta = Math.min(pcm.length, desde + Math.ceil((m.duracion_ms / 1000) * HZ) + 8_000);
      const r = await transcribirTramos(pcm, desde, hasta);
      ((texto = r.texto), (palabras = r.palabras), (ritmo = r.ritmo), (muletillas = r.muletillas));
    } catch (e) {
      nota = e instanceof TypeError || !navigator.onLine ? 'Sin conexión: se guardan tus mediciones; la transcripción necesita internet.' : e instanceof Error ? e.message : 'No se pudo transcribir.';
    }
    setNueva({ blob, url: URL.createObjectURL(blob), m, texto, palabras, nota, ritmo, muletillas });
    setFase('revisar');
  }

  async function guardar() {
    if (!nueva) return;
    setGuardando(true);
    const cliente_id = uid();
    try {
      const r = await inglesApi.toma({
        cliente_id, leccion_id: leccionId, actividad_id: actividadId, item_id: itemId, ronda,
        duracion_ms: Math.round(nueva.m.duracion_ms), habla_ms: Math.round(nueva.m.habla_ms), pausas: nueva.m.pausas, texto: nueva.texto,
        esperado, tipo, ppm: nueva.ritmo?.palabrasPorMinuto ?? undefined, pausas_mitad: nueva.ritmo?.aMitad ?? undefined,
      });
      await audiosLocales.guardar(`ingles:${cliente_id}`, nueva.blob);
      onGuardada({
        cliente_id, texto: nueva.texto, faltan: r.faltan, palabras: r.palabras, habla_ms: nueva.m.habla_ms, duracion_ms: nueva.m.duracion_ms, pausas: nueva.m.pausas,
        reconocido: r.reconocido ?? null, ritmo: nueva.ritmo, muletillas: nueva.muletillas, url: URL.createObjectURL(nueva.blob),
      });
      setNueva(null);
      setFase('lista');
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="mt-3">
      {fase === 'lista' && (
        <button type="button" onClick={empezar} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-accent font-semibold text-bg">
          <span aria-hidden="true">●</span> {etiqueta}
        </button>
      )}
      {fase === 'grabando' && (
        <button type="button" onClick={() => detener.current()} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-red-400/70 font-semibold text-red-300">
          <span aria-hidden="true" className="animate-pulse">●</span> Detener · {seg(ms)}
          {limiteMs <= 300_000 && <span className="text-muted"> / {seg(limiteMs)}</span>}
        </button>
      )}
      {fase === 'grabando' && vivo && (
        <p className="mt-2 rounded-xl bg-surface/70 p-2 text-[15px]" lang="en-GB" data-testid="ingles-subtitulos" aria-live="polite">
          {vivo}
        </p>
      )}
      {fase === 'analizando' && (
        <p role="status" className="py-3 text-center text-[14px] text-muted">
          Analizando y transcribiendo…
        </p>
      )}
      {fase === 'revisar' && nueva && (
        <div className="rounded-2xl border border-white/10 bg-surface p-3">
          <audio controls src={nueva.url} className="w-full" />
          <p className="mt-2 text-[13px] text-muted">
            {seg(nueva.m.duracion_ms)} · hablando {seg(nueva.m.habla_ms)} · {nueva.m.pausas} pausas
            {nueva.palabras !== null && ` · ${nueva.palabras} palabras`}
          </p>
          {nueva.texto !== null ? (
            <p className="mt-2 text-[15px]" data-testid="ingles-transcripcion">
              «{nueva.texto || '(sin palabras reconocidas)'}»
            </p>
          ) : (
            <p className="mt-2 text-[13px] text-amber-200">{nueva.nota}</p>
          )}
          {esperado && nueva.texto !== null && <Diferencias esperado={esperado} dicho={nueva.texto} />}
          <RitmoHabla ritmo={nueva.ritmo} muletillas={nueva.muletillas} />
          {comparar && esperado && <EscuchaComparada id={`${actividadId}-${itemId ?? ''}-${ronda ?? ''}`} modelo={esperado} miUrl={nueva.url} />}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => { setNueva(null); setFase('lista'); }} className="min-h-11 rounded-full border border-white/15 text-[15px]">
              Repetir
            </button>
            <button type="button" disabled={guardando} onClick={guardar} className="min-h-11 rounded-full bg-accent text-[15px] font-semibold text-bg disabled:opacity-60">
              {guardando ? 'Guardando…' : guardarTexto}
            </button>
          </div>
        </div>
      )}
      {aviso && (
        <p role="alert" className="mt-2 text-[14px] text-amber-200">
          {aviso}
        </p>
      )}
    </div>
  );
}
