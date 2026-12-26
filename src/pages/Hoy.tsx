// 0.18 Hoy: la primera pantalla. Lo que toca hoy (ARC), lo urgente de CAENE (ARGOS), las clases en curso, tu Disponible (REACTOR) y tres titulares.
// Las noticias completas están en Inteligencia; aquí solo un resumen para no empezar el día con ruido.
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useRouter } from '../lib/router';
import { ApiError } from '../lib/api';
import { arcApi, abierto, cuando, diaLima, etiquetaLarga, porHora, TEMAS, vencido, type Pendiente } from '../lib/arc';
import { inglesApi, type ResumenIngles } from '../lib/ingles';
import { ESTADO_CLASE, PROGRAMAS, estadoDe, executiveApi, type Programa, type Resumen } from '../lib/executive';
import { usePublico } from '../components/EstadoEdicion';
import type { RespuestaEdicion } from '../lib/noticias';
import { api } from '../lib/api';
import { BASE, diaMes, soles, useOculto, type Estado } from '../lib/reactor';
import type { SeguimientoArgos } from '../lib/argos';
import { RitmoDeHoy } from '../components/RitmoDeHoy';

type Carga<T> = { estado: 'cargando' | 'ok' | 'sin_sesion' | 'error'; datos: T | null };

function useCarga<T>(pedir: () => Promise<T>): Carga<T> {
  const [c, setC] = useState<Carga<T>>({ estado: 'cargando', datos: null });
  useEffect(() => {
    let vivo = true;
    pedir()
      .then((datos) => vivo && setC({ estado: 'ok', datos }))
      .catch((e) => vivo && setC({ estado: e instanceof ApiError && e.status === 401 ? 'sin_sesion' : 'error', datos: null }));
    return () => {
      vivo = false;
    };
    // Se pide una vez al abrir Hoy.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return c;
}

const saludo = (h: number) => (h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches');
const horaDeLima = () => Number(new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: 'numeric', hour12: false }).format(new Date()));

function Tarjeta({ titulo, accion, children }: { titulo: string; accion?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="mt-4 rounded-2xl border border-white/10 bg-surface p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[12px] font-semibold uppercase tracking-[0.14em] text-muted">{titulo}</h2>
        {accion}
      </div>
      {children}
    </section>
  );
}

function Pendientes() {
  const { estado, datos } = useCarga(() => arcApi.listar());
  const ahora = Date.now();
  const hoy = diaLima(ahora);
  const abiertos = (datos?.avisos ?? []).filter(abierto);
  const vencidos = abiertos.filter((p) => vencido(p, ahora)).sort(porHora);
  const deHoy = abiertos.filter((p) => p.evento && !vencido(p, ahora) && diaLima(p.evento) === hoy).sort(porHora);
  const lista = [...vencidos, ...deHoy];
  const fila = (p: Pendiente) => {
    const tema = p.tema ? TEMAS[p.tema] : null;
    const atrasado = vencido(p, ahora);
    return (
      <li key={p.id}>
        <Link to={`/arc?aviso=${encodeURIComponent(p.id)}`} className="flex min-h-11 items-center gap-3 py-1.5">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: tema?.color ?? 'var(--color-muted)' }} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-[15px]">{p.titulo}</span>
          {p.evento && (
            <span className="shrink-0 text-[13px]" style={{ color: atrasado ? 'var(--arc-p3)' : 'var(--color-muted)' }}>
              {atrasado ? 'Vencido' : cuando(p.evento, ahora).replace(/^Hoy /, '')}
            </span>
          )}
        </Link>
      </li>
    );
  };
  return (
    <Tarjeta
      titulo="Pendientes de hoy"
      accion={
        <Link to="/arc" className="text-[14px] font-medium text-accent">
          Abrir ARC
        </Link>
      }
    >
      {estado === 'cargando' && <p className="mt-2 text-[15px] text-muted">Cargando…</p>}
      {estado === 'sin_sesion' && (
        <p className="mt-2 text-[15px] text-muted">
          Tus pendientes son privados.{' '}
          <Link to="/perfil" className="text-accent underline-offset-2 hover:underline">
            Entra con tu passkey
          </Link>
          .
        </p>
      )}
      {estado === 'error' && <p className="mt-2 text-[15px] text-muted">No se pudieron cargar tus pendientes.</p>}
      {estado === 'ok' &&
        (lista.length ? (
          <>
            {vencidos.length > 0 && (
              <p className="mt-1 text-[13px]" style={{ color: 'var(--arc-p3)' }}>
                {vencidos.length === 1 ? '1 vencido' : `${vencidos.length} vencidos`} por resolver
              </p>
            )}
            <ul className="mt-1 divide-y divide-white/5">{lista.slice(0, 6).map(fila)}</ul>
            {lista.length > 6 && <p className="mt-1 text-[13px] text-muted">Y {lista.length - 6} más en ARC.</p>}
          </>
        ) : (
          <p className="mt-2 text-[15px] text-muted">Nada pendiente para hoy.</p>
        ))}
    </Tarjeta>
  );
}

/** Las dos academias, cada una con su clase actual (0.19.2). Una sola consulta al resumen sirve a ambas. */
function ClasesDeHoy() {
  const { estado, datos: r } = useCarga<Resumen>(() => executiveApi.resumen());
  if (estado !== 'ok' || !r) return null;
  return (
    <>
      <ClaseDeHoy p={PROGRAMAS.SEA} r={r} />
      <ClaseDeHoy p={PROGRAMAS.SAI} r={r} />
      <InglesDeHoy />
    </>
  );
}

/** English Academy: vuelve exactamente a la actividad donde quedaste. */
function InglesDeHoy() {
  const { estado, datos: r } = useCarga<ResumenIngles>(() => inglesApi.resumen());
  if (estado !== 'ok' || !r || !r.lecciones.length) return null;
  const actual = (r.cursor && r.lecciones.find((l) => l.id === r.cursor!.leccion_id)) || r.lecciones.find((l) => l.hechas < l.actividades) || r.lecciones[0];
  const enCurso = r.cursor?.leccion_id === actual.id;
  const hoyMs = Object.values(r.hoy.por_bloque).reduce((a, b) => a + b, 0);
  const plan = r.hoy.plan.reduce((a, b) => a + b, 0);
  const pendientes = r.repasos_hoy + r.errores.hoy;
  return (
    <Tarjeta titulo="English Academy">
      <p className="mt-2 text-[13px] text-muted">
        {actual.id} · hoy {Math.round(hoyMs / 60_000)} de {plan} min
      </p>
      <p className="font-display text-[21px] font-semibold leading-snug">{actual.titulo}</p>
      <p className="mt-1 text-[14px] text-muted">
        {actual.hechas} de {actual.actividades} actividades{pendientes > 0 && ` · ${pendientes} repasos pendientes`}
      </p>
      <Link
        to={enCurso ? `/explorar/ingles?leccion=${actual.id}&actividad=${r.cursor!.actividad_id}` : `/explorar/ingles?leccion=${actual.id}`}
        className="mt-3 flex min-h-12 items-center justify-center rounded-full bg-accent font-semibold text-bg"
      >
        {enCurso ? 'Continuar donde quedaste' : 'Abrir la clase'}
      </Link>
    </Tarjeta>
  );
}

function ClaseDeHoy({ p, r }: { p: Programa; r: Resumen }) {
  // Igual que el centro de control: la primera clase sin terminar; si aún no hay ninguna importada, la próxima por llegar.
  const actual =
    p.semana1.find((c) => !['completado', 'por_crear'].includes(estadoDe(c.id, r))) ?? p.semana1.find((c) => estadoDe(c.id, r) === 'por_crear');
  if (!actual) return null;
  const importada = r.clases.find((c) => c.id === actual.id);
  const est = ESTADO_CLASE[estadoDe(actual.id, r)];
  const minutos = r.hoy_por_programa?.[p.id] ?? 0;
  return (
    <Tarjeta titulo={p.id === 'SAI' ? 'STARK Academy · IA' : 'Executive Academy'}>
      <p className="mt-2 text-[13px] text-muted">
        {actual.id}
        {minutos > 0 && ` · hoy llevas ${minutos} min`}
      </p>
      <p className="font-display text-[21px] font-semibold leading-snug">{importada?.titulo ?? actual.titulo}</p>
      <p className="mt-1 text-[14px]" style={{ color: est.color }}>
        {est.texto}
      </p>
      {importada ? (
        <Link to={`${p.base}/aula?clase=${actual.id}`} className="mt-3 flex min-h-12 items-center justify-center rounded-full bg-accent font-semibold text-bg">
          Abrir la clase
        </Link>
      ) : (
        <Link to={p.base} className="mt-3 flex min-h-12 items-center justify-center rounded-full border border-accent/50 font-semibold text-accent">
          Ver el programa
        </Link>
      )}
    </Tarjeta>
  );
}

/** REACTOR (0.20): cuánto puedes gastar hoy. Fuera de REACTOR los montos empiezan ocultos: se ven con un toque. */
/** Domingo y lunes: acceso a la revisión de la semana. */
function RevisionDeHoy() {
  const dia = new Date(Date.now() - 5 * 3_600_000).getUTCDay();
  if (dia !== 0 && dia !== 1) return null;
  return (
    <Link to="/revision" className="mt-4 flex min-h-12 items-center justify-between rounded-2xl border border-accent/40 bg-surface px-4 py-3">
      <span>
        <span className="block text-[12px] font-semibold uppercase tracking-[0.14em] text-accent">Revisión semanal</span>
        <span className="block text-[15px]">{dia === 0 ? 'Tu semana en una sola vista' : 'Revisa cómo te fue la semana pasada'}</span>
      </span>
      <span className="text-accent">→</span>
    </Link>
  );
}

/** Quien usa STARK OS: sus pendientes de CAENE van primero; los del equipo, en una línea. */
const DUENO = 'Roberth';

/** CAENE hoy: pagos y plazos por hacer, lo que te toca responder y tus compromisos vencidos (ARGOS). */
function CaeneDeHoy() {
  const { estado, datos: s } = useCarga<SeguimientoArgos>(() => api.get<SeguimientoArgos>('/api/private/argos/seguimiento'));
  if (estado !== 'ok' || !s) return null;
  const porHacer = s.sin_respuesta.filter((p) => p.motivo === 'accion');
  const tuyos = s.sin_respuesta.filter((p) => p.motivo !== 'accion' && p.responsables.includes(DUENO));
  const compromisos = s.compromisos.filter((c) => c.responsable.startsWith(DUENO) && (c.nivel === 'critico' || c.nivel === 'atrasado' || c.nivel === 'hoy'));
  const equipo = Object.entries(s.por_responsable)
    .filter(([n]) => n !== DUENO)
    .map(([n, x]) => [n, x.sin_respuesta + x.atrasados + x.criticos] as const)
    .filter(([, k]) => k > 0);
  const nada = !porHacer.length && !tuyos.length && !compromisos.length;
  const destino = (grupo: string | null) => (grupo ? `/argos?org=${encodeURIComponent(grupo)}` : '/argos');
  return (
    <Tarjeta
      titulo="CAENE · Seguimiento"
      accion={
        <Link to="/argos" className="text-[14px] font-medium text-accent">
          Ver todo
        </Link>
      }
    >
      {nada ? <p className="mt-2 text-[15px] text-muted">Nada urgente de tu lado hoy.</p> : null}
      <ul className="mt-1 divide-y divide-white/5">
        {porHacer.map((p) => (
          <li key={p.hilo}>
            <Link to={destino(p.grupo)} className="block py-2">
              <span className="block text-[12px] font-semibold uppercase tracking-wide" style={{ color: 'var(--arc-p3)' }}>
                Por hacer · pago o plazo
              </span>
              <span className="block text-[15px] leading-snug">{p.asunto}</span>
            </Link>
          </li>
        ))}
        {compromisos.slice(0, 3).map((c) => (
          <li key={c.id}>
            <Link to={destino(c.grupo)} className="block py-2">
              <span className="block text-[12px] text-muted">{c.nivel === 'hoy' ? 'Vence hoy' : 'Compromiso vencido'} · {c.nombre}</span>
              <span className="block text-[15px] leading-snug">{c.descripcion}</span>
            </Link>
          </li>
        ))}
        {tuyos.slice(0, 3).map((p) => (
          <li key={p.hilo}>
            <Link to={destino(p.grupo)} className="block py-2">
              <span className="block text-[12px] text-muted">
                Te toca responder · {p.dias_habiles} {p.dias_habiles === 1 ? 'día hábil' : 'días hábiles'} · {p.nombre ?? p.de}
              </span>
              <span className="block text-[15px] leading-snug">{p.asunto}</span>
            </Link>
          </li>
        ))}
      </ul>
      {tuyos.length > 3 ? <p className="mt-1 text-[13px] text-muted">Y {tuyos.length - 3} más tuyos en ARGOS.</p> : null}
      {equipo.length ? <p className="mt-2 text-[13px] text-muted">Equipo: {equipo.map(([n, k]) => `${n} ${k}`).join(' · ')}</p> : null}
    </Tarjeta>
  );
}

function DisponibleDeHoy() {
  const { estado, datos: e } = useCarga<Estado>(() => api.get<Estado>(BASE));
  const [oculto, alternar] = useOculto(true);
  if (estado !== 'ok' || !e) return null;
  const r = e.resumen;
  const alertas = r.sobres.filter((s) => s.estado === 'adelantado' || s.estado === 'agotado');
  return (
    <Tarjeta
      titulo="REACTOR · Finanzas"
      accion={
        e.configurado ? (
          <button type="button" onClick={alternar} aria-pressed={oculto} className="min-h-10 text-[14px] font-medium text-accent">
            {oculto ? 'Mostrar' : 'Ocultar'}
          </button>
        ) : undefined
      }
    >
      {e.configurado ? (
        <>
          <p className="mt-2 text-[13px] text-muted">{r.disponible < 0 ? 'Te falta para cubrir tus pagos' : `Disponible hasta el ${diaMes(r.corte)}`}</p>
          <p className="text-[30px] font-extrabold tabular-nums" style={r.disponible < 0 && !oculto ? { color: 'var(--arc-p3)' } : undefined}>
            {soles(Math.abs(r.disponible), oculto)}
          </p>
          <p className="text-[14px] text-muted">
            {soles(r.por_dia, oculto)} por día · {r.dias} {r.dias === 1 ? 'día' : 'días'}
          </p>
          {r.por_cobrar > 0 && <p className="text-[13px] text-muted">Por cobrar: {soles(r.por_cobrar, oculto)} (aún no suma)</p>}
          {alertas.length > 0 && (
            <p className="mt-1 text-[13px]" style={{ color: 'var(--arc-p3)' }}>
              ◆ {alertas.map((s) => s.nombre).join(', ')}: {alertas.length === 1 ? 'te estás adelantando' : 'te estás adelantando en estos sobres'}
            </p>
          )}
          <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
            <Link to="/reactor?registrar=1" className="flex min-h-12 items-center justify-center rounded-full bg-accent font-semibold text-bg">
              Registrar
            </Link>
            <Link to="/reactor" className="flex min-h-12 items-center rounded-full border border-accent/50 px-4 font-semibold text-accent">
              Abrir
            </Link>
          </div>
        </>
      ) : (
        <>
          <p className="mt-2 text-[15px] text-muted">Configura tus cuentas para ver cuánto puedes gastar hoy.</p>
          <Link to="/reactor" className="mt-3 flex min-h-12 items-center justify-center rounded-full border border-accent/50 font-semibold text-accent">
            Configurar REACTOR
          </Link>
        </>
      )}
    </Tarjeta>
  );
}

function Titulares() {
  const { datos, estado } = usePublico<RespuestaEdicion>('/api/public/edicion');
  const portada = (datos?.portada ?? []).slice(0, 3);
  if (estado !== 'ok' || !portada.length) return null;
  return (
    <Tarjeta
      titulo="Inteligencia"
      accion={
        <Link to="/inteligencia" className="text-[14px] font-medium text-accent">
          Ver la edición
        </Link>
      }
    >
      <ul className="mt-1 divide-y divide-white/5">
        {portada.map((a) => (
          <li key={a.id}>
            <Link to="/inteligencia" className="block py-2.5">
              <span className="block text-[15px] leading-snug">{a.titulo}</span>
              <span className="mt-0.5 block text-[12px] text-muted">{a.medio}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}

const CLAVE_NOVEDAD = 'stark-novedad-0.52';

/** 0.52: una sola vez, explica la nueva barra (Hoy, Aprender, JARVIS, CAENE, Mostrar). */
function LoQueCambio() {
  const [visible, setVisible] = useState(() => {
    try {
      return localStorage.getItem(CLAVE_NOVEDAD) !== 'visto';
    } catch {
      return false;
    }
  });
  if (!visible) return null;
  const cerrar = () => {
    try {
      localStorage.setItem(CLAVE_NOVEDAD, 'visto');
    } catch {
      /* sin almacenamiento: se oculta solo en esta visita */
    }
    setVisible(false);
  };
  return (
    <section aria-label="Lo que cambió" className="mt-5 rounded-2xl border border-accent/40 bg-card/70 p-4">
      <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Lo que cambió</p>
      <p className="mt-1.5 text-[15px]">La barra de abajo sigue tus tres metas del día:</p>
      <ul className="mt-1.5 space-y-1 text-[15px] text-muted">
        <li><span className="font-semibold text-ink">Aprender:</span> academias, repaso, radar y biblioteca.</li>
        <li><span className="font-semibold text-ink">CAENE:</span> tu trabajo y ARGOS.</li>
        <li><span className="font-semibold text-ink">Mostrar:</span> EXPO y tu banco de ideas.</li>
        <li><span className="font-semibold text-ink">Tu espacio personal</span> (ARC, revisión, REACTOR y perfil): el ícono de arriba a la derecha.</li>
      </ul>
      <button type="button" onClick={cerrar} className="mt-3 min-h-11 rounded-full bg-accent px-4 text-[15px] font-semibold text-bg">
        Entendido
      </button>
    </section>
  );
}

export function Hoy() {
  const { go } = useRouter();
  // El aviso de ntfy de cada edición abre /?edicion=ID: esa edición vive ahora en Inteligencia.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('edicion');
    if (id) go(`/inteligencia?edicion=${encodeURIComponent(id)}`);
  }, [go]);
  const fecha = etiquetaLarga(diaLima(Date.now()));
  return (
    <>
      <header className="pt-6">
        <p className="text-[13px] text-muted">{fecha}</p>
        <h1 className="mt-1 font-display text-[44px] font-semibold leading-none">Hoy</h1>
        <p className="mt-2 text-[16px] text-muted">{saludo(horaDeLima())}. Esto es lo que te toca.</p>
      </header>
      <LoQueCambio />
      <RitmoDeHoy />
      <RevisionDeHoy />
      <Pendientes />
      <CaeneDeHoy />
      <ClasesDeHoy />
      <DisponibleDeHoy />
      <Titulares />
    </>
  );
}
