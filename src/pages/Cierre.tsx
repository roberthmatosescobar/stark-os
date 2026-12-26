// 0.55 Cierre del día: dictas hasta 2 minutos (o escribes) qué lograste y qué queda para mañana. Whisper transcribe en
// tu Cloudflare sin guardar el audio, JARVIS propone logros y pendientes, y todo llega a tu bandeja para que confirmes.
import { useEffect, useRef, useState } from 'react';
import { Link, useRouter } from '../lib/router';
import { ApiError } from '../lib/api';
import { capturaApi } from '../lib/captura';
import { aMono16k, aWav, formatoGrabacion } from '../lib/voz-audio';

const MAX_MS = 120_000;

export function Cierre() {
  const { go } = useRouter();
  const [texto, setTexto] = useState('');
  const [grabando, setGrabando] = useState(false);
  const [seg, setSeg] = useState(0);
  const [estado, setEstado] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const rec = useRef<MediaRecorder | null>(null);
  const reloj = useRef<number>(0);
  const formato = formatoGrabacion();

  useEffect(
    () => () => {
      window.clearInterval(reloj.current);
      if (rec.current?.state === 'recording') rec.current.stop();
    },
    [],
  );

  const transcribir = async (blob: Blob) => {
    setEstado('Transcribiendo con Whisper…');
    try {
      const wav = aWav(await aMono16k(blob));
      const r = await fetch('/api/private/voz/transcribir', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'audio/wav' }, body: wav });
      const d = (await r.json().catch(() => ({}))) as { texto?: string; message?: string };
      if (!r.ok) throw new Error(d.message ?? 'No se pudo transcribir.');
      setTexto((t) => (t ? `${t} ` : '') + (d.texto ?? ''));
      setEstado('Revisa el texto y toca «Proponer».');
    } catch (e) {
      setEstado(e instanceof Error ? e.message : 'No se pudo transcribir. Puedes escribirlo.');
    }
  };

  const grabar = async () => {
    if (grabando) {
      rec.current?.stop();
      return;
    }
    try {
      const flujo = await navigator.mediaDevices.getUserMedia({ audio: true });
      const partes: Blob[] = [];
      const r = new MediaRecorder(flujo, formato ? { mimeType: formato } : undefined);
      r.ondataavailable = (e) => e.data.size && partes.push(e.data);
      r.onstop = () => {
        window.clearInterval(reloj.current);
        flujo.getTracks().forEach((t) => t.stop());
        setGrabando(false);
        void transcribir(new Blob(partes, { type: r.mimeType }));
      };
      rec.current = r;
      r.start();
      setGrabando(true);
      setSeg(0);
      setEstado('Grabando: cuenta qué lograste hoy y qué queda para mañana.');
      const inicio = Date.now();
      reloj.current = window.setInterval(() => {
        const ms = Date.now() - inicio;
        setSeg(Math.floor(ms / 1000));
        if (ms >= MAX_MS && r.state === 'recording') r.stop();
      }, 250);
    } catch {
      setEstado('No hay acceso al micrófono. Puedes escribir tu cierre.');
    }
  };

  const proponer = () => {
    if (texto.trim().length < 5) return setEstado('Cuenta en unas frases qué hiciste hoy y qué queda para mañana.');
    setOcupado(true);
    capturaApi
      .cierre(texto.trim())
      .then(() => go('/capturar?aviso=cierre'))
      .catch((e) => setEstado(e instanceof ApiError ? (e.status === 401 ? 'Entra con tu passkey para cerrar tu día.' : e.message) : 'No se pudo enviar.'))
      .finally(() => setOcupado(false));
  };

  return (
    <>
      <header className="pt-6">
        <Link to="/" className="text-[14px] text-accent">
          ← Hoy
        </Link>
        <h1 className="mt-2 font-display text-[34px] font-semibold leading-tight">Cierra tu día</h1>
        <p className="mt-1 text-muted">Dos minutos: qué lograste y qué queda para mañana. JARVIS lo ordena y tú confirmas cada cosa.</p>
      </header>
      <section aria-label="Grabar cierre" className="mt-5 rounded-2xl border border-white/10 bg-surface p-4 text-center">
        <button
          type="button"
          onClick={grabar}
          aria-pressed={grabando}
          disabled={!formato && !grabando}
          className={`mx-auto flex h-24 w-24 items-center justify-center rounded-full text-[15px] font-semibold ${grabando ? 'bg-red-400 text-bg' : 'bg-accent text-bg'} disabled:opacity-50`}
        >
          {grabando ? 'Detener' : 'Grabar'}
        </button>
        <p className="mt-2 text-[14px] text-muted">{grabando ? `${seg} s de 120` : formato ? 'Hasta 2 minutos. El audio no se guarda.' : 'Este navegador no graba audio: escribe tu cierre.'}</p>
      </section>
      <label htmlFor="cierre-texto" className="mt-5 block text-[12px] font-semibold uppercase tracking-[0.14em] text-muted">
        Tu cierre
      </label>
      <textarea
        id="cierre-texto"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        maxLength={4000}
        rows={6}
        placeholder="Hoy terminé… Mañana tengo que…"
        className="mt-2 w-full rounded-2xl border border-white/15 bg-surface p-3 text-[16px]"
      />
      {estado && (
        <p role="status" className="mt-2 text-[14px] text-accent">
          {estado}
        </p>
      )}
      <button type="button" onClick={proponer} disabled={ocupado || grabando} className="mt-3 min-h-11 w-full rounded-full bg-accent px-4 text-[15px] font-semibold text-bg disabled:opacity-60">
        {ocupado ? 'JARVIS está ordenando tu día…' : 'Proponer'}
      </button>
    </>
  );
}
