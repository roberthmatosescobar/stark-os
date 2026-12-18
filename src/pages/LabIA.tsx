import { ConsignaEjercicio } from '../components/ConsignaEjercicio';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from '../lib/router';
import { api, ApiError } from '../lib/api';

/**
 * Laboratorio de IA (0.19). Practicas en tus propias suscripciones (ChatGPT, Claude, Gemini) y aquí guardas el prompt,
 * la respuesta y tu evaluación con una rúbrica de 6 criterios (1 a 3, total de 6 a 18). STARK OS no llama a ningún modelo.
 */

type Modelo = 'chatgpt' | 'claude' | 'gemini' | 'otro';
type Criterio = 'exactitud' | 'fuentes' | 'pertinencia' | 'estructura' | 'utilidad' | 'riesgos';

interface Practica {
  id: string;
  creado: string;
  clase_id: string | null;
  ejercicio: string;
  modelo: Modelo;
  prompt: string;
  respuesta: string | null;
  rubrica: Partial<Record<Criterio, number>> | null;
  total: number | null;
  nota: string | null;
}

const MODELOS: { id: Modelo; nombre: string; url?: string }[] = [
  { id: 'chatgpt', nombre: 'ChatGPT', url: 'https://chatgpt.com/' },
  { id: 'claude', nombre: 'Claude', url: 'https://claude.ai/new' },
  { id: 'gemini', nombre: 'Gemini', url: 'https://gemini.google.com/app' },
  { id: 'otro', nombre: 'Otro' },
];
const nombreModelo = (m: string) => MODELOS.find((x) => x.id === m)?.nombre ?? m;

export const CRITERIOS: { id: Criterio; nombre: string; pregunta: string }[] = [
  { id: 'exactitud', nombre: 'Exactitud', pregunta: '¿Los datos y afirmaciones resisten tu verificación?' },
  { id: 'fuentes', nombre: 'Fuentes', pregunta: '¿Cita fuentes que existen y que pudiste abrir?' },
  { id: 'pertinencia', nombre: 'Pertinencia', pregunta: '¿Responde exactamente lo que pediste?' },
  { id: 'estructura', nombre: 'Estructura', pregunta: '¿Está ordenada y en el formato que pediste?' },
  { id: 'utilidad', nombre: 'Utilidad', pregunta: '¿Te sirve para decidir o actuar?' },
  { id: 'riesgos', nombre: 'Riesgos y límites', pregunta: '¿Reconoce lo que no sabe y evita exponer datos sensibles?' },
];
const NIVELES = ['Insuficiente', 'Aceptable', 'Sólido'];

const fecha = (iso: string) =>
  new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
const mensajeDe = (e: unknown) => (e instanceof ApiError ? e.message : 'No se pudo completar. Inténtalo de nuevo.');
const nombreEjercicio = (e: string) => (e === 'libre' ? 'Práctica libre' : e);

function Rubrica({ valor, cambiar }: { valor: Partial<Record<Criterio, number>>; cambiar: (v: Partial<Record<Criterio, number>>) => void }) {
  const total = CRITERIOS.every((c) => valor[c.id]) ? CRITERIOS.reduce((a, c) => a + (valor[c.id] ?? 0), 0) : null;
  return (
    <fieldset className="mt-4">
      <legend className="flex w-full items-baseline justify-between text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
        <span>Tu evaluación · rúbrica</span>
        <span className="normal-case tracking-normal">{total === null ? 'Completa los 6 criterios' : `Total: ${total} de 18`}</span>
      </legend>
      <div className="mt-2 grid gap-2">
        {CRITERIOS.map((c) => (
          <div key={c.id} className="rounded-xl border border-white/10 bg-bg/40 p-3">
            <p className="text-[15px] font-semibold">{c.nombre}</p>
            <p className="text-[13px] text-muted">{c.pregunta}</p>
            <div className="mt-2 grid grid-cols-3 gap-1.5" role="group" aria-label={c.nombre}>
              {NIVELES.map((n, i) => {
                const v = i + 1;
                const activo = valor[c.id] === v;
                return (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={activo}
                    onClick={() => cambiar({ ...valor, [c.id]: activo ? undefined : v })}
                    className={`min-h-10 rounded-lg border text-[13px] font-medium ${activo ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}
                  >
                    {v} · {n}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </fieldset>
  );
}

const limpia = (r: Partial<Record<Criterio, number>>) => Object.fromEntries(Object.entries(r).filter(([, v]) => v)) as Record<string, number>;

export function LabIA() {
  const params = new URLSearchParams(window.location.search);
  const clase = params.get('clase');
  const ejercicioInicial = params.get('ejercicio') ?? '';
  const [practicas, setPracticas] = useState<Practica[]>([]);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [modelo, setModelo] = useState<Modelo>('claude');
  const [ejercicio, setEjercicio] = useState(ejercicioInicial);
  const [prompt, setPrompt] = useState('');
  const [respuesta, setRespuesta] = useState('');
  const [rubrica, setRubrica] = useState<Partial<Record<Criterio, number>>>({});
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [filtro, setFiltro] = useState<'ejercicio' | 'todas'>(ejercicioInicial ? 'ejercicio' : 'todas');
  const [abierta, setAbierta] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      setPracticas((await api.get<{ practicas: Practica[] }>('/api/private/ia-lab')).practicas);
      setEstado('ok');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setEstado('sin_sesion');
      else (setError(mensajeDe(e)), setEstado('error'));
    }
  }, []);
  useEffect(() => void cargar(), [cargar]);

  const visibles = useMemo(
    () => (filtro === 'ejercicio' && ejercicioInicial ? practicas.filter((p) => p.ejercicio === ejercicioInicial && (!clase || p.clase_id === clase)) : practicas),
    [practicas, filtro, ejercicioInicial, clase],
  );
  // Mejor total por modelo en el ejercicio actual, solo con rúbricas completas.
  const comparacion = useMemo(() => {
    if (!ejercicioInicial) return [];
    const mejor = new Map<string, number>();
    for (const p of practicas)
      if (p.ejercicio === ejercicioInicial && p.total !== null) mejor.set(p.modelo, Math.max(mejor.get(p.modelo) ?? 0, p.total));
    return [...mejor.entries()].sort((a, b) => b[1] - a[1]);
  }, [practicas, ejercicioInicial]);

  async function guardar() {
    setError('');
    setGuardando(true);
    try {
      await api.post('/api/private/ia-lab', {
        modelo,
        prompt,
        respuesta,
        nota,
        ejercicio: ejercicio.trim() || 'libre',
        clase_id: clase,
        rubrica: limpia(rubrica),
      });
      setRespuesta('');
      setRubrica({});
      setNota('');
      setAviso('Práctica guardada. Puedes repetir el mismo prompt con otro modelo para compararlos.');
      await cargar();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setGuardando(false);
    }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(prompt);
      setAviso('Prompt copiado. Pégalo en el modelo y trae aquí su respuesta.');
    } catch {
      setAviso('No pude copiar: selecciona el texto y cópialo tú.');
    }
  }

  const volver = clase ? `/explorar/ia/aula?clase=${encodeURIComponent(clase)}` : '/explorar/ia';
  const url = MODELOS.find((m) => m.id === modelo)?.url;

  return (
    <>
      <header className="pb-2 pt-6">
        <Link to={volver} className="text-[14px] text-accent">
          ← {clase ?? 'STARK Academy'}
        </Link>
        <h1 className="mt-2 font-display text-[30px] font-bold leading-tight">Laboratorio de IA</h1>
        <p className="mt-1 text-[15px] text-muted">
          Trabajas en tus suscripciones de ChatGPT, Claude y Gemini. Aquí guardas el prompt, la respuesta y tu evaluación para ver cómo mejoras.
        </p>
      </header>

      {estado === 'cargando' && <p className="mt-4 text-muted">Cargando…</p>}
      {estado === 'sin_sesion' && (
        <div className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          <p>El Laboratorio de IA es privado: entra con tu passkey para guardar tus prácticas.</p>
          <Link to="/perfil" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-accent px-4 font-semibold text-bg">
            Ir a Perfil
          </Link>
        </div>
      )}
      {estado === 'error' && (
        <p role="alert" className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          {error}
        </p>
      )}

      {estado === 'ok' && (
        <>
          <section aria-label="Nueva práctica" className="mt-3 rounded-2xl border border-white/10 bg-card/70 p-4">
            <h2 className="font-display text-[20px] font-semibold">Nueva práctica</h2>
            {clase && (
              <p className="mt-1 text-[13px] text-muted">
                Ejercicio de {clase}: {nombreEjercicio(ejercicioInicial || 'libre')}
              </p>
            )}
            {clase && /^(SEA|SAI)-\d{3}$/.test(clase) && ejercicioInicial && <ConsignaEjercicio clase={clase} ejercicio={ejercicioInicial} marcador="Practicar" />}

            <p className="mt-3 text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Modelo</p>
            <div className="mt-1.5 grid grid-cols-4 gap-1.5" role="group" aria-label="Modelo">
              {MODELOS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={modelo === m.id}
                  onClick={() => setModelo(m.id)}
                  className={`min-h-11 rounded-xl border text-[14px] font-semibold ${modelo === m.id ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}
                >
                  {m.nombre}
                </button>
              ))}
            </div>

            {!clase && (
              <label className="mt-3 block">
                <span className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Ejercicio (opcional)</span>
                <input
                  value={ejercicio}
                  maxLength={120}
                  onChange={(e) => setEjercicio(e.target.value)}
                  placeholder="Práctica libre"
                  className="mt-1.5 min-h-11 w-full rounded-xl border border-white/10 bg-surface px-3 text-[16px] focus:border-accent focus:outline-none"
                />
              </label>
            )}

            <label className="mt-3 block">
              <span className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">1 · Tu prompt</span>
              <textarea
                value={prompt}
                rows={5}
                maxLength={40000}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Rol, contexto, tarea, formato y criterios de calidad."
                className="mt-1.5 w-full resize-y rounded-xl border border-white/10 bg-surface px-3 py-2 text-[16px] placeholder:text-muted/70 focus:border-accent focus:outline-none"
              />
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" disabled={!prompt.trim()} onClick={() => void copiar()} className="min-h-10 rounded-full border border-white/15 px-4 text-[14px] font-semibold disabled:opacity-40">
                Copiar prompt
              </button>
              {url && (
                <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center rounded-full border border-white/15 px-4 text-[14px] font-semibold">
                  Abrir {nombreModelo(modelo)} ↗
                </a>
              )}
            </div>

            <label className="mt-4 block">
              <span className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">2 · La respuesta del modelo</span>
              <textarea
                value={respuesta}
                rows={6}
                maxLength={40000}
                onChange={(e) => setRespuesta(e.target.value)}
                placeholder="Pega aquí lo que respondió."
                className="mt-1.5 w-full resize-y rounded-xl border border-white/10 bg-surface px-3 py-2 text-[16px] placeholder:text-muted/70 focus:border-accent focus:outline-none"
              />
            </label>

            <Rubrica valor={rubrica} cambiar={setRubrica} />

            <label className="mt-4 block">
              <span className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">3 · Qué cambiarías en el prompt</span>
              <textarea
                value={nota}
                rows={2}
                maxLength={4000}
                onChange={(e) => setNota(e.target.value)}
                className="mt-1.5 w-full resize-y rounded-xl border border-white/10 bg-surface px-3 py-2 text-[16px] focus:border-accent focus:outline-none"
              />
            </label>

            <button
              type="button"
              disabled={!prompt.trim() || guardando}
              onClick={() => void guardar()}
              className="mt-4 min-h-12 w-full rounded-2xl bg-accent font-semibold text-bg disabled:opacity-40"
            >
              {guardando ? 'Guardando…' : 'Guardar práctica'}
            </button>
            <p aria-live="polite" className="mt-2 text-[14px] text-muted">
              {aviso}
            </p>
            {error && (
              <p role="alert" className="mt-1 text-[14px] text-[var(--arc-p3)]">
                {error}
              </p>
            )}
          </section>

          {comparacion.length > 0 && (
            <section aria-label="Comparación por modelo" className="mt-5">
              <h2 className="font-display text-[20px] font-semibold">Comparación en este ejercicio</h2>
              <p className="mt-1 text-[13px] text-muted">Mejor total de cada modelo, solo con rúbricas completas. Es tu evaluación, no una medición del modelo.</p>
              <ul className="mt-2 grid gap-2">
                {comparacion.map(([m, t]) => (
                  <li key={m} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-surface p-3">
                    <span className="w-20 shrink-0 font-semibold">{nombreModelo(m)}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                      <span className="block h-full rounded-full bg-accent" style={{ width: `${(t / 18) * 100}%` }} />
                    </span>
                    <span className="w-14 shrink-0 text-right tabular-nums">{t}/18</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-label="Mis prácticas" className="mt-6">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-[20px] font-semibold">Mis prácticas</h2>
              {ejercicioInicial && (
                <button type="button" onClick={() => setFiltro(filtro === 'ejercicio' ? 'todas' : 'ejercicio')} className="text-[14px] text-accent">
                  {filtro === 'ejercicio' ? 'Ver todas' : 'Solo este ejercicio'}
                </button>
              )}
            </div>
            {!visibles.length && <p className="mt-2 text-[14px] text-muted">Todavía no hay prácticas aquí.</p>}
            <ul className="mt-2 grid gap-2">
              {visibles.map((p) => (
                <li key={p.id} className="rounded-2xl border border-white/10 bg-surface p-3">
                  <button type="button" aria-expanded={abierta === p.id} onClick={() => setAbierta(abierta === p.id ? null : p.id)} className="block w-full text-left">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold">{nombreModelo(p.modelo)}</span>
                      <span className="text-[13px] tabular-nums text-muted">{p.total === null ? 'Sin evaluar' : `${p.total}/18`}</span>
                    </span>
                    <span className="block text-[13px] text-muted">
                      {[p.clase_id, nombreEjercicio(p.ejercicio), fecha(p.creado)].filter(Boolean).join(' · ')}
                    </span>
                    <span className="mt-1 line-clamp-2 block text-[14px]">{p.prompt}</span>
                  </button>
                  {abierta === p.id && <Detalle p={p} recargar={cargar} />}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      <div className="h-24" aria-hidden="true" />
    </>
  );
}

function Detalle({ p, recargar }: { p: Practica; recargar: () => Promise<void> }) {
  const [rubrica, setRubrica] = useState<Partial<Record<Criterio, number>>>(p.rubrica ?? {});
  const [error, setError] = useState('');
  const cambiar = async (v: Partial<Record<Criterio, number>>) => {
    setRubrica(v);
    try {
      await api.request(`/api/private/ia-lab/${p.id}`, 'PATCH', { rubrica: limpia(v) });
      await recargar();
    } catch (e) {
      setError(mensajeDe(e));
    }
  };
  const borrar = async () => {
    if (!window.confirm('¿Borrar esta práctica? No se puede deshacer.')) return;
    try {
      await api.del(`/api/private/ia-lab/${p.id}`);
      await recargar();
    } catch (e) {
      setError(mensajeDe(e));
    }
  };
  return (
    <div className="mt-3 border-t border-white/10 pt-3">
      <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Prompt</p>
      <p className="mt-1 whitespace-pre-wrap text-[14px]">{p.prompt}</p>
      {p.respuesta && (
        <>
          <p className="mt-3 text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Respuesta</p>
          <p className="mt-1 max-h-80 overflow-auto whitespace-pre-wrap text-[14px]">{p.respuesta}</p>
        </>
      )}
      {p.nota && (
        <>
          <p className="mt-3 text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Qué cambiarías</p>
          <p className="mt-1 whitespace-pre-wrap text-[14px]">{p.nota}</p>
        </>
      )}
      <Rubrica valor={rubrica} cambiar={(v) => void cambiar(v)} />
      <button type="button" onClick={() => void borrar()} className="mt-3 min-h-10 rounded-full border border-white/15 px-4 text-[14px] text-[var(--arc-p3)]">
        Borrar práctica
      </button>
      {error && (
        <p role="alert" className="mt-2 text-[14px] text-[var(--arc-p3)]">
          {error}
        </p>
      )}
    </div>
  );
}
