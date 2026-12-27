// ARC en STARK OS (0.11): tus pendientes al estilo Focus To-Do y Todoist.
// Vencidos (y sin fecha) · Hoy (con Vencidos y Reprogramar) · Próximo (semana o mes) · Hechos.
// Prioridad con color, temas con color, subtareas, nota y botón + con lenguaje natural.
import { FRENTES } from '../lib/captura';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ApiError } from '../lib/api';
import { Link } from '../lib/router';
import {
  LISTA_TEMAS,
  PREVIOS,
  PRIORIDADES,
  REPETIR,
  TEMAS,
  abierto,
  arcApi,
  cuando,
  diaLima,
  etiquetaDia,
  etiquetaLarga,
  horaLima,
  isoLima,
  porHora,
  porPrioridad,
  proximaHora,
  sumarDias,
  textoPrevio,
  tinte,
  vencido,
  type Pendiente,
  type Prioridad,
  type Repetir,
  type Tema,
} from '../lib/arc';
import { BarraPomodoro, PantallaPomodoro, Reportes, usePomodoro } from './ArcPomodoro';

type Vista = 'bandeja' | 'hoy' | 'proximo' | 'hechos' | 'reportes';
const VISTAS: { id: Vista; nombre: string }[] = [
  { id: 'bandeja', nombre: 'Vencidos' },
  { id: 'hoy', nombre: 'Hoy' },
  { id: 'proximo', nombre: 'Próximo' },
  { id: 'hechos', nombre: 'Hechos' },
];
const mensajeDe = (e: unknown) => (e instanceof ApiError ? e.message : 'No se pudo completar. Inténtalo de nuevo.');
const chip = (activo: boolean) =>
  `min-h-10 shrink-0 rounded-full border px-3.5 text-[14px] font-medium ${activo ? 'border-accent bg-accent/15 text-accent' : 'border-white/15 text-ink/90 hover:border-white/30'}`;

/** La pestaña donde vive un pendiente, para abrirlo desde una alerta. */
function vistaDe(p: Pendiente, ahora: number): Vista {
  if (!abierto(p)) return 'hechos';
  if (!p.evento || vencido(p, ahora)) return 'bandeja';
  return diaLima(p.evento) === diaLima(ahora) ? 'hoy' : 'proximo';
}

export function Arc() {
  const [vista, setVista] = useState<Vista>(() => {
    const v = new URLSearchParams(window.location.search).get('vista');
    return VISTAS.some((x) => x.id === v) || v === 'reportes' ? (v as Vista) : 'hoy';
  });
  const [lista, setLista] = useState<Pendiente[]>([]);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [aviso, setAviso] = useState('');
  const [tema, setTema] = useState<Tema | null>(null);
  const [buscar, setBuscar] = useState('');
  const [abiertoId, setAbiertoId] = useState<string | null>(null);
  // Desde una alerta de ntfy: /arc?aviso=<id> abre ese pendiente apenas cargue la lista.
  const avisoPedido = useRef(new URLSearchParams(window.location.search).get('aviso'));
  const [nuevo, setNuevo] = useState<{ dia: string | null } | null>(null);
  const [ahora, setAhora] = useState(Date.now());
  const pomodoro = usePomodoro();
  const [enfoque, setEnfoque] = useState<{ inicial: Pendiente | null } | null>(null);

  const cargar = useCallback(async () => {
    try {
      const d = await arcApi.listar();
      setLista(d.avisos);
      setEstado('ok');
      const pedido = avisoPedido.current;
      if (pedido) {
        avisoPedido.current = null;
        const p = d.avisos.find((x) => x.id === pedido);
        if (p) {
          setVista(vistaDe(p, Date.now()));
          setAbiertoId(p.id);
        } else setAviso('Ese pendiente ya no está en tu lista: quizá lo completaste o lo eliminaste.');
        window.history.replaceState(null, '', '/arc');
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setEstado('sin_sesion');
      else {
        setAviso(mensajeDe(e));
        setEstado('error');
      }
    }
  }, []);
  useEffect(() => {
    void cargar();
    const t = setInterval(() => setAhora(Date.now()), 60_000);
    const alVolver = () => document.visibilityState === 'visible' && void cargar();
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [cargar]);

  const cambiarVista = (v: Vista) => {
    setVista(v);
    window.history.replaceState(null, '', `/arc?vista=${v}`);
  };
  const reemplazar = (p: Pendiente) => setLista((l) => (l.some((x) => x.id === p.id) ? l.map((x) => (x.id === p.id ? p : x)) : [...l, p]));

  // Evita el doble toque: un pendiente no se envía dos veces mientras espera respuesta.
  const enCurso = useRef(new Set<string>());
  async function completar(p: Pendiente) {
    if (enCurso.current.has(p.id)) return;
    enCurso.current.add(p.id);
    try {
      const { aviso: a } = await arcApi.accion(p.id, abierto(p) ? 'hecho' : 'reabrir');
      reemplazar(a);
      setAviso(
        !abierto(p) ? `«${p.titulo}» volvió a tu lista.` : a.estado === 'confirmado' ? `✓ «${p.titulo}» completado.` : `✓ Hecho esta vez. Vuelve ${a.evento ? cuando(a.evento) : ''}.`,
      );
    } catch (e) {
      setAviso(mensajeDe(e));
      void cargar(); // la lista vuelve a mostrar el estado real
    } finally {
      enCurso.current.delete(p.id);
    }
  }

  async function eliminar(p: Pendiente) {
    if (!window.confirm(`¿Eliminar «${p.titulo}»? No se puede deshacer${p.completado ? ' y deja de contar en tus reportes' : ''}.`)) return;
    try {
      await arcApi.borrar(p.id);
      setLista((l) => l.filter((x) => x.id !== p.id));
      setAviso(`Eliminé «${p.titulo}».`);
    } catch (e) {
      setAviso(mensajeDe(e));
      void cargar();
    }
  }
  async function eliminarCompletados(n: number) {
    if (!window.confirm(`¿Eliminar ${n === 1 ? 'el pendiente completado' : `los ${n} pendientes completados`}? No se puede deshacer y dejan de contar en tus reportes.`)) return;
    try {
      const { eliminados } = await arcApi.limpiarCompletados();
      setLista((l) => l.filter((x) => x.estado !== 'confirmado'));
      setAviso(`Eliminé ${eliminados} ${eliminados === 1 ? 'completado' : 'completados'}.`);
    } catch (e) {
      setAviso(mensajeDe(e));
    }
  }

  const filtrada = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    return lista.filter(
      (p) => (!tema || p.tema === tema) && (!q || p.titulo.toLowerCase().includes(q) || (p.detalle ?? '').toLowerCase().includes(q)),
    );
  }, [lista, tema, buscar]);

  const hoy = diaLima(ahora);
  const abiertos = filtrada.filter(abierto);
  const bandeja = abiertos.filter((p) => !p.evento).sort(porPrioridad);
  const vencidas = abiertos.filter((p) => vencido(p, ahora)).sort(porHora);
  const deHoy = abiertos.filter((p) => p.evento && !vencido(p, ahora) && diaLima(p.evento) === hoy).sort(porHora);
  const hechos = filtrada.filter((p) => p.estado === 'confirmado').sort((a, b) => (b.completado ?? '').localeCompare(a.completado ?? ''));
  const cuenta: Record<Vista, number> = {
    bandeja: bandeja.length + vencidas.length,
    hoy: vencidas.length + deHoy.length,
    proximo: abiertos.filter((p) => p.evento && !vencido(p, ahora)).length,
    hechos: 0,
    reportes: 0,
  };
  const seleccionado = lista.find((p) => p.id === abiertoId) ?? null;

  const fila = (p: Pendiente) => (
    <Fila key={p.id} p={p} ahora={ahora} completar={completar} abrir={() => setAbiertoId(p.id)} eliminar={abierto(p) ? undefined : () => void eliminar(p)} />
  );
  const reprogramar = (
    <Reprogramar al={(n) => (setAviso(n ? `Reprogramé ${n} ${n === 1 ? 'pendiente' : 'pendientes'}.` : 'No había vencidos.'), void cargar())} />
  );

  return (
    <>
      <header className="pb-2 pt-6">
        <Link to="/jarvis" className="text-[14px] text-accent">
          ← JARVIS
        </Link>
        <div className="mt-1 flex items-center justify-between gap-2">
          <h1 className="font-display text-[34px] font-bold leading-tight">ARC</h1>
          {estado === 'ok' && (
            <div className="flex gap-2">
              <button type="button" onClick={() => setEnfoque({ inicial: null })} className="min-h-11 rounded-full border border-white/15 px-3.5 text-[15px] font-semibold">
                ⏱️ Pomodoro
              </button>
              <button
                type="button"
                onClick={() => cambiarVista(vista === 'reportes' ? 'hoy' : 'reportes')}
                aria-pressed={vista === 'reportes'}
                className={`min-h-11 rounded-full border px-3.5 text-[15px] font-semibold ${vista === 'reportes' ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}
              >
                📊 Reportes
              </button>
            </div>
          )}
        </div>
        <p className="text-[15px] text-muted">Asistente de Recordatorios y Compromisos</p>
      </header>

      {estado === 'cargando' && <p className="mt-4 text-muted">Cargando…</p>}
      {estado === 'error' && (
        <p role="alert" className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          {aviso}
        </p>
      )}
      {estado === 'sin_sesion' && (
        <div className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          <p>Tus pendientes son privados: entra con tu passkey para verlos.</p>
          <Link to="/perfil" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-accent px-4 font-semibold text-bg">
            Ir a Perfil
          </Link>
        </div>
      )}

      {estado === 'ok' && (
        <>
          <nav aria-label="Vistas de ARC" className="sticky top-[var(--alto-cabecera,calc(var(--safe-top)+64px))] z-10 -mx-4 mt-3 bg-bg/90 px-4 py-2 backdrop-blur">
            <div role="tablist" className="grid grid-cols-4 gap-1 rounded-2xl border border-white/10 bg-surface p-1">
              {VISTAS.map((v) => (
                <button
                  key={v.id}
                  role="tab"
                  type="button"
                  aria-selected={vista === v.id}
                  onClick={() => cambiarVista(v.id)}
                  className={`min-h-11 rounded-xl text-[14px] font-semibold ${vista === v.id ? 'bg-accent text-bg' : 'text-ink/85 hover:bg-white/5'}`}
                >
                  {v.nombre}
                  {cuenta[v.id] > 0 && <span className={`ml-1 text-[12px] ${vista === v.id ? 'text-bg/80' : 'text-muted'}`}>{cuenta[v.id]}</span>}
                </button>
              ))}
            </div>
          </nav>

          {vista === 'reportes' && <Reportes volver={() => cambiarVista('hoy')} />}
          {vista !== 'reportes' && (
          <>
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]" role="group" aria-label="Filtrar por tema">
            <button type="button" onClick={() => setTema(null)} className={chip(tema === null)} aria-pressed={tema === null}>
              Todos
            </button>
            {LISTA_TEMAS.map((t) => (
              <button key={t} type="button" onClick={() => setTema(tema === t ? null : t)} className={chip(tema === t)} aria-pressed={tema === t}>
                {TEMAS[t].icono} {TEMAS[t].corto}
              </button>
            ))}
          </div>
          <label className="mt-2 block">
            <span className="sr-only">Buscar en tus pendientes</span>
            <input
              type="search"
              value={buscar}
              onChange={(e) => setBuscar(e.target.value)}
              placeholder="🔍 Buscar en tus pendientes"
              className="min-h-11 w-full rounded-2xl border border-white/10 bg-surface px-4 text-[16px] placeholder:text-muted/80 focus:border-accent focus:outline-none"
            />
          </label>

          <p role="status" aria-live="polite" className="mt-2 min-h-5 text-[14px] text-muted">
            {aviso}
          </p>
          </>
          )}

          {vista === 'bandeja' && (
            <>
              {vencidas.length > 0 && (
                <Seccion titulo={`Vencidos · ${vencidas.length}`} nota="Ya pasó su hora y no los marcaste como hechos. Complétalos o reprográmalos." accion={reprogramar} alerta>
                  <ul>{vencidas.map(fila)}</ul>
                </Seccion>
              )}
              <Seccion titulo="Sin fecha" nota="Lo que anotaste sin día. Ponle fecha cuando quieras y ARC te avisará.">
                {bandeja.length ? (
                  <ul>{bandeja.map(fila)}</ul>
                ) : (
                  <Vacio texto={vencidas.length ? 'No tienes pendientes sin fecha.' : '🙌 No tienes nada vencido ni pendientes sin fecha.'} />
                )}
              </Seccion>
            </>
          )}

          {vista === 'hoy' && (
            <>
              {vencidas.length > 0 && (
                <Seccion titulo={`Vencidos · ${vencidas.length}`} nota="Ya pasó su hora y no los marcaste como hechos." accion={reprogramar} alerta>
                  <ul>{vencidas.map(fila)}</ul>
                </Seccion>
              )}
              <Seccion titulo={`${etiquetaLarga(hoy)} · Hoy`} mas={() => setNuevo({ dia: hoy })}>
                {deHoy.length ? <ul>{deHoy.map(fila)}</ul> : <Vacio texto={vencidas.length ? 'Nada más para hoy.' : 'Nada para hoy. ¡Buen día!'} />}
              </Seccion>
            </>
          )}

          {vista === 'proximo' && <Proximo todos={filtrada} ahora={ahora} fila={fila} nuevo={(dia) => setNuevo({ dia })} />}

          {vista === 'hechos' && (
            <Seccion
              titulo="Completados"
              nota="Los últimos 100. Toca el círculo para devolver uno a tu lista, o 🗑 para eliminarlo."
              accion={
                hechos.length > 0 && !tema && !buscar.trim() ? (
                  <button type="button" onClick={() => void eliminarCompletados(hechos.length)} className="min-h-10 rounded-full px-3 text-[14px] font-semibold text-[var(--arc-p3)] hover:bg-white/5">
                    Eliminar todos
                  </button>
                ) : undefined
              }
            >
              {hechos.length ? <ul>{hechos.map(fila)}</ul> : <Vacio texto="Todavía no completas ningún pendiente." />}
            </Seccion>
          )}

          {/* Espacio para que el botón + no tape el último pendiente. */}
          <div className="h-24" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setNuevo({ dia: vista === 'hoy' ? hoy : null })}
            aria-label="Nuevo pendiente"
            className="fixed bottom-[calc(var(--nav-height)+var(--safe-bottom)+24px)] right-[max(1rem,calc(50%-18rem+1rem))] z-30 grid h-16 w-16 place-items-center rounded-full bg-accent text-[34px] font-light leading-none text-bg shadow-[0_8px_24px_rgb(var(--acento-rgb)/0.35)]"
          >
            <span aria-hidden="true">+</span>
          </button>
        </>
      )}

      {estado === 'ok' && !enfoque && <BarraPomodoro uso={pomodoro} abrir={() => setEnfoque({ inicial: null })} />}
      {enfoque && (
        <PantallaPomodoro
          uso={pomodoro}
          pendientes={lista.filter(abierto).sort(porPrioridad)}
          inicial={enfoque.inicial}
          cerrar={() => (setEnfoque(null), void cargar())}
          completarPendiente={(p) => void completar(p)}
        />
      )}
      {nuevo && (
        <Componer
          dia={nuevo.dia}
          tema={tema}
          cerrar={() => setNuevo(null)}
          creado={(p) => {
            reemplazar(p);
            setNuevo(null);
            setAviso(p.evento ? `Guardado para ${cuando(p.evento)}. Te aviso por Telegram.` : 'Guardado sin fecha: lo verás en Vencidos, en «Sin fecha».');
          }}
        />
      )}
      {seleccionado && (
        <Detalle
          key={seleccionado.id}
          p={seleccionado}
          cerrar={() => setAbiertoId(null)}
          cambiar={reemplazar}
          completar={completar}
          iniciarPomodoro={(p) => {
            setAbiertoId(null);
            setEnfoque({ inicial: p });
          }}
          borrado={() => {
            setLista((l) => l.filter((x) => x.id !== seleccionado.id));
            setAbiertoId(null);
            setAviso(`Eliminé «${seleccionado.titulo}».`);
          }}
        />
      )}
    </>
  );
}

// ── Piezas de la lista ────────────────────────────────────────────────────────
function Seccion({
  titulo,
  nota,
  accion,
  mas,
  alerta,
  children,
}: {
  titulo: string;
  nota?: string;
  accion?: ReactNode;
  mas?: () => void;
  alerta?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="mt-4">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
        <h2 className={`font-display text-[19px] font-semibold ${alerta ? 'text-[var(--arc-p3)]' : ''}`}>{titulo}</h2>
        {accion}
        {mas && (
          <button type="button" onClick={mas} aria-label={`Añadir en ${titulo}`} className="grid h-10 w-10 place-items-center rounded-full text-[24px] text-muted hover:bg-white/5 hover:text-ink">
            +
          </button>
        )}
      </div>
      {nota && <p className="mt-2 text-[13px] text-muted">{nota}</p>}
      {children}
    </section>
  );
}
const Vacio = ({ texto }: { texto: string }) => <p className="py-5 text-center text-[15px] text-muted">{texto}</p>;

function Anillo({ p, completar }: { p: Pendiente; completar: (p: Pendiente) => void }) {
  const hecho = !abierto(p);
  const color = PRIORIDADES[p.prioridad].color;
  return (
    <button
      type="button"
      onClick={() => completar(p)}
      aria-label={hecho ? `Desmarcar «${p.titulo}»` : `Completar «${p.titulo}»`}
      className="grid h-11 w-11 shrink-0 place-items-center"
    >
      <span
        className="grid h-6 w-6 place-items-center rounded-full border-2 text-[13px] font-bold"
        style={{ borderColor: color, background: hecho ? color : p.prioridad ? tinte(color, 14) : 'transparent', color: 'var(--color-bg)' }}
        aria-hidden="true"
      >
        {hecho ? '✓' : ''}
      </span>
    </button>
  );
}

function Fila({ p, ahora, completar, abrir, eliminar }: { p: Pendiente; ahora: number; completar: (p: Pendiente) => void; abrir: () => void; eliminar?: () => void }) {
  const t = p.tema ? TEMAS[p.tema] : null;
  const hechas = p.subtareas.filter((s) => s.hecho).length;
  const tarde = vencido(p, ahora);
  return (
    <li className="flex items-start gap-1 border-b border-white/5 py-1.5 pl-1" style={{ boxShadow: t ? `inset 3px 0 0 ${t.color}` : undefined }}>
      <Anillo p={p} completar={completar} />
      <button type="button" onClick={abrir} className="min-h-11 min-w-0 flex-1 py-2 pr-2 text-left">
        <span className={`block text-[16px] leading-snug ${abierto(p) ? '' : 'text-muted line-through'}`}>{p.titulo}</span>
        {p.detalle && <span className="mt-0.5 block truncate text-[13px] text-muted">{p.detalle}</span>}
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
          {p.evento && (
            <span className={tarde ? 'font-medium text-[var(--arc-p3)]' : 'text-muted'}>
              🗓 {cuando(p.evento, ahora)}
              {p.repetir && ' ↻'}
            </span>
          )}
          {p.completado && !abierto(p) && <span className="text-muted">✓ {cuando(p.completado, ahora)}</span>}
          {p.subtareas.length > 0 && (
            <span className="text-muted">
              ☑ {hechas}/{p.subtareas.length}
            </span>
          )}
          {(p.pomodoros > 0 || p.pomodoros_hechos > 0) && (
            <span className="text-muted">
              ⏱️ {p.pomodoros_hechos}
              {p.pomodoros > 0 && `/${p.pomodoros}`}
            </span>
          )}
          {t && (
            <span className="ml-auto truncate font-medium" style={{ color: t.color }}>
              {t.icono} {t.corto}
            </span>
          )}
        </span>
      </button>
      {eliminar && (
        <button type="button" onClick={eliminar} aria-label={`Eliminar «${p.titulo}»`} className="grid h-11 w-11 shrink-0 place-items-center self-center rounded-full text-[18px] text-muted hover:bg-white/5 hover:text-[var(--arc-p3)]">
          🗑
        </button>
      )}
    </li>
  );
}

function Reprogramar({ al }: { al: (n: number) => void }) {
  const [abiertoMenu, setAbiertoMenu] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  async function mover(a: 'hoy' | 'manana') {
    setOcupado(true);
    try {
      al((await arcApi.reprogramar(a)).movidos);
    } finally {
      setOcupado(false);
      setAbiertoMenu(false);
    }
  }
  return (
    <div className="relative">
      <button type="button" disabled={ocupado} onClick={() => setAbiertoMenu(!abiertoMenu)} aria-expanded={abiertoMenu} className="min-h-10 rounded-full px-3 text-[15px] font-semibold text-[var(--arc-p3)]">
        Reprogramar ▾
      </button>
      {abiertoMenu && (
        <div className="absolute right-0 top-11 z-20 w-56 overflow-hidden rounded-2xl border border-white/15 bg-card shadow-xl">
          <button type="button" onClick={() => void mover('hoy')} className="block min-h-12 w-full px-4 text-left text-[15px] hover:bg-white/5">
            A hoy <span className="text-muted">· misma hora</span>
          </button>
          <button type="button" onClick={() => void mover('manana')} className="block min-h-12 w-full border-t border-white/10 px-4 text-left text-[15px] hover:bg-white/5">
            A mañana <span className="text-muted">· misma hora</span>
          </button>
        </div>
      )}
    </div>
  );
}

// ── Calendario (mes) ──────────────────────────────────────────────────────────
const DIAS_CORTOS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
const fmtMes = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const nombreMes = (mes: string) => {
  const t = fmtMes.format(new Date(`${mes}-15T12:00:00Z`)).replace(' de ', ' ');
  return t[0].toUpperCase() + t.slice(1);
};
const diaSemana = (dia: string) => new Date(`${dia}T12:00:00Z`).getUTCDay();
const sumarMeses = (mes: string, n: number) => {
  const [y, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const diasDelMes = (mes: string) => {
  const [y, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** Mes completo, de domingo a sábado, con un punto en los días que tienen pendientes. */
function Calendario({
  mes,
  seleccionado,
  marcas = {},
  minimo,
  elegir,
  cambiarMes,
}: {
  mes: string;
  seleccionado: string | null;
  marcas?: Record<string, number>;
  minimo?: string;
  elegir: (dia: string) => void;
  cambiarMes: (mes: string) => void;
}) {
  const hoy = diaLima(Date.now());
  const primero = `${mes}-01`;
  const celdas: (string | null)[] = [...Array(diaSemana(primero)).fill(null)];
  for (let d = 1; d <= diasDelMes(mes); d++) celdas.push(`${mes}-${String(d).padStart(2, '0')}`);
  return (
    <div className="rounded-2xl border border-white/10 bg-bg/60 p-2">
      <div className="flex items-center justify-between px-1">
        <button type="button" onClick={() => cambiarMes(sumarMeses(mes, -1))} aria-label="Mes anterior" className="grid h-11 w-11 place-items-center rounded-full text-[20px] text-accent hover:bg-white/5">
          ‹
        </button>
        <p className="font-display text-[17px] font-semibold" aria-live="polite">
          {nombreMes(mes)}
        </p>
        <button type="button" onClick={() => cambiarMes(sumarMeses(mes, 1))} aria-label="Mes siguiente" className="grid h-11 w-11 place-items-center rounded-full text-[20px] text-accent hover:bg-white/5">
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-[12px] font-semibold text-muted" aria-hidden="true">
        {DIAS_CORTOS.map((d, i) => (
          <span key={i} className="py-1">
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7" role="grid" aria-label={nombreMes(mes)}>
        {celdas.map((d, i) =>
          d ? (
            <button
              key={d}
              type="button"
              disabled={!!minimo && d < minimo}
              onClick={() => elegir(d)}
              aria-pressed={seleccionado === d}
              aria-label={`${etiquetaLarga(d)}${marcas[d] ? `, ${marcas[d]} ${marcas[d] === 1 ? 'pendiente' : 'pendientes'}` : ''}`}
              className="flex h-12 flex-col items-center justify-center disabled:opacity-30"
            >
              <span
                className={`grid h-9 w-9 place-items-center rounded-full text-[16px] ${
                  seleccionado === d ? 'bg-accent font-semibold text-bg' : d === hoy ? 'font-semibold text-accent ring-1 ring-accent' : ''
                }`}
              >
                {Number(d.slice(8))}
              </span>
              <span className={`h-1 w-1 rounded-full ${marcas[d] && seleccionado !== d ? 'bg-accent' : 'bg-transparent'}`} aria-hidden="true" />
            </button>
          ) : (
            <span key={`v${i}`} />
          ),
        )}
      </div>
    </div>
  );
}

/** Próximo: semana o mes desplegable, con todo lo de cada día (abiertos, vencidos y hechos). */
function Proximo({ todos, ahora, fila, nuevo }: { todos: Pendiente[]; ahora: number; fila: (p: Pendiente) => ReactNode; nuevo: (dia: string) => void }) {
  const hoy = diaLima(ahora);
  const [modo, setModo] = useState<'semana' | 'mes'>('semana');
  const [sel, setSel] = useState(hoy);
  const [mes, setMes] = useState(hoy.slice(0, 7));
  const porDia = useMemo(() => {
    const m: Record<string, Pendiente[]> = {};
    for (const p of todos) if (p.evento && p.estado !== 'cancelado') (m[diaLima(p.evento)] ??= []).push(p);
    for (const k in m) m[k].sort((a, b) => Number(!abierto(a)) - Number(!abierto(b)) || porHora(a, b));
    return m;
  }, [todos]);
  const marcas = useMemo(() => Object.fromEntries(Object.entries(porDia).map(([d, l]) => [d, l.filter(abierto).length]).filter(([, n]) => n)), [porDia]);
  const inicioSemana = sumarDias(sel, -diaSemana(sel));
  const semana = Array.from({ length: 7 }, (_, i) => sumarDias(inicioSemana, i));
  const elegir = (d: string) => {
    setSel(d);
    setMes(d.slice(0, 7));
  };
  const titulo = (d: string) => `${etiquetaDia(d)}${d === hoy ? ' · Hoy' : d === sumarDias(hoy, 1) ? ' · Mañana' : ''}`;
  const dia = (d: string) => (
    <Seccion key={d} titulo={titulo(d)} mas={d >= hoy ? () => nuevo(d) : undefined}>
      {porDia[d]?.length ? <ul>{porDia[d].map(fila)}</ul> : null}
    </Seccion>
  );
  // En el mes: el día elegido y, debajo, los demás días del mes que tienen algo.
  const restoMes = Object.keys(porDia)
    .filter((d) => d.startsWith(mes) && d !== sel && d >= hoy)
    .sort();

  return (
    <>
      <div className="mt-3 flex items-center gap-2">
        <div role="tablist" aria-label="Calendario" className="grid flex-1 grid-cols-2 gap-1 rounded-2xl border border-white/10 bg-surface p-1">
          {(['semana', 'mes'] as const).map((m) => (
            <button key={m} role="tab" type="button" aria-selected={modo === m} onClick={() => setModo(m)} className={`min-h-10 rounded-xl text-[14px] font-semibold ${modo === m ? 'bg-card text-accent' : 'text-ink/80'}`}>
              {m === 'semana' ? 'Semana' : 'Mes'}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => elegir(hoy)} className="min-h-11 rounded-2xl border border-white/15 px-4 text-[14px] font-semibold">
          Hoy
        </button>
      </div>

      {modo === 'semana' ? (
        <>
          <div className="mt-2 rounded-2xl border border-white/10 bg-surface p-2">
            <div className="flex items-center justify-between px-1">
              <button type="button" onClick={() => elegir(sumarDias(sel, -7))} aria-label="Semana anterior" className="grid h-10 w-10 place-items-center rounded-full text-[20px] text-accent hover:bg-white/5">
                ‹
              </button>
              <button type="button" onClick={() => setModo('mes')} className="min-h-10 px-2 font-display text-[16px] font-semibold">
                {nombreMes(sel.slice(0, 7))} ▾
              </button>
              <button type="button" onClick={() => elegir(sumarDias(sel, 7))} aria-label="Semana siguiente" className="grid h-10 w-10 place-items-center rounded-full text-[20px] text-accent hover:bg-white/5">
                ›
              </button>
            </div>
            <div className="grid grid-cols-7 gap-1" role="group" aria-label="Semana">
              {semana.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => elegir(d)}
                  aria-pressed={sel === d}
                  aria-label={`${etiquetaLarga(d)}: ${marcas[d] ?? 0} ${marcas[d] === 1 ? 'pendiente' : 'pendientes'}`}
                  className="flex min-h-14 flex-col items-center justify-center rounded-xl hover:bg-white/5"
                >
                  <span className="text-[11px] uppercase text-muted">{etiquetaDia(d).split(',')[0]}</span>
                  <span
                    className={`mt-0.5 grid h-8 w-8 place-items-center rounded-full text-[16px] font-semibold ${
                      sel === d ? 'bg-accent text-bg' : d === hoy ? 'text-accent ring-1 ring-accent' : ''
                    }`}
                  >
                    {Number(d.slice(8))}
                  </span>
                  <span className={`mt-0.5 h-1.5 w-1.5 rounded-full ${marcas[d] ? 'bg-accent' : 'bg-transparent'}`} aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
          {/* Los días ya pasados de la semana actual no ocupan espacio; una semana pasada se ve completa. */}
          {(semana[6] < hoy ? semana : semana.filter((d) => d >= hoy || d === sel)).map(dia)}
        </>
      ) : (
        <>
          <div className="mt-2">
            <Calendario mes={mes} seleccionado={sel} marcas={marcas} elegir={elegir} cambiarMes={(m) => (setMes(m), setSel(m === hoy.slice(0, 7) ? hoy : `${m}-01`))} />
          </div>
          {dia(sel)}
          {restoMes.length > 0 && (
            <>
              <p className="mt-6 text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Resto de {nombreMes(mes).toLowerCase()}</p>
              {restoMes.map(dia)}
            </>
          )}
        </>
      )}
    </>
  );
}

// ── Hoja inferior (nuevo pendiente y detalle) ─────────────────────────────────
function Hoja({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: ReactNode }) {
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
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={cerrar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-white/10 bg-surface px-4 pb-[calc(var(--safe-bottom)+20px)] pt-3"
      >
        <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-white/20" aria-hidden="true" />
        <div className="flex items-center justify-between">
          <h2 className="font-display text-[20px] font-semibold">{titulo}</h2>
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="grid h-11 w-11 place-items-center rounded-full text-muted hover:bg-white/5">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Etiqueta({ children }: { children: ReactNode }) {
  return <p className="mb-1.5 mt-4 text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">{children}</p>;
}

function ElegirTema({ valor, cambiar }: { valor: Tema | null; cambiar: (t: Tema | null) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {LISTA_TEMAS.map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={valor === t}
          onClick={() => cambiar(valor === t ? null : t)}
          className="min-h-10 rounded-full border px-3 text-[14px] font-medium"
          style={valor === t ? { borderColor: TEMAS[t].color, background: tinte(TEMAS[t].color, 16), color: TEMAS[t].color } : { borderColor: 'rgb(255 255 255 / 0.15)' }}
        >
          {TEMAS[t].icono} {TEMAS[t].corto}
        </button>
      ))}
    </div>
  );
}

function ElegirPrioridad({ valor, cambiar }: { valor: Prioridad; cambiar: (p: Prioridad) => void }) {
  const orden: Prioridad[] = [3, 2, 1, 0];
  return (
    <div className="grid grid-cols-4 gap-2">
      {orden.map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={valor === n}
          onClick={() => cambiar(n)}
          className="flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl border text-[12px]"
          style={valor === n ? { borderColor: PRIORIDADES[n].color, background: tinte(PRIORIDADES[n].color, 14) } : { borderColor: 'rgb(255 255 255 / 0.12)' }}
        >
          <span className="text-[18px]" style={{ color: PRIORIDADES[n].color }} aria-hidden="true">
            ⚑
          </span>
          {n === 0 ? 'Sin' : PRIORIDADES[n].nombre.replace('Prioridad ', '').replace(/^./, (c) => c.toUpperCase())}
        </button>
      ))}
    </div>
  );
}

/** Fecha y hora: accesos rápidos, calendario desplegable para cualquier día, y hora. */
function ElegirFecha({ dia, hora, cambiar }: { dia: string | null; hora: string; cambiar: (dia: string | null, hora: string) => void }) {
  const hoy = diaLima(Date.now());
  const ahoraHora = horaLima(new Date().toISOString());
  const [calendario, setCalendario] = useState(false);
  const [mes, setMes] = useState((dia ?? hoy).slice(0, 7));
  // Para hoy, una hora que ya pasó se cambia por la próxima hora en punto.
  const conHora = (d: string | null) => cambiar(d, d === hoy && hora <= ahoraHora ? proximaHora() : hora);
  const rapidos: { txt: string; dia: string }[] = [
    { txt: 'Hoy', dia: hoy },
    { txt: 'Mañana', dia: sumarDias(hoy, 1) },
    { txt: 'En 7 días', dia: sumarDias(hoy, 7) },
  ];
  const otroDia = dia !== null && !rapidos.some((r) => r.dia === dia);
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {rapidos.map((r) => (
          <button key={r.txt} type="button" aria-pressed={dia === r.dia} onClick={() => (conHora(r.dia), setCalendario(false))} className={chip(dia === r.dia)}>
            {r.txt}
          </button>
        ))}
        <button type="button" aria-expanded={calendario} aria-pressed={otroDia} onClick={() => setCalendario(!calendario)} className={chip(otroDia || calendario)}>
          📅 {otroDia ? etiquetaDia(dia!) : 'Elegir fecha'}
        </button>
        <button type="button" aria-pressed={dia === null && !calendario} onClick={() => (cambiar(null, hora), setCalendario(false))} className={chip(dia === null && !calendario)}>
          📥 Sin fecha
        </button>
      </div>
      {calendario && (
        <div className="mt-2">
          <Calendario
            mes={mes}
            seleccionado={dia}
            minimo={hoy}
            cambiarMes={setMes}
            elegir={(d) => {
              conHora(d);
              setCalendario(false);
            }}
          />
        </div>
      )}
      {dia && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-[14px] text-muted">{etiquetaLarga(dia)} · a las</span>
          <label>
            <span className="sr-only">Hora</span>
            <input type="time" value={hora} onChange={(e) => e.target.value && cambiar(dia, e.target.value)} className="min-h-11 rounded-xl border border-white/15 bg-bg px-3 text-[16px]" />
          </label>
          {['09:00', '12:00', '15:00', '18:00'].map((h) => (
            <button key={h} type="button" aria-pressed={hora === h} disabled={dia === hoy && h <= ahoraHora} onClick={() => cambiar(dia, h)} className={`${chip(hora === h)} disabled:opacity-35`}>
              {h}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function ElegirPrevios({ valor, cambiar }: { valor: number[]; cambiar: (v: number[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" aria-pressed={!valor.length} onClick={() => cambiar([])} className={chip(!valor.length)}>
        Solo a la hora
      </button>
      {PREVIOS.map((p) => {
        const activo = valor.includes(p.min);
        return (
          <button
            key={p.min}
            type="button"
            aria-pressed={activo}
            disabled={!activo && valor.length >= 3}
            onClick={() => cambiar(activo ? valor.filter((x) => x !== p.min) : [...valor, p.min].sort((a, b) => b - a))}
            className={`${chip(activo)} disabled:opacity-40`}
          >
            {p.txt} antes
          </button>
        );
      })}
    </div>
  );
}

type Interpretacion = Awaited<ReturnType<typeof arcApi.interpretar>>;

/** Botón +: escribe en lenguaje natural; ARC muestra lo que entendió antes de guardar. */
function Componer({ dia: diaInicial, tema: temaInicial, cerrar, creado }: { dia: string | null; tema: Tema | null; cerrar: () => void; creado: (p: Pendiente) => void }) {
  const hoy = diaLima(Date.now());
  const [texto, setTexto] = useState('');
  const [vista, setVista] = useState<Interpretacion | null>(null);
  // null = lo decide el texto; un valor = lo elegiste con los botones.
  const [fecha, setFecha] = useState<{ dia: string | null; hora: string } | null>(null);
  // Día de la vista desde la que abriste el +: se usa solo si el texto no dice otra fecha (como en Todoist).
  const [sugerida] = useState(() => (diaInicial ? isoLima(diaInicial, diaInicial === hoy ? proximaHora() : '09:00') : null));
  const [tema, setTema] = useState<Tema | null | undefined>(temaInicial ?? undefined);
  const [prioridad, setPrioridad] = useState<Prioridad | undefined>(undefined);
  const [previos, setPrevios] = useState<number[]>([]);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const entrada = useRef<HTMLTextAreaElement>(null);

  useEffect(() => entrada.current?.focus(), []);
  useEffect(() => {
    if (!texto.trim()) return setVista(null);
    const t = setTimeout(() => {
      arcApi.interpretar(texto).then(setVista, () => setVista(null));
    }, 350);
    return () => clearTimeout(t);
  }, [texto]);

  const temaFinal = tema !== undefined ? tema : (vista?.tema ?? null);
  const prioridadFinal = prioridad ?? vista?.prioridad ?? 0;
  const eventoFinal = fecha ? (fecha.dia ? isoLima(fecha.dia, fecha.hora) : null) : (vista?.evento ?? sugerida);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!texto.trim()) return setError('Escribe qué quieres recordar.');
    setOcupado(true);
    setError('');
    try {
      const datos: Record<string, unknown> = { texto };
      if (fecha) datos.evento = eventoFinal;
      else if (sugerida) datos.eventoDefecto = sugerida;
      if (tema !== undefined) datos.tema = tema;
      if (prioridad !== undefined) datos.prioridad = prioridad;
      if (eventoFinal && previos.length) datos.previos = previos;
      creado((await arcApi.crear(datos)).aviso);
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Hoja titulo="Nuevo pendiente" cerrar={cerrar}>
      <form onSubmit={guardar}>
        <label htmlFor="arc-texto" className="sr-only">
          Qué quieres recordar
        </label>
        <textarea
          id="arc-texto"
          ref={entrada}
          value={texto}
          rows={2}
          maxLength={1200}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="Ej.: mañana 10:00 Llamar a BCP #CorpCAENE !alta | llevar la factura"
          className="mt-2 w-full resize-none rounded-2xl border border-white/15 bg-bg px-4 py-3 text-[17px] placeholder:text-muted/70 focus:border-accent focus:outline-none"
        />
        <div aria-live="polite" className="mt-2 flex min-h-8 flex-wrap items-center gap-2 text-[13px]">
          {texto.trim() && (
            <>
              <span className="text-muted">ARC entendió:</span>
              <Pastilla>{eventoFinal ? `🗓 ${cuando(eventoFinal)}` : '📥 Sin fecha'}</Pastilla>
              {temaFinal && <Pastilla color={TEMAS[temaFinal].color}>{`${TEMAS[temaFinal].icono} ${TEMAS[temaFinal].corto}`}</Pastilla>}
              {vista?.trabajo && !temaFinal && <Pastilla>¿De qué empresa? Elige abajo</Pastilla>}
              {prioridadFinal > 0 && <Pastilla color={PRIORIDADES[prioridadFinal].color}>{`⚑ ${PRIORIDADES[prioridadFinal].nombre}`}</Pastilla>}
              {vista?.detalle && <Pastilla>{`📝 ${vista.detalle}`}</Pastilla>}
            </>
          )}
        </div>

        <Etiqueta>Fecha</Etiqueta>
        <ElegirFecha
          dia={eventoFinal ? diaLima(eventoFinal) : null}
          hora={fecha?.hora ?? (eventoFinal ? horaLima(eventoFinal) : '09:00')}
          cambiar={(dia, hora) => setFecha({ dia, hora })}
        />
        {eventoFinal && (
          <>
            <Etiqueta>Aviso por Telegram</Etiqueta>
            <ElegirPrevios valor={previos} cambiar={setPrevios} />
          </>
        )}
        <Etiqueta>Prioridad</Etiqueta>
        <ElegirPrioridad valor={prioridadFinal as Prioridad} cambiar={setPrioridad} />
        <Etiqueta>Tema</Etiqueta>
        <ElegirTema valor={temaFinal} cambiar={setTema} />

        {error && (
          <p role="alert" className="mt-3 text-[14px] text-[var(--arc-p3)]">
            {error}
          </p>
        )}
        <button type="submit" disabled={ocupado || !texto.trim()} className="mt-5 min-h-12 w-full rounded-2xl bg-accent text-[17px] font-semibold text-bg disabled:opacity-50">
          {ocupado ? 'Guardando…' : 'Guardar'}
        </button>
        <p className="mt-3 text-[12px] leading-relaxed text-muted">
          Atajos: fecha y hora (hoy, mañana, viernes, 20/12, 16:45) · tema (#Personal, #Estudios, #CorpCAENE, #CaeneEducacion, #ELE) · prioridad (!alta, !media, !baja) · nota después de « | ».
        </p>
      </form>
    </Hoja>
  );
}

const Pastilla = ({ children, color }: { children: ReactNode; color?: string }) => (
  <span className="rounded-full border px-2.5 py-1" style={{ borderColor: color ? tinte(color, 50) : 'rgb(255 255 255 / 0.15)', color: color ?? undefined }}>
    {children}
  </span>
);

/** Detalle: todo se edita aquí. Las subtareas se guardan al instante; lo demás, con «Guardar cambios». */
function Detalle({
  p,
  cerrar,
  cambiar,
  completar,
  iniciarPomodoro,
  borrado,
}: {
  p: Pendiente;
  cerrar: () => void;
  cambiar: (p: Pendiente) => void;
  completar: (p: Pendiente) => Promise<void>;
  iniciarPomodoro: (p: Pendiente) => void;
  borrado: () => void;
}) {
  const [titulo, setTitulo] = useState(p.titulo);
  const [detalle, setDetalle] = useState(p.detalle ?? '');
  const [tema, setTema] = useState<Tema | null>(p.tema);
  const [frente, setFrente] = useState<string | null>(p.frente ?? null);
  const [prioridad, setPrioridad] = useState<Prioridad>(p.prioridad);
  const [fecha, setFecha] = useState<{ dia: string | null; hora: string }>({
    dia: p.evento ? diaLima(p.evento) : null,
    hora: p.evento ? horaLima(p.evento) : '09:00',
  });
  const [previos, setPrevios] = useState<number[]>(p.previos);
  const [repetir, setRepetir] = useState<Repetir | null>(p.repetir);
  const [pomodoros, setPomodoros] = useState(p.pomodoros);
  const [subtarea, setSubtarea] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const evento = fecha.dia ? isoLima(fecha.dia, fecha.hora) : null;
  const cambios: Record<string, unknown> = {};
  if (titulo.trim() !== p.titulo) cambios.titulo = titulo;
  if ((detalle.trim() || null) !== p.detalle) cambios.detalle = detalle;
  if (tema !== p.tema) cambios.tema = tema;
  if (frente !== (p.frente ?? null)) cambios.frente = frente;
  if (prioridad !== p.prioridad) cambios.prioridad = prioridad;
  if (pomodoros !== p.pomodoros) cambios.pomodoros = pomodoros;
  if (diaHora(evento) !== diaHora(p.evento)) cambios.evento = evento;
  if (evento && JSON.stringify(previos) !== JSON.stringify(p.previos)) cambios.previos = previos;
  if (evento && repetir !== p.repetir) cambios.repetir = repetir;
  const hayCambios = Object.keys(cambios).length > 0;

  async function ejecutar(f: () => Promise<{ aviso: Pendiente }>) {
    setOcupado(true);
    setError('');
    try {
      cambiar((await f()).aviso);
      return true;
    } catch (e) {
      setError(mensajeDe(e));
      return false;
    } finally {
      setOcupado(false);
    }
  }
  async function guardar() {
    if (await ejecutar(() => arcApi.editar(p.id, cambios))) cerrar();
  }
  async function eliminar() {
    if (!window.confirm(`¿Eliminar «${p.titulo}»? No se puede deshacer.`)) return;
    setOcupado(true);
    try {
      await arcApi.borrar(p.id);
      borrado();
    } catch (e) {
      setError(mensajeDe(e));
      setOcupado(false);
    }
  }
  async function agregarSubtarea(e: FormEvent) {
    e.preventDefault();
    if (!subtarea.trim()) return;
    if (await ejecutar(() => arcApi.subtarea(p.id, subtarea))) setSubtarea('');
  }

  const t = tema ? TEMAS[tema] : null;
  return (
    <Hoja titulo="Pendiente" cerrar={cerrar}>
      <div className="mt-2 flex items-start gap-1 rounded-2xl border border-white/10 bg-bg p-2" style={{ boxShadow: t ? `inset 3px 0 0 ${t.color}` : undefined }}>
        <Anillo p={{ ...p, prioridad }} completar={(x) => void completar(x)} />
        <label className="min-w-0 flex-1">
          <span className="sr-only">Título</span>
          <textarea value={titulo} rows={2} maxLength={200} onChange={(e) => setTitulo(e.target.value)} className="w-full resize-none bg-transparent py-2 text-[18px] font-medium focus:outline-none" />
        </label>
      </div>
      {!abierto(p) && <p className="mt-2 text-[14px] text-muted">✓ Completado {p.completado ? cuando(p.completado) : ''}. Toca el círculo para devolverlo a tu lista.</p>}

      <Etiqueta>Fecha</Etiqueta>
      <ElegirFecha dia={fecha.dia} hora={fecha.hora} cambiar={(dia, hora) => setFecha({ dia, hora })} />
      {evento && (
        <>
          <Etiqueta>Aviso por Telegram</Etiqueta>
          <ElegirPrevios valor={previos} cambiar={setPrevios} />
          {previos.length > 0 && <p className="mt-1.5 text-[13px] text-muted">Te aviso {previos.map(textoPrevio).join(', ')} antes y a la hora.</p>}
          <Etiqueta>Repetir</Etiqueta>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={!repetir} onClick={() => setRepetir(null)} className={chip(!repetir)}>
              No se repite
            </button>
            {(Object.keys(REPETIR) as Repetir[]).map((r) => (
              <button key={r} type="button" aria-pressed={repetir === r} onClick={() => setRepetir(r)} className={chip(repetir === r)}>
                ↻ {REPETIR[r]}
              </button>
            ))}
          </div>
        </>
      )}

      <Etiqueta>Prioridad</Etiqueta>
      <ElegirPrioridad valor={prioridad} cambiar={setPrioridad} />
      <Etiqueta>Tema</Etiqueta>
      <ElegirTema valor={tema} cambiar={setTema} />
      <Etiqueta>Frente (Brújula)</Etiqueta>
      <select
        value={frente ?? ''}
        onChange={(e) => setFrente(e.target.value || null)}
        aria-label="Frente estratégico"
        className="min-h-11 w-full rounded-2xl border border-white/15 bg-bg px-3 text-[15px]"
      >
        <option value="">Sin frente</option>
        {FRENTES.map((f) => (
          <option key={f.id} value={f.id}>
            {f.nombre}
          </option>
        ))}
      </select>

      <Etiqueta>Pomodoros</Etiqueta>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center rounded-2xl border border-white/15" role="group" aria-label="Pomodoros estimados">
          <button type="button" onClick={() => setPomodoros(Math.max(0, pomodoros - 1))} aria-label="Uno menos" className="grid h-11 w-11 place-items-center text-[20px]">
            −
          </button>
          <span className="min-w-[7.5rem] text-center text-[15px]">
            ⏱️ {p.pomodoros_hechos} hechos / {pomodoros} est.
          </span>
          <button type="button" onClick={() => setPomodoros(Math.min(50, pomodoros + 1))} aria-label="Uno más" className="grid h-11 w-11 place-items-center text-[20px]">
            +
          </button>
        </div>
        {abierto(p) && (
          <button type="button" onClick={() => iniciarPomodoro(p)} className="min-h-11 flex-1 rounded-2xl bg-accent/15 px-4 text-[15px] font-semibold text-accent">
            ▶ Iniciar Pomodoro
          </button>
        )}
      </div>

      <Etiqueta>
        Subtareas {p.subtareas.length > 0 && `· ${p.subtareas.filter((s) => s.hecho).length}/${p.subtareas.length}`}
      </Etiqueta>
      <ul>
        {p.subtareas.map((s) => (
          <li key={s.id} className="flex items-center gap-1 border-b border-white/5">
            <button
              type="button"
              onClick={() => void ejecutar(() => arcApi.marcarSubtarea(p.id, s.id, !s.hecho))}
              aria-label={s.hecho ? `Desmarcar «${s.texto}»` : `Marcar «${s.texto}»`}
              className="grid h-11 w-11 place-items-center"
            >
              <span className={`grid h-5 w-5 place-items-center rounded-md border-2 text-[12px] font-bold ${s.hecho ? 'border-accent bg-accent text-bg' : 'border-white/30'}`} aria-hidden="true">
                {s.hecho ? '✓' : ''}
              </span>
            </button>
            <span className={`flex-1 text-[15px] ${s.hecho ? 'text-muted line-through' : ''}`}>{s.texto}</span>
            <button type="button" onClick={() => void ejecutar(() => arcApi.borrarSubtarea(p.id, s.id))} aria-label={`Quitar «${s.texto}»`} className="grid h-11 w-11 place-items-center text-muted hover:text-ink">
              ✕
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={agregarSubtarea} className="mt-1 flex gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Nueva subtarea</span>
          <input
            value={subtarea}
            maxLength={200}
            onChange={(e) => setSubtarea(e.target.value)}
            placeholder="+ Añadir una subtarea"
            enterKeyHint="done"
            className="min-h-11 w-full rounded-xl border border-white/10 bg-bg px-3 text-[16px] placeholder:text-muted/70 focus:border-accent focus:outline-none"
          />
        </label>
        <button type="submit" disabled={ocupado || !subtarea.trim()} className="min-h-11 rounded-xl border border-accent/50 px-4 text-[15px] font-semibold text-accent disabled:opacity-40">
          Añadir
        </button>
      </form>

      <Etiqueta>Nota</Etiqueta>
      <label className="block">
        <span className="sr-only">Nota</span>
        <textarea
          value={detalle}
          rows={3}
          maxLength={1000}
          onChange={(e) => setDetalle(e.target.value)}
          placeholder="Añadir una nota…"
          className="w-full resize-y rounded-xl border border-white/10 bg-bg px-3 py-2 text-[16px] placeholder:text-muted/70 focus:border-accent focus:outline-none"
        />
      </label>

      {error && (
        <p role="alert" className="mt-3 text-[14px] text-[var(--arc-p3)]">
          {error}
        </p>
      )}
      <button type="button" disabled={ocupado || !hayCambios || !titulo.trim()} onClick={() => void guardar()} className="mt-5 min-h-12 w-full rounded-2xl bg-accent text-[17px] font-semibold text-bg disabled:opacity-40">
        {ocupado ? 'Guardando…' : hayCambios ? 'Guardar cambios' : 'Sin cambios'}
      </button>
      <button type="button" disabled={ocupado} onClick={() => void eliminar()} className="mt-2 min-h-12 w-full rounded-2xl text-[15px] font-semibold text-[var(--arc-p3)] hover:bg-white/5">
        Eliminar pendiente
      </button>
    </Hoja>
  );
}

/** «2026-12-11 16:45» en Lima, para comparar sin segundos. */
const diaHora = (iso: string | null) => (iso ? `${diaLima(iso)} ${horaLima(iso)}` : null);
