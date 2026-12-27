// 0.61 Simulador de preguntas difíciles (Mostrar › Simulador): ensaya el turno de preguntas de tu charla.
// JARVIS califica cada respuesta con cinco criterios (1 a 4), propone una versión mejor sin inventar datos y repregunta.
import { useEffect, useRef, useState } from 'react';
import { Link } from '../lib/router';
import { ApiError } from '../lib/api';
import { aMono16k, aWav, formatoGrabacion } from '../lib/voz-audio';
import { simuladorApi, type Criterio, type Sesion, type Simulador as Datos } from '../lib/simulador';

const caja = 'mt-4 rounded-2xl border border-white/10 bg-surface p-4';
const h2 = 'text-[12px] font-semibold uppercase tracking-[0.14em] text-muted';
const campo = 'mt-1 w-full rounded-xl border border-white/15 bg-bg px-3 py-2 text-[15px]';
const boton = 'min-h-11 rounded-full bg-accent px-4 text-[15px] font-semibold text-bg disabled:opacity-60';
const botonSec = 'min-h-10 rounded-full border border-white/15 px-3 text-[14px] disabled:opacity-60';
const ORIGEN = { radar: 'de tu radar', jarvis: 'de JARVIS', propia: 'tuya' } as const;
const MAX_MS = 120_000;
const msj = (e: unknown, d: string) => (e instanceof ApiError ? e.message : d);

export function Simulador() {
  const [d, setD] = useState<Datos | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [sesion, setSesion] = useState<Sesion | null>(null);
  useEffect(() => {
    simuladorApi
      .ver()
      .then((x) => (setD(x), setEstado('ok')))
      .catch((e) => setEstado(e instanceof ApiError && e.status === 401 ? 'sin_sesion' : 'error'));
  }, []);
  const hacer = (p: Promise<Datos>, ok = '', siOk?: () => void) => {
    setOcupado(true);
    return p
      .then((x) => (setD(x), setAviso(ok), siOk?.()))
      .catch((e) => setAviso(msj(e, 'No se pudo guardar.')))
      .finally(() => setOcupado(false));
  };

  return (
    <>
      <header className="pt-6">
        <Link to="/mostrar" className="text-[14px] text-accent">
          ← Mostrar
        </Link>
        <h1 className="mt-2 font-display text-[32px] font-semibold leading-tight">Simulador de preguntas</h1>
        <p className="mt-1 text-muted">Ensaya el turno de preguntas de tu charla con las preguntas más difíciles que te pueden hacer.</p>
      </header>
      {estado === 'sin_sesion' && (
        <p className="mt-5 text-[15px] text-muted">
          El simulador es privado.{' '}
          <Link to="/perfil" className="text-accent">
            Entra con tu passkey
          </Link>
          .
        </p>
      )}
      {estado === 'error' && <p className="mt-5 text-[15px] text-muted">No se pudo cargar el simulador.</p>}
      {aviso && (
        <p role="status" className="mt-3 text-[14px] text-accent">
          {aviso}
        </p>
      )}
      {d && sesion && (
        <EnSesion
          sesion={sesion}
          d={d}
          setSesion={setSesion}
          setAviso={setAviso}
          terminar={(s) =>
            hacer(
              simuladorApi.terminar(s.id).then((x) => (setSesion(null), x)),
              `Sesión terminada: promedio ${s.respuestas.length ? (s.respuestas.reduce((a, r) => a + r.total, 0) / s.respuestas.length).toFixed(1) : '—'} de 4.`,
            )
          }
        />
      )}
      {d && !sesion && (
        <>
          {d.activa ? <Charla d={d} ocupado={ocupado} hacer={hacer} empezar={() => {
            setOcupado(true);
            simuladorApi
              .sesion(d.activa!.id)
              .then((x) => (setSesion(x.sesion), setAviso('')))
              .catch((e) => setAviso(msj(e, 'No se pudo empezar la sesión.')))
              .finally(() => setOcupado(false));
          }} /> : <NuevaCharla ocupado={ocupado} hacer={hacer} primera />}
          {d.progreso.length > 0 && <Progreso d={d} />}
          {d.activa && (
            <details className={caja}>
              <summary className="min-h-8 cursor-pointer text-[15px] font-medium">Otra charla</summary>
              <NuevaCharla ocupado={ocupado} hacer={hacer} />
              {d.charlas.filter((c) => !c.activa).map((c) => (
                <button key={c.id} type="button" disabled={ocupado} onClick={() => void hacer(simuladorApi.editarCharla(c.id, { activa: true }), `Ahora ensayas «${c.titulo}».`)} className={`${botonSec} mt-2 block`}>
                  Ensayar «{c.titulo}»
                </button>
              ))}
            </details>
          )}
        </>
      )}
    </>
  );
}

function NuevaCharla({ ocupado, hacer, primera = false }: { ocupado: boolean; hacer: (p: Promise<Datos>, ok?: string, siOk?: () => void) => Promise<void>; primera?: boolean }) {
  const [f, setF] = useState({ titulo: primera ? 'Más allá de ChatGPT' : '', publico: '', mensaje: '' });
  return (
    <form
      aria-label="Nueva charla"
      className={primera ? caja : 'mt-2'}
      onSubmit={(e) => {
        e.preventDefault();
        void hacer(simuladorApi.charla(f), 'Charla lista. Ahora arma tu banco de preguntas.', () => setF({ titulo: '', publico: '', mensaje: '' }));
      }}
    >
      {primera && <h2 className={h2}>¿Qué charla vas a ensayar?</h2>}
      <input value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} maxLength={120} aria-label="Título de la charla" placeholder="Título de la charla" className={campo} />
      <input value={f.publico} onChange={(e) => setF({ ...f, publico: e.target.value })} maxLength={160} aria-label="Público" placeholder="Público (ej.: gerentes de un gremio)" className={campo} />
      <textarea value={f.mensaje} onChange={(e) => setF({ ...f, mensaje: e.target.value })} maxLength={400} rows={2} aria-label="Mensaje central" placeholder="Tu mensaje central, en una frase" className={campo} />
      <button type="submit" disabled={ocupado || f.titulo.trim().length < 3 || f.publico.trim().length < 3 || f.mensaje.trim().length < 10} className={`${primera ? boton : botonSec} mt-2 ${primera ? 'w-full' : ''}`}>
        Guardar charla
      </button>
    </form>
  );
}

function Charla({ d, ocupado, hacer, empezar }: { d: Datos; ocupado: boolean; hacer: (p: Promise<Datos>, ok?: string) => Promise<void>; empezar: () => void }) {
  const c = d.activa!;
  const [texto, setTexto] = useState('');
  return (
    <>
      <section aria-label="Charla que ensayas" className={caja}>
        <h2 className={h2}>Ensayas</h2>
        <p className="mt-1 text-[17px] font-semibold">{c.titulo}</p>
        <p className="text-[13px] text-muted">Público: {c.publico}</p>
        <p className="mt-1 text-[14px]">Mensaje central: {c.mensaje}</p>
        <button type="button" disabled={ocupado || d.banco.length < 3} onClick={empezar} className={`${boton} mt-3 w-full`}>
          Empezar sesión de 5 preguntas
        </button>
        {d.banco.length < 3 && <p className="mt-2 text-[13px] text-muted">Necesitas al menos 3 preguntas en el banco.</p>}
      </section>
      <section aria-label="Banco de preguntas" className={caja}>
        <h2 className={h2}>Banco de preguntas ({d.banco.length})</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" disabled={ocupado} onClick={() => void hacer(simuladorApi.generar(c.id), 'JARVIS agregó preguntas difíciles para este público.')} className={botonSec}>
            Generar con JARVIS
          </button>
          <button type="button" disabled={ocupado} onClick={() => void hacer(simuladorApi.radar(c.id), 'Preguntas de tu radar agregadas.')} className={botonSec}>
            Traer de mi radar
          </button>
        </div>
        <form
          aria-label="Agregar pregunta"
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void hacer(simuladorApi.agregar(c.id, texto.trim()), 'Pregunta agregada.').then(() => setTexto(''));
          }}
        >
          <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={400} aria-label="Nueva pregunta" placeholder="Escribe una pregunta difícil" className="min-h-10 w-0 flex-1 rounded-xl border border-white/15 bg-bg px-3 text-[15px]" />
          <button type="submit" disabled={ocupado || texto.trim().length < 10} className={botonSec}>
            Agregar
          </button>
        </form>
        <ul className="mt-3 divide-y divide-white/5">
          {d.banco.map((p) => (
            <li key={p.id} className="flex items-start gap-2 py-2.5">
              <span className="flex-1">
                <span className="text-[15px]">{p.texto}</span>
                <span className="block text-[12px] text-muted">
                  {ORIGEN[p.origen]}
                  {p.veces ? ` · respondida ${p.veces} ${p.veces === 1 ? 'vez' : 'veces'} · promedio ${p.promedio?.toFixed(1)}` : ' · aún sin responder'}
                  {p.promedio !== null && p.promedio < 2.5 ? ' · volverá en la próxima sesión' : ''}
                </span>
              </span>
              <button type="button" aria-label={`Quitar: ${p.texto}`} disabled={ocupado} onClick={() => void hacer(simuladorApi.borrar(p.id), 'Pregunta quitada.')} className="min-h-8 px-2 text-[13px] text-muted">
                ✕
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Progreso({ d }: { d: Datos }) {
  const ultima = d.progreso[d.progreso.length - 1];
  const primera = d.progreso[0];
  return (
    <section aria-label="Tu progreso" className={caja}>
      <h2 className={h2}>Tu progreso ({d.progreso.length} {d.progreso.length === 1 ? 'sesión' : 'sesiones'})</h2>
      <ul className="mt-2 space-y-2">
        {d.criterios.map((c) => {
          const v = ultima.criterios[c.id] ?? 0;
          const dif = d.progreso.length > 1 ? v - (primera.criterios[c.id] ?? 0) : 0;
          return (
            <li key={c.id}>
              <div className="flex justify-between text-[14px]">
                <span>{c.nombre}</span>
                <span className="text-muted">
                  {v.toFixed(1)} / 4{dif ? ` (${dif > 0 ? '+' : ''}${dif.toFixed(1)})` : ''}
                </span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-accent" style={{ width: `${(v / 4) * 100}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function EnSesion({ sesion, d, setSesion, setAviso, terminar }: { sesion: Sesion; d: Datos; setSesion: (s: Sesion) => void; setAviso: (s: string) => void; terminar: (s: Sesion) => Promise<void> }) {
  const pendiente = sesion.preguntas.find((p) => !sesion.respuestas.some((r) => r.pregunta_id === p.id));
  const hechas = sesion.respuestas.length;
  const ultima = sesion.respuestas[sesion.respuestas.length - 1];
  const [texto, setTexto] = useState('');
  const [modo, setModo] = useState<'texto' | 'voz'>('texto');
  const [seg, setSeg] = useState(0);
  const [grabando, setGrabando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [verEval, setVerEval] = useState(true);
  const rec = useRef<MediaRecorder | null>(null);
  const reloj = useRef(0);
  const duracion = useRef(0);
  useEffect(() => () => (window.clearInterval(reloj.current), rec.current?.state === 'recording' && rec.current.stop(), undefined), []);
  const nombre = (c: Criterio) => d.criterios.find((x) => x.id === c)?.nombre ?? c;

  const grabar = async () => {
    if (grabando) return rec.current?.stop();
    try {
      const flujo = await navigator.mediaDevices.getUserMedia({ audio: true });
      const partes: Blob[] = [];
      const formato = formatoGrabacion();
      const r = new MediaRecorder(flujo, formato ? { mimeType: formato } : undefined);
      r.ondataavailable = (e) => e.data.size && partes.push(e.data);
      r.onstop = async () => {
        window.clearInterval(reloj.current);
        flujo.getTracks().forEach((t) => t.stop());
        setGrabando(false);
        setAviso('Transcribiendo tu respuesta…');
        try {
          const wav = aWav(await aMono16k(new Blob(partes, { type: r.mimeType })));
          const res = await fetch('/api/private/voz/transcribir', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'audio/wav' }, body: wav });
          const j = (await res.json().catch(() => ({}))) as { texto?: string; message?: string };
          if (!res.ok) throw new Error(j.message ?? 'No se pudo transcribir.');
          setTexto(j.texto ?? '');
          setModo('voz');
          setAviso('Revisa la transcripción y envíala.');
        } catch (e) {
          setAviso(e instanceof Error ? e.message : 'No se pudo transcribir. Puedes escribirla.');
        }
      };
      rec.current = r;
      r.start();
      setGrabando(true);
      setSeg(0);
      const inicio = Date.now();
      reloj.current = window.setInterval(() => {
        const ms = Date.now() - inicio;
        duracion.current = Math.round(ms / 1000);
        setSeg(Math.floor(ms / 1000));
        if (ms >= MAX_MS && r.state === 'recording') r.stop();
      }, 250);
    } catch {
      setAviso('No se pudo usar el micrófono. Puedes escribir tu respuesta.');
    }
  };

  const enviar = () => {
    if (!pendiente) return;
    setOcupado(true);
    setAviso('JARVIS está evaluando tu respuesta…');
    simuladorApi
      .responder(sesion.id, { pregunta_id: pendiente.id, texto: texto.trim(), modo, segundos: modo === 'voz' ? duracion.current : undefined })
      .then((x) => (setSesion(x.sesion), setTexto(''), setModo('texto'), setVerEval(true), setAviso('')))
      .catch((e) => setAviso(msj(e, 'No se pudo evaluar. Tu respuesta sigue aquí.')))
      .finally(() => setOcupado(false));
  };

  return (
    <>
      <p className="mt-4 text-[13px] text-muted">
        Pregunta {Math.min(hechas + 1, sesion.preguntas.length)} de {sesion.preguntas.length}
      </p>
      {ultima && verEval && (
        <section aria-label="Evaluación de JARVIS" className={caja}>
          <div className="flex items-baseline justify-between">
            <h2 className={h2}>Evaluación de tu respuesta</h2>
            <span className="font-display text-[22px] font-semibold text-accent">{ultima.total.toFixed(1)} / 4</span>
          </div>
          <ul className="mt-2 space-y-1 text-[14px]">
            {(Object.entries(ultima.puntajes) as [Criterio, number][]).map(([c, v]) => (
              <li key={c} className="flex justify-between">
                <span>{nombre(c)}</span>
                <span className={v <= 2 ? 'text-red-300' : 'text-accent'}>{v} / 4</span>
              </li>
            ))}
          </ul>
          {ultima.comentario && <p className="mt-2 text-[14px] text-muted">{ultima.comentario}</p>}
          {ultima.mejor && (
            <div className="mt-2 rounded-xl border border-accent/30 bg-accent/5 p-3 text-[14px]">
              <p className="text-[12px] font-semibold text-accent">Una versión mejor</p>
              <p className="mt-1">{ultima.mejor}</p>
              {ultima.mejor.includes('[dato a completar]') && <p className="mt-1 text-[12px] text-muted">Completa lo que está entre corchetes con un dato o caso real tuyo.</p>}
            </div>
          )}
          {ultima.seguimiento && <p className="mt-2 text-[14px] italic">Repregunta del público: {ultima.seguimiento}</p>}
        </section>
      )}
      {pendiente ? (
        <section aria-label="Pregunta actual" className={caja}>
          <p className="text-[18px] font-semibold leading-snug">{pendiente.texto}</p>
          <p className="mt-1 text-[12px] text-muted">Pregunta {ORIGEN[pendiente.origen]}. Responde como lo harías frente al público.</p>
          <textarea value={texto} onChange={(e) => (setTexto(e.target.value), modo === 'voz' || setModo('texto'))} rows={5} maxLength={3000} aria-label="Tu respuesta" placeholder="Escribe tu respuesta o grábala" className={campo} />
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => void grabar()} disabled={ocupado} className={botonSec} aria-pressed={grabando}>
              {grabando ? `■ Detener (${seg} s)` : '🎙️ Responder en voz'}
            </button>
            <button type="button" onClick={enviar} disabled={ocupado || grabando || texto.trim().length < 15} className={`${boton} flex-1`}>
              Enviar respuesta
            </button>
          </div>
          <button type="button" disabled={ocupado} onClick={() => void terminar(sesion)} className="mt-3 text-[13px] text-muted underline">
            Terminar la sesión aquí
          </button>
        </section>
      ) : (
        <section aria-label="Fin de la sesión" className={caja}>
          <p className="text-[16px] font-semibold">Respondiste las {sesion.preguntas.length} preguntas.</p>
          <button type="button" onClick={() => void terminar(sesion)} className={`${boton} mt-3 w-full`}>
            Terminar y ver mi progreso
          </button>
        </section>
      )}
    </>
  );
}
