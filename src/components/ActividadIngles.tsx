// Reproductor de una actividad de la English Academy: aprender → ejemplo → práctica guiada → producción → evidencia.
// El servidor corrige las respuestas; la app solo muestra. Las pistas y soluciones se pueden ver, pero quedan registradas.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from '../lib/router';
import { enLinea } from './ConsignaEjercicio';
import { GrabadoraIngles, type TomaGuardada } from './GrabadoraIngles';
import { BASE_INGLES, inglesApi, reloj, uid, useHablar, usePrecargarAudio, useTiempoReal, type Actividad, type Correccion, type DetalleLeccion, type Item } from '../lib/ingles';
import { NOMBRE_TIPO, faltantes, progreso432 } from '../../worker/ingles-calculo';
import { tecnica } from '../lib/ingles-tecnicas';
import { IlustracionIngles } from './IlustracionIngles';
import { Diferencias, PalabrasTocables } from './HablaIngles';
import { GuardarFrase } from './CuadernoIngles';

const NOMBRE_BLOQUE: Record<string, string> = { academico: 'Bloque académico', escucha: 'Bloque de escucha', comunicacion: 'Bloque de comunicación' };
const caja = 'mt-3 rounded-2xl border border-white/10 bg-card/70 p-4';
const boton = 'min-h-11 rounded-full border border-white/15 px-4 text-[15px]';
const principal = 'min-h-12 w-full rounded-full bg-accent text-[16px] font-semibold text-bg disabled:opacity-50';

function Parrafos({ texto }: { texto: string }) {
  return (
    <div className="space-y-2 text-[16px] leading-relaxed">
      {texto.split(/\n{2,}/).map((p, i) => (
        <p key={i}>{enLinea(p.replace(/\n/g, ' '))}</p>
      ))}
    </div>
  );
}

export function Escuchar({ id, texto, etiqueta = 'Escuchar' }: { id: string; texto: string; etiqueta?: string }) {
  const n = useHablar(id);
  const lento = useHablar(`${id}-lento`);
  const rotulo = (h: typeof n, base: string) => (h.cargando ? 'Cargando…' : h.hablando ? '■ Detener' : base);
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => n.hablar(texto, 1)} className={`${boton} ${n.hablando ? 'border-accent text-accent' : ''}`} aria-label={`${etiqueta} a velocidad normal`}>
          {rotulo(n, `▶ ${etiqueta}`)}
        </button>
        <button type="button" onClick={() => lento.hablar(texto, 0.75)} className={`${boton} ${lento.hablando ? 'border-accent text-accent' : ''}`} aria-label={`${etiqueta} lento`}>
          {rotulo(lento, '▶ Lento')}
        </button>
      </div>
      {(n.aviso || lento.aviso) && <p role="alert" className="mt-1 text-[13px] text-amber-200">{n.aviso || lento.aviso}</p>}
    </div>
  );
}

/** Lectura en inglés con palabras tocables (diccionario); los nombres en negrita de los diálogos se respetan. */
function ParrafosTocables({ texto }: { texto: string }) {
  return (
    <div className="space-y-2 text-[16px] leading-relaxed">
      {texto.split(/\n{2,}/).map((p, i) => (
        <p key={i}>
          {p
            .replace(/\n/g, ' ')
            .split(/(\*\*[^*]+\*\*)/)
            .map((x, j) => (x.startsWith('**') ? <strong key={j}>{x.slice(2, -2)}</strong> : <PalabrasTocables key={j} texto={x} />))}
        </p>
      ))}
    </div>
  );
}

function Ejemplo({ titulo, e, id }: { titulo: string; e: Actividad['ejemplo']; id: string }) {
  if (!e.en) return null;
  return (
    <div className="mt-3 rounded-xl border-l-2 border-accent bg-surface/70 px-3 py-2.5">
      <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">{titulo}</p>
      <p className="mt-1 text-[17px] font-medium" lang="en">
        <PalabrasTocables texto={e.en} />
      </p>
      {e.es && <p className="text-[14px] text-muted">{e.es}</p>}
      {e.nota && <p className="mt-1 text-[14px]">{e.nota}</p>}
      <div className="mt-2">
        <Escuchar id={id} texto={e.en} />
      </div>
    </div>
  );
}

/**
 * Instrucción en inglés, como en el libro y el examen. A1: inglés con el español debajo; A2: inglés y «Ver en español»;
 * desde B1: solo inglés.
 */
export function Instruccion({ ins, nivel }: { ins?: { en: string; es: string }; nivel: string }) {
  const [ver, setVer] = useState(false);
  if (!ins) return null;
  const a1 = nivel === 'A1';
  const a2 = nivel === 'A2';
  return (
    <div className="mt-2 rounded-xl bg-surface/80 px-3 py-2" data-testid="ingles-instruccion">
      <p className="text-[16px] font-semibold" lang="en">
        {ins.en}
      </p>
      {a1 && <p className="text-[14px] text-muted">{ins.es}</p>}
      {a2 &&
        (ver ? (
          <p className="text-[14px] text-muted">{ins.es}</p>
        ) : (
          <button type="button" onClick={() => setVer(true)} className="text-[13px] text-accent">
            Ver en español
          </button>
        ))}
    </div>
  );
}

/** JARVIS: primero marca dónde está el error (para que te corrijas), luego muestra la corrección. */
export function Jarvis({ leccionId, a, itemId, texto, oral, tomaId, inicial, tema }: { leccionId: string; a: Actividad; itemId?: string; texto: string; oral: boolean; tomaId?: string; inicial?: Correccion | null; tema?: string }) {
  const [c, setC] = useState<Correccion | null>(inicial ?? null);
  const [ver, setVer] = useState(false);
  const [estado, setEstado] = useState<'' | 'pidiendo'>('');
  const [aviso, setAviso] = useState('');
  async function pedir() {
    setEstado('pidiendo');
    setAviso('');
    try {
      setC((await inglesApi.corregir({ leccion_id: leccionId, actividad_id: a.id, item_id: itemId, texto, oral, toma_id: tomaId, tema })).correccion);
      setVer(false);
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'JARVIS no respondió.');
    } finally {
      setEstado('');
    }
  }
  if (!c)
    return (
      <div className="mt-2">
        <button type="button" onClick={pedir} disabled={estado === 'pidiendo' || texto.trim().split(/\s+/).length < 2} className={`${boton} w-full border-accent/50 text-accent disabled:opacity-50`}>
          {estado === 'pidiendo' ? 'JARVIS está revisando…' : 'Revisar con JARVIS'}
        </button>
        {aviso && <p className="mt-1 text-[14px] text-amber-200">{aviso}</p>}
      </div>
    );
  return (
    <div className="mt-3 rounded-xl border border-accent/40 bg-accent/10 p-3" data-testid="ingles-jarvis">
      <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">JARVIS</p>
      {c.bien && <p className="mt-1 text-[15px]">✓ {c.bien}</p>}
      {c.marcas.length === 0 ? (
        <p className="mt-1 text-[15px]">No encontró errores.</p>
      ) : (
        <>
          <p className="mt-2 text-[14px] text-muted">Revisa estas partes e intenta corregirlas tú antes de ver la solución:</p>
          <ul className="mt-1 space-y-1.5">
            {c.marcas.map((m, i) => (
              <li key={i} className="text-[15px]">
                <span className="rounded bg-amber-400/15 px-1" lang="en">{m.fragmento}</span> — {m.pista}
              </li>
            ))}
          </ul>
        </>
      )}
      {ver ? (
        <div className="mt-2">
          <p className="text-[16px] font-medium" lang="en">{c.corregido}</p>
          <div className="mt-1">
            <GuardarFrase en={c.corregido} origen="correccion" nota={c.explicacion || undefined} />
          </div>
          {c.explicacion && <p className="mt-1 text-[14px]">{c.explicacion}</p>}
          {c.siguiente && <p className="mt-1 text-[14px] text-muted">Próximo intento: {c.siguiente}</p>}
        </div>
      ) : (
        c.marcas.length > 0 && (
          <button type="button" onClick={() => setVer(true)} className={`${boton} mt-2`}>
            Ver la corrección
          </button>
        )
      )}
      {oral && <p className="mt-2 text-[12px] text-muted">Revisa tu texto transcrito, no tu acento. Si una palabra parece mal oída, puede ser error de la transcripción.</p>}
    </div>
  );
}

/** Práctica guiada de ítems con respuesta (elección, lectura, escritura, dictado). */
function Guiada({ leccionId, nivel, a, inicio, resueltos, onAvance }: { leccionId: string; nivel: string; a: Actividad; inicio: number; resueltos: DetalleLeccion['items']; onAvance: (i: number, terminado: boolean) => void }) {
  const items = a.guiada ?? [];
  const [i, setI] = useState(Math.min(inicio, items.length));
  const [resp, setResp] = useState('');
  const [ayuda, setAyuda] = useState(false);
  const [pista, setPista] = useState(false);
  const [r, setR] = useState<{ correcto: boolean | null; solucion: string | null; explicacion: string | null; modo: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState('');
  const it: Item | undefined = items[i];
  const eleccion = a.tipo === 'eleccion' || a.tipo === 'lectura';
  // El audio de este ítem y del siguiente quedan listos antes de tocar «Escuchar».
  usePrecargarAudio([it?.audio, items[i + 1]?.audio]);

  async function responder(valor: string) {
    if (!it || !valor.trim()) return setAviso('Escribe una respuesta primero.');
    setEnviando(true);
    setAviso('');
    try {
      setR(await inglesApi.intento({ cliente_id: uid(), leccion_id: leccionId, actividad_id: a.id, item_id: it.id, respuesta: valor, ayuda }));
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se pudo enviar.');
    } finally {
      setEnviando(false);
    }
  }
  function siguiente() {
    const n = i + 1;
    setI(n);
    setResp('');
    setAyuda(false);
    setPista(false);
    setR(null);
    onAvance(n, n >= items.length);
  }

  if (!it) {
    const primeros = resueltos.filter((x) => x.actividad_id === a.id && x.correcto === 1 && x.ayuda === 0).length;
    return (
      <div className={caja}>
        <p className="font-semibold">Práctica guiada completa</p>
        <p className="mt-1 text-[14px] text-muted">
          {items.length} ítems. Los que fallaste quedaron en Práctica → Mis errores.{primeros > 0 && ` Sin ayuda acertaste ${primeros}.`}
        </p>
        <button type="button" onClick={() => { setI(0); onAvance(0, true); }} className={`${boton} mt-2`}>
          Practicar otra vez
        </button>
      </div>
    );
  }
  return (
    <section aria-label="Práctica guiada" className={caja}>
      <div className="flex items-center justify-between text-[13px] text-muted">
        <span className="font-semibold uppercase tracking-[0.12em]">Práctica guiada</span>
        <span>
          {i + 1} de {items.length}
        </span>
      </div>
      <div className="mt-1 h-1 rounded-full bg-white/10">
        <div className="h-1 rounded-full bg-accent" style={{ width: `${(i / items.length) * 100}%` }} />
      </div>
      <Instruccion ins={a.instruccion} nivel={nivel} />
      <IlustracionIngles id={it.ilustracion} className="mt-2" />
      {it.enunciado && <p className="mt-3 text-[17px] font-medium">{it.enunciado}</p>}
      {it.audio && a.tipo !== 'oral' && (
        <div className="mt-2">
          <Escuchar id={`${a.id}-${it.id}`} texto={it.audio} />
          {r && <p className="mt-2 text-[14px] text-muted" lang="en">Transcripción: «{it.audio}»</p>}
        </div>
      )}
      {eleccion ? (
        <div className="mt-3 grid gap-2">
          {it.opciones!.map((o, k) => {
            const elegido = r && resp === String(k);
            const correcta = r && k === it.correcta;
            return (
              <button
                key={k}
                type="button"
                disabled={!!r || enviando}
                onClick={() => {
                  setResp(String(k));
                  void responder(String(k));
                }}
                className={`min-h-12 rounded-xl border px-3 text-left text-[16px] ${correcta ? 'border-emerald-400/70 bg-emerald-400/10' : elegido ? 'border-red-400/70 bg-red-400/10' : 'border-white/15'}`}
                lang="en"
              >
                {o}
              </button>
            );
          })}
        </div>
      ) : (
        <form
          className="mt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void responder(resp);
          }}
        >
          <input
            value={resp}
            onChange={(e) => (setResp(e.target.value), setAviso(''))}
            disabled={!!r}
            lang="en"
            autoCapitalize="sentences"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Tu respuesta en inglés"
            placeholder="Escribe en inglés…"
            className="min-h-12 w-full rounded-xl border border-white/15 bg-surface px-3 text-[17px] focus:border-accent focus:outline-none"
          />
          {!r && (
            <button type="submit" disabled={enviando} className={`${principal} mt-2`}>
              {enviando ? 'Revisando…' : 'Comprobar'}
            </button>
          )}
        </form>
      )}
      {aviso && <p role="alert" className="mt-2 text-[14px] text-red-300">{aviso}</p>}
      {!r && (
        <div className="mt-3 flex flex-wrap gap-2">
          {it.pista && (
            <button type="button" onClick={() => (setPista(true), setAyuda(true))} className={boton}>
              Pista
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setAyuda(true);
              if (eleccion) setPista(true);
              else setResp(it.respuestas?.[0] ?? '');
            }}
            className={boton}
          >
            Ver respuesta
          </button>
        </div>
      )}
      {pista && !r && (
        <p className="mt-2 text-[15px] text-amber-100">
          {it.pista}
          {eleccion && ayuda && <span className="block text-muted">Respuesta: {it.opciones![it.correcta!]}</span>}
        </p>
      )}
      {ayuda && !r && <p className="mt-1 text-[12px] text-muted">Este intento quedará como «con ayuda».</p>}
      {r && (
        <div role="status" className={`mt-3 rounded-xl p-3 ${r.correcto ? 'bg-emerald-400/10' : 'bg-red-400/10'}`}>
          <p className="font-semibold">{r.correcto ? '✓ Correcto' : '✗ No es correcto'}{r.modo === 'asistido' ? ' · con ayuda' : ''}</p>
          {r.solucion && (
            <p className="mt-1 text-[16px]" lang="en">
              Respuesta esperada: {r.solucion}
            </p>
          )}
          {(r.explicacion ?? it.explicacion) && <p className="mt-1 text-[14px]">{r.explicacion ?? it.explicacion}</p>}
          <button type="button" onClick={siguiente} className={`${principal} mt-3`}>
            {i + 1 < items.length ? 'Siguiente' : 'Terminar práctica'}
          </button>
        </div>
      )}
    </section>
  );
}

export function ActividadIngles({ d, a, onCambio, pomodoro }: { d: DetalleLeccion; a: Actividad & { bloque: string }; onCambio: () => void; pomodoro?: ReactNode }) {
  const l = d.leccion;
  const prog = d.progreso[a.id];
  const hecha = prog?.estado === 'hecha';
  const ms = useTiempoReal(l.id, a.id);
  usePrecargarAudio([a.ejemplo.en, a.ejemplo2.en, ...(a.frases ?? []), ...(a.tipo === 'oral' ? (a.guiada ?? []).map((x) => x.audio) : [])]);
  const [verReloj, setVerReloj] = useState(true);
  const [listoGuiada, setListoGuiada] = useState(() => (prog?.item ?? 0) >= (a.guiada?.length ?? 0) && (a.guiada?.length ?? 0) > 0);
  const [borrador, setBorrador] = useState(prog?.borrador ?? '');
  const [tomas, setTomas] = useState(d.tomas.filter((t) => t.actividad_id === a.id));
  const [reps, setReps] = useState<number[]>(() => ((prog?.datos?.reps as number[] | undefined) ?? (a.frases ?? []).map(() => 0)));
  const [verSolucion, setVerSolucion] = useState(false);
  const [aviso, setAviso] = useState('');
  const guardarBorrador = useRef<number>(0);
  const todas = l.bloques.flatMap((b) => b.actividades.map((x) => x.id));
  const siguiente = todas[todas.indexOf(a.id) + 1];

  useEffect(() => {
    void inglesApi.progreso({ leccion_id: l.id, actividad_id: a.id, item: prog?.item ?? 0 }).catch(() => undefined);
    // Solo al abrir: guarda «dónde quedaste» para Hoy.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [l.id, a.id]);

  function cambiarBorrador(t: string) {
    setBorrador(t);
    window.clearTimeout(guardarBorrador.current);
    guardarBorrador.current = window.setTimeout(() => void inglesApi.progreso({ leccion_id: l.id, actividad_id: a.id, borrador: t }).catch(() => undefined), 1200);
  }
  function nuevaToma(t: TomaGuardada, item?: string, ronda?: number) {
    setTomas((x) => [
      ...x,
      { id: t.cliente_id, actividad_id: a.id, item_id: item ?? null, ronda: ronda ?? null, duracion_ms: t.duracion_ms, habla_ms: t.habla_ms, pausas: t.pausas, texto: t.texto, palabras: t.palabras, faltan: t.faltan, correccion: null, creado: new Date().toISOString() },
    ]);
  }
  const palabras = borrador.trim() ? borrador.trim().split(/\s+/).length : 0;
  const faltanBorrador = a.claves ? faltantes(borrador, a.claves) : [];
  const ultimaDe = (item?: string, ronda?: number) => [...tomas].reverse().find((t) => (item ? t.item_id === item : true) && (ronda ? t.ronda === ronda : true));

  const cumple =
    a.tipo === 'eleccion' || a.tipo === 'lectura' || a.tipo === 'escribir' || a.tipo === 'dictado'
      ? listoGuiada
      : a.tipo === 'oral'
        ? (a.guiada ?? []).every((it) => ultimaDe(it.id))
        : a.tipo === 'produccion'
          ? a.modo === 'escribir'
            ? palabras >= (a.min_palabras ?? 1) && faltanBorrador.length === 0
            : !!ultimaDe()
          : a.tipo === 'shadowing'
            ? reps.every((n) => n >= 3)
            : a.tipo === 'fluidez432'
              ? [1, 2, 3].every((r) => ultimaDe(undefined, r))
              : true;

  async function marcarHecha() {
    setAviso('');
    try {
      const r = await inglesApi.progreso({ leccion_id: l.id, actividad_id: a.id, estado: 'hecha', borrador: a.tipo === 'produccion' ? borrador : undefined });
      if (r.tarjetas_nuevas) setAviso(`Clase completa: ${r.tarjetas_nuevas} expresiones entran a tus repasos desde mañana.`);
      onCambio();
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se pudo guardar.');
    }
  }

  let practica: ReactNode = null;
  if (['eleccion', 'lectura', 'escribir', 'dictado'].includes(a.tipo))
    practica = (
      <Guiada
        leccionId={l.id}
        a={a}
        inicio={prog?.item ?? 0}
        resueltos={d.items}
        nivel={l.nivel}
        onAvance={(i, fin) => {
          if (fin) setListoGuiada(true);
          void inglesApi.progreso({ leccion_id: l.id, actividad_id: a.id, item: i }).catch(() => undefined);
        }}
      />
    );
  else if (a.tipo === 'oral')
    practica = (a.guiada ?? []).map((it, k) => {
      const t = ultimaDe(it.id);
      return (
        <section key={it.id} aria-label={`Pregunta ${k + 1}`} className={caja}>
          <p className="text-[13px] text-muted">Pregunta {k + 1} de {a.guiada!.length}</p>
          {k === 0 && <Instruccion ins={a.instruccion} nivel={l.nivel} />}
          <div className="mt-2">
            <Escuchar id={`${a.id}-${it.id}`} texto={it.audio!} etiqueta="Escuchar la pregunta" />
          </div>
          <GrabadoraIngles leccionId={l.id} actividadId={a.id} itemId={it.id} limiteMs={30_000} etiqueta={t ? 'Grabar otra vez' : 'Grabar respuesta'} onGuardada={(x) => nuevaToma(x, it.id)} />
          {t && (
            <div className="mt-2 text-[15px]">
              {t.texto !== null && <p lang="en">Dijiste: «{t.texto}»</p>}
              {t.faltan && t.faltan.length > 0 ? (
                <p className="text-amber-200">Faltó usar: {t.faltan.join(', ')}</p>
              ) : (
                t.faltan && <p className="text-emerald-300">✓ Usaste las palabras clave.</p>
              )}
              <details className="mt-1">
                <summary className="cursor-pointer text-accent">Ver modelo</summary>
                <p lang="en">{it.modelo}</p>
              </details>
              {t.texto && <Jarvis leccionId={l.id} a={a} itemId={it.id} texto={t.texto} oral tomaId={t.id} inicial={t.correccion} />}
            </div>
          )}
        </section>
      );
    });
  else if (a.tipo === 'produccion' && a.modo === 'escribir')
    practica = (
      <section aria-label="Producción" className={caja}>
        <Instruccion ins={a.instruccion} nivel={l.nivel} />
        <p className="font-semibold">{a.consigna}</p>
        <textarea
          value={borrador}
          onChange={(e) => cambiarBorrador(e.target.value)}
          rows={6}
          lang="en"
          spellCheck={false}
          aria-label="Tu texto en inglés"
          className="mt-2 w-full rounded-xl border border-white/15 bg-surface px-3 py-2 text-[17px] focus:border-accent focus:outline-none"
        />
        <p className="text-[13px] text-muted">
          {palabras} palabras (mínimo {a.min_palabras}) · se guarda solo
          {faltanBorrador.length > 0 && ` · falta usar: ${faltanBorrador.join(', ')}`}
        </p>
        <Jarvis leccionId={l.id} a={a} texto={borrador} oral={false} />
      </section>
    );
  else if (a.tipo === 'produccion')
    practica = (
      <section aria-label="Producción" className={caja}>
        <Instruccion ins={a.instruccion} nivel={l.nivel} />
        <p className="font-semibold">{a.consigna}</p>
        <GrabadoraIngles leccionId={l.id} actividadId={a.id} limiteMs={45_000} etiqueta={ultimaDe() ? 'Grabar otra toma' : 'Grabar'} onGuardada={(x) => nuevaToma(x)} />
        {(() => {
          const t = ultimaDe();
          if (!t) return null;
          return (
            <div className="mt-2 text-[15px]">
              {t.texto !== null && <p lang="en">«{t.texto}»</p>}
              <p className="text-[13px] text-muted">
                {Math.round(t.duracion_ms / 1000)} s · {t.pausas} pausas{t.palabras !== null && ` · ${t.palabras} palabras`}
                {t.faltan?.length ? ` · faltó: ${t.faltan.join(', ')}` : ''}
              </p>
              {t.texto && <Jarvis leccionId={l.id} a={a} texto={t.texto} oral tomaId={t.id} inicial={t.correccion} />}
            </div>
          );
        })()}
      </section>
    );
  else if (a.tipo === 'shadowing')
    practica = (
      <section aria-label="Shadowing" className={caja}>
        <Instruccion ins={a.instruccion} nivel={l.nivel} />
        <p className="text-[14px] text-muted">Escucha, repite encima del audio y marca cada repetición. Tres por frase; la tercera, sin leer. Con «Grabarme» ves qué palabras se entendieron y comparas tu voz con el modelo (cada toma guardada cuenta como una repetición).</p>
        <ol className="mt-2 space-y-3">
          {a.frases!.map((f, k) => {
            const marcar = () => {
              const n = reps.map((x, j) => (j === k ? Math.min(3, x + 1) : x));
              setReps(n);
              void inglesApi.progreso({ leccion_id: l.id, actividad_id: a.id, datos: { reps: n } }).catch(() => undefined);
            };
            const t = ultimaDe(`f${k}`);
            return (
              <li key={k} className="rounded-xl border border-white/10 p-3">
                <p className="text-[17px] font-medium" lang="en">
                  <PalabrasTocables texto={f} />
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Escuchar id={`${a.id}-f${k}`} texto={f} />
                  <button
                    type="button"
                    aria-label={`Marcar repetición de la frase ${k + 1}`}
                    onClick={marcar}
                    className={`${boton} ${reps[k] >= 3 ? 'border-emerald-400/60 text-emerald-300' : ''}`}
                  >
                    {reps[k] >= 3 ? '✓ 3/3' : `Repetí · ${reps[k]}/3`}
                  </button>
                </div>
                <details className="mt-2">
                  <summary className="cursor-pointer text-[15px] text-accent">🎙 Grabarme y revisar</summary>
                  <GrabadoraIngles
                    leccionId={l.id}
                    actividadId={a.id}
                    itemId={`f${k}`}
                    limiteMs={20_000}
                    etiqueta={t ? 'Grabar otra vez' : 'Grabar la frase'}
                    esperado={f}
                    tipo="shadowing"
                    comparar
                    onGuardada={(x) => (nuevaToma(x, `f${k}`), marcar())}
                  />
                  {t?.texto != null && <Diferencias esperado={f} dicho={t.texto} />}
                </details>
              </li>
            );
          })}
        </ol>
      </section>
    );
  else if (a.tipo === 'fluidez432') {
    const rondas = a.rondas!;
    const ppm = progreso432(rondas.map((_, k) => ultimaDe(undefined, k + 1)).map((t) => ({ palabras: t?.palabras ?? null, habla_ms: t?.habla_ms ?? 0 })));
    practica = (
      <section aria-label="Fluidez" className={caja}>
        <Instruccion ins={a.instruccion} nivel={l.nivel} />
        <p className="font-semibold">{a.consigna}</p>
        {rondas.map((s, k) => {
          const t = ultimaDe(undefined, k + 1);
          return (
            <div key={k} className="mt-3 rounded-xl border border-white/10 p-3">
              <p className="text-[15px] font-semibold">
                Ronda {k + 1} · {s} s{t && ` · ${ppm.ppm[k] ?? '—'} palabras/min · ${t.pausas} pausas`}
              </p>
              <GrabadoraIngles leccionId={l.id} actividadId={a.id} ronda={k + 1} limiteMs={s * 1000} etiqueta={t ? 'Repetir ronda' : `Grabar ronda de ${s} s`} onGuardada={(x) => nuevaToma(x, undefined, k + 1)} />
            </div>
          );
        })}
        {ppm.cambio !== null && (
          <p className="mt-3 text-[15px]">
            De la ronda 1 a la 3: {ppm.cambio >= 0 ? '+' : ''}
            {ppm.cambio} palabras por minuto.
          </p>
        )}
      </section>
    );
  }

  return (
    <article>
      <header className="pt-4">
        <Link to={`${BASE_INGLES}?leccion=${l.id}`} className="text-[14px] text-accent">
          ← {l.id} · {l.titulo}
        </Link>
        <p className="mt-3 text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">
          {NOMBRE_BLOQUE[a.bloque]} · {NOMBRE_TIPO[a.practica]} · {a.minutos} min
        </p>
        <h1 className="mt-1 font-display text-[26px] font-bold leading-tight">{a.titulo}</h1>
        <div className="mt-1 flex items-center justify-between gap-2 text-[14px] text-muted">
          <p>{a.objetivo}</p>
        </div>
        <button type="button" onClick={() => setVerReloj(!verReloj)} className="mt-2 text-[13px] text-muted" aria-label={verReloj ? 'Ocultar cronómetro' : 'Mostrar cronómetro'}>
          ⏱ {verReloj ? `${reloj(ms)} en esta actividad · se pausa si sales` : 'Mostrar cronómetro'}
        </button>
        {pomodoro}
      </header>

      <section aria-label="Aprende" className={caja}>
        <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Aprende</p>
        <IlustracionIngles id={a.ilustracion} className="mt-2" />
        <div className="mt-1">
          <Parrafos texto={a.ensenanza} />
        </div>
        <Ejemplo titulo="Ejemplo resuelto" e={a.ejemplo} id={`${a.id}-ej`} />
      </section>

      {tecnica(a.tecnica) && (
        <details className="mt-3 rounded-2xl border border-accent/30 bg-accent/5 p-4" data-testid="ingles-tecnica">
          <summary className="cursor-pointer text-[15px]">
            <span className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Técnica · </span>
            {tecnica(a.tecnica)!.nombre}
          </summary>
          <p className="mt-2 text-[14px] text-muted">{tecnica(a.tecnica)!.para}</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-[15px]">
            {tecnica(a.tecnica)!.como.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ol>
          <p className="mt-2 text-[14px]">
            <span className="font-semibold">Evita:</span> {tecnica(a.tecnica)!.error}
          </p>
        </details>
      )}

      {a.texto && (
        <section aria-label="Lectura" className={caja}>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Lee</p>
          <div className="mt-1" lang="en">
            <ParrafosTocables texto={a.texto} />
          </div>
          <p className="mt-1 text-[12px] text-muted">Toca una palabra para ver su significado.</p>
          <div className="mt-2">
            <Escuchar id={`${a.id}-texto`} texto={a.texto.replace(/\*\*[^*]+:\*\*/g, '')} etiqueta="Escuchar el texto" />
          </div>
        </section>
      )}

      {practica}

      <section aria-label="Cierre" className={caja}>
        <details>
          <summary className="cursor-pointer text-[15px] text-accent">Pista general</summary>
          <p className="mt-1 text-[15px]">{a.pista}</p>
        </details>
        <div className="mt-2">
          {verSolucion ? (
            <p className="text-[15px]" lang="en">{a.solucion}</p>
          ) : (
            <button type="button" onClick={() => setVerSolucion(true)} className="text-[15px] text-accent">
              Ver solución
            </button>
          )}
        </div>
        <Ejemplo titulo="Segundo ejemplo" e={a.ejemplo2} id={`${a.id}-ej2`} />
        <p className="mt-3 text-[14px]">
          <span className="font-semibold">Evidencia:</span> {a.evidencia}
        </p>
      </section>

      <div className="mt-4">
        {hecha ? (
          <p className="text-center text-[15px] text-emerald-300">✓ Actividad hecha</p>
        ) : (
          <>
            <button type="button" onClick={marcarHecha} disabled={!cumple} className={principal}>
              Marcar como hecha
            </button>
            {!cumple && <p className="mt-1 text-center text-[13px] text-muted">Se activa cuando completas la práctica.</p>}
          </>
        )}
        {aviso && <p role="status" className="mt-2 text-center text-[15px] text-accent">{aviso}</p>}
        {siguiente && (
          <Link to={`${BASE_INGLES}?leccion=${l.id}&actividad=${siguiente}`} className="mt-3 flex min-h-12 items-center justify-center rounded-full border border-accent/50 font-semibold text-accent">
            Siguiente actividad →
          </Link>
        )}
      </div>
    </article>
  );
}
