// Pomodoro y Reportes de ARC (0.12): la pantalla del temporizador, la barra del bloque en curso y los reportes.
// El reloj vive en el servidor: aquí solo se dibuja la cuenta regresiva a partir de la hora de fin.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../lib/api';
import {
  TEMAS,
  diaLima,
  etiquetaDia,
  etiquetaLarga,
  horaLima,
  horasMin,
  pomodoroApi,
  sumarDias,
  type AjustesPomodoro,
  type EstadoPomodoro,
  type Pendiente,
  type Pomodoro,
  type Reporte,
} from '../lib/arc';

const mensajeDe = (e: unknown) => (e instanceof ApiError ? e.message : 'No se pudo completar. Inténtalo de nuevo.');
const boton = 'min-h-12 rounded-2xl px-4 text-[16px] font-semibold disabled:opacity-40';
const colorDe = (p: Pick<Pomodoro, 'tipo' | 'tema'> | null) => (p?.tipo === 'descanso' ? 'var(--arc-p1)' : p?.tema ? TEMAS[p.tema].color : 'var(--color-accent)');
const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

/** Estado del Pomodoro, con la diferencia entre el reloj del iPhone y el del servidor ya corregida. */
export function usePomodoro() {
  const [estado, setEstado] = useState<EstadoPomodoro | null>(null);
  const [desfase, setDesfase] = useState(0);
  const [terminado, setTerminado] = useState<Pomodoro | null>(null);
  const [ahora, setAhora] = useState(Date.now());
  const pedido = useRef(false);

  const aplicar = useCallback((e: EstadoPomodoro) => {
    setDesfase(Date.parse(e.ahora) - Date.now());
    setEstado((antes) => {
      // Si el bloque que corría ya no está, terminó: se ofrece el siguiente paso.
      if (antes?.activo && !e.activo && antes.activo.estado === 'en_curso' && Date.parse(antes.activo.fin_previsto) <= Date.parse(e.ahora) + 1500) setTerminado(antes.activo);
      return e;
    });
  }, []);
  const cargar = useCallback(async () => {
    try {
      aplicar(await pomodoroApi.estado());
    } catch {
      /* sin sesión o sin red: la pantalla de ARC ya lo indica */
    }
  }, [aplicar]);

  useEffect(() => {
    void cargar();
    const t = setInterval(() => setAhora(Date.now()), 250);
    const lento = setInterval(() => void cargar(), 30_000);
    const alVolver = () => document.visibilityState === 'visible' && void cargar();
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      clearInterval(t);
      clearInterval(lento);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [cargar]);

  const activo = estado?.activo ?? null;
  const restante = activo ? Date.parse(activo.fin_previsto) - (ahora + desfase) : 0;
  // Al llegar a cero, se pide el estado al servidor (que lo marca como completado).
  useEffect(() => {
    if (activo && restante <= 0 && !pedido.current) {
      pedido.current = true;
      void cargar().finally(() => (pedido.current = false));
    }
  }, [activo, restante, cargar]);

  return { estado, activo, restante, terminado, limpiarTerminado: () => setTerminado(null), aplicar, cargar };
}
export type UsoPomodoro = ReturnType<typeof usePomodoro>;

/** Barra fija del bloque en curso (o recién terminado): se toca para abrir la pantalla del Pomodoro. */
export function BarraPomodoro({ uso, abrir }: { uso: UsoPomodoro; abrir: () => void }) {
  const { activo, restante, terminado } = uso;
  if (!activo && !terminado) return null;
  const p = activo ?? terminado!;
  return (
    <button
      type="button"
      onClick={abrir}
      className="fixed bottom-[calc(var(--nav-height)+var(--safe-bottom)+24px)] left-4 right-[max(6rem,calc(50%-18rem+6rem))] z-30 mx-auto flex min-h-14 max-w-md items-center gap-3 rounded-2xl border border-white/15 bg-card/95 px-4 text-left shadow-xl backdrop-blur"
      style={{ boxShadow: `inset 4px 0 0 ${colorDe(p)}` }}
    >
      <span className="text-[22px]" aria-hidden="true">
        {p.tipo === 'enfoque' ? '⏱️' : '☕'}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[20px] font-semibold tabular-nums">{activo ? mmss(restante) : '¡Terminado!'}</span>
        <span className="block truncate text-[13px] text-muted">{p.tipo === 'descanso' ? 'Descanso' : (p.titulo ?? 'Enfoque libre')}</span>
      </span>
      <span className="text-[13px] font-semibold text-accent">Abrir</span>
    </button>
  );
}

/** Pantalla completa del Pomodoro: preparar, en curso y terminado. */
export function PantallaPomodoro({
  uso,
  pendientes,
  inicial,
  cerrar,
  completarPendiente,
}: {
  uso: UsoPomodoro;
  pendientes: Pendiente[];
  inicial?: Pendiente | null;
  cerrar: () => void;
  completarPendiente: (p: Pendiente) => void;
}) {
  const { estado, activo, restante, terminado, limpiarTerminado, aplicar } = uso;
  const [elegido, setElegido] = useState<string>(inicial?.id ?? '');
  const [libre, setLibre] = useState('');
  const [minutos, setMinutos] = useState<number | null>(null);
  const [ajustes, setAjustes] = useState(false);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const aj = estado?.ajustes;

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && cerrar();
    document.addEventListener('keydown', esc);
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', esc);
      document.body.style.overflow = antes;
    };
  }, [cerrar]);

  async function hacer(f: () => Promise<EstadoPomodoro>) {
    setOcupado(true);
    setError('');
    try {
      aplicar(await f());
      limpiarTerminado();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(false);
    }
  }
  const iniciarEnfoque = (avisoId: string | null, titulo?: string | null) =>
    hacer(() => pomodoroApi.iniciar({ tipo: 'enfoque', aviso_id: avisoId, titulo: titulo ?? null, minutos: minutos ?? undefined }));

  const p = activo ?? terminado;
  const color = colorDe(p ?? (elegido ? { tipo: 'enfoque', tema: pendientes.find((x) => x.id === elegido)?.tema ?? null } : null));
  const total = (activo?.minutos ?? 1) * 60_000;
  const fraccion = activo ? Math.min(1, Math.max(0, restante / total)) : terminado ? 0 : 1;
  const R = 108;
  const C = 2 * Math.PI * R;
  const pendienteDe = (id: string | null) => (id ? pendientes.find((x) => x.id === id) : undefined);
  const hoy = estado?.hoy;
  const largo = !!aj && !!hoy && hoy.pomodoros > 0 && hoy.pomodoros % aj.cada === 0;

  return (
    <div role="dialog" aria-modal="true" aria-label="Pomodoro" className="fixed inset-0 z-50 overflow-y-auto bg-bg">
      <div className="mx-auto flex min-h-full max-w-xl flex-col px-5 pb-[calc(var(--safe-bottom)+24px)] pt-[calc(var(--safe-top)+12px)]">
        <div className="flex items-center justify-between">
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="grid h-11 w-11 place-items-center rounded-full text-[20px] text-muted hover:bg-white/5">
            ⌄
          </button>
          <p className="font-display text-[17px] font-semibold">{p?.tipo === 'descanso' ? '☕ Descanso' : '⏱️ Pomodoro'}</p>
          <button type="button" onClick={() => setAjustes(!ajustes)} aria-expanded={ajustes} aria-label="Ajustes del Pomodoro" className="grid h-11 w-11 place-items-center rounded-full text-[20px] text-muted hover:bg-white/5">
            ⚙︎
          </button>
        </div>

        {ajustes && aj && <PanelAjustes aj={aj} guardar={(d) => void hacer(() => pomodoroApi.ajustes(d))} />}

        {/* Reloj */}
        <div className="relative mx-auto mt-6 grid h-[260px] w-[260px] place-items-center">
          <svg viewBox="0 0 260 260" className="absolute inset-0 -rotate-90" aria-hidden="true">
            <circle cx="130" cy="130" r={R} fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="10" />
            <circle cx="130" cy="130" r={R} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - fraccion)} style={{ transition: 'stroke-dashoffset 0.3s linear' }} />
          </svg>
          <div className="text-center" aria-live="off">
            <p className="font-display text-[56px] font-bold leading-none tabular-nums">{activo ? mmss(restante) : terminado ? '00:00' : `${String(minutos ?? aj?.enfoque ?? 25).padStart(2, '0')}:00`}</p>
            <p className="mt-2 text-[14px] text-muted">
              {activo ? `Termina a las ${horaLima(activo.fin_previsto)}` : terminado ? '¡Terminado!' : 'Listo para empezar'}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {activo ? `Quedan ${Math.ceil(restante / 60_000)} minutos` : terminado ? 'Bloque terminado' : ''}
        </p>

        {p && (
          <div className="mt-6 text-center">
            <p className="text-[19px] font-semibold">{p.tipo === 'descanso' ? 'Respira, estírate, toma agua.' : (p.titulo ?? 'Enfoque libre')}</p>
            {p.tema && p.tipo === 'enfoque' && (
              <p className="mt-1 text-[14px] font-medium" style={{ color: TEMAS[p.tema].color }}>
                {TEMAS[p.tema].icono} {TEMAS[p.tema].nombre}
              </p>
            )}
          </div>
        )}
        {hoy && (
          <p className="mt-3 text-center text-[14px] text-muted">
            Hoy: ⏱️ {hoy.pomodoros} · 🕒 {horasMin(hoy.minutos)} de enfoque
          </p>
        )}

        <div className="mt-auto pt-8">
          {error && (
            <p role="alert" className="mb-3 text-center text-[14px] text-[var(--arc-p3)]">
              {error}
            </p>
          )}

          {activo && (
            <div className="grid grid-cols-2 gap-3">
              <button type="button" disabled={ocupado} onClick={() => void hacer(() => pomodoroApi.terminar('registrar'))} className={`${boton} border border-white/15`}>
                ⏹ Terminar ya
              </button>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => window.confirm('¿Descartar este bloque? Ese tiempo no contará en tus reportes.') && void hacer(() => pomodoroApi.terminar('descartar'))}
                className={`${boton} text-[var(--arc-p3)]`}
              >
                ✕ Descartar
              </button>
              <p className="col-span-2 text-center text-[13px] text-muted">Puedes cerrar la app: te aviso por Telegram cuando termine.</p>
            </div>
          )}

          {!activo && terminado && (
            <div className="grid gap-3">
              {terminado.tipo === 'enfoque' ? (
                <>
                  <button type="button" disabled={ocupado} onClick={() => void hacer(() => pomodoroApi.iniciar({ tipo: 'descanso', aviso_id: terminado.aviso_id }))} className={`${boton} bg-[var(--arc-p1)] text-bg`}>
                    ☕ Descanso {largo ? aj?.descanso_largo : aj?.descanso_corto} min{largo ? ' (largo)' : ''}
                  </button>
                  <button type="button" disabled={ocupado} onClick={() => void iniciarEnfoque(terminado.aviso_id, terminado.titulo)} className={`${boton} border border-white/15`}>
                    ⏱️ Otro Pomodoro
                  </button>
                  {pendienteDe(terminado.aviso_id) && (
                    <button
                      type="button"
                      onClick={() => {
                        completarPendiente(pendienteDe(terminado.aviso_id)!);
                        limpiarTerminado();
                        cerrar();
                      }}
                      className={`${boton} text-accent`}
                    >
                      ✓ Terminé este pendiente
                    </button>
                  )}
                </>
              ) : (
                <button type="button" disabled={ocupado} onClick={() => void iniciarEnfoque(terminado.aviso_id, terminado.titulo)} className={`${boton} bg-accent text-bg`}>
                  ⏱️ Seguir con otro Pomodoro
                </button>
              )}
              <button type="button" onClick={() => (limpiarTerminado(), cerrar())} className={`${boton} text-muted`}>
                Cerrar
              </button>
            </div>
          )}

          {!activo && !terminado && (
            <div className="grid gap-3">
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">¿En qué te vas a enfocar?</span>
                <select value={elegido} onChange={(e) => setElegido(e.target.value)} className="min-h-12 w-full rounded-2xl border border-white/15 bg-surface px-3 text-[16px]">
                  <option value="">Enfoque libre (sin pendiente)</option>
                  {pendientes.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.tema ? `${TEMAS[x.tema].icono} ` : ''}
                      {x.titulo}
                      {x.pomodoros ? ` · ⏱️ ${x.pomodoros_hechos}/${x.pomodoros}` : ''}
                    </option>
                  ))}
                </select>
              </label>
              {!elegido && (
                <label className="block">
                  <span className="sr-only">Nombre del enfoque libre</span>
                  <input value={libre} maxLength={200} onChange={(e) => setLibre(e.target.value)} placeholder="Opcional: por ejemplo «Leer SEA-001»" className="min-h-12 w-full rounded-2xl border border-white/15 bg-surface px-3 text-[16px] placeholder:text-muted/70" />
                </label>
              )}
              <div className="flex flex-wrap justify-center gap-2" role="group" aria-label="Duración">
                {[...new Set([aj?.enfoque ?? 25, 15, 25, 50])].sort((a, b) => a - b).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={(minutos ?? aj?.enfoque ?? 25) === m}
                    onClick={() => setMinutos(m)}
                    className={`min-h-10 rounded-full border px-4 text-[14px] font-medium ${(minutos ?? aj?.enfoque ?? 25) === m ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}
                  >
                    {m} min
                  </button>
                ))}
              </div>
              <button type="button" disabled={ocupado} onClick={() => void iniciarEnfoque(elegido || null, elegido ? null : libre)} className={`${boton} mt-1 bg-accent text-bg`}>
                ▶ Iniciar Pomodoro
              </button>
              <button type="button" disabled={ocupado} onClick={() => void hacer(() => pomodoroApi.iniciar({ tipo: 'descanso' }))} className={`${boton} text-muted`}>
                ☕ Solo un descanso ({aj?.descanso_corto ?? 5} min)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function PanelAjustes({ aj, guardar }: { aj: AjustesPomodoro; guardar: (d: Partial<AjustesPomodoro>) => void }) {
  const [v, setV] = useState({ ...aj, meta_horas: aj.meta_semanal / 60 });
  const campo = (k: keyof typeof v, etiqueta: string, min: number, max: number, paso = 1, unidad = 'min') => (
    <label className="flex items-center justify-between gap-3 border-b border-white/5 py-2">
      <span className="text-[15px]">{etiqueta}</span>
      <span className="flex items-center gap-2">
        <input
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={paso}
          value={v[k]}
          onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })}
          className="min-h-10 w-20 rounded-xl border border-white/15 bg-bg px-2 text-right text-[16px]"
        />
        <span className="w-8 text-[13px] text-muted">{unidad}</span>
      </span>
    </label>
  );
  return (
    <div className="mt-3 rounded-2xl border border-white/10 bg-surface p-4">
      <p className="mb-1 font-semibold">Ajustes del Pomodoro</p>
      {campo('enfoque', 'Enfoque', 5, 120)}
      {campo('descanso_corto', 'Descanso corto', 1, 30)}
      {campo('descanso_largo', 'Descanso largo', 5, 60)}
      {campo('cada', 'Descanso largo cada', 2, 8, 1, '⏱️')}
      {campo('meta_horas', 'Meta semanal de enfoque', 0, 100, 0.5, 'h')}
      <button
        type="button"
        onClick={() => guardar({ enfoque: v.enfoque, descanso_corto: v.descanso_corto, descanso_largo: v.descanso_largo, cada: v.cada, meta_semanal: Math.round(v.meta_horas * 60) })}
        className="mt-3 min-h-11 w-full rounded-xl bg-accent font-semibold text-bg"
      >
        Guardar ajustes
      </button>
    </div>
  );
}

// ── Reportes ──────────────────────────────────────────────────────────────────
type Periodo = 'dia' | 'semana' | 'mes';
const lunesDe = (dia: string) => sumarDias(dia, -((new Date(`${dia}T12:00:00Z`).getUTCDay() + 6) % 7));
const finDeMes = (dia: string) => {
  const [y, m] = dia.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
const fmtMes = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', month: 'long', year: 'numeric' });

function rango(periodo: Periodo, ancla: string): [string, string] {
  if (periodo === 'dia') return [ancla, ancla];
  if (periodo === 'semana') return [lunesDe(ancla), sumarDias(lunesDe(ancla), 6)];
  return [`${ancla.slice(0, 7)}-01`, finDeMes(ancla)];
}
function moverAncla(periodo: Periodo, ancla: string, n: number) {
  if (periodo === 'dia') return sumarDias(ancla, n);
  if (periodo === 'semana') return sumarDias(ancla, 7 * n);
  const [y, m] = ancla.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
}

function Variacion({ actual, anterior }: { actual: number; anterior: number }) {
  if (!anterior && !actual) return null;
  if (!anterior) return <span className="text-[12px] text-muted">sin datos del período anterior</span>;
  const pct = Math.round(((actual - anterior) / anterior) * 100);
  return (
    <span className={`text-[12px] font-semibold ${pct >= 0 ? 'text-[var(--arc-p1)]' : 'text-[var(--arc-p3)]'}`}>
      {pct >= 0 ? '▲' : '▼'} {Math.abs(pct)} % vs. período anterior
    </span>
  );
}

function Tarjeta({ titulo, valor, pie }: { titulo: string; valor: string; pie?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-surface p-3">
      <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-muted">{titulo}</p>
      <p className="mt-1 font-display text-[24px] font-bold leading-tight">{valor}</p>
      {pie && <div className="mt-1">{pie}</div>}
    </div>
  );
}

export function Reportes({ volver }: { volver: () => void }) {
  const hoy = diaLima(Date.now());
  const [periodo, setPeriodo] = useState<Periodo>('semana');
  const [ancla, setAncla] = useState(hoy);
  const [datos, setDatos] = useState<Reporte | null>(null);
  const [error, setError] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [desde, hasta] = rango(periodo, ancla);

  useEffect(() => {
    let vivo = true;
    setError('');
    pomodoroApi.reporte(desde, hasta).then(
      (d) => vivo && (setDatos(d), setSel(null)),
      (e) => vivo && setError(mensajeDe(e)),
    );
    return () => {
      vivo = false;
    };
  }, [desde, hasta]);

  const titulo =
    periodo === 'dia'
      ? `${etiquetaLarga(desde)}${desde === hoy ? ' · Hoy' : ''}`
      : periodo === 'semana'
        ? `${etiquetaDia(desde)} – ${etiquetaDia(hasta)}`
        : fmtMes.format(new Date(`${desde}T12:00:00Z`)).replace(' de ', ' ').replace(/^./, (c) => c.toUpperCase());
  const max = useMemo(() => Math.max(30, ...(datos?.dias.map((d) => d.minutos) ?? [0])), [datos]);
  const diaSel = datos?.dias.find((d) => d.dia === sel);
  const totalTemas = datos?.temas.reduce((a, t) => a + t.minutos, 0) ?? 0;

  return (
    <>
      <div className="mt-3 flex items-center justify-between">
        <button type="button" onClick={volver} className="min-h-11 text-[15px] font-semibold text-accent">
          ← Volver a la lista
        </button>
        <h2 className="font-display text-[22px] font-semibold">📊 Reportes</h2>
      </div>

      <div role="tablist" aria-label="Período" className="mt-3 grid grid-cols-3 gap-1 rounded-2xl border border-white/10 bg-surface p-1">
        {(['dia', 'semana', 'mes'] as Periodo[]).map((p) => (
          <button key={p} role="tab" type="button" aria-selected={periodo === p} onClick={() => (setPeriodo(p), setAncla(hoy))} className={`min-h-10 rounded-xl text-[14px] font-semibold ${periodo === p ? 'bg-accent text-bg' : 'text-ink/85'}`}>
            {p === 'dia' ? 'Día' : p === 'semana' ? 'Semana' : 'Mes'}
          </button>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between">
        <button type="button" onClick={() => setAncla(moverAncla(periodo, ancla, -1))} aria-label="Período anterior" className="grid h-11 w-11 place-items-center rounded-full text-[22px] text-accent hover:bg-white/5">
          ‹
        </button>
        <p className="font-display text-[17px] font-semibold" aria-live="polite">
          {titulo}
        </p>
        <button
          type="button"
          disabled={hasta >= hoy}
          onClick={() => setAncla(moverAncla(periodo, ancla, 1))}
          aria-label="Período siguiente"
          className="grid h-11 w-11 place-items-center rounded-full text-[22px] text-accent hover:bg-white/5 disabled:opacity-30"
        >
          ›
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-[var(--arc-p3)]">
          {error}
        </p>
      )}
      {!datos && !error && <p className="mt-4 text-muted">Cargando…</p>}

      {datos && (
        <>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div className="col-span-2">
              <Tarjeta titulo="Tiempo de enfoque" valor={horasMin(datos.total.minutos)} pie={<Variacion actual={datos.total.minutos} anterior={datos.anterior.minutos} />} />
            </div>
            <Tarjeta titulo="⏱️ Pomodoros" valor={String(datos.total.pomodoros)} pie={<Variacion actual={datos.total.pomodoros} anterior={datos.anterior.pomodoros} />} />
            <Tarjeta titulo="✓ Completados" valor={String(datos.total.completados)} pie={<Variacion actual={datos.total.completados} anterior={datos.anterior.completados} />} />
          </div>

          {periodo === 'semana' && datos.meta_semanal > 0 && (
            <div className="mt-3 rounded-2xl border border-white/10 bg-surface p-3">
              <div className="flex items-baseline justify-between">
                <p className="text-[14px] font-semibold">🎯 Meta semanal</p>
                <p className="text-[14px] text-muted">
                  {horasMin(datos.total.minutos)} de {horasMin(datos.meta_semanal)}
                </p>
              </div>
              <div
                className="mt-2 h-3 overflow-hidden rounded-full bg-white/10"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={datos.meta_semanal}
                aria-valuenow={Math.min(datos.total.minutos, datos.meta_semanal)}
                aria-label="Avance de la meta semanal"
              >
                <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (datos.total.minutos / datos.meta_semanal) * 100)}%` }} />
              </div>
              <p className="mt-1.5 text-[13px] text-muted">
                {datos.total.minutos >= datos.meta_semanal
                  ? '¡Meta cumplida! 🎉'
                  : `Te faltan ${horasMin(datos.meta_semanal - datos.total.minutos)} para cumplirla.`}
              </p>
            </div>
          )}

          {periodo !== 'dia' && (
            <section className="mt-4 rounded-2xl border border-white/10 bg-surface p-3" aria-label="Enfoque por día">
              <div className="flex items-baseline justify-between">
                <h3 className="text-[15px] font-semibold">Enfoque por día</h3>
                <p className="text-[13px] text-muted" aria-live="polite">
                  {diaSel ? `${etiquetaDia(diaSel.dia)}: ${horasMin(diaSel.minutos)} · ⏱️ ${diaSel.pomodoros}` : 'Toca una barra'}
                </p>
              </div>
              <div className="relative mt-3 h-40">
                <div className="absolute inset-x-0 top-0 border-t border-dashed border-white/10" aria-hidden="true" />
                <span className="absolute right-0 top-0 -translate-y-full text-[11px] text-muted" aria-hidden="true">
                  {horasMin(max)}
                </span>
                <div className="absolute inset-0 flex items-end gap-[2px]">
                  {datos.dias.map((d) => (
                    <button
                      key={d.dia}
                      type="button"
                      onClick={() => setSel(sel === d.dia ? null : d.dia)}
                      aria-label={`${etiquetaLarga(d.dia)}: ${horasMin(d.minutos)} de enfoque, ${d.pomodoros} pomodoros`}
                      aria-pressed={sel === d.dia}
                      className="flex h-full min-w-0 flex-1 items-end"
                    >
                      <span
                        className="block w-full rounded-t-[4px]"
                        style={{
                          height: d.minutos ? `${Math.max(3, (d.minutos / max) * 100)}%` : '2px',
                          background: d.minutos ? (sel === d.dia ? 'var(--color-ink)' : 'var(--color-accent)') : 'rgb(255 255 255 / 0.12)',
                        }}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-1 flex gap-[2px] text-center text-[11px] text-muted" aria-hidden="true">
                {datos.dias.map((d, i) => (
                  <span key={d.dia} className="min-w-0 flex-1 truncate">
                    {periodo === 'semana' ? etiquetaDia(d.dia).split(' ')[0].replace(',', '') : i % 5 === 0 || i === datos.dias.length - 1 ? Number(d.dia.slice(8)) : ''}
                  </span>
                ))}
              </div>
              <details className="mt-3">
                <summary className="cursor-pointer text-[13px] text-accent">Ver como tabla</summary>
                <table className="mt-2 w-full text-[13px]">
                  <thead className="text-left text-muted">
                    <tr>
                      <th className="py-1 font-medium">Día</th>
                      <th className="py-1 text-right font-medium">Enfoque</th>
                      <th className="py-1 text-right font-medium">⏱️</th>
                      <th className="py-1 text-right font-medium">✓</th>
                    </tr>
                  </thead>
                  <tbody>
                    {datos.dias.map((d) => (
                      <tr key={d.dia} className="border-t border-white/5">
                        <td className="py-1">{etiquetaDia(d.dia)}</td>
                        <td className="py-1 text-right tabular-nums">{horasMin(d.minutos)}</td>
                        <td className="py-1 text-right tabular-nums">{d.pomodoros}</td>
                        <td className="py-1 text-right tabular-nums">{d.completados}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </section>
          )}

          <section className="mt-4 rounded-2xl border border-white/10 bg-surface p-3" aria-label="Enfoque por área">
            <h3 className="text-[15px] font-semibold">Por área</h3>
            {datos.temas.length ? (
              <ul className="mt-2 grid gap-3">
                {datos.temas.map((t) => {
                  const info = t.tema ? TEMAS[t.tema] : null;
                  const pct = totalTemas ? Math.round((t.minutos / totalTemas) * 100) : 0;
                  return (
                    <li key={t.tema ?? 'sin'}>
                      <div className="flex items-baseline justify-between gap-2 text-[14px]">
                        <span>
                          {info ? `${info.icono} ${info.nombre}` : '• Sin área'}
                        </span>
                        <span className="shrink-0 tabular-nums text-muted">
                          {horasMin(t.minutos)} · {pct} %
                        </span>
                      </div>
                      <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: info?.color ?? 'var(--color-muted)' }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-2 text-[14px] text-muted">Sin pomodoros en este período. Inicia uno desde ⏱️.</p>
            )}
          </section>

          {datos.pendientes.length > 0 && (
            <section className="mt-4 rounded-2xl border border-white/10 bg-surface p-3" aria-label="Dónde se fue tu tiempo">
              <h3 className="text-[15px] font-semibold">Dónde se fue tu tiempo</h3>
              <ol className="mt-2">
                {datos.pendientes.map((p, i) => (
                  <li key={`${p.aviso_id ?? p.titulo}-${i}`} className="flex items-center gap-3 border-t border-white/5 py-2 first:border-t-0" style={{ boxShadow: p.tema ? `inset 3px 0 0 ${TEMAS[p.tema].color}` : undefined }}>
                    <span className="w-6 pl-2 text-[13px] text-muted">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-[15px]">{p.titulo}</span>
                    <span className="shrink-0 text-[13px] tabular-nums text-muted">
                      {horasMin(p.minutos)} · ⏱️ {p.pomodoros}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}
          <div className="h-24" aria-hidden="true" />
        </>
      )}
    </>
  );
}

