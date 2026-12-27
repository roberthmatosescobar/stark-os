// EXPO · tu marca personal. Metas de tu red, calendario editorial con borradores en tu voz (que publicas tú),
// camino a speaker y resultados de lo que publicas.
import { useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { Link } from '../lib/router';
import type { Idea } from '../lib/ideas';
import {
  ESTADOS_CHARLA,
  ESTADOS_EVENTO,
  ESTADOS_PIEZA,
  TIPOS,
  TIPOS_EVENTO,
  fechaCorta,
  nf,
  type Charla,
  type EstadoCharla,
  type EstadoEvento,
  type EstadoExpo,
  type Evento,
  type Meta,
  type Pieza,
  type TipoEvento,
  type TipoPieza,
} from '../lib/expo';
import { Seccion, boton, botonFuerte, campo, tarjeta, type Hacer } from '../components/expo-ui';
import {
  Convocatorias,
  DictadosCharla,
  Escalera,
  ExtrasPieza,
  Ficha,
  Historias,
  IndiceVista,
  Oportunidades,
  PerfilVista,
  Pilares,
  RedVista,
  RevisionPieza,
  Rutina,
  SelectorPilar,
  SemanaResumen,
  TrasPublicar,
  VersionesCharla,
} from './ExpoMarca';

const VISTAS = [
  { id: 'semana', nombre: 'Semana' },
  { id: 'contenido', nombre: 'Contenido' },
  { id: 'red', nombre: 'Red' },
  { id: 'escenario', nombre: 'Escenario' },
  { id: 'indice', nombre: 'Índice' },
  { id: 'perfil', nombre: 'Perfil' },
  { id: 'resultados', nombre: 'Resultados' },
] as const;
type Vista = (typeof VISTAS)[number]['id'];
const ANTIGUAS: Record<string, Vista> = { metas: 'semana', calendario: 'contenido' };

export function Expo() {
  const [datos, setDatos] = useState<EstadoExpo | null>(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [vista, setVista] = useState<Vista>(() => {
    const v = new URLSearchParams(window.location.search).get('vista') ?? '';
    return (VISTAS.find((x) => x.id === v)?.id ?? ANTIGUAS[v] ?? 'semana') as Vista;
  });

  useEffect(() => {
    api
      .get<EstadoExpo>('/api/private/expo')
      .then(setDatos)
      .catch((e) => setError(e instanceof ApiError && e.status === 401 ? 'sin_sesion' : e instanceof ApiError ? e.message : 'No se pudo cargar EXPO.'));
  }, []);

  const hacer: Hacer = async (fn, ok = '') => {
    setOcupado(true);
    setAviso('');
    try {
      setDatos(await fn());
      if (ok) setAviso(ok);
      return true;
    } catch (e) {
      setAviso(e instanceof ApiError ? e.message : 'No se pudo guardar.');
      return false;
    } finally {
      setOcupado(false);
    }
  };
  const cambiarVista = (v: Vista) => {
    setVista(v);
    setAviso('');
    window.history.replaceState(null, '', `?vista=${v}`);
  };

  return (
    <>
      <header className="pb-2 pt-6">
        <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Mostrar · EXPO</p>
        <h1 className="font-display text-[30px] font-bold leading-tight">Tu marca personal</h1>
        <p className="mt-1 text-[15px] text-muted">Tu meta 3 del día: tu red, lo que publicas y tu camino a speaker. JARVIS redacta en tu voz; publicas tú.</p>
        <div className="mt-2 flex flex-wrap gap-x-5">
          <Link to="/explorar/ideas" className="inline-flex min-h-11 items-center text-[15px] font-semibold text-accent">
            Banco de ideas →
          </Link>
          <Link to="/mostrar/laboratorio" className="inline-flex min-h-11 items-center text-[15px] font-semibold text-accent">
            Laboratorio de casos →
          </Link>
          <Link to="/mostrar/radar" className="inline-flex min-h-11 items-center text-[15px] font-semibold text-accent">
            Radar de preguntas →
          </Link>
          <Link to="/mostrar/simulador" className="inline-flex min-h-11 items-center text-[15px] font-semibold text-accent">
            Simulador de preguntas →
          </Link>
          <Link to="/mostrar/mapa" className="inline-flex min-h-11 items-center text-[15px] font-semibold text-accent">
            Mapa de autoridad →
          </Link>
          <Link to="/mostrar/escalera" className="inline-flex min-h-11 items-center text-[15px] font-semibold text-accent">
            Escalera de la IA →
          </Link>
        </div>
      </header>

      {error === 'sin_sesion' && (
        <p className="mt-3 rounded-2xl border border-white/10 bg-surface p-4 text-[15px]">
          EXPO es privado.{' '}
          <Link to="/perfil" className="text-accent underline">
            Entra con tu passkey
          </Link>
          .
        </p>
      )}
      {error && error !== 'sin_sesion' && <p className="mt-3 rounded-2xl border border-red-400/30 bg-surface p-4 text-[15px]">{error}</p>}
      {!datos && !error && (
        <p role="status" className="mt-8 text-center text-[15px] text-muted">
          Cargando…
        </p>
      )}

      {datos && (
        <>
          <nav aria-label="Vistas de EXPO" className="sticky top-[var(--alto-cabecera,calc(var(--safe-top)+64px))] z-10 -mx-4 mt-3 bg-bg/90 px-4 py-2 backdrop-blur">
            <div role="tablist" className="flex gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-surface p-1 [scrollbar-width:none]">
              {VISTAS.map((v) => (
                <button
                  key={v.id}
                  role="tab"
                  type="button"
                  aria-selected={vista === v.id}
                  onClick={() => cambiarVista(v.id)}
                  ref={(el) => {
                    if (vista === v.id && el) el.parentElement?.scrollTo({ left: el.offsetLeft - 8, behavior: 'smooth' });
                  }}
                  className={`min-h-11 shrink-0 rounded-xl px-3 text-[13px] font-semibold ${vista === v.id ? 'bg-accent text-bg' : 'text-ink/85 hover:bg-white/5'}`}
                >
                  {v.nombre}
                </button>
              ))}
            </div>
          </nav>
          {aviso && (
            <p role="status" className="mt-3 rounded-xl border border-white/10 bg-surface px-4 py-3 text-[15px]">
              {aviso}
            </p>
          )}
          {vista === 'semana' && (
            <>
              <SemanaResumen datos={datos} />
              <Rutina datos={datos} hacer={hacer} ocupado={ocupado} />
              <Metas datos={datos} hacer={hacer} ocupado={ocupado} />
            </>
          )}
          {vista === 'contenido' && (
            <>
              <Calendario datos={datos} hacer={hacer} ocupado={ocupado} />
              <Historias datos={datos} hacer={hacer} ocupado={ocupado} />
              <Pilares datos={datos} hacer={hacer} ocupado={ocupado} />
            </>
          )}
          {vista === 'red' && <RedVista datos={datos} hacer={hacer} ocupado={ocupado} />}
          {vista === 'escenario' && <Escenario datos={datos} hacer={hacer} ocupado={ocupado} />}
          {vista === 'indice' && <IndiceVista datos={datos} hacer={hacer} ocupado={ocupado} />}
          {vista === 'perfil' && <PerfilVista datos={datos} hacer={hacer} ocupado={ocupado} />}
          {vista === 'resultados' && (
            <>
              <ResultadosVista datos={datos} hacer={hacer} ocupado={ocupado} />
              <Oportunidades datos={datos} hacer={hacer} ocupado={ocupado} />
            </>
          )}
        </>
      )}
    </>
  );
}

// ── Metas ────────────────────────────────────────────────────────────────────────────────────────────────────────
const ESTADO_META: Record<Meta['estado'], { texto: string; color: string }> = {
  sin_datos: { texto: 'Registra tu número actual', color: 'text-muted' },
  sin_ritmo: { texto: 'Registra otra vez en unos días para medir tu ritmo', color: 'text-muted' },
  a_tiempo: { texto: 'Vas a tiempo', color: 'text-emerald-300' },
  atrasada: { texto: 'Vas atrasado', color: 'text-amber-300' },
  cumplida: { texto: 'Cumplida', color: 'text-accent' },
};

function Metas({ datos, hacer, ocupado }: { datos: EstadoExpo; hacer: Hacer; ocupado: boolean }) {
  const [valor, setValor] = useState('');
  const actual = datos.metas.find((m) => m.actual != null)?.actual ?? null;
  return (
    <>
      <Seccion titulo="Contactos de LinkedIn">
        <form
          className={tarjeta}
          onSubmit={async (e) => {
            e.preventDefault();
            if (await hacer(() => api.post('/api/private/expo/registro', { metrica: 'contactos', valor: Number(valor) }), 'Avance guardado.')) setValor('');
          }}
        >
          <label className="block text-[15px]">
            ¿Cuántos contactos tienes hoy?
            <input className={campo} inputMode="numeric" pattern="[0-9]*" value={valor} onChange={(e) => setValor(e.target.value.replace(/\D/g, ''))} placeholder={actual != null ? nf.format(actual) : 'Ej. 850'} />
          </label>
          <p className="mt-1 text-[13px] text-muted">Míralo en tu perfil de LinkedIn (Red → Contactos). Con dos registros separados por unos días, EXPO calcula tu ritmo real.</p>
          <button type="submit" className={`${botonFuerte} mt-3`} disabled={ocupado || !valor}>
            Guardar avance
          </button>
        </form>
      </Seccion>
      <Seccion titulo="Tus metas">
        <NuevaMeta hacer={hacer} ocupado={ocupado} />
        {datos.metas.length === 0 && <p className={`${tarjeta} text-[15px] text-muted`}>Aún no tienes metas: agrega la primera arriba.</p>}
        <div className="space-y-2.5">
          {datos.metas.map((m) => {
            const pct = m.actual != null ? Math.min(100, Math.round((m.actual / m.objetivo) * 100)) : 0;
            return (
              <article key={m.id} className={tarjeta}>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-display text-[20px] font-semibold">{nf.format(m.objetivo)} contactos</h3>
                  <span className="text-[14px] text-muted">al {fechaCorta(m.fecha)}</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Avance hacia ${m.objetivo}`}>
                  <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <p className={`text-[14px] font-semibold ${ESTADO_META[m.estado].color}`}>{ESTADO_META[m.estado].texto}</p>
                  <button type="button" className="text-[13px] text-muted underline" onClick={() => hacer(() => api.del(`/api/private/expo/meta/${m.id}`), 'Meta quitada.')}>
                    Quitar
                  </button>
                </div>
                {m.actual != null && (
                  <p className="mt-1 text-[14px] text-muted">
                    Tienes {nf.format(m.actual)} ({pct} %). Te faltan {nf.format(m.falta ?? 0)} en {m.dias} días: unos {nf.format(m.por_semana ?? 0)} por semana
                    {m.ritmo_semanal != null ? `; tu ritmo real es de ${nf.format(m.ritmo_semanal)} por semana` : ''}.
                  </p>
                )}
              </article>
            );
          })}
        </div>
      </Seccion>
      {datos.registros.length > 0 && (
        <Seccion titulo="Tus registros">
          <ul className={`${tarjeta} divide-y divide-white/5 text-[15px]`}>
            {datos.registros.slice(0, 10).map((r, i) => (
              <li key={i} className="flex justify-between py-2">
                <span>{fechaCorta(r.fecha)}</span>
                <span className="font-semibold">{nf.format(r.valor)}</span>
              </li>
            ))}
          </ul>
        </Seccion>
      )}
    </>
  );
}

function NuevaMeta({ hacer, ocupado }: { hacer: Hacer; ocupado: boolean }) {
  const [abierta, setAbierta] = useState(false);
  const [objetivo, setObjetivo] = useState('');
  const [fecha, setFecha] = useState('');
  if (!abierta)
    return (
      <button type="button" className="mb-2.5 text-[14px] font-semibold text-accent" onClick={() => setAbierta(true)}>
        + Nueva meta de contactos
      </button>
    );
  return (
    <form
      className={`${tarjeta} mb-2.5 grid grid-cols-2 gap-2`}
      onSubmit={async (e) => {
        e.preventDefault();
        if (await hacer(() => api.post('/api/private/expo/meta', { metrica: 'contactos', objetivo: Number(objetivo), fecha }), 'Meta agregada.')) {
          setObjetivo('');
          setFecha('');
          setAbierta(false);
        }
      }}
    >
      <label className="block text-[14px]">
        Contactos
        <input className={campo} inputMode="numeric" value={objetivo} onChange={(e) => setObjetivo(e.target.value.replace(/\D/g, ''))} placeholder="Ej. 1200" />
      </label>
      <label className="block text-[14px]">
        Para el
        <input type="date" className={campo} value={fecha} onChange={(e) => setFecha(e.target.value)} />
      </label>
      <button type="submit" className={`${botonFuerte} col-span-2`} disabled={ocupado || !objetivo || !fecha}>
        Agregar meta
      </button>
    </form>
  );
}

// ── Calendario editorial ─────────────────────────────────────────────────────────────────────────────────────────
function Calendario({ datos, hacer, ocupado }: { datos: EstadoExpo; hacer: Hacer; ocupado: boolean }) {
  const [nueva, setNueva] = useState(false);
  const [verPasadas, setVerPasadas] = useState(false);
  const proximas = datos.piezas.filter((p) => p.estado !== 'publicado' && p.estado !== 'descartado');
  const vencidas = proximas.filter((p) => p.fecha < datos.hoy);
  const enCurso = proximas.filter((p) => p.fecha >= datos.hoy);
  const hechas = datos.piezas.filter((p) => p.estado === 'publicado' || p.estado === 'descartado').reverse();
  return (
    <>
      <Seccion
        titulo="Lo que viene"
        extra={
          <button type="button" className="text-[14px] font-semibold text-accent" onClick={() => setNueva((v) => !v)}>
            {nueva ? 'Cerrar' : '+ Nueva pieza'}
          </button>
        }
      >
        {nueva && <NuevaPieza datos={datos} hacer={hacer} ocupado={ocupado} cerrar={() => setNueva(false)} />}
        <p className="mb-2.5 text-[14px] text-muted">Dos piezas por semana: el lunes «La señal de la semana» (una sola señal de IA traducida en una decisión para la gerencia peruana) y el jueves «Criterio» desde tu banco de historias. Además, el «Libro del mes» (primer lunes) y tu newsletter (último martes). Publica de martes a jueves entre las 8 y las 11 si puedes.</p>
        {vencidas.length > 0 && <p className="mb-2 text-[14px] font-semibold text-amber-300">Pendientes de fechas pasadas: {vencidas.length}</p>}
        <div className="space-y-2.5">
          {[...vencidas, ...enCurso].slice(0, 14).map((p) => (
            <TarjetaPieza key={p.id} pieza={p} datos={datos} hacer={hacer} ocupado={ocupado} />
          ))}
        </div>
      </Seccion>
      {hechas.length > 0 && (
        <Seccion
          titulo="Publicadas y descartadas"
          extra={
            <button type="button" className="text-[14px] font-semibold text-accent" onClick={() => setVerPasadas((v) => !v)}>
              {verPasadas ? 'Ocultar' : `Ver (${hechas.length})`}
            </button>
          }
        >
          {verPasadas && (
            <div className="space-y-2.5">
              {hechas.slice(0, 30).map((p) => (
                <TarjetaPieza key={p.id} pieza={p} datos={datos} hacer={hacer} ocupado={ocupado} />
              ))}
            </div>
          )}
        </Seccion>
      )}
    </>
  );
}

function NuevaPieza({ datos, hacer, ocupado, cerrar }: { datos: EstadoExpo; hacer: Hacer; ocupado: boolean; cerrar: () => void }) {
  const [tipo, setTipo] = useState<TipoPieza>('post');
  const [titulo, setTitulo] = useState('');
  const [fecha, setFecha] = useState(datos.hoy);
  const [origen, setOrigen] = useState('');
  const [pilar, setPilar] = useState('');
  const [ideas, setIdeas] = useState<Idea[]>([]);
  useEffect(() => {
    api
      .get<{ ideas: Idea[] }>('/api/private/ideas')
      .then((r) => setIdeas(r.ideas.filter((i) => i.estado !== 'publicada' && i.estado !== 'usada')))
      .catch(() => setIdeas([]));
  }, []);
  const [oTipo, oId] = origen.split(':');
  return (
    <form
      className={`${tarjeta} mb-3`}
      onSubmit={async (e) => {
        e.preventDefault();
        const idea = oTipo === 'idea' ? ideas.find((i) => String(i.id) === oId) : null;
        const libro = oTipo === 'libro' ? datos.libros.find((l) => l.id === oId) : null;
        const historia = oTipo === 'historia' ? datos.historias.find((h) => String(h.id) === oId) : null;
        const ok = await hacer(
          () =>
            api.post('/api/private/expo/pieza', {
              tipo,
              titulo: titulo || idea?.titulo || historia?.titulo || (libro ? `${libro.titulo}` : ''),
              fecha,
              origen_tipo: oTipo || null,
              origen_id: oId || null,
              pilar: pilar || historia?.pilar || null,
            }),
          'Pieza agregada al calendario.',
        );
        if (ok) cerrar();
      }}
    >
      <label className="block text-[15px]">
        Tipo
        <select className={campo} value={tipo} onChange={(e) => setTipo(e.target.value as TipoPieza)}>
          {(Object.keys(TIPOS) as TipoPieza[])
            .filter((k) => k !== 'semana_ia' && k !== 'criterio' && k !== 'newsletter')
            .map((k) => (
              <option key={k} value={k}>
                {TIPOS[k]}
              </option>
            ))}
        </select>
      </label>
      <label className="mt-3 block text-[15px]">
        Nace de (opcional)
        <select className={campo} value={origen} onChange={(e) => setOrigen(e.target.value)}>
          <option value="">Solo mi comentario</option>
          {ideas.length > 0 && (
            <optgroup label="Mis ideas">
              {ideas.slice(0, 40).map((i) => (
                <option key={i.id} value={`idea:${i.id}`}>
                  {i.titulo.slice(0, 70)}
                </option>
              ))}
            </optgroup>
          )}
          {datos.historias.length > 0 && (
            <optgroup label="Banco de historias">
              {datos.historias.slice(0, 40).map((h) => (
                <option key={h.id} value={`historia:${h.id}`}>
                  {h.usada ? '✓ ' : ''}
                  {h.titulo.slice(0, 70)}
                </option>
              ))}
            </optgroup>
          )}
          {datos.libros.length > 0 && (
            <optgroup label="Chronos">
              {datos.libros.map((l) => (
                <option key={l.id} value={`libro:${l.id}`}>
                  {l.titulo.slice(0, 60)} · {l.autor.slice(0, 30)}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      <label className="mt-3 block text-[15px]">
        Título {oTipo ? '(opcional)' : ''}
        <input className={campo} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="De qué trata" />
      </label>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="block text-[15px]">
          Fecha
          <input type="date" className={campo} value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </label>
        <SelectorPilar pilares={datos.pilares} valor={pilar} cambiar={setPilar} />
      </div>
      <button type="submit" className={`${botonFuerte} mt-3`} disabled={ocupado || (!titulo && !oTipo)}>
        Agregar
      </button>
    </form>
  );
}

function TarjetaPieza({ pieza, datos, hacer, ocupado }: { pieza: Pieza; datos: EstadoExpo; hacer: Hacer; ocupado: boolean }) {
  const [abierta, setAbierta] = useState(false);
  const [nota, setNota] = useState(pieza.nota);
  const [borrador, setBorrador] = useState(pieza.borrador ?? '');
  const [enlace, setEnlace] = useState(pieza.enlace ?? '');
  const [libro, setLibro] = useState(pieza.origen_tipo === 'libro' ? (pieza.origen_id ?? '') : '');
  const [copiado, setCopiado] = useState(false);
  useEffect(() => setBorrador(pieza.borrador ?? ''), [pieza.borrador]);
  const url = `/api/private/expo/pieza/${pieza.id}`;
  const cambiar = (c: Record<string, unknown>, ok?: string) => hacer(() => api.request(url, 'PATCH', c), ok);
  const redactar = async () => {
    const cambios: Record<string, unknown> = {};
    if (nota !== pieza.nota) cambios.nota = nota;
    if (pieza.tipo === 'libro_mes' && libro && libro !== pieza.origen_id) Object.assign(cambios, { origen_tipo: 'libro', origen_id: libro });
    if (Object.keys(cambios).length) await api.request(url, 'PATCH', cambios).catch(() => undefined);
    await hacer(() => api.post(`${url}/borrador`), 'Borrador listo: revísalo, ajústalo y publícalo tú en LinkedIn.');
  };
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(borrador);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      setCopiado(false);
    }
  };
  const vencida = pieza.fecha < datos.hoy && pieza.estado !== 'publicado' && pieza.estado !== 'descartado';
  return (
    <article className={`${tarjeta} ${vencida ? 'border-amber-300/30' : ''}`}>
      <button type="button" className="block w-full text-left" aria-expanded={abierta} onClick={() => setAbierta((v) => !v)}>
        <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.12em]">
          <span className="text-accent">{TIPOS[pieza.tipo]}</span>
          <span className="text-muted">· {fechaCorta(pieza.fecha)}</span>
          <span className={pieza.estado === 'publicado' ? 'text-emerald-300' : 'text-muted'}>· {ESTADOS_PIEZA[pieza.estado]}</span>
        </div>
        <h3 className="mt-1 font-display text-[18px] font-semibold leading-snug">{pieza.titulo}</h3>
      </button>
      {abierta && (
        <div className="mt-3">
          {pieza.tipo === 'libro_mes' && (
            <label className="block text-[15px]">
              Libro de Chronos
              <select className={campo} value={libro} onChange={(e) => setLibro(e.target.value)}>
                <option value="">El que estás leyendo (automático)</option>
                {datos.libros.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.titulo.slice(0, 60)} · {l.autor.slice(0, 30)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <ExtrasPieza pieza={pieza} datos={datos} hacer={hacer} ocupado={ocupado} />
          <label className="mt-3 block text-[15px]">
            Tu comentario (el corazón del post)
            <textarea className={`${campo} min-h-24`} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Qué opinas tú, qué viste en tu trabajo, a quién le sirve" />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={botonFuerte} disabled={ocupado} onClick={redactar}>
              {pieza.borrador ? 'Rehacer borrador' : 'Redactar con JARVIS'}
            </button>
            {pieza.tipo === 'semana_ia' && pieza.borrador && (
              <button type="button" className={boton} disabled={ocupado} onClick={() => hacer(() => api.post(`${url}/borrador`, { otra: true }), 'Borrador con otra señal de la semana.')}>
                Otra señal
              </button>
            )}
            {nota !== pieza.nota && (
              <button type="button" className={boton} disabled={ocupado} onClick={() => cambiar({ nota }, 'Comentario guardado.')}>
                Guardar comentario
              </button>
            )}
          </div>
          {(pieza.borrador || borrador) && (
            <>
              <label className="mt-4 block text-[15px]">
                Borrador
                <textarea className={`${campo} min-h-64 text-[15px] leading-relaxed`} value={borrador} onChange={(e) => setBorrador(e.target.value)} />
              </label>
              <p className="mt-1 text-[13px] text-muted">{borrador.trim().split(/\s+/).filter(Boolean).length} palabras</p>
              <RevisionPieza pieza={pieza} hacer={hacer} ocupado={ocupado} />
              <div className="mt-2 flex flex-wrap gap-2">
                {borrador !== (pieza.borrador ?? '') && (
                  <button type="button" className={boton} disabled={ocupado} onClick={() => cambiar({ borrador }, 'Borrador guardado.')}>
                    Guardar cambios
                  </button>
                )}
                <button type="button" className={boton} onClick={copiar}>
                  {copiado ? 'Copiado ✓' : 'Copiar'}
                </button>
                <a className={`${boton} inline-flex items-center`} href="https://www.linkedin.com/feed/" target="_blank" rel="noreferrer">
                  Abrir LinkedIn
                </a>
                {pieza.estado !== 'listo' && pieza.estado !== 'publicado' && (
                  <button type="button" className={boton} disabled={ocupado} onClick={() => cambiar({ estado: 'listo', borrador }, 'Marcado como listo para publicar.')}>
                    Listo para publicar
                  </button>
                )}
              </div>
            </>
          )}
          {pieza.estado !== 'publicado' ? (
            <div className="mt-4 border-t border-white/10 pt-3">
              <label className="block text-[15px]">
                Enlace de la publicación (cuando ya esté en LinkedIn)
                <input className={campo} value={enlace} onChange={(e) => setEnlace(e.target.value)} placeholder="https://www.linkedin.com/posts/…" />
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={botonFuerte} disabled={ocupado} onClick={() => cambiar({ estado: 'publicado', enlace: enlace || null, borrador }, 'Marcado como publicado. En unos días anota sus resultados.')}>
                  Ya lo publiqué
                </button>
                <button type="button" className={boton} disabled={ocupado} onClick={() => cambiar({ estado: 'descartado' }, 'Pieza descartada.')}>
                  Descartar
                </button>
                {pieza.tipo !== 'semana_ia' && pieza.tipo !== 'libro_mes' && pieza.tipo !== 'criterio' && pieza.tipo !== 'newsletter' && (
                  <button type="button" className={boton} disabled={ocupado} onClick={() => hacer(() => api.del(url), 'Pieza borrada.')}>
                    Borrar
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-3 text-[14px] text-muted">
              {pieza.enlace && (
                <a className="text-accent underline" href={pieza.enlace} target="_blank" rel="noreferrer">
                  Ver publicación
                </a>
              )}{' '}
              {pieza.medido ? 'Con resultados anotados.' : 'Anota sus resultados en la pestaña Resultados.'}
              <TrasPublicar pieza={pieza} datos={datos} />
            </div>
          )}
        </div>
      )}
    </article>
  );
}

// ── Escenario: camino a speaker ──────────────────────────────────────────────────────────────────────────────────
function Escenario({ datos, hacer, ocupado }: { datos: EstadoExpo; hacer: Hacer; ocupado: boolean }) {
  const [nuevaCharla, setNuevaCharla] = useState('');
  return (
    <>
      <Escalera datos={datos} />
      <Seccion titulo="Tus charlas">
        {datos.charlas.length === 0 && <p className={`${tarjeta} mb-2.5 text-[15px] text-muted`}>Agrega tu primera charla abajo.</p>}
        <div className="space-y-2.5">
          {datos.charlas.map((c) => (
            <TarjetaCharla key={c.id} charla={c} datos={datos} hacer={hacer} ocupado={ocupado} />
          ))}
        </div>
        <form
          className="mt-3 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await hacer(() => api.post('/api/private/expo/charla', { titulo: nuevaCharla }), 'Charla agregada.')) setNuevaCharla('');
          }}
        >
          <input className={`${campo} mt-0`} value={nuevaCharla} onChange={(e) => setNuevaCharla(e.target.value)} placeholder="Título de otra charla" aria-label="Título de otra charla" />
          <button type="submit" className={boton} disabled={ocupado || !nuevaCharla.trim()}>
            Agregar
          </button>
        </form>
      </Seccion>
      <Convocatorias datos={datos} hacer={hacer} ocupado={ocupado} />
      <Seccion titulo="Escenarios donde postular">
        <Escenarios datos={datos} hacer={hacer} ocupado={ocupado} />
      </Seccion>
      <Ficha datos={datos} hacer={hacer} ocupado={ocupado} />
    </>
  );
}

function TarjetaCharla({ charla, datos, hacer, ocupado }: { charla: Charla; datos: EstadoExpo; hacer: Hacer; ocupado: boolean }) {
  const [abierta, setAbierta] = useState(false);
  const [f, setF] = useState(charla);
  const [ensayo, setEnsayo] = useState({ minutos: '', nota: '4', aprendizaje: '' });
  useEffect(() => setF(charla), [charla]);
  const ensayos = datos.ensayos.filter((e) => e.charla_id === charla.id);
  const url = `/api/private/expo/charla/${charla.id}`;
  const cambiado = (['titulo', 'objetivo', 'publico', 'duracion', 'estructura', 'guion', 'estado'] as const).some((k) => f[k] !== charla[k]);
  const promedio = ensayos.length ? Math.round(ensayos.reduce((n, e) => n + e.minutos, 0) / ensayos.length) : null;
  return (
    <article className={tarjeta}>
      <button type="button" className="block w-full text-left" aria-expanded={abierta} onClick={() => setAbierta((v) => !v)}>
        <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">
          {ESTADOS_CHARLA[charla.estado]} · {charla.duracion} min · {ensayos.length} ensayo{ensayos.length === 1 ? '' : 's'}
        </p>
        <h3 className="mt-1 font-display text-[20px] font-semibold leading-snug">{charla.titulo}</h3>
      </button>
      {abierta && (
        <div className="mt-3">
          <label className="block text-[15px]">
            Objetivo (qué quieres que el público piense o haga después)
            <textarea className={`${campo} min-h-20`} value={f.objetivo} onChange={(e) => setF({ ...f, objetivo: e.target.value })} />
          </label>
          <div className="mt-3 grid grid-cols-[1fr_7rem] gap-2">
            <label className="block text-[15px]">
              Público
              <input className={campo} value={f.publico} onChange={(e) => setF({ ...f, publico: e.target.value })} />
            </label>
            <label className="block text-[15px]">
              Minutos
              <input className={campo} inputMode="numeric" value={String(f.duracion)} onChange={(e) => setF({ ...f, duracion: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
            </label>
          </div>
          <label className="mt-3 block text-[15px]">
            Etapa
            <select className={campo} value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value as EstadoCharla })}>
              {(Object.keys(ESTADOS_CHARLA) as EstadoCharla[]).map((k) => (
                <option key={k} value={k}>
                  {ESTADOS_CHARLA[k]}
                </option>
              ))}
            </select>
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            {cambiado && (
              <button type="button" className={botonFuerte} disabled={ocupado} onClick={() => hacer(() => api.request(url, 'PATCH', f), 'Charla guardada.')}>
                Guardar
              </button>
            )}
            <button
              type="button"
              className={boton}
              disabled={ocupado}
              onClick={async () => {
                if (cambiado) await api.request(url, 'PATCH', f).catch(() => undefined);
                await hacer(() => api.post(`${url}/estructura`), 'Estructura propuesta: ajústala a tu estilo.');
              }}
            >
              {charla.estructura ? 'Rehacer estructura' : 'Proponer estructura con JARVIS'}
            </button>
          </div>
          {(f.estructura ?? '') !== '' && (
            <label className="mt-4 block text-[15px]">
              Estructura
              <textarea className={`${campo} min-h-56 text-[15px] leading-relaxed`} value={f.estructura ?? ''} onChange={(e) => setF({ ...f, estructura: e.target.value })} />
            </label>
          )}
          <label className="mt-4 block text-[15px]">
            Tu guion (escríbelo con tus palabras)
            <textarea className={`${campo} min-h-56 text-[15px] leading-relaxed`} value={f.guion ?? ''} onChange={(e) => setF({ ...f, guion: e.target.value })} placeholder="Apertura, historias, datos, cierre…" />
          </label>
          {cambiado && (
            <button type="button" className={`${botonFuerte} mt-2`} disabled={ocupado} onClick={() => hacer(() => api.request(url, 'PATCH', f), 'Charla guardada.')}>
              Guardar cambios
            </button>
          )}

          <VersionesCharla charla={charla} hacer={hacer} ocupado={ocupado} />
          <div className="mt-5 border-t border-white/10 pt-3">
            <h4 className="text-[15px] font-semibold">Ensayos</h4>
            <p className="mt-1 text-[14px] text-muted">
              Grábate en el{' '}
              <Link to="/explorar/executive/laboratorio" className="text-accent underline">
                Laboratorio de voz
              </Link>{' '}
              para medir velocidad y pausas, y anota aquí cuánto duró.
              {promedio != null && ` Promedio: ${promedio} min de ${charla.duracion}.`}
            </p>
            <form
              className="mt-2 grid grid-cols-[5.5rem_5.5rem_1fr] gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await hacer(
                  () => api.post('/api/private/expo/ensayo', { charla_id: charla.id, minutos: Number(ensayo.minutos), nota: Number(ensayo.nota), aprendizaje: ensayo.aprendizaje }),
                  'Ensayo anotado.',
                );
                if (ok) setEnsayo({ minutos: '', nota: '4', aprendizaje: '' });
              }}
            >
              <input className={`${campo} mt-0`} inputMode="numeric" aria-label="Minutos" placeholder="Min" value={ensayo.minutos} onChange={(e) => setEnsayo({ ...ensayo, minutos: e.target.value.replace(/\D/g, '') })} />
              <select className={`${campo} mt-0`} aria-label="Cómo te sentiste (1 a 5)" value={ensayo.nota} onChange={(e) => setEnsayo({ ...ensayo, nota: e.target.value })}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}/5
                  </option>
                ))}
              </select>
              <input className={`${campo} mt-0`} aria-label="Qué mejorar" placeholder="Qué mejorar" value={ensayo.aprendizaje} onChange={(e) => setEnsayo({ ...ensayo, aprendizaje: e.target.value })} />
              <button type="submit" className={`${boton} col-span-3`} disabled={ocupado || !ensayo.minutos}>
                Anotar ensayo
              </button>
            </form>
            {ensayos.length > 0 && (
              <ul className="mt-2 divide-y divide-white/5 text-[14px]">
                {ensayos.slice(0, 8).map((e) => (
                  <li key={e.id} className="flex justify-between gap-2 py-2">
                    <span>
                      {fechaCorta(e.fecha)} · {e.minutos} min{e.nota ? ` · ${e.nota}/5` : ''}
                      {e.aprendizaje ? <span className="block text-muted">{e.aprendizaje}</span> : null}
                    </span>
                    <button type="button" className="text-[13px] text-muted underline" onClick={() => hacer(() => api.del(`/api/private/expo/ensayo/${e.id}`))}>
                      Quitar
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <DictadosCharla charla={charla} datos={datos} hacer={hacer} ocupado={ocupado} />
        </div>
      )}
    </article>
  );
}

function Escenarios({ datos, hacer, ocupado }: { datos: EstadoExpo; hacer: Hacer; ocupado: boolean }) {
  const [nuevo, setNuevo] = useState({ organizacion: '', tipo: 'evento' as TipoEvento });
  return (
    <>
      <p className="mb-2.5 text-[14px] text-muted">Gremios, universidades y eventos donde podrías dar tu charla. Avanza cada uno de etapa y anota el próximo paso.</p>
      <div className="space-y-2">
        {datos.eventos.map((e) => (
          <TarjetaEvento key={e.id} evento={e} hacer={hacer} ocupado={ocupado} />
        ))}
      </div>
      <form
        className="mt-3 grid grid-cols-[1fr_8rem] gap-2"
        onSubmit={async (ev) => {
          ev.preventDefault();
          if (await hacer(() => api.post('/api/private/expo/evento', nuevo), 'Escenario agregado.')) setNuevo({ organizacion: '', tipo: 'evento' });
        }}
      >
        <input className={`${campo} mt-0`} aria-label="Organización o evento" placeholder="Organización o evento" value={nuevo.organizacion} onChange={(e) => setNuevo({ ...nuevo, organizacion: e.target.value })} />
        <select className={`${campo} mt-0`} aria-label="Tipo" value={nuevo.tipo} onChange={(e) => setNuevo({ ...nuevo, tipo: e.target.value as TipoEvento })}>
          {(Object.keys(TIPOS_EVENTO) as TipoEvento[]).map((k) => (
            <option key={k} value={k}>
              {TIPOS_EVENTO[k]}
            </option>
          ))}
        </select>
        <button type="submit" className={`${boton} col-span-2`} disabled={ocupado || !nuevo.organizacion.trim()}>
          Agregar escenario
        </button>
      </form>
    </>
  );
}

function TarjetaEvento({ evento, hacer, ocupado }: { evento: Evento; hacer: Hacer; ocupado: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [f, setF] = useState(evento);
  useEffect(() => setF(evento), [evento]);
  const url = `/api/private/expo/evento/${evento.id}`;
  return (
    <article className={tarjeta}>
      <button type="button" className="flex w-full items-center justify-between gap-2 text-left" aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
        <span>
          <span className="block text-[16px] font-semibold">{evento.organizacion}</span>
          <span className="text-[13px] text-muted">
            {TIPOS_EVENTO[evento.tipo]}
            {evento.fecha ? ` · ${fechaCorta(evento.fecha)}` : ''}
          </span>
        </span>
        <span className={`text-[13px] font-semibold ${evento.estado === 'aceptado' || evento.estado === 'dictado' ? 'text-emerald-300' : 'text-accent'}`}>{ESTADOS_EVENTO[evento.estado]}</span>
      </button>
      {abierto && (
        <div className="mt-3">
          <label className="block text-[15px]">
            Etapa
            <select className={campo} value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value as EstadoEvento })}>
              {(Object.keys(ESTADOS_EVENTO) as EstadoEvento[]).map((k) => (
                <option key={k} value={k}>
                  {ESTADOS_EVENTO[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="mt-3 block text-[15px]">
            Contacto
            <input className={campo} value={f.contacto} onChange={(e) => setF({ ...f, contacto: e.target.value })} placeholder="Nombre y cargo de quien organiza" />
          </label>
          <label className="mt-3 block text-[15px]">
            Fecha (evento o próximo paso)
            <input type="date" className={campo} value={f.fecha ?? ''} onChange={(e) => setF({ ...f, fecha: e.target.value || null })} />
          </label>
          <label className="mt-3 block text-[15px]">
            Notas
            <textarea className={`${campo} min-h-20`} value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={botonFuerte} disabled={ocupado} onClick={() => hacer(() => api.request(url, 'PATCH', f), 'Escenario guardado.')}>
              Guardar
            </button>
            <button type="button" className={boton} disabled={ocupado} onClick={() => hacer(() => api.del(url), 'Escenario quitado.')}>
              Quitar
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

// ── Resultados ───────────────────────────────────────────────────────────────────────────────────────────────────
function ResultadosVista({ datos, hacer, ocupado }: { datos: EstadoExpo; hacer: Hacer; ocupado: boolean }) {
  const r = datos.resultados;
  const publicadas = datos.piezas.filter((p) => p.estado === 'publicado').reverse();
  const sinMedir = publicadas.filter((p) => !p.medido);
  return (
    <>
      <Seccion titulo="Resumen">
        <div className="grid grid-cols-2 gap-2.5">
          {[
            ['Publicaciones', nf.format(r.publicaciones)],
            ['Impresiones', nf.format(r.impresiones)],
            ['Interacción', r.interaccion != null ? `${r.interaccion} %` : '—'],
            ['Seguidores ganados', nf.format(r.seguidores)],
            ['Guardados y envíos', nf.format(r.guardados + r.envios)],
            ['Visitas al perfil', nf.format(r.visitas_perfil)],
          ].map(([k, v]) => (
            <div key={k} className={tarjeta}>
              <p className="text-[13px] text-muted">{k}</p>
              <p className="mt-1 font-display text-[24px] font-semibold">{v}</p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[13px] text-muted">
          Interacción = (reacciones + comentarios + compartidos + guardados + envíos) ÷ impresiones. Guardados y envíos pesan más que las reacciones. Solo cuenta lo que anotaste ({r.medidas} de {r.publicaciones} publicaciones).
        </p>
      </Seccion>
      {r.por_tipo.length > 0 && (
        <Seccion titulo="Qué funciona mejor">
          <ul className={`${tarjeta} divide-y divide-white/5 text-[15px]`}>
            {r.por_tipo.map((x) => (
              <li key={x.tipo} className="flex justify-between gap-2 py-2">
                <span>
                  {TIPOS[x.tipo]} <span className="text-muted">({x.publicaciones})</span>
                </span>
                <span className="text-right">
                  {x.impresiones_promedio != null ? `${nf.format(x.impresiones_promedio)} imp.` : ''}
                  {x.interaccion_promedio != null ? ` · ${x.interaccion_promedio} %` : ''}
                </span>
              </li>
            ))}
          </ul>
          {r.mejores.length > 0 && (
            <ol className="mt-2.5 space-y-1.5 text-[15px]">
              {r.mejores.map((m, i) => (
                <li key={m.id} className={tarjeta}>
                  <span className="text-accent">#{i + 1}</span> {m.titulo} <span className="text-muted">· {m.interaccion} % de interacción</span>
                </li>
              ))}
            </ol>
          )}
        </Seccion>
      )}
      <Seccion titulo={sinMedir.length ? `Por anotar (${sinMedir.length})` : 'Tus publicaciones'}>
        <p className="mb-2.5 text-[14px] text-muted">Abre cada publicación en LinkedIn (Ver estadísticas) entre 2 y 7 días después de publicarla y copia aquí sus cifras. Te aviso a los 2 días.</p>
        <div className="space-y-2.5">
          {publicadas.length === 0 && <p className={`${tarjeta} text-[15px] text-muted`}>Cuando marques una pieza como publicada, aparecerá aquí.</p>}
          {[...sinMedir, ...publicadas.filter((p) => p.medido)].slice(0, 30).map((p) => (
            <FormResultado key={p.id} pieza={p} hacer={hacer} ocupado={ocupado} />
          ))}
        </div>
      </Seccion>
    </>
  );
}

const CAMPOS_RES = [
  ['impresiones', 'Impresiones'],
  ['reacciones', 'Reacciones'],
  ['comentarios', 'Comentarios'],
  ['compartidos', 'Compartidos'],
  ['guardados', 'Guardados'],
  ['envios', 'Envíos'],
  ['visitas_perfil', 'Visitas al perfil'],
  ['seguidores', 'Seguidores nuevos'],
] as const;

function FormResultado({ pieza, hacer, ocupado }: { pieza: Pieza; hacer: Hacer; ocupado: boolean }) {
  const [abierto, setAbierto] = useState(!pieza.medido);
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(CAMPOS_RES.map(([k]) => [k, pieza[k] != null ? String(pieza[k]) : ''])));
  return (
    <article className={tarjeta}>
      <button type="button" className="block w-full text-left" aria-expanded={abierto} onClick={() => setAbierto((x) => !x)}>
        <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">
          {TIPOS[pieza.tipo]} · {fechaCorta(pieza.publicado ?? pieza.fecha)}
          {pieza.medido ? ` · ${pieza.impresiones != null ? nf.format(pieza.impresiones) : '—'} imp.` : ' · sin anotar'}
        </p>
        <h3 className="mt-1 text-[16px] font-semibold leading-snug">{pieza.titulo}</h3>
      </button>
      {abierto && (
        <form
          className="mt-3 grid grid-cols-2 gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const cuerpo = Object.fromEntries(CAMPOS_RES.map(([k]) => [k, v[k] === '' ? null : Number(v[k])]));
            if (await hacer(() => api.request(`/api/private/expo/pieza/${pieza.id}/resultado`, 'PUT', cuerpo), 'Resultados guardados.')) setAbierto(false);
          }}
        >
          {CAMPOS_RES.map(([k, nombre]) => (
            <label key={k} className="block text-[14px]">
              {nombre}
              <input className={campo} inputMode="numeric" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value.replace(/\D/g, '') })} />
            </label>
          ))}
          <button type="submit" className={`${botonFuerte} col-span-2`} disabled={ocupado}>
            Guardar resultados
          </button>
        </form>
      )}
      {pieza.enlace && (
        <a className="mt-2 inline-block text-[14px] text-accent underline" href={pieza.enlace} target="_blank" rel="noreferrer">
          Abrir en LinkedIn
        </a>
      )}
    </article>
  );
}


