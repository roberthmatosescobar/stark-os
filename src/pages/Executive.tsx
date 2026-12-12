// Centro de control, Ruta y Aula (0.13; dos programas desde 0.19).
// La Executive Academy (SEA) forma la comunicación del fundador; la STARK Academy (SAI), la estrategia con IA.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { Link } from '../lib/router';
import { horasMin } from '../lib/arc';
import {
  ESTADO_CLASE,
  PROGRAMAS,
  estadoDe,
  programaDe,
  type Programa,
  executiveApi,
  seccionar,
  type ClaseCompleta,
  type Resumen,
} from '../lib/executive';
import { CabeceraSeccion, ClaseMarkdown } from '../components/ClaseMarkdown';
import { BarraPomodoro, PantallaPomodoro, usePomodoro } from './ArcPomodoro';
import { pomodoroApi } from '../lib/arc';

const mensajeDe = (e: unknown) => (e instanceof ApiError ? e.message : 'No se pudo completar. Inténtalo de nuevo.');

function SinSesion({ p = PROGRAMAS.SEA }: { p?: Programa }) {
  return (
    <div className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
      <p>{p.id === 'SEA' ? 'La Executive Academy' : 'La STARK Academy'} es privada: entra con tu passkey para ver tus clases y tu avance.</p>
      <Link to="/perfil" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-accent px-4 font-semibold text-bg">
        Ir a Perfil
      </Link>
    </div>
  );
}

// ── Centro de control y Ruta ──────────────────────────────────────────────────
export const Executive = () => <CentroPrograma p={PROGRAMAS.SEA} />;
export const AcademiaIA = () => <CentroPrograma p={PROGRAMAS.SAI} />;

function CentroPrograma({ p }: { p: Programa }) {
  const SEMANA_1 = p.semana1;
  const [r, setR] = useState<Resumen | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [error, setError] = useState('');
  const cargar = useCallback(async () => {
    try {
      setR(await executiveApi.resumen());
      setEstado('ok');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setEstado('sin_sesion');
      else (setError(mensajeDe(e)), setEstado('error'));
    }
  }, []);
  useEffect(() => void cargar(), [cargar]);

  const actual = SEMANA_1.find((c) => !['completado', 'por_crear'].includes(estadoDe(c.id, r))) ?? SEMANA_1.find((c) => estadoDe(c.id, r) === 'por_crear');
  const siguiente = actual ? SEMANA_1[SEMANA_1.indexOf(actual) + 1] : undefined;
  const minutosTotales = Object.entries(r?.estudio ?? {}).reduce((a, [id, e]) => (id.startsWith(`${p.id}-`) ? a + e.minutos : a), 0);
  const minutosHoy = r?.hoy_por_programa?.[p.id] ?? 0;
  const importadaActual = actual && r?.clases.find((c) => c.id === actual.id);

  return (
    <>
      <header className="pb-2 pt-6">
        <Link to="/explorar" className="text-[14px] text-accent">
          ← Mi espacio
        </Link>
        <p className="mt-2 text-[12px] font-semibold uppercase tracking-[0.14em]" style={{ color: p.color }}>
          {p.nombre}
        </p>
        <h1 className="font-display text-[30px] font-bold leading-tight">{p.titulo}</h1>
        <p className="mt-1 text-[15px] text-muted">{p.descripcion}</p>
      </header>

      {estado === 'cargando' && <p className="mt-4 text-muted">Cargando…</p>}
      {estado === 'error' && (
        <p role="alert" className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          {error}
        </p>
      )}
      {estado === 'sin_sesion' && <SinSesion p={p} />}

      {estado === 'ok' && r && (
        <>
          {/* Centro de control */}
          <section aria-label="Centro de control" className="mt-3 rounded-2xl border border-white/10 bg-card/70 p-4" style={{ boxShadow: `inset 3px 0 0 ${p.color}` }}>
            <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Clase actual</p>
            {actual ? (
              <>
                <h2 className="mt-1 font-display text-[20px] font-semibold leading-snug">
                  {actual.id} · {importadaActual?.titulo ?? actual.titulo}
                </h2>
                <p className="mt-1 text-[14px]" style={{ color: ESTADO_CLASE[estadoDe(actual.id, r)].color }}>
                  {ESTADO_CLASE[estadoDe(actual.id, r)].texto}
                  {importadaActual && ` · v${importadaActual.version} · ${importadaActual.duracion} min`}
                </p>
                {importadaActual ? (
                  <Link to={`${p.base}/aula?clase=${actual.id}`} className="mt-3 flex min-h-12 items-center justify-center rounded-2xl bg-accent font-semibold text-bg">
                    {estadoDe(actual.id, r) === 'disponible' ? 'Empezar la clase →' : 'Continuar donde te quedaste →'}
                  </Link>
                ) : (
                  <p className="mt-2 text-[14px] text-muted">Todavía no llega. Aparecerá aquí sola en cuanto esté lista.</p>
                )}
                {siguiente && (
                  <p className="mt-3 text-[13px] text-muted">
                    Siguiente: {siguiente.id} · {siguiente.titulo}
                  </p>
                )}
              </>
            ) : (
              <p className="mt-1">Completaste la semana 1. 🎉</p>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-bg/50 p-3">
                <p className="text-[12px] text-muted">Estudio real hoy</p>
                <p className="font-display text-[20px] font-semibold">{horasMin(minutosHoy)}</p>
              </div>
              <div className="rounded-xl bg-bg/50 p-3">
                <p className="text-[12px] text-muted">Estudio real acumulado</p>
                <p className="font-display text-[20px] font-semibold">{horasMin(minutosTotales)}</p>
              </div>
            </div>
            <p className="mt-2 text-[12px] text-muted">
              Meta del programa: 180 min diarios, 7 días a la semana (21 h). Solo cuenta el tiempo registrado con ⏱️ Pomodoro dentro del Aula; el tiempo planificado no equivale al estudiado.
            </p>
          </section>

          <Link
            to={p.laboratorio.ruta}
            className="mt-3 flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-white/10 bg-surface px-4 py-3 hover:border-accent/50"
          >
            <span>
              <span className="block font-semibold">{p.laboratorio.titulo}</span>
              <span className="block text-[13px] text-muted">{p.laboratorio.descripcion}</span>
            </span>
            <span aria-hidden="true" className="text-accent">
              →
            </span>
          </Link>

          {/* Semana 1 */}
          <section className="mt-5" aria-label="Semana 1">
            <h2 className="font-display text-[20px] font-semibold">Semana 1 · Fundamentos</h2>
            <p className="mt-1 text-[13px] text-muted">{p.textoSemana1}</p>
            <ol className="mt-2 grid gap-2">
              {SEMANA_1.map((c) => {
                const e = estadoDe(c.id, r);
                const imp = r.clases.find((x) => x.id === c.id);
                const est = r.estudio[c.id];
                const contenido = (
                  <>
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-[13px] font-semibold tabular-nums text-muted">{c.id}</span>
                      <span className="text-[12px] font-semibold" style={{ color: ESTADO_CLASE[e].color }}>
                        {ESTADO_CLASE[e].texto}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[16px] font-medium leading-snug">{imp?.titulo ?? c.titulo}</span>
                    <span className="mt-0.5 block text-[12px] text-muted">
                      {[c.nota, imp && `v${imp.version}`, est && `⏱️ ${horasMin(est.minutos)} estudiados`].filter(Boolean).join(' · ')}
                    </span>
                  </>
                );
                return (
                  <li key={c.id}>
                    {imp ? (
                      <Link to={`${p.base}/aula?clase=${c.id}`} className="block rounded-2xl border border-white/10 bg-surface p-3 hover:border-accent/50" style={{ boxShadow: `inset 3px 0 0 ${ESTADO_CLASE[e].color}` }}>
                        {contenido}
                      </Link>
                    ) : (
                      <div className="rounded-2xl border border-dashed border-white/10 p-3 opacity-80">{contenido}</div>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>

          {/* Malla anual */}
          <section className="mt-6" aria-label="Malla anual">
            <h2 className="font-display text-[20px] font-semibold">{p.tituloMalla}</h2>
            <p className="mt-1 text-[13px] text-muted">{p.notaMalla}</p>
            <ol className="mt-2 grid gap-2">
              {p.malla.map((m) => (
                <li key={m.n} className="flex gap-3 rounded-2xl border border-white/10 bg-surface p-3">
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[14px] font-bold ${m.n === 1 ? 'bg-accent text-bg' : 'bg-white/10'}`}>{m.n}</span>
                  <span className="min-w-0">
                    {p.id === 'SAI' && <span className="block text-[12px] text-muted">{m.etiqueta}</span>}
                    <span className="block text-[15px] font-semibold leading-snug">{m.titulo}</span>
                    {m.detalle && <span className="block text-[13px] text-muted">{m.detalle}</span>}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <Sincronizacion r={r} recargar={() => void cargar()} />
        </>
      )}
      {p.id === 'SAI' && estado !== 'cargando' && (
        <Link to="/explorar/academia" className="mt-5 block text-[14px] text-accent">
          Ver la ruta anterior de 12 semanas y el diagnóstico →
        </Link>
      )}
    </>
  );
}

const fechaHora = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Las clases llegan solas desde el repositorio privado; aquí solo se ve el estado y se puede pedir una revisión inmediata. */
function Sincronizacion({ r, recargar }: { r: Resumen; recargar: () => void }) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const s = r.sync;
  async function ahora() {
    setOcupado(true);
    setError('');
    try {
      await executiveApi.sincronizar();
      recargar();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <section className="mt-6 rounded-2xl border border-white/10 bg-surface p-4" aria-label="Clases nuevas">
      <p className="font-semibold">🔄 Clases nuevas</p>
      {!r.sync_configurado ? (
        <p className="mt-1 text-[14px] text-muted">
          Falta la llave de lectura del repositorio privado. Cuando esté guardada, las clases nuevas aparecerán aquí solas.
        </p>
      ) : (
        <>
          <p className="mt-1 text-[14px] text-muted">
            Llegan solas desde tu repositorio privado: STARK OS lo revisa cada 30 minutos. No tienes que importar nada.
          </p>
          {s && (
            <p className="mt-2 text-[13px]">
              {s.estado === 'ok' ? '✓' : '⚠️'} Última revisión: {fechaHora.format(new Date(s.momento)).replace(/\./g, '')}
              {s.cargados.length > 0 && ` · llegaron ${s.cargados.join(', ')}`}
            </p>
          )}
          {s?.errores.map((e) => (
            <p key={e.archivo} className="mt-1 text-[13px] text-[var(--arc-p2)]">
              {e.archivo}: {e.motivo}
            </p>
          ))}
          <button type="button" disabled={ocupado} onClick={() => void ahora()} className="mt-3 min-h-11 w-full rounded-xl border border-white/15 font-semibold disabled:opacity-50">
            {ocupado ? 'Revisando…' : 'Revisar ahora'}
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-[var(--arc-p3)]">
          {error}
        </p>
      )}
      <p className="mt-2 text-[12px] text-muted">Las clases se guardan solo en tu base de datos privada; no se publican en GitHub. Que llegue una clase no marca ninguna actividad como hecha.</p>
    </section>
  );
}

// ── Aula ──────────────────────────────────────────────────────────────────────
export function Aula() {
  const id = new URLSearchParams(window.location.search).get('clase') ?? '';
  const [clase, setClase] = useState<ClaseCompleta | null>(null);
  const [progreso, setProgreso] = useState<Record<string, string>>({});
  const [notas, setNotas] = useState<Record<string, string>>({});
  const [estudio, setEstudio] = useState({ pomodoros: 0, minutos: 0 });
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [error, setError] = useState('');
  const [sec, setSec] = useState(0);
  const [pantalla, setPantalla] = useState(false);
  const [practicas, setPracticas] = useState<Record<string, number>>({});
  const pomodoro = usePomodoro();
  const p = programaDe(id);
  const arriba = useRef<HTMLDivElement>(null);

  const cargar = useCallback(async () => {
    try {
      const d = await executiveApi.clase(id);
      setClase(d.clase);
      setProgreso(d.progreso);
      setNotas(Object.fromEntries(d.notas.map((n) => [n.seccion, n.texto])));
      setEstudio(d.estudio);
      setEstado('ok');
      return d;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setEstado('sin_sesion');
      else (setError(mensajeDe(e)), setEstado('error'));
      return null;
    }
  }, [id]);
  // Prácticas de esta clase en su laboratorio, para los botones «Grabar» (voz) y «Practicar» (IA).
  useEffect(() => {
    if (p.id === 'SAI') {
      api
        .get<{ practicas: { ejercicio: string; clase_id: string | null }[] }>('/api/private/ia-lab')
        .then(({ practicas: lista }) => {
          const n: Record<string, number> = {};
          for (const g of lista) if (g.clase_id === id) n[g.ejercicio] = (n[g.ejercicio] ?? 0) + 1;
          setPracticas(n);
        })
        .catch(() => undefined);
      return;
    }
    api
      .get<{ grabaciones: { ejercicio: string; clase_id: string | null }[] }>('/api/private/voz')
      .then(({ grabaciones }) => {
        const n: Record<string, number> = {};
        for (const g of grabaciones) if (g.clase_id === id || g.ejercicio === 'linea_base') n[g.ejercicio] = (n[g.ejercicio] ?? 0) + 1;
        setPracticas(n);
      })
      .catch(() => undefined);
  }, [id, p.id]);
  useEffect(() => {
    void cargar().then((d) => {
      const s = Number(new URLSearchParams(window.location.search).get('s') ?? d?.progreso.seccion ?? 0);
      setSec(Number.isFinite(s) ? s : 0);
    });
  }, [cargar]);

  const secciones = useMemo(() => (clase ? seccionar(clase.markdown) : []), [clase]);
  const actual = secciones[Math.min(sec, Math.max(0, secciones.length - 1))];

  const marcar = useCallback(
    (clave: string, valor: string | null) => {
      setProgreso((p) => {
        const n = { ...p };
        if (valor === null) delete n[clave];
        else n[clave] = valor;
        return n;
      });
      executiveApi.progreso(id, clave, valor).catch((e) => setError(mensajeDe(e)));
    },
    [id],
  );
  const ir = (n: number) => {
    setSec(n);
    window.history.replaceState(null, '', `${p.base}/aula?clase=${id}&s=${n}`);
    marcar('seccion', String(n));
    arriba.current?.scrollIntoView({ block: 'start' });
  };

  async function estudiar() {
    try {
      pomodoro.aplicar(await pomodoroApi.iniciar({ tipo: 'enfoque', clase_id: id, titulo: `${id} · ${actual?.titulo ?? clase?.titulo}` }));
      setPantalla(true);
    } catch (e) {
      setError(mensajeDe(e));
    }
  }

  if (estado === 'cargando') return <p className="mt-6 text-muted">Cargando la clase…</p>;
  if (estado === 'sin_sesion') return <SinSesion p={p} />;
  if (estado === 'error' || !clase || !actual)
    return (
      <div className="mt-6">
        <Link to={p.base} className="text-[14px] text-accent">
          ← {p.id === 'SEA' ? 'Executive Academy' : 'STARK Academy'}
        </Link>
        <p role="alert" className="mt-3 rounded-2xl border border-white/10 bg-surface p-5">
          {error || 'No encontré esta clase.'}
        </p>
      </div>
    );

  const esEntregables = /^VI\.?\s+Entregables/i.test(actual.titulo) || /^Entregables/i.test(actual.titulo);
  const completada = progreso.estado === 'completado';
  const vistas = Math.max(sec, Number(progreso.seccion ?? 0));

  return (
    <>
      <div ref={arriba} className="scroll-mt-24" />
      <header className="pb-1 pt-5">
        <Link to={p.base} className="text-[14px] text-accent">
          ← {p.id === 'SEA' ? 'Executive Academy' : 'STARK Academy'}
        </Link>
        <p className="mt-2 text-[12px] font-semibold uppercase tracking-[0.12em]" style={{ color: p.color }}>
          {clase.id} · v{clase.version} · {clase.duracion} min{completada ? ' · ✓ Completada' : ''}
        </p>
        <h1 className="font-display text-[24px] font-bold leading-tight">{clase.titulo}</h1>
        <p className="mt-1 text-[13px] text-muted">
          ⏱️ Estudio real: {horasMin(estudio.minutos)} · {estudio.pomodoros} {estudio.pomodoros === 1 ? 'pomodoro' : 'pomodoros'}
        </p>
      </header>

      <div className="sticky top-[var(--alto-cabecera,calc(var(--safe-top)+64px))] z-10 -mx-4 bg-bg/90 px-4 py-2 backdrop-blur">
        <label className="block">
          <span className="sr-only">Sección de la clase</span>
          <select value={sec} onChange={(e) => ir(Number(e.target.value))} className="min-h-11 w-full rounded-xl border border-white/15 bg-surface px-3 text-[15px] font-semibold">
            {secciones.map((s) => (
              <option key={s.indice} value={s.indice}>
                {s.indice + 1}/{secciones.length} · {s.titulo}
              </option>
            ))}
          </select>
        </label>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
          <div className="h-full rounded-full" style={{ background: p.color, width: `${((vistas + 1) / secciones.length) * 100}%` }} />
        </div>
      </div>

      <article className="mt-3" aria-label={actual.titulo}>
        <CabeceraSeccion titulo={actual.titulo} franja={actual.franja} />
        {!pomodoro.activo && (
          <button type="button" onClick={() => void estudiar()} className="mt-3 min-h-11 rounded-full border border-white/15 px-4 text-[14px] font-semibold">
            ⏱️ Estudiar esta sección con Pomodoro
          </button>
        )}
        <ClaseMarkdown key={actual.indice} markdown={actual.markdown} entregables={esEntregables} ctx={{ claseId: id, seccion: actual.titulo, progreso, marcar, practicas }} />

        {esEntregables && (
          <div className="mt-5 rounded-2xl border border-white/10 bg-surface p-3">
            <p className="text-[14px] font-semibold">Estado de la clase</p>
            <p className="mt-1 text-[13px] text-muted">Márcala tú: completar la clase no equivale a dominar la habilidad.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {(['completado', 'en_revision', 'requiere_refuerzo'] as const).map((e) => (
                <button
                  key={e}
                  type="button"
                  aria-pressed={progreso.estado === e}
                  onClick={() => marcar('estado', progreso.estado === e ? null : e)}
                  className={`min-h-10 rounded-full border px-3.5 text-[14px] font-medium ${progreso.estado === e ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}
                >
                  {ESTADO_CLASE[e].texto}
                </button>
              ))}
            </div>
          </div>
        )}

        <Apuntes
          key={`n${actual.indice}`}
          inicial={notas[actual.titulo] ?? ''}
          guardar={async (t) => {
            await executiveApi.nota(id, actual.titulo, t);
            setNotas((n) => ({ ...n, [actual.titulo]: t }));
          }}
        />
      </article>

      <nav className="mt-6 grid grid-cols-2 gap-2" aria-label="Navegación de la clase">
        <button type="button" disabled={sec === 0} onClick={() => ir(sec - 1)} className="min-h-12 rounded-2xl border border-white/15 font-semibold disabled:opacity-30">
          ← Anterior
        </button>
        <button type="button" disabled={sec >= secciones.length - 1} onClick={() => ir(sec + 1)} className="min-h-12 rounded-2xl bg-accent font-semibold text-bg disabled:opacity-30">
          Siguiente →
        </button>
      </nav>
      {error && (
        <p role="alert" className="mt-3 text-[14px] text-[var(--arc-p3)]">
          {error}
        </p>
      )}
      <div className="h-24" aria-hidden="true" />

      {!pantalla && <BarraPomodoro uso={pomodoro} abrir={() => setPantalla(true)} />}
      {pantalla && <PantallaPomodoro uso={pomodoro} pendientes={[]} cerrar={() => (setPantalla(false), void cargar())} completarPendiente={() => {}} />}
    </>
  );
}

function Apuntes({ inicial, guardar }: { inicial: string; guardar: (t: string) => Promise<void> }) {
  const [texto, setTexto] = useState(inicial);
  const [estado, setEstado] = useState<'' | 'guardando' | 'guardado' | 'error'>('');
  const ultimo = useRef(inicial);
  useEffect(() => {
    if (texto === ultimo.current) return;
    const t = setTimeout(() => {
      setEstado('guardando');
      guardar(texto).then(
        () => ((ultimo.current = texto), setEstado('guardado')),
        () => setEstado('error'),
      );
    }, 900);
    return () => clearTimeout(t);
  }, [texto, guardar]);
  return (
    <section className="mt-6" aria-label="Mis apuntes">
      <label className="block">
        <span className="flex items-baseline justify-between">
          <span className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">📝 Mis apuntes de esta sección</span>
          <span className="text-[12px] text-muted" aria-live="polite">
            {estado === 'guardando' ? 'Guardando…' : estado === 'guardado' ? '✓ Guardado' : estado === 'error' ? 'No se pudo guardar' : ''}
          </span>
        </span>
        <textarea
          value={texto}
          rows={4}
          maxLength={20000}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Escribe con tus propias palabras: es parte de la recuperación activa."
          className="mt-1.5 w-full resize-y rounded-xl border border-white/10 bg-surface px-3 py-2 text-[16px] placeholder:text-muted/70 focus:border-accent focus:outline-none"
        />
      </label>
    </section>
  );
}
