// Seguimiento de la English Academy (0.27): guía de etapas A1–C2, recordatorios por ntfy, respaldo de grabaciones
// (a Archivos / iCloud Drive), muestras de voz comparables con su panel de evolución y resumen semanal de JARVIS.
import { useEffect, useRef, useState } from 'react';
import { Link } from '../lib/router';
import { audiosLocales } from '../lib/voz-audio';
import { crearZip, leerZip } from '../lib/zip';
import { ETAPAS, FUENTES_ETAPAS } from '../lib/ingles-etapas';
import { inglesApi, type AjustesAvisos, type MuestraVoz, type ResumenSemanal } from '../lib/ingles';
import { NOMBRE_TIPO, sumarDias, fechaLima, type TipoPractica } from '../../worker/ingles-calculo';

const caja = 'mt-3 rounded-2xl border border-white/10 bg-card/70 p-4';
const etiqueta = 'text-[12px] font-semibold uppercase tracking-[0.12em] text-muted';
const boton = 'min-h-11 rounded-full border border-white/15 px-4 text-[15px]';
const fechaCorta = (f: string) => new Date(`${f.slice(0, 10)}T12:00:00Z`).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', timeZone: 'UTC' });

// ── Muestras de voz ────────────────────────────────────────────────────────────
/** Siempre el mismo texto y la misma consigna: así las muestras se pueden comparar en el tiempo. Texto original. */
export const MUESTRA_LECTURA =
  "Good morning, everyone. I'd like to tell you about my week. On Monday I usually get up early and have a cup of coffee. Then I take the bus to work. My job is interesting, but it's quite busy. In the evening I study English for three hours. At the weekend I like walking in the park and meeting my friends. Thank you for listening.";
export const MUESTRA_HABLA = { en: 'Talk for one minute about yourself: your work, your city and your plans for this year.', es: 'Habla un minuto de ti: tu trabajo, tu ciudad y tus planes para este año.' };
export const CADA_DIAS_MUESTRA = 14;

// ── Guía de etapas ─────────────────────────────────────────────────────────────
export function GuiaEtapas({ nivelActual }: { nivelActual: string }) {
  return (
    <section aria-label="Guía de etapas" className="mt-5" data-testid="ingles-etapas">
      <h2 className="font-display text-[22px] font-semibold">Guía de etapas A1–C2</h2>
      <p className="mt-1 text-[14px] text-muted">Qué significa cada nivel, qué gramática se espera, en qué enfocarte y con qué practicar gratis.</p>
      {ETAPAS.map((e) => (
        <details key={e.nivel} open={e.nivel === nivelActual} className={caja}>
          <summary className="cursor-pointer">
            <span className="mr-2 rounded-full bg-accent/15 px-2 py-0.5 text-[13px] font-semibold text-accent">{e.nivel}</span>
            <span className="text-[16px] font-semibold">{e.nombre}</span>
            {e.nivel === nivelActual && <span className="ml-2 text-[12px] text-accent">· tu etapa</span>}
          </summary>
          <p className={`${etiqueta} mt-3`}>Puede…</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-[15px]">
            {e.puede.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <p className={`${etiqueta} mt-3`}>Gramática de la etapa</p>
          {e.gramatica ? (
            <div className="mt-1 flex flex-wrap gap-1.5">
              {e.gramatica.map((g) => (
                <span key={g} className="rounded-full bg-white/10 px-2.5 py-0.5 text-[13px]">
                  {g}
                </span>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-[14px] text-muted">El inventario de referencia llega hasta C1; en C2 se trabaja precisión y matiz sobre todo lo anterior.</p>
          )}
          <p className={`${etiqueta} mt-3`}>En qué enfocarte (recomendación de JARVIS)</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-[15px]">
            {e.enfoque.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <p className={`${etiqueta} mt-3`}>Recursos gratuitos</p>
          <ul className="mt-1 space-y-1.5">
            {e.recursos.map((r) => (
              <li key={r.titulo} className="text-[15px]">
                <a href={r.url} target="_blank" rel="noreferrer" className="text-accent underline">
                  {r.titulo} ↗
                </a>
                <span className="block text-[13px] text-muted">{r.nota}</span>
              </li>
            ))}
          </ul>
        </details>
      ))}
      <p className="mt-2 text-[12px] text-muted">
        Fuentes:{' '}
        {FUENTES_ETAPAS.map((f, i) => (
          <span key={f.url}>
            {i > 0 && ' · '}
            <a href={f.url} target="_blank" rel="noreferrer" className="underline">
              {f.titulo}
            </a>
          </span>
        ))}
        . «Puede…» es una paráfrasis en español de la escala global del MCER.
      </p>
    </section>
  );
}

// ── Recordatorios ──────────────────────────────────────────────────────────────
export function Recordatorios() {
  const [a, setA] = useState<AjustesAvisos | null>(null);
  const [ntfy, setNtfy] = useState(false);
  const [aviso, setAviso] = useState('');
  useEffect(() => {
    inglesApi
      .avisos()
      .then((r) => (setA(r.avisos), setNtfy(r.ntfy)))
      .catch((e) => setAviso(e instanceof Error ? e.message : 'No se pudo cargar.'));
  }, []);
  const guardar = async (cambio: Partial<AjustesAvisos>) => {
    setAviso('');
    setA((x) => (x ? { ...x, ...cambio } : x));
    try {
      setA((await inglesApi.guardarAvisos(cambio)).avisos);
      setAviso('Guardado.');
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se pudo guardar.');
    }
  };
  return (
    <section aria-label="Recordatorios" className={caja}>
      <p className={etiqueta}>Recordatorios por ntfy</p>
      <p className="mt-1 text-[14px] text-muted">Un aviso al día y solo si hace falta: si a esa hora aún no completaste los minutos de clase, o si te quedan repasos.</p>
      {a && (
        <>
          <label className="mt-3 flex items-center gap-3">
            <input type="checkbox" checked={a.activo} onChange={(e) => void guardar({ activo: e.target.checked })} className="h-5 w-5" />
            <span className="text-[15px] font-semibold">Activar recordatorios de inglés</span>
          </label>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="text-[13px] text-muted">
              Clase del día
              <input type="time" value={a.estudio} onChange={(e) => e.target.value && void guardar({ estudio: e.target.value })} aria-label="Hora del recordatorio de clase" className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-surface px-3 text-[16px] text-white" />
            </label>
            <label className="text-[13px] text-muted">
              Repasos
              <input type="time" value={a.repasos} onChange={(e) => e.target.value && void guardar({ repasos: e.target.value })} aria-label="Hora del recordatorio de repasos" className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-surface px-3 text-[16px] text-white" />
            </label>
          </div>
          <button
            type="button"
            disabled={!ntfy}
            onClick={async () => {
              setAviso('');
              try {
                await inglesApi.probarAviso();
                setAviso('Prueba enviada: revisa ntfy en tu iPhone.');
              } catch (e) {
                setAviso(e instanceof Error ? e.message : 'No se pudo enviar.');
              }
            }}
            className={`${boton} mt-3 disabled:opacity-50`}
          >
            Enviar una prueba
          </button>
          {!ntfy && <p className="mt-1 text-[13px] text-amber-200">ntfy no está configurado en el servidor.</p>}
        </>
      )}
      {aviso && <p role="status" className="mt-2 text-[14px] text-muted">{aviso}</p>}
    </section>
  );
}

// ── Respaldo de grabaciones ──────────────────────────────────────────────────────
export function Respaldo() {
  const [info, setInfo] = useState<{ n: number; bytes: number } | null>(null);
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);
  const contar = () =>
    audiosLocales.listar().then((l) => {
      const mias = l.filter((x) => x.id.startsWith('ingles:'));
      setInfo({ n: mias.length, bytes: mias.reduce((a, x) => a + x.bytes, 0) });
    });
  useEffect(() => void contar(), []);

  async function respaldar() {
    setOcupado(true);
    setAviso('');
    try {
      const ids = (await audiosLocales.listar()).filter((x) => x.id.startsWith('ingles:')).map((x) => x.id);
      const archivos: { nombre: string; datos: Blob }[] = [];
      const indice: { id: string; archivo: string; tipo: string }[] = [];
      for (const id of ids) {
        const b = await audiosLocales.leer(id);
        if (!b) continue;
        const ext = /mp4|m4a|aac/.test(b.type) ? 'm4a' : /webm/.test(b.type) ? 'webm' : /wav/.test(b.type) ? 'wav' : 'bin';
        const nombre = `${id.replace(/[^\w-]/g, '_')}.${ext}`;
        archivos.push({ nombre, datos: b });
        indice.push({ id, archivo: nombre, tipo: b.type });
      }
      if (!archivos.length) return setAviso('No hay grabaciones de inglés en este iPhone.');
      archivos.push({ nombre: 'indice.json', datos: new Blob([JSON.stringify({ formato: 'stark-ingles-respaldo/1', creado: new Date().toISOString(), audios: indice })], { type: 'application/json' }) });
      const zip = await crearZip(archivos);
      const nombre = `stark-ingles-grabaciones-${fechaLima()}.zip`;
      const f = new File([zip], nombre, { type: 'application/zip' });
      if (navigator.canShare?.({ files: [f] })) {
        try {
          await navigator.share({ files: [f], title: 'Respaldo de grabaciones de inglés' });
          setAviso(`Listo: ${indice.length} grabaciones. Si elegiste «Guardar en Archivos» → iCloud Drive, quedaron en tu iCloud.`);
        } catch (e) {
          if ((e as DOMException).name !== 'AbortError') throw e;
        }
      } else {
        const url = URL.createObjectURL(zip);
        const a = document.createElement('a');
        a.href = url;
        a.download = nombre;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        setAviso(`Descargado: ${indice.length} grabaciones.`);
      }
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se pudo crear el respaldo.');
    } finally {
      setOcupado(false);
    }
  }

  async function restaurar(file: File) {
    setOcupado(true);
    setAviso('');
    try {
      const archivos = await leerZip(file);
      const idx = archivos.find((a) => a.nombre === 'indice.json');
      if (!idx) throw new Error('Este archivo no es un respaldo de STARK OS.');
      const d = JSON.parse(new TextDecoder().decode(idx.datos)) as { formato?: string; audios?: { id: string; archivo: string; tipo: string }[] };
      if (d.formato !== 'stark-ingles-respaldo/1' || !Array.isArray(d.audios)) throw new Error('Este archivo no es un respaldo de STARK OS.');
      let nuevas = 0;
      for (const a of d.audios) {
        if (!/^ingles:[\w-]+$/.test(a.id) || (await audiosLocales.leer(a.id))) continue;
        const x = archivos.find((y) => y.nombre === a.archivo);
        if (x) (await audiosLocales.guardar(a.id, new Blob([x.datos], { type: a.tipo })), nuevas++);
      }
      setAviso(nuevas ? `Restauradas ${nuevas} grabaciones.` : 'Todas las grabaciones del respaldo ya estaban en este iPhone.');
      void contar();
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se pudo restaurar.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section aria-label="Respaldo de grabaciones" className={caja}>
      <p className={etiqueta}>Respaldo de tus grabaciones</p>
      <p className="mt-1 text-[14px] text-muted">
        El audio de tus tomas vive solo en este iPhone. Crea un respaldo y elige «Guardar en Archivos» → iCloud Drive. Si cambias de iPhone o borras los datos de Safari, lo restauras desde aquí.
      </p>
      {info && (
        <p className="mt-2 text-[14px]">
          {info.n} grabaciones · {(info.bytes / 1_048_576).toFixed(1)} MB
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={ocupado} onClick={respaldar} className={`${boton} border-accent/50 text-accent disabled:opacity-50`}>
          {ocupado ? 'Trabajando…' : 'Crear respaldo'}
        </button>
        <button type="button" disabled={ocupado} onClick={() => archivo.current?.click()} className={`${boton} disabled:opacity-50`}>
          Restaurar
        </button>
        <input ref={archivo} type="file" accept=".zip,application/zip" hidden aria-label="Archivo de respaldo" onChange={(e) => e.target.files?.[0] && void restaurar(e.target.files[0])} />
      </div>
      {aviso && <p role="status" className="mt-2 text-[14px] text-muted">{aviso}</p>}
    </section>
  );
}

// ── Panel de evolución de la voz ─────────────────────────────────────────────────
function MiniGrafico({ titulo, puntos, unidad, mejor }: { titulo: string; puntos: { f: string; v: number }[]; unidad: string; mejor: 'alto' | 'bajo' }) {
  const [activo, setActivo] = useState<number | null>(null);
  if (!puntos.length) return null;
  const W = 360;
  const H = 96;
  const pad = { l: 8, r: 8, t: 14, b: 20 };
  const vs = puntos.map((p) => p.v);
  const min = Math.min(...vs);
  const max = Math.max(...vs);
  const rango = max - min || 1;
  const x = (i: number) => pad.l + (puntos.length === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (puntos.length - 1));
  const y = (v: number) => pad.t + (1 - (v - min) / rango) * (H - pad.t - pad.b);
  const ultimo = puntos[puntos.length - 1];
  const sel = activo ?? puntos.length - 1;
  const cambio = puntos.length > 1 ? ultimo.v - puntos[0].v : null;
  return (
    <div className="mt-3">
      <div className="flex items-baseline justify-between">
        <p className="text-[14px] font-semibold">{titulo}</p>
        <p className="text-[13px] text-muted">
          {fechaCorta(puntos[sel].f)}: <span className="font-semibold text-white">{puntos[sel].v}{unidad}</span>
          {cambio !== null && activo === null && (
            <span className={(mejor === 'alto' ? cambio >= 0 : cambio <= 0) ? 'text-emerald-300' : 'text-amber-200'}>
              {' '}
              ({cambio > 0 ? '+' : ''}
              {cambio} desde la 1.ª)
            </span>
          )}
        </p>
      </div>
      {puntos.length === 1 ? (
        <p className="mt-0.5 text-[12px] text-muted">Punto de partida. La línea aparece desde tu segunda muestra.</p>
      ) : (
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full" role="img" aria-label={`${titulo}: ${puntos.map((p) => `${fechaCorta(p.f)} ${p.v}${unidad}`).join(', ')}`}>
        <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="currentColor" className="text-white/15" strokeWidth="1" />
        {puntos.length > 1 && <polyline fill="none" stroke="var(--color-accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={puntos.map((p, i) => `${x(i)},${y(p.v)}`).join(' ')} />}
        {puntos.map((p, i) => (
          <g key={i}>
            <circle cx={x(i)} cy={y(p.v)} r={i === sel ? 5 : 4} fill="var(--color-accent)" stroke="var(--color-card, #1c1c1e)" strokeWidth="2" />
            {/* Zona táctil más grande que el punto. */}
            <rect x={x(i) - 18} y={0} width={36} height={H} fill="transparent" onPointerEnter={() => setActivo(i)} onPointerLeave={() => setActivo(null)} onClick={() => setActivo(i === activo ? null : i)} />
          </g>
        ))}
        <text x={pad.l} y={H - 4} className="fill-current text-white/50" fontSize="11">
          {fechaCorta(puntos[0].f)}
        </text>
        {puntos.length > 1 && (
          <text x={W - pad.r} y={H - 4} textAnchor="end" className="fill-current text-white/50" fontSize="11">
            {fechaCorta(ultimo.f)}
          </text>
        )}
      </svg>
      )}
    </div>
  );
}

export function PanelVoz() {
  const [m, setM] = useState<MuestraVoz[] | null>(null);
  const [aviso, setAviso] = useState('');
  useEffect(() => {
    inglesApi
      .muestras()
      .then((r) => setM(r.muestras))
      .catch((e) => setAviso(e instanceof Error ? e.message : 'No se pudo cargar.'));
  }, []);
  const lectura = (m ?? []).filter((x) => x.actividad_id === 'muestra-lectura');
  const habla = (m ?? []).filter((x) => x.actividad_id === 'muestra-habla');
  const ultima = m?.length ? m[m.length - 1].creado.slice(0, 10) : null;
  const proxima = ultima ? sumarDias(ultima, CADA_DIAS_MUESTRA) : null;
  const toca = !proxima || proxima <= fechaLima();
  const serie = (xs: MuestraVoz[], k: 'ppm' | 'reconocido' | 'pausas_mitad' | 'muletillas') =>
    xs.filter((x) => x[k] !== null && x[k] !== undefined).map((x) => ({ f: x.creado, v: x[k] as number }));
  return (
    <section aria-label="Tu voz en el tiempo" className={caja} data-testid="ingles-panel-voz">
      <p className={etiqueta}>Tu voz en el tiempo</p>
      <p className="mt-1 text-[14px] text-muted">
        Cada {CADA_DIAS_MUESTRA} días grabas lo mismo: un texto fijo leído y un minuto hablando de ti. Así tus cifras se pueden comparar. Sin acento: solo si se te entiende, tu velocidad y tus pausas.
      </p>
      <Link to="/explorar/ingles/laboratorio?ej=muestra" className={`mt-3 flex min-h-11 items-center justify-center rounded-full font-semibold ${toca ? 'bg-accent text-bg' : 'border border-white/15'}`}>
        {toca ? 'Grabar la muestra de hoy' : `Próxima muestra: ${fechaCorta(proxima!)}`}
      </Link>
      {aviso && <p role="alert" className="mt-2 text-[14px] text-amber-200">{aviso}</p>}
      {m && !m.length && <p className="mt-2 text-[14px] text-muted">Aún no hay muestras. La primera es tu punto de partida.</p>}
      {lectura.length > 0 && (
        <>
          <p className={`${etiqueta} mt-4`}>Texto leído</p>
          <MiniGrafico titulo="Palabras reconocidas" puntos={serie(lectura, 'reconocido')} unidad="%" mejor="alto" />
          <MiniGrafico titulo="Velocidad" puntos={serie(lectura, 'ppm')} unidad=" pal/min" mejor="alto" />
          <MiniGrafico titulo="Pausas a mitad de frase" puntos={serie(lectura, 'pausas_mitad')} unidad="" mejor="bajo" />
        </>
      )}
      {habla.length > 0 && (
        <>
          <p className={`${etiqueta} mt-4`}>Un minuto hablando</p>
          <MiniGrafico titulo="Velocidad" puntos={serie(habla, 'ppm')} unidad=" pal/min" mejor="alto" />
          <MiniGrafico titulo="Muletillas" puntos={serie(habla, 'muletillas')} unidad="" mejor="bajo" />
          <MiniGrafico titulo="Pausas a mitad de frase" puntos={serie(habla, 'pausas_mitad')} unidad="" mejor="bajo" />
        </>
      )}
      {!!m?.length && (
        <details className="mt-3">
          <summary className="cursor-pointer text-[14px] text-accent">Ver tabla</summary>
          <table className="mt-2 w-full text-left text-[13px]">
            <thead className="text-muted">
              <tr>
                <th className="py-1 font-normal">Fecha</th>
                <th className="font-normal">Tipo</th>
                <th className="font-normal">% rec.</th>
                <th className="font-normal">pal/min</th>
                <th className="font-normal">Pausas mitad</th>
                <th className="font-normal">Muletillas</th>
              </tr>
            </thead>
            <tbody>
              {m.map((x) => (
                <tr key={x.cliente_id} className="border-t border-white/5">
                  <td className="py-1">{fechaCorta(x.creado)}</td>
                  <td>{x.actividad_id === 'muestra-lectura' ? 'Lectura' : 'Habla'}</td>
                  <td>{x.reconocido ?? '—'}</td>
                  <td>{x.ppm ?? '—'}</td>
                  <td>{x.pausas_mitad ?? '—'}</td>
                  <td>{x.muletillas ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[12px] text-muted">«—»: no se midió (por ejemplo, si el transcriptor no entregó tiempos por palabra).</p>
        </details>
      )}
    </section>
  );
}

// ── Resumen semanal ──────────────────────────────────────────────────────────────
export function ResumenesSemanales() {
  const [lista, setLista] = useState<ResumenSemanal[] | null>(null);
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const cargar = () => inglesApi.semanal().then((r) => setLista(r.resumenes)).catch((e) => setAviso(e instanceof Error ? e.message : 'No se pudo cargar.'));
  useEffect(() => void cargar(), []);
  return (
    <section aria-label="Resumen semanal" className={caja} data-testid="ingles-semanal">
      <p className={etiqueta}>Resumen semanal de JARVIS</p>
      <p className="mt-1 text-[14px] text-muted">Se prepara solo el domingo por la noche y te avisa por ntfy. JARVIS comenta tus cifras medidas; no agrega otras.</p>
      <button
        type="button"
        disabled={ocupado}
        onClick={async () => {
          setOcupado(true);
          setAviso('');
          try {
            const r = await inglesApi.generarSemanal();
            if (r.aviso) setAviso(r.aviso);
            await cargar();
          } catch (e) {
            setAviso(e instanceof Error ? e.message : 'No se pudo generar.');
          } finally {
            setOcupado(false);
          }
        }}
        className={`${boton} mt-2 disabled:opacity-50`}
      >
        {ocupado ? 'JARVIS está revisando…' : 'Resumir esta semana hasta hoy'}
      </button>
      {aviso && <p role="status" className="mt-2 text-[14px] text-amber-200">{aviso}</p>}
      {lista?.map((r, i) => (
        <details key={r.semana} open={i === 0} className="mt-3 rounded-xl bg-surface/70 p-3">
          <summary className="cursor-pointer text-[15px] font-semibold">
            Semana del {fechaCorta(r.semana)} al {fechaCorta(r.datos.hasta)}
          </summary>
          {r.texto && <p className="mt-2 text-[15px]">{r.texto}</p>}
          {r.foco && <p className="mt-1 text-[15px] text-accent">Foco: {r.foco}</p>}
          <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[13px]">
            <li>Clase: {r.datos.estudio_min} de {r.datos.plan_min} min</li>
            <li>Días con estudio: {r.datos.dias_con_estudio}</li>
            <li>Inmersión: {r.datos.inmersion_min} min</li>
            <li>Hablando: {r.datos.habla_min} min ({r.datos.tomas} tomas)</li>
            <li>Primer intento: {r.datos.primer_intento.total ? `${r.datos.primer_intento.aciertos}/${r.datos.primer_intento.total}` : '—'}</li>
            <li>% reconocido medio: {r.datos.reconocido_medio ?? '—'}</li>
            <li>Errores: +{r.datos.errores_nuevos} / cerrados {r.datos.errores_cerrados}</li>
            <li>Repasos: {r.datos.tarjetas_repasadas}</li>
            <li>Lecturas: {r.datos.lecturas}</li>
            <li>Conversaciones: {r.datos.conversaciones}</li>
          </ul>
          {Object.keys(r.datos.por_tipo_min).length > 0 && (
            <p className="mt-1 text-[13px] text-muted">
              {Object.entries(r.datos.por_tipo_min)
                .map(([t, v]) => `${NOMBRE_TIPO[t as TipoPractica] ?? t}: ${v} min`)
                .join(' · ')}
            </p>
          )}
        </details>
      ))}
      {lista && !lista.length && <p className="mt-2 text-[14px] text-muted">Aún no hay resúmenes.</p>}
    </section>
  );
}
