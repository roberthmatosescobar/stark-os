// 0.59 OKR y Consejo de mentores (Aprender › Consejo).
// OKR: pocos objetivos por trimestre, cada uno con resultados clave medibles; la nota sale del avance.
// Consejo: siete mentores virtuales leen tu pregunta con los marcos de su obra publicada. Es una interpretación de
// JARVIS, rotulada como tal: no son palabras de esas personas.
import { useEffect, useState } from 'react';
import { Link } from '../lib/router';
import { ApiError } from '../lib/api';
import { FRENTES, nombreFrente } from '../lib/captura';
import { consejoApi, okrApi, type Consejo as DatosConsejo, type Kr, type Mentor, type Objetivo, type Okr, type Respuesta } from '../lib/consejo';

const caja = 'mt-4 rounded-2xl border border-white/10 bg-surface p-4';
const h2 = 'text-[12px] font-semibold uppercase tracking-[0.14em] text-muted';
const campo = 'mt-1 w-full rounded-xl border border-white/15 bg-bg px-3 py-2 text-[15px]';
const boton = 'min-h-11 rounded-full bg-accent px-4 text-[15px] font-semibold text-bg disabled:opacity-60';
const botonSec = 'min-h-10 rounded-full border border-white/15 px-3 text-[14px] disabled:opacity-60';
const LECTURA = { logrado: 'Logrado', avanza: 'Avanza', rezagado: 'Rezagado' } as const;
const COLOR = { logrado: 'text-accent', avanza: 'text-amber-200', rezagado: 'text-red-300' } as const;
const pct = (x: number) => `${Math.round(x * 100)} %`;
const nombreTri = (t: string) => `${{ 1: '1.er', 2: '2.º', 3: '3.er', 4: '4.º' }[Number(t.slice(6))]} trimestre ${t.slice(0, 4)}`;
const error = (e: unknown, d: string) => (e instanceof ApiError ? e.message : d);

export function Consejo() {
  const [vista, setVista] = useState<'okr' | 'consejo'>(() => (new URLSearchParams(location.search).get('ver') === 'consejo' ? 'consejo' : 'okr'));
  const [sinSesion, setSinSesion] = useState(false);
  return (
    <>
      <header className="pt-6">
        <Link to="/aprender" className="text-[14px] text-accent">
          ← Aprender
        </Link>
        <h1 className="mt-2 font-display text-[34px] font-semibold leading-tight">OKR y Consejo</h1>
        <p className="mt-1 text-muted">Tus metas del trimestre, medidas con números, y un consejo de mentores para pensarlas.</p>
      </header>
      <div role="tablist" aria-label="Sección" className="mt-4 flex gap-2">
        {(['okr', 'consejo'] as const).map((v) => (
          <button key={v} role="tab" aria-selected={vista === v} type="button" onClick={() => setVista(v)} className={`min-h-10 flex-1 rounded-full border px-3 text-[15px] ${vista === v ? 'border-accent bg-accent/15 font-semibold text-accent' : 'border-white/15'}`}>
            {v === 'okr' ? 'Tus OKR' : 'Consejo de mentores'}
          </button>
        ))}
      </div>
      {sinSesion ? (
        <p className="mt-5 text-[15px] text-muted">
          Esta sección es privada.{' '}
          <Link to="/perfil" className="text-accent">
            Entra con tu passkey
          </Link>
          .
        </p>
      ) : vista === 'okr' ? (
        <SeccionOkr onSinSesion={() => setSinSesion(true)} />
      ) : (
        <SeccionConsejo onSinSesion={() => setSinSesion(true)} />
      )}
    </>
  );
}

function useCarga<T>(cargar: () => Promise<T>, onSinSesion: () => void) {
  const [d, setD] = useState<T | null>(null);
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState(false);
  useEffect(() => {
    cargar()
      .then(setD)
      .catch((e) => (e instanceof ApiError && e.status === 401 ? onSinSesion() : setFallo(true)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const hacer = (p: Promise<T>, ok = '', siOk?: () => void) => {
    setOcupado(true);
    return p
      .then((x) => (setD(x), setAviso(ok), siOk?.()))
      .catch((e) => setAviso(error(e, 'No se pudo guardar.')))
      .finally(() => setOcupado(false));
  };
  return { d, setD, aviso, setAviso, ocupado, fallo, hacer };
}

// ── OKR ─────────────────────────────────────────────────────────────────────────────────────────────────────────
function SeccionOkr({ onSinSesion }: { onSinSesion: () => void }) {
  const { d, aviso, ocupado, fallo, hacer } = useCarga<Okr>(() => okrApi.ver(), onSinSesion);
  const [titulo, setTitulo] = useState('');
  const [porQue, setPorQue] = useState('');
  const [frente, setFrente] = useState('');
  const [tipo, setTipo] = useState<'aspiracional' | 'comprometido'>('aspiracional');
  if (fallo) return <p className="mt-5 text-[15px] text-muted">No se pudieron cargar tus OKR.</p>;
  if (!d) return <p className="mt-5 text-[15px] text-muted">Cargando…</p>;
  const activos = d.objetivos.filter((o) => o.estado === 'activo');
  const cerrados = d.objetivos.filter((o) => o.estado === 'cerrado');
  return (
    <>
      <div className="mt-4 flex items-center justify-between gap-2">
        <label className="text-[14px] text-muted">
          Trimestre{' '}
          <select aria-label="Trimestre" value={d.trimestre} onChange={(e) => void hacer(okrApi.ver(e.target.value))} className="ml-1 rounded-lg border border-white/15 bg-bg px-2 py-1 text-[15px] text-ink">
            {d.trimestres.map((t) => (
              <option key={t} value={t}>
                {nombreTri(t)}
                {t === d.actual ? ' (actual)' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      {aviso && (
        <p role="status" className="mt-3 text-[14px] text-accent">
          {aviso}
        </p>
      )}
      <details className={caja}>
        <summary className="min-h-8 cursor-pointer text-[15px] font-medium">Cómo funcionan los OKR</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px] text-muted">
          {d.guia.reglas.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <p className="mt-2 text-[12px] text-muted">Basado en {d.guia.fuente}.</p>
      </details>

      {activos.length === 0 && <p className="mt-4 text-[15px] text-muted">Aún no tienes objetivos en este trimestre. Empieza con uno: qué quieres lograr y por qué importa.</p>}
      {activos.map((o) => (
        <TarjetaObjetivo key={o.id} o={o} ocupado={ocupado} hacer={hacer} />
      ))}

      {d.trimestre === d.actual && activos.length < 5 && (
        <form
          aria-label="Nuevo objetivo"
          className={caja}
          onSubmit={(e) => {
            e.preventDefault();
            if (titulo.trim().length < 5) return;
            void hacer(okrApi.crear({ titulo: titulo.trim(), por_que: porQue.trim() || undefined, frente: frente || null, tipo }), 'Objetivo creado. Ahora agrégale sus resultados clave.', () => (setTitulo(''), setPorQue(''), setFrente('')));
          }}
        >
          <h2 className={h2}>Nuevo objetivo</h2>
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={160} aria-label="Objetivo" placeholder="Ej.: Ser reconocido en Lima como referente en IA aplicada" className={campo} />
          <input value={porQue} onChange={(e) => setPorQue(e.target.value)} maxLength={500} aria-label="Por qué importa" placeholder="Por qué importa (opcional)" className={campo} />
          <select value={frente} onChange={(e) => setFrente(e.target.value)} aria-label="Frente" className={campo}>
            <option value="">Frente (opcional)</option>
            {FRENTES.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nombre}
              </option>
            ))}
          </select>
          <fieldset className="mt-2 flex gap-4 text-[14px]">
            <legend className="sr-only">Tipo</legend>
            <label className="flex min-h-8 items-center gap-1.5">
              <input type="radio" name="tipo" checked={tipo === 'aspiracional'} onChange={() => setTipo('aspiracional')} /> Aspiracional (logrado al 70 %)
            </label>
            <label className="flex min-h-8 items-center gap-1.5">
              <input type="radio" name="tipo" checked={tipo === 'comprometido'} onChange={() => setTipo('comprometido')} /> Comprometido (100 %)
            </label>
          </fieldset>
          <button type="submit" disabled={ocupado || titulo.trim().length < 5} className={`${boton} mt-2 w-full`}>
            Crear objetivo
          </button>
        </form>
      )}

      {cerrados.length > 0 && (
        <details className={caja}>
          <summary className="min-h-8 cursor-pointer text-[15px] font-medium">Cerrados ({cerrados.length})</summary>
          <ul className="mt-2 space-y-2 text-[14px]">
            {cerrados.map((o) => (
              <li key={o.id}>
                <b className="font-medium">{o.titulo}</b> · nota {o.nota.toFixed(2)} · <span className={COLOR[o.lectura]}>{LECTURA[o.lectura]}</span>
                {o.nota_cierre && <p className="text-muted">Aprendizaje: {o.nota_cierre}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function Barra({ valor }: { valor: number }) {
  return (
    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(valor * 100)}>
      <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(valor * 100)}%` }} />
    </div>
  );
}

function TarjetaObjetivo({ o, ocupado, hacer }: { o: Objetivo; ocupado: boolean; hacer: (p: Promise<Okr>, ok?: string, siOk?: () => void) => Promise<void> }) {
  const [texto, setTexto] = useState('');
  const [inicio, setInicio] = useState('');
  const [meta, setMeta] = useState('');
  const [unidad, setUnidad] = useState('');
  return (
    <section aria-label={o.titulo} className={caja}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[17px] font-semibold leading-snug">{o.titulo}</h3>
        <span className={`shrink-0 text-[14px] font-semibold ${COLOR[o.lectura]}`}>
          {o.nota.toFixed(2)} · {LECTURA[o.lectura]}
        </span>
      </div>
      <p className="mt-0.5 text-[12px] text-muted">
        {o.tipo === 'aspiracional' ? 'Aspiracional' : 'Comprometido'}
        {o.frente ? ` · ${nombreFrente(o.frente)}` : ''}
      </p>
      {o.por_que && <p className="mt-1 text-[14px] text-muted">{o.por_que}</p>}
      <Barra valor={o.nota} />
      <ul className="mt-3 space-y-3">
        {o.krs.map((k) => (
          <FilaKr key={k.id} k={k} ocupado={ocupado} hacer={hacer} />
        ))}
      </ul>
      {o.krs.length === 0 && <p className="mt-2 text-[14px] text-muted">Agrega de 3 a 5 resultados clave: cómo sabrás, con un número, que lo lograste.</p>}
      {o.krs.length < 5 && (
        <details className="mt-3">
          <summary className="min-h-8 cursor-pointer text-[14px] text-accent">+ Agregar resultado clave</summary>
          <form
            aria-label={`Nuevo resultado clave de ${o.titulo}`}
            onSubmit={(e) => {
              e.preventDefault();
              void hacer(okrApi.kr(o.id, { texto: texto.trim(), inicio: Number(inicio), meta: Number(meta), unidad: unidad.trim() || undefined }), 'Resultado clave agregado.', () => (setTexto(''), setInicio(''), setMeta(''), setUnidad('')));
            }}
          >
            <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={200} aria-label="Resultado clave" placeholder="Ej.: Publicar piezas con un caso medido" className={campo} />
            <div className="grid grid-cols-3 gap-2">
              <input value={inicio} onChange={(e) => setInicio(e.target.value)} inputMode="decimal" aria-label="Valor de inicio" placeholder="Inicio" className={campo} />
              <input value={meta} onChange={(e) => setMeta(e.target.value)} inputMode="decimal" aria-label="Meta" placeholder="Meta" className={campo} />
              <input value={unidad} onChange={(e) => setUnidad(e.target.value)} maxLength={30} aria-label="Unidad" placeholder="Unidad" className={campo} />
            </div>
            <button type="submit" disabled={ocupado || texto.trim().length < 5 || inicio.trim() === '' || meta.trim() === '' || !Number.isFinite(Number(inicio)) || !Number.isFinite(Number(meta))} className={`${botonSec} mt-2`}>
              Agregar
            </button>
          </form>
        </details>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={ocupado}
          onClick={() => {
            const n = prompt('¿Qué aprendiste con este objetivo? (opcional)') ?? null;
            if (n === null) return;
            void hacer(okrApi.editar(o.id, { estado: 'cerrado', nota_cierre: n.trim() || null }), 'Objetivo cerrado con su nota.');
          }}
          className={botonSec}
        >
          Cerrar y calificar
        </button>
        <button type="button" disabled={ocupado} onClick={() => confirm('¿Borrar este objetivo y todo su avance? No se puede deshacer.') && void hacer(okrApi.borrar(o.id), 'Objetivo borrado.')} className={`${botonSec} text-red-300`}>
          Borrar
        </button>
      </div>
    </section>
  );
}

function FilaKr({ k, ocupado, hacer }: { k: Kr; ocupado: boolean; hacer: (p: Promise<Okr>, ok?: string, siOk?: () => void) => Promise<void> }) {
  const [valor, setValor] = useState('');
  const [conf, setConf] = useState('');
  const u = k.unidad ? ` ${k.unidad}` : '';
  return (
    <li>
      <p className="text-[15px]">{k.texto}</p>
      <p className="text-[13px] text-muted">
        {k.actual}
        {u} de {k.meta}
        {u} (empezó en {k.inicio}) · {pct(k.progreso)}
      </p>
      <Barra valor={k.progreso} />
      <form
        aria-label={`Avance de ${k.texto}`}
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void hacer(okrApi.avance(k.id, { valor: Number(valor), confianza: conf ? Number(conf) : undefined }), 'Avance registrado.', () => (setValor(''), setConf('')));
        }}
      >
        <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" aria-label={`Valor actual de ${k.texto}`} placeholder="Valor actual" className="min-h-10 w-0 flex-1 rounded-xl border border-white/15 bg-bg px-3 text-[15px]" />
        <select value={conf} onChange={(e) => setConf(e.target.value)} aria-label="Confianza (1 a 10)" className="min-h-10 rounded-xl border border-white/15 bg-bg px-2 text-[14px]">
          <option value="">Confianza</option>
          {Array.from({ length: 10 }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              {i + 1}/10
            </option>
          ))}
        </select>
        <button type="submit" disabled={ocupado || valor.trim() === '' || !Number.isFinite(Number(valor))} className={botonSec}>
          Registrar
        </button>
      </form>
      <button type="button" disabled={ocupado} onClick={() => confirm('¿Quitar este resultado clave?') && void hacer(okrApi.borrarKr(k.id), 'Resultado clave quitado.')} className="mt-1 text-[12px] text-muted underline">
        Quitar
      </button>
    </li>
  );
}

// ── Consejo ─────────────────────────────────────────────────────────────────────────────────────────────────────
function SeccionConsejo({ onSinSesion }: { onSinSesion: () => void }) {
  const { d, aviso, setAviso, ocupado, fallo, hacer } = useCarga<DatosConsejo>(() => consejoApi.ver(), onSinSesion);
  const [pregunta, setPregunta] = useState('');
  const [elegidos, setElegidos] = useState<string[] | null>(null);
  const [ultima, setUltima] = useState<{ pregunta: string; respuesta: Respuesta } | null>(null);
  if (fallo) return <p className="mt-5 text-[15px] text-muted">No se pudo cargar el consejo.</p>;
  if (!d) return <p className="mt-5 text-[15px] text-muted">Cargando…</p>;
  const activos = d.mentores.filter((m) => m.activo);
  const sel = elegidos ?? activos.map((m) => m.slug);
  const preguntar = (p: Promise<DatosConsejo & { respuesta: Respuesta }>, texto: string) => {
    setAviso('JARVIS está consultando al consejo…');
    return hacer(
      p.then((x) => (setUltima({ pregunta: texto, respuesta: x.respuesta }), x)),
      'Listo: estas son las lecturas del consejo.',
    );
  };
  return (
    <>
      <p className="mt-4 rounded-xl border border-amber-300/25 bg-amber-300/5 p-3 text-[13px] text-muted">
        Cada respuesta es una <b className="text-ink">interpretación de JARVIS</b> basada en los libros y artículos de cada mentor. No son sus palabras ni hablan por ellos: úsalas para pensar, no como cita.
      </p>
      {aviso && (
        <p role="status" className="mt-3 text-[14px] text-accent">
          {aviso}
        </p>
      )}
      <form
        aria-label="Pregunta al consejo"
        className={caja}
        onSubmit={(e) => {
          e.preventDefault();
          if (pregunta.trim().length < 10) return setAviso('Escribe tu pregunta con un poco más de detalle.');
          void preguntar(consejoApi.preguntar(pregunta.trim(), sel), pregunta.trim());
        }}
      >
        <h2 className={h2}>Tu pregunta</h2>
        <textarea value={pregunta} onChange={(e) => setPregunta(e.target.value)} maxLength={800} rows={3} aria-label="Pregunta para el consejo" placeholder="Ej.: ¿Cuál debería ser el primer proyecto de IA de CAENE en 2027?" className={campo} />
        <p className="mt-2 text-[13px] text-muted">Mentores en esta pregunta:</p>
        <div className="mt-1 flex flex-wrap gap-2">
          {activos.map((m) => {
            const on = sel.includes(m.slug);
            return (
              <button
                key={m.slug}
                type="button"
                aria-pressed={on}
                onClick={() => setElegidos(on ? sel.filter((s) => s !== m.slug) : [...sel, m.slug])}
                className={`min-h-9 rounded-full border px-3 text-[13px] ${on ? 'border-accent bg-accent/15 text-accent' : 'border-white/15 text-muted'}`}
              >
                {m.nombre.split(' (')[0]}
              </button>
            );
          })}
        </div>
        <button type="submit" disabled={ocupado || !sel.length} className={`${boton} mt-3 w-full`}>
          Preguntar al consejo
        </button>
        <button type="button" disabled={ocupado} onClick={() => void preguntar(consejoApi.trimestral(), 'Sesión trimestral sobre tus OKR')} className={`${botonSec} mt-2 w-full`}>
          Sesión trimestral: revisar mis OKR
        </button>
      </form>

      {ultima && <VistaRespuesta titulo={ultima.pregunta} r={ultima.respuesta} mentores={d.mentores} />}

      {d.sesiones.length > (ultima ? 1 : 0) && (
        <details className={caja}>
          <summary className="min-h-8 cursor-pointer text-[15px] font-medium">Sesiones anteriores ({d.sesiones.length - (ultima ? 1 : 0)})</summary>
          {d.sesiones.slice(ultima ? 1 : 0).map((s) =>
            s.respuesta ? (
              <details key={s.id} className="mt-2 border-t border-white/5 pt-2">
                <summary className="min-h-8 cursor-pointer text-[14px]">
                  {s.tipo === 'trimestral' ? 'Sesión trimestral' : s.pregunta} <span className="text-muted">· {s.creado.slice(0, 10)}</span>
                </summary>
                <VistaRespuesta titulo={s.pregunta} r={s.respuesta} mentores={d.mentores} compacta />
              </details>
            ) : null,
          )}
        </details>
      )}

      <h2 className={`${h2} mt-6`}>Tu consejo</h2>
      {d.mentores.map((m) => (
        <FichaMentor key={m.slug} m={m} ocupado={ocupado} hacer={hacer} />
      ))}
      <NuevoMentor ocupado={ocupado} hacer={hacer} />
    </>
  );
}

function VistaRespuesta({ titulo, r, mentores, compacta = false }: { titulo: string; r: Respuesta; mentores: Mentor[]; compacta?: boolean }) {
  return (
    <section aria-label="Respuesta del consejo" className={compacta ? 'mt-2' : caja}>
      {!compacta && <h2 className={h2}>{titulo}</h2>}
      <ul className="mt-2 space-y-4">
        {r.lecturas.map((l) => {
          const m = mentores.find((x) => x.slug === l.mentor);
          const f = m?.fuentes.find((x) => x.id === l.fuente);
          return (
            <li key={l.mentor}>
              <p className="text-[15px] font-semibold">Lectura según {m?.nombre ?? l.mentor}</p>
              <p className="text-[12px] text-muted">
                Marco: {l.marco}
                {f ? ` · Fuente: ${f.titulo}${f.anio ? ` (${f.anio})` : ''}` : ''}
              </p>
              <p className="mt-1 text-[15px]">{l.lectura}</p>
              {l.pregunta && <p className="mt-1 text-[14px] italic text-accent">{l.pregunta}</p>}
            </li>
          );
        })}
      </ul>
      {(r.coinciden || r.difieren || r.siguiente_paso) && (
        <div className="mt-4 space-y-1.5 border-t border-white/10 pt-3 text-[14px]">
          {r.coinciden && (
            <p>
              <b className="font-medium">Coinciden:</b> {r.coinciden}
            </p>
          )}
          {r.difieren && (
            <p>
              <b className="font-medium">Difieren:</b> {r.difieren}
            </p>
          )}
          {r.siguiente_paso && (
            <p>
              <b className="font-medium text-accent">Siguiente paso:</b> {r.siguiente_paso}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function FichaMentor({ m, ocupado, hacer }: { m: Mentor; ocupado: boolean; hacer: (p: Promise<DatosConsejo>, ok?: string) => Promise<void> }) {
  return (
    <details className={`${caja} ${m.activo ? '' : 'opacity-60'}`}>
      <summary className="min-h-8 cursor-pointer">
        <span className="text-[16px] font-semibold">{m.nombre}</span>
        <span className="block text-[13px] text-muted">
          {m.enfoque}
          {m.activo ? '' : ' · inactivo'}
          {m.propio ? ' · agregado por ti' : ''}
        </span>
      </summary>
      <ul className="mt-2 space-y-2 text-[14px]">
        {m.marcos.map((k) => (
          <li key={k.nombre}>
            <b className="font-medium">{k.nombre}.</b> <span className="text-muted">{k.idea}</span>
          </li>
        ))}
      </ul>
      {m.pregunta && <p className="mt-2 text-[14px] italic text-accent">Su pregunta: {m.pregunta}</p>}
      <p className="mt-2 text-[12px] text-muted">Fuentes: {m.fuentes.map((f) => `${f.titulo}${f.anio ? ` (${f.anio})` : ''}`).join(' · ')}</p>
      <button type="button" disabled={ocupado} onClick={() => void hacer(consejoApi.activo(m.slug, !m.activo), m.activo ? 'Mentor fuera del consejo.' : 'Mentor de vuelta en el consejo.')} className={`${botonSec} mt-2`}>
        {m.activo ? 'Sacar del consejo' : 'Volver a incluir'}
      </button>
    </details>
  );
}

function NuevoMentor({ ocupado, hacer }: { ocupado: boolean; hacer: (p: Promise<DatosConsejo>, ok?: string, siOk?: () => void) => Promise<void> }) {
  const [f, setF] = useState({ nombre: '', enfoque: '', marco: '', idea: '', fuente: '', anio: '' });
  const pon = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <details className={caja}>
      <summary className="min-h-8 cursor-pointer text-[15px] font-medium">+ Agregar un mentor</summary>
      <form
        aria-label="Nuevo mentor"
        onSubmit={(e) => {
          e.preventDefault();
          void hacer(
            consejoApi.agregar({ nombre: f.nombre, enfoque: f.enfoque, marcos: [{ nombre: f.marco, idea: f.idea }], fuentes: [{ titulo: f.fuente, anio: f.anio ? Number(f.anio) : null }] }),
            'Mentor agregado al consejo.',
            () => setF({ nombre: '', enfoque: '', marco: '', idea: '', fuente: '', anio: '' }),
          );
        }}
      >
        <p className="mt-1 text-[13px] text-muted">El consejo solo usa lo que escribas aquí: un marco con tus palabras y una obra publicada donde se explica.</p>
        <input value={f.nombre} onChange={pon('nombre')} maxLength={80} aria-label="Nombre del mentor" placeholder="Nombre" className={campo} />
        <input value={f.enfoque} onChange={pon('enfoque')} maxLength={120} aria-label="Enfoque" placeholder="Enfoque (ej.: negociación)" className={campo} />
        <input value={f.marco} onChange={pon('marco')} maxLength={80} aria-label="Nombre del marco" placeholder="Nombre de su marco o idea principal" className={campo} />
        <textarea value={f.idea} onChange={pon('idea')} maxLength={500} rows={2} aria-label="Idea del marco" placeholder="La idea, con tus palabras" className={campo} />
        <div className="grid grid-cols-[1fr_90px] gap-2">
          <input value={f.fuente} onChange={pon('fuente')} maxLength={160} aria-label="Fuente" placeholder="Libro, artículo o charla" className={campo} />
          <input value={f.anio} onChange={pon('anio')} inputMode="numeric" maxLength={4} aria-label="Año" placeholder="Año" className={campo} />
        </div>
        <button type="submit" disabled={ocupado} className={`${botonSec} mt-2`}>
          Agregar al consejo
        </button>
      </form>
    </details>
  );
}
