// Laboratorio de inglés (0.26): eliges un ejercicio, ves en qué consiste y qué hacer, y practicas.
// Conversación con JARVIS, speaking libre, shadowing con revisión, sonidos difíciles, lectura en voz alta,
// los ejercicios orales de tus clases e historial. El audio se queda en el iPhone.
import { useEffect, useMemo, useState } from 'react';
import { Link } from '../lib/router';
import { ApiError } from '../lib/api';
import { audiosLocales } from '../lib/voz-audio';
import {
  BASE_INGLES, guardarSubtitulos, inglesApi, leerSubtitulos, subtitulosDisponibles, useHablar, useTiempoReal,
  type CierreConversacion, type ConversacionIngles, type EscenarioIngles, type Leccion, type MensajeConversacion, type Toma,
} from '../lib/ingles';
import { Escuchar, Jarvis } from '../components/ActividadIngles';
import { GrabadoraIngles, type TomaGuardada } from '../components/GrabadoraIngles';
import { Diferencias, EscuchaComparada, PalabrasTocables, RitmoHabla } from '../components/HablaIngles';
import { EscucharMini } from '../components/KitIngles';
import { GuardarFrase } from '../components/CuadernoIngles';
import { CADA_DIAS_MUESTRA, MUESTRA_HABLA, MUESTRA_LECTURA } from '../components/SeguimientoIngles';
import { SONIDOS } from '../../worker/ingles-voz';
import type { Actividad } from '../../worker/ingles-leccion';

const caja = 'mt-3 rounded-2xl border border-white/10 bg-card/70 p-4';
const etiqueta = 'text-[12px] font-semibold uppercase tracking-[0.12em] text-muted';
const boton = 'min-h-11 rounded-full border border-white/15 px-4 text-[15px]';
const LIBRE = 'LIBRE';
const TEMAS = [
  { en: 'Introduce yourself', es: 'Preséntate' },
  { en: 'Describe your typical day', es: 'Describe tu día' },
  { en: 'Talk about your city', es: 'Habla de tu ciudad' },
  { en: 'Explain what you do at work', es: 'Explica tu trabajo' },
  { en: 'Talk about your last weekend', es: 'Tu último fin de semana' },
  { en: 'Describe a goal for this year', es: 'Una meta de este año' },
];
const ORALES = ['oral', 'produccion', 'fluidez432', 'shadowing'];
type TomaLab = Toma & { leccion_id: string; cliente_id: string };
const fechaHora = (iso: string) => new Date(iso).toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' });
const sinNombres = (t: string) => t.replace(/\*\*[^*]+:\*\*/g, '').replace(/\s+/g, ' ').trim();

type IdEjercicio = 'conversacion' | 'libre' | 'larga' | 'shadowing' | 'sonidos' | 'lectura' | 'muestra' | 'clases' | 'historial';
const CON_TIEMPO: IdEjercicio[] = ['conversacion', 'libre', 'larga', 'shadowing', 'sonidos', 'lectura', 'muestra'];
const EJERCICIOS: { id: IdEjercicio; icono: string; titulo: string; consiste: string; pasos: string[] }[] = [
  {
    id: 'conversacion', icono: '💬', titulo: 'Conversación con JARVIS',
    consiste: 'Un role-play por voz en una situación real (networking, hotel, aeropuerto…). JARVIS hace de la otra persona y te habla a tu nivel. No te corrige durante la charla: al final te da una devolución con lo que hiciste bien, tus errores y frases útiles.',
    pasos: ['Elige una situación y lee el objetivo.', 'Escucha a JARVIS (▶) y graba tu respuesta: habla, no leas.', 'Revisa la transcripción y toca «Enviar a JARVIS».', 'Tras 4 a 8 turnos, toca «Terminar y ver devolución».'],
  },
  {
    id: 'libre', icono: '🎤', titulo: 'Speaking libre',
    consiste: 'Hablas hasta 2 minutos sobre un tema sin leer. Ves la transcripción, tus pausas y velocidad, y JARVIS revisa lo que dijiste.',
    pasos: ['Elige un tema o escribe el tuyo.', 'Piensa 20 segundos tus ideas (sin escribirlas).', 'Graba y habla sin detenerte a corregirte.', 'Pide la revisión de JARVIS y repite usando la versión corregida.'],
  },
  {
    id: 'larga', icono: '⏳', titulo: 'Toma larga (3–5 min)',
    consiste: 'Hablas de 3 a 5 minutos seguidos sobre un tema, como en una presentación o una entrevista. Entrena aguante, orden de ideas y fluidez. Ves tu velocidad, pausas y muletillas, y JARVIS revisa lo que dijiste.',
    pasos: ['Elige un tema y mira la estructura sugerida (no escribas el texto).', 'Graba al menos 3 minutos sin detenerte; si te trabas, parafrasea.', 'Escúchate una vez y anota lo que repetirías mejor.', 'Pide la revisión de JARVIS y vuelve a grabar el mismo tema otro día.'],
  },
  {
    id: 'shadowing', icono: '🎧', titulo: 'Shadowing con revisión',
    consiste: 'Imitas una frase nativa: ritmo, unión de palabras y entonación. Al grabarte ves qué palabras se entendieron y comparas tu voz con el modelo.',
    pasos: ['Pega una frase en inglés (de una serie, un podcast o tu clase).', 'Escúchala 2 o 3 veces, también en lento.', 'Grábate repitiéndola y mira qué palabras se reconocieron.', 'Toca «Comparar: modelo y luego yo» y ajusta lo que suene distinto.'],
  },
  {
    id: 'sonidos', icono: '👂', titulo: 'Sonidos difíciles',
    consiste: 'Pares mínimos: palabras que solo cambian en un sonido que el español no tiene (ship/sheep, b/v, thirteen/thirty…). Primero entrenas el oído y luego la boca.',
    pasos: ['Elige un sonido y lee cómo se hace.', 'Escucha cada par varias veces.', 'Haz la prueba de oído: escucha y elige cuál palabra sonó.', 'Graba el par y revisa si se reconocieron las dos palabras.'],
  },
  {
    id: 'lectura', icono: '📖', titulo: 'Lectura en voz alta',
    consiste: 'Lees un texto de tus clases (o uno que pegues) en voz alta. Recibes el % de palabras reconocidas, las palabras que se oyeron distinto, tus pausas y tu velocidad.',
    pasos: ['Elige un texto de tus clases o pega uno.', 'Escucha el modelo una vez.', 'Graba la lectura completa, sin prisa.', 'Repite las palabras marcadas en ámbar o rojo y vuelve a grabar.'],
  },
  {
    id: 'muestra', icono: '📈', titulo: 'Muestra de voz',
    consiste: `Cada ${CADA_DIAS_MUESTRA} días grabas exactamente lo mismo: un texto fijo leído y un minuto hablando de ti. Como siempre es igual, en Progreso ves cómo cambian tu velocidad, tus pausas y cuánto se te entiende.`,
    pasos: ['Lee el texto fijo en voz alta, a tu ritmo natural.', 'Habla un minuto con la misma consigna de siempre.', 'Guarda las dos tomas.', 'Mira tu evolución en Progreso → Tu voz en el tiempo.'],
  },
  {
    id: 'clases', icono: '📚', titulo: 'Ejercicios orales de tus clases',
    consiste: 'Acceso directo a los ejercicios de speaking de tus lecciones para repetirlos cuando quieras.',
    pasos: ['Toca un ejercicio.', 'Hazlo de nuevo; cada toma queda guardada.'],
  },
  {
    id: 'historial', icono: '🗂', titulo: 'Tus tomas',
    consiste: 'Todas tus grabaciones con su transcripción, el % reconocido y la corrección de JARVIS. El audio solo está en este iPhone.',
    pasos: ['Escucha tomas antiguas para notar tu avance.'],
  },
];

function Reproducir({ clienteId }: { clienteId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [falta, setFalta] = useState(false);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  if (url) return <audio controls src={url} className="mt-2 w-full" />;
  if (falta) return <p className="mt-1 text-[12px] text-muted">El audio no está en este iPhone.</p>;
  return (
    <button
      type="button"
      onClick={async () => {
        const b = await audiosLocales.leer(`ingles:${clienteId}`);
        if (b) setUrl(URL.createObjectURL(b));
        else setFalta(true);
      }}
      className="mt-1 text-[14px] text-accent"
    >
      ▶ Escuchar mi toma
    </button>
  );
}

export function LabIngles() {
  const [tomas, setTomas] = useState<TomaLab[] | null>(null);
  const [lecciones, setLecciones] = useState<Leccion[]>([]);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [ej, setEj] = useState<IdEjercicio | null>(() => {
    const q = new URLSearchParams(window.location.search).get('ej');
    return EJERCICIOS.some((e) => e.id === q) ? (q as IdEjercicio) : null;
  });
  // El tiempo en el laboratorio también cuenta en tu semana (con su bloque y tipo de práctica).
  useTiempoReal('LAB', ej && CON_TIEMPO.includes(ej) ? ej : null);

  useEffect(() => {
    inglesApi
      .laboratorio()
      .then((r) => (setTomas(r.tomas), setEstado('ok')))
      .catch((e) => setEstado(e instanceof ApiError && e.status === 401 ? 'sin_sesion' : 'error'));
    inglesApi
      .resumen()
      .then((r) => Promise.all(r.lecciones.map((l) => inglesApi.leccion(l.id).then((d) => d.leccion))))
      .then(setLecciones)
      .catch(() => undefined);
  }, []);
  const agregar = (t: TomaGuardada, actividad: string, extra: Partial<TomaLab> = {}) =>
    setTomas((x) => [
      {
        id: t.cliente_id, cliente_id: t.cliente_id, leccion_id: LIBRE, actividad_id: actividad, item_id: null, ronda: null, duracion_ms: t.duracion_ms, habla_ms: t.habla_ms,
        pausas: t.pausas, texto: t.texto, palabras: t.palabras, faltan: t.faltan, correccion: null, creado: new Date().toISOString(), reconocido: t.reconocido, ...extra,
      },
      ...(x ?? []),
    ]);
  const nivel = lecciones.at(-1)?.nivel ?? 'A1';
  const actual = EJERCICIOS.find((e) => e.id === ej);

  return (
    <>
      <header className="pb-1 pt-6">
        {actual ? (
          <button type="button" onClick={() => setEj(null)} className="text-[14px] text-accent">
            ← Laboratorio
          </button>
        ) : (
          <Link to="/explorar" className="text-[14px] text-accent">
            ← Mi espacio
          </Link>
        )}
        <h1 className="mt-2 font-display text-[30px] font-bold leading-tight">{actual ? `${actual.icono} ${actual.titulo}` : 'Laboratorio de inglés'}</h1>
        {!actual && <p className="mt-1 text-[15px] text-muted">Elige un ejercicio. El audio se queda en este iPhone; al servidor va solo el texto y tus cifras.</p>}
      </header>
      {estado === 'sin_sesion' && (
        <p className="mt-3 rounded-2xl border border-white/10 bg-surface p-4 text-[15px]">
          Inicia sesión para guardar tus tomas.{' '}
          <Link to="/perfil" className="text-accent underline">
            Entrar con tu passkey
          </Link>
        </p>
      )}

      {!actual && (
        <>
          <ul className="mt-2 grid gap-2" aria-label="Ejercicios">
            {EJERCICIOS.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => setEj(e.id)} className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-white/10 bg-card/70 px-4 py-3 text-left">
                  <span aria-hidden="true" className="text-[24px]">{e.icono}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] font-semibold">{e.titulo}</span>
                    <span className="line-clamp-2 block text-[13px] text-muted">{e.consiste}</span>
                  </span>
                  <span aria-hidden="true" className="text-accent">›</span>
                </button>
              </li>
            ))}
          </ul>
          <AjusteSubtitulos />
        </>
      )}

      {actual && (
        <details open={!tomas?.length} className="mt-2 rounded-2xl border border-accent/30 bg-accent/5 p-4" data-testid="lab-explicacion">
          <summary className="cursor-pointer text-[15px] font-semibold">En qué consiste y qué hacer</summary>
          <p className="mt-2 text-[15px]">{actual.consiste}</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-[15px]">
            {actual.pasos.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ol>
        </details>
      )}

      {ej === 'conversacion' && <Conversacion nivel={nivel} onToma={(t) => agregar(t, 'conversacion')} />}
      {ej === 'libre' && <Libre onToma={(t) => agregar(t, 'libre')} />}
      {ej === 'larga' && <TomaLarga onToma={(t) => agregar(t, 'larga', { tipo: 'larga' })} />}
      {ej === 'muestra' && <Muestra onToma={(t, a) => agregar(t, a, { tipo: 'muestra' })} />}
      {ej === 'shadowing' && <ShadowingLibre onToma={(t, f) => agregar(t, 'shadowing', { esperado: f, tipo: 'shadowing' })} />}
      {ej === 'sonidos' && <Sonidos onToma={(t) => agregar(t, 'sonidos', { tipo: 'sonidos' })} />}
      {ej === 'lectura' && <Lectura lecciones={lecciones} onToma={(t, txt) => agregar(t, 'lectura', { esperado: txt, tipo: 'lectura' })} />}
      {ej === 'clases' && <Clases lecciones={lecciones} />}
      {ej === 'historial' && <Historial tomas={tomas} cargando={estado === 'cargando'} />}
    </>
  );
}

function AjusteSubtitulos() {
  const [on, setOn] = useState(leerSubtitulos);
  const disponible = typeof window !== 'undefined' && subtitulosDisponibles();
  return (
    <section aria-label="Subtítulos en vivo" className={caja}>
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={on}
          disabled={!disponible}
          onChange={(e) => (setOn(e.target.checked), guardarSubtitulos(e.target.checked))}
          className="mt-1 h-5 w-5 accent-[var(--color-accent)]"
        />
        <span>
          <span className="block text-[15px] font-semibold">Subtítulos en vivo mientras hablas</span>
          <span className="block text-[13px] text-muted">
            Ves tus palabras mientras grabas. Usa el reconocimiento de voz de Safari, que <strong>envía tu audio a Apple</strong> durante la grabación. Apagado por defecto; la transcripción final sigue siendo la de JARVIS.
            {!disponible && ' Este navegador no lo permite.'}
          </span>
        </span>
      </label>
    </section>
  );
}

// ── Conversación ───────────────────────────────────────────────────────────────
function Conversacion({ nivel, onToma }: { nivel: string; onToma: (t: TomaGuardada) => void }) {
  const [escenarios, setEscenarios] = useState<EscenarioIngles[]>([]);
  const [historial, setHistorial] = useState<ConversacionIngles[]>([]);
  const [maxTurnos, setMaxTurnos] = useState(8);
  const [activa, setActiva] = useState<{ id: string; escenario: EscenarioIngles; mensajes: MensajeConversacion[]; terminado: boolean } | null>(null);
  const [cierre, setCierre] = useState<CierreConversacion | null>(null);
  const [escrito, setEscrito] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState('');
  const voz = useHablar('conversacion-jarvis');

  useEffect(() => {
    inglesApi
      .conversaciones()
      .then((r) => (setEscenarios(r.escenarios), setHistorial(r.conversaciones), setMaxTurnos(r.max_turnos)))
      .catch((e) => setAviso(e instanceof Error ? e.message : 'No se pudo cargar.'));
  }, []);

  async function empezar(e: EscenarioIngles) {
    setAviso('');
    setCierre(null);
    setOcupado(true);
    try {
      const r = await inglesApi.conversar({ escenario: e.id, nivel });
      setActiva({ id: r.id, escenario: e, mensajes: r.mensajes, terminado: false });
      void voz.hablar(r.mensajes[0].texto);
    } catch (x) {
      setAviso(x instanceof Error ? x.message : 'No se pudo empezar.');
    } finally {
      setOcupado(false);
    }
  }
  async function enviar(texto: string) {
    if (!activa || !texto.trim()) return;
    setAviso('');
    setOcupado(true);
    try {
      const r = await inglesApi.conversar({ id: activa.id, escenario: activa.escenario.id, nivel, texto });
      setActiva({ ...activa, mensajes: r.mensajes, terminado: r.terminado });
      setEscrito('');
      const ultimo = r.mensajes.at(-1);
      if (ultimo?.rol === 'jarvis') void voz.hablar(ultimo.texto);
    } catch (x) {
      setAviso(x instanceof Error ? x.message : 'No se pudo enviar.');
    } finally {
      setOcupado(false);
    }
  }
  async function terminar() {
    if (!activa) return;
    setOcupado(true);
    setAviso('');
    try {
      const r = await inglesApi.cierre(activa.id);
      setCierre(r.cierre);
      setHistorial((h) => [{ id: activa.id, escenario: activa.escenario.id, nivel, mensajes: activa.mensajes, cierre: r.cierre, creado: new Date().toISOString() }, ...h.filter((x) => x.id !== activa.id)]);
    } catch (x) {
      setAviso(x instanceof Error ? x.message : 'No se pudo terminar.');
    } finally {
      setOcupado(false);
    }
  }

  if (!activa)
    return (
      <>
        <section aria-label="Situaciones" className={caja}>
          <p className={etiqueta}>Elige una situación · nivel {nivel}</p>
          <ul className="mt-2 space-y-2">
            {escenarios.map((e) => (
              <li key={e.id}>
                <button type="button" disabled={ocupado} onClick={() => empezar(e)} className="w-full rounded-xl border border-white/10 p-3 text-left disabled:opacity-60">
                  <span className="block text-[16px] font-semibold">{e.titulo}</span>
                  <span className="block text-[13px] text-muted">Objetivo: {e.objetivo}</span>
                </button>
              </li>
            ))}
          </ul>
          {aviso && <p role="alert" className="mt-2 text-[14px] text-amber-200">{aviso}</p>}
        </section>
        {historial.length > 0 && (
          <section aria-label="Conversaciones anteriores" className={caja}>
            <p className={etiqueta}>Conversaciones anteriores</p>
            <ul className="mt-1 divide-y divide-white/5">
              {historial.map((c) => (
                <li key={c.id} className="py-2">
                  <details>
                    <summary className="cursor-pointer text-[15px]">
                      {escenarios.find((e) => e.id === c.escenario)?.titulo ?? c.escenario} · {fechaHora(c.creado)}
                      {c.cierre && (c.cierre.objetivo_cumplido ? ' · ✓ objetivo' : ' · objetivo pendiente')}
                    </summary>
                    <div className="mt-2 space-y-1 text-[14px]" lang="en-GB">
                      {c.mensajes.map((m, i) => (
                        <p key={i} className={m.rol === 'yo' ? 'text-accent' : ''}>
                          {m.rol === 'yo' ? 'Tú' : 'JARVIS'}: {m.texto}
                        </p>
                      ))}
                    </div>
                    {c.cierre && <Devolucion c={c.cierre} />}
                  </details>
                </li>
              ))}
            </ul>
          </section>
        )}
      </>
    );

  const turnos = activa.mensajes.filter((m) => m.rol === 'yo').length;
  return (
    <section aria-label="Conversación" className={caja}>
      <p className={etiqueta}>
        {activa.escenario.titulo} · turno {turnos}/{maxTurnos}
      </p>
      <p className="mt-1 text-[13px] text-muted">Objetivo: {activa.escenario.objetivo}</p>
      <ol className="mt-3 space-y-2" data-testid="conversacion-mensajes">
        {activa.mensajes.map((m, i) => (
          <li key={i} className={`flex items-start gap-2 ${m.rol === 'yo' ? 'flex-row-reverse' : ''}`}>
            {m.rol === 'jarvis' && <EscucharMini id={`conv-${activa.id}-${i}`} texto={m.texto} />}
            <p className={`max-w-[85%] rounded-2xl px-3 py-2 text-[16px] ${m.rol === 'yo' ? 'bg-accent/15' : 'bg-surface'}`}>
              {m.rol === 'jarvis' ? <PalabrasTocables texto={m.texto} /> : <span lang="en">{m.texto}</span>}
            </p>
          </li>
        ))}
      </ol>
      {voz.aviso && <p role="alert" className="mt-1 text-[13px] text-amber-200">{voz.aviso}</p>}
      {cierre ? (
        <>
          <Devolucion c={cierre} />
          <button type="button" onClick={() => (setActiva(null), setCierre(null))} className={`${boton} mt-3 w-full`}>
            Otra conversación
          </button>
        </>
      ) : (
        <>
          {!activa.terminado && turnos < maxTurnos && (
            <>
              <GrabadoraIngles leccionId={LIBRE} actividadId="conversacion" tipo="libre" limiteMs={60_000} etiqueta="Grabar mi respuesta" guardarTexto="Enviar a JARVIS" onGuardada={(t) => (onToma(t), t.texto ? void enviar(t.texto) : setAviso('No hubo transcripción: escribe tu respuesta abajo.'))} />
              <form className="mt-2 flex gap-2" onSubmit={(e) => (e.preventDefault(), void enviar(escrito))}>
                <input value={escrito} onChange={(e) => setEscrito(e.target.value)} maxLength={500} lang="en" placeholder="…o escríbela" aria-label="Respuesta escrita" className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/15 bg-surface px-3 text-[16px]" />
                <button type="submit" disabled={ocupado || !escrito.trim()} className={`${boton} disabled:opacity-50`}>
                  Enviar
                </button>
              </form>
            </>
          )}
          {ocupado && <p role="status" className="mt-2 text-[14px] text-muted">JARVIS está pensando…</p>}
          {aviso && <p role="alert" className="mt-2 text-[14px] text-amber-200">{aviso}</p>}
          <button type="button" disabled={ocupado || turnos === 0} onClick={terminar} className="mt-3 min-h-12 w-full rounded-full bg-accent font-semibold text-bg disabled:opacity-50">
            Terminar y ver devolución
          </button>
        </>
      )}
    </section>
  );
}

function Devolucion({ c }: { c: CierreConversacion }) {
  return (
    <div className="mt-3 space-y-2 rounded-xl bg-surface/70 p-3 text-[15px]" data-testid="conversacion-cierre">
      <p>
        <span className="font-semibold">{c.objetivo_cumplido ? '✓ Cumpliste el objetivo.' : 'Objetivo aún no cumplido.'}</span> {c.bien}
      </p>
      {c.errores.length > 0 && (
        <ul className="space-y-1.5">
          {c.errores.map((e, i) => (
            <li key={i}>
              <span className="text-red-300 line-through" lang="en">{e.dijiste}</span> → <span className="text-emerald-300" lang="en-GB">{e.mejor}</span>
              <span className="block text-[13px] text-muted">{e.por_que}</span>
              <GuardarFrase en={e.mejor} origen="correccion" nota={e.por_que} />
            </li>
          ))}
        </ul>
      )}
      {c.frases_utiles.length > 0 && (
        <>
          <p className={etiqueta}>Frases útiles</p>
          <ul className="space-y-1">
            {c.frases_utiles.map((f, i) => (
              <li key={i} className="flex items-center gap-2">
                <EscucharMini id={`util-${i}-${f.en}`} texto={f.en} />
                <span className="min-w-0 flex-1">
                  <span className="block" lang="en-GB">{f.en}</span>
                  <span className="block text-[13px] text-muted">{f.es}</span>
                </span>
                <GuardarFrase en={f.en} es={f.es} origen="conversacion" />
              </li>
            ))}
          </ul>
        </>
      )}
      {c.siguiente && <p className="text-accent">Próxima vez: {c.siguiente}</p>}
    </div>
  );
}

// ── Speaking libre ─────────────────────────────────────────────────────────────
function Libre({ onToma }: { onToma: (t: TomaGuardada) => void }) {
  const [tema, setTema] = useState(TEMAS[0].en);
  const [ultima, setUltima] = useState<TomaGuardada | null>(null);
  const libre = { id: 'libre', consigna: 'Práctica libre', objetivo: '' } as Actividad;
  return (
    <section aria-label="Práctica libre" className={caja}>
      <div className="flex flex-wrap gap-1.5">
        {TEMAS.map((t) => (
          <button key={t.en} type="button" aria-pressed={tema === t.en} onClick={() => setTema(t.en)} className={`min-h-9 rounded-full border px-3 text-[13px] ${tema === t.en ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}>
            {t.es}
          </button>
        ))}
      </div>
      <label className="mt-3 block">
        <span className="text-[13px] text-muted">Tema (puedes escribir el tuyo)</span>
        <input value={tema} onChange={(e) => setTema(e.target.value)} maxLength={200} lang="en" className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-surface px-3 text-[16px]" />
      </label>
      <GrabadoraIngles leccionId={LIBRE} actividadId="libre" tipo="libre" limiteMs={120_000} etiqueta="Grabar (hasta 2 min)" onGuardada={(t) => (setUltima(t), onToma(t))} />
      {ultima && (
        <div className="mt-3 text-[15px]">
          {ultima.texto !== null && <p lang="en">«{ultima.texto}»</p>}
          <p className="text-[13px] text-muted">
            {Math.round(ultima.duracion_ms / 1000)} s · {ultima.pausas} pausas
            {ultima.palabras !== null && ultima.habla_ms > 5000 && ` · ${Math.round(ultima.palabras / (ultima.habla_ms / 60_000))} palabras por minuto`}
          </p>
          <RitmoHabla ritmo={ultima.ritmo} muletillas={ultima.muletillas} />
          {ultima.texto && <Jarvis leccionId={LIBRE} a={libre} texto={ultima.texto} oral tomaId={ultima.cliente_id} tema={tema} />}
        </div>
      )}
    </section>
  );
}

// ── Toma larga (3–5 min) ───────────────────────────────────────────────────────
const TEMAS_LARGOS = [
  { en: 'Introduce yourself and your work', es: 'Preséntate y presenta tu trabajo', estructura: ['Who you are and where you live', 'What you do and where', 'A normal day at work', 'What you like and what is difficult', 'Your plans for this year'] },
  { en: 'Present CAENE to a foreign visitor', es: 'Presenta CAENE a un visitante extranjero', estructura: ['What CAENE is', 'Who it is for', 'What it does (events, content, courses)', 'Your role', 'Why it is important for young people'] },
  { en: 'Describe your city', es: 'Describe tu ciudad', estructura: ['Where it is and how big it is', 'The best places to visit', 'Food', 'Transport and traffic', 'What you would change'] },
  { en: 'Your last holiday or trip', es: 'Tus últimas vacaciones o viaje', estructura: ['Where and when', 'Who you went with', 'What you did each day', 'The best and the worst moment', 'Would you go again? Why?'] },
  { en: 'Why you are learning English', es: 'Por qué aprendes inglés', estructura: ['When you started', 'How you study now', 'What is easy and what is hard', 'Your goal for June', 'Your long-term goal'] },
];
function TomaLarga({ onToma }: { onToma: (t: TomaGuardada) => void }) {
  const [i, setI] = useState(0);
  const [ultima, setUltima] = useState<TomaGuardada | null>(null);
  const t = TEMAS_LARGOS[i];
  const a = { id: 'larga', consigna: t.en, objetivo: '' } as Actividad;
  return (
    <section aria-label="Toma larga" className={caja}>
      <div className="flex flex-wrap gap-1.5">
        {TEMAS_LARGOS.map((x, k) => (
          <button key={x.en} type="button" aria-pressed={i === k} onClick={() => (setI(k), setUltima(null))} className={`min-h-9 rounded-full border px-3 text-[13px] ${i === k ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}>
            {x.es}
          </button>
        ))}
      </div>
      <p className="mt-3 text-[17px] font-medium" lang="en-GB">{t.en}</p>
      <p className={`${etiqueta} mt-2`}>Estructura sugerida (un bloque por minuto, más o menos)</p>
      <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-[15px]" lang="en-GB">
        {t.estructura.map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ol>
      <GrabadoraIngles key={t.en} leccionId={LIBRE} actividadId="larga" tipo="larga" limiteMs={300_000} etiqueta="Grabar (3 a 5 min)" onGuardada={(x) => (setUltima(x), onToma(x))} />
      {ultima && (
        <div className="mt-3 text-[15px]">
          <p className="text-[13px] text-muted">
            {Math.floor(ultima.duracion_ms / 60_000)} min {Math.round((ultima.duracion_ms % 60_000) / 1000)} s · {ultima.palabras ?? '—'} palabras
            {ultima.duracion_ms < 180_000 && ' · intenta llegar a 3 minutos la próxima vez'}
          </p>
          <RitmoHabla ritmo={ultima.ritmo} muletillas={ultima.muletillas} />
          {ultima.texto && (
            <details className="mt-2">
              <summary className="cursor-pointer text-accent">Ver la transcripción</summary>
              <p className="mt-1" lang="en">«{ultima.texto}»</p>
            </details>
          )}
          {ultima.texto && <Jarvis leccionId={LIBRE} a={a} texto={ultima.texto} oral tomaId={ultima.cliente_id} tema={t.en} />}
        </div>
      )}
    </section>
  );
}

// ── Muestra de voz ────────────────────────────────────────────────────────────
function Muestra({ onToma }: { onToma: (t: TomaGuardada, actividad: 'muestra-lectura' | 'muestra-habla') => void }) {
  const [hechas, setHechas] = useState<Partial<Record<'muestra-lectura' | 'muestra-habla', TomaGuardada>>>({});
  const guardada = (a: 'muestra-lectura' | 'muestra-habla') => (t: TomaGuardada) => (setHechas((h) => ({ ...h, [a]: t })), onToma(t, a));
  return (
    <>
      <section aria-label="Muestra: texto leído" className={caja}>
        <p className={etiqueta}>1 · Texto fijo leído</p>
        <p className="mt-2 text-[17px] leading-relaxed" lang="en-GB">{MUESTRA_LECTURA}</p>
        {hechas['muestra-lectura'] ? (
          <p className="mt-2 text-[15px] text-emerald-300">✓ Guardada{hechas['muestra-lectura'].reconocido != null && ` · ${hechas['muestra-lectura'].reconocido}% reconocido`}</p>
        ) : (
          <GrabadoraIngles leccionId={LIBRE} actividadId="muestra-lectura" tipo="muestra" esperado={MUESTRA_LECTURA} limiteMs={90_000} etiqueta="Grabar la lectura" onGuardada={guardada('muestra-lectura')} />
        )}
      </section>
      <section aria-label="Muestra: un minuto hablando" className={caja}>
        <p className={etiqueta}>2 · Un minuto hablando</p>
        <p className="mt-2 text-[17px] font-medium" lang="en-GB">{MUESTRA_HABLA.en}</p>
        <p className="text-[14px] text-muted">{MUESTRA_HABLA.es}</p>
        {hechas['muestra-habla'] ? (
          <p className="mt-2 text-[15px] text-emerald-300">✓ Guardada</p>
        ) : (
          <GrabadoraIngles leccionId={LIBRE} actividadId="muestra-habla" tipo="muestra" limiteMs={75_000} etiqueta="Grabar 1 minuto" onGuardada={guardada('muestra-habla')} />
        )}
      </section>
      {hechas['muestra-lectura'] && hechas['muestra-habla'] && (
        <Link to={`${BASE_INGLES}?tab=progreso`} className="mt-3 flex min-h-12 items-center justify-center rounded-full bg-accent font-semibold text-bg">
          Ver tu evolución
        </Link>
      )}
    </>
  );
}

// ── Shadowing con revisión ─────────────────────────────────────────────────────
function ShadowingLibre({ onToma }: { onToma: (t: TomaGuardada, frase: string) => void }) {
  const [frase, setFrase] = useState('');
  const [ultima, setUltima] = useState<{ t: TomaGuardada; frase: string } | null>(null);
  const f = frase.trim();
  return (
    <section aria-label="Shadowing con revisión" className={caja}>
      <textarea value={frase} onChange={(e) => setFrase(e.target.value)} maxLength={600} rows={3} lang="en" aria-label="Frase en inglés" placeholder="Paste an English sentence…" className="w-full rounded-xl border border-white/15 bg-surface px-3 py-2 text-[16px]" />
      {f && (
        <>
          <Escuchar id="lab-frase" texto={f} />
          <GrabadoraIngles key={f} leccionId={LIBRE} actividadId="shadowing" tipo="shadowing" esperado={f} comparar limiteMs={40_000} etiqueta="Grabarme repitiendo" onGuardada={(t) => (setUltima({ t, frase: f }), onToma(t, f))} />
        </>
      )}
      {ultima?.t.texto != null && (
        <>
          <Diferencias esperado={ultima.frase} dicho={ultima.t.texto} />
          <EscuchaComparada id="lab-frase-ultima" modelo={ultima.frase} miUrl={ultima.t.url} />
        </>
      )}
    </section>
  );
}

// ── Sonidos difíciles ──────────────────────────────────────────────────────────
function Sonidos({ onToma }: { onToma: (t: TomaGuardada) => void }) {
  const [gid, setGid] = useState(SONIDOS[0].id);
  const g = SONIDOS.find((x) => x.id === gid)!;
  const [par, setPar] = useState(0);
  const p = g.pares[par];
  const [secreta, setSecreta] = useState<'a' | 'b' | null>(null);
  const [respuesta, setRespuesta] = useState<'a' | 'b' | null>(null);
  const [puntos, setPuntos] = useState({ ok: 0, n: 0 });
  const oido = useHablar('sonidos-prueba');
  const [ultima, setUltima] = useState<TomaGuardada | null>(null);
  const cambiar = (nuevoG: string, nuevoPar: number) => (setGid(nuevoG), setPar(nuevoPar), setSecreta(null), setRespuesta(null), setUltima(null));

  return (
    <section aria-label="Sonidos difíciles" className={caja}>
      <div className="flex flex-wrap gap-1.5">
        {SONIDOS.map((x) => (
          <button key={x.id} type="button" aria-pressed={gid === x.id} onClick={() => (cambiar(x.id, 0), setPuntos({ ok: 0, n: 0 }))} className={`min-h-9 rounded-full border px-3 text-[13px] ${gid === x.id ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}>
            {x.titulo}
          </button>
        ))}
      </div>
      <p className="mt-3 text-[15px]">{g.explicacion}</p>

      <div className="mt-3 rounded-xl border border-white/10 p-3">
        <p className="text-[13px] text-muted">
          Par {par + 1} de {g.pares.length}
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {(['a', 'b'] as const).map((k) => (
            <div key={k} className="flex items-center gap-2 rounded-xl bg-surface/70 p-2">
              <EscucharMini id={`son-${g.id}-${par}-${k}`} texto={p[k]} />
              <span className="text-[18px] font-semibold" lang="en-GB">{p[k]}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[13px] text-muted">{p.pista}</p>

        <p className={`${etiqueta} mt-4`}>Prueba de oído</p>
        <button
          type="button"
          onClick={() => {
            const s = secreta && !respuesta ? secreta : Math.random() < 0.5 ? 'a' : 'b';
            setSecreta(s);
            setRespuesta(null);
            void oido.hablar(p[s], 1);
          }}
          className={`${boton} mt-2`}
        >
          {oido.cargando ? 'Cargando…' : secreta && !respuesta ? '▶ Escuchar otra vez' : '▶ Escuchar una de las dos'}
        </button>
        {secreta && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            {(['a', 'b'] as const).map((k) => (
              <button
                key={k}
                type="button"
                disabled={!!respuesta}
                onClick={() => (setRespuesta(k), setPuntos((x) => ({ ok: x.ok + (k === secreta ? 1 : 0), n: x.n + 1 })))}
                className={`min-h-11 rounded-xl border text-[16px] ${respuesta && k === secreta ? 'border-emerald-400/70 bg-emerald-400/10' : respuesta === k ? 'border-red-400/70 bg-red-400/10' : 'border-white/15'}`}
                lang="en-GB"
              >
                {p[k]}
              </button>
            ))}
          </div>
        )}
        {respuesta && <p role="status" className="mt-1 text-[14px]">{respuesta === secreta ? '✓ Bien oído.' : `✗ Sonó «${p[secreta!]}».`} Llevas {puntos.ok}/{puntos.n}.</p>}

        <p className={`${etiqueta} mt-4`}>Dilo tú</p>
        <p className="text-[13px] text-muted">Graba las dos palabras, con una pausa entre ellas: «{p.a} … {p.b}».</p>
        <GrabadoraIngles key={`${g.id}-${par}`} leccionId={LIBRE} actividadId={`sonidos-${g.id}`} itemId={String(par)} tipo="sonidos" esperado={`${p.a} ${p.b}`} limiteMs={10_000} etiqueta="Grabar el par" onGuardada={(t) => (setUltima(t), onToma(t))} />
        {ultima?.texto != null && <Diferencias esperado={`${p.a} ${p.b}`} dicho={ultima.texto} />}

        <div className="mt-3 flex justify-between">
          <button type="button" disabled={par === 0} onClick={() => cambiar(gid, par - 1)} className={`${boton} disabled:opacity-40`}>
            ← Anterior
          </button>
          <button type="button" disabled={par + 1 >= g.pares.length} onClick={() => cambiar(gid, par + 1)} className={`${boton} disabled:opacity-40`}>
            Siguiente →
          </button>
        </div>
      </div>
    </section>
  );
}

// ── Lectura en voz alta ────────────────────────────────────────────────────────
function Lectura({ lecciones, onToma }: { lecciones: Leccion[]; onToma: (t: TomaGuardada, texto: string) => void }) {
  const textos = useMemo(
    () =>
      lecciones.flatMap((l) =>
        l.bloques.flatMap((b) => b.actividades.filter((a) => a.texto).map((a) => ({ id: `${l.id}-${a.id}`, titulo: `${l.id} · ${a.titulo}`, texto: sinNombres(a.texto!) }))),
      ),
    [lecciones],
  );
  const [elegido, setElegido] = useState('');
  const [propio, setPropio] = useState('');
  const [ultima, setUltima] = useState<{ t: TomaGuardada; texto: string } | null>(null);
  const texto = elegido === 'propio' ? propio.trim() : (textos.find((x) => x.id === elegido)?.texto ?? '');
  return (
    <section aria-label="Lectura en voz alta" className={caja}>
      <label className="block">
        <span className="text-[13px] text-muted">Texto</span>
        <select value={elegido} onChange={(e) => (setElegido(e.target.value), setUltima(null))} className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-surface px-3 text-[16px]">
          <option value="">Elige un texto…</option>
          {textos.map((x) => (
            <option key={x.id} value={x.id}>
              {x.titulo}
            </option>
          ))}
          <option value="propio">Pegar mi propio texto</option>
        </select>
      </label>
      {elegido === 'propio' && (
        <textarea value={propio} onChange={(e) => setPropio(e.target.value)} maxLength={1200} rows={5} lang="en" aria-label="Texto para leer" placeholder="Paste an English text…" className="mt-2 w-full rounded-xl border border-white/15 bg-surface px-3 py-2 text-[16px]" />
      )}
      {texto && (
        <>
          {elegido !== 'propio' && (
            <p className="mt-3 text-[17px] leading-relaxed">
              <PalabrasTocables texto={texto} />
            </p>
          )}
          <div className="mt-2">
            <Escuchar id={`lectura-${elegido}`} texto={texto} etiqueta="Escuchar el modelo" />
          </div>
          <GrabadoraIngles key={texto} leccionId={LIBRE} actividadId="lectura" tipo="lectura" esperado={texto} comparar limiteMs={180_000} etiqueta="Grabar la lectura (hasta 3 min)" onGuardada={(t) => (setUltima({ t, texto }), onToma(t, texto))} />
        </>
      )}
      {ultima?.t.texto != null && (
        <>
          <Diferencias esperado={ultima.texto} dicho={ultima.t.texto} />
          <RitmoHabla ritmo={ultima.t.ritmo} muletillas={ultima.t.muletillas} />
        </>
      )}
    </section>
  );
}

// ── Clases e historial ─────────────────────────────────────────────────────────
function Clases({ lecciones }: { lecciones: Leccion[] }) {
  return (
    <section aria-label="Ejercicios de tus clases" className={caja}>
      {!lecciones.length && <p className="text-[15px] text-muted">Cargando…</p>}
      <ul className="divide-y divide-white/5">
        {lecciones.flatMap((l) =>
          l.bloques.flatMap((b) =>
            b.actividades
              .filter((a) => ORALES.includes(a.tipo) && (a.tipo !== 'produccion' || a.modo === 'oral'))
              .map((a) => (
                <li key={`${l.id}-${a.id}`}>
                  <Link to={`${BASE_INGLES}?leccion=${l.id}&actividad=${a.id}`} className="flex min-h-12 items-center justify-between gap-2 py-2">
                    <span>
                      <span className="block text-[15px]">{a.titulo}</span>
                      <span className="block text-[12px] text-muted">
                        {l.id} · {a.minutos} min
                      </span>
                    </span>
                    <span aria-hidden="true" className="text-accent">›</span>
                  </Link>
                </li>
              )),
          ),
        )}
      </ul>
    </section>
  );
}

const NOMBRE_TIPO_TOMA: Record<string, string> = { shadowing: 'Shadowing', lectura: 'Lectura', sonidos: 'Sonidos', libre: 'Práctica libre', larga: 'Toma larga', muestra: 'Muestra de voz' };
function Historial({ tomas, cargando }: { tomas: TomaLab[] | null; cargando: boolean }) {
  return (
    <section aria-label="Historial" className={caja}>
      {!tomas?.length && <p className="text-[15px] text-muted">{cargando ? 'Cargando…' : 'Aún no hay tomas.'}</p>}
      <ul className="divide-y divide-white/5">
        {tomas?.map((t) => (
          <li key={t.id} className="py-3">
            <p className="text-[12px] text-muted">
              {fechaHora(t.creado)} · {t.leccion_id === LIBRE ? (NOMBRE_TIPO_TOMA[t.tipo ?? ''] ?? (t.actividad_id === 'conversacion' ? 'Conversación' : 'Práctica libre')) : `${t.leccion_id} · ${t.actividad_id}`} · {Math.round(t.duracion_ms / 1000)} s · {t.pausas} pausas
              {t.reconocido != null && ` · ${t.reconocido}% reconocido`}
            </p>
            {t.texto && (
              <p className="mt-1 text-[15px]" lang="en">
                «{t.texto}»
              </p>
            )}
            {t.correccion && (
              <p className="mt-1 text-[14px]" lang="en">
                <span className="text-muted">Corregido: </span>
                {t.correccion.corregido}
              </p>
            )}
            <Reproducir clienteId={t.cliente_id} />
          </li>
        ))}
      </ul>
    </section>
  );
}
