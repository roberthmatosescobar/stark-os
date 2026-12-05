// STARK Academy · Programa anual: este mes, diagnóstico, cursos gratuitos de la semana, malla,
// evaluación mensual y portafolio. Lo personal (diagnóstico, evaluaciones, portafolio) es privado.
import { useState } from 'react';
import programa from '../data/academia-programa.json';
import { Link } from '../lib/router';
import { Volteable } from './Volteable';
import { fechaCorta, NOMBRE_TEMA, useBiblioteca, type Curso } from '../lib/biblioteca';
import { armarPrompt, traspasar, type Destino } from '../lib/traspaso';
import { RUTA } from '../lib/academia';

type Mes = { mes: string; tema: string; titulo: string; contenidos: string[]; proyecto: string; laboratorio: number[]; horas: number };
type Progreso = Record<string, { hecho: boolean; nota: string; actualizado: string }>;
type Guardar = (id: string, cambio: { hecho?: boolean; nota?: string }) => Promise<void>;

const P = programa as unknown as {
  nombre: string;
  perfil: string;
  horasSemana: number;
  meses: Mes[];
  competencias: { id: string; nombre: string; descripcion: string }[];
  evaluacion: { meta: number; criterios: { id: string; nombre: string; peso: number }[] };
  rutina: [string, string, string][];
};

const nombreMes = (m: string) => new Intl.DateTimeFormat('es-PE', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-15T12:00:00Z`));
const mesActual = () => new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 7);

function leerJson<T>(texto: string | undefined, porDefecto: T): T {
  try {
    return texto ? { ...porDefecto, ...JSON.parse(texto) } : porDefecto;
  } catch {
    return porDefecto;
  }
}

const tarjeta = 'rounded-2xl border border-white/10 bg-surface p-5';
const subtitulo = 'text-[12px] font-semibold uppercase tracking-[0.12em] text-accent';

function TarjetaCurso({ c }: { c: Curso }) {
  return (
    <Volteable
      titulo={c.titulo}
      frente={
        <>
          <p className={subtitulo}>
            {c.proveedor} · {c.nivel}
          </p>
          <h3 className="mt-1 font-display text-[18px] font-semibold leading-snug">{c.titulo}</h3>
          <p className="mt-1 text-[14px] text-muted">
            Gratis · {c.idioma === 'es' ? 'En español' : 'En inglés'} · {c.temas.map((t) => NOMBRE_TEMA[t] ?? t).join(' · ')}
          </p>
        </>
      }
      reverso={
        <>
          <h3 className="font-display text-[18px] font-semibold leading-snug">{c.titulo}</h3>
          <h4 className="mt-3 text-[13px] font-semibold uppercase tracking-wide text-accent">De qué trata</h4>
          <p className="mt-1 text-[15px] leading-relaxed">{c.resumen}</p>
          <h4 className="mt-3 text-[13px] font-semibold uppercase tracking-wide text-accent">Por qué te sirve</h4>
          <p className="mt-1 text-[15px] leading-relaxed">{c.utilidad}</p>
          {c.nota && <p className="mt-3 rounded-xl border border-white/15 p-3 text-[14px]">{c.nota}</p>}
          <a
            href={c.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 flex min-h-11 items-center justify-center rounded-full bg-accent px-4 text-[15px] font-semibold text-bg"
          >
            Ir al curso
          </a>
          <p className="mt-2 text-center text-[12px] text-muted">Enlace verificado el {fechaCorta(`${c.verificado}T12:00:00-05:00`)}</p>
        </>
      }
    />
  );
}

function Diagnostico({ progreso, guardar, privado }: { progreso: Progreso; guardar: Guardar; privado: boolean }) {
  const [aviso, setAviso] = useState('');
  const puntajes = P.competencias.map((c) => Number(progreso[`diag-${c.id}`]?.nota ?? NaN));
  const completos = puntajes.filter((x) => Number.isFinite(x)).length;
  async function pedir(destino: Destino) {
    const texto = armarPrompt({
      pedido: `Hazme un diagnóstico de mi nivel en estas 8 competencias para mi perfil de líder en estrategia y transformación con IA: ${P.competencias.map((c) => c.nombre).join('; ')}. Hazme 3 preguntas por competencia, de una en una, mezclando conceptos y casos prácticos de empresa. Al final dame un puntaje de 0 a 10 por competencia, con una línea que lo justifique, y mis 3 prioridades de estudio.`,
    });
    setAviso(await traspasar(destino, texto));
  }
  return (
    <section aria-labelledby="diagnostico" className={`mt-4 ${tarjeta}`}>
      <h2 id="diagnostico" className="font-display text-[20px] font-semibold">
        Diagnóstico de tus 8 competencias
      </h2>
      <p className="mt-1 text-[14px] text-muted">
        Hazlo con JARVIS en tu cuenta: te hace 24 preguntas y te da un puntaje por competencia. Luego anótalo aquí; es privado y sirve para ajustar el ritmo del programa.
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {(['claude', 'chatgpt', 'gemini'] as Destino[]).map((d) => (
          <button key={d} type="button" onClick={() => void pedir(d)} className="min-h-11 rounded-full border border-white/15 px-2 text-[14px] font-semibold">
            {d === 'claude' ? 'Claude' : d === 'chatgpt' ? 'ChatGPT' : 'Gemini'}
          </button>
        ))}
      </div>
      <p role="status" aria-live="polite" className="mt-2 min-h-5 text-[13px] text-muted">
        {aviso}
      </p>
      {privado ? (
        <ul className="mt-2 space-y-3" aria-label="Puntaje por competencia">
          {P.competencias.map((c, i) => (
            <li key={c.id}>
              <label className="flex items-baseline justify-between gap-2 text-[15px]" htmlFor={`diag-${c.id}`}>
                <span>{c.nombre}</span>
                <span className="text-[14px] font-semibold text-accent">{Number.isFinite(puntajes[i]) ? `${puntajes[i]}/10` : '—'}</span>
              </label>
              <input
                id={`diag-${c.id}`}
                type="range"
                min={0}
                max={10}
                step={1}
                value={Number.isFinite(puntajes[i]) ? puntajes[i] : 0}
                onChange={(e) => void guardar(`diag-${c.id}`, { nota: e.target.value, hecho: true })}
                className="mt-1 w-full accent-[var(--color-accent)]"
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[14px]">
          <Link to="/perfil" className="text-accent underline">
            Entra con tu passkey
          </Link>{' '}
          para guardar tu diagnóstico.
        </p>
      )}
      {privado && completos === P.competencias.length && (
        <p className="mt-3 text-[14px]">
          Promedio: <strong>{(puntajes.reduce((s, x) => s + x, 0) / puntajes.length).toFixed(1)}/10</strong>. Prioriza las competencias con menor puntaje.
        </p>
      )}
    </section>
  );
}

function Evaluacion({ mes, progreso, guardar }: { mes: Mes; progreso: Progreso; guardar: Guardar }) {
  const clave = `eval-${mes.mes}`;
  const base = Object.fromEntries(P.evaluacion.criterios.map((c) => [c.id, 0])) as Record<string, number>;
  const datos = leerJson<Record<string, number | string>>(progreso[clave]?.nota, { ...base, evidencia: '' });
  const total = Math.round(P.evaluacion.criterios.reduce((s, c) => s + (Number(datos[c.id]) || 0) * c.peso, 0) / 10);
  const [evidencia, setEvidencia] = useState(String(datos.evidencia ?? ''));
  const cambiar = (id: string, v: number | string) => void guardar(clave, { nota: JSON.stringify({ ...datos, [id]: v }), hecho: total >= P.evaluacion.meta });
  return (
    <section aria-labelledby="evaluacion" className={`mt-4 ${tarjeta}`}>
      <h2 id="evaluacion" className="font-display text-[20px] font-semibold">
        Evaluación de {nombreMes(mes.mes)}
      </h2>
      <p className="mt-1 text-[14px] text-muted">
        Meta: {P.evaluacion.meta}/100, con evidencia real (no solo autoevaluación). Pídele a JARVIS que te evalúe con tu proyecto y anota el resultado.
      </p>
      <p className="mt-3 font-display text-[32px] font-bold">
        {total}
        <span className="text-[18px] text-muted">/100</span>
      </p>
      <ul className="mt-2 space-y-3">
        {P.evaluacion.criterios.map((c) => (
          <li key={c.id}>
            <label htmlFor={`${clave}-${c.id}`} className="flex justify-between text-[15px]">
              <span>
                {c.nombre} <span className="text-muted">· {c.peso} %</span>
              </span>
              <span className="font-semibold text-accent">{Number(datos[c.id]) || 0}/10</span>
            </label>
            <input
              id={`${clave}-${c.id}`}
              type="range"
              min={0}
              max={10}
              value={Number(datos[c.id]) || 0}
              onChange={(e) => cambiar(c.id, Number(e.target.value))}
              className="mt-1 w-full accent-[var(--color-accent)]"
            />
          </li>
        ))}
      </ul>
      <label htmlFor={`${clave}-evidencia`} className="mt-3 block text-[14px]">
        Evidencia (enlace a tu proyecto, publicación o documento)
      </label>
      <input
        id={`${clave}-evidencia`}
        value={evidencia}
        onChange={(e) => setEvidencia(e.target.value)}
        onBlur={() => cambiar('evidencia', evidencia.slice(0, 500))}
        placeholder="https://…"
        className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-bg px-3 text-[16px]"
      />
    </section>
  );
}

function Portafolio({ progreso, guardar }: { progreso: Progreso; guardar: Guardar }) {
  const ESTADOS = ['Pendiente', 'En curso', 'Terminado'];
  return (
    <section aria-labelledby="portafolio" className={`mt-4 ${tarjeta}`}>
      <h2 id="portafolio" className="font-display text-[20px] font-semibold">
        Portafolio de proyectos
      </h2>
      <p className="mt-1 text-[14px] text-muted">Un proyecto por mes: es lo que demuestra tu especialización, más que los certificados.</p>
      <ol className="mt-3 space-y-3">
        {P.meses.map((m) => {
          const clave = `proy-${m.mes}`;
          const d = leerJson<{ estado: string; enlace: string }>(progreso[clave]?.nota, { estado: 'Pendiente', enlace: '' });
          return (
            <li key={m.mes} className="border-t border-white/10 pt-3 first:border-0 first:pt-0">
              <p className="text-[12px] uppercase tracking-wide text-muted">{nombreMes(m.mes)}</p>
              <p className="text-[15px] font-medium leading-snug">{m.proyecto}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label htmlFor={`${clave}-estado`} className="sr-only">
                  Estado de {m.proyecto}
                </label>
                <select
                  id={`${clave}-estado`}
                  value={d.estado}
                  onChange={(e) => void guardar(clave, { nota: JSON.stringify({ ...d, estado: e.target.value }), hecho: e.target.value === 'Terminado' })}
                  className="min-h-11 rounded-xl border border-white/15 bg-bg px-3 text-[15px]"
                >
                  {ESTADOS.map((e) => (
                    <option key={e}>{e}</option>
                  ))}
                </select>
                {d.enlace && (
                  <a href={d.enlace} target="_blank" rel="noopener noreferrer" className="text-[14px] text-accent underline">
                    Ver evidencia
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function Programa({ progreso, estado, guardar }: { progreso: Progreso; estado: string; guardar: Guardar }) {
  const actual = mesActual();
  const mes = P.meses.find((m) => m.mes === actual) ?? (actual < P.meses[0].mes ? P.meses[0] : P.meses[P.meses.length - 1]);
  const indice = P.meses.indexOf(mes);
  const privado = estado === 'ok';
  const { datos } = useBiblioteca();
  const proyectosHechos = P.meses.filter((m) => progreso[`proy-${m.mes}`]?.hecho).length;

  return (
    <>
      <section className="glow-border mt-4 rounded-2xl bg-card/70 p-5">
        <p className={subtitulo}>{P.nombre}</p>
        <p className="mt-1 text-[15px] text-muted">{P.perfil}</p>
        <p className="mt-2 text-[14px] text-muted">
          13 módulos · {P.horasSemana} horas por semana · Gasto adicional S/0 · Proyectos terminados: {proyectosHechos} de {P.meses.length}
        </p>
      </section>

      <section aria-labelledby="este-mes" className={`mt-4 ${tarjeta}`}>
        <p className={subtitulo}>
          Módulo {indice} · {nombreMes(mes.mes)} · {mes.horas} horas
        </p>
        <h2 id="este-mes" className="mt-1 font-display text-[22px] font-semibold leading-snug">
          {mes.titulo}
        </h2>
        <ul className="mt-2 space-y-1 text-[15px]">
          {mes.contenidos.map((c) => (
            <li key={c} className="flex gap-2">
              <span aria-hidden="true" className="text-accent">
                •
              </span>
              {c}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[15px]">
          <span className="font-semibold">Proyecto del mes:</span> {mes.proyecto}
        </p>
        {mes.laboratorio.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {mes.laboratorio.map((n) => (
              <Link key={n} to={`/explorar/academia?semana=${n}`} className="min-h-11 rounded-full border border-accent/50 px-4 py-2.5 text-[14px] font-medium text-accent">
                Laboratorio: {RUTA.semanas.find((s) => s.n === n)?.titulo ?? `semana ${n}`}
              </Link>
            ))}
          </div>
        )}
      </section>

      {mes.tema === 'diagnostico' && <Diagnostico progreso={progreso} guardar={guardar} privado={privado} />}

      <section aria-labelledby="cursos" className="mt-6">
        <h2 id="cursos" className="font-display text-[22px] font-semibold">
          Cursos gratuitos de la semana
        </h2>
        <p className="mt-1 text-[14px] text-muted">
          Elegidos cada lunes para el tema del mes y tu perfil de líder en estrategia y transformación con IA. Solo cursos gratuitos con el enlace comprobado.
        </p>
        {!datos ? (
          <p className="mt-2 text-muted">Cargando…</p>
        ) : datos.cursos.length === 0 ? (
          <p className="mt-2 text-muted">Los cursos de esta semana aún no están listos.</p>
        ) : (
          <div className="mt-3 space-y-3">
            {datos.cursos.map((c) => (
              <TarjetaCurso key={c.id} c={c} />
            ))}
          </div>
        )}
      </section>

      {mes.tema !== 'diagnostico' && <Diagnostico progreso={progreso} guardar={guardar} privado={privado} />}
      {privado && <Evaluacion mes={mes} progreso={progreso} guardar={guardar} />}

      <section aria-labelledby="malla" className="mt-6">
        <h2 id="malla" className="font-display text-[22px] font-semibold">
          Malla del programa
        </h2>
        <ol className="mt-3 space-y-2">
          {P.meses.map((m, i) => (
            <li key={m.mes}>
              <details className={`rounded-2xl border p-4 ${m === mes ? 'border-accent/60 bg-card/70' : 'border-white/10 bg-surface'}`} open={m === mes}>
                <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
                  <span>
                    <span className="block text-[12px] uppercase tracking-wide text-muted">
                      Módulo {i} · {nombreMes(m.mes)}
                    </span>
                    <span className="block font-display text-[17px] font-semibold leading-snug">{m.titulo}</span>
                  </span>
                  {progreso[`proy-${m.mes}`]?.hecho && <span className="text-[13px] text-accent">Proyecto ✓</span>}
                </summary>
                <ul className="mt-2 space-y-1 text-[14px] text-muted">
                  {m.contenidos.map((c) => (
                    <li key={c}>· {c}</li>
                  ))}
                </ul>
                <p className="mt-2 text-[14px]">Proyecto: {m.proyecto}</p>
              </details>
            </li>
          ))}
        </ol>
      </section>

      {privado && <Portafolio progreso={progreso} guardar={guardar} />}

      <section aria-labelledby="rutina" className={`mt-4 ${tarjeta}`}>
        <h2 id="rutina" className="font-display text-[20px] font-semibold">
          Tu rutina semanal ({P.horasSemana} horas)
        </h2>
        <table className="mt-3 w-full text-left text-[14px]">
          <tbody>
            {P.rutina.map(([dia, act, t]) => (
              <tr key={dia} className="border-t border-white/10">
                <th scope="row" className="py-2 pr-2 font-medium">
                  {dia}
                </th>
                <td className="py-2 pr-2">{act}</td>
                <td className="py-2 text-right text-muted">{t}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
