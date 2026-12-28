// Chronos (0.29): tu biblioteca personal. Estante de 3 por fila, ficha con las capas del libro, avance, diario, notas y respaldo.
// 0.29: resumen extenso, «Escuchar», plan del libro enviado a ARC, guía para enseñarlo y repaso espaciado con medición de recuerdo.
// 0.30 (entrega 2): repaso por tema, ideas parecidas, progreso en 3 medidas, alerta de ritmo, JARVIS con contexto e importación de Kindle.
// 0.33: «Libros que menciona» (búsqueda en el texto + Open Library, y «Es un libro» desde el lector).
// 0.32 (entrega 4): lector del libro completo con resaltados de 5 colores, página y progreso como el Kindle.
// 0.31 (entrega 3): rutas de lectura, mapa de conexiones, laboratorio de casos con ARC, metas en horas, resumen semanal y escaneo del ISBN.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../lib/api';
import { Link, useRouter } from '../lib/router';
import {
  AREAS,
  BASE_CHRONOS,
  ESTADOS,
  FORMATOS,
  NOMBRE_AMBITO,
  NOMBRE_AREA,
  NOMBRE_ESTADO,
  NOMBRE_ESTADO_CASO,
  NOMBRE_FORMATO,
  NOMBRE_LECTURA,
  NOMBRE_MATERIALIDAD,
  NOMBRE_RELACION,
  NOMBRE_RESULTADO,
  NOMBRE_TIPO_NOTA,
  TIPOS_NOTA,
  borrador,
  chronos,
  clavesDuplicado,
  coincideBusqueda,
  descargar,
  leerArchivoV15,
  avanceDe,
  reducirImagen,
  sha256Texto,
  uid,
  type AmbitoCaso,
  type Area,
  type Caso,
  type ColaRepaso,
  type EstadoCaso,
  type EstadoChronos,
  type EstadoLibro,
  type Ficha,
  type Libro,
  type Mapa,
  type Medicion,
  type Nota,
  type Parecida,
  type RespuestaJarvis,
  type Resultado,
  type Ritmo,
  type Sugerencia,
  type TipoNota,
  type VistaRestaurar,
  type VistaV15,
} from '../lib/chronos';
import { BarraLectura, Estante, Portada, PortadaTipografica } from '../components/EstanteChronos';
import { Escuchar } from '../components/Escuchar';
import { EscanerIsbn } from '../components/EscanerIsbn';
import { MencionesLibro } from '../components/MencionesChronos';
import { formatoMin, minutosRestantes, velocidadMedida } from '../lib/lectura';
// El lector y el conversor de EPUB/PDF se descargan solo cuando los usas: Chronos abre más rápido.
const LectorChronos = lazy(() => import('../components/LectorChronos').then((m) => ({ default: m.LectorChronos })));
const convertirLibro = (f: File, bytes: Uint8Array) =>
  /\.pdf$/i.test(f.name) || f.type === 'application/pdf' ? import('../lib/pdf').then((m) => m.convertirPdf(bytes)) : import('../lib/epub').then((m) => m.convertirEpub(bytes, new DOMParser()));
import { leerKindle, librosDe, mismoLibro, type Subrayado } from '../../worker/chronos-kindle';

type Vista = 'inicio' | 'biblioteca' | 'progreso' | 'datos' | 'repaso' | 'mapa' | 'casos';
const PESTANAS: [Vista, string][] = [
  ['inicio', 'Inicio'],
  ['biblioteca', 'Biblioteca'],
  ['progreso', 'Progreso'],
  ['datos', 'Datos'],
];
const fecha = new Intl.DateTimeFormat('es-PE', {
  day: 'numeric',
  month: 'short',
  timeZone: 'America/Lima',
});
const fechaHora = new Intl.DateTimeFormat('es-PE', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Lima',
});
export const contarPalabras = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const mensaje = (e: unknown) => (e instanceof Error ? e.message : 'Algo salió mal.');
const boton = 'min-h-11 rounded-full border border-white/15 px-4 text-[15px] font-medium disabled:opacity-50';
const botonPrincipal = 'min-h-11 rounded-full bg-accent px-5 text-[15px] font-semibold text-bg disabled:opacity-50';
const campo = 'mt-1 w-full rounded-xl border border-white/15 bg-bg px-3 py-2.5 text-[16px] focus:border-accent focus:outline-none';
/** Fecha AAAA-MM-DD en Lima, con un desfase en días. */
const fechaLima = (dias = 0) => new Date(Date.now() - 5 * 3_600_000 + dias * 86_400_000).toISOString().slice(0, 10);
const fechaDia = new Intl.DateTimeFormat('es-PE', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
/** «A tu ritmo lo terminas el 12 feb» o el aviso de que el libro está quieto. Nunca inventa una fecha sin datos. */
function textoRitmo(r: Ritmo, conTotal: boolean): string {
  if (r.alerta) return `Llevas ${r.dias_sin_leer} días sin avanzar este libro.`;
  const dia = (f: string) => fechaDia.format(new Date(`${f}T12:00:00Z`)).replace(/\.$/, '');
  if (r.fecha_estimada && r.pct_dia) return `A tu ritmo (${String(r.pct_dia).replace('.', ',')} % por día) lo terminas el ${dia(r.fecha_estimada)}.`;
  if (r.fecha_estimada) return `A tu ritmo (${String(r.paginas_dia).replace('.', ',')} págs. por día) lo terminas el ${dia(r.fecha_estimada)}.`;
  if (!conTotal) return 'Aún no hay fecha estimada: lee unos días en Chronos (o registra tu %) y la calculo con tu ritmo real.';
  return 'Sin avance en las últimas dos semanas: aún no hay fecha estimada.';
}
const ubicacionNota = (p: string) => (/^\d/.test(p) ? `p. ${p}` : p);
const textoMedicion = (m: Medicion) => (m.intentos ? `${m.aciertos} de ${m.intentos} sin ayuda (${m.porcentaje} %)` : 'Sin datos todavía');
/** «p. 84» solo si la ubicación es un número de página; si es un capítulo o una sección, se muestra tal cual. */
const ubicacionCita = (p: string) => (/^\d/.test(p) ? `p. ${p}` : p);

/** Barra «Seguir leyendo» (como la del Kindle): el último libro que leíste, con su porcentaje. Abre el lector directo. */
function SeguirLeyendo({ libros }: { libros: Libro[] }) {
  const l = libros
    .filter((x) => !x.borrado && !x.archivado && x.estado === 'leyendo' && x.ultima_lectura)
    .sort((a, b) => (b.ultima_lectura ?? '').localeCompare(a.ultima_lectura ?? ''))[0];
  if (!l) return null;
  const pct = avanceDe(l);
  return (
    <>
      <div aria-hidden="true" className="h-16" />
      <Link
        to={`${BASE_CHRONOS}?libro=${encodeURIComponent(l.id)}&leer=1`}
        aria-label={`Seguir leyendo ${l.titulo}`}
        className="glass fixed inset-x-3 z-20 mx-auto flex max-w-xl items-center gap-3 rounded-2xl border border-white/10 p-2 pr-4 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        style={{
          bottom: 'calc(var(--nav-height) + var(--safe-bottom) + 10px)',
        }}
        data-testid="seguir-leyendo"
      >
        <span className="block aspect-[2/3] w-9 shrink-0 overflow-hidden rounded">
          <Portada libro={l} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{l.titulo}</span>
          <span className="block truncate text-[13px] text-muted">
            {l.autor}
            {pct !== null ? ` · ${pct} %` : ''}
          </span>
        </span>
        <span aria-hidden="true" className="text-[20px] text-accent">
          ▶
        </span>
      </Link>
    </>
  );
}

function SinSesion() {
  return (
    <p className="mt-4 rounded-2xl border border-white/10 bg-surface p-4 text-[15px]">
      Chronos es privado.{' '}
      <Link to="/perfil" className="text-accent underline">
        Entra con tu passkey
      </Link>{' '}
      para ver tus libros.
    </p>
  );
}

function Aviso({ texto }: { texto: string }) {
  return (
    <p role="status" aria-live="polite" className="mt-2 min-h-5 text-[14px] text-accent">
      {texto}
    </p>
  );
}

export function Chronos() {
  const p = new URLSearchParams(window.location.search);
  const libro = p.get('libro');
  if (libro) return <FichaLibro id={libro} />;
  if (p.get('nuevo')) return <Registro />;
  const ver = (p.get('ver') as Vista) || 'inicio';
  return <Principal vista={ver === 'repaso' || ver === 'mapa' || ver === 'casos' || PESTANAS.some(([v]) => v === ver) ? ver : 'inicio'} />;
}

// ── Principal con pestañas ───────────────────────────────────────────────────
function Principal({ vista }: { vista: Vista }) {
  const { go } = useRouter();
  const [d, setD] = useState<EstadoChronos | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [error, setError] = useState('');
  const cargar = useCallback(() => {
    chronos
      .estado()
      .then((x) => (setD(x), setEstado('ok')))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) setEstado('sin_sesion');
        else (setEstado('error'), setError(mensaje(e)));
      });
  }, []);
  useEffect(cargar, [cargar]);

  return (
    <>
      <header className="pb-1 pt-6">
        <Link to="/aprender" className="text-[14px] text-accent">
          ← Aprender
        </Link>
        <div className="mt-2 flex items-end justify-between gap-3">
          <h1 className="font-display text-[34px] font-semibold leading-none">Chronos</h1>
          {estado === 'ok' && (
            <Link to={`${BASE_CHRONOS}?nuevo=1`} className="flex min-h-11 items-center rounded-full border border-accent/60 px-4 text-[15px] font-semibold text-accent">
              + Libro
            </Link>
          )}
        </div>
        <p className="mt-1 text-[15px] text-muted">Lo que lees, lo que te llevas de cada libro y cómo lo aplicas.</p>
      </header>
      <nav
        aria-label="Secciones de Chronos"
        className="sticky top-[var(--alto-cabecera,calc(var(--safe-top)+64px))] z-10 -mx-4 mt-3 border-b border-white/10 bg-bg/95 px-4 backdrop-blur"
      >
        <ul className="flex gap-1">
          {PESTANAS.map(([v, t]) => (
            <li key={v}>
              <button
                type="button"
                aria-current={vista === v ? 'page' : undefined}
                onClick={() => go(`${BASE_CHRONOS}${v === 'inicio' ? '' : `?ver=${v}`}`)}
                className={`min-h-11 border-b-2 px-3 text-[15px] ${vista === v ? 'border-accent font-semibold text-ink' : 'border-transparent text-muted'}`}
              >
                {t}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {estado === 'cargando' && (
        <p role="status" className="mt-8 text-center text-muted">
          Cargando…
        </p>
      )}
      {estado === 'sin_sesion' && <SinSesion />}
      {estado === 'error' && (
        <p role="alert" className="mt-4 text-red-300">
          {error}
        </p>
      )}
      {d && estado === 'ok' && (
        <>
          {vista === 'inicio' && <Inicio d={d} />}
          {vista === 'biblioteca' && <Biblioteca d={d} />}
          {vista === 'progreso' && <Progreso d={d} />}
          {vista === 'datos' && <Datos d={d} recargar={cargar} />}
          {vista === 'mapa' && <MapaConexiones />}
          {vista === 'casos' && <Casos />}
          {vista === 'repaso' && (
            <Repaso
              key={window.location.search}
              de={new URLSearchParams(window.location.search).get('de')}
              tema={new URLSearchParams(window.location.search).get('tema')}
              alTerminar={cargar}
            />
          )}
        </>
      )}
      {d && estado === 'ok' && vista === 'biblioteca' && <SeguirLeyendo libros={d.libros} />}
      {vista === 'inicio' && estado !== 'cargando' && (
        <Link to="/explorar/biblioteca" className="mt-6 block rounded-2xl border border-white/10 bg-surface p-4 hover:border-accent/50">
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Por descubrir</p>
          <h3 className="mt-1 font-display text-[18px] font-semibold">Biblioteca semanal</h3>
          <p className="mt-1 text-[14px] text-muted">7 libros y 1 especial cada semana, más podcasts y canales, según el tema del mes.</p>
        </Link>
      )}
    </>
  );
}

function Inicio({ d }: { d: EstadoChronos }) {
  const activos = d.libros.filter((l) => !l.archivado);
  const leyendo = activos.filter((l) => l.estado === 'leyendo');
  const actual = leyendo[0];
  const recientes = activos.slice(0, 6);
  if (!d.libros.length)
    return (
      <section className="mt-6 rounded-2xl border border-white/10 bg-surface p-5">
        <h2 className="font-display text-[22px] font-semibold">Tu estante está vacío</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">
          Registra el libro que estás leyendo, o trae tus libros de CHRONOS v1.5 desde <strong className="text-ink">Datos</strong>. Cuando proceses un libro conmigo, su ficha
          completa aparece aquí sola.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link to={`${BASE_CHRONOS}?nuevo=1`} className={`${botonPrincipal} flex items-center`}>
            Registrar un libro
          </Link>
          <Link to={`${BASE_CHRONOS}?ver=datos`} className={`${boton} flex items-center`}>
            Importar de v1.5
          </Link>
        </div>
      </section>
    );
  return (
    <>
      {actual && (
        <section aria-label="Sigue leyendo" className="mt-5 flex gap-4 rounded-2xl border border-accent/40 bg-card/70 p-4">
          <Link
            to={`${BASE_CHRONOS}?libro=${encodeURIComponent(actual.id)}`}
            className="block aspect-[2/3] w-[84px] shrink-0 overflow-hidden rounded-md ring-1 ring-white/10"
            aria-label={`Abrir ${actual.titulo}`}
          >
            <Portada libro={actual} />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Sigue leyendo</p>
            <h2 className="mt-1 font-display text-[19px] font-semibold leading-snug">{actual.titulo}</h2>
            <p className="text-[13px] text-muted">{actual.autor}</p>
            <div className="mt-2">
              <BarraLectura libro={actual} />
            </div>
            <p className="mt-1 text-[13px] text-muted">
              {actual.paginas_total ? `Página ${actual.pagina_actual} de ${actual.paginas_total}` : avanceDe(actual) !== null ? `${avanceDe(actual)} % leído` : 'Sin empezar'}
            </p>
            {d.ritmo?.[actual.id] && (
              <p className={`mt-1 text-[13px] ${d.ritmo[actual.id].alerta ? 'font-semibold text-amber-300' : 'text-muted'}`}>
                {textoRitmo(d.ritmo[actual.id], !!actual.paginas_total)}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-x-4">
              <Link to={`${BASE_CHRONOS}?libro=${encodeURIComponent(actual.id)}&leer=1`} className="inline-flex min-h-11 items-center text-[15px] font-semibold text-accent">
                Seguir leyendo →
              </Link>
              <Link to={`${BASE_CHRONOS}?libro=${encodeURIComponent(actual.id)}#avance`} className="inline-flex min-h-11 items-center text-[14px] text-muted">
                Registrar avance
              </Link>
            </div>
          </div>
        </section>
      )}
      {(() => {
        const quietos = leyendo.filter((l) => l.id !== actual?.id && d.ritmo?.[l.id]?.alerta);
        return quietos.length ? (
          <section aria-label="Alerta de ritmo" className="mt-4 rounded-2xl border border-amber-300/40 bg-surface p-4">
            <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-amber-300">Alerta de ritmo</p>
            <ul className="mt-1 space-y-1 text-[15px]">
              {quietos.map((l) => (
                <li key={l.id}>
                  <Link to={`${BASE_CHRONOS}?libro=${encodeURIComponent(l.id)}#avance`} className="underline">
                    {l.titulo}
                  </Link>
                  <span className="text-muted"> · {d.ritmo![l.id].dias_sin_leer} días sin avanzar</span>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-[13px] text-muted">Si ya no lo vas a seguir, márcalo en pausa o abandonado: no cuenta en tu contra.</p>
          </section>
        ) : null;
      })()}
      {d.repaso && d.repaso.total > 0 && (
        <section aria-label="Repaso de hoy" className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-surface p-4">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Repaso de hoy</p>
            <p className="mt-1 text-[15px]">
              {d.repaso.pendientes
                ? `${d.repaso.pendientes} ${d.repaso.pendientes === 1 ? 'tarjeta' : 'tarjetas'} (${d.repaso.vencidas} para repasar, ${d.repaso.nuevas_hoy} nuevas)`
                : 'Al día: no te toca ninguna tarjeta.'}
            </p>
            <p className="text-[13px] text-muted">Recuerdo en 7 días: {textoMedicion(d.repaso.medicion.dias7)}</p>
          </div>
          {d.repaso.pendientes > 0 && (
            <Link to={`${BASE_CHRONOS}?ver=repaso`} className={`${botonPrincipal} flex shrink-0 items-center`}>
              Repasar
            </Link>
          )}
        </section>
      )}
      <section aria-label="Esta semana" className="mt-4 grid grid-cols-3 gap-2 text-center">
        {[
          // Si lees EPUB o PDF sin páginas, cuentan los minutos de lectura (los registra el lector solo).
          d.semana.paginas || !d.semana.minutos ? [d.semana.paginas, 'páginas'] : [d.semana.minutos, 'min leídos'],
          [d.semana.dias, d.semana.dias === 1 ? 'día leído' : 'días leídos'],
          [d.notas, 'notas'],
        ].map(([n, t]) => (
          <div key={String(t)} className="rounded-2xl border border-white/10 bg-surface p-3">
            <p className="font-display text-[24px] font-semibold">{n}</p>
            <p className="text-[12px] text-muted">{t}</p>
          </div>
        ))}
      </section>
      <p className="mt-1 text-[12px] text-muted">Últimos 7 días. Las correcciones de página no se cuentan dos veces.</p>

      <section className="mt-6">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-[20px] font-semibold">Recientes</h2>
          <Link to={`${BASE_CHRONOS}?ver=biblioteca`} className="text-[14px] text-accent">
            Ver todos ({activos.length})
          </Link>
        </div>
        <div className="mt-3">
          <Estante libros={recientes} />
        </div>
      </section>
      <section aria-labelledby="t-biblioteca-jarvis" className="mt-6 rounded-2xl border border-white/10 bg-surface p-4">
        <h2 id="t-biblioteca-jarvis" className="font-display text-[20px] font-semibold">
          Pregúntale a tu biblioteca
        </h2>
        <p className="mt-1 text-[14px] text-muted">JARVIS responde solo con tus fichas y tus notas, y te dice de qué libro sale cada cosa.</p>
        <PreguntaJarvis />
      </section>
    </>
  );
}

// ── JARVIS con contexto ──────────────────────────────────────────────────────
function PreguntaJarvis({ libro }: { libro?: string }) {
  const [pregunta, setPregunta] = useState('');
  const [r, setR] = useState<RespuestaJarvis | null>(null);
  const [error, setError] = useState('');
  const [pensando, setPensando] = useState(false);
  async function preguntar() {
    setPensando(true);
    setError('');
    try {
      setR(await chronos.jarvis(pregunta, libro));
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setPensando(false);
    }
  }
  return (
    <div className="mt-2">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void preguntar();
        }}
      >
        <label htmlFor={`jarvis-${libro ?? 'todo'}`} className="sr-only">
          Tu pregunta para JARVIS
        </label>
        <textarea
          id={`jarvis-${libro ?? 'todo'}`}
          rows={2}
          maxLength={1000}
          value={pregunta}
          onChange={(e) => setPregunta(e.target.value)}
          className={campo}
          placeholder={libro ? '¿Cómo aplico esto a la cobranza de auspiciadores?' : '¿Qué dicen mis libros sobre negociar con aliados?'}
        />
        <button type="submit" disabled={pensando || pregunta.trim().length < 3} className={`${botonPrincipal} mt-2`}>
          {pensando ? 'Pensando…' : 'Preguntar a JARVIS'}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-red-300">
          {error}
        </p>
      )}
      {r && (
        <div className="mt-3 rounded-xl border border-white/10 bg-bg p-3" aria-live="polite">
          {r.aviso && <p className="mb-2 text-[13px] text-amber-300">{r.aviso}</p>}
          <p className="whitespace-pre-line">{r.respuesta}</p>
          {r.fuentes.length > 0 && (
            <ol className="mt-3 space-y-1 border-t border-white/10 pt-2 text-[13px] text-muted" aria-label="Fuentes de la respuesta">
              {r.fuentes.map((f) => (
                <li key={f.n}>
                  [{f.n}] {libro ? '' : `${f.libro} · `}
                  {f.etiqueta}
                </li>
              ))}
            </ol>
          )}
          <p className="mt-2 text-[12px] text-muted">
            {r.motor === 'workers-ai'
              ? 'Respondido con IA dentro de tu cuenta de Cloudflare: tus fichas y notas no salen de ahí.'
              : 'Motor esencial: búsqueda en tu biblioteca, sin IA.'}
          </p>
        </div>
      )}
    </div>
  );
}

type Orden = 'reciente' | 'autor' | 'avance' | 'titulo';
function Biblioteca({ d }: { d: EstadoChronos }) {
  const [q, setQ] = useState('');
  const [area, setArea] = useState<Area | ''>('');
  const [estado, setEstado] = useState<EstadoLibro | ''>('');
  const [col, setCol] = useState('');
  const [orden, setOrden] = useState<Orden>('reciente');
  const [archivados, setArchivados] = useState(false);
  const lista = useMemo(() => {
    const r = d.libros.filter(
      (l) =>
        !!l.archivado === archivados &&
        (!area || l.area === area) &&
        (!estado || l.estado === estado) &&
        (!col || l.colecciones.includes(col)) &&
        (!q.trim() || coincideBusqueda(q, l)),
    );
    const pct = (l: Libro) => avanceDe(l) ?? -1;
    if (orden === 'autor') r.sort((a, b) => a.autor.localeCompare(b.autor, 'es'));
    if (orden === 'titulo') r.sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'));
    if (orden === 'avance') r.sort((a, b) => pct(b) - pct(a));
    return r;
  }, [d.libros, q, area, estado, col, orden, archivados]);
  const sel = 'min-h-11 rounded-xl border border-white/15 bg-bg px-2 text-[15px]';
  return (
    <section className="mt-4">
      <Link to={`${BASE_CHRONOS}?ver=mapa`} className="mb-3 flex min-h-11 items-center justify-between rounded-2xl border border-white/10 bg-surface px-4 text-[15px]">
        <span>
          <span className="font-semibold">Mapa de conexiones</span> <span className="text-muted">· cómo se relacionan tus libros</span>
        </span>
        <span aria-hidden="true" className="text-accent">
          ›
        </span>
      </Link>
      <label className="sr-only" htmlFor="buscar-libro">
        Buscar por título, autor, ISBN o etiqueta
      </label>
      <input id="buscar-libro" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar título, autor, ISBN o etiqueta" className={campo} />
      <div className="mt-2 grid grid-cols-2 gap-2">
        <select aria-label="Área" value={area} onChange={(e) => setArea(e.target.value as Area | '')} className={sel}>
          <option value="">Todas las áreas</option>
          {AREAS.map((a) => (
            <option key={a} value={a}>
              {NOMBRE_AREA[a]}
            </option>
          ))}
        </select>
        <select aria-label="Estado" value={estado} onChange={(e) => setEstado(e.target.value as EstadoLibro | '')} className={sel}>
          <option value="">Todos los estados</option>
          {ESTADOS.map((s) => (
            <option key={s} value={s}>
              {NOMBRE_ESTADO[s]}
            </option>
          ))}
        </select>
        {d.colecciones.length > 0 && (
          <select aria-label="Colección" value={col} onChange={(e) => setCol(e.target.value)} className={sel}>
            <option value="">Todas las colecciones</option>
            {d.colecciones.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        )}
        <select aria-label="Ordenar" value={orden} onChange={(e) => setOrden(e.target.value as Orden)} className={sel}>
          <option value="reciente">Última lectura</option>
          <option value="autor">Autor</option>
          <option value="titulo">Título</option>
          <option value="avance">Avance</option>
        </select>
      </div>
      <label className="mt-2 flex min-h-11 items-center gap-2 text-[14px] text-muted">
        <input type="checkbox" checked={archivados} onChange={(e) => setArchivados(e.target.checked)} className="h-5 w-5 accent-[var(--color-accent)]" />
        Ver archivados
      </label>
      <p className="mb-3 text-[13px] text-muted" aria-live="polite">
        {lista.length} {lista.length === 1 ? 'libro' : 'libros'}
      </p>
      {lista.length ? <Estante libros={lista} /> : <p className="mt-6 text-center text-[15px] text-muted">Ningún libro coincide con lo que buscas.</p>}
    </section>
  );
}

function Progreso({ d }: { d: EstadoChronos }) {
  const activos = d.libros.filter((l) => !l.archivado);
  const anio = new Date().getFullYear();
  const terminados = activos.filter((l) => l.estado === 'terminado' && l.ultima_lectura?.startsWith(String(anio)));
  const enCurso = activos.filter((l) => l.estado === 'leyendo' || l.estado === 'pausa');
  const porEstado = ESTADOS.map((s) => [s, activos.filter((l) => l.estado === s).length] as const);
  return (
    <section className="mt-5">
      <div className="grid grid-cols-3 gap-2" aria-label="Lectura, memoria y aplicación" role="group">
        <div className="rounded-2xl border border-white/10 bg-surface p-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-accent">Lectura</p>
          <p className="mt-1 font-display text-[26px] font-semibold leading-none">{d.semana.paginas}</p>
          <p className="mt-1 text-[12px] leading-snug text-muted">
            págs. en 7 días · {terminados.length} {terminados.length === 1 ? 'terminado' : 'terminados'} en {anio}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-surface p-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-accent">Memoria</p>
          <p className="mt-1 font-display text-[26px] font-semibold leading-none">
            {d.repaso?.medicion.dias7.porcentaje != null ? `${d.repaso.medicion.dias7.porcentaje} %` : '—'}
          </p>
          <p className="mt-1 text-[12px] leading-snug text-muted">
            {d.repaso?.medicion.dias7.intentos ? `${d.repaso.medicion.dias7.aciertos} de ${d.repaso.medicion.dias7.intentos} sin ayuda, 7 días` : 'Sin datos todavía'}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-surface p-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-accent">Aplicación</p>
          <p className="mt-1 font-display text-[26px] font-semibold leading-none">{d.aplicacion?.verificadas_30 ?? 0}</p>
          <p className="mt-1 text-[12px] leading-snug text-muted">
            verificadas en 30 días · {d.aplicacion?.pasos_cumplidos ?? 0} de {d.aplicacion?.pasos_enviados ?? 0} pasos del plan
          </p>
        </div>
      </div>
      <p className="mt-2 text-[13px] text-muted">
        Leer, recordar y aplicar se miden por separado: terminar un libro no prueba que lo domines. Una aplicación cuenta como verificada solo con su resultado y su evidencia
        {d.aplicacion?.en_prueba ? `; tienes ${d.aplicacion.en_prueba} en prueba` : ''}.
      </p>
      <h2 className="mt-6 font-display text-[20px] font-semibold">En curso</h2>
      {enCurso.length ? (
        <ul className="mt-3 space-y-3">
          {enCurso.map((l) => {
            const pct = avanceDe(l);
            return (
              <li key={l.id}>
                <Link to={`${BASE_CHRONOS}?libro=${encodeURIComponent(l.id)}`} className="flex gap-3 rounded-2xl border border-white/10 bg-surface p-3">
                  <span className="block aspect-[2/3] w-12 shrink-0 overflow-hidden rounded">
                    <Portada libro={l} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{l.titulo}</span>
                    <span className="block text-[13px] text-muted">
                      {NOMBRE_ESTADO[l.estado]} · {pct !== null ? `${pct} % · pág. ${l.pagina_actual}/${l.paginas_total}` : `pág. ${l.pagina_actual}`}
                      {l.ultima_lectura ? ` · ${fecha.format(new Date(l.ultima_lectura))}` : ''}
                    </span>
                    <span className="mt-1.5 block">
                      <BarraLectura libro={l} />
                    </span>
                    {d.ritmo?.[l.id] && (
                      <span className={`mt-1 block text-[12px] ${d.ritmo[l.id].alerta ? 'text-amber-300' : 'text-muted'}`}>{textoRitmo(d.ritmo[l.id], !!l.paginas_total)}</span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-[15px] text-muted">No tienes libros en curso.</p>
      )}
      <h2 className="mt-6 font-display text-[20px] font-semibold">Por estado</h2>
      <ul className="mt-2 divide-y divide-white/10 rounded-2xl border border-white/10 bg-surface">
        {porEstado.map(([s, n]) => (
          <li key={s} className="flex justify-between px-4 py-3 text-[15px]">
            <span>{NOMBRE_ESTADO[s]}</span>
            <span className="text-muted">{n}</span>
          </li>
        ))}
      </ul>
      <h2 className="mt-6 font-display text-[20px] font-semibold">Memoria</h2>
      {d.repaso && d.repaso.total > 0 ? (
        <div className="mt-2 rounded-2xl border border-white/10 bg-surface p-4 text-[15px]">
          <p>
            <span className="font-semibold">Recuerdo sin ayuda, 7 días:</span> {textoMedicion(d.repaso.medicion.dias7)}
          </p>
          <p className="mt-1">
            <span className="font-semibold">30 días:</span> {textoMedicion(d.repaso.medicion.dias30)}
          </p>
          <p className="mt-1 text-[14px] text-muted">
            {d.repaso.en_repaso} de {d.repaso.total} tarjetas ya entraron al repaso · hoy te tocan {d.repaso.pendientes}
          </p>
          {d.repaso.pendientes > 0 && (
            <Link to={`${BASE_CHRONOS}?ver=repaso`} className={`${botonPrincipal} mt-3 inline-flex items-center`}>
              Repasar ahora
            </Link>
          )}
        </div>
      ) : (
        <p className="mt-2 text-[15px] text-muted">Cuando tengas libros con ficha, sus tarjetas entran aquí al repaso diario.</p>
      )}
      {d.repaso?.total ? (
        <p className="mt-2 text-[14px]">
          <Link to={`${BASE_CHRONOS}?ver=repaso`} className="text-accent underline">
            Repasar por tema
          </Link>
        </p>
      ) : null}
      <MetasLectura d={d} anio={anio} terminados={terminados.length} />
      <ResumenSemanal />
      <Link to={`${BASE_CHRONOS}?ver=casos`} className="mt-4 flex min-h-12 items-center justify-between rounded-2xl border border-white/10 bg-surface px-4">
        <span>
          <span className="font-semibold">Laboratorio de casos</span>
          <span className="block text-[13px] text-muted">Ideas de tus libros puestas a prueba en problemas reales</span>
        </span>
        <span aria-hidden="true" className="text-accent">
          ›
        </span>
      </Link>
    </section>
  );
}

// ── Repaso espaciado ─────────────────────────────────────────────────────────
function Repaso({ de, tema, alTerminar }: { de: string | null; tema: string | null; alTerminar: () => void }) {
  const [d, setD] = useState<ColaRepaso | null>(null);
  const [i, setI] = useState(0);
  const [ver, setVer] = useState(false);
  const [hechas, setHechas] = useState<Resultado[]>([]);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    chronos
      .repaso(de ?? undefined, tema ?? undefined)
      .then(setD)
      .catch((e) => setError(mensaje(e)));
  }, [de, tema]);
  if (error)
    return (
      <p role="alert" className="mt-4 text-red-300">
        {error}
      </p>
    );
  if (!d)
    return (
      <p role="status" className="mt-8 text-center text-muted">
        Preparando tus tarjetas…
      </p>
    );
  const t = d.cola[i];
  const temas =
    !de && d.temas?.length ? (
      <nav aria-label="Repasar por tema" className="mt-4 flex flex-wrap gap-1.5">
        <Link
          to={`${BASE_CHRONOS}?ver=repaso`}
          aria-current={!tema ? 'page' : undefined}
          className={`min-h-9 rounded-full px-3 py-1.5 text-[13px] ${!tema ? 'bg-accent font-semibold text-bg' : 'border border-white/15'}`}
        >
          Todos
        </Link>
        {d.temas.map((x) => (
          <Link
            key={x.nombre}
            to={`${BASE_CHRONOS}?ver=repaso&tema=${encodeURIComponent(x.nombre)}`}
            aria-current={tema === x.nombre ? 'page' : undefined}
            className={`min-h-9 rounded-full px-3 py-1.5 text-[13px] ${tema === x.nombre ? 'bg-accent font-semibold text-bg' : 'border border-white/15'}`}
          >
            {x.nombre} <span className="opacity-70">({x.total})</span>
          </Link>
        ))}
      </nav>
    ) : null;
  async function responder(r: Resultado) {
    if (!t) return;
    setEnviando(true);
    setError('');
    try {
      await chronos.responder({
        paquete_id: t.paquete_id,
        tarjeta_id: t.tarjeta_id,
        resultado: r,
      });
      setHechas((h) => [...h, r]);
      setVer(false);
      setI((n) => n + 1);
      if (i + 1 >= d!.cola.length) alTerminar();
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setEnviando(false);
    }
  }
  if (!t) {
    const sin = hechas.filter((h) => h === 'sin_ayuda').length;
    return (
      <>
        {temas}
        <section className="mt-6 rounded-2xl border border-white/10 bg-surface p-5">
          <h2 className="font-display text-[22px] font-semibold">{hechas.length ? 'Repaso terminado' : tema ? `Al día en «${tema}»` : 'Estás al día'}</h2>
          <p className="mt-2 text-[15px]">
            {hechas.length ? `Hoy: ${sin} de ${hechas.length} sin ayuda. Las que fallaste vuelven mañana.` : 'No te toca ninguna tarjeta por ahora.'}
          </p>
          <p className="mt-1 text-[14px] text-muted">Recuerdo en 7 días: {textoMedicion(d.medicion.dias7)}</p>
          <Link to={de ? `${BASE_CHRONOS}?libro=${encodeURIComponent(de)}` : `${BASE_CHRONOS}?ver=progreso`} className={`${boton} mt-4 inline-flex items-center`}>
            {de ? 'Volver al libro' : 'Ver progreso'}
          </Link>
        </section>
      </>
    );
  }
  return (
    <section aria-label="Tarjeta de repaso" className="mt-5">
      {i === 0 && temas}
      <p className="mt-3 text-[13px] text-muted">
        Tarjeta {i + 1} de {d.cola.length}
        {t.nueva ? ' · nueva' : ''}
      </p>
      <div className="mt-2 rounded-2xl border border-white/10 bg-surface p-5">
        <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">{t.libro_titulo}</p>
        {t.idea && <p className="text-[13px] text-muted">{t.idea}</p>}
        <h2 className="mt-3 font-display text-[21px] font-semibold leading-snug">{t.pregunta}</h2>
        {!ver ? (
          <>
            <p className="mt-3 text-[14px] text-muted">Respóndela de memoria antes de mirar. Ese esfuerzo es lo que fija el recuerdo.</p>
            <button type="button" onClick={() => setVer(true)} className={`${botonPrincipal} mt-4 w-full`}>
              Ver respuesta
            </button>
          </>
        ) : (
          <>
            <p className="mt-4 border-t border-white/10 pt-4 text-[16px] leading-relaxed">{t.respuesta}</p>
            <p className="mt-4 text-[14px] text-muted">¿Cómo te fue?</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {(['fallo', 'con_duda', 'sin_ayuda'] as Resultado[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  disabled={enviando}
                  onClick={() => responder(r)}
                  className={`min-h-12 rounded-xl border px-2 text-[14px] font-semibold disabled:opacity-50 ${
                    r === 'sin_ayuda' ? 'border-accent bg-accent text-bg' : r === 'con_duda' ? 'border-accent/60 text-accent' : 'border-white/20'
                  }`}
                >
                  {NOMBRE_RESULTADO[r]}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

// ── Datos: importar v1.5, respaldo, restaurar, papelera, colecciones y sincronización ─
function Datos({ d, recargar }: { d: EstadoChronos; recargar: () => void }) {
  const [aviso, setAviso] = useState('');
  const [v15, setV15] = useState<{ datos: unknown; vista: VistaV15 } | null>(null);
  const [rest, setRest] = useState<{
    datos: unknown;
    vista: VistaRestaurar;
  } | null>(null);
  const [papelera, setPapelera] = useState<Awaited<ReturnType<typeof chronos.papelera>> | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [nombreCol, setNombreCol] = useState('');
  const correr = async (f: () => Promise<void>) => {
    setOcupado(true);
    setAviso('');
    try {
      await f();
    } catch (e) {
      setAviso(mensaje(e));
    } finally {
      setOcupado(false);
    }
  };
  const leerArchivo = (f: File | undefined) => (f ? f.text() : Promise.reject(new Error('Elige un archivo.')));

  return (
    <section className="mt-5 space-y-6">
      <EpubsEnBloque libros={d.libros} recargar={recargar} />
      <div className="rounded-2xl border border-white/10 bg-surface p-4">
        <h2 className="font-display text-[19px] font-semibold">Traer tus libros de CHRONOS v1.5</h2>
        <p className="mt-1 text-[14px] leading-relaxed text-muted">
          Sube el respaldo que exportas en v1.5 (Datos → Exportar backup), o el propio archivo HTML. Primero ves qué se va a importar; nada cambia hasta que confirmas. Importar dos
          veces no duplica.
        </p>
        <input
          type="file"
          accept=".json,.html,application/json,text/html"
          aria-label="Archivo de CHRONOS v1.5"
          disabled={ocupado}
          className="mt-3 block w-full text-[14px]"
          onChange={(e) =>
            void correr(async () => {
              const datos = await leerArchivoV15(await leerArchivo(e.target.files?.[0]));
              setV15({ datos, vista: await chronos.importarV15(datos) });
            })
          }
        />
        {v15 && (
          <div className="mt-3 rounded-xl border border-accent/30 bg-bg p-3 text-[14px]">
            <p className="font-semibold">Vista previa</p>
            <p className="mt-1">
              {v15.vista.conteos.libros} libros · {v15.vista.conteos.ideas} ideas · {v15.vista.conteos.evidencias} evidencias · {v15.vista.conteos.relaciones} relaciones ·{' '}
              {v15.vista.conteos.portadas} portadas
            </p>
            <p className="mt-1 text-muted">
              {v15.vista.nuevos} nuevos · {v15.vista.ya_importados} ya estaban
            </p>
            <ul className="mt-2 list-disc pl-5">
              {v15.vista.libros.map((l) => (
                <li key={l.id}>
                  {l.titulo} — {l.autor} ({l.ideas} ideas)
                  {l.nuevo ? '' : ' · ya importado'}
                </li>
              ))}
            </ul>
            {[...v15.vista.avisos, ...v15.vista.errores].map((a) => (
              <p key={a} className="mt-1 text-amber-200">
                {a}
              </p>
            ))}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={ocupado || v15.vista.errores.length > 0}
                className={botonPrincipal}
                onClick={() =>
                  void correr(async () => {
                    const r = await chronos.importarV15(v15.datos, true);
                    setV15(null);
                    setAviso(`Listo: ${r.nuevos} libros nuevos importados.`);
                    recargar();
                  })
                }
              >
                Importar
              </button>
              <button type="button" className={boton} onClick={() => setV15(null)}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-white/10 bg-surface p-4">
        <h2 className="font-display text-[19px] font-semibold">Respaldo</h2>
        <p className="mt-1 text-[14px] text-muted">Un archivo con todos tus libros, notas, diario, colecciones y portadas, con su huella SHA-256.</p>
        <button
          type="button"
          disabled={ocupado}
          className={`${boton} mt-3`}
          onClick={() =>
            void correr(async () => {
              const { respaldo } = await chronos.respaldo();
              descargar(`chronos-respaldo-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(respaldo));
              setAviso(`Respaldo descargado: ${respaldo.conteos.ch_libro ?? 0} libros, ${respaldo.conteos.ch_nota ?? 0} notas.`);
            })
          }
        >
          Descargar respaldo
        </button>
        <p className="mt-4 text-[14px] font-semibold">Restaurar un respaldo</p>
        <p className="text-[13px] text-muted">Añade y actualiza; nunca borra lo que ya tienes. Si el archivo fue alterado, no se aplica nada.</p>
        <input
          type="file"
          accept=".json,application/json"
          aria-label="Archivo de respaldo de Chronos"
          disabled={ocupado}
          className="mt-2 block w-full text-[14px]"
          onChange={(e) =>
            void correr(async () => {
              let datos: unknown;
              try {
                datos = JSON.parse(await leerArchivo(e.target.files?.[0]));
              } catch {
                throw new Error('El archivo no es JSON válido.');
              }
              setRest({ datos, vista: await chronos.restaurar(datos) });
            })
          }
        />
        {rest && (
          <div className="mt-3 rounded-xl border border-accent/30 bg-bg p-3 text-[14px]">
            <p>
              Libros: {rest.vista.nuevos.ch_libro ?? 0} nuevos, {rest.vista.actualizados.ch_libro ?? 0} actualizados · Notas: {rest.vista.nuevos.ch_nota ?? 0} nuevas
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={ocupado}
                className={botonPrincipal}
                onClick={() =>
                  void correr(async () => {
                    await chronos.restaurar(rest.datos, true);
                    setRest(null);
                    setAviso('Respaldo restaurado.');
                    recargar();
                  })
                }
              >
                Restaurar
              </button>
              <button type="button" className={boton} onClick={() => setRest(null)}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-white/10 bg-surface p-4">
        <h2 className="font-display text-[19px] font-semibold">Colecciones</h2>
        <ul className="mt-2 space-y-1">
          {d.colecciones.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 text-[15px]">
              <span>{c.nombre}</span>
              <button
                type="button"
                className="min-h-11 px-2 text-[14px] text-muted underline"
                onClick={() =>
                  void correr(async () => {
                    if (!confirm(`¿Borrar la colección «${c.nombre}»? Los libros no se borran.`)) return;
                    await chronos.coleccion({ id: c.id, borrar: true });
                    recargar();
                  })
                }
              >
                Borrar
              </button>
            </li>
          ))}
        </ul>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void correr(async () => {
              await chronos.coleccion({ nombre: nombreCol });
              setNombreCol('');
              recargar();
            });
          }}
        >
          <label className="sr-only" htmlFor="nueva-col">
            Nombre de la colección
          </label>
          <input id="nueva-col" value={nombreCol} maxLength={60} onChange={(e) => setNombreCol(e.target.value)} placeholder="Nueva colección" className={`${campo} mt-0`} />
          <button type="submit" disabled={!nombreCol.trim() || ocupado} className={boton}>
            Crear
          </button>
        </form>
      </div>

      <div className="rounded-2xl border border-white/10 bg-surface p-4">
        <h2 className="font-display text-[19px] font-semibold">Papelera</h2>
        {!papelera ? (
          <button type="button" className={`${boton} mt-2`} onClick={() => void correr(async () => setPapelera(await chronos.papelera()))}>
            Ver lo borrado
          </button>
        ) : papelera.libros.length + papelera.notas.length === 0 ? (
          <p className="mt-2 text-[14px] text-muted">La papelera está vacía.</p>
        ) : (
          <ul className="mt-2 space-y-2 text-[14px]">
            {papelera.libros.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-2">
                <span>
                  📕 {l.titulo} — {l.autor}
                </span>
                <button
                  type="button"
                  className="min-h-11 px-2 text-accent underline"
                  onClick={() =>
                    void correr(async () => {
                      await chronos.editar(l.id, { borrar: false });
                      setPapelera(await chronos.papelera());
                      recargar();
                    })
                  }
                >
                  Recuperar
                </button>
              </li>
            ))}
            {papelera.notas.map((n) => (
              <li key={n.id} className="flex items-center justify-between gap-2">
                <span className="line-clamp-2">
                  {NOMBRE_TIPO_NOTA[n.tipo]} · {n.titulo}: {n.texto}
                </span>
                <button
                  type="button"
                  className="min-h-11 shrink-0 px-2 text-accent underline"
                  onClick={() =>
                    void correr(async () => {
                      await chronos.editarNota(n.id, { borrar: false });
                      setPapelera(await chronos.papelera());
                    })
                  }
                >
                  Recuperar
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-2xl border border-white/10 bg-surface p-4">
        <h2 className="font-display text-[19px] font-semibold">Libros procesados</h2>
        <p className="mt-1 text-[14px] text-muted">
          Las fichas completas que preparamos llegan solas desde tu repositorio privado cada 30 minutos.
          {d.sync ? ` Última revisión: ${fechaHora.format(new Date(d.sync.momento))}.` : ''}
        </p>
        {!d.sync_configurado && <p className="mt-1 text-[14px] text-amber-200">Falta configurar el acceso al repositorio privado.</p>}
        {d.sync?.errores.map((e) => (
          <p key={e.archivo} className="mt-1 text-[14px] text-amber-200">
            {e.archivo}: {e.motivo}
          </p>
        ))}
        <button
          type="button"
          disabled={ocupado || !d.sync_configurado}
          className={`${boton} mt-3`}
          onClick={() =>
            void correr(async () => {
              const r = await chronos.sincronizar();
              setAviso(r.resultado.cargados.length ? `Cargados: ${r.resultado.cargados.join(', ')}` : 'Sin libros nuevos.');
              recargar();
            })
          }
        >
          Revisar ahora
        </button>
      </div>
      <Aviso texto={aviso} />
    </section>
  );
}

// ── Registro manual ──────────────────────────────────────────────────────────
function Registro() {
  const { go } = useRouter();
  const idRegistro = useRef(uid());
  const [f, setF] = useState({
    titulo: '',
    autor: '',
    subtitulo: '',
    edicion: '',
    isbn: '',
    paginas_total: '',
    area: '' as Area | '',
    formato: 'fisico',
    etiquetas: '',
  });
  const [portada, setPortada] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');
  const [duplicado, setDuplicado] = useState<Libro | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const [escaneando, setEscaneando] = useState(false);
  const leido = useCallback((isbn: string) => {
    setEscaneando(false);
    setF((x) => ({ ...x, isbn }));
    void buscarIsbn(isbn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function buscarIsbn(isbn = f.isbn) {
    setAviso('Buscando en Open Library…');
    try {
      const { sugerencia: s } = await chronos.isbn(isbn);
      aplicar(s);
      setAviso('Datos de Open Library. Revísalos antes de guardar.');
    } catch (e) {
      setAviso(e instanceof ApiError && e.status === 404 ? 'Open Library no tiene ese ISBN. Complétalo a mano.' : mensaje(e));
    }
  }
  function aplicar(s: Sugerencia) {
    setF((x) => ({
      ...x,
      titulo: x.titulo || s.titulo || '',
      subtitulo: x.subtitulo || s.subtitulo || '',
      autor: x.autor || s.autor || '',
      edicion: x.edicion || s.edicion || '',
      paginas_total: x.paginas_total || (s.paginas_total ? String(s.paginas_total) : ''),
    }));
    if (s.portada && !portada) setPortada(s.portada);
  }
  async function guardar(confirmar = false) {
    setOcupado(true);
    setAviso('');
    try {
      const r = await chronos.crear({
        cliente_id: idRegistro.current,
        titulo: f.titulo,
        autor: f.autor,
        subtitulo: f.subtitulo || null,
        edicion: f.edicion || null,
        isbn: f.isbn || null,
        paginas_total: f.paginas_total || null,
        area: f.area || null,
        formato: f.formato,
        etiquetas: f.etiquetas
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
        portada: portada ?? undefined,
        confirmar_duplicado: confirmar,
      });
      go(`${BASE_CHRONOS}?libro=${encodeURIComponent(r.libro.id)}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        const mias = new Set(
          clavesDuplicado({
            titulo: f.titulo,
            autor: f.autor,
            isbn: f.isbn || null,
            edicion: f.edicion || null,
          }),
        );
        const ex = await chronos
          .estado()
          .then((d) => d.libros.find((l) => clavesDuplicado(l).some((k) => mias.has(k))))
          .catch(() => null);
        setDuplicado(ex ?? ({ id: '', titulo: f.titulo, autor: f.autor } as Libro));
        setAviso(e.message);
      } else setAviso(mensaje(e));
    } finally {
      setOcupado(false);
    }
  }
  const etiqueta = 'block text-[14px] font-semibold';
  return (
    <>
      <header className="pb-2 pt-6">
        <Link to={BASE_CHRONOS} className="text-[14px] text-accent">
          ← Chronos
        </Link>
        <h1 className="mt-2 font-display text-[28px] font-semibold">Registrar un libro</h1>
      </header>
      <form
        className="mt-3 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void guardar();
        }}
      >
        <div>
          <label htmlFor="r-isbn" className={etiqueta}>
            ISBN (opcional)
          </label>
          <div className="flex gap-2">
            <input id="r-isbn" inputMode="numeric" value={f.isbn} onChange={set('isbn')} className={campo} placeholder="978…" />
            <button type="button" disabled={f.isbn.replace(/[^0-9Xx]/g, '').length < 10} onClick={() => void buscarIsbn()} className={`${boton} mt-1 shrink-0`}>
              Buscar
            </button>
          </div>
          <button type="button" onClick={() => setEscaneando(true)} className="mt-1 min-h-11 text-[14px] text-accent underline">
            Escanear el código de barras
          </button>
          {escaneando && <EscanerIsbn alLeer={leido} alCerrar={() => setEscaneando(false)} />}
        </div>
        <div className="flex gap-4">
          <div className="aspect-[2/3] w-24 shrink-0 overflow-hidden rounded-md ring-1 ring-white/10">
            {portada ? (
              <img src={portada} alt="Portada elegida" className="h-full w-full object-cover" />
            ) : (
              <PortadaTipografica
                libro={{
                  titulo: f.titulo || 'Título',
                  autor: f.autor || 'Autor',
                  area: f.area || null,
                }}
              />
            )}
          </div>
          <div className="flex-1 space-y-2">
            <label className={`${boton} flex cursor-pointer items-center justify-center`}>
              {portada ? 'Cambiar portada' : 'Foto de la portada'}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) reducirImagen(file).then(setPortada, () => setAviso('No pude leer esa imagen.'));
                }}
              />
            </label>
            {portada && (
              <button type="button" className="min-h-11 text-[14px] text-muted underline" onClick={() => setPortada(null)}>
                Quitar portada
              </button>
            )}
          </div>
        </div>
        <div>
          <label htmlFor="r-titulo" className={etiqueta}>
            Título
          </label>
          <input id="r-titulo" required maxLength={300} value={f.titulo} onChange={set('titulo')} className={campo} />
        </div>
        <div>
          <label htmlFor="r-autor" className={etiqueta}>
            Autor
          </label>
          <input id="r-autor" required maxLength={300} value={f.autor} onChange={set('autor')} className={campo} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="r-paginas" className={etiqueta}>
              Páginas
            </label>
            <input id="r-paginas" inputMode="numeric" value={f.paginas_total} onChange={set('paginas_total')} className={campo} />
          </div>
          <div>
            <label htmlFor="r-formato" className={etiqueta}>
              Formato
            </label>
            <select id="r-formato" value={f.formato} onChange={set('formato')} className={campo}>
              {FORMATOS.map((x) => (
                <option key={x} value={x}>
                  {NOMBRE_FORMATO[x]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="r-area" className={etiqueta}>
            Área
          </label>
          <select id="r-area" value={f.area} onChange={set('area')} className={campo}>
            <option value="">Sin área</option>
            {AREAS.map((a) => (
              <option key={a} value={a}>
                {NOMBRE_AREA[a]}
              </option>
            ))}
          </select>
        </div>
        <details>
          <summary className="min-h-11 cursor-pointer py-2 text-[15px] text-accent">Más datos (subtítulo, edición, etiquetas)</summary>
          <div className="space-y-3">
            <div>
              <label htmlFor="r-sub" className={etiqueta}>
                Subtítulo
              </label>
              <input id="r-sub" maxLength={300} value={f.subtitulo} onChange={set('subtitulo')} className={campo} />
            </div>
            <div>
              <label htmlFor="r-ed" className={etiqueta}>
                Edición o editorial
              </label>
              <input id="r-ed" maxLength={200} value={f.edicion} onChange={set('edicion')} className={campo} />
            </div>
            <div>
              <label htmlFor="r-et" className={etiqueta}>
                Etiquetas (separadas por coma)
              </label>
              <input id="r-et" value={f.etiquetas} onChange={set('etiquetas')} className={campo} />
            </div>
          </div>
        </details>
        {duplicado ? (
          <div className="rounded-2xl border border-amber-200/40 bg-surface p-4 text-[15px]">
            <p>{aviso}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {duplicado.id && (
                <Link to={`${BASE_CHRONOS}?libro=${encodeURIComponent(duplicado.id)}`} className={`${botonPrincipal} flex items-center`}>
                  Abrir el que ya tengo
                </Link>
              )}
              <button type="button" disabled={ocupado} className={boton} onClick={() => void guardar(true)}>
                Es otro ejemplar, guardarlo
              </button>
            </div>
          </div>
        ) : (
          <>
            <button type="submit" disabled={ocupado || !f.titulo.trim() || !f.autor.trim()} className={`${botonPrincipal} w-full`}>
              Guardar libro
            </button>
            <Aviso texto={aviso} />
          </>
        )}
      </form>
    </>
  );
}

// ── Ficha ────────────────────────────────────────────────────────────────────
function Capa({ titulo, children, abierta = false, id }: { titulo: string; children: ReactNode; abierta?: boolean; id?: string }) {
  // Mientras está abierta, el título queda fijo arriba: tocarlo cierra la sección y te deja en su inicio,
  // sin tener que buscar la flecha a mitad de la lectura. Al final también hay un «Cerrar sección».
  const [abiertaYa, setAbierta] = useState(abierta);
  const ref = useRef<HTMLDetailsElement>(null);
  const cerrar = () => {
    setAbierta(false);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' });
    });
  };
  return (
    <details ref={ref} id={id} open={abiertaYa} className="group scroll-mt-28 rounded-2xl border border-white/10 bg-surface">
      <summary
        className="sticky top-[var(--alto-cabecera,calc(var(--safe-top)+64px))] z-[5] flex min-h-12 cursor-pointer list-none items-center justify-between rounded-2xl bg-surface px-4 font-display text-[18px] font-semibold group-open:rounded-b-none group-open:border-b group-open:border-white/10 group-open:shadow-[0_6px_12px_rgba(0,0,0,0.35)]"
        onClick={(e) => {
          e.preventDefault();
          if (abiertaYa) cerrar();
          else setAbierta(true);
        }}
      >
        {titulo}
        <span aria-hidden="true" className="text-muted transition-transform group-open:rotate-90">
          ›
        </span>
      </summary>
      <div className="px-4 pb-4 pt-2 text-[15px] leading-relaxed">
        {children}
        <button type="button" className="mt-4 flex min-h-11 w-full items-center justify-center gap-1 rounded-full border border-white/15 text-[14px] text-muted" onClick={cerrar}>
          ▴ Cerrar sección
        </button>
      </div>
    </details>
  );
}

function FichaLibro({ id }: { id: string }) {
  const [f, setF] = useState<Ficha | null>(null);
  const [cols, setCols] = useState<EstadoChronos['colecciones']>([]);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [error, setError] = useState('');
  const cargar = useCallback(() => {
    Promise.all([chronos.ficha(id), chronos.estado()])
      .then(([x, e]) => (setF(x), setCols(e.colecciones), setEstado('ok')))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) setEstado('sin_sesion');
        else (setEstado('error'), setError(mensaje(e)));
      });
  }, [id]);
  useEffect(cargar, [cargar]);
  useEffect(() => {
    if (estado === 'ok' && window.location.hash === '#avance') document.getElementById('avance')?.scrollIntoView();
  }, [estado]);

  const volver = (
    <Link to={`${BASE_CHRONOS}?ver=biblioteca`} className="text-[14px] text-accent">
      ← Biblioteca
    </Link>
  );
  if (estado !== 'ok' || !f)
    return (
      <header className="pt-6">
        {volver}
        {estado === 'cargando' && (
          <p role="status" className="mt-8 text-center text-muted">
            Cargando…
          </p>
        )}
        {estado === 'sin_sesion' && <SinSesion />}
        {estado === 'error' && (
          <p role="alert" className="mt-4 text-red-300">
            {error}
          </p>
        )}
      </header>
    );
  const l = f.libro;
  const p = f.paquete?.datos;
  return (
    <>
      <header className="pb-2 pt-6">
        {volver}
        <div className="mt-3 flex gap-4">
          <div className="aspect-[2/3] w-28 shrink-0 overflow-hidden rounded-md shadow-[0_8px_20px_rgba(0,0,0,0.5)] ring-1 ring-white/10">
            <Portada libro={l} grande />
          </div>
          <div className="min-w-0">
            <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">
              {NOMBRE_ESTADO[l.estado]}
              {l.archivado ? ' · Archivado' : ''}
              {l.ronda > 1 ? ` · Relectura ${l.ronda}` : ''}
            </p>
            <h1 className="mt-1 font-display text-[24px] font-semibold leading-tight [overflow-wrap:anywhere]">{l.titulo}</h1>
            {l.subtitulo && <p className="text-[14px] text-muted">{l.subtitulo}</p>}
            <p className="mt-1 text-[15px]">{l.autor}</p>
            <p className="mt-1 text-[13px] text-muted">
              {[l.area && NOMBRE_AREA[l.area], NOMBRE_FORMATO[l.formato], l.edicion, l.isbn && `ISBN ${l.isbn}`].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
      </header>

      <div className="mt-3 space-y-3">
        <TuAvance ficha={f} recargar={cargar} />
        {p ? (
          <CapasPaquete ficha={f} recargar={cargar} />
        ) : (
          <p className="rounded-2xl border border-white/10 bg-surface p-4 text-[14px] text-muted">
            Este libro aún no tiene su ficha procesada. Cuando me pases el libro, te preparo la vista de 1 minuto, las ideas clave, el capítulo a capítulo, la crítica, las
            aplicaciones en CAENE y las tarjetas de repaso, y aparecen aquí solas.
          </p>
        )}
        <MencionesLibro ficha={f} />
        <Capa titulo="Pregúntale a JARVIS">
          <p className="text-[14px] text-muted">Responde solo con la ficha de este libro y tus notas, citando de dónde sale cada cosa.</p>
          <PreguntaJarvis libro={l.id} />
        </Capa>
        <Capa titulo={`Laboratorio de casos (${f.casos?.length ?? 0})`}>
          <p className="text-[14px] text-muted">
            Lleva una idea del libro a un problema real: hipótesis, acción, indicador y resultado. Solo cuenta como verificada con evidencia.
          </p>
          <ul className="mt-3 space-y-2">
            {(f.casos ?? []).map((c) => (
              <li key={c.id}>
                <TarjetaCaso caso={c} ideas={p?.ideas ?? []} recargar={cargar} />
              </li>
            ))}
          </ul>
          <NuevoCaso libroId={l.id} ideas={p?.ideas ?? []} area={l.area} creado={cargar} />
        </Capa>
        <Notas ficha={f} recargar={cargar} />
        <Diario ficha={f} />
        <Ajustes ficha={f} colecciones={cols} recargar={cargar} />
      </div>
    </>
  );
}

// ── Lector: subir el EPUB de un libro (el texto se convierte en tu iPhone y se envía por capítulos) ──
async function subirEpub(libroId: string, f: File, progreso: (hechos: number, total: number) => void, yaConvertido?: Awaited<ReturnType<typeof convertirLibro>>) {
  const libro = yaConvertido ?? (await convertirLibro(f, new Uint8Array(await f.arrayBuffer())));
  const carga = uid();
  const total = libro.capitulos.length;
  for (const [n, c] of libro.capitulos.entries()) {
    let intento = 0;
    for (;;) {
      try {
        await chronos.subirCapitulo(libroId, {
          carga,
          n,
          total,
          archivo: f.name.slice(0, 200),
          titulo: c.titulo,
          bloques: c.bloques,
        });
        break;
      } catch (e) {
        if (++intento >= 3) throw e;
        await new Promise((r) => setTimeout(r, 800 * intento));
      }
    }
    progreso(n + 1, total);
  }
  return { libro, total };
}

/** Varios EPUB a la vez: cada uno se asigna al libro de tu estante con el mismo título. */
function EpubsEnBloque({ libros, recargar }: { libros: EstadoChronos['libros']; recargar: () => void }) {
  const [filas, setFilas] = useState<{ archivo: string; libro: string | null; estado: string }[]>([]);
  const [ocupado, setOcupado] = useState(false);
  async function procesar(fs: File[]) {
    setOcupado(true);
    const out: { archivo: string; libro: string | null; estado: string }[] = fs.map((f) => ({ archivo: f.name, libro: null, estado: 'En espera' }));
    setFilas([...out]);
    for (const [i, f] of fs.entries()) {
      try {
        const meta = await convertirLibro(f, new Uint8Array(await f.arrayBuffer()));
        const l =
          libros.find((x) => !x.borrado && meta.titulo && mismoLibro(meta.titulo, x.titulo)) ??
          libros.find((x) => !x.borrado && mismoLibro(f.name.replace(/\.(epub|pdf)$/i, '').replace(/[_-]+/g, ' '), x.titulo));
        if (!l) {
          out[i] = {
            archivo: f.name,
            libro: null,
            estado: `No encontré «${meta.titulo ?? f.name}» en tu estante. Regístralo primero o súbelo desde su ficha.`,
          };
        } else {
          out[i] = { archivo: f.name, libro: l.titulo, estado: 'Subiendo…' };
          setFilas([...out]);
          const { total } = await subirEpub(
            l.id,
            f,
            (a, b) => (
              (out[i] = {
                archivo: f.name,
                libro: l.titulo,
                estado: `Subiendo ${a} de ${b}…`,
              }),
              setFilas([...out])
            ),
            meta, // ya convertido: no se procesa dos veces
          );
          // Un PDF trae su número real de páginas: si el libro no lo tenía, se guarda.
          if ('paginas' in meta && typeof meta.paginas === 'number' && !l.paginas_total) await chronos.editar(l.id, { paginas_total: meta.paginas }).catch(() => undefined);
          out[i] = {
            archivo: f.name,
            libro: l.titulo,
            estado: `Listo (${total} secciones)`,
          };
        }
      } catch (e) {
        out[i] = { ...out[i], estado: mensaje(e) };
      }
      setFilas([...out]);
    }
    setOcupado(false);
    recargar();
  }
  return (
    <div className="rounded-2xl border border-white/10 bg-surface p-4">
      <h2 className="font-display text-[19px] font-semibold">Leer tus libros en Chronos</h2>
      <p className="mt-1 text-[14px] leading-relaxed text-muted">
        Elige uno o varios EPUB o PDF: cada uno se une al libro de tu estante con el mismo título y queda listo para leer con resaltados de 5 colores. El texto se convierte en tu iPhone
        y se guarda en tu cuenta privada.
      </p>
      <label className={`${boton} mt-3 inline-flex cursor-pointer items-center ${ocupado ? 'pointer-events-none opacity-50' : ''}`}>
        Elegir EPUB o PDF
        <input
          type="file"
          multiple
          accept=".epub,.pdf,application/epub+zip,application/pdf"
          className="sr-only"
          onChange={(e) => {
            const fs = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (fs.length) void procesar(fs);
          }}
        />
      </label>
      {filas.length > 0 && (
        <ul className="mt-3 space-y-1 text-[14px]">
          {filas.map((f, i) => (
            <li key={i}>
              <span className="font-semibold">{f.libro ?? f.archivo}</span> · <span className="text-muted">{f.estado}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** «Tu avance»: lo que llevas, seguir leyendo en Chronos y, si lees en papel o en la app de Kindle, registrarlo a mano. */
function TuAvance({ ficha, recargar }: { ficha: Ficha; recargar: () => void }) {
  const l = ficha.libro;
  const lec = ficha.lector;
  const disponible = !!lec?.disponible;
  const [abierto, setAbierto] = useState(() => new URLSearchParams(window.location.search).get('leer') === '1');
  const [modo, setModo] = useState<'pagina' | 'porcentaje'>(l.paginas_total ? 'pagina' : 'porcentaje');
  const [valor, setValor] = useState('');
  const [nota, setNota] = useState('');
  const [minutos, setMinutos] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [progreso, setProgreso] = useState<[number, number] | null>(null);
  const pct = avanceDe(l);
  // Tiempo que te falta, con tu velocidad real medida en el lector de este iPhone (no un promedio genérico).
  const restante = (() => {
    const total = lec?.caracteres ?? 0;
    if (!disponible || !total || pct === null) return null;
    const v = velocidadMedida();
    const m = minutosRestantes(Math.round(total * (1 - pct / 100)), v);
    if (m === null) return 'El tiempo que te falta aparece cuando el lector aprenda tu velocidad (unos minutos de lectura).';
    return `Te faltan unas ${formatoMin(m)} de lectura a tu velocidad (unas ${Math.round(v.chars / (v.ms / 60_000) / 6)} palabras por minuto).`;
  })();
  const enviar = async (b: Record<string, unknown>, ok: string) => {
    setOcupado(true);
    try {
      await chronos.avance(l.id, {
        ...b,
        nota: nota || undefined,
        minutos: minutos ? Number(minutos) : undefined,
      });
      setNota('');
      setMinutos('');
      setValor('');
      setAviso(ok);
      recargar();
    } catch (e) {
      setAviso(mensaje(e));
    } finally {
      setOcupado(false);
    }
  };
  async function cargarEpub(f: File) {
    setAviso('');
    setProgreso([0, 1]);
    try {
      const { total, libro } = await subirEpub(l.id, f, (a, b) => setProgreso([a, b]));
      // Un PDF trae su número real de páginas: si el libro no lo tenía, se guarda (sirve para tu avance y la fecha estimada).
      if ('paginas' in libro && typeof libro.paginas === 'number' && !l.paginas_total) await chronos.editar(l.id, { paginas_total: libro.paginas }).catch(() => undefined);
      setAviso(`Listo: ${total} secciones cargadas. Ya puedes leerlo.`);
      recargar();
    } catch (e) {
      setAviso(mensaje(e));
    } finally {
      setProgreso(null);
    }
  }
  const terminado = l.estado === 'terminado';
  return (
    <section id="avance" aria-labelledby="t-avance" className="rounded-2xl border border-accent/40 bg-card/70 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="t-avance" className="font-display text-[19px] font-semibold">
            Tu avance
          </h2>
          <p className="mt-1 text-[15px]" data-testid="avance-texto">
            {terminado ? 'Terminado' : pct !== null ? `${pct} % leído` : 'Sin empezar'}
            {l.paginas_total ? (
              <span className="text-muted">
                {' '}
                · pág. {l.pagina_actual} de {l.paginas_total}
              </span>
            ) : null}
          </p>
          {disponible && (
            <p className="text-[13px] text-muted">
              {lec!.resaltados} resaltado{lec!.resaltados === 1 ? '' : 's'} · el lector guarda tu avance y tus minutos solo
            </p>
          )}
        </div>
        {disponible && (
          <button type="button" className={`${botonPrincipal} shrink-0`} onClick={() => setAbierto(true)}>
            {pct ? 'Seguir leyendo' : 'Leer'}
          </button>
        )}
      </div>
      <div className="mt-2">
        <BarraLectura libro={l} />
      </div>
      {!terminado && (ficha.ritmo || restante) && (
        <div className="mt-2 space-y-0.5 text-[13px] text-muted" data-testid="estimacion">
          {ficha.ritmo && <p className={ficha.ritmo.alerta ? 'text-amber-300' : ''}>{textoRitmo(ficha.ritmo, !!l.paginas_total)}</p>}
          {restante && <p>{restante}</p>}
        </div>
      )}

      {!disponible && !progreso && (
        <div className="mt-3">
          <p className="text-[13px] text-muted">
            {lec?.incompleto ? 'La carga del libro quedó a medias: vuelve a elegir el archivo.' : 'Agrega el EPUB o el PDF para leerlo aquí, como en el Kindle.'}
          </p>
          <label className={`${boton} mt-2 inline-flex cursor-pointer items-center`}>
            Agregar el EPUB o PDF
            <input
              type="file"
              accept=".epub,.pdf,application/epub+zip,application/pdf"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void cargarEpub(f);
              }}
            />
          </label>
        </div>
      )}
      {progreso && (
        <div className="mt-3">
          <progress className="w-full" value={progreso[0]} max={progreso[1]} aria-label="Subiendo el libro" />
          <p className="text-[13px] text-muted">
            Subiendo {progreso[0]} de {progreso[1]} secciones…
          </p>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {terminado ? (
          <button type="button" disabled={ocupado} className={boton} onClick={() => void enviar({ releer: true }, 'Empezaste una relectura.')}>
            Releer desde el inicio
          </button>
        ) : (
          <button type="button" disabled={ocupado} className={boton} onClick={() => void enviar({ terminar: true }, '¡Terminado!')}>
            Marcar como terminado
          </button>
        )}
      </div>

      {!terminado && (
        <details className="mt-3 rounded-xl border border-white/10 p-3" open={!disponible}>
          <summary className="min-h-9 cursor-pointer text-[14px] font-semibold">{disponible ? '¿Leíste fuera de Chronos? Regístralo' : 'Registrar lo que leíste'}</summary>
          <form
            className="mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              void enviar(modo === 'pagina' ? { pagina: valor } : { porcentaje: valor.replace(',', '.').replace('%', '') }, 'Avance guardado.');
            }}
          >
            <div role="radiogroup" aria-label="Cómo registras" className="flex gap-1">
              {(
                [
                  ['pagina', 'Página'],
                  ['porcentaje', '% (como en el Kindle)'],
                ] as const
              ).map(([k, t]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={modo === k}
                  className={`min-h-9 rounded-full border px-3 text-[13px] ${modo === k ? 'border-accent text-accent' : 'border-white/15 text-muted'}`}
                  onClick={() => setModo(k)}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="mt-2 flex items-end gap-2">
              <div className="flex-1">
                <label htmlFor="avance-valor" className="text-[14px] font-semibold">
                  {modo === 'pagina' ? 'Voy en la página' : 'Voy en el %'}
                </label>
                <input id="avance-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} className={campo} />
              </div>
              <button type="submit" disabled={ocupado || valor === ''} className={botonPrincipal}>
                Guardar
              </button>
            </div>
            <label htmlFor="minutos-sesion" className="mt-2 block text-[13px] text-muted">
              Minutos que leíste (opcional, cuentan para tu meta semanal)
            </label>
            <input id="minutos-sesion" inputMode="numeric" value={minutos} onChange={(e) => setMinutos(e.target.value.replace(/\D/g, '').slice(0, 3))} className={campo} />
            <label htmlFor="nota-sesion" className="mt-2 block text-[13px] text-muted">
              Nota de la sesión (opcional)
            </label>
            <input id="nota-sesion" maxLength={1000} value={nota} onChange={(e) => setNota(e.target.value)} className={campo} />
          </form>
        </details>
      )}
      {disponible && lec?.origen === 'epub' && (
        <label className="mt-2 inline-flex min-h-9 cursor-pointer items-center text-[13px] text-muted underline">
          Reemplazar el EPUB
          <input
            type="file"
            accept=".epub,.pdf,application/epub+zip,application/pdf"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void cargarEpub(f);
            }}
          />
        </label>
      )}
      {lec?.origen === 'repo' && <p className="mt-2 text-[12px] text-muted">El texto viene de tu repositorio privado.</p>}
      <Aviso texto={aviso} />
      {abierto && disponible && (
        <Suspense fallback={<div role="status" className="fixed inset-0 z-50 grid place-items-center bg-bg text-muted">Abriendo el libro…</div>}>
        <LectorChronos
          id={l.id}
          titulo={l.titulo}
          cerrar={() => {
            setAbierto(false);
            recargar();
          }}
        />
        </Suspense>
      )}
    </section>
  );
}

/** Palabras y páginas del resumen extenso (350 palabras por página). La meta es 6.000 a 9.000 palabras (18 a 25 páginas). */
function ExtensionResumen({ partes }: { partes: { texto: string; te_llevas?: string }[] }) {
  const palabras = contarPalabras(partes.map((c) => `${c.texto} ${c.te_llevas ?? ''}`).join(' '));
  const paginas = Math.round(palabras / 350);
  const ok = palabras >= 6000 && palabras <= 9000;
  return (
    <p className={`mt-2 text-[13px] ${ok ? 'text-accent' : 'text-amber-300'}`} data-testid="extension-resumen">
      {palabras.toLocaleString('es-PE')} palabras · unas {paginas} páginas
      {ok ? '' : palabras < 6000 ? ' · por debajo de las 6.000 que pediste' : ' · por encima de las 9.000'}
    </p>
  );
}

function Lista({ items }: { items?: string[] }) {
  if (!items?.length) return null;
  return (
    <ul className="mt-2 list-disc space-y-1 pl-5">
      {items.map((x) => (
        <li key={x}>{x}</li>
      ))}
    </ul>
  );
}
function Parrafos({ texto }: { texto?: string }) {
  if (!texto) return null;
  return (
    <>
      {texto.split(/\n{2,}/).map((t, i) => (
        <p key={i} className="mt-2 whitespace-pre-line">
          {t}
        </p>
      ))}
    </>
  );
}
const etiquetaMat: Record<string, string> = {
  nucleo: 'bg-accent text-bg',
  palanca: 'border border-accent text-accent',
  soporte: 'border border-white/20 text-muted',
};

function PlanLibro({ ficha, recargar }: { ficha: Ficha; recargar: () => void }) {
  const plan = ficha.paquete!.datos.plan!;
  const enviados = new Map((ficha.plan_enviado ?? []).map((x) => [x.paso_id, x]));
  const pasos = [...plan.pasos].sort((a, b) => a.dia - b.dia);
  const [inicio, setInicio] = useState(fechaLima(1));
  const [hora, setHora] = useState('08:00');
  const [sel, setSel] = useState<Set<string>>(() => new Set(pasos.filter((x) => !enviados.has(x.id)).map((x) => x.id)));
  const [estado, setEstado] = useState<{
    tipo: 'ok' | 'error';
    texto: string;
  } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const pendientes = [...sel].filter((id) => !enviados.has(id));
  const tema = NOMBRE_AREA[(ficha.libro.area ?? 'personal') as Area];
  async function enviar() {
    setEnviando(true);
    setEstado(null);
    try {
      const r = await chronos.enviarPlan(ficha.libro.id, {
        inicio,
        hora,
        pasos: pendientes,
      });
      setEstado({
        tipo: 'ok',
        texto: `Listo: ${r.creados} ${r.creados === 1 ? 'paso quedó' : 'pasos quedaron'} en ARC.`,
      });
      recargar();
    } catch (e) {
      setEstado({ tipo: 'error', texto: mensaje(e) });
    } finally {
      setEnviando(false);
    }
  }
  return (
    <>
      {plan.nota && <p>{plan.nota}</p>}
      <ol className="mt-3 space-y-2">
        {pasos.map((x) => {
          const e = enviados.get(x.id);
          return (
            <li key={x.id} className="rounded-xl border border-white/10 bg-bg p-3">
              <label className="flex gap-3">
                <input
                  type="checkbox"
                  className="mt-1 h-5 w-5 shrink-0 accent-[var(--color-accent)]"
                  checked={!!e || sel.has(x.id)}
                  disabled={!!e}
                  onChange={(ev) =>
                    setSel((s) => {
                      const n = new Set(s);
                      ev.target.checked ? n.add(x.id) : n.delete(x.id);
                      return n;
                    })
                  }
                />
                <span className="min-w-0">
                  <span className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-accent">Día {x.dia}</span>
                  <span className="block font-semibold leading-snug">{x.titulo}</span>
                  {x.detalle && <span className="mt-0.5 block text-[14px] text-muted">{x.detalle}</span>}
                  {e && (
                    <span className="mt-1 block text-[13px] text-accent">
                      ✓ En ARC
                      {e.evento ? ` · ${fechaHora.format(new Date(e.evento))}` : ''}
                    </span>
                  )}
                </span>
              </label>
            </li>
          );
        })}
      </ol>
      {enviados.size < pasos.length ? (
        <div className="mt-4 rounded-xl border border-white/10 bg-bg p-3">
          <p className="font-semibold">Enviar a ARC</p>
          <p className="mt-1 text-[14px] text-muted">
            Cada paso llega a ARC como pendiente de {tema}, con su fecha según el día del plan, y te avisa por Telegram a la hora que elijas. Si lo envías de nuevo, no se duplica.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="text-[14px]">
              Empiezo el
              <input type="date" className={campo} value={inicio} min={fechaLima()} onChange={(e) => setInicio(e.target.value)} />
            </label>
            <label className="text-[14px]">
              Aviso a las
              <input type="time" className={campo} value={hora} onChange={(e) => setHora(e.target.value)} />
            </label>
          </div>
          <button type="button" disabled={enviando || !pendientes.length || !inicio || !hora} onClick={enviar} className={`${botonPrincipal} mt-3 w-full`}>
            {enviando ? 'Enviando…' : `Enviar ${pendientes.length} ${pendientes.length === 1 ? 'paso' : 'pasos'} a ARC`}
          </button>
        </div>
      ) : (
        <p className="mt-3 text-[14px] text-accent">Todo el plan ya está en ARC.</p>
      )}
      {estado && (
        <p role={estado.tipo === 'error' ? 'alert' : 'status'} className={`mt-2 text-[14px] ${estado.tipo === 'error' ? 'text-red-300' : 'text-accent'}`}>
          {estado.texto}
        </p>
      )}
    </>
  );
}

function Parecidas({ lista }: { lista?: Parecida[] }) {
  if (!lista?.length) return null;
  return (
    <p className="mt-2 rounded-lg border border-white/10 bg-bg px-3 py-2 text-[13px]">
      <span className="font-semibold text-accent">Parecida en otro libro: </span>
      {lista.map((x, i) => (
        <span key={`${x.libro_id}-${x.idea_id}`}>
          {i > 0 && ' · '}
          <Link to={`${BASE_CHRONOS}?libro=${encodeURIComponent(x.libro_id)}`} className="underline">
            {x.titulo}
          </Link>{' '}
          <span className="text-muted">({x.libro_titulo})</span>
        </span>
      ))}
    </p>
  );
}

function CapasPaquete({ ficha, recargar }: { ficha: Ficha; recargar: () => void }) {
  const p = ficha.paquete!.datos;
  const { version, origen } = ficha.paquete!;
  const v = p.veredicto;
  return (
    <>
      <Capa titulo="En 1 minuto" abierta>
        {p.tesis && <p className="font-display text-[17px] leading-snug">{p.tesis}</p>}
        {p.para_ti && (
          <p className="mt-3">
            <span className="font-semibold">Por qué te importa: </span>
            {p.para_ti}
          </p>
        )}
        <Lista items={p.vista_rapida} />
        {p.contraintuitivo && (
          <p className="mt-3">
            <span className="font-semibold">Lo contraintuitivo: </span>
            {p.contraintuitivo}
          </p>
        )}
        {v && (
          <div className="mt-4 rounded-xl border border-white/10 bg-bg p-3">
            <p className="text-[13px] font-semibold uppercase tracking-[0.1em] text-accent">
              Veredicto · {v.nota}/10 · {NOMBRE_LECTURA[v.lectura]}
            </p>
            <p className="mt-1">{v.porque}</p>
            {v.capitulos_clave?.length ? <p className="mt-1 text-[14px] text-muted">Capítulos clave: {v.capitulos_clave.join(', ')}</p> : null}
            {v.criterios.length > 0 && (
              <ul className="mt-2 space-y-1 text-[14px]">
                {v.criterios.map((c) => (
                  <li key={c.nombre}>
                    <span className="font-semibold">
                      {c.nombre} {c.nota}/10:
                    </span>{' '}
                    {c.porque}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {p.pregunta && <p className="mt-3 italic">{p.pregunta}</p>}
      </Capa>
      {p.resumen && (
        <Capa titulo="En 1 página">
          <Escuchar texto={p.resumen} />
          <Parrafos texto={p.resumen} />
        </Capa>
      )}
      {p.rutas_lectura?.length ? (
        <Capa titulo="Rutas de lectura">
          <p className="text-[14px] text-muted">Qué leer según el tiempo que tienes hoy.</p>
          <div className="mt-3 space-y-3">
            {p.rutas_lectura.map((r) => (
              <div key={r.titulo} className="rounded-xl border border-white/10 bg-bg p-3">
                <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-accent">
                  {r.minutos >= 120 ? `${Math.round(r.minutos / 60)} horas` : r.minutos >= 60 ? '1 hora' : `${r.minutos} minutos`}
                </p>
                <p className="font-semibold">{r.titulo}</p>
                <ol className="mt-1 list-decimal space-y-1 pl-5 text-[14px]">
                  {r.pasos.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </Capa>
      ) : null}
      {p.resumen_extenso?.length ? (
        <Capa titulo="Resumen extenso">
          <p className="text-[14px] text-muted">Capítulo por capítulo, con más detalle que «En 1 página». Escrito con mis palabras: te ayuda a estudiar, no reemplaza al libro.</p>
          <ExtensionResumen partes={p.resumen_extenso} />
          <Escuchar etiqueta="Escuchar todo" texto={p.resumen_extenso.map((c) => `${c.titulo}. ${c.texto}${c.te_llevas ? ` Qué te llevas: ${c.te_llevas}` : ''}`).join('\n\n')} />
          <nav aria-label="Partes del resumen extenso" className="mt-3 flex flex-wrap gap-1.5">
            {p.resumen_extenso.map((c, i) => (
              <a key={i} href={`#rx-${i}`} className="rounded-full border border-white/15 px-2.5 py-1 text-[13px] text-muted">
                {c.n}
              </a>
            ))}
          </nav>
          <div className="mt-2 divide-y divide-white/10">
            {p.resumen_extenso.map((c, i) => (
              <section key={i} id={`rx-${i}`} className="scroll-mt-28 py-4">
                <h3 className="font-display text-[18px] font-semibold leading-snug">
                  <span className="text-accent">{c.n}</span> · {c.titulo}
                </h3>
                <Escuchar texto={`${c.titulo}. ${c.texto}${c.te_llevas ? ` Qué te llevas: ${c.te_llevas}` : ''}`} />
                <Parrafos texto={c.texto} />
                {c.te_llevas && (
                  <p className="mt-3 rounded-xl border border-accent/40 bg-bg p-3">
                    <span className="font-semibold text-accent">Qué te llevas: </span>
                    {c.te_llevas}
                  </p>
                )}
              </section>
            ))}
          </div>
        </Capa>
      ) : null}
      {p.ideas?.length ? (
        <Capa titulo={`Ideas clave (${p.ideas.length})`}>
          <ol className="space-y-4">
            {p.ideas.map((i) => (
              <li key={i.id} className="border-b border-white/10 pb-4 last:border-0 last:pb-0">
                <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-[0.08em] ${etiquetaMat[i.materialidad]}`}>
                  {NOMBRE_MATERIALIDAD[i.materialidad]}
                </span>
                <h3 className="mt-1 font-display text-[17px] font-semibold leading-snug">{i.titulo}</h3>
                <p className="mt-1">{i.que_dice}</p>
                {i.mecanismo && (
                  <p className="mt-1">
                    <span className="font-semibold">Cómo funciona: </span>
                    {i.mecanismo}
                  </p>
                )}
                {i.ejemplo && (
                  <p className="mt-1">
                    <span className="font-semibold">En el libro: </span>
                    {i.ejemplo}
                  </p>
                )}
                {i.usar_cuando && (
                  <p className="mt-1">
                    <span className="font-semibold">Úsala cuando: </span>
                    {i.usar_cuando}
                  </p>
                )}
                {i.evitar_cuando && (
                  <p className="mt-1">
                    <span className="font-semibold">Evítala cuando: </span>
                    {i.evitar_cuando}
                  </p>
                )}
                {i.mal_uso && (
                  <p className="mt-1">
                    <span className="font-semibold">Mal uso típico: </span>
                    {i.mal_uso}
                  </p>
                )}
                {(i.paginas || i.capitulo) && (
                  <p className="mt-1 text-[13px] text-muted">{[i.capitulo && `Cap. ${i.capitulo}`, i.paginas && `pp. ${i.paginas}`].filter(Boolean).join(' · ')}</p>
                )}
                {i.evidencias?.map((e) => (
                  <p key={e.afirmacion} className="mt-1 text-[13px] text-muted">
                    Evidencia: {e.afirmacion}
                    {e.ubicacion ? ` (${e.ubicacion})` : ''}
                    {e.limites ? ` · Límites: ${e.limites}` : ''}
                  </p>
                ))}
                <Parecidas lista={ficha.parecidas?.[i.id]} />
              </li>
            ))}
          </ol>
        </Capa>
      ) : null}
      {p.capitulos?.length ? (
        <Capa titulo="Capítulo a capítulo">
          <ol className="space-y-3">
            {p.capitulos.map((c) => (
              <li key={c.n}>
                <p className="font-semibold">
                  {c.n}. {c.titulo}
                  {c.paginas && <span className="font-normal text-muted"> · pp. {c.paginas}</span>}
                </p>
                <p className="mt-0.5">{c.esencia}</p>
              </li>
            ))}
          </ol>
        </Capa>
      ) : null}
      {p.profundo && (
        <Capa titulo="A fondo">
          <Parrafos texto={p.profundo} />
        </Capa>
      )}
      {p.red_team && (
        <Capa titulo="Crítica (Red Team)">
          {p.red_team.respaldo && (
            <p>
              <span className="font-semibold">Qué tan respaldado está: </span>
              {p.red_team.respaldo}
            </p>
          )}
          {p.red_team.criticas?.map((c) => (
            <p key={c.texto} className="mt-2">
              {c.texto}
              {c.fuente && (
                <span className="text-muted">
                  {' '}
                  —{' '}
                  {c.url ? (
                    <a href={c.url} target="_blank" rel="noopener noreferrer" className="text-accent underline">
                      {c.fuente}
                    </a>
                  ) : (
                    c.fuente
                  )}
                </span>
              )}
            </p>
          ))}
          {p.red_team.limites && (
            <p className="mt-2">
              <span className="font-semibold">Límites: </span>
              {p.red_team.limites}
            </p>
          )}
          {p.red_team.riesgo && (
            <p className="mt-2">
              <span className="font-semibold">Riesgo si lo aplicas mal: </span>
              {p.red_team.riesgo}
            </p>
          )}
        </Capa>
      )}
      {p.aplicacion && (
        <Capa titulo="Aplicación en CAENE">
          {p.aplicacion.propuestas?.map((x) => (
            <div key={x.titulo} className="mt-2">
              <p className="font-semibold">
                {x.titulo} <span className="text-[12px] font-normal text-muted">(propuesta)</span>
              </p>
              <p>{x.detalle}</p>
            </div>
          ))}
          {p.aplicacion.ejercicios?.length ? <p className="mt-3 font-semibold">Ejercicios</p> : null}
          <Lista items={p.aplicacion.ejercicios} />
          {p.aplicacion.acciones?.length ? <p className="mt-3 font-semibold">Acciones</p> : null}
          <Lista items={p.aplicacion.acciones} />
        </Capa>
      )}
      {p.plan?.pasos?.length ? (
        <Capa titulo={p.plan.titulo ?? `Plan de ${Math.max(...p.plan.pasos.map((x) => x.dia))} días`}>
          <PlanLibro ficha={ficha} recargar={recargar} />
        </Capa>
      ) : null}
      {p.ensenar && (
        <Capa titulo="Para enseñarlo">
          <p>
            <span className="font-semibold">Objetivo: </span>
            {p.ensenar.objetivo}
          </p>
          {(p.ensenar.duracion_min || p.ensenar.publico) && (
            <p className="mt-1 text-[14px] text-muted">{[p.ensenar.duracion_min && `${p.ensenar.duracion_min} minutos`, p.ensenar.publico].filter(Boolean).join(' · ')}</p>
          )}
          {p.ensenar.puntos_clave?.length ? <p className="mt-3 font-semibold">Lo que deben llevarse</p> : null}
          <Lista items={p.ensenar.puntos_clave} />
          {p.ensenar.dinamica?.length ? (
            <>
              <p className="mt-3 font-semibold">Dinámica</p>
              <ol className="mt-2 space-y-2">
                {p.ensenar.dinamica.map((x, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="w-14 shrink-0 text-[13px] font-semibold text-accent">{x.min} min</span>
                    <span>{x.paso}</span>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
          {p.ensenar.preguntas?.length ? <p className="mt-3 font-semibold">Preguntas para la conversación</p> : null}
          <Lista items={p.ensenar.preguntas} />
          {p.ensenar.materiales?.length ? <p className="mt-3 font-semibold">Materiales</p> : null}
          <Lista items={p.ensenar.materiales} />
        </Capa>
      )}
      {p.conexiones?.length ? (
        <Capa titulo="Conexiones">
          <ul className="space-y-2">
            {p.conexiones.map((c, i) => (
              <li key={i}>
                <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-accent">{NOMBRE_RELACION[c.relacion]}</span>{' '}
                {c.hacia_libro ? (
                  <Link to={`${BASE_CHRONOS}?libro=${encodeURIComponent(c.hacia_libro)}`} className="font-semibold underline">
                    {c.hacia}
                  </Link>
                ) : (
                  <span className="font-semibold">{c.hacia}</span>
                )}
                <p>{c.porque}</p>
              </li>
            ))}
          </ul>
        </Capa>
      ) : null}
      {p.tarjetas?.length || p.quiz?.length ? (
        <Capa titulo="Tarjetas de repaso">
          <ul className="space-y-2">
            {p.tarjetas?.map((t) => (
              <li key={t.id}>
                <details className="rounded-xl border border-white/10 bg-bg p-3">
                  <summary className="cursor-pointer font-medium">{t.pregunta}</summary>
                  <p className="mt-2">{t.respuesta}</p>
                </details>
              </li>
            ))}
            {p.quiz?.map((t) => (
              <li key={t.id}>
                <details className="rounded-xl border border-white/10 bg-bg p-3">
                  <summary className="cursor-pointer font-medium">{t.pregunta}</summary>
                  <p className="mt-2 text-muted">Respuesta modelo: {t.respuesta_modelo}</p>
                </details>
              </li>
            ))}
          </ul>
          {ficha.repaso && ficha.repaso.total > 0 && (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-bg p-3">
              <p className="text-[14px]">
                {ficha.repaso.pendientes
                  ? `Hoy te tocan ${ficha.repaso.pendientes} de este libro.`
                  : `Al día: ${ficha.repaso.en_repaso} de ${ficha.repaso.total} tarjetas ya están en tu repaso.`}
              </p>
              {ficha.repaso.pendientes > 0 && (
                <Link to={`${BASE_CHRONOS}?ver=repaso&de=${encodeURIComponent(ficha.libro.id)}`} className={`${botonPrincipal} flex shrink-0 items-center`}>
                  Repasar
                </Link>
              )}
            </div>
          )}
          <p className="mt-2 text-[13px] text-muted">
            El repaso diario (Chronos → Inicio) mezcla las tarjetas de todos tus libros y te las vuelve a mostrar justo antes de que las olvides.
          </p>
        </Capa>
      ) : null}
      {p.citas?.length ? (
        <Capa titulo="Citas">
          <ul className="space-y-3">
            {p.citas.map((c) => (
              <li key={c.texto}>
                <blockquote className="border-l-2 border-accent pl-3 italic">{c.texto}</blockquote>
                <p className="mt-0.5 text-[13px] text-muted">{ubicacionCita(c.pagina)}</p>
              </li>
            ))}
          </ul>
        </Capa>
      ) : null}
      {p.linkedin?.length ? (
        <Capa titulo="Ideas para LinkedIn">
          <Lista items={p.linkedin} />
        </Capa>
      ) : null}
      {p.curaduria?.length ? (
        <Capa titulo="Para seguir">
          <ul className="space-y-2">
            {p.curaduria.map((c) => (
              <li key={c.titulo}>
                <span className="text-[12px] uppercase tracking-[0.08em] text-muted">{c.tipo}</span>{' '}
                {c.url ? (
                  <a href={c.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline">
                    {c.titulo}
                  </a>
                ) : (
                  <span className="font-semibold">{c.titulo}</span>
                )}
                {c.autor && <span className="text-muted"> · {c.autor}</span>}
                {c.nota && <p>{c.nota}</p>}
              </li>
            ))}
          </ul>
        </Capa>
      ) : null}
      {p.glosario?.length ? (
        <Capa titulo="Glosario">
          <dl className="space-y-2">
            {p.glosario.map((g) => (
              <div key={g.termino}>
                <dt className="font-semibold">{g.termino}</dt>
                <dd>{g.definicion}</dd>
              </div>
            ))}
          </dl>
        </Capa>
      ) : null}
      <p className="px-1 text-[12px] text-muted">
        Ficha {origen === 'v1.5' ? 'importada de CHRONOS v1.5' : 'procesada'} · versión {version}
      </p>
    </>
  );
}

function Notas({ ficha, recargar }: { ficha: Ficha; recargar: () => void }) {
  const l = ficha.libro;
  const clave = `nota:${l.id}`;
  const [tipo, setTipo] = useState<TipoNota>('nota');
  const [texto, setTexto] = useState(() => borrador.leer(clave));
  const [pagina, setPagina] = useState('');
  const [aviso, setAviso] = useState('');
  const [editando, setEditando] = useState<Nota | null>(null);
  const idNota = useRef(uid());
  const [ultimaBorrada, setUltimaBorrada] = useState<string | null>(null);
  useEffect(() => borrador.guardar(clave, editando ? '' : texto), [clave, texto, editando]);

  async function guardar() {
    try {
      if (editando) {
        await chronos.editarNota(editando.id, { tipo, texto, pagina });
        setEditando(null);
      } else {
        await chronos.nota(l.id, {
          cliente_id: idNota.current,
          tipo,
          texto,
          pagina: pagina || undefined,
        });
        idNota.current = uid();
      }
      setTexto('');
      setPagina('');
      borrador.guardar(clave, '');
      setAviso('Nota guardada.');
      recargar();
    } catch (e) {
      setAviso(mensaje(e));
    }
  }
  function exportar() {
    const md = [
      `# ${l.titulo}`,
      `${l.autor}`,
      '',
      ...ficha.notas.map(
        (n) =>
          `- **${NOMBRE_TIPO_NOTA[n.tipo]}**${n.pagina ? ` (${ubicacionNota(n.pagina)})` : ''}: ${n.texto}${n.verificada ? `\n  - Verificada. Resultado: ${n.resultado}. Evidencia: ${n.evidencia}` : ''}`,
      ),
    ].join('\n');
    descargar(
      `notas-${
        l.titulo
          .slice(0, 40)
          .replace(/[^\p{L}\p{N} _-]/gu, '')
          .trim() || 'libro'
      }.md`,
      md,
      'text/markdown',
    );
  }
  return (
    <section aria-labelledby="t-notas" className="rounded-2xl border border-white/10 bg-surface p-4">
      <div className="flex items-baseline justify-between">
        <h2 id="t-notas" className="font-display text-[19px] font-semibold">
          Mis notas ({ficha.notas.length})
        </h2>
        {ficha.notas.length > 0 && (
          <button type="button" onClick={exportar} className="min-h-11 text-[14px] text-accent underline">
            Exportar
          </button>
        )}
      </div>
      <form
        className="mt-2"
        onSubmit={(e) => {
          e.preventDefault();
          void guardar();
        }}
      >
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tipo de nota">
          {TIPOS_NOTA.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={tipo === t}
              onClick={() => setTipo(t)}
              className={`min-h-9 rounded-full px-3 text-[13px] ${tipo === t ? 'bg-accent font-semibold text-bg' : 'border border-white/15'}`}
            >
              {NOMBRE_TIPO_NOTA[t]}
            </button>
          ))}
        </div>
        <label htmlFor="texto-nota" className="sr-only">
          Texto de la nota
        </label>
        <textarea
          id="texto-nota"
          rows={4}
          maxLength={4000}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          className={`${campo} mt-2`}
          placeholder="Lo que te llevas, en tus palabras"
        />
        <div className="mt-2 flex items-end gap-2">
          <div className="w-28">
            <label htmlFor="pagina-nota" className="text-[13px] text-muted">
              Página{tipo === 'cita' ? ' (obligatoria)' : ''}
            </label>
            <input id="pagina-nota" value={pagina} maxLength={40} onChange={(e) => setPagina(e.target.value)} className={campo} />
          </div>
          <button type="submit" disabled={!texto.trim() || (tipo === 'cita' && !pagina.trim())} className={botonPrincipal}>
            {editando ? 'Guardar cambios' : 'Guardar nota'}
          </button>
          {editando && (
            <button
              type="button"
              className={boton}
              onClick={() => {
                setEditando(null);
                setTexto('');
                setPagina('');
              }}
            >
              Cancelar
            </button>
          )}
        </div>
      </form>
      <Aviso texto={aviso} />
      {ultimaBorrada && (
        <button
          type="button"
          className="min-h-11 text-[14px] text-accent underline"
          onClick={() =>
            void chronos.editarNota(ultimaBorrada, { borrar: false }).then(() => {
              setUltimaBorrada(null);
              recargar();
            })
          }
        >
          Deshacer borrado
        </button>
      )}
      <ImportarKindle ficha={ficha} recargar={recargar} />
      <ul className="mt-3 space-y-3" aria-label="Notas guardadas">
        {ficha.notas.map((n) => (
          <li key={n.id} className="rounded-xl border border-white/10 bg-bg p-3">
            <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-accent">
              {NOMBRE_TIPO_NOTA[n.tipo]}
              {n.pagina ? ` · ${ubicacionNota(n.pagina)}` : ''}
              {n.origen === 'kindle' ? ' · Kindle' : ''} <span className="font-normal normal-case tracking-normal text-muted">· {fecha.format(new Date(n.creado))}</span>
            </p>
            <p className={`mt-1 whitespace-pre-line [overflow-wrap:anywhere] ${n.tipo === 'cita' ? 'italic' : ''}`}>{n.texto}</p>
            {n.tipo === 'aplicacion' && <Verificacion nota={n} recargar={recargar} />}
            <div className="mt-1 flex gap-3 text-[13px]">
              <button
                type="button"
                className="min-h-9 text-muted underline"
                onClick={() => {
                  setEditando(n);
                  setTipo(n.tipo);
                  setTexto(n.texto);
                  setPagina(n.pagina ?? '');
                  document.getElementById('texto-nota')?.focus();
                }}
              >
                Editar
              </button>
              <button
                type="button"
                className="min-h-9 text-muted underline"
                onClick={() =>
                  void chronos.editarNota(n.id, { borrar: true }).then(() => {
                    setUltimaBorrada(n.id);
                    setAviso('Nota enviada a la papelera.');
                    recargar();
                  })
                }
              >
                Borrar
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Una aplicación pasa de «en prueba» a «verificada» solo con su resultado y su evidencia escritos. */
function Verificacion({ nota, recargar }: { nota: Nota; recargar: () => void }) {
  const [abierta, setAbierta] = useState(false);
  const [resultado, setResultado] = useState(nota.resultado ?? '');
  const [evidencia, setEvidencia] = useState(nota.evidencia ?? '');
  const [error, setError] = useState('');
  async function guardar(v: { resultado: string; evidencia: string } | null) {
    setError('');
    try {
      await chronos.verificar(nota.id, v);
      setAbierta(false);
      recargar();
    } catch (e) {
      setError(mensaje(e));
    }
  }
  if (nota.verificada)
    return (
      <div className="mt-2 rounded-lg border border-accent/40 p-2 text-[14px]">
        <p className="font-semibold text-accent">✓ Aplicación verificada · {fecha.format(new Date(nota.verificada))}</p>
        <p>
          <span className="font-semibold">Resultado: </span>
          {nota.resultado}
        </p>
        <p>
          <span className="font-semibold">Evidencia: </span>
          {nota.evidencia}
        </p>
        <button type="button" className="min-h-9 text-[13px] text-muted underline" onClick={() => void guardar(null)}>
          Volver a «en prueba»
        </button>
      </div>
    );
  return abierta ? (
    <form
      className="mt-2 rounded-lg border border-white/10 p-2"
      onSubmit={(e) => {
        e.preventDefault();
        void guardar({ resultado, evidencia });
      }}
    >
      <label className="block text-[13px]">
        ¿Qué resultado tuvo?
        <textarea rows={2} maxLength={2000} value={resultado} onChange={(e) => setResultado(e.target.value)} className={campo} />
      </label>
      <label className="mt-2 block text-[13px]">
        ¿Cuál es la evidencia? (un dato, un documento, una respuesta)
        <textarea rows={2} maxLength={2000} value={evidencia} onChange={(e) => setEvidencia(e.target.value)} className={campo} />
      </label>
      {error && (
        <p role="alert" className="mt-1 text-[13px] text-red-300">
          {error}
        </p>
      )}
      <div className="mt-2 flex gap-2">
        <button type="submit" disabled={!resultado.trim() || !evidencia.trim()} className={botonPrincipal}>
          Marcar como verificada
        </button>
        <button type="button" className={boton} onClick={() => setAbierta(false)}>
          Cancelar
        </button>
      </div>
    </form>
  ) : (
    <p className="mt-1 text-[13px]">
      <span className="text-muted">En prueba · </span>
      <button type="button" className="min-h-9 text-accent underline" onClick={() => setAbierta(true)}>
        La apliqué: registrar resultado
      </button>
    </p>
  );
}

/** Subrayados de Kindle: el archivo se lee en tu navegador, ves la vista previa y luego se guardan sin duplicar. */
function ImportarKindle({ ficha, recargar }: { ficha: Ficha; recargar: () => void }) {
  const l = ficha.libro;
  const [todos, setTodos] = useState<Subrayado[] | null>(null);
  const [elegido, setElegido] = useState('');
  const [estado, setEstado] = useState<{
    tipo: 'ok' | 'error';
    texto: string;
  } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const titulos = todos ? librosDe(todos) : [];
  const deEste = todos ? todos.filter((x) => (elegido ? x.libro === elegido : mismoLibro(x.libro, l.titulo))) : [];
  async function leer(f: File) {
    setEstado(null);
    try {
      const s = leerKindle(await f.text());
      if (!s.length) throw new Error('No encontré subrayados en ese archivo. Usa el cuaderno exportado desde la app de Kindle o «My Clippings.txt».');
      setTodos(s);
      const ls = librosDe(s);
      setElegido(ls.some((x) => mismoLibro(x.libro, l.titulo)) ? '' : (ls[0]?.libro ?? ''));
    } catch (e) {
      setTodos(null);
      setEstado({ tipo: 'error', texto: mensaje(e) });
    }
  }
  async function importar() {
    setGuardando(true);
    try {
      const notas = await Promise.all(
        deEste.map(async (x) => ({
          cliente_id: `k${(await sha256Texto(`${l.id}|${x.tipo}|${x.texto}`)).slice(0, 40)}`,
          tipo: x.tipo,
          texto: x.texto.slice(0, 4000),
          pagina: x.pagina,
        })),
      );
      const r = await chronos.notasLote(l.id, notas);
      setEstado({
        tipo: 'ok',
        texto: `Listo: ${r.nuevas} ${r.nuevas === 1 ? 'subrayado nuevo' : 'subrayados nuevos'}${r.repetidas ? `, ${r.repetidas} ya estaban` : ''}.`,
      });
      setTodos(null);
      recargar();
    } catch (e) {
      setEstado({ tipo: 'error', texto: mensaje(e) });
    } finally {
      setGuardando(false);
    }
  }
  return (
    <details className="mt-3 rounded-xl border border-white/10 bg-bg p-3">
      <summary className="cursor-pointer text-[15px] font-semibold">Importar subrayados de Kindle</summary>
      <p className="mt-2 text-[14px] text-muted">
        En la app de Kindle abre el libro, entra a Cuaderno, toca Exportar y guarda el archivo que llega a tu correo. También sirve «My Clippings.txt» de un lector Kindle. El
        archivo se lee aquí mismo y nada se guarda hasta que confirmes.
      </p>
      <label className="mt-2 block text-[14px]">
        Archivo de Kindle
        <input
          type="file"
          accept=".html,.htm,.txt,text/html,text/plain"
          className="mt-1 block w-full text-[14px]"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void leer(f);
            e.target.value = '';
          }}
        />
      </label>
      {todos && (
        <div className="mt-3">
          {titulos.length > 1 || !titulos.some((x) => mismoLibro(x.libro, l.titulo)) ? (
            <label className="block text-[14px]">
              Libro del archivo
              <select value={elegido} onChange={(e) => setElegido(e.target.value)} className={campo}>
                {titulos.some((x) => mismoLibro(x.libro, l.titulo)) && <option value="">{l.titulo} (este libro)</option>}
                {titulos
                  .filter((x) => !mismoLibro(x.libro, l.titulo))
                  .map((x) => (
                    <option key={x.libro} value={x.libro}>
                      {x.libro} ({x.n})
                    </option>
                  ))}
              </select>
            </label>
          ) : null}
          <p className="mt-2 text-[14px]">
            {deEste.length} {deEste.length === 1 ? 'subrayado' : 'subrayados'} ({deEste.filter((x) => x.tipo === 'nota').length} notas tuyas). Vista previa:
          </p>
          <ul className="mt-1 max-h-48 space-y-1 overflow-auto text-[13px] text-muted" aria-label="Vista previa de subrayados">
            {deEste.slice(0, 20).map((x, i) => (
              <li key={i} className="border-l-2 border-white/15 pl-2">
                {x.texto.length > 160 ? `${x.texto.slice(0, 160)}…` : x.texto} {x.pagina && <span className="text-accent">({x.pagina})</span>}
              </li>
            ))}
          </ul>
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={!deEste.length || guardando} onClick={() => void importar()} className={botonPrincipal}>
              {guardando ? 'Importando…' : `Importar ${deEste.length}`}
            </button>
            <button type="button" className={boton} onClick={() => setTodos(null)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
      {estado && (
        <p role={estado.tipo === 'error' ? 'alert' : 'status'} className={`mt-2 text-[14px] ${estado.tipo === 'error' ? 'text-red-300' : 'text-accent'}`}>
          {estado.texto}
        </p>
      )}
    </details>
  );
}

// ── Metas y resumen semanal ──────────────────────────────────────────────────
function MetasLectura({ d, anio, terminados }: { d: EstadoChronos; anio: number; terminados: number }) {
  const [editando, setEditando] = useState(false);
  const [horas, setHoras] = useState(d.metas?.horas_semana ? String(d.metas.horas_semana).replace('.', ',') : '');
  const [libros, setLibros] = useState(d.metas?.libros_anio ? String(d.metas.libros_anio) : '');
  const [aviso, setAviso] = useState('');
  const [metas, setMetas] = useState(d.metas ?? { horas_semana: null, libros_anio: null });
  const minutos = d.semana.minutos ?? 0;
  const metaMin = metas.horas_semana ? Math.round(metas.horas_semana * 60) : null;
  const h = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
  async function guardar() {
    try {
      const m = {
        horas_semana: horas ? Number(horas.replace(',', '.')) : null,
        libros_anio: libros ? Number(libros) : null,
      };
      await chronos.metas(m);
      setMetas(m);
      setEditando(false);
      setAviso('Metas guardadas.');
    } catch (e) {
      setAviso(mensaje(e));
    }
  }
  const barra = (v: number, meta: number) => (
    <span className="mt-1 block h-2 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
      <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.min(100, Math.floor((100 * v) / meta))}%` }} />
    </span>
  );
  return (
    <section aria-labelledby="t-metas" className="mt-6">
      <div className="flex items-baseline justify-between">
        <h2 id="t-metas" className="font-display text-[20px] font-semibold">
          Metas
        </h2>
        <button type="button" className="min-h-11 text-[14px] text-accent underline" onClick={() => setEditando((x) => !x)}>
          {editando ? 'Cerrar' : metas.horas_semana || metas.libros_anio ? 'Cambiar' : 'Definir metas'}
        </button>
      </div>
      {editando ? (
        <form
          className="mt-2 grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-surface p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void guardar();
          }}
        >
          <label className="text-[14px]">
            Horas por semana
            <input inputMode="decimal" value={horas} onChange={(e) => setHoras(e.target.value)} className={campo} placeholder="5" />
          </label>
          <label className="text-[14px]">
            Libros en {anio}
            <input inputMode="numeric" value={libros} onChange={(e) => setLibros(e.target.value.replace(/\D/g, ''))} className={campo} placeholder="24" />
          </label>
          <button type="submit" className={`${botonPrincipal} col-span-2`}>
            Guardar metas
          </button>
        </form>
      ) : (
        <div className="mt-2 space-y-3 rounded-2xl border border-white/10 bg-surface p-4 text-[15px]">
          <div>
            <p>
              <span className="font-semibold">Esta semana:</span> {h(minutos)} leídos{metaMin ? ` de ${h(metaMin)}` : ''}
            </p>
            {metaMin ? barra(minutos, metaMin) : <p className="text-[13px] text-muted">Registra los minutos al guardar tu avance y define una meta en horas.</p>}
          </div>
          <div>
            <p>
              <span className="font-semibold">En {anio}:</span> {terminados} {terminados === 1 ? 'libro terminado' : 'libros terminados'}
              {metas.libros_anio ? ` de ${metas.libros_anio}` : ''}
            </p>
            {metas.libros_anio ? barra(terminados, metas.libros_anio) : null}
          </div>
        </div>
      )}
      <Aviso texto={aviso} />
    </section>
  );
}

function ResumenSemanal() {
  const [t, setT] = useState<string | null>(null);
  useEffect(() => {
    chronos
      .resumenSemanal()
      .then((r) => setT(r.texto))
      .catch(() => setT(null));
  }, []);
  if (!t) return null;
  return (
    <section aria-labelledby="t-resumen" className="mt-4 rounded-2xl border border-accent/40 bg-card/70 p-4">
      <h2 id="t-resumen" className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">
        Tu semana
      </h2>
      <p className="mt-1 text-[15px] leading-relaxed">{t}</p>
      <p className="mt-1 text-[12px] text-muted">El domingo desde las 19:00 te llega este resumen por ntfy.</p>
    </section>
  );
}

// ── Mapa de conexiones ───────────────────────────────────────────────────────
const COLOR_RELACION: Record<string, string> = {
  complementa: '#7FC8A9',
  aplica: '#8FB4F0',
  amplia: '#B9A2F0',
  contradice: '#E57373',
  tension: '#E3C98A',
  variante: '#D9A37A',
  parecida: '#9aa0a6',
};
function MapaConexiones() {
  const [m, setM] = useState<Mapa | null>(null);
  const [error, setError] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    chronos
      .mapa()
      .then(setM)
      .catch((e) => setError(mensaje(e)));
  }, []);
  if (error)
    return (
      <p role="alert" className="mt-4 text-red-300">
        {error}
      </p>
    );
  if (!m)
    return (
      <p role="status" className="mt-8 text-center text-muted">
        Dibujando el mapa…
      </p>
    );
  if (!m.libros.length) return <p className="mt-6 text-[15px] text-muted">Cuando tengas libros con ficha, aquí verás cómo se conectan.</p>;
  const n = m.libros.length;
  const R = 130;
  const pos = new Map(
    m.libros.map((l, i) => [
      l.id,
      {
        x: 170 + R * Math.cos((2 * Math.PI * i) / n - Math.PI / 2),
        y: 170 + R * Math.sin((2 * Math.PI * i) / n - Math.PI / 2),
      },
    ]),
  );
  const aristas = [
    ...m.conexiones.map((c) => ({ ...c, tipo: c.relacion, texto: c.porque })),
    ...m.parecidos.map((c) => ({
      desde: c.desde,
      hacia: c.hacia,
      relacion: 'parecida',
      tipo: 'parecida',
      texto: `Ideas parecidas: «${c.ideas[0]}» y «${c.ideas[1]}».`,
    })),
  ];
  const titulo = (id: string) => m.libros.find((l) => l.id === id)?.titulo ?? id;
  const corto = (t: string) => (t.length > 18 ? `${t.slice(0, 17)}…` : t);
  const deSel = sel ? aristas.filter((a) => a.desde === sel || a.hacia === sel) : aristas;
  return (
    <section className="mt-4" aria-labelledby="t-mapa">
      <h2 id="t-mapa" className="font-display text-[22px] font-semibold">
        Mapa de conexiones
      </h2>
      <p className="mt-1 text-[14px] text-muted">Toca un libro para ver solo sus conexiones. Las líneas grises unen libros con ideas parecidas.</p>
      <svg viewBox="0 0 340 340" className="mt-3 w-full rounded-2xl border border-white/10 bg-surface" role="img" aria-label={`Mapa de ${n} libros y ${aristas.length} conexiones`}>
        {aristas.map((a, i) => {
          const p1 = pos.get(a.desde)!;
          const p2 = pos.get(a.hacia)!;
          const activa = !sel || a.desde === sel || a.hacia === sel;
          return (
            <line
              key={i}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={COLOR_RELACION[a.tipo] ?? '#9aa0a6'}
              strokeWidth={a.tipo === 'parecida' ? 1.5 : 2.5}
              strokeDasharray={a.tipo === 'parecida' ? '4 4' : undefined}
              opacity={activa ? 0.9 : 0.12}
            />
          );
        })}
        {m.libros.map((l) => {
          const p = pos.get(l.id)!;
          const activo = sel === l.id;
          return (
            <g
              key={l.id}
              role="button"
              tabIndex={0}
              aria-label={l.titulo}
              onClick={() => setSel(activo ? null : l.id)}
              onKeyDown={(e) => e.key === 'Enter' && setSel(activo ? null : l.id)}
              className="cursor-pointer"
            >
              {/* Zona táctil de 44 px alrededor del punto y hacia su título (el punto solo mide 16 px). */}
              <rect x={p.x - 22} y={p.y > 170 ? p.y - 22 : p.y - 30} width={44} height={52} fill="transparent" />
              <circle cx={p.x} cy={p.y} r={activo ? 11 : 8} fill={activo ? 'var(--color-accent)' : '#e8e1d2'} stroke="#111" strokeWidth={2} />
              <text x={p.x} y={p.y + (p.y > 170 ? 24 : -16)} textAnchor="middle" fontSize="10" fill="currentColor" className="fill-current">
                {corto(l.titulo)}
              </text>
            </g>
          );
        })}
      </svg>
      <ul className="mt-2 flex flex-wrap gap-2 text-[12px]" aria-label="Leyenda">
        {Object.entries(COLOR_RELACION).map(([k, c]) => (
          <li key={k} className="flex items-center gap-1">
            <span aria-hidden="true" className="inline-block h-2 w-4 rounded" style={{ background: c }} />
            {k === 'parecida' ? 'Ideas parecidas' : NOMBRE_RELACION[k as keyof typeof NOMBRE_RELACION]}
          </li>
        ))}
      </ul>
      {sel && (
        <p className="mt-3">
          <Link to={`${BASE_CHRONOS}?libro=${encodeURIComponent(sel)}`} className="font-semibold text-accent underline">
            Abrir {titulo(sel)}
          </Link>
        </p>
      )}
      <h3 className="mt-4 font-semibold">{sel ? `Conexiones de ${titulo(sel)}` : 'Todas las conexiones'}</h3>
      <ul className="mt-2 space-y-2" aria-label="Lista de conexiones">
        {deSel.map((a, i) => (
          <li key={i} className="rounded-xl border border-white/10 bg-surface p-3 text-[14px]">
            <p>
              <span className="font-semibold">{titulo(a.desde)}</span>{' '}
              <span className="text-[12px] uppercase tracking-[0.06em]" style={{ color: COLOR_RELACION[a.tipo] }}>
                {a.tipo === 'parecida' ? 'se parece a' : NOMBRE_RELACION[a.tipo as keyof typeof NOMBRE_RELACION]}
              </span>{' '}
              <span className="font-semibold">{titulo(a.hacia)}</span>
            </p>
            <p className="text-muted">{a.texto}</p>
          </li>
        ))}
        {!deSel.length && <li className="text-[14px] text-muted">Este libro todavía no tiene conexiones con otros de tu biblioteca.</li>}
      </ul>
    </section>
  );
}

// ── Laboratorio de casos ─────────────────────────────────────────────────────
const CAMPOS_CASO: [keyof Caso, string, string][] = [
  ['problema', 'Problema', '¿Qué pasa hoy y por qué importa?'],
  ['concepto', 'Idea del libro', '¿Qué concepto aplicas?'],
  ['alternativas', 'Alternativas', '¿Qué otras opciones hay?'],
  ['hipotesis', 'Hipótesis', 'Si hago X, espero Y'],
  ['accion', 'Acción', '¿Qué harás exactamente?'],
  ['indicador', 'Indicador', '¿Cómo lo medirás?'],
  ['meta', 'Meta', '¿Qué valor sería un éxito?'],
  ['resultado', 'Resultado', '¿Qué pasó?'],
  ['evidencia', 'Evidencia', 'Dato, documento o respuesta que lo prueba'],
  ['decision', 'Decisión', '¿Qué mantienes, cambias o descartas?'],
];
const COLOR_ESTADO_CASO: Record<EstadoCaso, string> = {
  propuesta: 'border border-white/20 text-muted',
  prueba: 'border border-accent text-accent',
  verificada: 'bg-accent text-bg',
  descartada: 'border border-red-300/50 text-red-300',
};

function NuevoCaso({ libroId, ideas, area, creado }: { libroId: string; ideas: { id: string; titulo: string }[]; area: Area | null; creado: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const [titulo, setTitulo] = useState('');
  const [ambito, setAmbito] = useState<AmbitoCaso>(area && area !== 'personal' && area !== 'estudios' ? 'caene' : area === 'estudios' ? 'academico' : 'caene');
  const [idea, setIdea] = useState('');
  const [problema, setProblema] = useState('');
  const [hipotesis, setHipotesis] = useState('');
  const [error, setError] = useState('');
  async function crear() {
    setError('');
    try {
      const concepto = ideas.find((x) => x.id === idea)?.titulo;
      await chronos.crearCaso({
        libro_id: libroId,
        titulo,
        ambito,
        idea_id: idea || undefined,
        concepto,
        problema,
        hipotesis,
      });
      setAbierto(false);
      setTitulo('');
      setProblema('');
      setHipotesis('');
      creado();
    } catch (e) {
      setError(mensaje(e));
    }
  }
  if (!abierto)
    return (
      <button type="button" className={`${boton} mt-3`} onClick={() => setAbierto(true)}>
        + Nuevo caso
      </button>
    );
  return (
    <form
      className="mt-3 space-y-2 rounded-xl border border-white/10 bg-bg p-3"
      onSubmit={(e) => {
        e.preventDefault();
        void crear();
      }}
    >
      <label className="block text-[14px]">
        Título del caso
        <input value={titulo} maxLength={200} onChange={(e) => setTitulo(e.target.value)} className={campo} placeholder="Cobranza a un auspiciador con 60 días de atraso" />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[14px]">
          Ámbito
          <select value={ambito} onChange={(e) => setAmbito(e.target.value as AmbitoCaso)} className={campo}>
            {(Object.keys(NOMBRE_AMBITO) as AmbitoCaso[]).map((a) => (
              <option key={a} value={a}>
                {NOMBRE_AMBITO[a]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[14px]">
          Idea del libro
          <select value={idea} onChange={(e) => setIdea(e.target.value)} className={campo}>
            <option value="">Ninguna en particular</option>
            {ideas.map((x) => (
              <option key={x.id} value={x.id}>
                {x.titulo}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-[14px]">
        Problema
        <textarea rows={2} value={problema} onChange={(e) => setProblema(e.target.value)} className={campo} />
      </label>
      <label className="block text-[14px]">
        Hipótesis
        <textarea rows={2} value={hipotesis} onChange={(e) => setHipotesis(e.target.value)} className={campo} placeholder="Si hago X, espero Y" />
      </label>
      {error && (
        <p role="alert" className="text-[14px] text-red-300">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={!titulo.trim()} className={botonPrincipal}>
          Crear caso
        </button>
        <button type="button" className={boton} onClick={() => setAbierto(false)}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function TarjetaCaso({ caso, ideas, recargar, conLibro = false }: { caso: Caso; ideas?: { id: string; titulo: string }[]; recargar: () => void; conLibro?: boolean }) {
  const [c, setC] = useState(caso);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [quien, setQuien] = useState('');
  const [cuando, setCuando] = useState('');
  const [arcFecha, setArcFecha] = useState(fechaLima(1));
  const [arcHora, setArcHora] = useState('09:00');
  const formulario = useRef<HTMLFormElement>(null);
  const valores = () => {
    const fd = new FormData(formulario.current ?? undefined);
    return Object.fromEntries(CAMPOS_CASO.map(([k]) => [k, String(fd.get(k) ?? '')]));
  };
  useEffect(() => setC(caso), [caso]);
  async function guardar(b: Record<string, unknown>, mensajeOk = 'Guardado.') {
    setError('');
    setOk('');
    try {
      const r = await chronos.editarCaso(c.id, b);
      setC(r.caso);
      setOk(mensajeOk);
      recargar();
    } catch (e) {
      setError(mensaje(e));
    }
  }
  const siguiente: Partial<Record<EstadoCaso, [EstadoCaso, string][]>> = {
    propuesta: [
      ['prueba', 'Poner a prueba'],
      ['descartada', 'Descartar'],
    ],
    prueba: [
      ['verificada', 'Marcar verificada'],
      ['descartada', 'Descartar'],
    ],
    verificada: [['prueba', 'Volver a prueba']],
    descartada: [['propuesta', 'Reabrir']],
  };
  return (
    <details className="rounded-xl border border-white/10 bg-bg p-3">
      <summary className="cursor-pointer list-none">
        <span className={`mr-2 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${COLOR_ESTADO_CASO[c.estado]}`}>{NOMBRE_ESTADO_CASO[c.estado]}</span>
        <span className="font-semibold">{c.titulo}</span>
        <span className="block text-[13px] text-muted">
          {NOMBRE_AMBITO[c.ambito]}
          {conLibro && c.libro_titulo ? ` · ${c.libro_titulo}` : ''}
          {c.idea_id && ideas?.find((x) => x.id === c.idea_id) ? ` · ${ideas.find((x) => x.id === c.idea_id)!.titulo}` : ''}
        </span>
      </summary>
      <form
        ref={formulario}
        className="mt-3 space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          void guardar(valores());
        }}
      >
        {CAMPOS_CASO.map(([k, nombre, ayuda]) => (
          <label key={k} className="block text-[14px]">
            {nombre}
            <textarea name={k} rows={2} defaultValue={(c[k] as string | null) ?? ''} placeholder={ayuda} className={campo} />
          </label>
        ))}
        <button type="submit" className={boton}>
          Guardar cambios
        </button>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        {(siguiente[c.estado] ?? []).map(([e, t]) => (
          <button
            key={e}
            type="button"
            className={e === 'verificada' ? botonPrincipal : boton}
            onClick={() => void guardar({ ...valores(), estado: e }, `Estado: ${NOMBRE_ESTADO_CASO[e]}.`)}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="mt-4">
        <p className="font-semibold">Entrevistas</p>
        <ul className="mt-1 space-y-1 text-[14px]">
          {c.entrevistas.map((x) => (
            <li key={x.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                aria-label={`Entrevista con ${x.quien} realizada`}
                className="h-5 w-5 accent-[var(--color-accent)]"
                checked={x.hecha}
                onChange={(e) =>
                  void guardar({
                    entrevistas: c.entrevistas.map((y) => (y.id === x.id ? { ...y, hecha: e.target.checked } : y)),
                  })
                }
              />
              <span>
                {x.quien}
                {x.fecha ? ` · ${x.fecha}` : ''} {x.hecha ? <span className="text-accent">(realizada)</span> : <span className="text-muted">(prevista)</span>}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <input aria-label="Con quién" value={quien} onChange={(e) => setQuien(e.target.value)} className={campo} placeholder="Con quién" />
          <input aria-label="Fecha de la entrevista" type="date" value={cuando} onChange={(e) => setCuando(e.target.value)} className={campo} />
          <button
            type="button"
            className={`${boton} mt-1 shrink-0`}
            disabled={!quien.trim()}
            onClick={() => {
              void guardar({
                entrevistas: [
                  ...c.entrevistas,
                  {
                    id: uid().slice(0, 12),
                    quien,
                    fecha: cuando || null,
                    hecha: false,
                    nota: null,
                  },
                ],
              });
              setQuien('');
              setCuando('');
            }}
          >
            Añadir
          </button>
        </div>
      </div>
      <div className="mt-4 rounded-lg border border-white/10 p-2">
        <p className="text-[14px] font-semibold">Recordatorio en ARC</p>
        {c.aviso_id && <p className="text-[13px] text-accent">✓ Ya tiene un pendiente en ARC.</p>}
        <div className="mt-1 grid grid-cols-2 gap-2">
          <input aria-label="Fecha del recordatorio" type="date" value={arcFecha} min={fechaLima()} onChange={(e) => setArcFecha(e.target.value)} className={campo} />
          <input aria-label="Hora del recordatorio" type="time" value={arcHora} onChange={(e) => setArcHora(e.target.value)} className={campo} />
        </div>
        <button
          type="button"
          className={`${boton} mt-2`}
          onClick={() =>
            void chronos
              .casoArc(c.id, { fecha: arcFecha, hora: arcHora })
              .then(() => (setOk('Listo: el siguiente paso quedó en ARC.'), recargar()))
              .catch((e) => setError(mensaje(e)))
          }
        >
          Enviar siguiente paso a ARC
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[14px] text-red-300">
          {error}
        </p>
      )}
      {ok && (
        <p role="status" className="mt-2 text-[14px] text-accent">
          {ok}
        </p>
      )}
    </details>
  );
}

function Casos() {
  const [casos, setCasos] = useState<Caso[] | null>(null);
  const [error, setError] = useState('');
  const cargar = useCallback(() => {
    chronos
      .casos()
      .then((r) => setCasos(r.casos))
      .catch((e) => setError(mensaje(e)));
  }, []);
  useEffect(cargar, [cargar]);
  if (error)
    return (
      <p role="alert" className="mt-4 text-red-300">
        {error}
      </p>
    );
  if (!casos)
    return (
      <p role="status" className="mt-8 text-center text-muted">
        Cargando casos…
      </p>
    );
  return (
    <section className="mt-4" aria-labelledby="t-casos">
      <h2 id="t-casos" className="font-display text-[22px] font-semibold">
        Laboratorio de casos
      </h2>
      <p className="mt-1 text-[14px] text-muted">Crea un caso desde la ficha de un libro. Aquí ves todos, de la propuesta a la verificación.</p>
      {!casos.length && <p className="mt-4 text-[15px] text-muted">Todavía no tienes casos.</p>}
      {(['prueba', 'propuesta', 'verificada', 'descartada'] as EstadoCaso[]).map((e) => {
        const lista = casos.filter((c) => c.estado === e);
        return lista.length ? (
          <div key={e} className="mt-4">
            <h3 className="font-semibold">
              {NOMBRE_ESTADO_CASO[e]} ({lista.length})
            </h3>
            <ul className="mt-2 space-y-2">
              {lista.map((c) => (
                <li key={c.id}>
                  <TarjetaCaso caso={c} recargar={cargar} conLibro />
                </li>
              ))}
            </ul>
          </div>
        ) : null;
      })}
    </section>
  );
}

function Diario({ ficha }: { ficha: Ficha }) {
  if (!ficha.sesiones.length) return null;
  return (
    <Capa titulo={`Diario de lectura (${ficha.sesiones.length})`}>
      <ol className="space-y-2">
        {ficha.sesiones.map((s) => (
          <li key={s.id} className="text-[14px]">
            <span className="text-muted">{fechaHora.format(new Date(s.creado))}</span> ·{' '}
            {s.hasta === 0 && s.desde === 0 ? `Empezaste la lectura ${s.ronda}` : s.hasta < s.desde ? `Corregiste a la página ${s.hasta}` : `Páginas ${s.desde} → ${s.hasta}`}
            {s.ronda > 1 && s.hasta > 0 ? ` (lectura ${s.ronda})` : ''}
            {s.minutos ? ` · ${s.minutos} min` : ''}
            {s.nota && <p className="text-[14px]">{s.nota}</p>}
          </li>
        ))}
      </ol>
    </Capa>
  );
}

function Ajustes({ ficha, colecciones, recargar }: { ficha: Ficha; colecciones: EstadoChronos['colecciones']; recargar: () => void }) {
  const { go } = useRouter();
  const l = ficha.libro;
  const [aviso, setAviso] = useState('');
  const [total, setTotal] = useState(l.paginas_total ? String(l.paginas_total) : '');
  const [area, setArea] = useState<string>(l.area ?? '');
  const cambiar = async (b: Record<string, unknown>, ok: string) => {
    try {
      await chronos.editar(l.id, b);
      setAviso(ok);
      recargar();
    } catch (e) {
      setAviso(mensaje(e));
    }
  };
  return (
    <Capa titulo="Datos del libro">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="a-total" className="text-[14px] font-semibold">
            Total de páginas
          </label>
          <input
            id="a-total"
            inputMode="numeric"
            value={total}
            onChange={(e) => setTotal(e.target.value)}
            onBlur={() => total !== String(l.paginas_total ?? '') && void cambiar({ paginas_total: total || null }, 'Total actualizado.')}
            className={campo}
          />
        </div>
        <div>
          <label htmlFor="a-area" className="text-[14px] font-semibold">
            Área
          </label>
          <select
            id="a-area"
            value={area}
            onChange={(e) => {
              setArea(e.target.value);
              void cambiar({ area: e.target.value || null }, 'Área actualizada.');
            }}
            className={campo}
          >
            <option value="">Sin área</option>
            {AREAS.map((a) => (
              <option key={a} value={a}>
                {NOMBRE_AREA[a]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="mt-3 text-[14px] font-semibold">Estado</p>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {(['pausa', 'abandonado', 'leyendo'] as const)
          .filter((s) => s !== l.estado)
          .map((s) => (
            <button
              key={s}
              type="button"
              className="min-h-9 rounded-full border border-white/15 px-3 text-[13px]"
              onClick={() => void cambiar({ estado: s }, `Marcado: ${NOMBRE_ESTADO[s]}.`)}
            >
              {s === 'leyendo' ? 'Retomar' : NOMBRE_ESTADO[s]}
            </button>
          ))}
      </div>
      {colecciones.length > 0 && (
        <fieldset className="mt-3">
          <legend className="text-[14px] font-semibold">Colecciones</legend>
          {colecciones.map((c) => (
            <label key={c.id} className="flex min-h-11 items-center gap-2 text-[15px]">
              <input
                type="checkbox"
                className="h-5 w-5 accent-[var(--color-accent)]"
                checked={l.colecciones.includes(c.id)}
                onChange={(e) =>
                  void cambiar(
                    {
                      colecciones: e.target.checked ? [...l.colecciones, c.id] : l.colecciones.filter((x) => x !== c.id),
                    },
                    'Colecciones actualizadas.',
                  )
                }
              />
              {c.nombre}
            </label>
          ))}
        </fieldset>
      )}
      <label className={`${boton} mt-3 flex cursor-pointer items-center justify-center`}>
        {l.tiene_portada ? 'Cambiar portada' : 'Poner portada'}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file)
              reducirImagen(file).then(
                (uri) => cambiar({ portada: uri }, 'Portada actualizada.'),
                () => setAviso('No pude leer esa imagen.'),
              );
          }}
        />
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className={boton}
          onClick={() => void cambiar({ archivar: !l.archivado }, l.archivado ? 'Vuelve a tu estante.' : 'Archivado. Lo ves con «Ver archivados».')}
        >
          {l.archivado ? 'Desarchivar' : 'Archivar'}
        </button>
        <button
          type="button"
          className={`${boton} text-red-300`}
          onClick={() => {
            if (!confirm(`¿Enviar «${l.titulo}» a la papelera? Puedes recuperarlo desde Datos → Papelera.`)) return;
            void chronos.editar(l.id, { borrar: true }).then(
              () => go(`${BASE_CHRONOS}?ver=biblioteca`),
              (e) => setAviso(mensaje(e)),
            );
          }}
        >
          Enviar a la papelera
        </button>
      </div>
      <Aviso texto={aviso} />
    </Capa>
  );
}
