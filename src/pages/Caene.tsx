import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { Link } from '../lib/router';
import { FlipCard } from '../components/FlipCard';
import { Cargando, ErrorCarga, usePublico } from '../components/EstadoEdicion';
import { armarPrompt, traspasar, type Destino } from '../lib/traspaso';
import type { Articulo } from '../lib/noticias';
import { NormativaIA } from '../components/NormativaIA';

const SECCIONES = [
  {
    id: 'legal',
    nombre: 'Legal',
    descripcion: 'Normas, regulación, Indecopi, SUNAFIL y datos personales.',
  },
  {
    id: 'administrativo',
    nombre: 'Administrativo',
    descripcion: 'Gestión, talento, mypes, educación ejecutiva y eventos.',
  },
  {
    id: 'financiero',
    nombre: 'Financiero',
    descripcion: 'Tributos, SUNAT, BCRP, financiamiento e inversión.',
  },
  {
    id: 'tecnologico',
    nombre: 'Tecnológico',
    descripcion: 'IA aplicada, transformación digital y ciberseguridad.',
  },
  {
    id: 'oportunidades',
    nombre: 'Oportunidades',
    descripcion: 'Convocatorias, fondos, concursos y premios abiertos.',
  },
  { id: 'normativa', nombre: 'Normativa IA', descripcion: 'El marco legal de la inteligencia artificial en Perú, fase por fase.' },
] as const;
type Seccion = (typeof SECCIONES)[number]['id'];
type Area = Exclude<Seccion, 'oportunidades' | 'normativa'>;

const TIPOS = [
  { id: 'aliado', nombre: 'Aliado' },
  { id: 'patrocinador', nombre: 'Patrocinador' },
  { id: 'socio', nombre: 'Socio' },
  { id: 'competidor', nombre: 'Competidor' },
  { id: 'regulador', nombre: 'Regulador' },
  { id: 'otro', nombre: 'Otro' },
];
const nombreTipo = (t: string) => TIPOS.find((x) => x.id === t)?.nombre ?? t;

type RespuestaPublica = {
  edicion: { id: string; generado: string } | null;
  secciones: Record<Seccion, Articulo[]> | null;
};
type Fuente = {
  n: number;
  id: string;
  titulo: string;
  medio: string;
  url: string;
};
type Item = { texto: string; fuentes: number[] };
interface Informe {
  semana: string;
  actual: boolean;
  creado: string;
  motor: 'gemini' | 'esencial';
  resumen: string;
  hallazgos: Item[];
  oportunidades: Item[];
  riesgos: Item[];
  propuestas: { titulo: string; detalle: string; fuentes: number[] }[];
  fuentes: Fuente[];
  notas: number;
}
interface Vigilado {
  id: number;
  nombre: string;
  tipo: string;
  total: number;
  nuevas: number;
}
interface Privado {
  semana: string;
  vigilados: Vigilado[];
  coincidencias: { articulo: Articulo; nombres: string[]; nueva: boolean }[];
  informes: Partial<Record<Area, Informe>>;
}

function leerSeccion(): Seccion {
  const s = new URLSearchParams(window.location.search).get('area');
  return SECCIONES.some((x) => x.id === s) ? (s as Seccion) : 'legal';
}

const chip = (activo: boolean) =>
  `min-h-11 shrink-0 rounded-full border px-3.5 text-[15px] font-medium transition-colors ${
    activo ? 'border-accent bg-accent text-bg' : 'border-white/15 bg-surface/80 text-ink hover:border-accent/50'
  }`;

function Citas({ fuentes, todas }: { fuentes: number[]; todas: Fuente[] }) {
  return (
    <>
      {fuentes.map((n) => {
        const f = todas.find((x) => x.n === n);
        return f ? (
          <a
            key={n}
            href={f.url}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-1 text-accent underline-offset-2 hover:underline"
            aria-label={`Fuente ${n}: ${f.titulo}, ${f.medio}`}
          >
            [{n}]
          </a>
        ) : null;
      })}
    </>
  );
}

function Lista({ titulo, items, fuentes }: { titulo: string; items: Item[]; fuentes: Fuente[] }) {
  if (!items.length) return null;
  return (
    <div className="mt-4">
      <h4 className="text-[13px] font-semibold uppercase tracking-wide text-muted">{titulo}</h4>
      <ul className="mt-1.5 space-y-1.5">
        {items.map((h, i) => (
          <li key={i} className="flex gap-2 text-[16px] leading-snug">
            <span aria-hidden="true" className="text-accent">
              •
            </span>
            <span>
              {h.texto}
              <Citas fuentes={h.fuentes} todas={fuentes} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function fechaCorta(iso: string) {
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

function InformeArea({ area, informe, onGenerar, ocupado }: { area: Area; informe?: Informe; onGenerar: () => void; ocupado: boolean }) {
  const nombre = SECCIONES.find((s) => s.id === area)!.nombre;
  const [aviso, setAviso] = useState<string | null>(null);

  async function profundizar(destino: Destino) {
    if (!informe) return;
    const contexto = [
      informe.resumen,
      ...informe.hallazgos.map((h) => `- ${h.texto} ${h.fuentes.map((n) => `[${n}]`).join('')}`),
      ...informe.oportunidades.map((h) => `- Oportunidad: ${h.texto}`),
      ...informe.riesgos.map((h) => `- Riesgo: ${h.texto}`),
      ...informe.propuestas.map((p) => `- Propuesta: ${p.titulo}. ${p.detalle}`),
    ].join('\n');
    const texto = armarPrompt({
      pedido: `Profundiza este informe semanal del área ${nombre} de CAENE (organización peruana de educación ejecutiva y eventos). Dame implicancias, acciones priorizadas para las próximas dos semanas y qué verificar en las fuentes.`,
      contexto,
      fuentes: informe.fuentes.map((f) => ({
        titulo: f.titulo,
        medio: f.medio,
        url: f.url,
      })),
    });
    setAviso(await traspasar(destino, texto));
  }

  return (
    <section aria-labelledby="informe" className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="informe" className="font-display text-[20px] font-semibold">
            Informe semanal · {nombre}
          </h2>
          {informe ? (
            <p className="mt-0.5 text-[13px] text-muted">
              {informe.actual ? 'Esta semana' : `Semana ${informe.semana.slice(-2)}`} · {fechaCorta(informe.creado)} ·{' '}
              {informe.motor === 'gemini' ? 'Analizado por Gemini' : 'Motor esencial'} · {informe.notas} {informe.notas === 1 ? 'nota' : 'notas'}
            </p>
          ) : (
            <p className="mt-0.5 text-[13px] text-muted">Sale solo cada domingo. También puedes generarlo ahora.</p>
          )}
        </div>
      </div>

      {informe && (
        <>
          <p className="mt-3 text-[16px] leading-relaxed">{informe.resumen}</p>
          <Lista titulo="Hallazgos" items={informe.hallazgos} fuentes={informe.fuentes} />
          <Lista titulo="Oportunidades" items={informe.oportunidades} fuentes={informe.fuentes} />
          <Lista titulo="Riesgos y cumplimiento" items={informe.riesgos} fuentes={informe.fuentes} />
          {informe.propuestas.length > 0 && (
            <div className="mt-4">
              <h3 className="text-[13px] font-semibold uppercase tracking-wide text-muted">Propuestas para CAENE</h3>
              <ul className="mt-1.5 space-y-2">
                {informe.propuestas.map((p, i) => (
                  <li key={i} className="rounded-xl border border-accent/30 p-3">
                    <p className="font-semibold">{p.titulo}</p>
                    <p className="mt-0.5 text-[15px] text-muted">
                      {p.detalle}
                      <Citas fuentes={p.fuentes} todas={informe.fuentes} />
                    </p>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[12px] text-muted">Las propuestas son sugerencias a partir de noticias públicas: valídalas con el equipo antes de actuar.</p>
            </div>
          )}
        </>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={onGenerar} disabled={ocupado} className="min-h-11 rounded-full bg-accent px-4 font-semibold text-bg disabled:opacity-50">
          {ocupado ? 'Preparando…' : informe?.actual ? 'Actualizar informe' : 'Generar informe'}
        </button>
        {informe && (
          <>
            <button type="button" onClick={() => void profundizar('claude')} className="min-h-11 rounded-full border border-white/15 px-4 font-medium">
              Profundizar en Claude
            </button>
            <button type="button" onClick={() => void profundizar('chatgpt')} className="min-h-11 rounded-full border border-white/15 px-4 font-medium">
              en ChatGPT
            </button>
            <button type="button" onClick={() => void profundizar('gemini')} className="min-h-11 rounded-full border border-white/15 px-4 font-medium">
              en Gemini
            </button>
          </>
        )}
      </div>
      <p role="status" aria-live="polite" className="mt-2 min-h-5 text-[14px] text-muted">
        {aviso}
      </p>
    </section>
  );
}

function Vigilancia({ datos, onCambio }: { datos: Privado; onCambio: (d: Privado) => void }) {
  const [nombre, setNombre] = useState('');
  const [tipo, setTipo] = useState('aliado');
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);

  async function agregar(e: FormEvent) {
    e.preventDefault();
    if (nombre.trim().length < 2) return;
    setOcupado(true);
    setMensaje(null);
    try {
      onCambio(
        await api.post<Privado>('/api/private/caene/vigilados', {
          nombre,
          tipo,
        }),
      );
      setMensaje(`Ahora vigilas «${nombre.trim()}».`);
      setNombre('');
    } catch (err) {
      setMensaje(err instanceof ApiError ? err.message : 'No se pudo guardar.');
    } finally {
      setOcupado(false);
    }
  }

  async function quitar(v: Vigilado) {
    setOcupado(true);
    try {
      onCambio(await api.del<Privado>(`/api/private/caene/vigilados/${v.id}`));
      setMensaje(`Dejaste de vigilar «${v.nombre}».`);
    } catch (err) {
      setMensaje(err instanceof ApiError ? err.message : 'No se pudo borrar.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section aria-labelledby="vigilancia" className="mt-6">
      <h2 id="vigilancia" className="font-display text-[22px] font-semibold">
        Vigilancia
      </h2>
      <p className="mt-1 text-[15px] text-muted">
        Aliados, patrocinadores, socios y competidores. La lista es privada y nunca se envía a Gemini; ntfy solo te avisa cuántas notas nuevas hay.
      </p>
      <form onSubmit={(e) => void agregar(e)} className="mt-3 flex flex-wrap gap-2">
        <label htmlFor="vigilar-nombre" className="sr-only">
          Organización a vigilar
        </label>
        <input
          id="vigilar-nombre"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          maxLength={80}
          autoComplete="off"
          enterKeyHint="done"
          placeholder="Ej.: Cámara de Comercio de Lima"
          className="min-h-12 min-w-0 flex-[2_1_14rem] rounded-2xl border border-white/15 bg-surface px-4 text-[17px] placeholder:text-muted/80 focus:border-accent focus:outline-none"
        />
        <label htmlFor="vigilar-tipo" className="sr-only">
          Tipo de relación
        </label>
        <select
          id="vigilar-tipo"
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
          className="min-h-12 flex-[1_1_8rem] rounded-2xl border border-white/15 bg-surface px-3 text-[17px] focus:border-accent focus:outline-none"
        >
          {TIPOS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre}
            </option>
          ))}
        </select>
        <button type="submit" disabled={ocupado || nombre.trim().length < 2} className="min-h-12 rounded-2xl bg-accent px-5 font-semibold text-bg disabled:opacity-50">
          Vigilar
        </button>
      </form>
      <p role="status" aria-live="polite" className="mt-2 min-h-5 text-[14px] text-muted">
        {mensaje}
      </p>

      {datos.vigilados.length > 0 && (
        <ul aria-label="Organizaciones vigiladas" className="mt-1 flex flex-wrap gap-2">
          {datos.vigilados.map((v) => (
            <li key={v.id} className="flex min-h-11 items-center gap-1 rounded-full border border-white/15 bg-surface/80 pl-4 pr-1 text-[15px]">
              <span>{v.nombre}</span>
              <span className="text-muted">
                · {nombreTipo(v.tipo)} · {v.total}
              </span>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => void quitar(v)}
                aria-label={`Dejar de vigilar ${v.nombre}`}
                className="ml-1 grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-ink"
              >
                <span aria-hidden="true">✕</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {datos.vigilados.length > 0 &&
        (datos.coincidencias.length === 0 ? (
          <p className="mt-3 text-muted">Nada en las últimas dos semanas. Te aviso cuando aparezca en una edición.</p>
        ) : (
          <div className="mt-3 space-y-3">
            {datos.coincidencias.map((c) => (
              <div key={c.articulo.id}>
                <p className="mb-1.5 text-[13px] text-muted">
                  {c.nueva && <span className="mr-2 rounded-full bg-accent px-2 py-0.5 font-semibold text-bg">Nueva</span>}
                  Menciona: {c.nombres.join(', ')}
                </p>
                <FlipCard articulo={c.articulo} />
              </div>
            ))}
          </div>
        ))}
    </section>
  );
}

export function Caene() {
  const publico = usePublico<RespuestaPublica>('/api/public/caene');
  const [seccion, setSeccion] = useState<Seccion>(leerSeccion);
  const [privado, setPrivado] = useState<Privado | null>(null);
  const [estadoPrivado, setEstadoPrivado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [generando, setGenerando] = useState(false);
  const [avisoInforme, setAvisoInforme] = useState<string | null>(null);

  const cargarPrivado = useCallback(async () => {
    try {
      const d = await api.get<Privado>('/api/private/caene');
      setPrivado(d);
      setEstadoPrivado('ok');
      if (d.coincidencias.some((c) => c.nueva)) void api.post('/api/private/caene/vistas').catch(() => undefined);
    } catch (e) {
      setEstadoPrivado(e instanceof ApiError && e.status === 401 ? 'sin_sesion' : 'error');
    }
  }, []);

  useEffect(() => {
    void cargarPrivado();
  }, [cargarPrivado]);

  const cambiar = (s: Seccion) => {
    setSeccion(s);
    setAvisoInforme(null);
    window.history.replaceState(null, '', `/caene${s === 'legal' ? '' : `?area=${s}`}`);
  };

  async function generar(area: Area) {
    setGenerando(true);
    setAvisoInforme(null);
    try {
      await api.post(`/api/private/caene/informes/${area}`);
      await cargarPrivado();
    } catch (e) {
      setAvisoInforme(e instanceof ApiError ? e.message : 'No se pudo preparar el informe.');
    } finally {
      setGenerando(false);
    }
  }

  const info = SECCIONES.find((s) => s.id === seccion)!;
  const notas = seccion === 'normativa' ? [] : (publico.datos?.secciones?.[seccion] ?? []);

  return (
    <>
      <header className="pb-2 pt-6">
        <h1 className="font-display text-[32px] font-bold leading-tight">CAENE</h1>
        <p className="mt-1 text-muted">Inteligencia por área: noticias, oportunidades, vigilancia e informes.</p>
      </header>

      <Link to="/argos" className="mt-3 flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-white/10 bg-surface p-4" aria-label="Abrir ARGOS">
        <span>
          <span className="block font-semibold">ARGOS</span>
          <span className="block text-[14px] text-muted">Facturas, contratos, OC, HES, convenios y contactos por organización.</span>
        </span>
        <span aria-hidden className="text-accent">
          ›
        </span>
      </Link>

      <Link to="/caene/ia" className="mt-2 flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-white/10 bg-surface p-4" aria-label="Abrir IA en CAENE">
        <span>
          <span className="block font-semibold">IA en CAENE</span>
          <span className="block text-[14px] text-muted">Inventario de usos de IA con su riesgo y controles, y portafolio de iniciativas.</span>
        </span>
        <span aria-hidden className="text-accent">
          ›
        </span>
      </Link>

      <div role="group" aria-label="Áreas de CAENE" className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
        {SECCIONES.map((s) => (
          <button key={s.id} type="button" aria-pressed={seccion === s.id} onClick={() => cambiar(s.id)} className={chip(seccion === s.id)}>
            {s.nombre}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[14px] text-muted">{info.descripcion}</p>

      {seccion !== 'oportunidades' && seccion !== 'normativa' && estadoPrivado === 'ok' && privado && (
        <>
          <InformeArea area={seccion} informe={privado.informes[seccion]} onGenerar={() => void generar(seccion)} ocupado={generando} />
          {avisoInforme && (
            <p role="alert" className="mt-2 text-[14px] text-muted">
              {avisoInforme}
            </p>
          )}
        </>
      )}

      {seccion === 'normativa' && <NormativaIA />}

      {seccion !== 'normativa' && (
        <section aria-labelledby="notas-area" className="mt-5">
          <h2 id="notas-area" className="font-display text-[22px] font-semibold">
            {seccion === 'oportunidades' ? 'Oportunidades abiertas' : `Noticias · ${info.nombre}`}
          </h2>
          {publico.estado === 'cargando' && <Cargando />}
          {publico.estado === 'error' && <ErrorCarga mensaje={publico.error} reintentar={publico.reintentar} />}
          {publico.estado === 'ok' &&
            (notas.length === 0 ? (
              <p className="mt-2 text-muted">
                {publico.datos?.secciones ? 'No hay notas de esta área en la edición más reciente.' : 'La sección CAENE aparecerá con la próxima edición.'}
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {notas.map((a) => (
                  <FlipCard key={a.id} articulo={a} />
                ))}
              </div>
            ))}
          {seccion === 'oportunidades' && notas.length > 0 && (
            <p className="mt-3 text-[13px] text-muted">Revisa siempre bases, plazos y requisitos en la fuente oficial antes de postular.</p>
          )}
        </section>
      )}

      {estadoPrivado === 'sin_sesion' && (
        <div className="mt-6 rounded-2xl border border-white/10 bg-surface p-5">
          <p>La vigilancia y los informes semanales son privados: entra con tu passkey para verlos.</p>
          <Link to="/perfil" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-accent px-4 font-semibold text-bg">
            Ir a Perfil
          </Link>
        </div>
      )}
      {estadoPrivado === 'ok' && privado && <Vigilancia datos={privado} onCambio={setPrivado} />}
    </>
  );
}
