import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from '../lib/router';
import { api, ApiError } from '../lib/api';
import { medir, velocidad, PAUSA_LARGA_MS, type Medicion } from '../lib/voz-analisis';
import { aMono16k, aWav, audiosLocales, formatoGrabacion, nuevoContexto } from '../lib/voz-audio';

/**
 * Laboratorio de voz (0.16). Graba en el iPhone, mide pausas, tiempo hablando y volumen en el propio teléfono,
 * transcribe con Whisper (Workers AI, sin guardar el audio) y compara con tu línea base. Solo cifras medidas.
 */

const MAX_MS = 3 * 60_000;

interface Grabacion {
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
  muletillas: Record<string, number> | null;
  nota: string | null;
  es_base: boolean;
}

interface Transcripcion {
  texto: string;
  palabras: number;
  muletillas: Record<string, number>;
}

const EJERCICIOS: Record<string, string> = {
  linea_base: 'Línea base (pregunta fija, 60 s)',
  libre: 'Práctica libre',
};
const nombreEjercicio = (e: string) => EJERCICIOS[e] ?? e;

const PROMPT_GEMINI =
  'Transcribe literalmente este audio en español, sin corregir ni limpiar nada: escribe todas las muletillas y vacilaciones (eh, em, mmm, este, o sea, bueno, ¿no?), las repeticiones y las frases cortadas. Después, haz una tabla con cuántas veces aparece cada muletilla.';

const seg = (ms: number | null) => (ms === null ? '—' : `${(ms / 1000).toFixed(1).replace('.', ',')} s`);
const mmss = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, '0')}`;
const fecha = (iso: string) =>
  new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
const totalMuletillas = (m: Record<string, number> | null) => (m ? Object.values(m).reduce((a, n) => a + n, 0) : null);
const mensajeDe = (e: unknown) => (e instanceof ApiError ? e.message : 'No se pudo completar. Inténtalo de nuevo.');

type Indicador = { etiqueta: string; valor: (g: Datos) => number | null; formato: (n: number) => string; ayuda?: string };
type Datos = Pick<Grabacion, 'duracion_ms' | 'habla_ms' | 'pausas' | 'pausas_largas' | 'pausa_media_ms' | 'volumen_db' | 'palabras' | 'muletillas'>;

const INDICADORES: Indicador[] = [
  { etiqueta: 'Duración', valor: (g) => g.duracion_ms, formato: (n) => seg(n) },
  { etiqueta: 'Tiempo hablando', valor: (g) => (g.duracion_ms ? Math.round((g.habla_ms / g.duracion_ms) * 100) : null), formato: (n) => `${n} %` },
  { etiqueta: 'Pausas', valor: (g) => g.pausas, formato: (n) => `${n}`, ayuda: 'de 0,25 s o más' },
  { etiqueta: 'Pausas largas', valor: (g) => g.pausas_largas, formato: (n) => `${n}`, ayuda: 'de 1 s o más' },
  { etiqueta: 'Pausa media', valor: (g) => g.pausa_media_ms, formato: (n) => seg(n) },
  { etiqueta: 'Volumen al hablar', valor: (g) => g.volumen_db, formato: (n) => `${n.toFixed(1).replace('.', ',')} dB`, ayuda: 'dBFS, mismo teléfono' },
  { etiqueta: 'Velocidad', valor: (g) => velocidad(g.palabras, g)?.total ?? null, formato: (n) => `${n} pal/min` },
  { etiqueta: 'Sin contar pausas', valor: (g) => velocidad(g.palabras, g)?.articulacion ?? null, formato: (n) => `${n} pal/min` },
  { etiqueta: 'Muletillas', valor: (g) => totalMuletillas(g.muletillas), formato: (n) => `${n}`, ayuda: 'las que Whisper escribió' },
];

export function LabVoz() {
  const params = new URLSearchParams(window.location.search);
  const ejercicioUrl = params.get('ejercicio')?.slice(0, 120) ?? '';
  const claseUrl = /^SEA-\d{3}$/.test(params.get('clase') ?? '') ? params.get('clase') : null;
  const [lista, setLista] = useState<Grabacion[] | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [error, setError] = useState('');
  const [ejercicio, setEjercicio] = useState(ejercicioUrl || 'linea_base');

  const cargar = useCallback(async () => {
    try {
      setLista((await api.get<{ grabaciones: Grabacion[] }>('/api/private/voz')).grabaciones);
      setEstado('ok');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setEstado('sin_sesion');
      else (setError(mensajeDe(e)), setEstado('error'));
    }
  }, []);
  useEffect(() => void cargar(), [cargar]);

  const base = lista?.find((g) => g.es_base && g.ejercicio === ejercicio) ?? null;

  return (
    <>
      <header className="pb-2 pt-6">
        <Link to="/explorar/executive" className="text-[14px] text-accent">
          ← Executive Academy
        </Link>
        <h1 className="mt-2 font-display text-[30px] font-bold leading-tight">Laboratorio de voz</h1>
        <p className="mt-1 max-w-[68ch] text-[15px] text-muted">
          Grábate, mira tus pausas, tu ritmo y tus muletillas, y compáralos con tu línea base. Sin notas: solo tus datos, lado a lado.
        </p>
      </header>

      {estado === 'cargando' && <p className="mt-4 text-muted">Cargando…</p>}
      {estado === 'error' && (
        <p role="alert" className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          {error}
        </p>
      )}
      {estado === 'sin_sesion' && (
        <div className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          <p>El laboratorio es privado: entra con tu passkey para grabarte y ver tu historial.</p>
          <Link to="/perfil" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-accent px-4 font-semibold text-bg">
            Ir a Perfil
          </Link>
        </div>
      )}

      {estado === 'ok' && lista && (
        <>
          <label className="mt-4 block text-[14px] font-semibold" htmlFor="ejercicio">
            Ejercicio
          </label>
          <select
            id="ejercicio"
            value={ejercicio}
            onChange={(e) => setEjercicio(e.target.value)}
            className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-surface px-3 text-[15px]"
          >
            {ejercicioUrl && !EJERCICIOS[ejercicioUrl] && <option value={ejercicioUrl}>{ejercicioUrl}</option>}
            {Object.entries(EJERCICIOS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          {ejercicio === 'linea_base' && (
            <p className="mt-2 max-w-[68ch] text-[13px] text-muted">
              Responde siempre la misma pregunta de tu línea base de SEA-001, sin preparación, durante unos 60 segundos. Así la comparación es justa: cambia tu forma de hablar, no la tarea.
            </p>
          )}

          <Grabador ejercicio={ejercicio} claseId={claseUrl} base={base} onGuardado={cargar} />
          <Historial lista={lista} onCambio={cargar} />
          <ComoSeMide />
        </>
      )}
    </>
  );
}

// ── Grabar, medir, transcribir y guardar ────────────────────────────────────
function Grabador({ ejercicio, claseId, base, onGuardado }: { ejercicio: string; claseId: string | null; base: Grabacion | null; onGuardado: () => void }) {
  const [fase, setFase] = useState<'lista' | 'grabando' | 'analizando' | 'resultado'>('lista');
  const [aviso, setAviso] = useState('');
  const [nivel, setNivel] = useState(0);
  const [ms, setMs] = useState(0);
  const [medicion, setMedicion] = useState<Medicion | null>(null);
  const [trans, setTrans] = useState<Transcripcion | null>(null);
  const [transAviso, setTransAviso] = useState('');
  const [audio, setAudio] = useState<{ blob: Blob; url: string } | null>(null);
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);
  const detener = useRef<() => void>(() => {});
  const limpiar = useRef<() => void>(() => {});

  useEffect(() => () => limpiar.current(), []);
  useEffect(
    () => () => {
      if (audio) URL.revokeObjectURL(audio.url);
    },
    [audio],
  );

  async function empezar() {
    setAviso('');
    setTrans(null);
    setTransAviso('');
    setMedicion(null);
    setNota('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setAviso('Este navegador no permite grabar audio.');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      const nombre = (e as DOMException).name;
      setAviso(
        nombre === 'NotAllowedError'
          ? 'El permiso del micrófono está bloqueado. Actívalo en Ajustes → Safari → Micrófono y vuelve a intentarlo.'
          : 'No se pudo usar el micrófono.',
      );
      return;
    }
    const ctx = nuevoContexto();
    const analizador = ctx.createAnalyser();
    analizador.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analizador);
    const muestras = new Float32Array(analizador.fftSize);
    let raf = 0;
    const formato = formatoGrabacion();
    const grabador = formato ? new MediaRecorder(stream, { mimeType: formato }) : new MediaRecorder(stream);
    const partes: Blob[] = [];
    grabador.ondataavailable = (e) => e.data.size && partes.push(e.data);
    const inicio = performance.now();
    const tic = () => {
      analizador.getFloatTimeDomainData(muestras);
      let suma = 0;
      for (const m of muestras) suma += m * m;
      setNivel(Math.min(1, Math.sqrt(suma / muestras.length) * 4));
      const t = performance.now() - inicio;
      setMs(t);
      if (t >= MAX_MS) grabador.stop();
      else raf = requestAnimationFrame(tic);
    };
    limpiar.current = () => {
      cancelAnimationFrame(raf);
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => undefined);
    };
    grabador.onstop = () => {
      limpiar.current();
      setNivel(0);
      const blob = new Blob(partes, { type: grabador.mimeType || formato || 'audio/mp4' });
      void analizar(blob);
    };
    detener.current = () => grabador.state === 'recording' && grabador.stop();
    grabador.start();
    setFase('grabando');
    tic();
  }

  async function analizar(blob: Blob) {
    setFase('analizando');
    setAudio({ blob, url: URL.createObjectURL(blob) });
    let pcm: Float32Array;
    try {
      pcm = await aMono16k(blob);
    } catch {
      setAviso('No se pudo leer la grabación. Inténtalo de nuevo.');
      setFase('lista');
      return;
    }
    const m = medir(pcm, 16_000);
    if (!m || m.duracion_ms < 1000) {
      setAviso('No se detectó voz suficiente. Habla cerca del micrófono al menos unos segundos.');
      setFase('lista');
      return;
    }
    setMedicion(m);
    setFase('resultado');
    try {
      // Solo el tramo con voz, en WAV de 16 kHz: lo que Whisper necesita y lo más liviano de enviar.
      const desde = Math.floor((m.inicio_ms / 1000) * 16_000);
      const hasta = Math.min(pcm.length, desde + Math.ceil((m.duracion_ms / 1000) * 16_000) + 8_000);
      const res = await fetch('/api/private/voz/transcribir', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'audio/wav' },
        body: aWav(pcm.subarray(desde, hasta)),
      });
      const d = (await res.json().catch(() => ({}))) as Partial<Transcripcion> & { message?: string };
      if (!res.ok) setTransAviso(d.message ?? 'No se pudo transcribir.');
      else setTrans({ texto: d.texto ?? '', palabras: d.palabras ?? 0, muletillas: d.muletillas ?? {} });
    } catch {
      setTransAviso('Sin conexión: se guardan las mediciones de pausas y volumen; la transcripción necesita internet.');
    }
  }

  async function guardar() {
    if (!medicion) return;
    setGuardando(true);
    try {
      const { grabacion } = await api.post<{ grabacion: Grabacion }>('/api/private/voz', {
        ejercicio,
        clase_id: claseId,
        duracion_ms: medicion.duracion_ms,
        habla_ms: medicion.habla_ms,
        pausas: medicion.pausas,
        pausas_largas: medicion.pausas_largas,
        pausa_media_ms: medicion.pausa_media_ms,
        volumen_db: medicion.volumen_db,
        texto: trans?.texto ?? null,
        nota,
      });
      if (audio) await audiosLocales.guardar(grabacion.id, audio.blob);
      setAviso(grabacion.es_base ? 'Guardada. Es tu línea base para este ejercicio.' : 'Guardada en tu historial.');
      setFase('lista');
      setMedicion(null);
      setTrans(null);
      onGuardado();
    } catch (e) {
      setAviso(mensajeDe(e));
    } finally {
      setGuardando(false);
    }
  }

  const actual: Datos | null = medicion
    ? { ...medicion, palabras: trans?.palabras ?? null, muletillas: trans?.muletillas ?? null }
    : null;

  return (
    <section aria-labelledby="grabar" className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
      <h2 id="grabar" className="font-display text-[20px] font-semibold">
        Grabar
      </h2>
      {fase === 'lista' && (
        <button type="button" onClick={() => void empezar()} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent font-semibold text-bg">
          <span aria-hidden="true">●</span> Empezar a grabar
        </button>
      )}
      {fase === 'grabando' && (
        <>
          <p className="mt-3 font-display text-[34px] font-semibold tabular-nums" aria-live="off">
            {mmss(ms)} <span className="text-[15px] font-normal text-muted">/ 3:00</span>
          </p>
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-white/10" role="meter" aria-label="Nivel del micrófono" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(nivel * 100)}>
            <div className="h-full rounded-full bg-accent transition-[width] duration-75" style={{ width: `${Math.round(nivel * 100)}%` }} />
          </div>
          <button type="button" onClick={() => detener.current()} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-accent/60 font-semibold text-accent">
            <span aria-hidden="true">■</span> Detener y analizar
          </button>
        </>
      )}
      {fase === 'analizando' && (
        <p role="status" className="mt-3 text-muted">
          Midiendo pausas y volumen…
        </p>
      )}
      {aviso && (
        <p role="status" className="mt-3 text-[15px]">
          {aviso}
        </p>
      )}

      {fase === 'resultado' && medicion && actual && (
        <>
          {audio && <audio controls src={audio.url} className="mt-3 w-full" />}
          <LineaPausas m={medicion} />
          <Comparacion actual={actual} base={base} />
          <div className="mt-4">
            <h3 className="font-semibold">Transcripción</h3>
            {!trans && !transAviso && (
              <p role="status" className="mt-1 text-[14px] text-muted">
                Transcribiendo con Whisper…
              </p>
            )}
            {transAviso && (
              <p role="status" className="mt-1 text-[14px]">
                {transAviso}
              </p>
            )}
            {trans && (
              <>
                <p className="mt-1 max-w-[68ch] text-[15px] leading-relaxed" data-testid="voz-texto">
                  {trans.texto || '(Whisper no reconoció palabras)'}
                </p>
                <Muletillas m={trans.muletillas} />
              </>
            )}
          </div>
          <label htmlFor="nota" className="mt-4 block text-[14px] font-semibold">
            ¿Qué notaste al escucharte?
          </label>
          <textarea
            id="nota"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            rows={3}
            maxLength={2000}
            className="mt-1 w-full rounded-xl border border-white/15 bg-bg/40 p-3 text-[15px]"
            placeholder="Por ejemplo: aceleré en la cifra final."
          />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" disabled={guardando} onClick={() => void guardar()} className="min-h-12 rounded-2xl bg-accent font-semibold text-bg disabled:opacity-50">
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
            <button type="button" onClick={() => (setFase('lista'), setMedicion(null), setTrans(null), setAviso(''))} className="min-h-12 rounded-2xl border border-white/20 font-semibold">
              Descartar
            </button>
          </div>
          {audio && <RevisionGemini blob={audio.blob} />}
        </>
      )}
    </section>
  );
}

/** Línea de tiempo: tramos con voz y pausas, a escala. */
function LineaPausas({ m }: { m: Medicion }) {
  const total = m.duracion_ms;
  return (
    <figure className="mt-4">
      <div className="relative h-6 overflow-hidden rounded-lg bg-accent/70" role="img" aria-label={`${m.pausas} pausas en ${seg(total)} de grabación`}>
        {m.tramos.map((p) => (
          <span
            key={p.inicio}
            className={`absolute inset-y-0 ${p.fin - p.inicio >= PAUSA_LARGA_MS ? 'bg-[#cf8c22]' : 'bg-bg/80'}`}
            style={{ left: `${((p.inicio - m.inicio_ms) / total) * 100}%`, width: `${Math.max(0.6, ((p.fin - p.inicio) / total) * 100)}%` }}
          />
        ))}
      </div>
      <figcaption className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
        <span>
          <span aria-hidden="true" className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-accent/70" />
          Voz
        </span>
        <span>
          <span aria-hidden="true" className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-bg ring-1 ring-white/30" />
          Pausa (0,25 a 1 s)
        </span>
        <span>
          <span aria-hidden="true" className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[#cf8c22]" />
          Pausa larga (1 s o más)
        </span>
      </figcaption>
    </figure>
  );
}

/** Tus cifras de hoy junto a tu línea base. Sin juicios: «más» o «menos», tú decides qué significa. */
function Comparacion({ actual, base }: { actual: Datos; base: Grabacion | null }) {
  return (
    <div className="mt-4">
      <h3 className="font-semibold">{base ? 'Hoy frente a tu línea base' : 'Tus cifras'}</h3>
      {base && <p className="text-[12px] text-muted">Línea base del {fecha(base.creado)}</p>}
      <ul className="mt-2 grid grid-cols-2 gap-2" data-testid="voz-cifras">
        {INDICADORES.map((ind) => {
          const hoy = ind.valor(actual);
          const ref = base ? ind.valor(base) : null;
          const dif = hoy !== null && ref !== null ? hoy - ref : null;
          return (
            <li key={ind.etiqueta} className="rounded-xl bg-bg/50 p-3">
              <p className="text-[12px] text-muted">
                {ind.etiqueta}
                {ind.ayuda && <span className="block text-[11px]">{ind.ayuda}</span>}
              </p>
              <p className="font-display text-[19px] font-semibold tabular-nums">{hoy === null ? '—' : ind.formato(hoy)}</p>
              {base && (
                <p className="text-[12px] text-muted tabular-nums">
                  Base: {ref === null ? '—' : ind.formato(ref)}
                  {dif !== null && dif !== 0 && <span className="ml-1">({dif > 0 ? 'más' : 'menos'})</span>}
                  {dif === 0 && <span className="ml-1">(igual)</span>}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Muletillas({ m }: { m: Record<string, number> }) {
  const entradas = Object.entries(m).sort((a, b) => b[1] - a[1]);
  return (
    <div className="mt-2">
      {entradas.length === 0 ? (
        <p className="text-[14px] text-muted">Whisper no escribió muletillas reconocibles. Ojo: suele omitir los «eh» y «mmm».</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5" aria-label="Muletillas encontradas">
          {entradas.map(([k, n]) => (
            <li key={k} className="rounded-full border border-white/15 px-2.5 py-1 text-[13px]">
              «{k}» × {n}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Opción manual: enviar el audio a la app de Gemini para una transcripción literal con todos los «eh». */
function RevisionGemini({ blob }: { blob: Blob }) {
  const [msg, setMsg] = useState('');
  async function compartir() {
    const ext = blob.type.includes('webm') ? 'webm' : 'm4a';
    const archivo = new File([blob], `grabacion-stark.${ext}`, { type: blob.type || 'audio/mp4' });
    try {
      await navigator.clipboard.writeText(PROMPT_GEMINI);
    } catch {
      /* si no se puede copiar, el texto va también en el mensaje compartido */
    }
    if (navigator.canShare?.({ files: [archivo] })) {
      try {
        await navigator.share({ files: [archivo], text: PROMPT_GEMINI });
        setMsg('Elige Gemini en el menú. Si el texto no aparece, pégalo: ya está copiado.');
      } catch {
        setMsg('');
      }
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(archivo);
      a.download = archivo.name;
      a.click();
      setMsg('Se descargó el audio y se copió el texto para Gemini.');
    }
  }
  return (
    <details className="mt-4 rounded-xl border border-white/10 p-3">
      <summary className="cursor-pointer font-semibold">Revisión fina con Gemini (opcional)</summary>
      <p className="mt-2 max-w-[68ch] text-[14px] text-muted">
        Para contar también los «eh» y «mmm»: envía el audio a la app de Gemini con un pedido de transcripción literal. El audio pasa a tu cuenta de Google, según tu configuración de actividad de Gemini.
      </p>
      <button type="button" onClick={() => void compartir()} className="mt-2 min-h-11 rounded-full border border-accent/60 px-4 font-semibold text-accent">
        Enviar a Gemini
      </button>
      {msg && (
        <p role="status" className="mt-2 text-[14px]">
          {msg}
        </p>
      )}
    </details>
  );
}

// ── Historial ───────────────────────────────────────────────────────────────
function Historial({ lista, onCambio }: { lista: Grabacion[]; onCambio: () => void }) {
  return (
    <section aria-labelledby="historial" className="mt-6">
      <h2 id="historial" className="font-display text-[20px] font-semibold">
        Historial
      </h2>
      {lista.length === 0 ? (
        <p className="mt-2 text-[15px] text-muted">Aún no hay grabaciones. Empieza por tu línea base.</p>
      ) : (
        <ul className="mt-2 grid gap-2">
          {lista.map((g) => (
            <FilaHistorial key={g.id} g={g} onCambio={onCambio} />
          ))}
        </ul>
      )}
    </section>
  );
}

function FilaHistorial({ g, onCambio }: { g: Grabacion; onCambio: () => void }) {
  const [abierta, setAbierta] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');
  const v = velocidad(g.palabras, g);
  useEffect(() => {
    if (!abierta) return;
    let u: string | null = null;
    void audiosLocales.leer(g.id).then((b) => b && setUrl((u = URL.createObjectURL(b))));
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [abierta, g.id]);

  async function accion(f: () => Promise<unknown>) {
    try {
      await f();
      onCambio();
    } catch (e) {
      setAviso(mensajeDe(e));
    }
  }

  return (
    <li className="rounded-2xl border border-white/10 bg-surface">
      <button type="button" aria-expanded={abierta} onClick={() => setAbierta(!abierta)} className="flex w-full items-start justify-between gap-3 p-4 text-left">
        <span>
          <span className="block font-semibold">
            {nombreEjercicio(g.ejercicio)}
            {g.es_base && <span className="ml-2 rounded-full bg-accent/20 px-2 py-0.5 text-[11px] font-semibold text-accent">Línea base</span>}
          </span>
          <span className="block text-[13px] text-muted">
            {fecha(g.creado)} · {seg(g.duracion_ms)} · {g.pausas} {g.pausas === 1 ? 'pausa' : 'pausas'}{v ? ` · ${v.total} pal/min` : ''}
          </span>
        </span>
        <span aria-hidden="true" className="text-muted">
          {abierta ? '▴' : '▾'}
        </span>
      </button>
      {abierta && (
        <div className="border-t border-white/10 p-4">
          {url ? <audio controls src={url} className="w-full" /> : <p className="text-[13px] text-muted">El audio se guarda solo en el teléfono donde grabaste.</p>}
          <Comparacion actual={g} base={null} />
          {g.texto && <p className="mt-3 max-w-[68ch] text-[14px] leading-relaxed">{g.texto}</p>}
          {g.muletillas && <Muletillas m={g.muletillas} />}
          {g.nota && <p className="mt-3 rounded-xl bg-bg/50 p-3 text-[14px]">📝 {g.nota}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {!g.es_base && (
              <button type="button" onClick={() => void accion(() => api.request(`/api/private/voz/${g.id}`, 'PATCH', { es_base: true }))} className="min-h-11 rounded-full border border-accent/60 px-4 text-[14px] font-semibold text-accent">
                Usar como línea base
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (window.confirm('¿Eliminar esta grabación y sus cifras? No se puede deshacer.'))
                  void accion(async () => {
                    await api.del(`/api/private/voz/${g.id}`);
                    await audiosLocales.borrar(g.id);
                  });
              }}
              className="min-h-11 rounded-full border border-white/20 px-4 text-[14px]"
            >
              Eliminar
            </button>
          </div>
          {aviso && (
            <p role="alert" className="mt-2 text-[14px]">
              {aviso}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

function ComoSeMide() {
  return (
    <details className="mt-6 rounded-2xl border border-white/10 bg-surface p-4">
      <summary className="cursor-pointer font-semibold">Cómo se mide</summary>
      <ul className="mt-2 max-w-[68ch] list-disc space-y-1.5 pl-5 text-[14px] text-muted">
        <li>Las pausas, el tiempo hablando y el volumen se miden en tu iPhone, en ventanas de 20 ms, comparando cada ventana con el ruido de fondo de la propia grabación.</li>
        <li>Pausa: silencio de 0,25 s o más entre dos tramos con voz. Pausa larga: 1 s o más. No cuentan el silencio del inicio ni el del final.</li>
        <li>El volumen está en dBFS del micrófono del teléfono: compara solo grabaciones hechas con el mismo teléfono y a una distancia parecida.</li>
        <li>La transcripción la hace Whisper (OpenAI) en Cloudflare Workers AI. El audio se envía solo para transcribirlo: Cloudflare no lo guarda ni lo usa para entrenar modelos. Aquí se guardan las cifras, el texto y tu nota; el audio queda solo en este teléfono.</li>
        <li>Velocidad: palabras transcritas entre la duración. «Sin contar pausas» divide entre el tiempo hablando.</li>
        <li>Muletillas: «o sea», «básicamente», «digamos» siempre; «bueno», «pues» y «la verdad» solo al empezar una frase; «este» solo seguido de pausa o repetido; «¿no?» como coletilla. Whisper suele omitir los «eh» y «mmm»: para contarlos, usa la revisión con Gemini.</li>
      </ul>
    </details>
  );
}
