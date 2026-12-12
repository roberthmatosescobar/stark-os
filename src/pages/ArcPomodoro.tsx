// Pomodoro y Reportes de ARC (0.12): la pantalla del temporizador, la barra del bloque en curso y los reportes.
// El reloj vive en el servidor: aquí solo se dibuja la cuenta regresiva a partir de la hora de fin.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiError, api } from '../lib/api';
import {
  LISTA_TEMAS,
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
  type Tema,
} from '../lib/arc';

const mensajeDe = (e: unknown) => (e instanceof ApiError ? e.message : 'No se pudo completar. Inténtalo de nuevo.');
const boton = 'min-h-12 rounded-2xl px-4 text-[16px] font-semibold disabled:opacity-40';
const colorDe = (p: Pick<Pomodoro, 'tipo' | 'tema'> | null) => (p?.tipo === 'descanso' ? 'var(--arc-p1)' : '#ff5a3c');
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
  // En pausa, el reloj se congela en el momento de la pausa.
  const restante = activo ? Date.parse(activo.fin_previsto) - (activo.pausado ? Date.parse(activo.pausado) : ahora + desfase) : 0;
  // Al llegar a cero, se pide el estado al servidor (que lo marca como completado).
  useEffect(() => {
    if (activo && !activo.pausado && restante <= 0 && !pedido.current) {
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
        <span className="block font-display text-[20px] font-semibold tabular-nums">{activo ? `${activo.pausado ? '⏸ ' : ''}${mmss(restante)}` : '¡Terminado!'}</span>
        <span className="block truncate text-[13px] text-muted">{p.tipo === 'descanso' ? 'Descanso' : (p.titulo ?? 'Enfoque libre')}</span>
      </span>
      <span className="text-[13px] font-semibold text-accent">Abrir</span>
    </button>
  );
}

/** Pantalla completa del Pomodoro: preparar, en curso (con pausa), terminado y reloj a pantalla completa. */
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
  const [serie, setSerie] = useState(1);
  const [ajustes, setAjustes] = useState(false);
  const [completa, setCompleta] = useState(false);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const aj = estado?.ajustes;

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !completa && cerrar();
    document.addEventListener('keydown', esc);
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', esc);
      document.body.style.overflow = antes;
    };
  }, [cerrar, completa]);

  async function hacer(f: () => Promise<EstadoPomodoro>) {
    setOcupado(true);
    setError('');
    try {
      aplicar(await f());
      limpiarTerminado();
      return true;
    } catch (e) {
      setError(mensajeDe(e));
      return false;
    } finally {
      setOcupado(false);
    }
  }
  const duracion = minutos ?? aj?.enfoque ?? 25;
  const iniciarEnfoque = (avisoId: string | null, titulo?: string | null, n = serie) =>
    hacer(() => pomodoroApi.iniciar({ tipo: 'enfoque', aviso_id: avisoId, titulo: titulo ?? null, minutos: duracion, serie: n }));
  const pausar = () => hacer(() => pomodoroApi.pausar());
  const continuar = () => hacer(() => pomodoroApi.reanudar());
  const detener = () => hacer(() => pomodoroApi.terminar('registrar'));

  const p = activo ?? terminado;
  const pausado = !!activo?.pausado;
  const elegidoP = pendientes.find((x) => x.id === elegido);
  const color = p?.tipo === 'descanso' ? 'var(--arc-p1)' : '#ff5a3c';
  const total = (activo?.minutos ?? duracion) * 60_000;
  // El arco da una vuelta completa por minuto (como un segundero); en pausa queda quieto.
  const transcurrido = activo ? Math.max(0, total - restante) : 0;
  const avance = activo ? (transcurrido % 60_000) / 60_000 : terminado ? 1 : 0;
  const pendienteDe = (id: string | null) => (id ? pendientes.find((x) => x.id === id) : undefined);
  const hoy = estado?.hoy;
  const largo = !!aj && !!hoy && hoy.pomodoros > 0 && hoy.pomodoros % aj.cada === 0;
  const tituloBloque = p ? (p.tipo === 'descanso' ? 'Descanso' : (p.titulo ?? 'Enfoque libre')) : (elegidoP?.titulo ?? (libre || 'Enfoque libre'));

  return (
    <div role="dialog" aria-modal="true" aria-label="Pomodoro" className="fixed inset-0 z-50 overflow-y-auto overflow-x-hidden bg-bg">
      <div className="mx-auto flex min-h-full w-full min-w-0 max-w-xl flex-col px-5 pb-[calc(var(--safe-bottom)+24px)] pt-[calc(var(--safe-top)+12px)]">
        <div className="flex items-center justify-between">
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="grid h-11 w-11 place-items-center rounded-full text-[20px] text-muted hover:bg-white/5">
            ⌄
          </button>
          <p className="font-display text-[17px] font-semibold">{p?.tipo === 'descanso' ? '☕ Descanso' : '⏱️ Pomodoro'}</p>
          <button type="button" onClick={() => setAjustes(!ajustes)} aria-expanded={ajustes} aria-label="Ajustes del Pomodoro" className="grid h-11 w-11 place-items-center rounded-full text-[20px] text-muted hover:bg-white/5">
            ⚙︎
          </button>
        </div>

        {ajustes && aj && <PanelAjustes aj={aj} aplicar={aplicar} cerrar={() => setAjustes(false)} />}

        {(p || elegidoP) && (
          <div className="mt-3 rounded-2xl border border-white/10 bg-surface/70 px-4 py-3 text-center">
            <p className="text-[17px] font-semibold leading-snug">{tituloBloque}</p>
            {(p?.tema ?? elegidoP?.tema) && p?.tipo !== 'descanso' && (
              <p className="mt-0.5 text-[13px] font-medium" style={{ color: TEMAS[(p?.tema ?? elegidoP?.tema)!].color }}>
                {TEMAS[(p?.tema ?? elegidoP?.tema)!].icono} {TEMAS[(p?.tema ?? elegidoP?.tema)!].nombre}
              </p>
            )}
            {p?.serie_total && (
              <p className="mt-0.5 text-[13px] text-muted">
                {p.tipo === 'descanso' ? `Después sigue el pomodoro ${(p.serie_n ?? 0) + 1} de ${p.serie_total}` : `Pomodoro ${p.serie_n} de ${p.serie_total}`}
              </p>
            )}
          </div>
        )}

        <ArcoReloj avance={avance} color={color} activo={!!activo}>
          <p className="font-display text-[60px] font-light leading-none tabular-nums tracking-tight">{activo ? mmss(restante) : terminado ? '00:00' : `${String(duracion).padStart(2, '0')}:00`}</p>
          <p className="mt-2 text-[14px] text-muted">
            {activo ? (pausado ? '⏸ En pausa' : `Termina a las ${horaLima(activo.fin_previsto)}`) : terminado ? '¡Terminado!' : 'Listo para empezar'}
          </p>
        </ArcoReloj>
        <p className="sr-only" aria-live="polite">
          {activo ? (pausado ? 'En pausa' : `Quedan ${Math.ceil(restante / 60_000)} minutos`) : terminado ? 'Bloque terminado' : ''}
        </p>
        {hoy && (
          <p className="mt-2 text-center text-[14px] text-muted">
            Hoy: ⏱️ {hoy.pomodoros} · 🕒 {horasMin(hoy.minutos)} de enfoque
          </p>
        )}

        <div className="mt-auto pt-6">
          {error && (
            <p role="alert" className="mb-3 text-center text-[14px] text-[var(--arc-p3)]">
              {error}
            </p>
          )}

          {activo && (
            <div className="grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                {pausado ? (
                  <>
                    <button type="button" disabled={ocupado} onClick={() => void continuar()} className={`${boton} bg-ink text-bg`}>
                      ▶ Continuar
                    </button>
                    <button type="button" disabled={ocupado} onClick={() => void detener()} className={`${boton} border border-white/25`}>
                      ⏹ Detener
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" disabled={ocupado} onClick={() => void pausar()} className={`${boton} border border-white/25`}>
                      ⏸ Pausa
                    </button>
                    <button type="button" disabled={ocupado} onClick={() => void detener()} className={`${boton} border border-white/25`}>
                      ⏹ Terminar ya
                    </button>
                  </>
                )}
              </div>
              <button type="button" onClick={() => setCompleta(true)} className={`${boton} bg-white/10`}>
                ⛶ Pantalla completa
              </button>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => window.confirm('¿Descartar este bloque? Ese tiempo no contará en tus reportes.') && void hacer(() => pomodoroApi.terminar('descartar'))}
                className="min-h-10 text-[14px] text-[var(--arc-p3)]"
              >
                Descartar este bloque
              </button>
              <p className="text-center text-[12px] text-muted">
                {pausado ? 'El reloj está detenido: el tiempo en pausa no cuenta.' : 'Puedes cerrar la app: te aviso por Telegram cuando termine. «Terminar ya» y «Detener» guardan el tiempo real.'}
              </p>
            </div>
          )}

          {!activo && terminado && (
            <div className="grid gap-3">
              {terminado.tipo === 'enfoque' ? (
                <>
                  <button type="button" disabled={ocupado} onClick={() => void hacer(() => pomodoroApi.iniciar({ tipo: 'descanso', aviso_id: terminado.aviso_id }))} className={`${boton} bg-[var(--arc-p1)] text-bg`}>
                    ☕ Descanso {largo ? aj?.descanso_largo : aj?.descanso_corto} min{largo ? ' (largo)' : ''}
                  </button>
                  <button type="button" disabled={ocupado} onClick={() => void iniciarEnfoque(terminado.aviso_id, terminado.titulo, 1)} className={`${boton} border border-white/15`}>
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
                <button type="button" disabled={ocupado} onClick={() => void iniciarEnfoque(terminado.aviso_id, terminado.titulo, 1)} className={`${boton} bg-accent text-bg`}>
                  ⏱️ Seguir con otro Pomodoro
                </button>
              )}
              <button type="button" onClick={() => (limpiarTerminado(), cerrar())} className={`${boton} text-muted`}>
                Cerrar
              </button>
            </div>
          )}

          {!activo && !terminado && (
            <div className="grid min-w-0 gap-4 [&>*]:min-w-0">
              <ElegirTarea pendientes={pendientes} elegido={elegido} setElegido={setElegido} libre={libre} setLibre={setLibre} />
              <ElegirDuracion valor={duracion} base={aj?.enfoque ?? 25} cambiar={setMinutos} />
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-surface px-3 py-2">
                <div>
                  <p className="text-[15px] font-semibold">Pomodoros seguidos</p>
                  <p className="text-[12px] text-muted">
                    {serie > 1 ? `${serie} × ${duracion} min con descansos · termina aprox. a las ${finSerie(serie, duracion, aj)}` : 'Uno solo'}
                  </p>
                </div>
                <div className="flex items-center" role="group" aria-label="Cantidad de pomodoros">
                  <button type="button" onClick={() => setSerie(Math.max(1, serie - 1))} aria-label="Uno menos" className="grid h-11 w-11 place-items-center rounded-full text-[22px]">
                    −
                  </button>
                  <span className="w-7 text-center text-[18px] font-semibold tabular-nums">{serie}</span>
                  <button type="button" onClick={() => setSerie(Math.min(12, serie + 1))} aria-label="Uno más" className="grid h-11 w-11 place-items-center rounded-full text-[22px]">
                    +
                  </button>
                </div>
              </div>
              <button type="button" disabled={ocupado} onClick={() => void iniciarEnfoque(elegido || null, elegido ? null : libre)} className={`${boton} bg-[#ff5a3c] text-white`}>
                ▶ Iniciar {serie > 1 ? `${serie} pomodoros` : 'Pomodoro'}
              </button>
              <button type="button" disabled={ocupado} onClick={() => void hacer(() => pomodoroApi.iniciar({ tipo: 'descanso' }))} className={`${boton} text-muted`}>
                ☕ Solo un descanso ({aj?.descanso_corto ?? 5} min)
              </button>
            </div>
          )}
        </div>
      </div>

      {completa && (
        <RelojCompleto
          restante={activo ? restante : 0}
          pausado={pausado}
          terminado={!activo}
          ocupado={ocupado}
          pausar={() => void pausar()}
          continuar={() => void continuar()}
          detener={() => void detener().then(() => setCompleta(false))}
          cerrar={() => setCompleta(false)}
        />
      )}
    </div>
  );
}

/** Hora aproximada de fin de una serie: pomodoros más sus descansos (sin el último). */
function finSerie(n: number, min: number, aj?: AjustesPomodoro) {
  let total = n * min;
  for (let i = 1; i < n; i++) total += aj && i % aj.cada === 0 ? aj.descanso_largo : (aj?.descanso_corto ?? 5);
  return horaLima(new Date(Date.now() + total * 60_000).toISOString());
}

/** Anillo de marcas con el arco de avance (rojo en enfoque, verde en descanso), como en Focus To-Do. */
function ArcoReloj({ avance, color, children }: { avance: number; color: string; activo?: boolean; children: ReactNode }) {
  const grados = avance * 360;
  const mascara = 'radial-gradient(circle, transparent 61%, #000 61.5%, #000 70%, transparent 70.5%)';
  return (
    <div className="relative mx-auto mt-5 grid h-[280px] w-[280px] place-items-center" aria-hidden={false}>
      <svg viewBox="0 0 280 280" className="absolute inset-0" aria-hidden="true">
        {Array.from({ length: 60 }, (_, i) => {
          const a = (i / 60) * 2 * Math.PI;
          const largo = i % 5 === 0 ? 10 : 6;
          return (
            <line
              key={i}
              x1={140 + Math.sin(a) * 136}
              y1={140 - Math.cos(a) * 136}
              x2={140 + Math.sin(a) * (136 - largo)}
              y2={140 - Math.cos(a) * (136 - largo)}
              stroke="rgb(255 255 255 / 0.22)"
              strokeWidth={i % 5 === 0 ? 2.2 : 1.4}
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      {avance > 0 && (
        <div
          className="absolute inset-0 rounded-full"
          aria-hidden="true"
          style={{
            background: `conic-gradient(from 0deg, transparent 0deg, color-mix(in srgb, ${color} 18%, transparent) ${Math.max(0, grados - 200)}deg, ${color} ${grados}deg, transparent ${grados}deg)`,
            WebkitMaskImage: mascara,
            maskImage: mascara,
          }}
        />
      )}
      {avance > 0 && avance < 1 && (
        <div className="absolute inset-0" aria-hidden="true" style={{ transform: `rotate(${grados}deg)` }}>
          <div className="absolute left-1/2 top-[18px] h-[30px] w-[3px] -translate-x-1/2 rounded-full" style={{ background: color, boxShadow: `0 0 12px ${color}` }} />
        </div>
      )}
      <div className="relative text-center">{children}</div>
    </div>
  );
}

/** Elegir en qué enfocarse: primero el área, luego la tarea (o enfoque libre). */
function ElegirTarea({
  pendientes,
  elegido,
  setElegido,
  libre,
  setLibre,
}: {
  pendientes: Pendiente[];
  elegido: string;
  setElegido: (id: string) => void;
  libre: string;
  setLibre: (t: string) => void;
}) {
  const inicialArea = pendientes.find((p) => p.id === elegido)?.tema ?? 'todas';
  const [area, setArea] = useState<Tema | 'todas' | 'libre'>(elegido ? inicialArea : 'todas');
  const [buscar, setBuscar] = useState('');
  const areas = LISTA_TEMAS.filter((t) => pendientes.some((p) => p.tema === t));
  const lista = pendientes.filter(
    (p) => (area === 'todas' || p.tema === area) && (!buscar.trim() || p.titulo.toLowerCase().includes(buscar.trim().toLowerCase())),
  );
  const chipCls = (on: boolean) => `min-h-10 shrink-0 rounded-full border px-3.5 text-[14px] font-medium ${on ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`;
  return (
    <div>
      <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">¿En qué te vas a enfocar?</p>
      <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]" role="group" aria-label="Área">
        <button type="button" aria-pressed={area === 'todas'} onClick={() => setArea('todas')} className={chipCls(area === 'todas')}>
          Todas
        </button>
        {areas.map((t) => (
          <button key={t} type="button" aria-pressed={area === t} onClick={() => setArea(t)} className={chipCls(area === t)}>
            {TEMAS[t].icono} {TEMAS[t].corto}
          </button>
        ))}
        <button type="button" aria-pressed={area === 'libre'} onClick={() => (setArea('libre'), setElegido(''))} className={chipCls(area === 'libre')}>
          ✏️ Libre
        </button>
      </div>
      {area === 'libre' ? (
        <label className="mt-2 block">
          <span className="sr-only">Nombre del enfoque libre</span>
          <input value={libre} maxLength={200} onChange={(e) => setLibre(e.target.value)} placeholder="Opcional: por ejemplo «Leer SEA-001»" className="min-h-12 w-full rounded-2xl border border-white/15 bg-surface px-3 text-[16px] placeholder:text-muted/70" />
        </label>
      ) : (
        <>
          {pendientes.length > 6 && (
            <label className="mt-2 block">
              <span className="sr-only">Buscar tarea</span>
              <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="🔍 Buscar tarea" className="min-h-11 w-full rounded-xl border border-white/10 bg-surface px-3 text-[16px] placeholder:text-muted/70" />
            </label>
          )}
          <ul className="mt-2 grid max-h-56 gap-1.5 overflow-y-auto" role="listbox" aria-label="Tareas">
            {lista.map((p) => {
              const sel = p.id === elegido;
              const t = p.tema ? TEMAS[p.tema] : null;
              return (
                <li key={p.id} role="option" aria-selected={sel}>
                  <button
                    type="button"
                    onClick={() => setElegido(sel ? '' : p.id)}
                    className={`flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left ${sel ? 'border-accent bg-accent/10' : 'border-white/10 bg-surface'}`}
                    style={{ boxShadow: t ? `inset 3px 0 0 ${t.color}` : undefined }}
                  >
                    <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 text-[11px] ${sel ? 'border-accent bg-accent text-bg' : 'border-white/30'}`} aria-hidden="true">
                      {sel ? '✓' : ''}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px]">{p.titulo}</span>
                      <span className="block text-[12px] text-muted">
                        {t ? `${t.icono} ${t.corto}` : 'Sin área'}
                        {(p.pomodoros > 0 || p.pomodoros_hechos > 0) && ` · ⏱️ ${p.pomodoros_hechos}${p.pomodoros ? `/${p.pomodoros}` : ''}`}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
            {!lista.length && <li className="px-1 py-3 text-[14px] text-muted">No hay tareas abiertas en esta área.</li>}
          </ul>
        </>
      )}
    </div>
  );
}

/** Duración: atajos y cualquier otra cantidad de minutos (1 a 180). */
function ElegirDuracion({ valor, base, cambiar }: { valor: number; base: number; cambiar: (n: number) => void }) {
  const atajos = [...new Set([15, base, 25, 50])].sort((a, b) => a - b);
  const [otra, setOtra] = useState(!atajos.includes(valor));
  const [texto, setTexto] = useState(String(valor));
  return (
    <div>
      <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Duración de cada pomodoro</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Duración">
        {atajos.map((m) => (
          <button key={m} type="button" aria-pressed={!otra && valor === m} onClick={() => (setOtra(false), cambiar(m))} className={`min-h-10 rounded-full border px-4 text-[14px] font-medium ${!otra && valor === m ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}>
            {m} min
          </button>
        ))}
        <button type="button" aria-pressed={otra} onClick={() => setOtra(true)} className={`min-h-10 rounded-full border px-4 text-[14px] font-medium ${otra ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}>
          Otra…
        </button>
      </div>
      {otra && (
        <label className="mt-2 flex items-center gap-2">
          <span className="text-[14px] text-muted">Minutos:</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={180}
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              const n = Math.round(Number(e.target.value));
              if (n >= 1 && n <= 180) cambiar(n);
            }}
            className="min-h-11 w-24 rounded-xl border border-white/15 bg-surface px-3 text-right text-[16px]"
          />
          <span className="text-[12px] text-muted">de 1 a 180</span>
        </label>
      )}
    </div>
  );
}

/** Reloj a pantalla completa: fondo negro, dígitos blancos tipo «flip» en Inter extra negrita (0.19.2), en vertical (2 × 2) o en horizontal (4 en fila). */
function RelojCompleto({
  restante,
  pausado,
  terminado,
  ocupado,
  pausar,
  continuar,
  detener,
  cerrar,
}: {
  restante: number;
  pausado: boolean;
  terminado: boolean;
  ocupado: boolean;
  pausar: () => void;
  continuar: () => void;
  detener: () => void;
  cerrar: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Pantalla siempre encendida mientras el reloj está abierto (si el navegador lo permite).
    let lock: { release: () => Promise<void> } | null = null;
    const pedir = () =>
      (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock
        ?.request('screen')
        .then((l) => (lock = l))
        .catch(() => undefined);
    void pedir();
    const alVolver = () => document.visibilityState === 'visible' && void pedir();
    document.addEventListener('visibilitychange', alVolver);
    ref.current?.requestFullscreen?.().catch(() => undefined);
    return () => {
      document.removeEventListener('visibilitychange', alVolver);
      void lock?.release().catch(() => undefined);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);
  const txt = mmss(restante).replace(':', '');
  const digitos = txt.split('');
  return (
    <div ref={ref} role="dialog" aria-modal="true" aria-label="Reloj a pantalla completa" className="fixed inset-0 z-[70] flex flex-col bg-black text-[#ededed]">
      <button type="button" onClick={cerrar} aria-label="Salir de pantalla completa" className="absolute left-[max(16px,var(--safe-left,0px))] top-[calc(var(--safe-top)+12px)] z-10 grid h-11 w-11 place-items-center rounded-full bg-white text-[18px] font-bold text-black">
        ✕
      </button>
      <div className="grid flex-1 grid-cols-2 gap-3 p-4 pt-[calc(var(--safe-top)+64px)] pb-[calc(var(--safe-bottom)+96px)] landscape:grid-cols-4 landscape:pt-[calc(var(--safe-top)+16px)] landscape:pb-[calc(var(--safe-bottom)+16px)]" aria-hidden="true">
        {digitos.map((d, i) => (
          <div key={i} className={`relative grid place-items-center overflow-hidden rounded-2xl bg-[#141414] ${i === 2 ? 'landscape:ml-4' : ''}`}>
            <span key={`${i}-${d}`} className="flip-digito font-sans font-extrabold leading-none tabular-nums tracking-[-0.04em] text-[min(42vw,30vh)] landscape:text-[min(19vw,62vh)]">
              {d}
            </span>
            <span className="absolute inset-x-0 top-1/2 h-[4px] -translate-y-1/2 bg-black" />
          </div>
        ))}
      </div>
      <p className="sr-only" aria-live="polite">
        {terminado ? 'Terminado' : pausado ? 'En pausa' : `Quedan ${Math.ceil(restante / 60_000)} minutos`}
      </p>
      <div className="absolute bottom-[calc(var(--safe-bottom)+20px)] left-1/2 flex -translate-x-1/2 items-center gap-4 rounded-full bg-[#26262c]/95 px-5 py-3">
        {terminado ? (
          <span className="px-2 text-[15px] font-semibold text-white">¡Terminado!</span>
        ) : pausado ? (
          <>
            <button type="button" disabled={ocupado} onClick={continuar} aria-label="Continuar" className="grid h-12 w-12 place-items-center rounded-full bg-white text-[18px] text-black">
              ▶
            </button>
            <button type="button" disabled={ocupado} onClick={detener} aria-label="Detener" className="grid h-12 w-12 place-items-center rounded-full bg-white text-[18px] font-bold text-black">
              ■
            </button>
          </>
        ) : (
          <button type="button" disabled={ocupado} onClick={pausar} aria-label="Pausa" className="grid h-12 w-12 place-items-center rounded-full bg-white text-[18px] font-bold text-black">
            ❚❚
          </button>
        )}
      </div>
    </div>
  );
}

function PanelAjustes({ aj, aplicar, cerrar }: { aj: AjustesPomodoro; aplicar: (e: EstadoPomodoro) => void; cerrar: () => void }) {
  const [v, setV] = useState<Record<string, string>>({
    enfoque: String(aj.enfoque),
    descanso_corto: String(aj.descanso_corto),
    descanso_largo: String(aj.descanso_largo),
    cada: String(aj.cada),
    meta_horas: String(aj.meta_semanal / 60),
  });
  const [estado, setEstado] = useState<'' | 'guardando' | 'ok'>('');
  const [error, setError] = useState('');
  const num = (k: string) => Number(String(v[k]).replace(',', '.').trim());
  async function guardar() {
    setError('');
    const datos = {
      enfoque: Math.round(num('enfoque')),
      descanso_corto: Math.round(num('descanso_corto')),
      descanso_largo: Math.round(num('descanso_largo')),
      cada: Math.round(num('cada')),
      meta_semanal: Math.round(num('meta_horas') * 60),
    };
    if (Object.values(datos).some((n) => !Number.isFinite(n))) return setError('Revisa los números: usa solo cifras (por ejemplo 26 o 26,5).');
    setEstado('guardando');
    try {
      aplicar(await pomodoroApi.ajustes(datos));
      setEstado('ok');
      setTimeout(cerrar, 900);
    } catch (e) {
      setEstado('');
      setError(mensajeDe(e));
    }
  }
  const campo = (k: string, etiqueta: string, unidad: string, ayuda: string) => (
    <label className="flex items-center justify-between gap-3 border-b border-white/5 py-2">
      <span>
        <span className="block text-[15px]">{etiqueta}</span>
        <span className="block text-[11px] text-muted">{ayuda}</span>
      </span>
      <span className="flex items-center gap-2">
        <input
          type="text"
          inputMode="decimal"
          value={v[k]}
          onChange={(e) => setV({ ...v, [k]: e.target.value })}
          className="min-h-10 w-20 rounded-xl border border-white/15 bg-bg px-2 text-right text-[16px]"
        />
        <span className="w-8 text-[13px] text-muted">{unidad}</span>
      </span>
    </label>
  );
  return (
    <form
      className="mt-3 rounded-2xl border border-white/10 bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void guardar();
      }}
    >
      <p className="mb-1 font-semibold">Ajustes del Pomodoro</p>
      {campo('enfoque', 'Enfoque', 'min', 'De 5 a 120')}
      {campo('descanso_corto', 'Descanso corto', 'min', 'De 1 a 30')}
      {campo('descanso_largo', 'Descanso largo', 'min', 'De 5 a 60')}
      {campo('cada', 'Descanso largo cada', '⏱️', 'De 2 a 8 pomodoros')}
      {campo('meta_horas', 'Meta semanal de enfoque', 'h', '0 = sin meta')}
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-[var(--arc-p3)]">
          {error}
        </p>
      )}
      <button type="submit" disabled={estado === 'guardando'} className="mt-3 min-h-11 w-full rounded-xl bg-accent font-semibold text-bg disabled:opacity-60">
        {estado === 'guardando' ? 'Guardando…' : estado === 'ok' ? '✓ Ajustes guardados' : 'Guardar ajustes'}
      </button>
    </form>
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

function Tarjeta({ titulo, valor, pie, abrir, abierta }: { titulo: string; valor: string; pie?: ReactNode; abrir?: () => void; abierta?: boolean }) {
  return (
    <button
      type="button"
      onClick={abrir}
      aria-expanded={abierta}
      className={`block h-full w-full rounded-2xl border p-3 text-left ${abierta ? 'border-accent bg-accent/10' : 'border-white/10 bg-surface hover:border-white/25'}`}
    >
      <span className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-[12px] font-semibold uppercase tracking-[0.1em] text-muted">{titulo}</span>
        <span className="shrink-0 text-[13px] text-accent" aria-hidden="true">
          {abierta ? '▴' : '▾'}
        </span>
      </span>
      <span className="mt-1 block font-display text-[24px] font-bold leading-tight">{valor}</span>
      {pie && <span className="mt-1 block">{pie}</span>}
    </button>
  );
}

const fmtHoraCorta = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false });
const hhmm = (iso: string) => fmtHoraCorta.format(new Date(iso));

/** Detalle de lo que suma en el reporte, agrupado por día, con opción de borrar (los gráficos se recalculan). */
function DetalleReporte({ datos, tipo, cambiado }: { datos: Reporte; tipo: 'enfoque' | 'completados'; cambiado: () => void }) {
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');
  const items =
    tipo === 'enfoque'
      ? datos.bloques.map((b) => ({ id: b.id, dia: diaLima(Date.parse(b.inicio)), hora: `${hhmm(b.inicio)}–${hhmm(b.fin)}`, titulo: b.titulo, tema: b.tema, extra: horasMin(b.minutos) }))
      : datos.completados_lista.map((c) => ({ id: c.id, dia: diaLima(Date.parse(c.completado)), hora: hhmm(c.completado), titulo: c.titulo, tema: c.tema, extra: '✓' }));
  const dias = [...new Set(items.map((i) => i.dia))];
  async function borrar(id: string, titulo: string) {
    const aviso =
      tipo === 'enfoque'
        ? `¿Borrar este bloque de enfoque («${titulo}»)? Dejará de contar en tus reportes y en tus horas de estudio.`
        : `¿Eliminar «${titulo}»? Se borra de tus completados y deja de contar en tus reportes.`;
    if (!window.confirm(aviso)) return;
    setOcupado(id);
    setError('');
    try {
      if (tipo === 'enfoque') await pomodoroApi.borrarBloque(id);
      else await api.del(`/api/private/avisos/${id}`);
      cambiado();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado('');
    }
  }
  return (
    <section className="mt-3 rounded-2xl border border-accent/40 bg-surface p-3" aria-label={tipo === 'enfoque' ? 'Bloques de enfoque' : 'Pendientes completados'}>
      <h3 className="text-[15px] font-semibold">{tipo === 'enfoque' ? `Bloques de enfoque · ${items.length}` : `Pendientes completados · ${items.length}`}</h3>
      {!items.length && <p className="mt-2 text-[14px] text-muted">Nada en este período.</p>}
      {dias.map((d) => (
        <div key={d} className="mt-3">
          <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-muted">{etiquetaLarga(d)}</p>
          <ul className="mt-1">
            {items
              .filter((i) => i.dia === d)
              .map((i) => (
                <li key={i.id} className="flex items-center gap-2 border-t border-white/5 py-2 first:border-t-0" style={{ boxShadow: i.tema ? `inset 3px 0 0 ${TEMAS[i.tema].color}` : undefined }}>
                  <span className="w-[5.5rem] shrink-0 pl-2 text-[13px] tabular-nums text-muted">{i.hora}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px]">{i.titulo}</span>
                    <span className="block text-[12px] text-muted">
                      {i.tema ? `${TEMAS[i.tema].icono} ${TEMAS[i.tema].corto}` : 'Sin área'}
                      {tipo === 'enfoque' && ` · ${i.extra}`}
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={!!ocupado}
                    onClick={() => void borrar(i.id, i.titulo)}
                    aria-label={`Borrar «${i.titulo}»`}
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-[17px] text-muted hover:bg-white/5 hover:text-[var(--arc-p3)] disabled:opacity-40"
                  >
                    {ocupado === i.id ? '…' : '🗑'}
                  </button>
                </li>
              ))}
          </ul>
        </div>
      ))}
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-[var(--arc-p3)]">
          {error}
        </p>
      )}
    </section>
  );
}

export function Reportes({ volver }: { volver: () => void }) {
  const hoy = diaLima(Date.now());
  const [periodo, setPeriodo] = useState<Periodo>('semana');
  const [ancla, setAncla] = useState(hoy);
  const [datos, setDatos] = useState<Reporte | null>(null);
  const [error, setError] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [detalle, setDetalle] = useState<'enfoque' | 'completados' | null>(null);
  const [version, setVersion] = useState(0);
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
  }, [desde, hasta, version]);
  const alternar = (t: 'enfoque' | 'completados') => setDetalle(detalle === t ? null : t);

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
              <Tarjeta titulo="Tiempo de enfoque" valor={horasMin(datos.total.minutos)} pie={<Variacion actual={datos.total.minutos} anterior={datos.anterior.minutos} />} abrir={() => alternar('enfoque')} abierta={detalle === 'enfoque'} />
            </div>
            <Tarjeta titulo="⏱️ Pomodoros" valor={String(datos.total.pomodoros)} pie={<Variacion actual={datos.total.pomodoros} anterior={datos.anterior.pomodoros} />} abrir={() => alternar('enfoque')} abierta={detalle === 'enfoque'} />
            <Tarjeta titulo="✓ Completados" valor={String(datos.total.completados)} pie={<Variacion actual={datos.total.completados} anterior={datos.anterior.completados} />} abrir={() => alternar('completados')} abierta={detalle === 'completados'} />
          </div>
          {detalle && <DetalleReporte datos={datos} tipo={detalle} cambiado={() => setVersion((v) => v + 1)} />}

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

