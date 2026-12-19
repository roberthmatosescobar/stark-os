// Lecturas graduadas (0.27): textos originales por nivel con glosario, audio británico y preguntas corregidas en el servidor.
// El tiempo de lectura cuenta como input (comprensión) en el bloque de escucha.
import { useEffect, useState } from 'react';
import { Link } from '../lib/router';
import { BASE_INGLES, inglesApi, uid, useTiempoReal, type LecturaSinRespuestas, type ResumenLectura } from '../lib/ingles';
import { Escuchar } from './ActividadIngles';
import { PalabrasTocables } from './HablaIngles';
import { GuardarFrase } from './CuadernoIngles';

const caja = 'mt-3 rounded-2xl border border-white/10 bg-card/70 p-4';

export function ListaLecturas() {
  const [lista, setLista] = useState<ResumenLectura[] | null>(null);
  const [aviso, setAviso] = useState('');
  useEffect(() => {
    inglesApi
      .lecturas()
      .then((r) => setLista(r.lecturas))
      .catch((e) => setAviso(e instanceof Error ? e.message : 'No se pudo cargar.'));
  }, []);
  return (
    <section aria-label="Lecturas graduadas" className={caja} data-testid="ingles-lecturas">
      <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Lecturas graduadas</p>
      <p className="mt-1 text-[14px] text-muted">Textos a tu nivel para leer mucho y con gusto: si entiendes casi todo, aprendes lo poco que falta sin esfuerzo. Toca cualquier palabra para ver su significado.</p>
      {aviso && <p role="alert" className="mt-2 text-[14px] text-amber-200">{aviso}</p>}
      {lista && !lista.length && <p className="mt-2 text-[14px] text-muted">Aún no hay lecturas cargadas.</p>}
      <ul className="mt-1 divide-y divide-white/5">
        {lista?.map((l) => (
          <li key={l.id}>
            <Link to={`${BASE_INGLES}?tab=practica&lectura=${l.id}`} className="flex min-h-14 items-center gap-3 py-2">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent/15 text-[12px] font-semibold text-accent">{l.nivel}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px]" lang="en-GB">
                  {l.titulo}
                </span>
                <span className="block text-[13px] text-muted">
                  {l.tema} · {l.palabras} palabras{l.veces ? ` · leída ${l.veces} ${l.veces === 1 ? 'vez' : 'veces'} · mejor ${l.mejor}%` : ''}
                </span>
              </span>
              <span aria-hidden="true" className="text-accent">›</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function LecturaVista({ id }: { id: string }) {
  const [l, setL] = useState<LecturaSinRespuestas | null>(null);
  const [resp, setResp] = useState<Record<string, number>>({});
  const [r, setR] = useState<Awaited<ReturnType<typeof inglesApi.lecturaHecha>> | null>(null);
  const [aviso, setAviso] = useState('');
  const ms = useTiempoReal('LECTURAS', id);
  useEffect(() => {
    inglesApi
      .lectura(id)
      .then((x) => setL(x.lectura))
      .catch((e) => setAviso(e instanceof Error ? e.message : 'No se pudo cargar.'));
  }, [id]);
  if (aviso && !l) return <p role="alert" className="mt-4 text-red-300">{aviso}</p>;
  if (!l) return <p role="status" className="mt-8 text-center text-muted">Cargando la lectura…</p>;
  const resultado = (pid: string) => r?.resultado.find((x) => x.id === pid);
  return (
    <article>
      <header className="pt-4">
        <Link to={`${BASE_INGLES}?tab=practica`} className="text-[14px] text-accent">
          ← Práctica
        </Link>
        <p className="mt-3 text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">
          Lectura graduada · {l.nivel} · {l.tema}
        </p>
        <h1 className="mt-1 font-display text-[26px] font-bold leading-tight" lang="en-GB">
          {l.titulo}
        </h1>
        <p className="mt-1 text-[13px] text-muted">⏱ {Math.floor(ms / 60_000)} min leyendo · cuenta como input</p>
      </header>
      <section aria-label="Texto" className={caja}>
        <p className="text-[13px] text-muted">1. Léela una vez completa sin detenerte. 2. Escúchala mientras la vuelves a leer. 3. Responde.</p>
        <div className="mt-2 space-y-3 text-[17px] leading-relaxed">
          {l.texto.split(/\n{2,}/).map((p, i) => (
            <p key={i}>
              <PalabrasTocables texto={p.replace(/\n/g, ' ')} />
            </p>
          ))}
        </div>
        <div className="mt-3">
          <Escuchar id={`lectura-${l.id}`} texto={l.texto.replace(/\n+/g, ' ')} etiqueta="Escuchar la lectura" />
        </div>
      </section>
      {l.glosario.length > 0 && (
        <details className={caja}>
          <summary className="cursor-pointer text-[15px] font-semibold">Glosario ({l.glosario.length})</summary>
          <ul className="mt-2 space-y-1.5">
            {l.glosario.map((g) => (
              <li key={g.en} className="flex items-center justify-between gap-2 text-[15px]">
                <span>
                  <span lang="en-GB" className="font-medium">
                    {g.en}
                  </span>{' '}
                  <span className="text-muted">· {g.es}</span>
                </span>
                <GuardarFrase en={g.en} es={g.es} origen="lectura" nota={`De «${l.titulo}»`} />
              </li>
            ))}
          </ul>
        </details>
      )}
      <section aria-label="Preguntas" className={caja}>
        <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Comprensión</p>
        <ol className="mt-2 space-y-4">
          {l.preguntas.map((p, k) => {
            const x = resultado(p.id);
            return (
              <li key={p.id}>
                <p className="text-[16px] font-medium" lang="en-GB">
                  {k + 1}. {p.enunciado}
                </p>
                <div className="mt-1.5 grid gap-1.5">
                  {p.opciones.map((o, i) => (
                    <button
                      key={i}
                      type="button"
                      disabled={!!r}
                      aria-pressed={resp[p.id] === i}
                      onClick={() => setResp({ ...resp, [p.id]: i })}
                      className={`min-h-11 rounded-xl border px-3 text-left text-[15px] ${
                        x && i === x.correcta ? 'border-emerald-400/70 bg-emerald-400/10' : x && i === x.elegida ? 'border-red-400/70 bg-red-400/10' : resp[p.id] === i ? 'border-accent bg-accent/10' : 'border-white/15'
                      }`}
                      lang="en-GB"
                    >
                      {o}
                    </button>
                  ))}
                </div>
                {x && <p className="mt-1 text-[14px] text-muted">{x.explicacion}</p>}
              </li>
            );
          })}
        </ol>
        {!r ? (
          <button
            type="button"
            disabled={Object.keys(resp).length < l.preguntas.length}
            onClick={async () => {
              setAviso('');
              try {
                setR(await inglesApi.lecturaHecha(l.id, { cliente_id: uid(), respuestas: resp }));
              } catch (e) {
                setAviso(e instanceof Error ? e.message : 'No se pudo enviar.');
              }
            }}
            className="mt-4 min-h-12 w-full rounded-full bg-accent font-semibold text-bg disabled:opacity-50"
          >
            Comprobar respuestas
          </button>
        ) : (
          <p role="status" className="mt-4 text-[16px] font-semibold">
            {r.aciertos} de {r.total} correctas.{r.aciertos === r.total ? ' Muy bien.' : ' Vuelve al texto y busca dónde estaba cada respuesta.'}
          </p>
        )}
        {aviso && <p role="alert" className="mt-2 text-[14px] text-amber-200">{aviso}</p>}
      </section>
      <p className="mt-3 text-[12px] text-muted">{l.fuente}</p>
    </article>
  );
}
