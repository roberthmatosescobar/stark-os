import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from '../lib/router';
import { Programa } from '../components/Programa';
import { NOMBRE_RUTA, RUTA, TIPO, itemsDe, useProgreso, type Semana } from '../lib/academia';

const fechaCorta = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Lima' });
const verificadoTexto = (f?: string) => (f ? `Enlace verificado el ${fechaCorta.format(new Date(`${f}T12:00:00-05:00`))}` : 'Enlace sin verificar');

function Barra({ valor, total, etiqueta }: { valor: number; total: number; etiqueta: string }) {
  const pct = total ? Math.round((valor / total) * 100) : 0;
  return (
    <div>
      <div
        role="progressbar"
        aria-label={etiqueta}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={valor}
        aria-valuetext={`${valor} de ${total} (${pct} %)`}
        className="h-2 overflow-hidden rounded-full bg-white/10"
      >
        <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="mt-7">
      <h2 className="mb-2.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-muted">{titulo}</h2>
      {children}
    </section>
  );
}

const tarjeta = 'block rounded-2xl border border-white/10 bg-surface p-4 hover:border-accent/50';

/** Mi espacio (0.28): ARC · Formación · Chronos · Finanzas · Mis ideas. «Por descubrir» (Biblioteca semanal) vive dentro de Chronos. */
export function Explorar() {
  return (
    <>
      <header className="pb-1 pt-6">
        <h1 className="font-display text-[36px] font-semibold leading-tight">Mi espacio</h1>
        <p className="mt-1 text-muted">Tu productividad, tu formación, tus lecturas y tus ideas.</p>
      </header>

      <Grupo titulo="Productividad">
        <Link to="/arc" className={tarjeta}>
          <h3 className="font-display text-[20px] font-semibold leading-snug">ARC</h3>
          <p className="mt-1 text-[14px] text-muted">Pendientes, calendario, vencidos y Pomodoro.</p>
        </Link>
        <Link to="/arc?vista=reportes" className={`${tarjeta} mt-2.5`}>
          <h3 className="text-[16px] font-medium">Reportes</h3>
          <p className="mt-0.5 text-[14px] text-muted">Tu tiempo de enfoque por semana y por tema.</p>
        </Link>
      </Grupo>

      <Grupo titulo="Formación">
        <Link to="/explorar/repaso" className={`${tarjeta} mb-4 border-violet-400/40`}>
          <h3 className="font-display text-[20px] font-semibold leading-snug">🗂️ Repaso diario</h3>
          <p className="mt-1 text-[14px] text-muted">Executive, IA e inglés en una sola cola, más las tarjetas de tus libros.</p>
        </Link>
        <Link to="/explorar/ia" className="block rounded-2xl border border-accent/40 bg-card/70 p-5 hover:border-accent">
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">STARK Academy · Programa 2027</p>
          <h3 className="mt-1 font-display text-[22px] font-semibold leading-snug">Líder en estrategia y transformación con IA</h3>
          <p className="mt-2 text-[15px] text-muted">
            Aprende cómo funciona la IA, dónde aporta valor y dónde no, y cómo liderar su adopción en CAENE con evidencia, gobernanza y números.
          </p>
          <p className="mt-3 text-[15px] font-semibold text-accent">Ir al Aula →</p>
        </Link>
        <Link to="/explorar/ia/laboratorio" className={`${tarjeta} ml-4 mt-2 border-l-2 border-l-accent/50`}>
          <h3 className="text-[16px] font-medium">🧪 Laboratorio de IA</h3>
          <p className="mt-0.5 text-[14px] text-muted">Prompts, respuestas de cada modelo y tu evaluación con rúbrica.</p>
        </Link>

        <Link to="/explorar/executive" className={`${tarjeta} mt-5 p-5`}>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">STARK Executive Academy</p>
          <h3 className="mt-1 font-display text-[22px] font-semibold leading-snug">Comunicación, voz y negociación del fundador</h3>
          <p className="mt-2 text-[15px] text-muted">
            Entrena tu voz, tu presencia y tu forma de argumentar, vender y negociar como cofundador y accionista, con casos reales de CAENE.
          </p>
          <p className="mt-3 text-[15px] font-semibold text-accent">Ir al Aula →</p>
        </Link>
        <Link to="/explorar/executive/laboratorio" className={`${tarjeta} ml-4 mt-2 border-l-2 border-l-accent/50`}>
          <h3 className="text-[16px] font-medium">🎙️ Laboratorio de voz</h3>
          <p className="mt-0.5 text-[14px] text-muted">Graba, mide tu velocidad y tus pausas, y compara con tu línea base.</p>
        </Link>

        <Link to="/explorar/ingles" className={`${tarjeta} mt-5 p-5`}>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Stark English Academy</p>
          <h3 className="mt-1 font-display text-[22px] font-semibold leading-snug">Del English I al C2</h3>
          <p className="mt-2 text-[15px] text-muted">
            Clases diarias en tres bloques, repasos espaciados, tus errores hasta resolverlos y JARVIS corrigiendo lo que escribes y lo que dices.
          </p>
          <p className="mt-3 text-[15px] font-semibold text-accent">Ir a la clase →</p>
        </Link>
        <Link to="/explorar/ingles/laboratorio" className={`${tarjeta} ml-4 mt-2 border-l-2 border-l-accent/50`}>
          <h3 className="text-[16px] font-medium">🎧 Laboratorio de inglés</h3>
          <p className="mt-0.5 text-[14px] text-muted">Habla en inglés, escúchate y deja que JARVIS te corrija.</p>
        </Link>
        <Link to="/explorar/catalogo" className={`${tarjeta} mt-5`}>
          <h3 className="text-[16px] font-medium">Catálogo verificado de herramientas de IA</h3>
          <p className="mt-0.5 text-[14px] text-muted">Qué incluyen tus suscripciones y qué hay gratis, con fecha de verificación.</p>
        </Link>
      </Grupo>

      <Grupo titulo="Lecturas">
        <Link to="/explorar/chronos" className="block rounded-2xl border border-accent/40 bg-card/70 p-5 hover:border-accent">
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Chronos</p>
          <h3 className="mt-1 font-display text-[22px] font-semibold leading-snug">Tu biblioteca personal</h3>
          <p className="mt-2 text-[15px] text-muted">Tus libros en un estante, dónde vas en cada uno, tus notas y citas, y lo esencial de cada libro procesado para aplicarlo.</p>
          <p className="mt-3 text-[15px] font-semibold text-accent">Abrir Chronos →</p>
        </Link>
      </Grupo>

      <Grupo titulo="Tu semana">
        <Link to="/revision" className="block rounded-2xl border border-accent/40 bg-card/70 p-5 hover:border-accent">
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">REVISIÓN SEMANAL</p>
          <h3 className="mt-1 font-display text-[22px] font-semibold leading-snug">Tu semana en una sola vista</h3>
          <p className="mt-2 text-[15px] text-muted">Cobros y pendientes de CAENE, tus gastos, tus horas de estudio y lo que hiciste, solo con cifras medidas.</p>
          <p className="mt-3 text-[15px] font-semibold text-accent">Abrir revisión →</p>
        </Link>
      </Grupo>

      <Grupo titulo="Finanzas">
        <Link to="/reactor" className="block rounded-2xl border border-accent/40 bg-card/70 p-5 hover:border-accent">
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">REACTOR</p>
          <h3 className="mt-1 font-display text-[22px] font-semibold leading-snug">Tus finanzas personales</h3>
          <p className="mt-2 text-[15px] text-muted">Cuánto puedes gastar hoy sin descuidar lo que vence, en qué se va tu dinero y tus sobres del mes.</p>
          <p className="mt-3 text-[15px] font-semibold text-accent">Abrir REACTOR →</p>
        </Link>
      </Grupo>

      <Grupo titulo="Criterio propio">
        <Link to="/explorar/expo" className="mb-2.5 block rounded-2xl border border-accent/40 bg-card/70 p-5 hover:border-accent">
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">EXPO</p>
          <h3 className="mt-1 font-display text-[22px] font-semibold leading-snug">Tu marca personal</h3>
          <p className="mt-2 text-[15px] text-muted">Metas de tu red, calendario de LinkedIn con borradores en tu voz, tu camino a speaker y los resultados de lo que publicas.</p>
          <p className="mt-3 text-[15px] font-semibold text-accent">Abrir EXPO →</p>
        </Link>
        <Link to="/explorar/ideas" className={tarjeta}>
          <h3 className="font-display text-[20px] font-semibold leading-snug">Mis ideas</h3>
          <p className="mt-1 text-[14px] text-muted">Para LinkedIn, conferencias, talleres y libro.</p>
        </Link>
      </Grupo>
    </>
  );
}

/** Ruta de 12 semanas: lista y detalle (/explorar/academia?semana=N). */
export function Academia() {
  const [semanaN] = useState(() => Number(new URLSearchParams(window.location.search).get('semana')) || null);
  const { progreso, estado, guardar, hechos } = useProgreso();
  const semana = RUTA.semanas.find((s) => s.n === semanaN);
  if (semana) return <DetalleSemana semana={semana} progreso={progreso} estado={estado} guardar={guardar} />;

  // Primera semana con actividades pendientes, para «continuar».
  const siguiente = RUTA.semanas.find((s) => hechos(itemsDe(s)) < itemsDe(s).length);
  return (
    <>
      <header className="pb-2 pt-6">
        <Link to="/explorar" className="text-[14px] text-accent">
          ← Mi espacio
        </Link>
        <h1 className="mt-2 font-display text-[30px] font-bold leading-tight">STARK Academy</h1>
        <p className="mt-1 text-[15px] text-muted">
          Tu programa de 12 meses para liderar la estrategia y la transformación con IA, con cursos gratuitos cada semana y proyectos reales.
        </p>
      </header>
      {estado === 'sin_sesion' && (
        <p className="mt-3 rounded-2xl border border-white/10 bg-surface p-4 text-[15px]">
          Puedes recorrer la ruta sin sesión. Para guardar tu avance y tus notas,{' '}
          <Link to="/perfil" className="text-accent underline">
            entra con tu passkey
          </Link>
          .
        </p>
      )}
      <Programa progreso={progreso} estado={estado} guardar={guardar} />

      <h2 className="mt-8 font-display text-[22px] font-semibold">Laboratorio práctico · 12 semanas</h2>
      <p className="mt-1 text-[14px] text-muted">{RUTA.nota} Cada módulo enlaza las semanas que le corresponden; tu avance se conserva.</p>
      <ol className="mt-4 space-y-3">
        {RUTA.semanas.map((s) => {
          const total = itemsDe(s).length;
          const h = hechos(itemsDe(s));
          return (
            <li key={s.n}>
              <Link
                to={`/explorar/academia?semana=${s.n}`}
                className={`block rounded-2xl border p-4 ${siguiente?.n === s.n ? 'border-accent/60 bg-card/70' : 'border-white/10 bg-surface'}`}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Semana {s.n}</span>
                  <span className="text-[13px] text-muted">{estado === 'ok' ? `${h}/${total}` : `${total} actividades`}</span>
                </div>
                <p className="mt-1 font-display text-[18px] font-semibold leading-snug">{s.titulo}</p>
                <p className="mt-1 text-[13px] text-muted">{s.rutas.map((r) => NOMBRE_RUTA[r]).join(' · ')}</p>
                {estado === 'ok' && (
                  <div className="mt-2">
                    <Barra valor={h} total={total} etiqueta={`Avance de la semana ${s.n}`} />
                  </div>
                )}
              </Link>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function DetalleSemana({
  semana: s,
  progreso,
  estado,
  guardar,
}: {
  semana: Semana;
  progreso: ReturnType<typeof useProgreso>['progreso'];
  estado: ReturnType<typeof useProgreso>['estado'];
  guardar: ReturnType<typeof useProgreso>['guardar'];
}) {
  const puedeGuardar = estado === 'ok';
  const e = s.ejercicio;
  const [nota, setNota] = useState(progreso[e.id]?.nota ?? '');
  const [aviso, setAviso] = useState('');
  const editada = useRef(false);
  useEffect(() => {
    if (!editada.current) setNota(progreso[e.id]?.nota ?? '');
  }, [progreso, e.id]);

  async function marcar(id: string, hecho: boolean) {
    try {
      await guardar(id, { hecho });
      setAviso(hecho ? 'Marcado como hecho.' : 'Marcado como pendiente.');
    } catch {
      setAviso('No se pudo guardar. Revisa tu conexión.');
    }
  }
  async function guardarNota() {
    try {
      await guardar(e.id, { nota });
      editada.current = false;
      setAviso('Nota guardada.');
    } catch {
      setAviso('No se pudo guardar la nota.');
    }
  }

  const casilla = (id: string, etiqueta: string) =>
    puedeGuardar ? (
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-[15px]">
        <input type="checkbox" checked={Boolean(progreso[id]?.hecho)} onChange={(ev) => void marcar(id, ev.target.checked)} className="h-5 w-5 accent-[var(--color-accent)]" />
        {etiqueta}
      </label>
    ) : null;

  return (
    <>
      <header className="pb-2 pt-6">
        <Link to="/explorar/academia" className="text-[14px] text-accent">
          ← Todas las semanas
        </Link>
        <p className="mt-3 text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">
          Semana {s.n} · {s.rutas.map((r) => NOMBRE_RUTA[r]).join(' · ')}
        </p>
        <h1 className="mt-1 font-display text-[28px] font-bold leading-tight">{s.titulo}</h1>
        <p className="mt-2 text-[16px] leading-relaxed">{s.objetivo}</p>
      </header>

      <section aria-labelledby="lecciones" className="mt-5">
        <h2 id="lecciones" className="font-display text-[20px] font-semibold">
          Para estudiar
        </h2>
        <ul className="mt-3 space-y-3">
          {s.lecciones.map((l) => (
            <li key={l.id} className="rounded-2xl border border-white/10 bg-surface p-4">
              <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
                {TIPO[l.tipo] ?? l.tipo} · {l.fuente} · {l.idioma === 'es' ? 'Español' : 'Inglés'}
              </p>
              <a
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 block font-display text-[17px] font-semibold leading-snug text-accent underline-offset-4 hover:underline"
              >
                {l.titulo}
                <span className="sr-only"> (se abre en otra pestaña)</span>
              </a>
              <p className="mt-1 text-[15px] leading-relaxed">{l.porque}</p>
              <p className="mt-1 text-[12px] text-muted">{verificadoTexto(l.verificado)}</p>
              {casilla(l.id, 'Lo estudié')}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="ejercicio" className="mt-6 rounded-2xl border border-accent/40 bg-card p-5">
        <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Ejercicio · {e.herramienta}</p>
        <h2 id="ejercicio" className="mt-1 font-display text-[20px] font-semibold">
          {e.titulo}
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-[15px] leading-relaxed">
          {e.pasos.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ol>
        <p className="mt-3 text-[15px]">
          <span className="font-semibold">Entregable: </span>
          {e.entregable}
        </p>
        <p className="mt-3 text-[13px] font-semibold uppercase tracking-[0.12em] text-muted">Está bien hecho si…</p>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-[15px]">
          {e.criterios.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        {puedeGuardar ? (
          <div className="mt-4">
            <label htmlFor="nota-ejercicio" className="text-[14px] font-semibold">
              Mis notas y resultado (privado)
            </label>
            <textarea
              id="nota-ejercicio"
              value={nota}
              maxLength={4000}
              rows={6}
              onChange={(ev) => {
                editada.current = true;
                setNota(ev.target.value);
              }}
              className="mt-1 w-full rounded-xl border border-white/15 bg-bg p-3 text-[16px] leading-relaxed focus:border-accent focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-between gap-3">
              <button type="button" onClick={() => void guardarNota()} className="min-h-11 rounded-full border border-accent/60 px-4 font-semibold text-accent">
                Guardar nota
              </button>
              {casilla(e.id, 'Ejercicio hecho')}
            </div>
          </div>
        ) : (
          <p className="mt-4 text-[14px] text-muted">
            Para guardar tus notas y marcar el ejercicio,{' '}
            <Link to="/perfil" className="text-accent underline">
              entra con tu passkey
            </Link>
            .
          </p>
        )}
        <p role="status" aria-live="polite" className="mt-2 min-h-5 text-[14px] text-accent">
          {aviso}
        </p>
      </section>

      <nav aria-label="Otras semanas" className="mt-6 flex justify-between gap-3">
        {s.n > 1 ? (
          <Link to={`/explorar/academia?semana=${s.n - 1}`} className="min-h-11 rounded-full border border-white/15 px-4 py-2.5 text-[15px]">
            ← Semana {s.n - 1}
          </Link>
        ) : (
          <span />
        )}
        {s.n < RUTA.semanas.length && (
          <Link to={`/explorar/academia?semana=${s.n + 1}`} className="min-h-11 rounded-full border border-white/15 px-4 py-2.5 text-[15px]">
            Semana {s.n + 1} →
          </Link>
        )}
      </nav>
    </>
  );
}
