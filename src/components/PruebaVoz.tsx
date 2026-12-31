import { useEffect, useRef, useState } from 'react';

/**
 * Prueba de voz (0.15.3): comprueba en el propio iPhone si se puede grabar y si funciona el dictado de Safari,
 * tanto en Safari como en la app instalada. STARK OS no envía ni guarda la grabación (el dictado usa el servicio de Apple).
 */

const SEGUNDOS = 5;
const CANDIDATOS = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];

type Estado = 'sin probar' | 'probando' | 'funciona' | 'no funciona';

interface ResultadoGrabacion {
  estado: Estado;
  detalle: string;
  formato?: string;
  kb?: number;
  segundos?: number;
  nivelMax?: number;
  url?: string;
}

interface ResultadoDictado {
  estado: Estado;
  detalle: string;
  texto?: string;
}

type Reconocedor = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function claseReconocedor(): (new () => Reconocedor) | null {
  const w = window as unknown as { SpeechRecognition?: new () => Reconocedor; webkitSpeechRecognition?: new () => Reconocedor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function modo(): string {
  const nav = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone ? 'App instalada' : 'Safari (navegador)';
}

function formatoGrabacion(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  return CANDIDATOS.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
}

const ERRORES_MIC: Record<string, string> = {
  NotAllowedError: 'El permiso del micrófono fue rechazado o está bloqueado para esta app.',
  NotFoundError: 'No se encontró un micrófono.',
  NotReadableError: 'El micrófono está ocupado por otra app.',
  SecurityError: 'El navegador bloqueó el micrófono por seguridad.',
};

const ERRORES_DICTADO: Record<string, string> = {
  'not-allowed': 'Permiso rechazado o dictado no disponible en este modo.',
  'service-not-allowed': 'El servicio de dictado no está disponible en este modo.',
  'no-speech': 'No se detectó voz.',
  'audio-capture': 'No se pudo usar el micrófono.',
  network: 'Falló la conexión con el servicio de dictado.',
  'language-not-supported': 'El idioma español (Perú) no está disponible.',
  aborted: 'El dictado se interrumpió.',
};

export function PruebaVoz() {
  const [grabacion, setGrabacion] = useState<ResultadoGrabacion>({ estado: 'sin probar', detalle: '' });
  const [dictado, setDictado] = useState<ResultadoDictado>({ estado: 'sin probar', detalle: '' });
  const [nivel, setNivel] = useState(0);
  const [restante, setRestante] = useState(0);
  const [copiado, setCopiado] = useState('');
  const limpiar = useRef<() => void>(() => {});
  const urlAnterior = useRef<string | undefined>(undefined);

  useEffect(
    () => () => {
      limpiar.current();
      if (urlAnterior.current) URL.revokeObjectURL(urlAnterior.current);
    },
    [],
  );

  const formato = formatoGrabacion();
  const hayDictado = claseReconocedor() !== null;

  async function probarGrabacion() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setGrabacion({ estado: 'no funciona', detalle: 'Este navegador no permite grabar audio desde la página.' });
      return;
    }
    setGrabacion({ estado: 'probando', detalle: 'Habla en voz normal durante 5 segundos…' });
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let raf = 0;
    let reloj = 0;
    limpiar.current = () => {
      cancelAnimationFrame(raf);
      clearInterval(reloj);
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close().catch(() => undefined);
    };
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Medidor de nivel: el AudioContext se crea dentro del toque del botón, como exige Safari.
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new Ctx();
      const analizador = ctx.createAnalyser();
      analizador.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analizador);
      const muestras = new Float32Array(analizador.fftSize);
      let maximo = 0;
      const medir = () => {
        analizador.getFloatTimeDomainData(muestras);
        let suma = 0;
        for (const m of muestras) suma += m * m;
        const rms = Math.sqrt(suma / muestras.length);
        maximo = Math.max(maximo, rms);
        setNivel(Math.min(1, rms * 4));
        raf = requestAnimationFrame(medir);
      };
      medir();

      const grabador = formato ? new MediaRecorder(stream, { mimeType: formato }) : new MediaRecorder(stream);
      const partes: Blob[] = [];
      grabador.ondataavailable = (e) => e.data.size && partes.push(e.data);
      const inicio = performance.now();
      const terminado = new Promise<void>((ok) => (grabador.onstop = () => ok()));
      grabador.start();
      setRestante(SEGUNDOS);
      reloj = window.setInterval(() => setRestante((s) => Math.max(0, s - 1)), 1000);
      await new Promise((ok) => setTimeout(ok, SEGUNDOS * 1000));
      grabador.stop();
      await terminado;
      const segundos = (performance.now() - inicio) / 1000;
      limpiar.current();
      setNivel(0);
      const blob = new Blob(partes, { type: grabador.mimeType || formato || 'audio/mp4' });
      if (urlAnterior.current) URL.revokeObjectURL(urlAnterior.current);
      const url = URL.createObjectURL(blob);
      urlAnterior.current = url;
      if (blob.size === 0) {
        setGrabacion({ estado: 'no funciona', detalle: 'Se abrió el micrófono, pero la grabación salió vacía.' });
        return;
      }
      const silencio = maximo < 0.005;
      setGrabacion({
        estado: 'funciona',
        detalle: silencio ? 'Grabó, pero casi sin sonido: revisa que el micrófono no esté tapado.' : 'Grabó correctamente. Escúchala abajo.',
        formato: grabador.mimeType || formato || 'predeterminado',
        kb: Math.round(blob.size / 1024),
        segundos: Math.round(segundos * 10) / 10,
        nivelMax: Math.round(maximo * 1000) / 1000,
        url,
      });
    } catch (e) {
      limpiar.current();
      setNivel(0);
      const err = e as DOMException;
      setGrabacion({ estado: 'no funciona', detalle: ERRORES_MIC[err.name] ?? `Error: ${err.name || 'desconocido'}.` });
    }
  }

  function probarDictado() {
    const Clase = claseReconocedor();
    if (!Clase) {
      setDictado({ estado: 'no funciona', detalle: 'El dictado del navegador no existe en este modo.' });
      return;
    }
    setDictado({ estado: 'probando', detalle: 'Di una frase corta, por ejemplo: «Mi propuesta es aprobar el piloto».' });
    let rec: Reconocedor;
    try {
      rec = new Clase();
    } catch {
      setDictado({ estado: 'no funciona', detalle: 'El dictado existe, pero no se pudo iniciar en este modo.' });
      return;
    }
    let texto = '';
    let error = '';
    const corte = setTimeout(() => rec.stop(), 12_000);
    rec.lang = 'es-PE';
    rec.continuous = false;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      texto = Array.from(e.results)
        .map((r) => r[0]?.transcript ?? '')
        .join(' ')
        .trim();
    };
    rec.onerror = (e) => (error = e.error);
    rec.onend = () => {
      clearTimeout(corte);
      if (texto) setDictado({ estado: 'funciona', detalle: 'El dictado reconoció tu voz.', texto });
      else setDictado({ estado: 'no funciona', detalle: error ? (ERRORES_DICTADO[error] ?? `Error: ${error}.`) : 'Terminó sin reconocer texto.' });
    };
    try {
      rec.start();
    } catch {
      clearTimeout(corte);
      setDictado({ estado: 'no funciona', detalle: 'El dictado no pudo empezar en este modo.' });
    }
  }

  const resumen = [
    `Prueba de voz STARK OS · ${modo()}`,
    `Grabación: ${grabacion.estado}${grabacion.formato ? ` · ${grabacion.formato} · ${grabacion.kb} KB · ${grabacion.segundos} s · nivel ${grabacion.nivelMax}` : ''}${grabacion.detalle ? ` · ${grabacion.detalle}` : ''}`,
    `Dictado: ${dictado.estado}${dictado.texto ? ` · «${dictado.texto}»` : ''}${dictado.detalle ? ` · ${dictado.detalle}` : ''}`,
    `Formato elegido: ${formato || 'ninguno compatible'} · Dictado disponible: ${hayDictado ? 'sí' : 'no'}`,
    `Navegador: ${navigator.userAgent}`,
  ].join('\n');

  async function copiar() {
    try {
      await navigator.clipboard.writeText(resumen);
      setCopiado('Copiado. Pégalo en el chat con Claude.');
    } catch {
      setCopiado('No se pudo copiar: mantén pulsado el texto y cópialo a mano.');
    }
  }

  const ocupado = grabacion.estado === 'probando' || dictado.estado === 'probando';

  return (
    <section aria-labelledby="prueba-voz" className="mt-8">
      <h2 id="prueba-voz" className="font-display text-sub font-semibold">
        Prueba de voz
      </h2>
      <p className="mt-1 max-w-[68ch] text-cuerpo text-muted">
        Haz esta prueba dos veces: desde el ícono de STARK OS en tu pantalla de inicio y desde Safari. STARK OS no envía ni guarda la grabación; el dictado usa el servicio de voz de Apple.
      </p>
      <p className="mt-2 text-cuerpo">
        Modo actual: <strong>{modo()}</strong>
      </p>

      <div className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
        <h3 className="font-semibold">1. Grabación</h3>
        <button
          type="button"
          onClick={() => void probarGrabacion()}
          disabled={ocupado}
          className="mt-3 min-h-11 rounded-full bg-accent px-5 font-semibold text-bg disabled:opacity-50"
        >
          {grabacion.estado === 'probando' ? `Grabando… ${restante} s` : 'Probar grabación (5 s)'}
        </button>
        {grabacion.estado === 'probando' && (
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-white/10" role="meter" aria-label="Nivel del micrófono" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(nivel * 100)}>
            <div className="h-full rounded-full bg-accent transition-[width] duration-75" style={{ width: `${Math.round(nivel * 100)}%` }} />
          </div>
        )}
        <Resultado estado={grabacion.estado} detalle={grabacion.detalle} testid="voz-grabacion" />
        {grabacion.url && (
          <>
            <audio controls src={grabacion.url} className="mt-3 w-full" />
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-cuerpo">
              <dt className="text-muted">Formato</dt>
              <dd>{grabacion.formato}</dd>
              <dt className="text-muted">Tamaño</dt>
              <dd>{grabacion.kb} KB</dd>
              <dt className="text-muted">Duración</dt>
              <dd>{grabacion.segundos} s</dd>
            </dl>
          </>
        )}
      </div>

      <div className="mt-3 rounded-2xl border border-white/10 bg-surface p-5">
        <h3 className="font-semibold">2. Dictado de Safari</h3>
        <button
          type="button"
          onClick={probarDictado}
          disabled={ocupado}
          className="mt-3 min-h-11 rounded-full border border-accent/60 px-5 font-semibold text-accent disabled:opacity-50"
        >
          {dictado.estado === 'probando' ? 'Escuchando…' : 'Probar dictado'}
        </button>
        <Resultado estado={dictado.estado} detalle={dictado.detalle} testid="voz-dictado" />
        {dictado.texto && <p className="mt-2 text-cuerpo">«{dictado.texto}»</p>}
      </div>

      <button type="button" onClick={() => void copiar()} className="mt-4 min-h-11 rounded-full border border-white/20 px-5 font-semibold">
        Copiar resultado
      </button>
      {copiado && (
        <p role="status" className="mt-2 text-cuerpo text-muted">
          {copiado}
        </p>
      )}
    </section>
  );
}

function Resultado({ estado, detalle, testid }: { estado: Estado; detalle: string; testid: string }) {
  if (estado === 'sin probar') return null;
  const icono = estado === 'funciona' ? '✅' : estado === 'no funciona' ? '⛔' : '⏳';
  return (
    <p role="status" className="mt-3 text-cuerpo" data-testid={testid}>
      <span aria-hidden="true">{icono}</span> <strong>{estado === 'funciona' ? 'Funciona' : estado === 'no funciona' ? 'No funciona' : 'Probando'}</strong>
      {detalle ? ` · ${detalle}` : ''}
    </p>
  );
}
