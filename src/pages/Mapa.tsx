// 0.62 Mapa de autoridad (Mostrar › Mapa de autoridad): las siete dimensiones de la estrategia contra su meta a
// diciembre de 2027, calculadas con tus datos. Lo que STARK OS no registra queda vacío y lo dice; nada se estima.
import { useEffect, useState } from 'react';
import { Link } from '../lib/router';
import { ApiError } from '../lib/api';
import { mapaApi, type Dimension, type EstadoDim, type EventoDictado, type Mapa as Datos } from '../lib/mapa';

const caja = 'mt-4 rounded-2xl border border-white/10 bg-surface p-4';
const h2 = 'text-[12px] font-semibold uppercase tracking-[0.14em] text-muted';
const campo = 'mt-1 w-full rounded-xl border border-white/15 bg-bg px-3 py-2 text-[15px]';
const botonSec = 'min-h-10 rounded-full border border-white/15 px-3 text-[14px] disabled:opacity-60';
const ESTADO: Record<EstadoDim, { icono: string; texto: string }> = {
  sin_medir: { icono: '○', texto: 'Sin medir' },
  linea_base: { icono: '◔', texto: 'Midiendo línea base' },
  inicial: { icono: '◔', texto: 'Inicial' },
  avanza: { icono: '◑', texto: 'Avanza' },
  logrado: { icono: '●', texto: 'Logrado' },
};
const pct = (p: number) => `${Math.round(p * 100)} %`;

export function Mapa() {
  const [d, setD] = useState<Datos | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    mapaApi
      .ver()
      .then((x) => (setD(x), setEstado('ok')))
      .catch((e) => setEstado(e instanceof ApiError && e.status === 401 ? 'sin_sesion' : 'error'));
  }, []);
  const hacer = (p: Promise<Datos>, ok: string, siOk?: () => void) => {
    setOcupado(true);
    return p
      .then((x) => (setD(x), setAviso(ok), siOk?.()))
      .catch((e) => setAviso(e instanceof ApiError ? e.message : 'No se pudo guardar.'))
      .finally(() => setOcupado(false));
  };
  return (
    <>
      <header className="pt-6">
        <Link to="/mostrar" className="text-[14px] text-accent">
          ← Mostrar
        </Link>
        <h1 className="mt-2 font-display text-[32px] font-semibold leading-tight">Mapa de autoridad</h1>
        <p className="mt-1 text-muted">Las siete dimensiones de tu estrategia contra su meta a diciembre de 2027, calculadas con tus datos. Se mide evidencia, no apariencia.</p>
      </header>
      {estado === 'sin_sesion' && (
        <p className="mt-5 text-[15px] text-muted">
          El mapa es privado.{' '}
          <Link to="/perfil" className="text-accent">
            Entra con tu passkey
          </Link>
          .
        </p>
      )}
      {estado === 'error' && <p className="mt-5 text-[15px] text-muted">No se pudo cargar el mapa.</p>}
      {aviso && (
        <p role="status" className="mt-3 text-[14px] text-accent">
          {aviso}
        </p>
      )}
      {d && (
        <>
          <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[
              ['Avance promedio', d.resumen.promedio === null ? '—' : pct(d.resumen.promedio)],
              ['Dimensiones medidas', `${d.resumen.medidas} de 7`],
              ['Metas logradas', d.resumen.logradas],
            ].map(([n, v]) => (
              <div key={n as string} className="rounded-xl border border-white/10 bg-surface px-2 py-2.5">
                <dd className="font-display text-[22px] font-semibold">{v}</dd>
                <dt className="text-[11px] leading-tight text-muted">{n}</dt>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-[12px] text-muted">El promedio solo usa las dimensiones que se pueden medir hoy.</p>
          <section aria-label="Las siete dimensiones" className={caja}>
            <h2 className={h2}>Avance hacia cada meta</h2>
            <ul className="mt-2 space-y-3">
              {d.dimensiones.map((x) => (
                <FilaMedidor key={x.id} x={x} tendencia={d.tendencia} />
              ))}
            </ul>
          </section>
          {d.dimensiones.map((x) => (
            <Detalle key={x.id} x={x} />
          ))}
          <Evaluaciones eventos={d.eventos} ocupado={ocupado} hacer={hacer} />
          <Menciones d={d} ocupado={ocupado} hacer={hacer} />
          <details className={caja}>
            <summary className="min-h-8 cursor-pointer text-[15px] font-medium">Tabla de datos</summary>
            <table className="mt-2 w-full text-left text-[13px]">
              <thead className="text-muted">
                <tr>
                  <th className="py-1 font-normal">Dimensión</th>
                  <th className="py-1 font-normal">Meta</th>
                  <th className="py-1 text-right font-normal">Avance</th>
                </tr>
              </thead>
              <tbody>
                {d.dimensiones.map((x) => (
                  <tr key={x.id} className="border-t border-white/5">
                    <td className="py-1.5 pr-2">{x.nombre}</td>
                    <td className="py-1.5 pr-2 text-muted">{x.meta}</td>
                    <td className="py-1.5 text-right">{x.progreso === null ? 'sin medir' : pct(x.progreso)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </>
  );
}

function FilaMedidor({ x, tendencia }: { x: Dimension; tendencia: Datos['tendencia'] }) {
  const e = ESTADO[x.estado];
  const previa = tendencia.length > 1 ? tendencia[0].datos[x.id] : null;
  const cambio = x.progreso !== null && previa !== null && previa !== undefined ? x.progreso - previa : null;
  return (
    <li>
      <div className="flex items-baseline justify-between gap-2">
        <a href={`#dim-${x.id}`} className="text-[15px] font-medium">
          {x.nombre}
        </a>
        <span className="shrink-0 text-[14px]">
          {x.progreso === null ? <span className="text-muted">sin medir</span> : pct(x.progreso)}
          {cambio ? <span className="ml-1 text-[12px] text-muted">({cambio > 0 ? '+' : ''}{Math.round(cambio * 100)} pts)</span> : null}
        </span>
      </div>
      <div
        className={`mt-1 h-2.5 overflow-hidden rounded-full ${x.progreso === null ? 'border border-dashed border-white/20' : 'bg-accent/15'}`}
        role="meter"
        aria-label={`${x.nombre}: ${x.progreso === null ? 'sin medir' : pct(x.progreso)} de la meta`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={x.progreso === null ? undefined : Math.round(x.progreso * 100)}
      >
        {x.progreso !== null && <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(x.progreso * 100, x.progreso > 0 ? 3 : 0)}%` }} />}
      </div>
      <p className="mt-0.5 text-[12px] text-muted">
        <span aria-hidden>{e.icono}</span> {e.texto} · meta: {x.meta}
      </p>
    </li>
  );
}

function Detalle({ x }: { x: Dimension }) {
  return (
    <details id={`dim-${x.id}`} className={caja}>
      <summary className="min-h-8 cursor-pointer">
        <span className="text-[16px] font-semibold">{x.nombre}</span>
        <span className="block text-[13px] text-muted">{x.indicador}</span>
      </summary>
      <ul className="mt-2 space-y-1 text-[14px]">
        {x.valores.map((v) => (
          <li key={v.etiqueta} className="flex justify-between gap-3">
            <span className="text-muted">{v.etiqueta}</span>
            <span className="shrink-0 font-medium">{v.valor === null ? '—' : v.valor}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[14px]">
        <b className="font-medium">Qué falta:</b> {x.falta}
      </p>
      {x.nota && <p className="mt-1 text-[13px] text-muted">{x.nota}</p>}
      {x.donde.ruta !== '/mostrar/mapa' && (
        <Link to={x.donde.ruta} className="mt-2 inline-block text-[14px] text-accent">
          Ir a {x.donde.texto} →
        </Link>
      )}
    </details>
  );
}

function Evaluaciones({ eventos, ocupado, hacer }: { eventos: EventoDictado[]; ocupado: boolean; hacer: (p: Promise<Datos>, ok: string) => Promise<void> }) {
  return (
    <section aria-label="Evaluación de tus charlas" className={caja}>
      <h2 className={h2}>Evaluación de tus charlas</h2>
      {eventos.length === 0 ? (
        <p className="mt-2 text-[14px] text-muted">Cuando marques una charla como dictada en EXPO aparecerá aquí para registrar cómo la evaluó la audiencia.</p>
      ) : (
        eventos.map((e) => <FilaEvento key={e.id} e={e} ocupado={ocupado} hacer={hacer} />)
      )}
    </section>
  );
}

function FilaEvento({ e, ocupado, hacer }: { e: EventoDictado; ocupado: boolean; hacer: (p: Promise<Datos>, ok: string) => Promise<void> }) {
  const [n, setN] = useState(e.eval_n ? String(e.eval_n) : '');
  const [prom, setProm] = useState(e.eval_promedio ? String(e.eval_promedio) : '');
  const [piloto, setPiloto] = useState(!!e.es_piloto);
  return (
    <form
      aria-label={`Evaluación de ${e.organizacion}`}
      className="mt-3 border-t border-white/5 pt-3"
      onSubmit={(ev) => {
        ev.preventDefault();
        void hacer(mapaApi.evaluar(e.id, { eval_n: Number(n), eval_promedio: Number(prom.replace(',', '.')), es_piloto: piloto }), 'Evaluación guardada.');
      }}
    >
      <p className="text-[15px] font-medium">
        {e.organizacion} <span className="text-[12px] font-normal text-muted">· {e.fecha ?? 'sin fecha'}</span>
      </p>
      <div className="grid grid-cols-2 gap-2">
        <input value={n} onChange={(x) => setN(x.target.value)} inputMode="numeric" aria-label={`Personas que evaluaron en ${e.organizacion}`} placeholder="Personas que evaluaron" className={campo} />
        <input value={prom} onChange={(x) => setProm(x.target.value)} inputMode="decimal" aria-label={`Promedio de 1 a 5 en ${e.organizacion}`} placeholder="Promedio (1 a 5)" className={campo} />
      </div>
      <label className="mt-2 flex min-h-9 items-center gap-2 text-[14px]">
        <input type="checkbox" checked={piloto} onChange={(x) => setPiloto(x.target.checked)} /> Fue mi charla piloto
      </label>
      <button type="submit" disabled={ocupado || !n || !prom} className={`${botonSec} mt-1`}>
        Guardar evaluación
      </button>
    </form>
  );
}

function Menciones({ d, ocupado, hacer }: { d: Datos; ocupado: boolean; hacer: (p: Promise<Datos>, ok: string, siOk?: () => void) => Promise<void> }) {
  const vacio = { tipo: 'mencion', fuente: '', enlace: '', fecha: '', sobre_indice: false, nota: '' };
  const [f, setF] = useState(vacio);
  const TIPO = { mencion: 'Mención', cita: 'Cita', invitacion: 'Invitación por tu expertise' } as const;
  return (
    <section aria-label="Validación externa" className={caja}>
      <h2 className={h2}>Validación externa</h2>
      <p className="mt-1 text-[13px] text-muted">Registra lo que otros hacen por iniciativa propia: te mencionan, te citan o te invitan por lo que sabes.</p>
      <ul className="mt-2 space-y-2">
        {d.menciones.map((m) => (
          <li key={m.id} className="flex items-start justify-between gap-2 text-[14px]">
            <span>
              {TIPO[m.tipo]} · {m.fuente}
              {m.sobre_indice ? ' · sobre el Índice' : ''} <span className="text-[12px] text-muted">· {m.fecha}</span>
              {m.enlace && (
                <a href={m.enlace} target="_blank" rel="noopener noreferrer" className="ml-1 text-accent">
                  ver
                </a>
              )}
            </span>
            <button type="button" disabled={ocupado} aria-label={`Quitar ${m.fuente}`} onClick={() => void hacer(mapaApi.borrarMencion(m.id), 'Registro quitado.')} className="min-h-8 px-2 text-[13px] text-muted">
              ✕
            </button>
          </li>
        ))}
      </ul>
      <form
        aria-label="Nueva validación externa"
        className="mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          void hacer(
            mapaApi.mencion({ tipo: f.tipo, fuente: f.fuente, enlace: f.enlace || undefined, fecha: f.fecha || undefined, sobre_indice: f.sobre_indice, nota: f.nota || undefined }),
            'Registro guardado.',
            () => setF(vacio),
          );
        }}
      >
        <select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} aria-label="Tipo" className={campo}>
          {Object.entries(TIPO).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <input value={f.fuente} onChange={(e) => setF({ ...f, fuente: e.target.value })} maxLength={160} aria-label="Quién" placeholder="Quién (medio, persona u organización)" className={campo} />
        <div className="grid grid-cols-2 gap-2">
          <input value={f.enlace} onChange={(e) => setF({ ...f, enlace: e.target.value })} maxLength={400} aria-label="Enlace" placeholder="Enlace https:// (opcional)" className={campo} />
          <input type="date" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} aria-label="Fecha" className={campo} />
        </div>
        <label className="mt-2 flex min-h-9 items-center gap-2 text-[14px]">
          <input type="checkbox" checked={f.sobre_indice} onChange={(e) => setF({ ...f, sobre_indice: e.target.checked })} /> Es sobre el Índice de Adopción de IA
        </label>
        <button type="submit" disabled={ocupado || f.fuente.trim().length < 3} className={`${botonSec} mt-1`}>
          Registrar
        </button>
      </form>
    </section>
  );
}
