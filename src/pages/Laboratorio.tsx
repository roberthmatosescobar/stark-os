// 0.57 Laboratorio de casos (Fase B · B1): casos con evidencia. Pregunta y criterio fijados antes de medir, cronómetro de
// tareas en línea base y con asistencia, resultados con muestra mínima, hallazgos adversos y una ficha lista para usar.
import { useEffect, useRef, useState } from 'react';
import { Link, useRouter } from '../lib/router';
import { ApiError } from '../lib/api';
import { NOMBRE_ESTADO, casosApi, tiempo, type Detalle, type Estado, type ItemCaso, type Plantilla } from '../lib/casos';

const caja = 'mt-4 rounded-2xl border border-white/10 bg-surface p-4';
const h2 = 'text-[12px] font-semibold uppercase tracking-[0.14em] text-muted';
const campo = 'mt-1 w-full rounded-xl border border-white/15 bg-bg px-3 py-2 text-[15px]';
const boton = 'min-h-11 rounded-full bg-accent px-4 text-[15px] font-semibold text-bg disabled:opacity-60';
const botonSec = 'min-h-11 rounded-full border border-white/15 px-4 text-[15px]';
const PASOS: Estado[] = ['diseno', 'linea_base', 'asistida', 'cerrado'];

export function Laboratorio() {
  const { ubicacion, go } = useRouter();
  const id = Number(new URLSearchParams(ubicacion.split('?')[1] ?? '').get('caso')) || null;
  return id ? <DetalleCaso id={id} volver={() => go('/mostrar/laboratorio')} /> : <ListaCasos abrir={(n) => go(`/mostrar/laboratorio?caso=${n}`)} />;
}

function ListaCasos({ abrir }: { abrir: (id: number) => void }) {
  const [casos, setCasos] = useState<ItemCaso[] | null>(null);
  const [plantilla, setPlantilla] = useState<Plantilla | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [nombre, setNombre] = useState('');
  const [pregunta, setPregunta] = useState('');
  const [aviso, setAviso] = useState('');
  useEffect(() => {
    casosApi
      .lista()
      .then((d) => (setCasos(d.casos), setPlantilla(d.plantilla), setEstado('ok')))
      .catch((e) => setEstado(e instanceof ApiError && e.status === 401 ? 'sin_sesion' : 'error'));
  }, []);
  const crear = (datos: Partial<Plantilla>) =>
    casosApi
      .crear(datos)
      .then((d) => abrir(d.caso.id))
      .catch((e) => setAviso(e instanceof ApiError ? e.message : 'No se pudo crear.'));
  return (
    <>
      <header className="pt-6">
        <Link to="/mostrar" className="text-[14px] text-accent">
          ← Mostrar
        </Link>
        <h1 className="mt-2 font-display text-[34px] font-semibold leading-tight">Laboratorio de casos</h1>
        <p className="mt-1 text-muted">Casos con evidencia: fijas la pregunta y el criterio antes de medir, mides sin y con IA, y registras también lo que no funcionó.</p>
      </header>
      {estado === 'sin_sesion' && (
        <p className="mt-5 text-[15px] text-muted">
          Tus casos son privados.{' '}
          <Link to="/perfil" className="text-accent">
            Entra con tu passkey
          </Link>
          .
        </p>
      )}
      {estado === 'error' && <p className="mt-5 text-[15px] text-muted">No se pudieron cargar los casos.</p>}
      {estado === 'ok' && casos && (
        <>
          <ul className="mt-5 space-y-2.5">
            {casos.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => abrir(c.id)} className="w-full rounded-2xl border border-white/10 bg-surface p-4 text-left">
                  <span className="block font-display text-[19px] font-semibold">{c.nombre}</span>
                  <span className="mt-1 block text-[14px] text-muted">
                    {NOMBRE_ESTADO[c.estado]} · {c.n_base} en línea base · {c.n_asistida} con asistencia
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {casos.length === 0 && plantilla && (
            <section aria-label="Empezar con ARGOS" className={caja}>
              <h2 className={h2}>Tu primer caso</h2>
              <p className="mt-2 text-[15px]">{plantilla.pregunta}</p>
              <button type="button" onClick={() => crear(plantilla)} className={`${boton} mt-3 w-full`}>
                Crear el caso ARGOS con esta plantilla
              </button>
            </section>
          )}
          <form
            aria-label="Nuevo caso"
            className={caja}
            onSubmit={(e) => {
              e.preventDefault();
              if (!nombre.trim() || !pregunta.trim()) return setAviso('Escribe el nombre y la pregunta del caso.');
              void crear({ nombre: nombre.trim(), pregunta: pregunta.trim() });
            }}
          >
            <h2 className={h2}>Nuevo caso</h2>
            <label className="mt-2 block text-[13px] text-muted">
              Nombre
              <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={120} className={campo} />
            </label>
            <label className="mt-2 block text-[13px] text-muted">
              Pregunta que quieres responder
              <textarea value={pregunta} onChange={(e) => setPregunta(e.target.value)} maxLength={500} rows={2} className={campo} />
            </label>
            {aviso && (
              <p role="alert" className="mt-2 text-[14px] text-red-300">
                {aviso}
              </p>
            )}
            <button type="submit" className={`${boton} mt-3 w-full`}>
              Crear caso
            </button>
          </form>
        </>
      )}
    </>
  );
}

function Campo({ etiqueta, valor, editable, max = 500, filas = 2, guardar }: { etiqueta: string; valor: string; editable: boolean; max?: number; filas?: number; guardar: (v: string) => void }) {
  const [v, setV] = useState(valor);
  useEffect(() => setV(valor), [valor]);
  return (
    <label className="mt-3 block text-[13px] text-muted">
      {etiqueta}
      {editable ? (
        <textarea value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== valor && guardar(v)} maxLength={max} rows={filas} className={`${campo} text-ink`} />
      ) : (
        <p className="mt-1 text-[15px] text-ink">{valor || '—'}</p>
      )}
    </label>
  );
}

function DetalleCaso({ id, volver }: { id: number; volver: () => void }) {
  const [d, setD] = useState<Detalle | null>(null);
  const [aviso, setAviso] = useState('');
  const [tarea, setTarea] = useState('');
  const [nota, setNota] = useState('');
  const [inicio, setInicio] = useState<number | null>(null);
  const [seg, setSeg] = useState<number | null>(null);
  const [ahora, setAhora] = useState(0);
  const [hallazgo, setHallazgo] = useState('');
  const [tipoH, setTipoH] = useState<'adverso' | 'aprendizaje'>('adverso');
  const reloj = useRef<number>(0);

  useEffect(() => {
    casosApi
      .ver(id)
      .then(setD)
      .catch((e) => setAviso(e instanceof ApiError ? e.message : 'No se pudo cargar el caso.'));
    return () => window.clearInterval(reloj.current);
  }, [id]);
  const hacer = (p: Promise<Detalle>, ok = '') =>
    p.then((x) => (setD(x), setAviso(ok))).catch((e) => setAviso(e instanceof ApiError ? e.message : 'No se pudo guardar.'));

  if (!d)
    return (
      <header className="pt-6">
        <button type="button" onClick={volver} className="text-[14px] text-accent">
          ← Casos
        </button>
        <p className="mt-3 text-muted">{aviso || 'Cargando…'}</p>
      </header>
    );

  const c = d.caso;
  const r = d.resumen;
  const midiendo = c.estado === 'linea_base' || c.estado === 'asistida';
  const empezar = () => {
    setInicio(Date.now());
    setSeg(null);
    reloj.current = window.setInterval(() => setAhora(Date.now()), 250);
  };
  const parar = () => {
    window.clearInterval(reloj.current);
    if (inicio) setSeg(Math.max(1, Math.round((Date.now() - inicio) / 1000)));
    setInicio(null);
  };
  const registrar = (correcto: boolean) => {
    if (!tarea.trim()) return setAviso('Describe en pocas palabras qué buscaste.');
    if (!seg) return setAviso('Mide el tiempo con el cronómetro primero.');
    void hacer(casosApi.medir(c.id, { tarea: tarea.trim(), segundos: seg, correcto, nota: nota.trim() || undefined }), 'Medición guardada.').then(() => {
      setSeg(null);
      setNota('');
    });
  };
  const maxMed = Math.max(1, r.base.mediana_s ?? 0, r.asistida.mediana_s ?? 0);

  return (
    <>
      <header className="pt-6">
        <button type="button" onClick={volver} className="text-[14px] text-accent">
          ← Casos
        </button>
        <h1 className="mt-2 font-display text-[30px] font-semibold leading-tight">{c.nombre}</h1>
        <ol aria-label="Etapas del caso" className="mt-3 flex gap-1.5">
          {PASOS.map((p) => (
            <li key={p} aria-current={p === c.estado ? 'step' : undefined} className={`flex-1 rounded-full py-1 text-center text-[11px] ${p === c.estado ? 'bg-accent font-semibold text-bg' : PASOS.indexOf(p) < PASOS.indexOf(c.estado) ? 'bg-accent/25 text-ink' : 'bg-white/5 text-muted'}`}>
              {NOMBRE_ESTADO[p].replace('Midiendo ', '')}
            </li>
          ))}
        </ol>
      </header>
      {aviso && (
        <p role="status" className="mt-3 text-[14px] text-accent">
          {aviso}
        </p>
      )}

      <section aria-label="Diseño" className={caja}>
        <h2 className={h2}>Diseño {c.fijado ? `· fijado el ${c.fijado.slice(0, 10)}` : '· se fija al empezar a medir'}</h2>
        <Campo etiqueta="Pregunta" valor={c.pregunta} editable={!c.fijado} guardar={(v) => hacer(casosApi.editar(c.id, { pregunta: v }))} />
        <Campo etiqueta="Hipótesis" valor={c.hipotesis} editable={!c.fijado} guardar={(v) => hacer(casosApi.editar(c.id, { hipotesis: v }))} />
        <Campo etiqueta="Tarea que se mide" valor={c.tarea} editable={!c.fijado} guardar={(v) => hacer(casosApi.editar(c.id, { tarea: v }))} />
        <Campo etiqueta="Criterio de éxito" valor={c.criterio} editable={!c.fijado} guardar={(v) => hacer(casosApi.editar(c.id, { criterio: v }))} />
        <Campo etiqueta="Permiso para usar los datos" valor={c.permiso} editable={!c.fijado} max={300} filas={1} guardar={(v) => hacer(casosApi.editar(c.id, { permiso: v }))} />
        <p className="mt-3 text-[13px] text-muted">Muestra mínima por fase: {c.muestra_min}</p>
        {c.estado === 'diseno' && (
          <button type="button" onClick={() => window.confirm('Al empezar, la pregunta y el criterio quedan fijos. ¿Empezar la línea base?') && hacer(casosApi.estado(c.id, 'linea_base'), 'Diseño fijado. Mide sin asistencia.')} className={`${boton} mt-3 w-full`}>
            Fijar y medir la línea base
          </button>
        )}
      </section>

      {midiendo && (
        <section aria-label="Medir" className={caja}>
          <h2 className={h2}>{c.estado === 'linea_base' ? 'Medir sin asistencia (línea base)' : 'Medir con asistencia'}</h2>
          <label className="mt-2 block text-[13px] text-muted">
            Qué buscas (en pocas palabras)
            <input value={tarea} onChange={(e) => setTarea(e.target.value)} maxLength={160} className={`${campo} text-ink`} />
          </label>
          <div className="mt-3 text-center">
            <p className="font-display text-[40px] font-semibold tabular-nums">{tiempo(inicio ? Math.round((ahora - inicio) / 1000) : seg ?? 0)}</p>
            {inicio ? (
              <button type="button" onClick={parar} className={`${boton} w-full`}>
                Detener
              </button>
            ) : (
              <button type="button" onClick={empezar} className={`${boton} w-full`}>
                {seg ? 'Medir de nuevo' : 'Empezar cronómetro'}
              </button>
            )}
          </div>
          {seg !== null && !inicio && (
            <>
              <label className="mt-3 block text-[13px] text-muted">
                Nota (opcional)
                <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} className={`${campo} text-ink`} />
              </label>
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => registrar(true)} className={`${boton} flex-1`}>
                  Encontré el correcto
                </button>
                <button type="button" onClick={() => registrar(false)} className={`${botonSec} flex-1`}>
                  No lo encontré
                </button>
              </div>
            </>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {c.estado === 'linea_base' && (
              <button type="button" onClick={() => hacer(casosApi.estado(c.id, 'asistida'), 'Ahora mide con asistencia.')} className={botonSec}>
                Pasar a medir con asistencia
              </button>
            )}
            {c.estado === 'asistida' && (
              <>
                <button type="button" onClick={() => hacer(casosApi.estado(c.id, 'linea_base'))} className={botonSec}>
                  Volver a la línea base
                </button>
                <button type="button" onClick={() => window.confirm('¿Cerrar el caso? Ya no se registran mediciones.') && hacer(casosApi.estado(c.id, 'cerrado'), 'Caso cerrado.')} className={botonSec}>
                  Cerrar el caso
                </button>
              </>
            )}
          </div>
        </section>
      )}

      <section aria-label="Resultados" className={caja}>
        <h2 className={h2}>Resultados</h2>
        <table className="mt-2 w-full text-[14px]">
          <thead>
            <tr className="text-left text-[12px] text-muted">
              <th className="py-1 font-medium">Fase</th>
              <th className="py-1 text-right font-medium">n</th>
              <th className="py-1 text-right font-medium">Mediana</th>
              <th className="py-1 text-right font-medium">Acierto</th>
            </tr>
          </thead>
          <tbody>
            {(['base', 'asistida'] as const).map((f) => (
              <tr key={f} className="border-t border-white/5">
                <th scope="row" className="py-1.5 text-left font-normal">
                  {f === 'base' ? 'Sin asistencia' : 'Con asistencia'}
                </th>
                <td className="py-1.5 text-right tabular-nums">{r[f].n}</td>
                <td className="py-1.5 text-right tabular-nums">{tiempo(r[f].mediana_s)}</td>
                <td className="py-1.5 text-right tabular-nums">{r[f].acierto === null ? '—' : `${r[f].acierto} %`}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 space-y-1.5" aria-hidden="true">
          {(['base', 'asistida'] as const).map((f) => (
            <div key={f} className="flex items-center gap-2 text-[12px] text-muted">
              <span className="w-24">{f === 'base' ? 'Sin asistencia' : 'Con asistencia'}</span>
              <div className="h-2.5 flex-1 rounded-full bg-white/5">
                <div className="h-full rounded-full bg-accent" style={{ width: `${((r[f].mediana_s ?? 0) / maxMed) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[14px]">
          {r.cambio_tiempo !== null && `Mediana de tiempo: ${r.cambio_tiempo > 0 ? '+' : ''}${r.cambio_tiempo} %. `}
          {r.cambio_acierto !== null && `Acierto: ${r.cambio_acierto > 0 ? '+' : ''}${r.cambio_acierto} puntos.`}
        </p>
        {!r.suficiente && <p className="mt-1 text-[13px] text-muted">Muestra insuficiente: faltan mediciones para concluir (mínimo {c.muestra_min} por fase).</p>}
      </section>

      <section aria-label="Hallazgos" className={caja}>
        <h2 className={h2}>Hallazgos (también lo que no funcionó)</h2>
        <ul className="mt-2 space-y-1.5">
          {d.hallazgos.map((h) => (
            <li key={h.id} className="text-[15px]">
              <span className={h.tipo === 'adverso' ? 'text-red-300' : 'text-accent'}>{h.tipo === 'adverso' ? 'Adverso' : 'Aprendizaje'}:</span> {h.texto}
            </li>
          ))}
        </ul>
        <form
          className="mt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!hallazgo.trim()) return setAviso('Escribe el hallazgo.');
            void hacer(casosApi.hallazgo(c.id, { tipo: tipoH, texto: hallazgo.trim() }), 'Hallazgo guardado.').then(() => setHallazgo(''));
          }}
        >
          <div className="flex gap-2" role="radiogroup" aria-label="Tipo de hallazgo">
            {(['adverso', 'aprendizaje'] as const).map((t) => (
              <button key={t} type="button" role="radio" aria-checked={tipoH === t} onClick={() => setTipoH(t)} className={`min-h-10 rounded-full px-3 text-[14px] ${tipoH === t ? 'bg-accent font-semibold text-bg' : 'border border-white/15 text-muted'}`}>
                {t === 'adverso' ? 'Adverso' : 'Aprendizaje'}
              </button>
            ))}
          </div>
          <input value={hallazgo} onChange={(e) => setHallazgo(e.target.value)} maxLength={500} aria-label="Hallazgo" placeholder="Ej.: con documentos escaneados no encontró el texto" className={`${campo} text-ink`} />
          <button type="submit" className={`${botonSec} mt-2`}>
            Agregar hallazgo
          </button>
        </form>
      </section>

      <section aria-label="Cierre" className={caja}>
        <h2 className={h2}>Limitaciones y conclusión</h2>
        <Campo etiqueta="Limitaciones" valor={c.limitaciones} editable max={2000} filas={3} guardar={(v) => hacer(casosApi.editar(c.id, { limitaciones: v }), 'Guardado.')} />
        <Campo etiqueta="Conclusión" valor={c.conclusion} editable max={2000} filas={3} guardar={(v) => hacer(casosApi.editar(c.id, { conclusion: v }), 'Guardado.')} />
      </section>

      <section aria-label="Ficha del caso" className={caja}>
        <h2 className={h2}>Ficha del caso</h2>
        <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-xl bg-bg/60 p-3 text-[13px]">{d.ficha}</pre>
        <button type="button" onClick={() => navigator.clipboard?.writeText(d.ficha).then(() => setAviso('Ficha copiada.'), () => setAviso('Cópiala a mano.'))} className={`${botonSec} mt-2`}>
          Copiar ficha
        </button>
      </section>

      {d.mediciones.length > 0 && (
        <section aria-label="Mediciones" className={caja}>
          <h2 className={h2}>Mediciones ({d.mediciones.length})</h2>
          <ul className="mt-2 divide-y divide-white/5">
            {d.mediciones.map((m) => (
              <li key={m.id} className="flex items-center gap-2 py-2 text-[14px]">
                <span className="w-16 shrink-0 text-[12px] text-muted">{m.fase === 'base' ? 'Base' : 'Asistida'}</span>
                <span className="min-w-0 flex-1 truncate">{m.tarea}</span>
                <span className="tabular-nums text-muted">{tiempo(m.segundos)}</span>
                <span aria-label={m.correcto ? 'Correcto' : 'Incorrecto'}>{m.correcto ? '✓' : '✕'}</span>
                {c.estado !== 'cerrado' && (
                  <button type="button" onClick={() => window.confirm('¿Borrar esta medición?') && hacer(casosApi.borrarMedicion(c.id, m.id))} aria-label={`Borrar medición ${m.tarea}`} className="min-h-9 min-w-9 text-muted">
                    🗑
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
