// Bloques interactivos del formato 2.0 (SEA y SAI): comprobación, tarjetas, tips, datos con fuente, ejercicios con rúbrica,
// errores típicos y «Úsalo hoy». El contenido viene del JSON de la clase; nunca se ejecuta ni se inserta como HTML.
import { useEffect, useState } from 'react';
import { leerBloque, type Comprueba, type Dato, type Ejercicio, type ErrorClase, type TarjetaClase, type Tip } from '../../worker/clase2';
import { api } from '../lib/api';
import { Link } from '../lib/router';
import { ejercicioDe } from '../lib/consigna';

export interface Ctx2 {
  claseId: string;
  progreso: Record<string, string>;
  marcar: (clave: string, valor: string | null) => void;
  practicas?: Record<string, number>;
}

const enlaceSeguro = (u?: string) => !!u && /^https:\/\//i.test(u);
const Caja = ({ color, titulo, children }: { color: string; titulo: string; children: React.ReactNode }) => (
  <section className={`mt-4 rounded-2xl border px-4 py-3 ${color}`}>
    <p className="text-[13px] font-semibold uppercase tracking-wide">{titulo}</p>
    {children}
  </section>
);

export function Bloque2({ lang, texto, ctx }: { lang: string; texto: string; ctx: Ctx2 }) {
  const b = leerBloque(lang, texto);
  if (typeof b === 'string')
    return (
      <p role="alert" className="mt-3 rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-[14px]">
        No pude mostrar este bloque: {b}
      </p>
    );
  switch (b.tipo) {
    case 'comprueba':
      return <BloqueComprueba d={b.datos} ctx={ctx} />;
    case 'tarjetas':
      return <BloqueTarjetas d={b.datos} ctx={ctx} />;
    case 'tip':
      return <BloqueTip d={b.datos} />;
    case 'dato':
      return <BloqueDato d={b.datos} />;
    case 'ejercicio':
      return <BloqueEjercicio d={b.datos} ctx={ctx} />;
    case 'errores':
      return <BloqueErrores d={b.datos} />;
    case 'usalo-hoy':
      return <BloqueUsaloHoy texto={b.datos.texto} ctx={ctx} />;
  }
}

function BloqueComprueba({ d, ctx }: { d: Comprueba; ctx: Ctx2 }) {
  const respondidas = d.preguntas.filter((p) => ctx.progreso[`cq:${d.id}.${p.id}`] !== undefined);
  const bien = respondidas.filter((p) => Number(ctx.progreso[`cq:${d.id}.${p.id}`]) === p.correcta).length;
  return (
    <Caja color="border-sky-400/40 bg-sky-500/5" titulo={`🧠 Comprueba lo aprendido${d.titulo ? ` · ${d.titulo}` : ''}`}>
      <p className="mt-1 text-[13px] text-muted">
        Responde sin mirar arriba: recordar es lo que fija la memoria. {respondidas.length}/{d.preguntas.length} respondidas
        {respondidas.length ? ` · ${bien} correctas` : ''}.
      </p>
      <ol className="mt-3 space-y-4">
        {d.preguntas.map((p, n) => {
          const clave = `cq:${d.id}.${p.id}`;
          const elegida = ctx.progreso[clave] === undefined ? null : Number(ctx.progreso[clave]);
          return (
            <li key={p.id}>
              <p className="text-[15px] font-medium">
                {n + 1}. {p.enunciado}
              </p>
              <div className="mt-2 grid gap-2">
                {p.opciones.map((o, i) => {
                  const marca = elegida === null ? '' : i === p.correcta ? 'border-emerald-400/70 bg-emerald-500/15' : i === elegida ? 'border-red-400/70 bg-red-500/15' : 'opacity-60';
                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={elegida !== null}
                      onClick={() => ctx.marcar(clave, String(i))}
                      className={`min-h-11 rounded-xl border border-white/15 px-3 py-2 text-left text-[14px] ${marca}`}
                    >
                      {o}
                    </button>
                  );
                })}
              </div>
              {elegida !== null && (
                <div className="mt-2 text-[14px]">
                  <p className={elegida === p.correcta ? 'text-emerald-300' : 'text-red-300'}>{elegida === p.correcta ? '✓ Correcto.' : '✗ No es esa.'}</p>
                  <p className="mt-1 whitespace-pre-wrap text-muted">{p.explicacion}</p>
                  <button type="button" className="mt-1 text-[13px] text-accent underline" onClick={() => ctx.marcar(clave, null)}>
                    Intentar de nuevo
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </Caja>
  );
}

function BloqueTarjetas({ d, ctx }: { d: TarjetaClase[]; ctx: Ctx2 }) {
  const [activas, setActivas] = useState<Set<string> | null>(null);
  const [estado, setEstado] = useState('');
  const [abierta, setAbierta] = useState<string | null>(null);
  useEffect(() => {
    api
      .get<{ activas: { id: string }[] }>(`/api/private/aula/clase/${ctx.claseId}/tarjetas`)
      .then((r) => setActivas(new Set(r.activas.map((a) => a.id))))
      .catch(() => setActivas(new Set()));
  }, [ctx.claseId]);
  const faltan = d.filter((t) => !activas?.has(t.id));
  const añadir = async () => {
    setEstado('Añadiendo…');
    try {
      const r = await api.post<{ añadidas: number; primer_repaso: string }>(`/api/private/aula/clase/${ctx.claseId}/tarjetas`, { ids: d.map((t) => t.id) });
      setActivas(new Set([...(activas ?? []), ...d.map((t) => t.id)]));
      setEstado(`Listo: ${r.añadidas} tarjetas en tu repaso. La primera vuelta es el ${r.primer_repaso}.`);
    } catch (e) {
      setEstado(e instanceof Error ? e.message : 'No pude añadirlas.');
    }
  };
  return (
    <Caja color="border-violet-400/40 bg-violet-500/5" titulo={`🗂️ Tarjetas de repaso (${d.length})`}>
      <ul className="mt-2 space-y-2">
        {d.map((t) => (
          <li key={t.id}>
            <button type="button" onClick={() => setAbierta(abierta === t.id ? null : t.id)} className="w-full rounded-xl border border-white/10 px-3 py-2 text-left text-[14px]">
              <span className="font-medium">{t.frente}</span>
              {abierta === t.id ? <span className="mt-1 block whitespace-pre-wrap text-muted">{t.reverso}</span> : <span className="ml-2 text-[12px] text-muted">toca para ver</span>}
            </button>
          </li>
        ))}
      </ul>
      {activas && faltan.length > 0 ? (
        <button type="button" onClick={añadir} className="mt-3 min-h-11 w-full rounded-xl bg-accent px-3 font-semibold text-black">
          Añadir {faltan.length === d.length ? 'estas tarjetas' : `las ${faltan.length} que faltan`} a mi repaso diario
        </button>
      ) : activas ? (
        <p className="mt-3 text-[13px] text-emerald-300">✓ Ya están en tu repaso diario.</p>
      ) : null}
      {estado && <p className="mt-2 text-[13px] text-muted">{estado}</p>}
    </Caja>
  );
}

function Fuente({ fuente, url }: { fuente?: string; url?: string }) {
  if (!fuente) return null;
  return (
    <p className="mt-2 text-[12px] text-muted">
      Fuente:{' '}
      {enlaceSeguro(url) ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="text-accent underline">
          {fuente}
        </a>
      ) : (
        fuente
      )}
    </p>
  );
}

function BloqueTip({ d }: { d: Tip }) {
  return (
    <Caja color="border-amber-400/40 bg-amber-500/5" titulo="💡 Tip">
      <p className="mt-1 whitespace-pre-wrap text-[15px]">{d.texto}</p>
      <Fuente fuente={d.fuente} url={d.url} />
    </Caja>
  );
}

function BloqueDato({ d }: { d: Dato }) {
  return (
    <Caja color="border-teal-400/40 bg-teal-500/5" titulo="📊 Dato">
      <p className="mt-1 whitespace-pre-wrap text-[15px]">{d.texto}</p>
      <Fuente fuente={d.fuente} url={d.url} />
    </Caja>
  );
}

function BloqueEjercicio({ d, ctx }: { d: Ejercicio; ctx: Ctx2 }) {
  const [verPista, setVerPista] = useState(false);
  const [verSolucion, setVerSolucion] = useState(false);
  const niveles = d.rubrica.map((_, i) => ctx.progreso[`rub:${d.id}.${i}`]);
  const evaluados = niveles.filter((n) => n !== undefined).length;
  const puntos = niveles.reduce((a, n) => a + (n === undefined ? 0 : Number(n) + 1), 0);
  const maximo = d.rubrica.reduce((a, c) => a + c.niveles.length, 0);
  const hecho = ctx.progreso[`ej:${d.id}`] === '1';
  const nombreLab = d.lab === 'voz' ? ejercicioDe(d.titulo) : d.titulo;
  const veces = ctx.practicas?.[nombreLab] ?? 0;
  const lab =
    d.lab === 'voz'
      ? { to: `/explorar/executive/laboratorio?clase=${encodeURIComponent(ctx.claseId)}&ejercicio=${encodeURIComponent(nombreLab)}`, txt: '🎙️ Grabar en el Laboratorio de voz' }
      : d.lab === 'ia'
        ? { to: `/explorar/ia/laboratorio?clase=${encodeURIComponent(ctx.claseId)}&ejercicio=${encodeURIComponent(d.titulo)}`, txt: '🧪 Practicar en el Laboratorio de IA' }
        : null;
  return (
    <Caja color="border-accent/50 bg-accent/5" titulo={`🏋️ Ejercicio · ${d.minutos} min`}>
      <p className="mt-1 text-[16px] font-semibold">{d.titulo}</p>
      <p className="mt-2 whitespace-pre-wrap text-[15px]">{d.consigna}</p>
      {d.pasos && (
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-[14px]">
          {d.pasos.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ol>
      )}
      {lab && (
        <Link to={lab.to} className="mt-3 flex min-h-11 items-center justify-between rounded-xl border border-accent/50 px-3 text-[14px] text-accent">
          <span>{lab.txt}</span>
          <span className="text-[12px] text-muted">{veces ? `${veces} guardadas` : 'aún sin prácticas'}</span>
        </Link>
      )}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => setVerPista(!verPista)} className="min-h-10 flex-1 rounded-xl border border-white/15 text-[14px]">
          {verPista ? 'Ocultar pista' : 'Ver pista'}
        </button>
        <button type="button" onClick={() => setVerSolucion(!verSolucion)} className="min-h-10 flex-1 rounded-xl border border-white/15 text-[14px]">
          {verSolucion ? 'Ocultar modelo' : 'Ver respuesta modelo'}
        </button>
      </div>
      {verPista && <p className="mt-2 whitespace-pre-wrap rounded-xl bg-white/5 p-3 text-[14px]">{d.pista}</p>}
      {verSolucion && <p className="mt-2 whitespace-pre-wrap rounded-xl bg-white/5 p-3 text-[14px]">{d.solucion}</p>}
      <div className="mt-4">
        <p className="text-[14px] font-semibold">Evalúate con la rúbrica</p>
        <p className="text-[12px] text-muted">Elige con honestidad el nivel que alcanzaste en cada criterio.</p>
        {d.rubrica.map((c, i) => (
          <fieldset key={i} className="mt-3">
            <legend className="text-[14px] font-medium">{c.criterio}</legend>
            <div className="mt-1 grid gap-1">
              {c.niveles.map((n, j) => {
                const sel = niveles[i] === String(j);
                return (
                  <button
                    key={j}
                    type="button"
                    aria-label={`Nivel ${j + 1}: ${n}`}
                    aria-pressed={sel}
                    onClick={() => ctx.marcar(`rub:${d.id}.${i}`, sel ? null : String(j))}
                    className={`min-h-10 rounded-lg border px-3 py-1.5 text-left text-[13px] ${sel ? 'border-accent bg-accent/15' : 'border-white/10'}`}
                  >
                    <span className="mr-2 font-semibold">{j + 1}</span>
                    {n}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
        <p className="mt-2 text-[13px] text-muted">
          {evaluados === d.rubrica.length ? `Tu puntaje: ${puntos} de ${maximo}.` : `Faltan ${d.rubrica.length - evaluados} criterios por evaluar.`}
        </p>
      </div>
      <label className="mt-3 flex items-center gap-2 text-[14px]">
        <input type="checkbox" checked={hecho} onChange={() => ctx.marcar(`ej:${d.id}`, hecho ? null : '1')} className="h-5 w-5 accent-[var(--color-accent)]" />
        Ejercicio completado
      </label>
    </Caja>
  );
}

function BloqueErrores({ d }: { d: ErrorClase[] }) {
  return (
    <Caja color="border-red-400/40 bg-red-500/5" titulo="⚠️ Errores típicos">
      <ul className="mt-2 space-y-3">
        {d.map((e, i) => (
          <li key={i} className="text-[14px]">
            <p>
              <span className="text-red-300">✗ </span>
              {e.mal}
            </p>
            <p>
              <span className="text-emerald-300">✓ </span>
              {e.bien}
            </p>
            <p className="text-muted">{e.por_que}</p>
          </li>
        ))}
      </ul>
    </Caja>
  );
}

function BloqueUsaloHoy({ texto, ctx }: { texto: string; ctx: Ctx2 }) {
  const clave = 'hoy:usalo';
  const hecho = ctx.progreso[clave] === '1';
  return (
    <Caja color="border-emerald-400/40 bg-emerald-500/5" titulo="🚀 Úsalo hoy">
      <p className="mt-1 whitespace-pre-wrap text-[15px]">{texto}</p>
      <label className="mt-2 flex items-center gap-2 text-[14px]">
        <input type="checkbox" checked={hecho} onChange={() => ctx.marcar(clave, hecho ? null : '1')} className="h-5 w-5 accent-[var(--color-accent)]" />
        Lo hice hoy
      </label>
    </Caja>
  );
}
