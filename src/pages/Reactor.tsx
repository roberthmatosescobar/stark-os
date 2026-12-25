// REACTOR · finanzas personales (0.21). Inicio, Movimientos, Pagos fijos, Cuentas y Ajustes.
// Cada cifra se abre al tocarla. Todo sale de tus registros: sin cifras de ejemplo.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from '../lib/router';
import { ApiError } from '../lib/api';
import {
  aCentimos,
  csvMovimientos,
  descargar,
  diaMes,
  comoSePago,
  diaSemana,
  enviarMovimiento,
  esDeuda,
  hoyLima,
  MEDIOS,
  nombreMedio,
  nombreMes,
  reactorApi,
  soloMes,
  SEMAFORO,
  soles,
  sumarDias,
  TIPOS_CUENTA,
  useCola,
  useOculto,
  useReactor,
  BASE,
  type CalendarioMes,
  type Categoria,
  type Compromiso,
  type Cuenta,
  type Estado,
  type Medio,
  type Movimiento,
  type PorCobrar,
  type TipoCuenta,
  type TipoMovimiento,
} from '../lib/reactor';

type Vista = 'hoy' | 'movimientos' | 'plan' | 'patrimonio' | 'revision';
// Nombres como en una app de banco: se entienden sin explicación (0.21).
const VISTAS: { id: Vista; nombre: string }[] = [
  { id: 'hoy', nombre: 'Inicio' },
  { id: 'movimientos', nombre: 'Movimientos' },
  { id: 'plan', nombre: 'Pagos fijos' },
  { id: 'patrimonio', nombre: 'Cuentas' },
  { id: 'revision', nombre: 'Ajustes' },
];
const mensajeDe = (e: unknown) => (e instanceof ApiError ? e.message : 'No se pudo completar. Inténtalo de nuevo.');

type Hoja =
  | { tipo: 'registro'; atajo?: { nombre: string; categoria_id: string }; mov?: TipoMovimiento; destino?: string }
  | { tipo: 'alcanza' }
  | { tipo: 'calculo' }
  | { tipo: 'sobre'; id: string }
  | { tipo: 'semana'; n: number }
  | { tipo: 'compromiso'; id: string }
  | { tipo: 'nuevo_compromiso' }
  | { tipo: 'editar_compromiso'; id: string }
  | { tipo: 'movimiento'; mov: Movimiento }
  | { tipo: 'deuda'; id: string }
  | { tipo: 'subio_deuda'; id: string }
  | { tipo: 'cuenta'; cuenta?: Cuenta; tipoInicial?: TipoCuenta }
  | { tipo: 'categoria'; categoria?: Categoria }
  | { tipo: 'por_cobrar'; item?: PorCobrar }
  | { tipo: 'etiqueta'; id: string };

interface Ctx {
  e: Estado;
  oculto: boolean;
  abrir: (h: Hoja) => void;
  recargar: () => Promise<void>;
  avisar: (texto: string, deshacer?: () => Promise<void>) => void;
  irA: (v: Vista) => void;
}

export function Reactor() {
  const params = new URLSearchParams(window.location.search);
  const [vista, setVista] = useState<Vista>((VISTAS.find((v) => v.id === params.get('vista'))?.id as Vista) ?? 'hoy');
  const { estado: e, carga, error, recargar, rechazados, limpiarRechazados } = useReactor();
  const [oculto, alternar] = useOculto(false);
  const [hoja, setHoja] = useState<Hoja | null>(params.get('registrar') ? { tipo: 'registro' } : null);
  const [aviso, setAviso] = useState<{ texto: string; deshacer?: () => Promise<void> } | null>(null);
  const cola = useCola();
  useEffect(() => {
    // «Registrar gasto» desde Hoy abre la hoja una vez; la dirección queda limpia.
    if (new URLSearchParams(window.location.search).has('registrar')) window.history.replaceState(null, '', '/reactor');
  }, []);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(t);
  }, [aviso]);
  const cambiarVista = (v: Vista) => {
    setVista(v);
    // Sin recargar la página: solo se actualiza la dirección para volver a la misma pestaña.
    window.history.replaceState(null, '', v === 'hoy' ? '/reactor' : `/reactor?vista=${v}`);
  };
  const cerrar = useCallback(() => setHoja(null), []);

  if (carga === 'cargando') return <p role="status" className="mt-8 text-center text-muted">Cargando REACTOR…</p>;
  if (carga === 'sin_sesion')
    return (
      <Marco>
        <div className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          <p>Tus finanzas son privadas: entra con tu passkey para verlas.</p>
          <Link to="/perfil" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-accent px-4 font-semibold text-bg">
            Ir a Perfil
          </Link>
        </div>
      </Marco>
    );
  if (carga === 'error' || !e)
    return (
      <Marco>
        <p className="mt-4 rounded-2xl border border-white/10 bg-surface p-4 text-muted">{error || 'No se pudo cargar REACTOR.'}</p>
      </Marco>
    );
  if (!e.configurado) return <Configurar listo={recargar} />;

  const ctx: Ctx = { e, oculto, abrir: setHoja, recargar, avisar: (texto, deshacer) => setAviso({ texto, deshacer }), irA: (v) => (cambiarVista(v), window.scrollTo({ top: 0 })) };
  return (
    <Marco
      ojo={
        <button
          type="button"
          onClick={alternar}
          aria-label={oculto ? 'Mostrar montos' : 'Ocultar montos'}
          aria-pressed={oculto}
          className="grid h-11 w-11 place-items-center rounded-full border border-white/10 bg-surface text-muted"
        >
          <IconoOjo tachado={oculto} />
        </button>
      }
    >
      <nav aria-label="Secciones de REACTOR" className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
        {VISTAS.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-current={vista === v.id ? 'page' : undefined}
            onClick={(ev) => (cambiarVista(v.id), ev.currentTarget.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' }))}
            className={`min-h-10 shrink-0 rounded-full px-4 text-[14px] ${vista === v.id ? 'bg-accent font-semibold text-bg' : 'bg-surface text-muted'}`}
          >
            {v.nombre}
          </button>
        ))}
      </nav>
      {cola.length > 0 && (
        <p role="status" className="mt-3 rounded-xl border border-white/10 bg-surface px-4 py-2.5 text-[14px]" style={{ color: 'var(--arc-p2)' }}>
          ▲ {cola.length === 1 ? '1 registro guardado' : `${cola.length} registros guardados`} en tu iPhone sin señal. Se enviarán al volver la conexión.
        </p>
      )}
      {rechazados.length > 0 && (
        <div role="alert" className="mt-3 rounded-xl border px-4 py-2.5 text-[14px]" style={{ borderColor: 'var(--arc-p3)' }}>
          <p>Estos registros sin señal no se pudieron guardar. Vuelve a registrarlos:</p>
          <ul className="mt-1 list-disc pl-5 text-muted">
            {rechazados.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <button type="button" onClick={limpiarRechazados} className="mt-1 min-h-10 text-accent">
            Entendido
          </button>
        </div>
      )}
      {vista === 'hoy' && <VistaHoy {...ctx} />}
      {vista === 'movimientos' && <VistaMovimientos {...ctx} />}
      {vista === 'plan' && <VistaPlan {...ctx} />}
      {vista === 'patrimonio' && <VistaPatrimonio {...ctx} />}
      {vista === 'revision' && <VistaRevision {...ctx} />}

      {hoja?.tipo === 'registro' && <HojaRegistro ctx={ctx} cerrar={cerrar} atajo={hoja.atajo} tipoInicial={hoja.mov} destinoInicial={hoja.destino} />}
      {hoja?.tipo === 'alcanza' && <HojaAlcanza ctx={ctx} cerrar={cerrar} />}
      {hoja?.tipo === 'calculo' && <HojaCalculo ctx={ctx} cerrar={cerrar} />}
      {hoja?.tipo === 'sobre' && <HojaSobre ctx={ctx} cerrar={cerrar} id={hoja.id} />}
      {hoja?.tipo === 'semana' && <HojaSemana ctx={ctx} cerrar={cerrar} n={hoja.n} />}
      {hoja?.tipo === 'compromiso' && <HojaCompromiso ctx={ctx} cerrar={cerrar} id={hoja.id} />}
      {hoja?.tipo === 'nuevo_compromiso' && <HojaNuevoCompromiso ctx={ctx} cerrar={cerrar} />}
      {hoja?.tipo === 'editar_compromiso' && <HojaNuevoCompromiso ctx={ctx} cerrar={cerrar} editar={ctx.e.compromisos.find((c) => c.id === hoja.id)} />}
      {hoja?.tipo === 'movimiento' && <HojaMovimiento ctx={ctx} cerrar={cerrar} mov={hoja.mov} />}
      {hoja?.tipo === 'deuda' && <HojaDeuda ctx={ctx} cerrar={cerrar} id={hoja.id} />}
      {hoja?.tipo === 'subio_deuda' && <HojaSubioDeuda ctx={ctx} cerrar={cerrar} id={hoja.id} />}
      {hoja?.tipo === 'cuenta' && <HojaCuenta ctx={ctx} cerrar={cerrar} cuenta={hoja.cuenta} tipoInicial={hoja.tipoInicial} />}
      {hoja?.tipo === 'categoria' && <HojaCategoria ctx={ctx} cerrar={cerrar} categoria={hoja.categoria} />}
      {hoja?.tipo === 'por_cobrar' && <HojaPorCobrar ctx={ctx} cerrar={cerrar} item={hoja.item} />}
      {hoja?.tipo === 'etiqueta' && <HojaEtiqueta ctx={ctx} cerrar={cerrar} id={hoja.id} />}

      {aviso && (
        <div role="status" className="fixed inset-x-0 bottom-[calc(var(--nav-height)+var(--safe-bottom)+12px)] z-30 mx-auto flex max-w-xl items-center gap-3 px-4">
          <div className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-card px-4 py-3 shadow-lg">
            <span className="flex-1 text-[14px]">{aviso.texto}</span>
            {aviso.deshacer && (
              <button
                type="button"
                className="min-h-10 rounded-full px-3 text-[14px] font-semibold text-accent"
                onClick={() => {
                  const d = aviso.deshacer!;
                  setAviso(null);
                  void d().then(recargar);
                }}
              >
                Deshacer
              </button>
            )}
          </div>
        </div>
      )}
    </Marco>
  );
}

function Marco({ children, ojo }: { children: ReactNode; ojo?: ReactNode }) {
  return (
    <>
      <header className="pt-5">
        <div className="flex items-center justify-between">
          <Link to="/explorar" className="text-[14px] text-accent">
            ← Mi espacio
          </Link>
          {ojo}
        </div>
        <h1 className="mt-2 font-display text-[38px] font-semibold leading-none">REACTOR</h1>
        <p className="mt-1.5 text-[15px] text-muted">Tu dinero con destino.</p>
      </header>
      {children}
    </>
  );
}

// ═══ INICIO ════════════════════════════════════════════════════════════════════
// Orden como en una app de banco (0.21): arriba lo que miras cada día, abajo lo que revisas a fin de mes.
function VistaHoy(ctx: Ctx) {
  const { e, oculto, abrir, recargar, avisar, irA } = ctx;
  const r = e.resumen;
  const libre = r.calculo.efectivo > 0 ? Math.max(0, Math.min(100, Math.round((r.disponible / r.calculo.efectivo) * 100))) : 0;
  const negativo = r.disponible < 0;
  const maxSemana = Math.max(1, ...r.semanas.map((s) => s.total));
  return (
    <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3.5">
      <ModoSalida e={e} recargar={recargar} avisar={avisar} soloActivo />

      <button type="button" onClick={() => abrir({ tipo: 'calculo' })} className="glow-border rounded-3xl bg-surface p-5 text-left">
        <div className="flex items-center gap-4">
          <Anillo pct={libre} etiqueta={negativo ? 'faltan' : 'libre'} alerta={negativo} />
          <div className="min-w-0">
            <p className="text-[13px] text-muted">{negativo ? 'Te falta para cubrir tus pagos' : 'Disponible para gastar'}</p>
            <p className="mt-0.5 text-[32px] font-extrabold leading-tight tracking-tight tabular-nums" style={negativo ? { color: 'var(--arc-p3)' } : undefined}>
              {soles(Math.abs(r.disponible), oculto)}
            </p>
            <p className="text-[13px] text-muted">hasta el {diaMes(r.corte)}</p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Dato titulo="En tus cuentas" valor={soles(r.calculo.efectivo, oculto)} />
          <Dato titulo={`Pagos hasta el ${diaMes(r.corte)}`} valor={soles(r.calculo.pendientes + r.calculo.reserva_tarjetas, oculto)} />
          <Dato titulo="Por día" valor={soles(r.por_dia, oculto)} />
          <Dato titulo="Días restantes" valor={String(r.dias)} />
        </div>
        {r.calculo.por_confirmar > 0 && (
          <p className="mt-3 text-[13px]" style={{ color: 'var(--arc-p2)' }}>
            ▲ {r.calculo.por_confirmar === 1 ? '1 pago' : `${r.calculo.por_confirmar} pagos`} con monto por confirmar: aún no se restan.
          </p>
        )}
        {negativo && r.por_cobrar > 0 && (
          <p className="mt-3 text-[13px] text-muted">Cuando registres lo que esperas cobrar ({soles(r.por_cobrar, oculto)}), este número se actualiza.</p>
        )}
        <p className="mt-3 text-[13px] text-accent">Ver cómo se calcula →</p>
      </button>

      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2.5">
        <button type="button" onClick={() => abrir({ tipo: 'registro' })} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-accent text-[17px] font-bold text-bg">
          <span aria-hidden="true" className="text-[22px] leading-none">+</span> Registrar
        </button>
        <button type="button" onClick={() => abrir({ tipo: 'alcanza' })} className="min-h-14 rounded-2xl border border-accent/50 px-4 text-[15px] font-semibold text-accent">
          ¿Me alcanza?
        </button>
      </div>
      {e.atajos.length > 0 && (
        <div className="min-w-0">
          <p className="mb-1.5 px-1 text-[12px] text-muted">Gastos hormiga · un toque y escribes el monto</p>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4">
            {e.atajos.map((a) => (
              <button key={a.nombre} type="button" onClick={() => abrir({ tipo: 'registro', atajo: a })} className="min-h-11 shrink-0 rounded-xl border border-white/10 bg-surface px-4 text-[14px]">
                {a.nombre}
              </button>
            ))}
          </div>
        </div>
      )}
      <ModoSalida e={e} recargar={recargar} avisar={avisar} soloInactivo />

      <Seccion titulo="Próximos pagos" extra={e.compromisos.some((c) => c.activo) ? 'toca uno para ver su historial' : undefined}>
        {e.compromisos.some((c) => c.activo) ? (
          <PagosDelMes ctx={ctx} />
        ) : (
          <p className="text-[14px] text-muted">
            Aún no tienes pagos fijos.{' '}
            <button type="button" onClick={() => abrir({ tipo: 'nuevo_compromiso' })} className="text-accent">
              Agrega tus juntas, Gym o Benji
            </button>
            .
          </p>
        )}
      </Seccion>

      <Seccion titulo="Gasto del día a día" extra="toca una semana">
        <div className={`flex h-40 items-end ${r.semanas.length > 4 ? 'gap-1.5' : 'gap-3'}`} role="group" aria-label="Gasto por semana del mes, de lunes a domingo">
          {r.semanas.map((s) => (
            <button
              key={s.n}
              type="button"
              disabled={s.futura}
              onClick={() => abrir({ tipo: 'semana', n: s.n })}
              aria-label={`Semana ${s.n}, del ${diaMes(s.desde)} al ${diaMes(s.hasta)}: ${soles(s.total, oculto)}`}
              className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5 disabled:opacity-60"
            >
              <span className="whitespace-nowrap text-[11px] text-muted tabular-nums">{s.futura ? '—' : soles(s.total, oculto).replace('S/ ', '')}</span>
              <span
                className="w-full rounded-t-lg rounded-b-sm"
                style={{ height: s.futura || !s.total ? 4 : Math.max(8, (s.total / maxSemana) * 96), background: s.futura ? 'color-mix(in srgb, var(--color-white) 8%, transparent)' : s.hasta >= r.hoy && s.desde <= r.hoy ? 'rgb(var(--acento-rgb) / 0.55)' : 'var(--color-accent)' }}
              />
              <span className="text-center leading-tight">
                <span className="block text-[12px] text-muted">Sem {s.n}</span>
                <span className="block whitespace-nowrap text-[10px] text-muted/80">
                  {s.desde === s.hasta ? Number(s.desde.slice(8)) : `${Number(s.desde.slice(8))}–${Number(s.hasta.slice(8))}`}
                </span>
              </span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-[12px] text-muted">Semanas de lunes a domingo, en soles. No incluye juntas ni pagos fijos: solo lo que gastas cada día.</p>
      </Seccion>

      {r.sobres.length > 0 && (
        <Seccion titulo="Tus sobres" extra={`va el ${r.ritmo}% del mes`}>
          <ul className="divide-y divide-white/5">
            {r.sobres.map((s) => (
              <li key={s.categoria_id}>
                <button type="button" onClick={() => abrir({ tipo: 'sobre', id: s.categoria_id })} className="block w-full py-2.5 text-left">
                  <BarraSobre s={s} oculto={oculto} ritmo={r.ritmo} />
                </button>
              </li>
            ))}
          </ul>
        </Seccion>
      )}

      <section aria-label="Tu plata" className="grid gap-2.5">
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" onClick={() => irA('patrimonio')} className="text-left">
            <Dato titulo="Tengo ›" valor={soles(r.tengo, oculto)} grande />
          </button>
          <button type="button" onClick={() => irA('patrimonio')} className="text-left">
            <Dato titulo="Debo ›" valor={soles(r.debo, oculto)} grande />
          </button>
        </div>
        <FilaPorCobrar e={e} oculto={oculto} abrir={abrir} />
      </section>

      {r.etiquetas.length > 0 && (
        <Seccion titulo="Para quién" extra={`en ${soloMes(r.hoy)}`}>
          <ul className="divide-y divide-white/5">
            {r.etiquetas.map((t) => (
              <li key={t.etiqueta_id}>
                <button type="button" onClick={() => abrir({ tipo: 'etiqueta', id: t.etiqueta_id })} className="flex w-full items-center justify-between gap-3 py-2.5 text-left">
                  <span>
                    <span className="block text-[15px] font-semibold">{t.nombre}</span>
                    <span className="block text-[12px] text-muted">
                      {t.gastos} {t.gastos === 1 ? 'gasto' : 'gastos'}
                      {t.mes_anterior > 0 ? ` · mes pasado ${soles(t.mes_anterior, oculto)}` : ''}
                    </span>
                  </span>
                  <span className="text-[17px] font-bold tabular-nums">{soles(t.total, oculto)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Seccion>
      )}
    </div>
  );
}

/** Todas las cuotas de un mes, pagadas o no, y los meses que vienen para programarte (0.22). */
const sumarMes = (m: string, n: number) => {
  const t = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
function etiquetaMes(m: string, hoyMes: string) {
  if (m === hoyMes) return 'Este mes';
  const corto = new Intl.DateTimeFormat('es-PE', { month: 'short', timeZone: 'UTC' }).format(new Date(`${m}-01T00:00:00Z`)).replace('.', '');
  const nombre = corto.charAt(0).toLocaleUpperCase('es') + corto.slice(1);
  return m.slice(0, 4) === hoyMes.slice(0, 4) ? nombre : `${nombre} ${m.slice(0, 4)}`;
}
function PagosDelMes({ ctx, completo }: { ctx: Ctx; completo?: boolean }) {
  const { e, oculto, abrir } = ctx;
  const hoyMes = e.resumen.hoy.slice(0, 7);
  const meses = useMemo(() => Array.from({ length: completo ? 12 : 4 }, (_, i) => sumarMes(hoyMes, i)), [hoyMes, completo]);
  const [mes, setMes] = useState(hoyMes);
  const [cal, setCal] = useState<CalendarioMes | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let vivo = true;
    setError('');
    reactorApi
      .calendario(mes)
      .then((r) => vivo && setCal(r.calendario))
      .catch((err) => vivo && setError(mensajeDe(err)));
    return () => {
      vivo = false;
    };
  }, [mes, e]);
  const actual = cal?.mes === mes ? cal : null;
  const esteMes = mes === hoyMes;
  const [filtro, setFiltro] = useState<'todo' | 'pagado' | 'falta'>('todo');
  const cuotas = (actual?.cuotas ?? []).filter((q) => filtro === 'todo' || (filtro === 'pagado' ? !!q.pagada : !q.pagada));
  return (
    <div className="min-w-0">
      <div className="-mx-1 flex min-w-0 gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Mes">
        {meses.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mes === m}
            onClick={() => (setMes(m), setFiltro('todo'))}
            className={`min-h-9 shrink-0 rounded-full border px-3 text-[13px] ${mes === m ? 'border-accent bg-accent/15 font-semibold text-accent' : 'border-white/15 text-muted'}`}
          >
            {etiquetaMes(m, hoyMes)}
          </button>
        ))}
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-[14px]" style={{ color: 'var(--arc-p3)' }}>
          {error}
        </p>
      ) : !actual ? (
        <p className="mt-3 text-[14px] text-muted">Cargando…</p>
      ) : (
        <>
          {/* Resumen del mes como en una app de banco (0.22.1): el total en grande, una barra de avance y dos botones
              que filtran la lista. Tocar uno muestra solo esas cuotas; tocarlo otra vez vuelve a mostrar todo. */}
          <div className="mt-3 rounded-2xl bg-card p-3.5">
            <button type="button" aria-pressed={filtro === 'todo'} onClick={() => setFiltro('todo')} className="block w-full text-left">
              <span className="block text-[12px] text-muted">Total de {soloMes(`${mes}-01`)} · {actual.cuotas.length} {actual.cuotas.length === 1 ? 'cuota' : 'cuotas'}</span>
              <span className="block whitespace-nowrap text-[24px] font-extrabold leading-tight tabular-nums">{soles(actual.total, oculto)}</span>
            </button>
            <div className="mt-2.5 h-2 overflow-hidden rounded-full" style={{ background: 'color-mix(in srgb, var(--color-white) 8%, transparent)' }} aria-hidden="true">
              <div className="h-full rounded-full" style={{ width: `${actual.total ? Math.round((actual.pagado / actual.total) * 100) : 0}%`, background: 'var(--arc-p1)' }} />
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              {(
                [
                  ['pagado', 'Pagado', actual.pagado, actual.cuotas.filter((q) => q.pagada).length, 'var(--arc-p1)'],
                  ['falta', 'Falta pagar', actual.falta, actual.cuotas.filter((q) => !q.pagada).length, actual.cuotas.some((q) => q.vencido) ? 'var(--arc-p3)' : 'var(--color-accent)'],
                ] as const
              ).map(([id, titulo, monto, n, col]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filtro === id}
                  onClick={() => setFiltro(filtro === id ? 'todo' : id)}
                  className={`min-w-0 rounded-xl border px-3 py-2 text-left ${filtro === id ? 'border-accent bg-accent/10' : 'border-white/10'}`}
                >
                  <span className="flex items-center gap-1.5 text-[12px] text-muted">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: col }} aria-hidden="true" />
                    {titulo} · {n}
                  </span>
                  <span className="block truncate text-[17px] font-bold tabular-nums">{soles(monto, oculto)}</span>
                </button>
              ))}
            </div>
          </div>
          {actual.por_confirmar > 0 && (
            <p className="mt-2 text-[12px]" style={{ color: 'var(--arc-p2)' }}>
              ▲ {actual.por_confirmar === 1 ? '1 pago' : `${actual.por_confirmar} pagos`} con monto por confirmar: no se suman hasta que los pagues.
            </p>
          )}
          {filtro !== 'todo' && (
            <p className="mt-3 flex items-center justify-between text-[13px] text-muted">
              <span>{filtro === 'pagado' ? 'Solo lo que ya pagaste' : 'Solo lo que falta pagar'}</span>
              <button type="button" onClick={() => setFiltro('todo')} className="text-accent">
                Ver todo
              </button>
            </p>
          )}
          {cuotas.length ? (
            <ul className="mt-2 divide-y divide-white/5">
              {cuotas.map((q) => {
                const estado = q.pagada
                  ? { t: `✓ Pagado el ${diaMes(q.pagada.fecha)}`, col: 'var(--arc-p1)' }
                  : q.vencido
                    ? { t: 'Vencido', col: 'var(--arc-p3)' }
                    : q.monto === null
                      ? { t: '▲ Monto por confirmar', col: 'var(--arc-p2)' }
                      : esteMes && q.fecha <= e.resumen.corte
                        ? { t: 'Reservado en tu Disponible', col: 'var(--arc-p1)' }
                        : { t: q.flexible ? 'Por pagar · fecha aproximada' : 'Por pagar', col: 'var(--color-accent)' };
                return (
                  <li key={`${q.compromiso_id}-${q.fecha}`}>
                    <button type="button" onClick={() => abrir({ tipo: 'compromiso', id: q.compromiso_id })} className="flex w-full items-center gap-3 py-2.5 text-left">
                      <Fecha f={q.fecha} aprox={q.flexible} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold">{q.nombre}</span>
                        <span className="block text-[12px]" style={{ color: estado.col }}>
                          {estado.t}
                        </span>
                      </span>
                      <span className={`text-[15px] tabular-nums ${q.pagada ? 'text-muted' : ''}`}>
                        {q.pagada ? soles(q.pagada.monto, oculto) : q.monto === null ? <span className="text-muted">Por confirmar</span> : soles(q.monto, oculto)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-[14px] text-muted">
              {filtro === 'pagado' ? `Aún no pagas nada de ${soloMes(`${mes}-01`)}.` : filtro === 'falta' ? `Ya pagaste todo lo de ${soloMes(`${mes}-01`)}.` : `No tienes pagos fijos en ${soloMes(`${mes}-01`)}.`}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Anillo({ pct, etiqueta, alerta }: { pct: number; etiqueta: string; alerta?: boolean }) {
  const c = 2 * Math.PI * 46;
  return (
    <svg width="112" height="112" viewBox="0 0 112 112" role="img" aria-label={`${pct}% ${etiqueta}`} className="shrink-0">
      <circle cx="56" cy="56" r="46" fill="none" stroke="color-mix(in srgb, var(--color-white) 8%, transparent)" strokeWidth="11" />
      <circle cx="56" cy="56" r="46" fill="none" stroke={alerta ? 'var(--arc-p3)' : 'var(--color-accent)'} strokeWidth="11" strokeLinecap="round" strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 56 56)" />
      <text x="56" y="54" textAnchor="middle" fill="var(--color-ink)" fontSize="20" fontWeight="700">
        {alerta ? '!' : `${pct}%`}
      </text>
      <text x="56" y="72" textAnchor="middle" fill="var(--color-muted)" fontSize="11">
        {etiqueta}
      </text>
    </svg>
  );
}

function BarraSobre({ s, oculto, ritmo }: { s: Estado['resumen']['sobres'][number]; oculto: boolean; ritmo: number }) {
  const sem = SEMAFORO[s.estado];
  return (
    <>
      <span className="flex justify-between gap-2 text-[15px]">
        <span className="font-semibold">{s.nombre}</span>
        <span className="tabular-nums">
          {soles(s.gastado, oculto)} <span className="text-muted">de {soles(s.limite, oculto)}</span>
        </span>
      </span>
      <span className="relative mt-1.5 block h-2 rounded-full bg-white/10">
        <span className="block h-full rounded-full" style={{ width: `${Math.min(100, s.pct)}%`, background: sem.color }} />
        <span className="absolute -top-1 h-4 w-0.5 bg-ink/80" style={{ left: `${ritmo}%` }} aria-hidden="true" />
      </span>
      <span className="mt-1 block text-[12px]" style={{ color: sem.color }}>
        {sem.icono} {sem.texto} · {s.pct}%{s.queda < 0 ? ` · te pasaste ${soles(-s.queda, oculto)}` : ''}
      </span>
    </>
  );
}

// ═══ MOVIMIENTOS ═══════════════════════════════════════════════════════════════
function VistaMovimientos({ e, oculto, abrir }: Ctx) {
  const [mes, setMes] = useState(hoyLima().slice(0, 7));
  const [buscar, setBuscar] = useState('');
  const [tipo, setTipo] = useState<'todo' | TipoMovimiento>('todo');
  const [movs, setMovs] = useState<Movimiento[] | null>(null);
  useEffect(() => {
    setMovs(null);
    const fin = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();
    reactorApi
      .movimientos({ desde: `${mes}-01`, hasta: `${mes}-${fin}` })
      .then((r) => setMovs(r.movimientos))
      .catch(() => setMovs([]));
  }, [mes, e]);
  const cat = (id: string | null) => e.categorias.find((c) => c.id === id)?.nombre;
  const cuenta = (id: string | null) => e.cuentas.find((c) => c.id === id)?.nombre ?? '';
  const q = buscar.trim().toLocaleLowerCase('es');
  const visibles = (movs ?? []).filter(
    (m) => (tipo === 'todo' || m.tipo === tipo) && (!q || [m.concepto, cat(m.categoria_id) ?? '', cuenta(m.cuenta_id)].some((t) => t.toLocaleLowerCase('es').includes(q))),
  );
  const porDia = agrupar(visibles);
  const total = (t: TipoMovimiento) => visibles.filter((m) => m.tipo === t).reduce((a, m) => a + m.monto, 0);
  // El total de cada día sigue al filtro: con «Ingresos» suma ingresos; con «Todo», lo gastado.
  const tipoDia: TipoMovimiento = tipo === 'todo' ? 'gasto' : tipo;
  const vacio = !movs?.length
    ? 'Sin movimientos este mes.'
    : q
      ? 'Nada coincide con tu búsqueda.'
      : { gasto: 'Sin gastos este mes.', ingreso: 'Sin ingresos este mes.', transferencia: 'No moviste plata entre tus cuentas este mes.', todo: 'Sin movimientos este mes.' }[tipo];
  const mover = (n: number) => {
    const d = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + n, 1));
    setMes(d.toISOString().slice(0, 7));
  };
  return (
    <div className="mt-4">
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => mover(-1)} aria-label="Mes anterior" className="grid h-11 w-11 place-items-center rounded-full bg-surface">
          ‹
        </button>
        <p className="font-display text-[20px] font-semibold">{nombreMes(`${mes}-01`)}</p>
        <button type="button" onClick={() => mover(1)} disabled={mes >= hoyLima().slice(0, 7)} aria-label="Mes siguiente" className="grid h-11 w-11 place-items-center rounded-full bg-surface disabled:opacity-40">
          ›
        </button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <Dato titulo={q ? `Gastos con «${buscar.trim()}»` : 'Gastos'} valor={soles(total('gasto'), oculto)} />
        <Dato titulo={q ? `Ingresos con «${buscar.trim()}»` : 'Ingresos'} valor={soles(total('ingreso'), oculto)} />
      </div>
      <label className="mt-3 block">
        <span className="sr-only">Buscar movimientos</span>
        <input value={buscar} onChange={(ev) => setBuscar(ev.target.value)} type="search" placeholder="Buscar por concepto, categoría o cuenta" className="campo" />
      </label>
      <div className="-mx-4 mt-2 flex min-w-0 gap-2 overflow-x-auto px-4" role="group" aria-label="Tipo de movimiento">
        {(['todo', 'gasto', 'ingreso', 'transferencia'] as const).map((t) => (
          <button key={t} type="button" aria-pressed={tipo === t} onClick={() => setTipo(t)} className={`min-h-10 shrink-0 rounded-full border px-3.5 text-[14px] ${tipo === t ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}>
            {{ todo: 'Todo', gasto: 'Gastos', ingreso: 'Ingresos', transferencia: 'Entre cuentas' }[t]}
          </button>
        ))}
      </div>
      {movs === null ? (
        <p className="mt-6 text-center text-muted">Cargando…</p>
      ) : porDia.length ? (
        porDia.map(([dia, lista]) => (
          <section key={dia} className="mt-4">
            <h3 className="flex justify-between px-1 text-[12px] uppercase tracking-[0.06em] text-muted">
              <span>{diaSemana(dia)}</span>
              <span>{soles(lista.filter((m) => m.tipo === tipoDia).reduce((a, m) => a + m.monto, 0), oculto)}</span>
            </h3>
            <ul className="mt-1 divide-y divide-white/5 rounded-2xl bg-surface px-4">
              {lista.map((m) => (
                <FilaMovimiento key={m.id} m={m} e={e} oculto={oculto} abrir={() => abrir({ tipo: 'movimiento', mov: m })} />
              ))}
            </ul>
          </section>
        ))
      ) : (
        <p className="mt-6 rounded-2xl bg-surface p-4 text-center text-muted">{vacio}</p>
      )}
    </div>
  );
}

function agrupar(movs: Movimiento[]): [string, Movimiento[]][] {
  const m = new Map<string, Movimiento[]>();
  for (const x of movs) m.set(x.fecha, [...(m.get(x.fecha) ?? []), x]);
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
}

function FilaMovimiento({ m, e, oculto, abrir, conFecha }: { m: Movimiento; e: Estado; oculto: boolean; abrir: () => void; conFecha?: boolean }) {
  const cat = e.categorias.find((c) => c.id === m.categoria_id)?.nombre;
  const cuenta = (id: string | null) => e.cuentas.find((c) => c.id === id)?.nombre ?? '';
  const etiqueta = e.etiquetas.find((t) => t.id === m.etiqueta_id);
  const detalle = [
    conFecha && diaMes(m.fecha),
    ...(m.tipo === 'transferencia' ? [`${cuenta(m.cuenta_id)} → ${cuenta(m.destino_id)}`] : [cat, comoSePago(m.medio) || cuenta(m.cuenta_id), etiqueta && `con ${etiqueta.nombre}`]),
  ]
    .filter(Boolean)
    .join(' · ');
  const signo = m.tipo === 'gasto' ? '− ' : m.tipo === 'ingreso' ? '+ ' : '';
  return (
    <li>
      <button type="button" onClick={abrir} className="flex w-full items-center justify-between gap-3 py-2.5 text-left">
        <span className="min-w-0">
          <span className="block truncate text-[15px]">{m.concepto}</span>
          <span className="block truncate text-[12px] text-muted">{detalle}</span>
        </span>
        <span className="shrink-0 text-[15px] tabular-nums" style={m.tipo === 'ingreso' ? { color: 'var(--arc-p1)' } : undefined}>
          {oculto ? 'S/ ••••' : `${signo}${soles(m.monto)}`}
        </span>
      </button>
    </li>
  );
}

// ═══ PLAN ══════════════════════════════════════════════════════════════════════
function VistaPlan(ctx: Ctx) {
  const { e, oculto, abrir } = ctx;
  const r = e.resumen;
  const activos = e.compromisos.filter((c) => c.activo);
  return (
    <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3.5">
      {activos.length > 0 && (
        <Seccion titulo="Pagos del mes" extra="elige un mes para programarte">
          <PagosDelMes ctx={ctx} completo />
        </Seccion>
      )}
      <Seccion titulo="Tus pagos fijos" extra="toca uno para ver o editar">
        {activos.length ? (
          <ul className="divide-y divide-white/5">
            {activos.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => abrir({ tipo: 'compromiso', id: c.id })} className="flex w-full items-center gap-3 py-2.5 text-left">
                  {c.proxima ? <Fecha f={c.proxima} aprox={!!c.flexible} /> : <span className="w-11" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{c.nombre}</span>
                    <span className="block text-[12px] text-muted">
                      {frecuencia(c.dias)}
                      {c.flexible ? ' · fecha aproximada' : ''}
                      {c.hasta ? ` · cierra el ${diaMes(c.hasta)}` : ''} · {c.pagadas} {c.pagadas === 1 ? 'pago' : 'pagos'}
                    </span>
                    {(() => {
                      // Cada cuota pendiente hasta el corte, también la de fin de mes de una junta quincenal.
                      const pend = r.pendientes.filter((p) => p.compromiso_id === c.id);
                      return pend.length > 0 ? (
                        <span className="block text-[12px]" style={{ color: pend.some((p) => p.vencido) ? 'var(--arc-p3)' : 'var(--color-accent)' }}>
                          Por pagar: {pend.map((p) => diaMes(p.fecha)).join(' · ')}
                        </span>
                      ) : null;
                    })()}
                  </span>
                  <span className="text-[15px] tabular-nums">{c.monto === null ? <span className="text-muted">Varía</span> : soles(c.monto, oculto)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[14px] text-muted">Todavía no hay pagos fijos.</p>
        )}
        <button type="button" onClick={() => abrir({ tipo: 'nuevo_compromiso' })} className="mt-3 min-h-11 w-full rounded-xl border border-accent/50 font-semibold text-accent">
          + Agregar pago fijo
        </button>
      </Seccion>
    </div>
  );
}
const diasTarde = (m: Movimiento) => Math.round((Date.parse(m.fecha) - Date.parse(m.periodo!)) / 86_400_000);
const frecuencia = (dias: number[]) => (dias.length === 2 ? `Quincenal · días ${dias[0]} y ${dias[1] === 31 ? 'último' : dias[1]}` : `Mensual · día ${dias[0] === 31 ? 'último' : dias[0]}`);

// ═══ CUENTAS (antes «Patrimonio») ═════════════════════════════════════════════
function VistaPatrimonio({ e, oculto, abrir }: Ctx) {
  const r = e.resumen;
  const activas = e.cuentas.filter((c) => !c.archivada);
  const cuentas = activas.filter((c) => c.tipo !== 'persona');
  const deudas = activas.filter((c) => c.tipo === 'persona');
  return (
    <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3.5">
      <div className="grid grid-cols-2 gap-2.5">
        <Dato titulo="Tengo" valor={soles(r.tengo, oculto)} grande />
        <Dato titulo="Debo" valor={soles(r.debo, oculto)} grande />
      </div>
      <Seccion titulo="Tus cuentas">
        <ul className="divide-y divide-white/5">
          {cuentas.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => abrir({ tipo: 'cuenta', cuenta: c })} className="flex w-full items-center justify-between gap-3 py-2.5 text-left">
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-semibold">{c.nombre}</span>
                  <span className="block text-[12px] text-muted">
                    {TIPOS_CUENTA.find((t) => t.id === c.tipo)?.nombre}
                    {c.tipo === 'ahorro' ? ' · fuera del Disponible' : c.tipo === 'credito' ? (c.en_disponible ? ' · se reserva su pago' : ' · su pago no se reserva') : c.en_disponible ? '' : ' · fuera del Disponible'}
                  </span>
                </span>
                <span className="text-[15px] tabular-nums">{c.tipo === 'credito' ? `Debes ${soles(c.saldo, oculto)}` : soles(c.saldo, oculto)}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button type="button" onClick={() => abrir({ tipo: 'registro', mov: 'transferencia' })} className="min-h-11 rounded-xl border border-white/15 text-[14px] font-semibold">
            Mover entre cuentas
          </button>
          <button type="button" onClick={() => abrir({ tipo: 'cuenta' })} className="min-h-11 rounded-xl border border-accent/50 text-[14px] font-semibold text-accent">
            + Agregar cuenta
          </button>
        </div>
        <p className="mt-2 text-[12px] text-muted">Pagar la tarjeta es «Mover entre cuentas» hacia la tarjeta: baja tu caja y tu deuda, sin contarse como gasto otra vez.</p>
      </Seccion>
      <Seccion titulo="Le debo a" extra={deudas.length ? `falta ${soles(deudas.reduce((a, c) => a + Math.max(0, c.saldo), 0), oculto)}` : undefined}>
        {deudas.length ? (
          <ul className="divide-y divide-white/5">
            {deudas.map((c) => (
              <li key={c.id} className="py-2.5">
                <button type="button" onClick={() => abrir({ tipo: 'deuda', id: c.id })} className="flex w-full items-center justify-between gap-3 text-left">
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold">{c.nombre}</span>
                    <span className="block text-[12px] text-muted">
                      {c.fecha_inicio ? `Desde el ${diaMes(c.fecha_inicio)} · ` : ''}
                      {c.saldo <= 0 ? 'Pagada' : c.fecha_meta ? `meta: ${diaMes(c.fecha_meta)}` : 'toca para ver el historial'}
                      {c.en_disponible ? ' · se reserva en tu Disponible' : ''}
                    </span>
                  </span>
                  <span className="text-[15px] tabular-nums">{soles(Math.max(0, c.saldo), oculto)}</span>
                </button>
                {c.saldo > 0 && (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => abrir({ tipo: 'registro', mov: 'transferencia', destino: c.id })} className="min-h-10 rounded-xl bg-accent text-[14px] font-semibold text-bg">
                      Pagar una parte
                    </button>
                    <button type="button" onClick={() => abrir({ tipo: 'subio_deuda', id: c.id })} className="min-h-10 rounded-xl border border-white/15 text-[14px]">
                      Subió la deuda
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[14px] text-muted">Préstamos de personas (tu mamá, un amigo): los pagas por partes y ves cuánto te falta.</p>
        )}
        <button type="button" onClick={() => abrir({ tipo: 'cuenta', tipoInicial: 'persona' })} className="mt-3 min-h-11 w-full rounded-xl border border-accent/50 font-semibold text-accent">
          + Agregar a quién le debo
        </button>
      </Seccion>
      <Seccion titulo="Por cobrar" extra="no suma a tu Disponible">
        {e.por_cobrar.length ? (
          <ul className="divide-y divide-white/5">
            {e.por_cobrar.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => abrir({ tipo: 'por_cobrar', item: p })} className="flex w-full items-center justify-between gap-3 py-2.5 text-left">
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold">{p.concepto}</span>
                    <span className="block text-[12px] text-muted">
                      {p.fecha_esperada ? `Esperado el ${diaMes(p.fecha_esperada)}` : 'Sin fecha'}
                      {p.cobrado_total > 0 ? ` · ya cobraste ${soles(p.cobrado_total, oculto)}` : ''}
                    </span>
                  </span>
                  <span className="text-[15px] tabular-nums">{soles(p.monto, oculto)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[14px] text-muted">Nada pendiente de cobrar.</p>
        )}
        <button type="button" onClick={() => abrir({ tipo: 'por_cobrar' })} className="mt-3 min-h-11 w-full rounded-xl border border-accent/50 font-semibold text-accent">
          + Agregar lo que esperas cobrar
        </button>
      </Seccion>
    </div>
  );
}

// ═══ REVISIÓN (ajustes y respaldo) ═════════════════════════════════════════════
function VistaRevision({ e, oculto, abrir, recargar, avisar }: Ctx) {
  const [vista, setVista] = useState<null | { respaldo: unknown; resumen: { cuentas: number; categorias: number; compromisos: number; movimientos: number; exportado: string } }>(null);
  const [error, setError] = useState('');
  const [corte, setCorte] = useState(e.resumen.corte_manual ? e.resumen.corte : '');
  const activas = e.categorias.filter((c) => !c.archivada);
  const fecha = hoyLima();

  const bajarJson = async () => {
    const { respaldo } = await reactorApi.respaldo();
    descargar(`reactor-respaldo-${fecha}.json`, JSON.stringify(respaldo, null, 2), 'application/json');
  };
  const bajarCsv = async () => {
    const { respaldo } = await reactorApi.respaldo();
    descargar(`reactor-movimientos-${fecha}.csv`, csvMovimientos(respaldo.movimientos, e.cuentas, e.categorias), 'text/csv;charset=utf-8');
  };
  const elegirArchivo = async (f: File | undefined) => {
    setError('');
    if (!f) return;
    try {
      const respaldo = JSON.parse(await f.text());
      const r = await reactorApi.restaurar(respaldo, false);
      setVista({ respaldo, resumen: r.vista });
    } catch (err) {
      setError(err instanceof SyntaxError ? 'El archivo no es un respaldo válido.' : mensajeDe(err));
    }
  };
  const guardarCorte = async (valor: string | null) => {
    try {
      await reactorApi.config({ corte: valor });
      await recargar();
      avisar(valor ? `Fecha de corte: ${diaMes(valor)}.` : 'Fecha de corte: fin de mes.');
    } catch (err) {
      setError(mensajeDe(err));
    }
  };
  return (
    <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3.5">
      <Seccion titulo="Sobres y categorías">
        <ul className="divide-y divide-white/5">
          {activas.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => abrir({ tipo: 'categoria', categoria: c })} className="flex w-full items-center justify-between py-2.5 text-left">
                <span className="text-[15px]">{c.nombre}</span>
                <span className="text-[14px] text-muted">{c.limite_mes ? `${soles(c.limite_mes, oculto)} al mes` : 'Sin sobre'}</span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => abrir({ tipo: 'categoria' })} className="mt-3 min-h-11 w-full rounded-xl border border-accent/50 font-semibold text-accent">
          + Agregar categoría
        </button>
      </Seccion>

      <Seccion titulo="Atajos de gastos hormiga">
        <EditarAtajos e={e} recargar={recargar} avisar={avisar} />
      </Seccion>

      <Seccion titulo="Etiquetas «para quién»">
        <EditarEtiquetas e={e} recargar={recargar} avisar={avisar} />
      </Seccion>

      <Seccion titulo="Fecha de corte">
        <p className="text-[14px] text-muted">Hasta qué día calcula tu Disponible. Si no eliges una, es fin de mes; con ingresos variables conviene dejarlo así.</p>
        <div className="mt-2 flex gap-2">
          <input type="date" min={fecha} value={corte} onChange={(ev) => setCorte(ev.target.value)} className="campo flex-1" aria-label="Fecha de corte" />
          <button type="button" disabled={!corte} onClick={() => void guardarCorte(corte)} className="min-h-11 rounded-xl bg-accent px-4 font-semibold text-bg disabled:opacity-40">
            Guardar
          </button>
        </div>
        {e.resumen.corte_manual && (
          <button type="button" onClick={() => (setCorte(''), void guardarCorte(null))} className="mt-2 text-[14px] text-accent">
            Volver a fin de mes
          </button>
        )}
      </Seccion>

      <Seccion titulo="Respaldo">
        <p className="text-[14px] text-muted">Guarda una copia completa de tus cuentas, categorías, pagos fijos y movimientos. El CSV sirve para revisarlos en Excel.</p>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button type="button" onClick={() => void bajarJson().catch((err) => setError(mensajeDe(err)))} className="min-h-11 rounded-xl bg-accent font-semibold text-bg">
            Descargar respaldo
          </button>
          <button type="button" onClick={() => void bajarCsv().catch((err) => setError(mensajeDe(err)))} className="min-h-11 rounded-xl border border-white/15 font-semibold">
            Movimientos (CSV)
          </button>
        </div>
        <label className="mt-3 flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-white/15 text-[14px] font-semibold">
          Restaurar desde un archivo…
          <input type="file" accept="application/json,.json" className="sr-only" onChange={(ev) => void elegirArchivo(ev.target.files?.[0])} />
        </label>
        <button
          type="button"
          onClick={() =>
            void reactorApi
              .copia()
              .then((c) => descargar(`reactor-copia-anterior-${c.creado.slice(0, 10)}.json`, JSON.stringify(c.respaldo, null, 2), 'application/json'))
              .catch((err) => setError(mensajeDe(err)))
          }
          className="mt-2 text-[14px] text-accent"
        >
          Descargar la copia de antes de la última restauración
        </button>
        {vista && (
          <div className="mt-3 rounded-xl border border-accent/40 p-3 text-[14px]">
            <p className="font-semibold">Este respaldo{vista.resumen.exportado ? ` del ${diaMes(vista.resumen.exportado.slice(0, 10))}` : ''} tiene:</p>
            <p className="mt-1 text-muted">
              {vista.resumen.cuentas} cuentas · {vista.resumen.categorias} categorías · {vista.resumen.compromisos} pagos fijos · {vista.resumen.movimientos} movimientos
            </p>
            <p className="mt-2">Reemplazará todo lo que tienes ahora. Antes se guarda una copia de lo actual.</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setVista(null)} className="min-h-11 rounded-xl border border-white/15">
                Cancelar
              </button>
              <button
                type="button"
                onClick={() =>
                  void reactorApi
                    .restaurar(vista.respaldo, true)
                    .then(() => (setVista(null), recargar(), avisar('Respaldo restaurado.')))
                    .catch((err) => setError(mensajeDe(err)))
                }
                className="min-h-11 rounded-xl bg-accent font-semibold text-bg"
              >
                Restaurar
              </button>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="mt-2 text-[14px]" style={{ color: 'var(--arc-p3)' }}>
            {error}
          </p>
        )}
      </Seccion>
    </div>
  );
}

function EditarAtajos({ e, recargar, avisar }: Pick<Ctx, 'e' | 'recargar' | 'avisar'>) {
  const [lista, setLista] = useState(e.atajos);
  const [nombre, setNombre] = useState('');
  const activas = e.categorias.filter((c) => !c.archivada);
  const [cat, setCat] = useState(activas[0]?.id ?? '');
  const guardar = async (nueva: typeof lista) => {
    await reactorApi.config({ atajos: nueva });
    setLista(nueva);
    await recargar();
    avisar('Atajos actualizados.');
  };
  return (
    <>
      <ul className="divide-y divide-white/5">
        {lista.map((a, i) => (
          <li key={`${a.nombre}-${i}`} className="flex items-center justify-between py-2">
            <span className="text-[15px]">
              {a.nombre} <span className="text-[13px] text-muted">→ {activas.find((c) => c.id === a.categoria_id)?.nombre}</span>
            </span>
            <button type="button" onClick={() => void guardar(lista.filter((_, j) => j !== i))} aria-label={`Quitar ${a.nombre}`} className="grid h-10 w-10 place-items-center rounded-full text-muted">
              ✕
            </button>
          </li>
        ))}
      </ul>
      {lista.length < 8 && (
        <div className="mt-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2">
          <input value={nombre} onChange={(ev) => setNombre(ev.target.value)} placeholder="Nombre" maxLength={24} className="campo" aria-label="Nombre del atajo" />
          <select value={cat} onChange={(ev) => setCat(ev.target.value)} className="campo" aria-label="Categoría del atajo">
            {activas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
          <button type="button" disabled={!nombre.trim() || !cat} onClick={() => void guardar([...lista, { nombre: nombre.trim(), categoria_id: cat }]).then(() => setNombre(''))} className="min-h-11 rounded-xl bg-accent px-3 font-semibold text-bg disabled:opacity-40">
            +
          </button>
        </div>
      )}
    </>
  );
}

// ═══ HOJAS ═════════════════════════════════════════════════════════════════════
function HojaRegistro({ ctx, cerrar, atajo, tipoInicial, destinoInicial }: { ctx: Ctx; cerrar: () => void; atajo?: { nombre: string; categoria_id: string }; tipoInicial?: TipoMovimiento; destinoInicial?: string }) {
  const { e } = ctx;
  const activas = e.cuentas.filter((c) => !c.archivada);
  const paraGastar = activas.filter((c) => c.tipo !== 'ahorro');
  const ultimo = e.recientes.find((m) => m.tipo === 'gasto');
  const [tipo, setTipo] = useState<TipoMovimiento>(tipoInicial ?? 'gasto');
  const [monto, setMonto] = useState('');
  const [concepto, setConcepto] = useState(atajo?.nombre ?? '');
  const [categoria, setCategoria] = useState(atajo?.categoria_id ?? '');
  const [cuenta, setCuenta] = useState((ultimo && activas.some((c) => c.id === ultimo.cuenta_id) ? ultimo.cuenta_id : paraGastar[0]?.id) ?? '');
  const [destino, setDestino] = useState(destinoInicial ?? '');
  // «¿Es la cuota de…?»: si la categoría tiene un pago fijo con cuotas pendientes, el gasto puede ser esa cuota.
  const [cuota, setCuota] = useState<string | null>(null);
  const [medio, setMedio] = useState<Medio>((ultimo?.medio as Medio) ?? 'yape');
  const [fecha, setFecha] = useState(hoyLima());
  const [etiqueta, setEtiqueta] = useState<string | null>(e.salida);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const cuentaSel = activas.find((c) => c.id === cuenta);
  const centimos = aCentimos(monto);
  const cuotasDeCategoria =
    tipo === 'gasto' && categoria
      ? e.resumen.pendientes.filter((p) => e.compromisos.find((c) => c.id === p.compromiso_id && c.activo)?.categoria_id === categoria)
      : [];
  const cuotaSel = cuotasDeCategoria.find((p) => `${p.compromiso_id}|${p.fecha}` === cuota);
  const enviar = async () => {
    setError('');
    if (!centimos) return setError('Escribe el monto, por ejemplo 15 o 15.50.');
    setEnviando(true);
    try {
      const r = cuotaSel
        ? await enviarMovimiento(`${BASE}/compromisos/${cuotaSel.compromiso_id}/pagar`, {
            periodo: cuotaSel.fecha,
            monto: centimos,
            cuenta_id: cuenta,
            medio: cuentaSel?.tipo === 'credito' ? 'credito' : medio,
            fecha,
            concepto: concepto.trim() || undefined,
            origen: 'compromiso',
          })
        : await enviarMovimiento(`${BASE}/movimientos`, {
        tipo,
        monto: centimos,
        concepto: concepto.trim() || undefined,
        categoria_id: tipo === 'transferencia' ? null : categoria || null,
        cuenta_id: cuenta,
        destino_id: tipo === 'transferencia' ? destino : null,
        medio: cuentaSel?.tipo === 'credito' ? 'credito' : medio,
        fecha,
        origen: atajo ? 'atajo' : 'manual',
        etiqueta_id: tipo === 'gasto' ? etiqueta : null,
      });
      cerrar();
      if (r.enCola) ctx.avisar('Sin señal: quedó guardado en tu iPhone y se enviará solo.');
      else {
        await ctx.recargar();
        const id = r.movimiento!.id;
        ctx.avisar(`${cuotaSel ? `Cuota de ${cuotaSel.nombre} pagada · ` : ''}${tipo === 'gasto' ? '−' : tipo === 'ingreso' ? '+' : ''} ${soles(centimos)} · ${cuentaSel?.nombre ?? ''}`, async () => {
          await reactorApi.borrar(id);
        });
      }
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setEnviando(false);
    }
  };
  return (
    <HojaBase titulo={atajo ? atajo.nombre : 'Registrar'} cerrar={cerrar}>
      {!atajo && (
        <div className="mt-2 grid grid-cols-3 gap-1.5" role="group" aria-label="Tipo de movimiento">
          {(['gasto', 'ingreso', 'transferencia'] as const).map((t) => (
            <button key={t} type="button" aria-pressed={tipo === t} onClick={() => setTipo(t)} className={`min-h-11 rounded-xl border text-[14px] font-medium ${tipo === t ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}>
              {{ gasto: 'Gasto', ingreso: 'Ingreso', transferencia: 'Entre cuentas' }[t]}
            </button>
          ))}
        </div>
      )}
      <label className="mt-4 block">
        <span className="etiqueta">Monto</span>
        <div className="flex items-center gap-2 rounded-2xl border border-white/15 bg-bg/50 px-4">
          <span className="text-[24px] text-muted">S/</span>
          <input autoFocus inputMode="decimal" value={monto} onChange={(ev) => setMonto(ev.target.value)} placeholder="0.00" className="min-h-16 w-full bg-transparent text-[34px] font-bold tabular-nums outline-none" aria-label="Monto en soles" />
        </div>
      </label>
      {tipo !== 'transferencia' && (
        <label className="mt-3 block">
          <span className="etiqueta">{tipo === 'ingreso' ? 'De dónde viene' : 'Concepto'}</span>
          <input value={concepto} onChange={(ev) => setConcepto(ev.target.value)} maxLength={80} placeholder={tipo === 'ingreso' ? 'CAENE, un extra…' : 'Almuerzo, pasaje…'} className="campo" />
        </label>
      )}
      {tipo === 'gasto' && (
        <div className="mt-3">
          <span className="etiqueta">Categoría</span>
          <div className="flex flex-wrap gap-2">
            {e.categorias
              .filter((c) => !c.archivada)
              .map((c) => (
                <button key={c.id} type="button" aria-pressed={categoria === c.id} onClick={() => (setCategoria(c.id), setCuota(null))} className={`min-h-10 rounded-full border px-3 text-[14px] ${categoria === c.id ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}>
                  {c.nombre}
                </button>
              ))}
          </div>
        </div>
      )}
      {cuotasDeCategoria.length > 0 && (
        <div className="mt-3 rounded-2xl border border-accent/40 p-3">
          <p className="text-[14px] font-semibold">¿Es la cuota de un pago fijo?</p>
          <p className="text-[12px] text-muted">Si la marcas, queda como pagada en Pagos fijos y no se cuenta dos veces.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" aria-pressed={cuota === null} onClick={() => setCuota(null)} className={`min-h-10 rounded-full border px-3 text-[14px] ${cuota === null ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}>
              No, es otro gasto
            </button>
            {cuotasDeCategoria.map((p) => (
              <button
                key={`${p.compromiso_id}|${p.fecha}`}
                type="button"
                aria-pressed={cuota === `${p.compromiso_id}|${p.fecha}`}
                onClick={() => (setCuota(`${p.compromiso_id}|${p.fecha}`), !monto && p.monto && setMonto((p.monto / 100).toFixed(2)))}
                className={`min-h-10 rounded-full border px-3 text-[14px] ${cuota === `${p.compromiso_id}|${p.fecha}` ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}
              >
                {p.nombre} · {diaMes(p.fecha)}
              </button>
            ))}
          </div>
        </div>
      )}
      <label className="mt-3 block">
        <span className="etiqueta">{tipo === 'ingreso' ? 'Entra a' : tipo === 'transferencia' ? 'Sale de' : 'Pagas con'}</span>
        <select value={cuenta} onChange={(ev) => setCuenta(ev.target.value)} className="campo">
          {(tipo === 'ingreso' ? activas.filter((c) => !esDeuda(c.tipo)) : tipo === 'gasto' ? paraGastar : activas).map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
              {tipo === 'gasto' && c.tipo === 'persona' ? ' (lo pagó por mí: sube la deuda)' : ''}
            </option>
          ))}
        </select>
      </label>
      {tipo === 'transferencia' && (
        <label className="mt-3 block">
          <span className="etiqueta">Va a</span>
          <select value={destino} onChange={(ev) => setDestino(ev.target.value)} className="campo">
            <option value="">Elige la cuenta</option>
            {activas
              .filter((c) => c.id !== cuenta)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                  {c.tipo === 'credito' ? ' (pagar tarjeta)' : c.tipo === 'persona' ? ' (pagarle una parte)' : ''}
                </option>
              ))}
          </select>
        </label>
      )}
      {tipo === 'gasto' && <ElegirEtiqueta ctx={ctx} valor={etiqueta} cambiar={setEtiqueta} />}
      {tipo === 'gasto' && cuentaSel && !esDeuda(cuentaSel.tipo) && (
        <div className="mt-3">
          <span className="etiqueta">Medio</span>
          <div className="flex flex-wrap gap-2">
            {MEDIOS.filter((m) => m.id !== 'credito').map((m) => (
              <button key={m.id} type="button" aria-pressed={medio === m.id} onClick={() => setMedio(m.id)} className={`min-h-10 rounded-full border px-3 text-[14px] ${medio === m.id ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}>
                {m.nombre}
              </button>
            ))}
          </div>
        </div>
      )}
      <label className="mt-3 block">
        <span className="etiqueta">Fecha</span>
        <input type="date" value={fecha} max={hoyLima()} onChange={(ev) => setFecha(ev.target.value)} className="campo" />
      </label>
      {error && (
        <p role="alert" className="mt-3 text-[14px]" style={{ color: 'var(--arc-p3)' }}>
          {error}
        </p>
      )}
      <button type="button" disabled={enviando} onClick={() => void enviar()} className="mt-4 min-h-14 w-full rounded-2xl bg-accent text-[17px] font-bold text-bg disabled:opacity-50">
        {enviando ? 'Guardando…' : 'Guardar'}
      </button>
    </HojaBase>
  );
}

function HojaAlcanza({ ctx, cerrar }: { ctx: Ctx; cerrar: () => void }) {
  const [monto, setMonto] = useState('');
  const [cat, setCat] = useState('');
  const [res, setRes] = useState<Awaited<ReturnType<typeof reactorApi.alcanza>>['resultado'] | null>(null);
  const [error, setError] = useState('');
  const calcular = async () => {
    setError('');
    const c = aCentimos(monto);
    if (!c) return setError('Escribe el monto, por ejemplo 120.');
    try {
      setRes((await reactorApi.alcanza(c, cat || null)).resultado);
    } catch (err) {
      setError(mensajeDe(err));
    }
  };
  return (
    <HojaBase titulo="¿Me alcanza?" cerrar={cerrar}>
      <p className="mt-1 text-[14px] text-muted">Antes de comprar: qué pasa con tu Disponible y tu sobre. No registra nada.</p>
      <div className="mt-3 flex items-center gap-2 rounded-2xl border border-white/15 bg-bg/50 px-4">
        <span className="text-[22px] text-muted">S/</span>
        <input autoFocus inputMode="decimal" value={monto} onChange={(ev) => setMonto(ev.target.value)} placeholder="0.00" className="min-h-14 w-full bg-transparent text-[28px] font-bold outline-none" aria-label="Monto de la compra" />
      </div>
      <select value={cat} onChange={(ev) => setCat(ev.target.value)} className="campo mt-3" aria-label="Sobre que usarías">
        <option value="">Sin sobre</option>
        {ctx.e.resumen.sobres.map((s) => (
          <option key={s.categoria_id} value={s.categoria_id}>
            {s.nombre}
          </option>
        ))}
      </select>
      <button type="button" onClick={() => void calcular()} className="mt-3 min-h-12 w-full rounded-2xl bg-accent font-bold text-bg">
        Calcular
      </button>
      {error && (
        <p role="alert" className="mt-3 text-[14px]" style={{ color: 'var(--arc-p3)' }}>
          {error}
        </p>
      )}
      {res && (
        <div className="mt-4 rounded-2xl border p-4" style={{ borderColor: res.alcanza ? 'var(--arc-p1)' : 'var(--arc-p3)' }}>
          <p className="text-[18px] font-bold" style={{ color: res.alcanza ? 'var(--arc-p1)' : 'var(--arc-p3)' }}>
            {res.alcanza ? '● Sí te alcanza' : '◆ No te alcanza sin dejar pagos sin cubrir'}
          </p>
          <div className="mt-2 grid gap-1.5 text-[15px]">
            <Linea a={res.alcanza ? 'Te quedaría disponible' : 'Te faltarían'} b={soles(Math.abs(res.disponible_despues))} />
            <Linea a="Por día, hasta el corte" b={`${soles(res.por_dia_antes)} → ${soles(res.por_dia_despues)}`} />
            {res.sobre && <Linea a={`Sobre ${res.sobre.nombre}`} b={res.sobre.queda_despues >= 0 ? `quedarían ${soles(res.sobre.queda_despues)}` : `te pasarías ${soles(-res.sobre.queda_despues)}`} />}
          </div>
        </div>
      )}
    </HojaBase>
  );
}

function HojaCalculo({ ctx, cerrar }: { ctx: Ctx; cerrar: () => void }) {
  const r = ctx.e.resumen;
  const o = ctx.oculto;
  const porConfirmar = r.pendientes.filter((p) => p.monto === null);
  return (
    <HojaBase titulo="Así se calcula tu Disponible" cerrar={cerrar}>
      <div className="mt-3 grid gap-2 text-[15px]">
        <Linea a="Saldo en tus cuentas para gastar" b={soles(r.calculo.efectivo, o)} />
        <Linea a={`− Pagos fijos hasta el ${diaMes(r.corte)}`} b={soles(r.calculo.pendientes, o)} />
        <Linea a="− Deudas que reservas (tarjetas, personas)" b={soles(r.calculo.reserva_tarjetas, o)} />
        <div className="border-t border-white/10 pt-2">
          <Linea a={<strong>= Disponible</strong>} b={<strong>{soles(r.disponible, o)}</strong>} />
        </div>
        <Linea a={`÷ ${r.dias} días hasta el corte`} b={`${soles(r.por_dia, o)} por día`} />
      </div>
      <p className="mt-3 text-[13px] text-muted">El ahorro no cuenta para gastar. Los ingresos que aún no cobras no se suman: entran cuando los registras.</p>
      {r.pendientes.length > 0 && (
        <>
          <p className="etiqueta mt-4">Pagos que se restan</p>
          <ul className="divide-y divide-white/5 text-[14px]">
            {r.pendientes
              .filter((p) => p.monto !== null)
              .map((p) => (
                <li key={`${p.compromiso_id}-${p.fecha}`} className="flex justify-between py-2">
                  <span>
                    {p.nombre} · {p.flexible ? 'cerca del ' : ''}
                    {diaMes(p.fecha)}
                    {p.vencido && <span style={{ color: 'var(--arc-p3)' }}> · vencido</span>}
                  </span>
                  <span>{soles(p.monto!, o)}</span>
                </li>
              ))}
          </ul>
        </>
      )}
      {porConfirmar.length > 0 && (
        <p className="mt-3 text-[13px]" style={{ color: 'var(--arc-p2)' }}>
          ▲ Sin restar porque el monto cambia cada mes: {porConfirmar.map((p) => `${p.nombre} (${diaMes(p.fecha)})`).join(', ')}.
        </p>
      )}
    </HojaBase>
  );
}

function HojaSobre({ ctx, cerrar, id }: { ctx: Ctx; cerrar: () => void; id: string }) {
  const s = ctx.e.resumen.sobres.find((x) => x.categoria_id === id);
  const [movs, setMovs] = useState<Movimiento[] | null>(null);
  const hoy = ctx.e.resumen.hoy;
  useEffect(() => {
    reactorApi
      .movimientos({ categoria_id: id, desde: `${hoy.slice(0, 7)}-01`, hasta: hoy })
      .then((r) => setMovs(r.movimientos.filter((m) => m.tipo === 'gasto')))
      .catch(() => setMovs([]));
  }, [id, hoy]);
  // Acumulado del mes, día por día, frente al ritmo ideal y al límite.
  const dias = Number(hoy.slice(8, 10));
  const finMes = new Date(Date.UTC(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)), 0)).getUTCDate();
  const acumulado = useMemo(() => {
    const porDia = Array.from({ length: dias }, () => 0);
    for (const m of movs ?? []) porDia[Number(m.fecha.slice(8, 10)) - 1] += m.monto;
    let t = 0;
    return porDia.map((v) => (t += v));
  }, [movs, dias]);
  if (!s) return null;
  const sem = SEMAFORO[s.estado];
  const tope = Math.max(s.limite, ...acumulado) * 1.05;
  const W = 320;
  const H = 130;
  const x = (d: number) => (d / finMes) * W;
  const y = (v: number) => H - (v / tope) * H;
  return (
    <HojaBase titulo={s.nombre} cerrar={cerrar}>
      <p className="mt-1 text-[30px] font-extrabold tabular-nums">
        {soles(s.gastado, ctx.oculto)} <span className="text-[15px] font-normal text-muted">de {soles(s.limite, ctx.oculto)}</span>
      </p>
      <BarraSobre s={s} oculto={ctx.oculto} ritmo={ctx.e.resumen.ritmo} />
      <p className="mt-1 text-[13px] text-muted">La línea blanca marca cuánto va del mes ({ctx.e.resumen.ritmo}%).</p>
      <div className="mt-4 rounded-2xl bg-card p-4">
        <p className="text-[14px] font-semibold">Acumulado del mes</p>
        <svg viewBox={`0 -14 ${W} ${H + 18}`} className="mt-2 w-full" role="img" aria-label={`Acumulado de ${s.nombre} frente al límite y al ritmo ideal`}>
          <line x1="0" y1={y(s.limite)} x2={W} y2={y(s.limite)} stroke="var(--arc-p3)" strokeOpacity="0.6" strokeDasharray="4 4" />
          <text x={W} y={y(s.limite) - 4} textAnchor="end" fill="var(--arc-p3)" fontSize="11">
            Límite {soles(s.limite, ctx.oculto)}
          </text>
          <line x1="0" y1={H} x2={W} y2={y(s.limite)} stroke="var(--color-muted)" strokeOpacity="0.5" strokeDasharray="2 4" />
          <polyline points={['0,' + H, ...acumulado.map((v, i) => `${x(i + 1)},${y(v)}`)].join(' ')} fill="none" stroke="var(--color-accent)" strokeWidth="2.5" strokeLinejoin="round" />
          <line x1="0" y1={H} x2={W} y2={H} stroke="color-mix(in srgb, var(--color-white) 15%, transparent)" />
        </svg>
        <p className="mt-1 text-[12px] text-muted">━ Tu gasto · ┄ Ritmo ideal · ┄ Límite</p>
      </div>
      <p className="etiqueta mt-4">Movimientos de este mes</p>
      {movs === null ? (
        <p className="text-muted">Cargando…</p>
      ) : movs.length ? (
        <ul className="divide-y divide-white/5">
          {movs.map((m) => (
            <li key={m.id} className="flex justify-between gap-3 py-2 text-[14px]">
              <span>
                {m.concepto}
                <span className="block text-[12px] text-muted">
                  {diaMes(m.fecha)} · {nombreMedio(m.medio)}
                </span>
              </span>
              <span className="tabular-nums">− {soles(m.monto, ctx.oculto)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[14px] text-muted">Aún no gastas en este sobre este mes.</p>
      )}
      <p className="sr-only">{sem.texto}</p>
      <button type="button" onClick={() => ctx.abrir({ tipo: 'categoria', categoria: ctx.e.categorias.find((c) => c.id === id) })} className="mt-4 min-h-12 w-full rounded-2xl border border-white/15 font-semibold">
        Editar límite
      </button>
    </HojaBase>
  );
}

function HojaSemana({ ctx, cerrar, n }: { ctx: Ctx; cerrar: () => void; n: number }) {
  const s = ctx.e.resumen.semanas.find((x) => x.n === n)!;
  const anterior = ctx.e.resumen.semanas.find((x) => x.n === n - 1);
  const [movs, setMovs] = useState<Movimiento[] | null>(null);
  useEffect(() => {
    reactorApi
      .movimientos({ desde: s.desde, hasta: s.hasta })
      .then((r) => setMovs(r.movimientos.filter((m) => m.tipo === 'gasto' && !m.compromiso_id)))
      .catch(() => setMovs([]));
  }, [s.desde, s.hasta]);
  const o = ctx.oculto;
  const porCat = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of movs ?? []) m.set(x.categoria_id ?? '', (m.get(x.categoria_id ?? '') ?? 0) + x.monto);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [movs]);
  const total = porCat.reduce((a, [, v]) => a + v, 0);
  // «Para quién» en la semana: lo gastado con cada etiqueta, de cualquier categoría (Benji en taxis y pasajes).
  const porEtiqueta = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of movs ?? []) if (x.etiqueta_id) m.set(x.etiqueta_id, (m.get(x.etiqueta_id) ?? 0) + x.monto);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [movs]);
  const COLORES = ['var(--color-accent)', 'var(--arc-estudios)', 'var(--arc-personal)', 'var(--arc-corpcaene)', 'var(--arc-caeneeducacion)', 'var(--color-muted)'];
  const dias: string[] = [];
  for (let d = s.hasta > ctx.e.resumen.hoy ? ctx.e.resumen.hoy : s.hasta; d >= s.desde; d = sumarDias(d, -1)) dias.push(d);
  return (
    <HojaBase titulo={`Semana ${n} · ${diaMes(s.desde)} al ${diaMes(s.hasta)}`} cerrar={cerrar}>
      <p className="mt-1 text-[30px] font-extrabold tabular-nums">{soles(s.total, o)} gastados</p>
      {anterior && !anterior.futura && (
        <p className="mt-1 text-[14px]" style={{ color: s.total <= anterior.total ? 'var(--arc-p1)' : 'var(--arc-p3)' }}>
          {s.total <= anterior.total ? '▼' : '▲'} {soles(Math.abs(s.total - anterior.total), o)} {s.total <= anterior.total ? 'menos' : 'más'} que la semana {n - 1}
        </p>
      )}
      {movs === null ? (
        <p className="mt-4 text-muted">Cargando…</p>
      ) : (
        <>
          {total > 0 && (
            <div className="mt-4 rounded-2xl bg-card p-4">
              <p className="text-[14px] font-semibold">En qué se fue</p>
              <div className="mt-2 flex h-3.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={porCat.map(([c, v]) => `${ctx.e.categorias.find((x) => x.id === c)?.nombre ?? 'Sin categoría'} ${soles(v)}`).join(', ')}>
                {porCat.map(([c, v], i) => (
                  <span key={c} style={{ width: `${(v / total) * 100}%`, background: COLORES[Math.min(i, COLORES.length - 1)] }} />
                ))}
              </div>
              <ul className="mt-3 grid gap-1.5 text-[14px]">
                {porCat.map(([c, v], i) => (
                  <li key={c} className="flex items-center gap-2.5">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORES[Math.min(i, COLORES.length - 1)] }} aria-hidden="true" />
                    <span className="flex-1">{ctx.e.categorias.find((x) => x.id === c)?.nombre ?? 'Sin categoría'}</span>
                    <span className="tabular-nums">{soles(v, o)}</span>
                  </li>
                ))}
              </ul>
              {porEtiqueta.length > 0 && (
                <ul className="mt-3 grid gap-1.5 border-t border-white/10 pt-3 text-[14px]">
                  {porEtiqueta.map(([t, v]) => (
                    <li key={t} className="flex items-center justify-between">
                      <span>
                        Con {ctx.e.etiquetas.find((x) => x.id === t)?.nombre ?? 'etiqueta'} <span className="text-[12px] text-muted">· de todas las categorías</span>
                      </span>
                      <span className="font-semibold tabular-nums">{soles(v, o)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <p className="etiqueta mt-4">Día por día</p>
          {dias.map((d) => {
            const delDia = (movs ?? []).filter((m) => m.fecha === d);
            return (
              <div key={d} className="mt-2">
                <p className="flex justify-between text-[12px] uppercase tracking-[0.05em] text-muted">
                  <span>{diaSemana(d)}</span>
                  <span>{soles(delDia.reduce((a, m) => a + m.monto, 0), o)}</span>
                </p>
                {delDia.length ? (
                  <ul className="divide-y divide-white/5">
                    {delDia.map((m) => (
                      <FilaMovimiento key={m.id} m={m} e={ctx.e} oculto={o} abrir={() => ctx.abrir({ tipo: 'movimiento', mov: m })} />
                    ))}
                  </ul>
                ) : (
                  <p className="py-1.5 text-[13px]" style={{ color: 'var(--arc-p1)' }}>
                    Día sin gastos
                  </p>
                )}
              </div>
            );
          })}
        </>
      )}
    </HojaBase>
  );
}

function HojaCompromiso({ ctx, cerrar, id }: { ctx: Ctx; cerrar: () => void; id: string }) {
  const c = ctx.e.compromisos.find((x) => x.id === id);
  const [pagos, setPagos] = useState<Movimiento[] | null>(null);
  const [pagando, setPagando] = useState<string | null>(null);
  const [monto, setMonto] = useState('');
  const [cuenta, setCuenta] = useState(ctx.e.cuentas.find((x) => !x.archivada && x.tipo !== 'ahorro')?.id ?? '');
  const [medio, setMedio] = useState<Medio>('yape');
  const [fecha, setFecha] = useState(hoyLima());
  const [error, setError] = useState('');
  useEffect(() => {
    reactorApi
      .movimientos({ compromiso_id: id })
      .then((r) => setPagos(r.movimientos))
      .catch(() => setPagos([]));
  }, [id, ctx.e]);
  if (!c) return null;
  const o = ctx.oculto;
  const pendientes = ctx.e.resumen.pendientes.filter((p) => p.compromiso_id === id);
  const proximas = pendientes.length ? pendientes : c.proxima ? [{ fecha: c.proxima, vencido: false }] : [];
  const pagar = async () => {
    setError('');
    const cent = c.monto === null ? aCentimos(monto) : (aCentimos(monto) ?? c.monto);
    if (!cent) return setError('Escribe cuánto pagaste.');
    try {
      const r = await enviarMovimiento(`${BASE}/compromisos/${id}/pagar`, { periodo: pagando, monto: cent, cuenta_id: cuenta, medio, fecha, origen: 'compromiso', concepto: c.nombre });
      setPagando(null);
      setMonto('');
      if (r.enCola) ctx.avisar('Sin señal: el pago quedó guardado en tu iPhone.');
      else {
        // El historial y lo pagado se actualizan al instante, sin esperar a que se recargue todo.
        const nuevo = r.movimiento;
        if (nuevo) setPagos((prev) => [nuevo, ...(prev ?? []).filter((x) => x.id !== nuevo.id)]);
        await ctx.recargar();
        ctx.avisar(`Pagado: ${c.nombre} · ${soles(cent)}`);
      }
    } catch (err) {
      setError(mensajeDe(err));
    }
  };
  const total = (pagos ?? []).reduce((a, m) => a + m.monto, 0);
  return (
    <HojaBase titulo={c.nombre} cerrar={cerrar}>
      <p className="mt-1 text-[13px] text-muted">
        {frecuencia(c.dias)}
        {c.flexible ? ' · fecha aproximada' : ''}
        {c.hasta ? ` · cierra el ${diaMes(c.hasta)}` : ''}
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Dato titulo="Cuota" valor={c.monto === null ? 'Varía' : soles(c.monto, o)} />
        <Dato titulo="Pagado" valor={soles(total, o)} />
        <Dato titulo="Pagos" valor={String(pagos?.length ?? c.pagadas)} />
      </div>
      {proximas.length > 0 && (
        <div className="mt-4 rounded-2xl border border-accent/40 p-4">
          <p className="etiqueta !mt-0">Cuotas por pagar</p>
          <ul className="divide-y divide-white/5">
            {proximas.map((p) => (
              <li key={p.fecha} className="py-2">
                <div className="flex items-center justify-between">
                  <span className="text-[15px]">
                    {c.flexible ? 'Cerca del ' : ''}
                    {diaMes(p.fecha)}
                    {p.vencido && <span style={{ color: 'var(--arc-p3)' }}> · vencida</span>}
                  </span>
                  {pagando !== p.fecha && (
                    <button type="button" onClick={() => setPagando(p.fecha)} className="min-h-10 rounded-full bg-accent px-4 text-[14px] font-semibold text-bg">
                      Marcar como pagada
                    </button>
                  )}
                </div>
                {pagando === p.fecha && (
                  <div className="mt-2 grid gap-2">
                    <input inputMode="decimal" value={monto} onChange={(ev) => setMonto(ev.target.value)} placeholder={c.monto === null ? 'Monto pagado (S/)' : `Monto (S/ ${(c.monto / 100).toFixed(2)})`} className="campo" aria-label="Monto pagado" />
                    <select value={cuenta} onChange={(ev) => setCuenta(ev.target.value)} className="campo" aria-label="Cuenta con la que pagaste">
                      {ctx.e.cuentas
                        .filter((x) => !x.archivada && x.tipo !== 'ahorro')
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.nombre}
                          </option>
                        ))}
                    </select>
                    <select value={medio} onChange={(ev) => setMedio(ev.target.value as Medio)} className="campo" aria-label="Medio de pago">
                      {MEDIOS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nombre}
                        </option>
                      ))}
                    </select>
                    <input type="date" value={fecha} max={hoyLima()} onChange={(ev) => setFecha(ev.target.value)} className="campo" aria-label="Fecha en que pagaste" />
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => setPagando(null)} className="min-h-11 rounded-xl border border-white/15">
                        Cancelar
                      </button>
                      <button type="button" onClick={() => void pagar()} className="min-h-11 rounded-xl bg-accent font-semibold text-bg">
                        Guardar pago
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {error && (
            <p role="alert" className="mt-2 text-[14px]" style={{ color: 'var(--arc-p3)' }}>
              {error}
            </p>
          )}
        </div>
      )}
      <ElegirEtiqueta
        ctx={ctx}
        valor={c.etiqueta_id}
        ayuda="Sus pagos, también los anteriores, suman en esa etiqueta."
        cambiar={(t) =>
          void reactorApi
            .editarCompromiso(id, { etiqueta_id: t })
            .then(() => ctx.recargar())
            .then(() => ctx.avisar(t ? `Los pagos de ${c.nombre} ahora suman en ${ctx.e.etiquetas.find((x) => x.id === t)?.nombre ?? 'la etiqueta'}.` : `${c.nombre} ya no lleva etiqueta.`))
            .catch((err) => setError(mensajeDe(err)))
        }
      />
      <label className="mt-3 flex min-h-11 items-center gap-3 text-[15px]">
        <input
          type="checkbox"
          checked={!!c.flexible}
          onChange={(ev) =>
            void reactorApi
              .editarCompromiso(id, { flexible: ev.target.checked })
              .then(() => ctx.recargar())
              .then(() => ctx.avisar(ev.target.checked ? `${c.nombre}: fecha aproximada. Su cuota no sale vencida hasta una semana después.` : `${c.nombre}: fecha fija.`))
              .catch((err) => setError(mensajeDe(err)))
          }
          className="h-5 w-5 shrink-0 accent-[var(--color-accent)]"
        />
        <span>
          La fecha cambia unos días
          <span className="block text-[12px] text-muted">Por ejemplo, el domingo más cercano a la quincena. No sale vencida hasta una semana después.</span>
        </span>
      </label>
      <p className="etiqueta mt-4">Historial de pagos</p>
      {pagos === null ? (
        <p className="text-muted">Cargando…</p>
      ) : pagos.length ? (
        <ul className="divide-y divide-white/5">
          {pagos.map((m) => {
            const tarde = m.periodo && m.fecha > m.periodo;
            return (
              <li key={m.id} className="flex items-start gap-3 py-2.5">
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-bold" style={{ background: `color-mix(in srgb, ${tarde ? 'var(--arc-p2)' : 'var(--arc-p1)'} 18%, transparent)`, color: tarde ? 'var(--arc-p2)' : 'var(--arc-p1)' }}>
                  {tarde ? '!' : '✓'}
                </span>
                <span className="flex-1">
                  <span className="block text-[15px] font-semibold">Cuota del {diaMes(m.periodo ?? m.fecha)}</span>
                  <span className="block text-[12px]" style={{ color: tarde ? 'var(--arc-p2)' : 'var(--color-muted)' }}>
                    Pagada el {diaMes(m.fecha)}
                    {tarde ? ` · ${diasTarde(m)} ${diasTarde(m) === 1 ? 'día' : 'días'} tarde` : ''} · {nombreMedio(m.medio)} · {ctx.e.cuentas.find((x) => x.id === m.cuenta_id)?.nombre}
                  </span>
                </span>
                <span className="text-[15px] tabular-nums">{soles(m.monto, o)}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-[14px] text-muted">Aún no registras pagos de este compromiso.</p>
      )}
      <button type="button" onClick={() => ctx.abrir({ tipo: 'editar_compromiso', id })} className="mt-4 min-h-11 w-full rounded-xl border border-accent/50 text-[15px] font-semibold text-accent">
        Editar pago fijo
      </button>
      <button
        type="button"
        onClick={() =>
          void reactorApi
            .editarCompromiso(id, { activo: 0 })
            .then(() => (cerrar(), ctx.recargar(), ctx.avisar(`${c.nombre} ya no aparece en tus pagos.`, async () => void (await reactorApi.editarCompromiso(id, { activo: 1 })))))
        }
        className="mt-2 min-h-11 w-full rounded-xl border border-white/15 text-[14px] text-muted"
      >
        Ya terminó este pago
      </button>
    </HojaBase>
  );
}

/** Crear un pago fijo o editar uno que ya tienes (0.22): monto, días, nombre, fechas, categoría y etiqueta. */
function HojaNuevoCompromiso({ ctx, cerrar, editar }: { ctx: Ctx; cerrar: () => void; editar?: Compromiso }) {
  const e0 = editar;
  const [nombre, setNombre] = useState(e0?.nombre ?? '');
  const [varia, setVaria] = useState(e0 ? e0.monto === null : false);
  const [monto, setMonto] = useState(e0?.monto != null ? (e0.monto / 100).toFixed(2) : '');
  const [quincenal, setQuincenal] = useState(e0 ? e0.dias.length === 2 : false);
  const [dia1, setDia1] = useState(String(e0?.dias[0] ?? 15));
  const [dia2, setDia2] = useState(String(e0?.dias[1] ?? 31));
  const [desde, setDesde] = useState(e0?.desde ?? hoyLima());
  const [hasta, setHasta] = useState(e0?.hasta ?? '');
  const [cat, setCat] = useState(e0?.categoria_id ?? '');
  const [etiqueta, setEtiqueta] = useState<string | null>(e0?.etiqueta_id ?? null);
  const [flexible, setFlexible] = useState(!!e0?.flexible);
  const [error, setError] = useState('');
  const guardar = async () => {
    setError('');
    const cent = varia ? null : aCentimos(monto);
    if (!varia && !cent) return setError('Escribe el monto de cada cuota, o marca que varía cada mes.');
    const datos = { nombre, monto: cent, dias: quincenal ? [Number(dia1), Number(dia2)] : [Number(dia1)], desde, hasta: hasta || null, categoria_id: cat || null, etiqueta_id: etiqueta, flexible };
    try {
      if (e0) await reactorApi.editarCompromiso(e0.id, datos);
      else await reactorApi.compromiso(datos);
      cerrar();
      await ctx.recargar();
      ctx.avisar(e0 ? `${nombre}: cambios guardados.` : `${nombre} agregado a tus pagos fijos.`);
    } catch (err) {
      setError(mensajeDe(err));
    }
  };
  const diaOpciones = Array.from({ length: 31 }, (_, i) => i + 1);
  return (
    <HojaBase titulo={e0 ? 'Editar pago fijo' : 'Nuevo pago fijo'} cerrar={cerrar}>
      {e0 && <p className="text-[13px] text-muted">Los cambios valen para las cuotas que faltan. Las que ya pagaste guardan el monto y la fecha con que las registraste.</p>}
      <label className="mt-3 block">
        <span className="etiqueta">Nombre</span>
        <input value={nombre} onChange={(ev) => setNombre(ev.target.value)} placeholder="Junta quincenal, Gym, Benji…" className="campo" maxLength={60} />
      </label>
      <label className="mt-3 block">
        <span className="etiqueta">Monto de cada cuota</span>
        <input inputMode="decimal" value={monto} disabled={varia} onChange={(ev) => setMonto(ev.target.value)} placeholder="S/ 150" className="campo disabled:opacity-40" />
      </label>
      <label className="mt-2 flex min-h-11 items-center gap-3 text-[15px]">
        <input type="checkbox" checked={varia} onChange={(ev) => setVaria(ev.target.checked)} className="h-5 w-5 accent-[var(--color-accent)]" />
        El monto cambia cada mes (lo confirmas al pagar)
      </label>
      <div className="mt-3 grid grid-cols-2 gap-1.5" role="group" aria-label="Frecuencia">
        {[false, true].map((q) => (
          <button key={String(q)} type="button" aria-pressed={quincenal === q} onClick={() => setQuincenal(q)} className={`min-h-11 rounded-xl border text-[14px] ${quincenal === q ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}>
            {q ? 'Quincenal' : 'Mensual'}
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="min-w-0">
          <span className="etiqueta">{quincenal ? 'Primer día' : 'Día de pago'}</span>
          <select value={dia1} onChange={(ev) => setDia1(ev.target.value)} className="campo">
            {diaOpciones.map((d) => (
              <option key={d} value={d}>
                {d === 31 ? 'Último del mes' : d}
              </option>
            ))}
          </select>
        </label>
        {quincenal && (
          <label className="min-w-0">
            <span className="etiqueta">Segundo día</span>
            <select value={dia2} onChange={(ev) => setDia2(ev.target.value)} className="campo">
              {diaOpciones.map((d) => (
                <option key={d} value={d}>
                  {d === 31 ? 'Último del mes' : d}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <label className="mt-2 flex min-h-11 items-center gap-3 text-[15px]">
        <input type="checkbox" checked={flexible} onChange={(ev) => setFlexible(ev.target.checked)} className="h-5 w-5 shrink-0 accent-[var(--color-accent)]" />
        <span>
          La fecha cambia unos días
          <span className="block text-[12px] text-muted">Por ejemplo, el domingo antes o después de la quincena.</span>
        </span>
      </label>
      <label className="mt-3 block min-w-0">
        <span className="etiqueta">{e0 ? 'Cuotas desde' : 'Primera cuota por pagar desde'}</span>
        <input type="date" value={desde} onChange={(ev) => setDesde(ev.target.value)} className="campo" />
      </label>
      <label className="mt-3 block min-w-0">
        <span className="etiqueta">Cierra (opcional)</span>
        <input type="date" value={hasta} min={desde} onChange={(ev) => setHasta(ev.target.value)} className="campo" />
      </label>
      <label className="mt-3 block">
        <span className="etiqueta">Categoría (opcional)</span>
        <select value={cat} onChange={(ev) => setCat(ev.target.value)} className="campo">
          <option value="">Sin categoría</option>
          {ctx.e.categorias
            .filter((c) => !c.archivada)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
        </select>
      </label>
      <ElegirEtiqueta ctx={ctx} valor={etiqueta} cambiar={setEtiqueta} />
      {error && (
        <p role="alert" className="mt-3 text-[14px]" style={{ color: 'var(--arc-p3)' }}>
          {error}
        </p>
      )}
      <button type="button" onClick={() => void guardar()} className="mt-4 min-h-12 w-full rounded-2xl bg-accent font-bold text-bg">
        Guardar
      </button>
    </HojaBase>
  );
}

function HojaMovimiento({ ctx, cerrar, mov }: { ctx: Ctx; cerrar: () => void; mov: Movimiento }) {
  const [monto, setMonto] = useState((mov.monto / 100).toFixed(2));
  const [concepto, setConcepto] = useState(mov.concepto);
  const [cat, setCat] = useState(mov.categoria_id ?? '');
  const [fecha, setFecha] = useState(mov.fecha);
  const [etiqueta, setEtiqueta] = useState<string | null>(mov.etiqueta_id);
  const [confirmar, setConfirmar] = useState(false);
  const [error, setError] = useState('');
  // Un gasto suelto que en realidad era la cuota de un pago fijo: primero las cuotas de su misma categoría.
  const compromisoDe = (id: string) => ctx.e.compromisos.find((c) => c.id === id);
  const cuotas =
    mov.tipo === 'gasto' && !mov.compromiso_id
      ? [...ctx.e.resumen.pendientes].sort((a, b) => Number(compromisoDe(b.compromiso_id)?.categoria_id === mov.categoria_id) - Number(compromisoDe(a.compromiso_id)?.categoria_id === mov.categoria_id))
      : [];
  const [cuota, setCuota] = useState('');
  const enlazar = async () => {
    const p = cuotas.find((x) => `${x.compromiso_id}|${x.fecha}` === cuota);
    if (!p) return;
    try {
      await reactorApi.enlazar(mov.id, p.compromiso_id, p.fecha);
      cerrar();
      await ctx.recargar();
      ctx.avisar(`Listo: ahora es la cuota de ${p.nombre} del ${diaMes(p.fecha)}.`);
    } catch (err) {
      setError(mensajeDe(err));
    }
  };
  const guardar = async () => {
    const c = aCentimos(monto);
    if (!c) return setError('El monto no es válido.');
    try {
      await reactorApi.editar(mov.id, { monto: c, concepto, categoria_id: mov.tipo === 'transferencia' ? null : cat || null, fecha, etiqueta_id: mov.tipo === 'gasto' ? etiqueta : null });
      cerrar();
      await ctx.recargar();
      ctx.avisar('Movimiento corregido.');
    } catch (err) {
      setError(mensajeDe(err));
    }
  };
  const borrar = async () => {
    try {
      await reactorApi.borrar(mov.id);
      cerrar();
      await ctx.recargar();
      ctx.avisar('Movimiento borrado.');
    } catch (err) {
      setError(mensajeDe(err));
    }
  };
  return (
    <HojaBase titulo="Movimiento" cerrar={cerrar}>
      <p className="mt-1 text-[13px] text-muted">
        {{ gasto: 'Gasto', ingreso: 'Ingreso', transferencia: 'Entre cuentas' }[mov.tipo]} · {ctx.e.cuentas.find((c) => c.id === mov.cuenta_id)?.nombre}
        {mov.medio ? ` · ${nombreMedio(mov.medio)}` : ''}
        {mov.origen === 'sin_senal' ? ' · registrado sin señal' : mov.origen === 'foto' ? ' · desde una foto' : ''}
      </p>
      {mov.compromiso_id && mov.periodo && (
        <p className="mt-1 text-[13px]" style={{ color: 'var(--arc-p1)' }}>
          ✓ Cuota de {compromisoDe(mov.compromiso_id)?.nombre ?? 'un pago fijo'} del {diaMes(mov.periodo)}
        </p>
      )}
      <label className="mt-3 block">
        <span className="etiqueta">Monto (S/)</span>
        <input inputMode="decimal" value={monto} onChange={(ev) => setMonto(ev.target.value)} className="campo" />
      </label>
      <label className="mt-3 block">
        <span className="etiqueta">Concepto</span>
        <input value={concepto} onChange={(ev) => setConcepto(ev.target.value)} className="campo" maxLength={80} />
      </label>
      {mov.tipo !== 'transferencia' && (
        <label className="mt-3 block">
          <span className="etiqueta">Categoría</span>
          <select value={cat} onChange={(ev) => setCat(ev.target.value)} className="campo">
            {mov.tipo === 'ingreso' && <option value="">Sin categoría</option>}
            {ctx.e.categorias
              .filter((c) => !c.archivada || c.id === mov.categoria_id)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
          </select>
        </label>
      )}
      {mov.tipo === 'gasto' && <ElegirEtiqueta ctx={ctx} valor={etiqueta} cambiar={setEtiqueta} />}
      <label className="mt-3 block">
        <span className="etiqueta">Fecha</span>
        <input type="date" value={fecha} max={hoyLima()} onChange={(ev) => setFecha(ev.target.value)} className="campo" />
      </label>
      {cuotas.length > 0 && (
        <div className="mt-4 rounded-2xl border border-white/15 p-3">
          <p className="text-[14px] font-semibold">¿Era la cuota de un pago fijo?</p>
          <p className="text-[12px] text-muted">Se marca como pagada en Pagos fijos, sin registrar el gasto otra vez.</p>
          <select value={cuota} onChange={(ev) => setCuota(ev.target.value)} className="campo mt-2" aria-label="Cuota del pago fijo">
            <option value="">Elige la cuota</option>
            {cuotas.map((p) => (
              <option key={`${p.compromiso_id}|${p.fecha}`} value={`${p.compromiso_id}|${p.fecha}`}>
                {p.nombre} · {diaMes(p.fecha)}
              </option>
            ))}
          </select>
          <button type="button" disabled={!cuota} onClick={() => void enlazar()} className="mt-2 min-h-11 w-full rounded-xl border border-accent/50 font-semibold text-accent disabled:opacity-40">
            Marcar como esa cuota
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-[14px]" style={{ color: 'var(--arc-p3)' }}>
          {error}
        </p>
      )}
      <button type="button" onClick={() => void guardar()} className="mt-4 min-h-12 w-full rounded-2xl bg-accent font-bold text-bg">
        Guardar cambios
      </button>
      {confirmar ? (
        <div className="mt-2 rounded-xl border p-3" style={{ borderColor: 'var(--arc-p3)' }}>
          <p className="text-[14px]">¿Borrar este movimiento? Los saldos se recalculan y no se puede deshacer.</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setConfirmar(false)} className="min-h-11 rounded-xl border border-white/15">
              Cancelar
            </button>
            <button type="button" onClick={() => void borrar()} className="min-h-11 rounded-xl font-semibold text-bg" style={{ background: 'var(--arc-p3)' }}>
              Borrar
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirmar(true)} className="mt-2 min-h-11 w-full rounded-xl text-[14px]" style={{ color: 'var(--arc-p3)' }}>
          Borrar movimiento
        </button>
      )}
    </HojaBase>
  );
}

// ═══ LE DEBO A · historial de una deuda (0.23) ═══════════════════════════════════
/** Todo lo que pasó con una deuda, en orden: cuándo empezó, cada vez que subió y cada pago, con lo que quedó debiendo. */
function HojaDeuda({ ctx, cerrar, id }: { ctx: Ctx; cerrar: () => void; id: string }) {
  const c = ctx.e.cuentas.find((x) => x.id === id);
  const [movs, setMovs] = useState<Movimiento[] | null>(null);
  useEffect(() => {
    reactorApi
      .movimientos({ cuenta_id: id })
      .then((r) => setMovs(r.movimientos))
      .catch(() => setMovs([]));
  }, [id, ctx.e]);
  if (!c) return null;
  const o = ctx.oculto;
  const inicio = c.fecha_inicio ?? c.creado?.slice(0, 10) ?? null;
  // Del más antiguo al más nuevo para calcular lo que quedó debiendo después de cada movimiento.
  const asc = [...(movs ?? [])].sort((a, b) => (a.fecha === b.fecha ? ((a.creado ?? '') < (b.creado ?? '') ? -1 : 1) : a.fecha < b.fecha ? -1 : 1));
  let saldo = c.saldo_inicial;
  const filas = asc.map((m) => {
    const sube = m.cuenta_id === id; // un gasto o un préstamo que sale de la deuda la sube; un pago hacia ella la baja
    saldo += sube ? m.monto : -m.monto;
    return { m, sube, queda: saldo };
  });
  const pagado = filas.filter((f) => !f.sube).reduce((a, f) => a + f.m.monto, 0);
  const prestado = c.saldo_inicial + filas.filter((f) => f.sube).reduce((a, f) => a + f.m.monto, 0);
  const pct = prestado > 0 ? Math.min(100, Math.round((pagado / prestado) * 100)) : 0;
  const cuenta = (x: string | null) => ctx.e.cuentas.find((k) => k.id === x)?.nombre ?? '';
  const cat = (x: string | null) => ctx.e.categorias.find((k) => k.id === x)?.nombre;
  return (
    <HojaBase titulo={`Le debo a ${c.nombre}`} cerrar={cerrar}>
      <p className="text-[13px] text-muted">
        {inicio ? `Desde el ${diaMes(inicio)}` : 'Deuda'}
        {c.fecha_meta ? ` · meta: terminar el ${diaMes(c.fecha_meta)}` : ''}
      </p>
      <p className="mt-1 text-[13px] text-muted">{c.saldo > 0 ? 'Te falta pagar' : 'Deuda pagada'}</p>
      <p className="text-[32px] font-extrabold leading-tight tabular-nums" style={c.saldo <= 0 ? { color: 'var(--arc-p1)' } : undefined}>
        {soles(Math.max(0, c.saldo), o)}
      </p>
      <div className="mt-3 h-2 overflow-hidden rounded-full" style={{ background: 'color-mix(in srgb, var(--color-white) 8%, transparent)' }} aria-hidden="true">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--arc-p1)' }} />
      </div>
      <p className="mt-1.5 text-[13px] text-muted">
        Pagaste {soles(pagado, o)} de {soles(prestado, o)} ({pct}%)
      </p>
      {c.saldo > 0 && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => ctx.abrir({ tipo: 'registro', mov: 'transferencia', destino: c.id })} className="min-h-11 rounded-xl bg-accent text-[15px] font-semibold text-bg">
            Pagar una parte
          </button>
          <button type="button" onClick={() => ctx.abrir({ tipo: 'subio_deuda', id: c.id })} className="min-h-11 rounded-xl border border-white/15 text-[15px]">
            Subió la deuda
          </button>
        </div>
      )}
      <p className="etiqueta mt-5">Historial · lo más reciente arriba</p>
      {!movs ? (
        <p className="text-[14px] text-muted">Cargando…</p>
      ) : (
        <ul className="divide-y divide-white/5">
          {[...filas].reverse().map(({ m, sube, queda }) => (
            <li key={m.id}>
              <button type="button" onClick={() => ctx.abrir({ tipo: 'movimiento', mov: m })} className="flex w-full items-center gap-3 py-2.5 text-left">
                <Fecha f={m.fecha} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{sube ? (m.tipo === 'transferencia' ? 'Te prestó más' : 'Pagó algo por ti') : 'Pago'}</span>
                  <span className="block truncate text-[12px] text-muted">
                    {[m.concepto && !/^(Transferencia entre cuentas|Gasto)$/.test(m.concepto) ? m.concepto : null, sube ? (m.tipo === 'transferencia' ? `entró a ${cuenta(m.destino_id)}` : cat(m.categoria_id)) : `desde ${cuenta(m.cuenta_id)}`]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <span className="block text-[12px] text-muted">Quedó en {soles(Math.max(0, queda), o)}</span>
                </span>
                <span className="text-[15px] font-semibold tabular-nums" style={{ color: sube ? 'var(--arc-p3)' : 'var(--arc-p1)' }}>
                  {sube ? '+' : '−'} {soles(m.monto, o)}
                </span>
              </button>
            </li>
          ))}
          <li className="flex items-center gap-3 py-2.5">
            {inicio ? <Fecha f={inicio} /> : <span className="w-11" />}
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold">Deuda inicial</span>
              <span className="block text-[12px] text-muted">Lo que le debías al anotarla</span>
            </span>
            <span className="text-[15px] font-semibold tabular-nums">{soles(c.saldo_inicial, o)}</span>
          </li>
        </ul>
      )}
      <button type="button" onClick={() => ctx.abrir({ tipo: 'cuenta', cuenta: c })} className="mt-4 min-h-11 w-full rounded-xl border border-white/15 text-[14px] text-muted">
        Editar nombre, fechas o el monto inicial
      </button>
    </HojaBase>
  );
}

/** «Subió la deuda»: queda anotado con su fecha, como un préstamo más (entra plata a tu cuenta) o algo que pagó por ti. */
function HojaSubioDeuda({ ctx, cerrar, id }: { ctx: Ctx; cerrar: () => void; id: string }) {
  const c = ctx.e.cuentas.find((x) => x.id === id);
  const [como, setComo] = useState<'presto' | 'pago'>('presto');
  const [monto, setMonto] = useState('');
  const [fecha, setFecha] = useState(hoyLima());
  const [concepto, setConcepto] = useState('');
  const cuentas = ctx.e.cuentas.filter((k) => !k.archivada && !esDeuda(k.tipo));
  const [destino, setDestino] = useState(cuentas.find((k) => k.tipo === 'efectivo')?.id ?? cuentas[0]?.id ?? '');
  const [categoria, setCategoria] = useState('');
  const [error, setError] = useState('');
  if (!c) return null;
  const guardar = async () => {
    setError('');
    const cent = aCentimos(monto);
    if (!cent) return setError('Escribe el monto, por ejemplo 50 o 50.50.');
    if (como === 'pago' && !categoria) return setError('Elige en qué pagó por ti.');
    try {
      const r = await enviarMovimiento(
        `${BASE}/movimientos`,
        como === 'presto'
          ? { tipo: 'transferencia', monto: cent, fecha, cuenta_id: c.id, destino_id: destino, concepto: concepto.trim() || `Préstamo de ${c.nombre}` }
          : { tipo: 'gasto', monto: cent, fecha, cuenta_id: c.id, categoria_id: categoria, concepto: concepto.trim() || `Pagó ${c.nombre}` },
      );
      cerrar();
      await ctx.recargar();
      ctx.avisar(r.enCola ? 'Sin señal: quedó guardado en tu iPhone.' : `La deuda con ${c.nombre} subió ${soles(cent)}.`);
    } catch (err) {
      setError(mensajeDe(err));
    }
  };
  return (
    <HojaBase titulo={`Subió la deuda con ${c.nombre}`} cerrar={cerrar}>
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ['presto', 'Me prestó plata', 'Entra a una de tus cuentas'],
            ['pago', 'Pagó algo por mí', 'Cuenta como un gasto tuyo'],
          ] as const
        ).map(([v, t, ayuda]) => (
          <button key={v} type="button" aria-pressed={como === v} onClick={() => setComo(v)} className={`rounded-xl border p-3 text-left ${como === v ? 'border-accent bg-accent/10' : 'border-white/15'}`}>
            <span className={`block text-[15px] font-semibold ${como === v ? 'text-accent' : ''}`}>{t}</span>
            <span className="block text-[12px] text-muted">{ayuda}</span>
          </button>
        ))}
      </div>
      <label className="mt-3 block">
        <span className="etiqueta">Monto (S/)</span>
        <input inputMode="decimal" value={monto} onChange={(ev) => setMonto(ev.target.value)} className="campo" placeholder="0.00" aria-label="Monto en soles" />
      </label>
      {como === 'presto' ? (
        <label className="mt-3 block">
          <span className="etiqueta">Entró a</span>
          <select value={destino} onChange={(ev) => setDestino(ev.target.value)} className="campo">
            {cuentas.map((k) => (
              <option key={k.id} value={k.id}>
                {k.nombre}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div className="mt-3">
          <span className="etiqueta">¿En qué pagó por ti?</span>
          <div className="flex flex-wrap gap-2">
            {ctx.e.categorias
              .filter((k) => !k.archivada)
              .map((k) => (
                <button key={k.id} type="button" aria-pressed={categoria === k.id} onClick={() => setCategoria(k.id)} className={`min-h-10 rounded-full border px-3 text-[14px] ${categoria === k.id ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}>
                  {k.nombre}
                </button>
              ))}
          </div>
        </div>
      )}
      <label className="mt-3 block min-w-0">
        <span className="etiqueta">Fecha</span>
        <input type="date" value={fecha} max={hoyLima()} onChange={(ev) => setFecha(ev.target.value)} className="campo" />
      </label>
      <label className="mt-3 block">
        <span className="etiqueta">Detalle (opcional)</span>
        <input value={concepto} onChange={(ev) => setConcepto(ev.target.value)} className="campo" maxLength={80} placeholder={como === 'presto' ? 'Para el pasaje, para el mercado…' : 'Mercado, medicinas…'} />
      </label>
      {error && (
        <p role="alert" className="mt-3 text-[14px]" style={{ color: 'var(--arc-p3)' }}>
          {error}
        </p>
      )}
      <button type="button" onClick={() => void guardar()} className="mt-4 min-h-12 w-full rounded-2xl bg-accent font-bold text-bg">
        Guardar
      </button>
    </HojaBase>
  );
}

function HojaCuenta({ ctx, cerrar, cuenta, tipoInicial }: { ctx: Ctx; cerrar: () => void; cuenta?: Cuenta; tipoInicial?: TipoCuenta }) {
  const [nombre, setNombre] = useState(cuenta?.nombre ?? '');
  const [tipo, setTipo] = useState<TipoCuenta>(cuenta?.tipo ?? tipoInicial ?? 'banco');
  const [saldo, setSaldo] = useState(cuenta ? (cuenta.saldo / 100).toFixed(2) : '');
  const [enDisp, setEnDisp] = useState(cuenta ? !!cuenta.en_disponible : tipoInicial !== 'persona');
  const [meta, setMeta] = useState(cuenta?.fecha_meta ?? '');
  const [inicio, setInicio] = useState(cuenta?.fecha_inicio ?? (cuenta ? '' : hoyLima()));
  const [error, setError] = useState('');
  const guardar = async () => {
    setError('');
    const s = saldo.trim().startsWith('-') ? (aCentimos(saldo.trim().slice(1)) ?? NaN) * -1 : aCentimos(saldo || '0');
    if (s === null || Number.isNaN(s)) return setError('El saldo no es válido.');
    try {
      if (cuenta) {
        // Ajustar el saldo actual: se corrige el saldo inicial por la diferencia, sin tocar tus movimientos.
        await reactorApi.editarCuenta(cuenta.id, { nombre, en_disponible: enDisp, saldo_inicial: cuenta.saldo_inicial + (s - cuenta.saldo), ...(tipo === 'persona' ? { fecha_meta: meta || null, fecha_inicio: inicio || null } : {}) });
      } else await reactorApi.cuenta({ nombre, tipo, saldo_inicial: s, en_disponible: enDisp, fecha_meta: tipo === 'persona' ? meta || null : null, fecha_inicio: tipo === 'persona' ? inicio || null : null });
      cerrar();
      await ctx.recargar();
      ctx.avisar(cuenta ? 'Cuenta actualizada.' : 'Cuenta agregada.');
    } catch (err) {
      setError(mensajeDe(err));
    }
  };
  return (
    <HojaBase titulo={cuenta ? cuenta.nombre : 'Nueva cuenta'} cerrar={cerrar}>
      <label className="mt-3 block">
        <span className="etiqueta">Nombre</span>
        <input value={nombre} onChange={(ev) => setNombre(ev.target.value)} className="campo" maxLength={60} placeholder={tipo === 'persona' ? 'Mamá, Fernando…' : 'BCP · Gasto diario'} />
      </label>
      {!cuenta && (
        <div className="mt-3">
          <span className="etiqueta">Tipo</span>
          <div className="grid grid-cols-2 gap-1.5">
            {TIPOS_CUENTA.map((t) => (
              <button key={t.id} type="button" aria-pressed={tipo === t.id} onClick={() => setTipo(t.id)} className={`min-h-11 rounded-xl border text-[14px] ${tipo === t.id ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}>
                {t.nombre}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[13px] text-muted">{TIPOS_CUENTA.find((t) => t.id === tipo)?.ayuda}</p>
        </div>
      )}
      <label className="mt-3 block">
        <span className="etiqueta">{tipo === 'persona' ? (cuenta ? 'Lo que le debes hoy (S/)' : 'Cuánto te prestó (S/)') : tipo === 'credito' ? 'Lo que debes hoy (S/)' : 'Saldo actual (S/)'}</span>
        <input inputMode="decimal" value={saldo} onChange={(ev) => setSaldo(ev.target.value)} className="campo" placeholder="0.00" />
      </label>
      {cuenta && (
        <p className="mt-1 text-[13px] text-muted">
          {tipo === 'persona'
            ? 'Cambiar este total corrige la deuda inicial. Si te prestó más, usa mejor «Subió la deuda»: así queda con su fecha en el historial.'
            : 'Si cambias el saldo, REACTOR lo ajusta sin borrar tus movimientos.'}
        </p>
      )}
      {tipo === 'persona' && (
        <label className="mt-3 block min-w-0">
          <span className="etiqueta">Fecha de la deuda (cuándo te prestó)</span>
          <input type="date" value={inicio} max={hoyLima()} onChange={(ev) => setInicio(ev.target.value)} className="campo" />
        </label>
      )}
      {tipo === 'persona' && (
        <label className="mt-3 block min-w-0">
          <span className="etiqueta">Terminar de pagar el (opcional)</span>
          <input type="date" value={meta} onChange={(ev) => setMeta(ev.target.value)} className="campo" />
        </label>
      )}
      {tipo !== 'ahorro' && (
        <label className="mt-3 flex min-h-11 items-center gap-3 text-[15px]">
          <input type="checkbox" checked={enDisp} onChange={(ev) => setEnDisp(ev.target.checked)} className="h-5 w-5 accent-[var(--color-accent)]" />
          {esDeuda(tipo) ? 'Reservar en mi Disponible lo que debo' : 'Cuenta para gastar (entra en mi Disponible)'}
        </label>
      )}
      {tipo === 'persona' && <p className="text-[12px] text-muted">Si le pagas por partes, déjalo sin marcar: así tu Disponible no baja de golpe por toda la deuda.</p>}
      {error && (
        <p role="alert" className="mt-3 text-[14px]" style={{ color: 'var(--arc-p3)' }}>
          {error}
        </p>
      )}
      <button type="button" disabled={!nombre.trim()} onClick={() => void guardar()} className="mt-4 min-h-12 w-full rounded-2xl bg-accent font-bold text-bg disabled:opacity-40">
        Guardar
      </button>
      {cuenta && (
        <button
          type="button"
          onClick={() => void reactorApi.editarCuenta(cuenta.id, { archivada: 1 }).then(() => (cerrar(), ctx.recargar(), ctx.avisar(`${cuenta.nombre} archivada.`)))}
          className="mt-2 min-h-11 w-full rounded-xl text-[14px] text-muted"
        >
          Archivar cuenta
        </button>
      )}
    </HojaBase>
  );
}

function HojaCategoria({ ctx, cerrar, categoria }: { ctx: Ctx; cerrar: () => void; categoria?: Categoria }) {
  const [nombre, setNombre] = useState(categoria?.nombre ?? '');
  const [limite, setLimite] = useState(categoria?.limite_mes ? (categoria.limite_mes / 100).toFixed(2) : '');
  const [error, setError] = useState('');
  const guardar = async () => {
    setError('');
    const l = limite.trim() ? aCentimos(limite) : null;
    if (limite.trim() && !l) return setError('El límite no es válido.');
    try {
      if (categoria) await reactorApi.editarCategoria(categoria.id, { nombre, limite_mes: l });
      else await reactorApi.categoria({ nombre, limite_mes: l });
      cerrar();
      await ctx.recargar();
      ctx.avisar(categoria ? 'Categoría actualizada.' : 'Categoría agregada.');
    } catch (err) {
      setError(mensajeDe(err));
    }
  };
  return (
    <HojaBase titulo={categoria ? categoria.nombre : 'Nueva categoría'} cerrar={cerrar}>
      <label className="mt-3 block">
        <span className="etiqueta">Nombre</span>
        <input value={nombre} onChange={(ev) => setNombre(ev.target.value)} className="campo" maxLength={40} />
      </label>
      <label className="mt-3 block">
        <span className="etiqueta">Límite al mes (sobre) · déjalo vacío si no quieres sobre</span>
        <input inputMode="decimal" value={limite} onChange={(ev) => setLimite(ev.target.value)} className="campo" placeholder="S/ 200" />
      </label>
      {error && (
        <p role="alert" className="mt-3 text-[14px]" style={{ color: 'var(--arc-p3)' }}>
          {error}
        </p>
      )}
      <button type="button" disabled={!nombre.trim()} onClick={() => void guardar()} className="mt-4 min-h-12 w-full rounded-2xl bg-accent font-bold text-bg disabled:opacity-40">
        Guardar
      </button>
      {categoria && (
        <button
          type="button"
          onClick={() => void reactorApi.editarCategoria(categoria.id, { archivada: 1 }).then(() => (cerrar(), ctx.recargar(), ctx.avisar(`${categoria.nombre} archivada. Sus movimientos se conservan.`)))}
          className="mt-2 min-h-11 w-full rounded-xl text-[14px] text-muted"
        >
          Archivar categoría
        </button>
      )}
    </HojaBase>
  );
}

/** «¿Para quién?»: Benji, Pareja… Un toque la elige; «+ Nueva» la crea ahí mismo. */
function ElegirEtiqueta({ ctx, valor, cambiar, ayuda }: { ctx: Ctx; valor: string | null; cambiar: (id: string | null) => void; ayuda?: string }) {
  const [creando, setCreando] = useState(false);
  const [nombre, setNombre] = useState('');
  const activas = ctx.e.etiquetas.filter((t) => !t.archivada || t.id === valor);
  const crear = async () => {
    if (!nombre.trim()) return;
    const r = await reactorApi.etiqueta(nombre.trim());
    await ctx.recargar();
    cambiar(r.id);
    setCreando(false);
    setNombre('');
  };
  return (
    <div className="mt-3">
      <span className="etiqueta">¿Para quién? (opcional)</span>
      <div className="flex flex-wrap gap-2">
        {activas.map((t) => (
          <button key={t.id} type="button" aria-pressed={valor === t.id} onClick={() => cambiar(valor === t.id ? null : t.id)} className={`min-h-10 rounded-full border px-3 text-[14px] ${valor === t.id ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}>
            {t.nombre}
          </button>
        ))}
        {creando ? (
          <span className="flex gap-1.5">
            <input autoFocus value={nombre} onChange={(ev) => setNombre(ev.target.value)} placeholder="Benji, Pareja…" maxLength={30} className="campo !min-h-10 w-36 !py-1" aria-label="Nombre de la etiqueta" />
            <button type="button" onClick={() => void crear()} className="min-h-10 rounded-full bg-accent px-3 text-[14px] font-semibold text-bg">
              Crear
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setCreando(true)} className="min-h-10 rounded-full border border-dashed border-white/25 px-3 text-[14px] text-muted">
            + Nueva
          </button>
        )}
      </div>
      {ayuda && <p className="mt-1.5 text-[12px] text-muted">{ayuda}</p>}
    </div>
  );
}

/** Modo salida: «Estoy con Benji». Mientras está activo, todo lo que registras lleva esa etiqueta; se apaga solo al
 * terminar el día. Activo, se muestra como una franja delgada arriba de todo. */
function ModoSalida({ e, recargar, avisar, soloActivo, soloInactivo }: Pick<Ctx, 'e' | 'recargar' | 'avisar'> & { soloActivo?: boolean; soloInactivo?: boolean }) {
  const activas = e.etiquetas.filter((t) => !t.archivada);
  if (!activas.length) return null;
  const actual = activas.find((t) => t.id === e.salida);
  if ((soloActivo && !actual) || (soloInactivo && actual)) return null;
  const poner = async (id: string | null) => {
    await reactorApi.config({ salida: id });
    await recargar();
    avisar(id ? `Modo salida con ${activas.find((t) => t.id === id)?.nombre}: todo lo que registres se etiqueta.` : 'Modo salida terminado.');
  };
  if (actual)
    return (
      <div role="status" className="flex items-center justify-between gap-3 rounded-full border border-accent/50 bg-accent/10 py-1 pl-4 pr-1">
        <span className="min-w-0 truncate text-[13px]">
          <span className="font-semibold text-accent">● Con {actual.nombre}</span>
          <span className="text-muted"> · se etiqueta solo · se apaga al terminar el día</span>
        </span>
        <button type="button" onClick={() => void poner(null)} className="min-h-9 shrink-0 rounded-full border border-white/15 bg-surface px-3 text-[13px] font-semibold">
          Terminar
        </button>
      </div>
    );
  return (
    <div className="-mx-4 flex min-w-0 gap-2 overflow-x-auto px-4">
      {activas.map((t) => (
        <button key={t.id} type="button" onClick={() => void poner(t.id)} className="min-h-11 shrink-0 rounded-xl border border-dashed border-accent/50 px-4 text-[14px] text-accent">
          Estoy con {t.nombre}
        </button>
      ))}
    </div>
  );
}

function EditarEtiquetas({ e, recargar, avisar }: Pick<Ctx, 'e' | 'recargar' | 'avisar'>) {
  const [nombre, setNombre] = useState('');
  const activas = e.etiquetas.filter((t) => !t.archivada);
  return (
    <>
      <p className="text-[14px] text-muted">Para saber cuánto cuesta en total una persona o un plan, sin sacar el gasto de su categoría.</p>
      <ul className="mt-2 divide-y divide-white/5">
        {activas.map((t) => (
          <li key={t.id} className="flex items-center justify-between py-2">
            <span className="text-[15px]">{t.nombre}</span>
            <button
              type="button"
              onClick={() => void reactorApi.editarEtiqueta(t.id, { archivada: 1 }).then(recargar).then(() => avisar(`${t.nombre} archivada. Sus gastos se conservan.`))}
              className="min-h-10 px-2 text-[13px] text-muted"
            >
              Archivar
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex gap-2">
        <input value={nombre} onChange={(ev) => setNombre(ev.target.value)} placeholder="Benji, Pareja…" maxLength={30} className="campo flex-1" aria-label="Nueva etiqueta" />
        <button
          type="button"
          disabled={!nombre.trim()}
          onClick={() => void reactorApi.etiqueta(nombre.trim()).then(recargar).then(() => (avisar(`Etiqueta ${nombre.trim()} creada.`), setNombre('')))}
          className="min-h-11 rounded-xl bg-accent px-4 font-semibold text-bg disabled:opacity-40"
        >
          +
        </button>
      </div>
    </>
  );
}

function HojaEtiqueta({ ctx, cerrar, id }: { ctx: Ctx; cerrar: () => void; id: string }) {
  const t = ctx.e.resumen.etiquetas.find((x) => x.etiqueta_id === id);
  const [movs, setMovs] = useState<Movimiento[] | null>(null);
  const hoy = ctx.e.resumen.hoy;
  useEffect(() => {
    reactorApi
      .movimientos({ etiqueta_id: id, desde: `${hoy.slice(0, 7)}-01`, hasta: hoy })
      .then((r) => setMovs(r.movimientos.filter((m) => m.tipo === 'gasto')))
      .catch(() => setMovs([]));
  }, [id, hoy, ctx.e]);
  if (!t) return null;
  const o = ctx.oculto;
  const cat = (c: string | null) => ctx.e.categorias.find((x) => x.id === c)?.nombre ?? 'Sin categoría';
  const max = Math.max(1, ...t.por_categoria.map((c) => c.total));
  const dif = t.total - t.mes_anterior;
  return (
    <HojaBase titulo={`${t.nombre} · ${soloMes(hoy)}`} cerrar={cerrar}>
      <p className="mt-1 text-[13px] text-muted">Todo lo que gastaste con esta etiqueta este mes, de cualquier categoría.</p>
      <p className="mt-1 text-[32px] font-extrabold tabular-nums">{soles(t.total, o)}</p>
      {t.mes_anterior > 0 && (
        <p className="text-[14px]" style={{ color: dif <= 0 ? 'var(--arc-p1)' : 'var(--arc-p3)' }}>
          {dif <= 0 ? '▼' : '▲'} {soles(Math.abs(dif), o)} {dif <= 0 ? 'menos' : 'más'} que el mes pasado ({soles(t.mes_anterior, o)})
        </p>
      )}
      {t.por_categoria.length > 0 && (
        <div className="mt-4 rounded-2xl bg-card p-4">
          <p className="text-[14px] font-semibold">En qué se fue</p>
          <ul className="mt-2 grid gap-2.5">
            {t.por_categoria.map((c) => (
              <li key={c.categoria_id ?? 'sin'}>
                <span className="flex justify-between text-[14px]">
                  <span>{cat(c.categoria_id)}</span>
                  <span className="tabular-nums">{soles(c.total, o)}</span>
                </span>
                <span className="mt-1 block h-2 rounded-full bg-white/10">
                  <span className="block h-full rounded-full bg-accent" style={{ width: `${(c.total / max) * 100}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="etiqueta mt-4">Cada gasto</p>
      {movs === null ? (
        <p className="text-muted">Cargando…</p>
      ) : movs.length ? (
        <ul className="divide-y divide-white/5">
          {movs.map((m) => (
            <FilaMovimiento key={m.id} m={m} e={ctx.e} oculto={o} conFecha abrir={() => ctx.abrir({ tipo: 'movimiento', mov: m })} />
          ))}
        </ul>
      ) : (
        <p className="text-[14px] text-muted">Aún no hay gastos con esta etiqueta este mes.</p>
      )}
    </HojaBase>
  );
}

function FilaPorCobrar({ e, oculto, abrir }: Pick<Ctx, 'e' | 'oculto' | 'abrir'>) {
  const n = e.por_cobrar.length;
  return (
    <button
      type="button"
      // Con uno o más montos se abre la lista, que tiene «+ Agregar otro»; sin ninguno, el formulario para agregar.
      onClick={() => abrir({ tipo: 'por_cobrar' })}
      className="flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-surface px-4 text-left"
    >
      <span>
        <span className="block text-[12px] text-muted">Por cobrar · no suma a tu Disponible</span>
        <span className="block text-[17px] font-bold tabular-nums">{n ? soles(e.resumen.por_cobrar, oculto) : 'Nada pendiente'}</span>
      </span>
      <span className="text-[13px] text-accent">{n ? `${n} ${n === 1 ? 'monto' : 'montos'} ›` : '+ Agregar'}</span>
    </button>
  );
}

function HojaPorCobrar({ ctx, cerrar, item }: { ctx: Ctx; cerrar: () => void; item?: PorCobrar }) {
  const { e } = ctx;
  // Sin un monto elegido y con varios pendientes: la lista para elegir cuál.
  const [elegido, setElegido] = useState<PorCobrar | undefined>(item);
  const [nuevo, setNuevo] = useState(!item && !e.por_cobrar.length);
  const [concepto, setConcepto] = useState('');
  const [monto, setMonto] = useState('');
  const [fechaEsp, setFechaEsp] = useState('');
  const [cobrado, setCobrado] = useState('');
  const [cuenta, setCuenta] = useState(e.cuentas.find((c) => !c.archivada && c.tipo === 'banco')?.id ?? '');
  const [fecha, setFecha] = useState(hoyLima());
  const [error, setError] = useState('');
  const o = ctx.oculto;
  const crear = async () => {
    setError('');
    const c = aCentimos(monto);
    if (!c) return setError('Escribe cuánto esperas cobrar.');
    try {
      await reactorApi.porCobrar({ concepto, monto: c, fecha_esperada: fechaEsp || null });
      cerrar();
      await ctx.recargar();
      ctx.avisar(`Por cobrar: ${soles(c)}. No suma a tu Disponible hasta que lo cobres.`);
    } catch (err) {
      setError(mensajeDe(err));
    }
  };
  const cobrar = async (p: PorCobrar) => {
    setError('');
    const c = cobrado.trim() ? aCentimos(cobrado) : p.monto;
    if (!c) return setError('Escribe cuánto te pagaron.');
    try {
      const r = await enviarMovimiento(`${BASE}/por-cobrar/${p.id}/cobrar`, { monto: c, cuenta_id: cuenta, fecha, concepto: p.concepto, origen: 'por_cobrar' });
      cerrar();
      if (r.enCola) ctx.avisar('Sin señal: el cobro quedó guardado en tu iPhone.');
      else {
        await ctx.recargar();
        ctx.avisar(`+ ${soles(c)} · ${e.cuentas.find((x) => x.id === cuenta)?.nombre ?? ''}${c < p.monto ? ` · quedan ${soles(p.monto - c)} por cobrar` : ''}`);
      }
    } catch (err) {
      setError(mensajeDe(err));
    }
  };
  const err = error && (
    <p role="alert" className="mt-3 text-[14px]" style={{ color: 'var(--arc-p3)' }}>
      {error}
    </p>
  );
  if (nuevo)
    return (
      <HojaBase titulo="Lo que esperas cobrar" cerrar={cerrar}>
        <p className="mt-1 text-[14px] text-muted">Se ve aparte y no suma a tu Disponible: entra cuando tocas «Ya me pagaron».</p>
        <label className="mt-3 block">
          <span className="etiqueta">De quién o por qué</span>
          <input value={concepto} onChange={(ev) => setConcepto(ev.target.value)} placeholder="CAENE · resto del sueldo" className="campo" maxLength={80} />
        </label>
        <label className="mt-3 block">
          <span className="etiqueta">Monto (S/)</span>
          <input inputMode="decimal" value={monto} onChange={(ev) => setMonto(ev.target.value)} placeholder="0.00" className="campo" />
        </label>
        <label className="mt-3 block">
          <span className="etiqueta">Fecha esperada (opcional)</span>
          <input type="date" value={fechaEsp} onChange={(ev) => setFechaEsp(ev.target.value)} className="campo" />
        </label>
        {err}
        <button type="button" disabled={!concepto.trim()} onClick={() => void crear()} className="mt-4 min-h-12 w-full rounded-2xl bg-accent font-bold text-bg disabled:opacity-40">
          Guardar
        </button>
      </HojaBase>
    );
  if (!elegido)
    return (
      <HojaBase titulo="Por cobrar" cerrar={cerrar}>
        <ul className="mt-2 divide-y divide-white/5">
          {e.por_cobrar.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => setElegido(p)} className="flex w-full justify-between gap-3 py-3 text-left">
                <span>
                  <span className="block text-[15px] font-semibold">{p.concepto}</span>
                  <span className="block text-[12px] text-muted">{p.fecha_esperada ? `Esperado el ${diaMes(p.fecha_esperada)}` : 'Sin fecha'}</span>
                </span>
                <span className="tabular-nums">{soles(p.monto, o)}</span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setNuevo(true)} className="mt-3 min-h-11 w-full rounded-xl border border-accent/50 font-semibold text-accent">
          + Agregar otro
        </button>
      </HojaBase>
    );
  return (
    <HojaBase titulo={elegido.concepto} cerrar={cerrar}>
      <p className="mt-1 text-[30px] font-extrabold tabular-nums">{soles(elegido.monto, o)}</p>
      <p className="text-[13px] text-muted">
        {elegido.fecha_esperada ? `Esperado el ${diaMes(elegido.fecha_esperada)}` : 'Sin fecha esperada'}
        {elegido.cobrado_total > 0 ? ` · ya cobraste ${soles(elegido.cobrado_total, o)}` : ''}
      </p>
      <div className="mt-4 rounded-2xl border border-accent/40 p-4">
        <p className="text-[15px] font-semibold">Ya me pagaron</p>
        <label className="mt-2 block">
          <span className="etiqueta">Cuánto (vacío = todo)</span>
          <input inputMode="decimal" value={cobrado} onChange={(ev) => setCobrado(ev.target.value)} placeholder={(elegido.monto / 100).toFixed(2)} className="campo" aria-label="Monto cobrado" />
        </label>
        <label className="mt-2 block">
          <span className="etiqueta">Entró a</span>
          <select value={cuenta} onChange={(ev) => setCuenta(ev.target.value)} className="campo">
            {e.cuentas
              .filter((c) => !c.archivada && !esDeuda(c.tipo))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
          </select>
        </label>
        <label className="mt-2 block">
          <span className="etiqueta">Fecha</span>
          <input type="date" value={fecha} max={hoyLima()} onChange={(ev) => setFecha(ev.target.value)} className="campo" />
        </label>
        <button type="button" onClick={() => void cobrar(elegido)} className="mt-3 min-h-12 w-full rounded-2xl bg-accent font-bold text-bg">
          Registrar el cobro
        </button>
        <p className="mt-2 text-[12px] text-muted">Si te pagaron solo una parte, el resto sigue aquí por cobrar.</p>
      </div>
      {err}
      <button
        type="button"
        onClick={() =>
          void reactorApi
            .editarPorCobrar(elegido.id, { anular: true })
            .then(() => (cerrar(), ctx.recargar(), ctx.avisar('Ya no aparece en Por cobrar.', async () => void (await reactorApi.editarPorCobrar(elegido.id, { anular: false })))))
        }
        className="mt-3 min-h-11 w-full rounded-xl text-[14px] text-muted"
      >
        Ya no lo voy a cobrar
      </button>
    </HojaBase>
  );
}

// ═══ CONFIGURACIÓN GUIADA ══════════════════════════════════════════════════════
const CUENTAS_SUGERIDAS: { nombre: string; tipo: TipoCuenta }[] = [
  { nombre: 'BCP · Ingresos y compromisos', tipo: 'banco' },
  { nombre: 'BCP · Gasto diario (Yape)', tipo: 'banco' },
  { nombre: 'Efectivo', tipo: 'efectivo' },
  { nombre: 'Ahorro', tipo: 'ahorro' },
];
const CATEGORIAS_SUGERIDAS = ['Alimentos', 'Hogar', 'Pasajes', 'Gustos', 'Pareja', 'Extras', 'Gym', 'Benji', 'Juntas', 'Suscripciones'];
const ATAJOS_SUGERIDOS = [
  { nombre: 'Pasajes', categoria: 'Pasajes' },
  { nombre: 'Almuerzos', categoria: 'Alimentos' },
  { nombre: 'Gustos', categoria: 'Gustos' },
  { nombre: 'Extras', categoria: 'Extras' },
  { nombre: 'Taxis', categoria: 'Pasajes' },
];

function Configurar({ listo }: { listo: () => Promise<void> }) {
  const [paso, setPaso] = useState(1);
  const [cuentas, setCuentas] = useState(CUENTAS_SUGERIDAS.map((c) => ({ ...c, saldo: '', usar: true })));
  const [cats, setCats] = useState(CATEGORIAS_SUGERIDAS.map((n) => ({ nombre: n, limite: '', usar: true })));
  const [nueva, setNueva] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const elegidas = cuentas.filter((c) => c.usar && c.nombre.trim());
  const terminar = async () => {
    setError('');
    const malas = elegidas.filter((c) => aCentimos(c.saldo || '0') === null);
    if (malas.length) return setError(`Revisa el saldo de ${malas[0].nombre}.`);
    const malCat = cats.filter((c) => c.usar && c.limite.trim() && !aCentimos(c.limite));
    if (malCat.length) return setError(`Revisa el límite de ${malCat[0].nombre}.`);
    setEnviando(true);
    try {
      const usadas = cats.filter((c) => c.usar);
      await reactorApi.configurar({
        cuentas: elegidas.map((c) => ({ nombre: c.nombre.trim(), tipo: c.tipo, saldo_inicial: aCentimos(c.saldo || '0') })),
        categorias: usadas.map((c) => ({ nombre: c.nombre, limite_mes: c.limite.trim() ? aCentimos(c.limite) : null })),
        atajos: ATAJOS_SUGERIDOS.filter((a) => usadas.some((c) => c.nombre === a.categoria)),
      });
      await listo();
    } catch (err) {
      setError(mensajeDe(err));
      setEnviando(false);
    }
  };
  return (
    <Marco>
      <div className="mt-4 rounded-3xl border border-accent/40 bg-surface p-5">
        <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Configuración · paso {paso} de 2</p>
        {paso === 1 ? (
          <>
            <h2 className="mt-1 font-display text-[24px] font-semibold">Tus cuentas y saldos de hoy</h2>
            <p className="mt-1 text-[14px] text-muted">Escribe lo que ves hoy en tu app del banco y en tu billetera. Solo datos reales: puedes quitar o renombrar las que no uses.</p>
            <ul className="mt-3 grid gap-2.5">
              {cuentas.map((c, i) => (
                <li key={i} className={`rounded-2xl border p-3 ${c.usar ? 'border-white/15' : 'border-white/5 opacity-50'}`}>
                  <div className="flex items-center gap-2">
                    <input value={c.nombre} onChange={(ev) => setCuentas(cuentas.map((x, j) => (j === i ? { ...x, nombre: ev.target.value } : x)))} className="campo flex-1" aria-label="Nombre de la cuenta" />
                    <button type="button" onClick={() => setCuentas(cuentas.map((x, j) => (j === i ? { ...x, usar: !x.usar } : x)))} className="min-h-11 rounded-xl px-3 text-[13px] text-muted">
                      {c.usar ? 'Quitar' : 'Usar'}
                    </button>
                  </div>
                  {c.usar && (
                    <div className="mt-2 grid grid-cols-[1fr_auto] items-center gap-2">
                      <input inputMode="decimal" value={c.saldo} onChange={(ev) => setCuentas(cuentas.map((x, j) => (j === i ? { ...x, saldo: ev.target.value } : x)))} placeholder={c.tipo === 'credito' ? 'Lo que debes (S/)' : 'Saldo de hoy (S/)'} className="campo" aria-label={`Saldo de ${c.nombre}`} />
                      <span className="text-[12px] text-muted">{TIPOS_CUENTA.find((t) => t.id === c.tipo)?.nombre}</span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => setCuentas([...cuentas, { nombre: 'Tarjeta de crédito', tipo: 'credito', saldo: '', usar: true }])} className="mt-2 text-[14px] text-accent">
              + Agregar una tarjeta de crédito
            </button>
            <button type="button" onClick={() => setCuentas([...cuentas, { nombre: '', tipo: 'banco', saldo: '', usar: true }])} className="ml-4 mt-2 text-[14px] text-accent">
              + Otra cuenta
            </button>
            <p className="mt-3 text-[13px] text-muted">El ahorro no cuenta para gastar. Yape usa el saldo de la cuenta del BCP a la que está vinculado: regístralo con esa cuenta.</p>
            <button type="button" disabled={!elegidas.length} onClick={() => setPaso(2)} className="mt-4 min-h-12 w-full rounded-2xl bg-accent font-bold text-bg disabled:opacity-40">
              Siguiente
            </button>
          </>
        ) : (
          <>
            <h2 className="mt-1 font-display text-[24px] font-semibold">Tus categorías y sobres</h2>
            <p className="mt-1 text-[14px] text-muted">Pon un límite al mes en las que quieras controlar (tus sobres). Las demás solo registran. Lo puedes cambiar cuando quieras.</p>
            <ul className="mt-3 grid gap-2">
              {cats.map((c, i) => (
                <li key={c.nombre} className={`grid grid-cols-[1fr_120px_auto] items-center gap-2 ${c.usar ? '' : 'opacity-50'}`}>
                  <span className="text-[15px]">{c.nombre}</span>
                  <input inputMode="decimal" disabled={!c.usar} value={c.limite} onChange={(ev) => setCats(cats.map((x, j) => (j === i ? { ...x, limite: ev.target.value } : x)))} placeholder="Sin sobre" className="campo" aria-label={`Límite de ${c.nombre}`} />
                  <button type="button" onClick={() => setCats(cats.map((x, j) => (j === i ? { ...x, usar: !x.usar } : x)))} className="min-h-11 px-2 text-[13px] text-muted">
                    {c.usar ? 'Quitar' : 'Usar'}
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex gap-2">
              <input value={nueva} onChange={(ev) => setNueva(ev.target.value)} placeholder="Otra categoría" className="campo flex-1" maxLength={40} />
              <button
                type="button"
                disabled={!nueva.trim() || cats.some((c) => c.nombre.toLowerCase() === nueva.trim().toLowerCase())}
                onClick={() => (setCats([...cats, { nombre: nueva.trim(), limite: '', usar: true }]), setNueva(''))}
                className="min-h-11 rounded-xl bg-white/10 px-4 disabled:opacity-40"
              >
                +
              </button>
            </div>
            <p className="mt-3 text-[13px] text-muted">Tus juntas, el Gym y Benji los agregas después en Plan, con su día de pago.</p>
            {error && (
              <p role="alert" className="mt-3 text-[14px]" style={{ color: 'var(--arc-p3)' }}>
                {error}
              </p>
            )}
            <div className="mt-4 grid grid-cols-[auto_1fr] gap-2">
              <button type="button" onClick={() => setPaso(1)} className="min-h-12 rounded-2xl border border-white/15 px-4">
                Atrás
              </button>
              <button type="button" disabled={enviando} onClick={() => void terminar()} className="min-h-12 rounded-2xl bg-accent font-bold text-bg disabled:opacity-50">
                {enviando ? 'Guardando…' : 'Empezar a usar REACTOR'}
              </button>
            </div>
          </>
        )}
      </div>
    </Marco>
  );
}

// ═══ PIEZAS ════════════════════════════════════════════════════════════════════
function HojaBase({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: ReactNode }) {
  useEffect(() => {
    const esc = (ev: KeyboardEvent) => ev.key === 'Escape' && cerrar();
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
        onClick={(ev) => ev.stopPropagation()}
        className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-white/10 bg-surface px-4 pb-[calc(var(--safe-bottom)+24px)] pt-3"
      >
        <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-white/20" aria-hidden="true" />
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-[22px] font-semibold leading-tight">{titulo}</h2>
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted hover:bg-white/5">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Seccion({ titulo, extra, children }: { titulo: string; extra?: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="rounded-3xl bg-surface p-4">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[20px] font-semibold">{titulo}</h2>
        {extra && <span className="text-[12px] text-muted">{extra}</span>}
      </div>
      {children}
    </section>
  );
}

function Dato({ titulo, valor, grande }: { titulo: string; valor: string; grande?: boolean }) {
  return (
    <div className={`min-w-0 overflow-hidden rounded-2xl ${grande ? 'bg-surface p-4' : 'bg-card px-3 py-2.5'}`}>
      <p className="truncate text-[12px] text-muted">{titulo}</p>
      <p className={`mt-0.5 whitespace-nowrap font-bold tabular-nums ${grande ? 'text-[19px]' : valor.length > 9 ? 'text-[15px]' : 'text-[17px]'}`}>{valor}</p>
    </div>
  );
}

function Fecha({ f, aprox }: { f: string; aprox?: boolean }) {
  return (
    <span className="w-11 shrink-0 text-center" title={aprox ? 'Fecha aproximada' : undefined}>
      <span className="block text-[18px] font-bold leading-tight">
        {aprox ? '≈' : ''}
        {Number(f.slice(8, 10))}
      </span>
      <span className="block text-[11px] uppercase text-muted">{diaMes(f).split(' ')[1].replace('.', '')}</span>
    </span>
  );
}

function Linea({ a, b }: { a: ReactNode; b: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-muted">{a}</span>
      <span className="shrink-0 text-right tabular-nums">{b}</span>
    </div>
  );
}

function IconoOjo({ tachado }: { tachado: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {tachado && <path d="M4 4l16 16" />}
    </svg>
  );
}

export { Anillo, IconoOjo };
