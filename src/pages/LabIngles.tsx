// Laboratorio de inglés (0.24.1): práctica libre de speaking, shadowing con cualquier frase,
// los ejercicios orales de tus clases e historial de tomas. El audio queda en el iPhone.
import { useEffect, useState } from 'react';
import { Link } from '../lib/router';
import { ApiError } from '../lib/api';
import { audiosLocales } from '../lib/voz-audio';
import { BASE_INGLES, inglesApi, type Leccion, type Toma } from '../lib/ingles';
import { Escuchar, Jarvis } from '../components/ActividadIngles';
import { GrabadoraIngles, type TomaGuardada } from '../components/GrabadoraIngles';
import type { Actividad } from '../../worker/ingles-leccion';

const caja = 'mt-3 rounded-2xl border border-white/10 bg-card/70 p-4';
const etiqueta = 'text-[12px] font-semibold uppercase tracking-[0.12em] text-muted';
const LIBRE = 'LIBRE';
const TEMAS = [
  { en: 'Introduce yourself', es: 'Preséntate' },
  { en: 'Describe your typical day', es: 'Describe tu día' },
  { en: 'Talk about your city', es: 'Habla de tu ciudad' },
  { en: 'Explain what you do at work', es: 'Explica tu trabajo' },
  { en: 'Talk about your last weekend', es: 'Tu último fin de semana' },
  { en: 'Describe a goal for this year', es: 'Una meta de este año' },
];
const ORALES = ['oral', 'produccion', 'fluidez432', 'shadowing'];
type TomaLab = Toma & { leccion_id: string; cliente_id: string };
const fechaHora = (iso: string) => new Date(iso).toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' });

function Reproducir({ clienteId }: { clienteId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [falta, setFalta] = useState(false);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  if (url) return <audio controls src={url} className="mt-2 w-full" />;
  if (falta) return <p className="mt-1 text-[12px] text-muted">El audio no está en este iPhone.</p>;
  return (
    <button
      type="button"
      onClick={async () => {
        const b = await audiosLocales.leer(`ingles:${clienteId}`);
        if (b) setUrl(URL.createObjectURL(b));
        else setFalta(true);
      }}
      className="mt-1 text-[14px] text-accent"
    >
      ▶ Escuchar mi toma
    </button>
  );
}

export function LabIngles() {
  const [tomas, setTomas] = useState<TomaLab[] | null>(null);
  const [lecciones, setLecciones] = useState<Leccion[]>([]);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [tema, setTema] = useState(TEMAS[0].en);
  const [ultima, setUltima] = useState<TomaGuardada | null>(null);
  const [frase, setFrase] = useState('');

  useEffect(() => {
    inglesApi
      .laboratorio()
      .then((r) => (setTomas(r.tomas), setEstado('ok')))
      .catch((e) => setEstado(e instanceof ApiError && e.status === 401 ? 'sin_sesion' : 'error'));
    inglesApi
      .resumen()
      .then((r) => Promise.all(r.lecciones.map((l) => inglesApi.leccion(l.id).then((d) => d.leccion))))
      .then(setLecciones)
      .catch(() => undefined);
  }, []);
  const nuevaToma = (t: TomaGuardada) => {
    setUltima(t);
    setTomas((x) => [
      { id: t.cliente_id, cliente_id: t.cliente_id, leccion_id: LIBRE, actividad_id: 'libre', item_id: null, ronda: null, duracion_ms: t.duracion_ms, habla_ms: t.habla_ms, pausas: t.pausas, texto: t.texto, palabras: t.palabras, faltan: t.faltan, correccion: null, creado: new Date().toISOString() },
      ...(x ?? []),
    ]);
  };
  const libre = { id: 'libre', consigna: 'Práctica libre', objetivo: '' } as Actividad;

  return (
    <>
      <header className="pb-1 pt-6">
        <Link to="/explorar" className="text-[14px] text-accent">
          ← Mi espacio
        </Link>
        <h1 className="mt-2 font-display text-[30px] font-bold leading-tight">Laboratorio de inglés</h1>
        <p className="mt-1 text-[15px] text-muted">Habla, escúchate y corrige. El audio se queda en este iPhone; al servidor va solo el texto y tus cifras.</p>
      </header>
      {estado === 'sin_sesion' && (
        <p className="mt-3 rounded-2xl border border-white/10 bg-surface p-4 text-[15px]">
          Inicia sesión para guardar tus tomas.{' '}
          <Link to="/perfil" className="text-accent underline">
            Entrar con tu passkey
          </Link>
        </p>
      )}

      <section aria-label="Práctica libre" className={caja}>
        <p className={etiqueta}>Práctica libre de speaking</p>
        <p className="mt-1 text-[14px] text-muted">Elige un tema, habla hasta 2 minutos sin leer y pide a JARVIS que revise lo que dijiste.</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {TEMAS.map((t) => (
            <button key={t.en} type="button" aria-pressed={tema === t.en} onClick={() => setTema(t.en)} className={`min-h-9 rounded-full border px-3 text-[13px] ${tema === t.en ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}>
              {t.es}
            </button>
          ))}
        </div>
        <label className="mt-3 block">
          <span className="text-[13px] text-muted">Tema (puedes escribir el tuyo)</span>
          <input value={tema} onChange={(e) => setTema(e.target.value)} maxLength={200} lang="en" className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-surface px-3 text-[16px]" />
        </label>
        <GrabadoraIngles leccionId={LIBRE} actividadId="libre" limiteMs={120_000} etiqueta="Grabar (hasta 2 min)" onGuardada={nuevaToma} />
        {ultima && (
          <div className="mt-3 text-[15px]">
            {ultima.texto !== null && <p lang="en">«{ultima.texto}»</p>}
            <p className="text-[13px] text-muted">
              {Math.round(ultima.duracion_ms / 1000)} s · {ultima.pausas} pausas
              {ultima.palabras !== null && ultima.habla_ms > 5000 && ` · ${Math.round(ultima.palabras / (ultima.habla_ms / 60_000))} palabras por minuto`}
            </p>
            {ultima.texto && <JarvisLibre texto={ultima.texto} tema={tema} tomaId={ultima.cliente_id} a={libre} />}
          </div>
        )}
      </section>

      <section aria-label="Shadowing libre" className={caja}>
        <p className={etiqueta}>Shadowing con cualquier frase</p>
        <p className="mt-1 text-[14px] text-muted">Pega una frase en inglés (de una serie, un podcast o un correo), escúchala y repítela encima del audio.</p>
        <textarea value={frase} onChange={(e) => setFrase(e.target.value)} maxLength={600} rows={3} lang="en" aria-label="Frase en inglés" placeholder="Paste an English sentence…" className="mt-2 w-full rounded-xl border border-white/15 bg-surface px-3 py-2 text-[16px]" />
        {frase.trim() && <Escuchar id="lab-frase" texto={frase.trim()} />}
      </section>

      {lecciones.length > 0 && (
        <section aria-label="Ejercicios de tus clases" className={caja}>
          <p className={etiqueta}>Ejercicios orales de tus clases</p>
          <ul className="mt-1 divide-y divide-white/5">
            {lecciones.flatMap((l) =>
              l.bloques.flatMap((b) =>
                b.actividades
                  .filter((a) => ORALES.includes(a.tipo) && (a.tipo !== 'produccion' || a.modo === 'oral'))
                  .map((a) => (
                    <li key={`${l.id}-${a.id}`}>
                      <Link to={`${BASE_INGLES}?leccion=${l.id}&actividad=${a.id}`} className="flex min-h-12 items-center justify-between gap-2 py-2">
                        <span>
                          <span className="block text-[15px]">{a.titulo}</span>
                          <span className="block text-[12px] text-muted">
                            {l.id} · {a.minutos} min
                          </span>
                        </span>
                        <span aria-hidden="true" className="text-accent">›</span>
                      </Link>
                    </li>
                  )),
              ),
            )}
          </ul>
        </section>
      )}

      <section aria-label="Historial" className={caja}>
        <p className={etiqueta}>Tus tomas</p>
        {!tomas?.length && <p className="mt-1 text-[15px] text-muted">{estado === 'cargando' ? 'Cargando…' : 'Aún no hay tomas.'}</p>}
        <ul className="divide-y divide-white/5">
          {tomas?.map((t) => (
            <li key={t.id} className="py-3">
              <p className="text-[12px] text-muted">
                {fechaHora(t.creado)} · {t.leccion_id === LIBRE ? 'Práctica libre' : `${t.leccion_id} · ${t.actividad_id}`} · {Math.round(t.duracion_ms / 1000)} s · {t.pausas} pausas
              </p>
              {t.texto && (
                <p className="mt-1 text-[15px]" lang="en">
                  «{t.texto}»
                </p>
              )}
              {t.correccion && (
                <p className="mt-1 text-[14px]" lang="en">
                  <span className="text-muted">Corregido: </span>
                  {t.correccion.corregido}
                </p>
              )}
              <Reproducir clienteId={t.cliente_id} />
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function JarvisLibre({ texto, tema, tomaId, a }: { texto: string; tema: string; tomaId: string; a: Actividad }) {
  // El tema viaja con la corrección para que JARVIS sepa de qué hablabas.
  return <Jarvis leccionId={LIBRE} a={a} texto={texto} oral tomaId={tomaId} tema={tema} />;
}
