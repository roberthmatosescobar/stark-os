// 0.53 Ritmo de hoy: lo primero que ves en Hoy. 0.74.2: arriba, un solo dato protagonista (metas cumplidas) y su lista;
// luego tu mañana (rutina guiada con racha) y el briefing.
// La rutina se oculta cuando está completa o pasado el mediodía, para no estorbar el resto del día.
import { useEffect, useState } from 'react';
import { Link } from '../lib/router';
import { ApiError } from '../lib/api';
import { COLOR_NIVEL, NOMBRE_META, ritmoApi, type Meta, type Ritmo } from '../lib/ritmo';
import { capturaApi } from '../lib/captura';

const caja = 'mt-4 rounded-2xl border border-white/10 bg-surface p-4';
const titulo = 'text-nota font-semibold uppercase tracking-[0.14em] text-muted';
const horaLima = () => Number(new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: 'numeric', hour12: false }).format(new Date()));

function Check({ hecho }: { hecho: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-nota font-semibold ${hecho ? 'border-accent bg-accent text-bg' : 'border-white/25'}`}
    >
      {hecho ? '✓' : ''}
    </span>
  );
}

function FilaMeta({ meta, cambiar }: { meta: Meta; cambiar: (m: Meta, c: { texto?: string; hecha?: boolean }) => void }) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(meta.texto);
  return (
    <li className="flex items-start gap-4 py-2">
      <button type="button" onClick={() => cambiar(meta, { hecha: !meta.hecha })} aria-label={`${meta.hecha ? 'Desmarcar' : 'Marcar'} meta de ${NOMBRE_META[meta.tipo]}`} className="mt-1 min-h-6">
        <Check hecho={meta.hecha} />
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-nota font-semibold uppercase tracking-[0.1em] text-accent">{NOMBRE_META[meta.tipo]}</p>
        {editando ? (
          <form
            className="mt-1 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (texto.trim()) cambiar(meta, { texto: texto.trim() });
              setEditando(false);
            }}
          >
            <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={160} aria-label={`Meta de ${NOMBRE_META[meta.tipo]}`} className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/15 bg-bg px-4 text-cuerpo" autoFocus />
            <button type="submit" className="min-h-11 rounded-full bg-accent px-4 text-cuerpo font-semibold text-bg">Guardar</button>
          </form>
        ) : (
          <>
            <Link to={meta.enlace} className={`block text-cuerpo leading-snug ${meta.hecha ? 'text-muted line-through' : ''}`}>
              {meta.texto}
            </Link>
            <button type="button" onClick={() => setEditando(true)} className="mt-1 min-h-8 text-nota text-muted">
              Cambiar
            </button>
          </>
        )}
      </div>
    </li>
  );
}

export function RitmoDeHoy() {
  const [r, setR] = useState<Ritmo | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [aviso, setAviso] = useState('');
  const [porConfirmar, setPorConfirmar] = useState(0);
  useEffect(() => {
    capturaApi
      .bandeja()
      .then((b) => setPorConfirmar(b.pendientes.length))
      .catch(() => undefined);
    ritmoApi
      .estado()
      .then((d) => (setR(d), setEstado('ok')))
      .catch((e) => setEstado(e instanceof ApiError && e.status === 401 ? 'sin_sesion' : 'error'));
  }, []);
  const hacer = (p: Promise<Ritmo>) =>
    p.then((d) => (setR(d), setAviso(''))).catch((e) => setAviso(e instanceof ApiError ? e.message : 'No se pudo guardar.'));

  if (estado === 'sin_sesion' || estado === 'error') return null; // Las demás tarjetas de Hoy ya explican cómo entrar.
  if (!r) return <p className="mt-4 text-cuerpo text-muted">Preparando tu día…</p>;

  const hechos = new Set(r.rutina.hechos);
  const mostrarRutina = !r.rutina.completa && horaLima() < 12;
  const cumplidas = r.metas.filter((m) => m.hecha).length;
  const faltan = r.metas.filter((m) => !m.hecha).map((m) => NOMBRE_META[m.tipo]);
  const estadoDia =
    cumplidas === 3
      ? 'Día cumplido: tus tres metas están hechas.'
      : `Te ${faltan.length === 1 ? 'falta' : 'faltan'} ${faltan.length === 1 ? faltan[0] : `${faltan.slice(0, -1).join(', ')} y ${faltan.at(-1)}`}.`;
  return (
    <>
      {/* Diseño 2.0 · un solo dato protagonista: cuántas de tus tres metas llevas hoy. */}
      <section aria-label="Metas de hoy" className="mt-6">
        <p className="flex items-baseline gap-2">
          <span className="font-display text-heroe font-medium tracking-tight">{cumplidas}</span>
          <span className="text-sub text-muted">de 3 metas</span>
        </p>
        <p className="mt-2 text-cuerpo text-muted">{estadoDia}</p>
        <div className="mt-4 grid grid-cols-3 gap-2" aria-hidden="true">
          {r.metas.map((m) => (
            <span key={m.tipo} className={`h-1 rounded-full ${m.hecha ? 'bg-accent shadow-[0_0_12px_rgb(var(--acento-rgb)/0.55)]' : 'bg-white/10'}`} />
          ))}
        </div>
      </section>

      <section aria-label="Tus tres metas" className="mt-6">
        <h2 className={titulo}>Tus tres metas</h2>
        <ul className="mt-2 divide-y divide-white/5">
          {r.metas.map((m) => (
            <FilaMeta key={`${m.tipo}-${m.texto}`} meta={m} cambiar={(meta, c) => hacer(ritmoApi.meta(meta.tipo, c))} />
          ))}
        </ul>
      </section>

      {mostrarRutina ? (
        <section aria-label="Tu mañana" className={caja}>
          <div className="flex items-baseline justify-between gap-4">
            <h2 className={titulo}>Tu mañana</h2>
            <span className="text-nota text-muted">
              {hechos.size} de {r.rutina.pasos.length}
              {r.rutina.racha > 0 ? ` · racha ${r.rutina.racha}` : ''}
            </span>
          </div>
          <ul className="mt-2">
            {r.rutina.pasos.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => hacer(ritmoApi.paso(p.id))} className="flex min-h-11 w-full items-center gap-4 py-1 text-left">
                  <Check hecho={hechos.has(p.id)} />
                  <span className={`flex-1 text-cuerpo ${hechos.has(p.id) ? 'text-muted line-through' : ''}`}>{p.titulo}</span>
                  {p.minutos > 0 && <span className="text-nota text-muted">{p.minutos} min</span>}
                </button>
                {p.id.startsWith('ejercicio') && !hechos.has(p.id) && (
                  <Link to="/explorar/mark" className="mb-1 ml-10 inline-flex min-h-9 items-center text-cuerpo font-medium text-accent">
                    Entrenar con MARK →
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : (
        r.rutina.completa && (
          <p className="mt-4 text-cuerpo text-muted">
            Mañana completa{r.rutina.racha > 1 ? ` · ${r.rutina.racha} días seguidos` : ''}.
          </p>
        )
      )}

      {(porConfirmar > 0 || horaLima() >= 20) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {porConfirmar > 0 && (
            <Link to="/capturar" className="inline-flex min-h-11 items-center rounded-full border border-accent/50 px-4 text-cuerpo font-medium text-accent">
              Bandeja: {porConfirmar} por confirmar
            </Link>
          )}
          {horaLima() >= 20 && (
            <Link to="/cierre" className="inline-flex min-h-11 items-center rounded-full bg-accent px-4 text-cuerpo font-semibold text-bg">
              Cierra tu día
            </Link>
          )}
        </div>
      )}

      <section aria-label="Briefing" className={caja}>
        <div className="flex items-baseline justify-between gap-4">
          <h2 className={titulo}>Briefing</h2>
          <button type="button" onClick={() => hacer(ritmoApi.actualizar())} className="min-h-8 text-cuerpo font-medium text-accent">
            Actualizar
          </button>
        </div>
        <div className="mt-2 space-y-4">
          {r.tarjetas.map((t) => (
            <article key={t.id} className="rounded-xl bg-bg/60 p-4">
              <div className="flex items-center gap-2">
                {t.nivel && <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLOR_NIVEL[t.nivel] }} aria-hidden="true" />}
                <h3 className="text-cuerpo font-semibold">{t.titulo}</h3>
              </div>
              <p className="mt-1 text-cuerpo text-muted">{t.texto}</p>
              {t.items && t.items.length > 0 && (
                <ul className="mt-1 space-y-1 text-cuerpo">
                  {t.items.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              )}
              <div className="mt-2 flex items-center gap-4 text-nota">
                {t.enlace && (
                  <Link to={t.enlace} className="font-medium text-accent">
                    Abrir →
                  </Link>
                )}
                <span className="flex-1" />
                {r.util[t.id] ? (
                  <span className="text-muted">{r.util[t.id] > 0 ? 'Marcada útil' : 'Marcada no útil'}</span>
                ) : (
                  <>
                    <button type="button" onClick={() => hacer(ritmoApi.util(t.id, 1))} className="min-h-8 text-muted">Útil</button>
                    <button type="button" onClick={() => hacer(ritmoApi.util(t.id, -1))} className="min-h-8 text-muted">No útil</button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>
      {aviso && <p role="alert" className="mt-2 text-cuerpo text-red-300">{aviso}</p>}
    </>
  );
}
