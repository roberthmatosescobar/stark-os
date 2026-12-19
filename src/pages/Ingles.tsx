// Stark English Academy (0.24): Mi espacio → Formación. Cuatro pestañas propias (Clase, Ruta, Práctica, Progreso)
// arriba, debajo del encabezado; la barra global de STARK OS sigue visible. Solo cifras medidas: lo que no se evaluó dice «sin evaluar».
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from '../lib/router';
import { api, ApiError } from '../lib/api';
import { ActividadIngles } from '../components/ActividadIngles';
import { InmersionClase, KitClase } from '../components/KitIngles';
import { BarraPomodoro, PantallaPomodoro, usePomodoro } from './ArcPomodoro';
import { pomodoroApi } from '../lib/arc';
import { BASE_INGLES, guardarAcento, inglesApi, leerAcento, useHablar, minutos, reloj, uid, type DetalleLeccion, type Practica, type ResumenIngles } from '../lib/ingles';
import { TECNICAS, METAS_VOCABULARIO } from '../lib/ingles-tecnicas';
import { HORAS_MCER, NIVELES, NOMBRE_TIPO, TIPOS_PRACTICA, semanasHasta } from '../../worker/ingles-calculo';
import { Cuaderno } from '../components/CuadernoIngles';
import { LecturaVista, ListaLecturas } from '../components/LecturasIngles';
import { GuiaEtapas, PanelVoz, Recordatorios, Respaldo, ResumenesSemanales } from '../components/SeguimientoIngles';
import { Escuchar } from '../components/ActividadIngles';
import { GrabadoraIngles } from '../components/GrabadoraIngles';
import { Diferencias } from '../components/HablaIngles';
import { useTiempoReal } from '../lib/ingles';

type Pestana = 'clase' | 'ruta' | 'practica' | 'progreso';
const PESTANAS: { id: Pestana; nombre: string }[] = [
  { id: 'clase', nombre: 'Clase' },
  { id: 'ruta', nombre: 'Ruta' },
  { id: 'practica', nombre: 'Práctica' },
  { id: 'progreso', nombre: 'Progreso' },
];
const caja = 'mt-3 rounded-2xl border border-white/10 bg-card/70 p-4';
const etiqueta = 'text-[12px] font-semibold uppercase tracking-[0.12em] text-muted';
const HABILIDAD: Record<string, string> = {
  listening: 'Listening', speaking: 'Speaking', grammar: 'Grammar', writing: 'Writing', reading: 'Reading',
  vocabulary: 'Vocabulary', pronunciation: 'Pronunciation', public_speaking: 'Public speaking',
};

function useDatos<T>(pedir: () => Promise<T>) {
  const [datos, setDatos] = useState<T | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [error, setError] = useState('');
  const cargar = useCallback(() => {
    pedir()
      .then((d) => (setDatos(d), setEstado('ok')))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) setEstado('sin_sesion');
        else (setEstado('error'), setError(e instanceof Error ? e.message : 'Error'));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(cargar, [cargar]);
  return { datos, estado, error, cargar };
}

function Estado({ estado, error }: { estado: string; error: string }) {
  if (estado === 'cargando') return <p role="status" className="mt-8 text-center text-muted">Cargando…</p>;
  if (estado === 'sin_sesion')
    return (
      <p className="mt-4 rounded-2xl border border-white/10 bg-surface p-4 text-[15px]">
        Necesitas iniciar sesión para guardar tu avance.{' '}
        <Link to="/perfil" className="text-accent underline">
          Entrar con tu passkey
        </Link>
      </p>
    );
  return <p role="alert" className="mt-4 text-[15px] text-red-300">{error}</p>;
}

function Barra({ valor, max }: { valor: number; max: number }) {
  return (
    <div className="mt-1 h-1.5 rounded-full bg-white/10" role="presentation">
      <div className="h-1.5 rounded-full bg-accent" style={{ width: `${Math.min(100, max ? (valor / max) * 100 : 0)}%` }} />
    </div>
  );
}

// ── Clase ────────────────────────────────────────────────────────────────────
function Clase({ r, leccionId, actividadId, pomodoro }: { r: ResumenIngles; leccionId: string | null; actividadId: string | null; pomodoro: (id: string, titulo: string) => ReactNode }) {
  const elegida = leccionId ?? r.cursor?.leccion_id ?? r.lecciones.find((l) => l.hechas < l.actividades)?.id ?? r.lecciones[0]?.id ?? null;
  const [d, setD] = useState<DetalleLeccion | null>(null);
  const [error, setError] = useState('');
  const cargar = useCallback(() => {
    if (!elegida) return;
    inglesApi.leccion(elegida).then(setD).catch((e) => setError(e instanceof Error ? e.message : 'Error'));
  }, [elegida]);
  useEffect(cargar, [cargar]);

  if (!elegida)
    return (
      <div className={caja}>
        <p className="font-semibold">Aún no hay lecciones cargadas</p>
        <p className="mt-1 text-[14px] text-muted">Se sincronizan solas desde tu repositorio privado cada 30 minutos.</p>
        <Sincronizar />
      </div>
    );
  if (error) return <p role="alert" className="mt-4 text-red-300">{error}</p>;
  if (!d) return <p role="status" className="mt-8 text-center text-muted">Cargando la clase…</p>;
  const l = d.leccion;
  const act = l.bloques.flatMap((b) => b.actividades.map((a) => ({ ...a, bloque: b.id }))).find((a) => a.id === actividadId);
  if (act) return <ActividadIngles key={act.id} d={d} a={act} onCambio={cargar} pomodoro={pomodoro(l.id, `${l.id} · ${act.titulo}`)} />;

  const total = l.bloques.reduce((n, b) => n + b.actividades.length, 0);
  const hechas = Object.values(d.progreso).filter((p) => p.estado === 'hecha').length;
  const continuar = r.cursor?.leccion_id === l.id && d.progreso[r.cursor.actividad_id]?.estado !== 'hecha' ? r.cursor.actividad_id : l.bloques.flatMap((b) => b.actividades).find((a) => d.progreso[a.id]?.estado !== 'hecha')?.id;
  return (
    <>
      <header className="pt-4">
        <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">
          {l.curso} · Unidad {l.unidad} · Semana {l.semana}, día {l.dia} · {l.id}
        </p>
        <h1 className="mt-1 font-display text-[28px] font-bold leading-tight">{l.titulo}</h1>
        <p className="mt-1 text-[15px] text-muted">Meta: {l.meta}</p>
        <p className="mt-2 text-[14px]">
          {hechas} de {total} actividades
        </p>
        <Barra valor={hechas} max={total} />
        {r.pomodoro_hoy.minutos > 0 && (
          <p className="mt-2 text-[13px] text-muted">
            ⏱️ Hoy con Pomodoro: {r.pomodoro_hoy.minutos} min ({r.pomodoro_hoy.pomodoros} {r.pomodoro_hoy.pomodoros === 1 ? 'pomodoro' : 'pomodoros'})
          </p>
        )}
        {pomodoro(l.id, `${l.id} · ${l.titulo}`)}
      </header>
      {continuar && (
        <Link to={`${BASE_INGLES}?leccion=${l.id}&actividad=${continuar}`} className="mt-4 flex min-h-12 items-center justify-center rounded-full bg-accent font-semibold text-bg">
          {hechas === 0 && !r.cursor ? 'Empezar la clase' : 'Continuar donde quedaste'}
        </Link>
      )}
      <Link to={`${BASE_INGLES}?planb=1`} className="mt-3 flex min-h-12 items-center justify-between rounded-2xl border border-white/10 bg-card/70 px-4" data-testid="ingles-planb-entrada">
        <span>
          <span className="block text-[15px] font-semibold">¿Día corto? Plan B · 15 min</span>
          <span className="block text-[13px] text-muted">Repasos, shadowing y un minuto hablando: mantiene el hábito.</span>
        </span>
        <span aria-hidden="true" className="text-accent">›</span>
      </Link>
      <KitClase l={l} abierto={hechas === 0} />
      {l.bloques.filter((b) => b.actividades.length > 0).map((b) => (
        <section key={b.id} aria-label={b.nombre} className={caja}>
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-[19px] font-semibold">{b.nombre}</h2>
            <span className="text-[13px] text-muted">
              {b.minutos} min{r.hoy.por_bloque[b.id] ? ` · hoy ${reloj(r.hoy.por_bloque[b.id])}` : ''}
            </span>
          </div>
          <ul className="mt-2 divide-y divide-white/5">
            {b.actividades.map((a) => {
              const hecha = d.progreso[a.id]?.estado === 'hecha';
              return (
                <li key={a.id}>
                  <Link to={`${BASE_INGLES}?leccion=${l.id}&actividad=${a.id}`} className="flex min-h-14 items-center gap-3 py-2">
                    <span aria-hidden="true" className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border text-[13px] ${hecha ? 'border-emerald-400/70 text-emerald-300' : 'border-white/20 text-muted'}`}>
                      {hecha ? '✓' : ''}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16px]">{a.titulo}</span>
                      <span className="block text-[13px] text-muted">
                        {NOMBRE_TIPO[a.practica]} · {a.minutos} min{hecha ? ' · hecha' : ''}
                      </span>
                    </span>
                    <span aria-hidden="true" className="text-accent">›</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <InmersionClase l={l} />
      <p className="mt-3 text-[12px] text-muted">{l.fuente}</p>
    </>
  );
}

function Sincronizar() {
  const [estado, setEstado] = useState('');
  return (
    <button
      type="button"
      onClick={() => {
        setEstado('Sincronizando…');
        inglesApi
          .sincronizar()
          .then((r) => setEstado(r.sync?.estado === 'ok' ? `Listo: ${r.sync.cargados.length ? r.sync.cargados.join(', ') : 'sin cambios'}.` : r.sync?.estado === 'sin_token' ? 'Falta configurar el acceso al repositorio privado.' : 'No se pudo sincronizar.'))
          .catch(() => setEstado('No se pudo sincronizar.'));
      }}
      className="mt-3 min-h-11 rounded-full border border-accent/50 px-4 text-[15px] text-accent"
    >
      {estado || 'Sincronizar ahora'}
    </button>
  );
}

// ── Ruta ─────────────────────────────────────────────────────────────────────
function Ruta({ r, horasHechas }: { r: ResumenIngles; horasHechas: number }) {
  const p = r.plan;
  return (
    <>
      <header className="pt-4">
        <h1 className="font-display text-[28px] font-bold leading-tight">Tu ruta</h1>
        <p className="mt-1 text-[15px] text-muted">
          De English I hasta C2. Primera meta: 20/20 en English IV ({fecha(p.metaEnglishIV)}, por confirmar).
        </p>
      </header>
      <section className={caja} aria-label="Plan">
        <p className={etiqueta}>Plan</p>
        <p className="mt-1 text-[16px]">
          {p.dia_del_plan ? `Día ${p.dia_del_plan} de ${p.resumen.dias}` : `Empieza el ${fecha(p.inicio)} (faltan ${p.empieza_en} días)`}
        </p>
        <ul className="mt-2 space-y-1 text-[15px]">
          <li>Lunes a viernes: 90 + 30 + 60 min</li>
          <li>Sábado: 120 + 60 + 60 min · Domingo: 60 + 0 + 60 min</li>
          <li>
            {p.horasSemana} h de clase + {p.inmersionSemana} h de inmersión por semana
          </li>
          <li>
            Hasta la meta: {p.resumen.semanas} semanas · {p.resumen.horas} h de clase · {p.resumen.inmersion} h de inmersión
          </li>
        </ul>
      </section>
      <Acento />
      <section className={caja} aria-label="Niveles">
        <p className={etiqueta}>Niveles y horas de referencia</p>
        <p className="mt-1 text-[14px] text-muted">
          Horas guiadas acumuladas desde cero. Es una guía, no una promesa: tu nivel lo dirán tus pruebas. Llevas {horasHechas.toFixed(1)} h medidas.
        </p>
        <ul className="mt-2 divide-y divide-white/5">
          {NIVELES.map((n) => {
            const [a, b] = HORAS_MCER[n];
            const s = semanasHasta(n, horasHechas);
            return (
              <li key={n} className="flex items-center justify-between py-2 text-[15px]">
                <span className="font-semibold">{n}</span>
                <span className="text-muted">
                  {a.toLocaleString('es-PE')}–{b.toLocaleString('es-PE')} h
                </span>
                <span className="text-[13px]">{s.hasta === 0 ? 'rango alcanzado en horas' : `≈ ${s.desde}–${s.hasta} sem.`}</span>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-[12px] text-muted">Fuente: {HORAS_MCER.fuente}. Semanas calculadas a {p.horasSemana} h/semana.</p>
      </section>
      <section className={caja} aria-label="Metas a largo plazo">
        <p className={etiqueta}>Hacia un inglés de nivel nativo</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[15px]">
          <li>Vocabulario: {METAS_VOCABULARIO.hablado}; {METAS_VOCABULARIO.escrito}.</li>
          <li>Pronunciación: la meta es que te entiendan sin esfuerzo. Pocos adultos llegan a un acento nativo, y no hace falta para comunicarte al más alto nivel.</li>
          <li>C2 es lo más cercano a «nativo» que se puede medir.</li>
        </ul>
        <p className="mt-2 text-[12px] text-muted">Fuentes: {METAS_VOCABULARIO.fuente}; Derwing y Munro (2009).</p>
      </section>
      <GuiaEtapas nivelActual={r.lecciones.at(-1)?.nivel ?? 'A1'} />
      <Recordatorios />
      <Respaldo />
      <section aria-label="Técnicas" className="mt-5">
        <h2 className="font-display text-[22px] font-semibold">Técnicas que usarás</h2>
        <p className="mt-1 text-[14px] text-muted">Cada actividad indica qué técnica entrena. Tócalas para ver cómo aplicarlas.</p>
        {TECNICAS.map((t) => (
          <details key={t.id} className={caja}>
            <summary className="cursor-pointer">
              <span className="text-[16px] font-semibold">{t.nombre}</span>
              <span className="block text-[13px] text-muted">{t.para}</span>
            </summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-[15px]">
              {t.como.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ol>
            <p className="mt-2 text-[14px]">
              <span className="font-semibold">Evita:</span> {t.error}
            </p>
            <p className="mt-2 text-[12px] text-muted">
              {t.evidencia === 'investigacion' ? 'Respaldo: ' : 'Consejo práctico · '}
              {t.url ? (
                <a href={t.url} target="_blank" rel="noreferrer" className="underline">
                  {t.fuente}
                </a>
              ) : (
                t.fuente
              )}
            </p>
          </details>
        ))}
      </section>
      <section aria-label="Lecciones" className={caja}>
        <p className={etiqueta}>Lecciones cargadas</p>
        {r.lecciones.length === 0 && <p className="mt-1 text-[15px] text-muted">Ninguna todavía.</p>}
        <ul className="mt-1">
          {r.lecciones.map((l) => (
            <li key={l.id}>
              <Link to={`${BASE_INGLES}?leccion=${l.id}`} className="flex min-h-12 items-center justify-between gap-2 py-1.5 text-[15px]">
                <span>
                  <span className="text-muted">S{l.semana}·D{l.dia}</span> {l.titulo}
                </span>
                <span className="text-[13px] text-muted">
                  {l.hechas}/{l.actividades}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <Sincronizar />
      </section>
    </>
  );
}

type ResultadoVoz = { modelo: string; ok: boolean; bytes: number; ms: number; error: string | null };
const NOMBRE_MODELO: Record<string, string> = {
  '@cf/deepgram/aura-2-en': 'Aura-2 (voz principal, británica)',
  '@cf/deepgram/aura-1': 'Aura-1 (respaldo)',
  '@cf/myshell-ai/melotts': 'MeloTTS (respaldo)',
};

/** Prueba de audio: muestra qué voz del servidor funciona y deja escuchar una frase. */
function ProbarAudio() {
  const [estado, setEstado] = useState<'' | 'probando' | 'listo' | 'error'>('');
  const [r, setR] = useState<{ resultados: ResultadoVoz[]; ultimo_fallo: { modelo: string; mensaje: string; momento: string } | null; aura_usada_hoy: number; tope_aura: number; ai_configurado: boolean } | null>(null);
  const sonido = useHablar('prueba-audio');
  return (
    <div className="mt-4 border-t border-white/10 pt-3" data-testid="ingles-probar-audio">
      <p className="text-[14px] text-muted">¿No se escucha? Toca «Escuchar» con el volumen alto. Si no suena, toca «Revisar el audio» y mándame una captura del resultado.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={() => sonido.hablar('Hello! This is your English Academy. Can you hear me?', 1)} className="min-h-11 rounded-full border border-accent/50 px-4 text-[15px] text-accent">
          {sonido.cargando ? 'Cargando…' : sonido.hablando ? '■ Detener' : '▶ Escuchar'}
        </button>
        <button
          type="button"
          disabled={estado === 'probando'}
          onClick={() => {
            setEstado('probando');
            api
              .post<NonNullable<typeof r>>('/api/private/ingles/voz/probar')
              .then((d) => (setR(d), setEstado('listo')))
              .catch(() => setEstado('error'));
          }}
          className="min-h-11 rounded-full border border-white/15 px-4 text-[15px] disabled:opacity-60"
        >
          {estado === 'probando' ? 'Revisando…' : 'Revisar el audio'}
        </button>
      </div>
      {sonido.aviso && <p role="alert" className="mt-2 text-[13px] text-amber-200">{sonido.aviso}</p>}
      {estado === 'error' && <p role="alert" className="mt-2 text-[13px] text-red-300">No se pudo revisar. Revisa tu conexión.</p>}
      {r && (
        <ul className="mt-3 space-y-1.5 text-[13px]">
          {!r.ai_configurado && <li className="text-red-300">Workers AI no está configurado en el servidor.</li>}
          {r.resultados.map((x) => (
            <li key={x.modelo}>
              <span className={x.ok ? 'text-emerald-300' : 'text-red-300'}>{x.ok ? '✓' : '✗'}</span> {NOMBRE_MODELO[x.modelo] ?? x.modelo}
              <span className="text-muted"> · {x.ms} ms{x.ok ? ` · ${Math.round(x.bytes / 1024)} KB` : ''}</span>
              {x.error && <span className="block break-words pl-4 text-muted">{x.error}</span>}
            </li>
          ))}
          <li className="text-muted">
            Voz principal usada hoy: {r.aura_usada_hoy.toLocaleString('es-PE')} de {r.tope_aura.toLocaleString('es-PE')} caracteres.
          </li>
          {r.ultimo_fallo && (
            <li className="break-words text-muted">
              Último fallo: {NOMBRE_MODELO[r.ultimo_fallo.modelo] ?? r.ultimo_fallo.modelo} — {r.ultimo_fallo.mensaje}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

function Acento() {
  const [a, setA] = useState<'gb' | 'us'>(leerAcento());
  return (
    <section className={caja} aria-label="Acento de los audios">
      <p className={etiqueta}>Acento de los audios</p>
      <p className="mt-1 text-[14px] text-muted">USIL enseña con Speakout (inglés británico). Puedes escuchar también el acento de EE. UU. para acostumbrarte a ambos.</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {(
          [
            ['gb', 'Británico'],
            ['us', 'Estadounidense'],
          ] as const
        ).map(([id, nombre]) => (
          <button
            key={id}
            type="button"
            aria-pressed={a === id}
            onClick={() => (guardarAcento(id), setA(id))}
            className={`min-h-11 rounded-full border text-[15px] ${a === id ? 'border-accent bg-accent/15 font-semibold text-accent' : 'border-white/15'}`}
          >
            {nombre}
            {id === 'gb' && ' (USIL)'}
          </button>
        ))}
      </div>
      <ProbarAudio />
    </section>
  );
}

const fecha = (f: string) => new Date(`${f}T12:00:00Z`).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// ── Práctica ─────────────────────────────────────────────────────────────────
function Tarjetas({ p, onCambio }: { p: Practica; onCambio: () => void }) {
  const [i, setI] = useState(0);
  const [resp, setResp] = useState('');
  const [r, setR] = useState<{ correcto: boolean; respuestas: string[]; vence: string } | null>(null);
  const [aviso, setAviso] = useState('');
  const t = p.tarjetas[i];
  if (!p.tarjetas.length)
    return (
      <p className="mt-1 text-[15px] text-muted">
        Sin repasos pendientes hoy.{p.futuras.proxima ? ` Próximo: ${fecha(p.futuras.proxima)}.` : ' Las expresiones entran al terminar cada clase.'}
      </p>
    );
  if (!t)
    return (
      <div>
        <p className="mt-1 text-[15px]">✓ Repasos de hoy terminados.</p>
        <button type="button" onClick={onCambio} className="mt-2 text-[15px] text-accent">
          Actualizar
        </button>
      </div>
    );
  return (
    <div>
      <p className="text-[13px] text-muted">
        {i + 1} de {p.tarjetas.length} · escribe en inglés
      </p>
      <p className="mt-2 text-[19px] font-medium">{t.es}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!resp.trim()) return setAviso('Escribe tu respuesta primero.');
          inglesApi.tarjeta(t.id, resp).then(setR).catch(() => setAviso('No se pudo enviar.'));
        }}
      >
        <input
          value={resp}
          onChange={(e) => (setResp(e.target.value), setAviso(''))}
          disabled={!!r}
          lang="en"
          autoCorrect="off"
          spellCheck={false}
          aria-label="Respuesta en inglés"
          className="mt-2 min-h-12 w-full rounded-xl border border-white/15 bg-surface px-3 text-[17px] focus:border-accent focus:outline-none"
        />
        {!r && (
          <button type="submit" className="mt-2 min-h-12 w-full rounded-full bg-accent font-semibold text-bg">
            Comprobar
          </button>
        )}
      </form>
      {aviso && <p role="alert" className="mt-1 text-[14px] text-red-300">{aviso}</p>}
      {r && (
        <div role="status" className={`mt-2 rounded-xl p-3 ${r.correcto ? 'bg-emerald-400/10' : 'bg-red-400/10'}`}>
          <p className="font-semibold">{r.correcto ? '✓ Correcto' : `✗ Era: ${r.respuestas[0]}`}</p>
          <p className="text-[14px] text-muted">Vuelve el {fecha(r.vence)}{r.correcto ? '' : ' · hoy otra vez al final'}</p>
          <button type="button" onClick={() => (setI(i + 1), setResp(''), setR(null))} className="mt-2 min-h-11 w-full rounded-full border border-white/15">
            Siguiente
          </button>
        </div>
      )}
    </div>
  );
}

function ErrorItem({ e, onCambio }: { e: Practica['errores'][number]; onCambio: () => void }) {
  const [resp, setResp] = useState('');
  const [r, setR] = useState<{ correcto: boolean | null; error: { cerrado: boolean; aciertos: number } | null } | null>(null);
  return (
    <li className="py-3">
      <p className="text-[13px] text-muted">
        {HABILIDAD[e.habilidad] ?? e.habilidad} · {e.leccion_id} · {e.recurrencia > 1 ? `${e.recurrencia} veces` : '1 vez'} · aciertos sin ayuda: {e.aciertos.length}/2
      </p>
      <p className="mt-1 text-[16px]">{e.enunciado}</p>
      <p className="text-[14px] text-muted">Respondiste: «{e.ultima_respuesta}»</p>
      {e.cerrado ? (
        <p className="text-[14px] text-emerald-300">✓ Resuelto</p>
      ) : !e.toca_hoy ? (
        <p className="text-[14px] text-muted">Vuelve el {fecha(e.siguiente)}</p>
      ) : r ? (
        <p role="status" className={`text-[15px] ${r.correcto ? 'text-emerald-300' : 'text-red-300'}`}>
          {r.correcto ? (r.error?.cerrado ? '✓ Resuelto: dos días distintos sin ayuda.' : '✓ Bien. Vuelve otro día para cerrarlo.') : `✗ Era: ${e.esperado}`}
          <button type="button" onClick={onCambio} className="ml-2 text-accent">
            Actualizar
          </button>
        </p>
      ) : (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (!resp.trim()) return;
            inglesApi
              .intento({ cliente_id: uid(), leccion_id: e.leccion_id, actividad_id: e.actividad_id, item_id: e.item_id, respuesta: resp, origen: 'error' })
              .then(setR)
              .catch(() => undefined);
          }}
        >
          <input value={resp} onChange={(x) => setResp(x.target.value)} lang="en" autoCorrect="off" aria-label="Respuesta" placeholder="Respuesta en inglés" className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/15 bg-surface px-3 text-[16px]" />
          <button type="submit" className="min-h-11 rounded-full bg-accent px-4 font-semibold text-bg">
            Comprobar
          </button>
        </form>
      )}
    </li>
  );
}

function Inmersion({ minutosSemana, onCambio }: { minutosSemana: number; onCambio: () => void }) {
  const [m, setM] = useState('');
  const [tipo, setTipo] = useState('escuchar');
  const [detalle, setDetalle] = useState('');
  const [aviso, setAviso] = useState('');
  return (
    <section aria-label="Inmersión" className={caja}>
      <p className={etiqueta}>Inmersión de la semana</p>
      <p className="mt-1 text-[16px]">
        {minutosSemana} de 420 min
      </p>
      <Barra valor={minutosSemana} max={420} />
      <p className="mt-2 text-[13px] text-muted">Material en el que entiendas casi todo: series con subtítulos en inglés, podcasts, audiolibros con texto.</p>
      <form
        className="mt-3 grid grid-cols-[1fr_1fr] gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const n = Number(m);
          if (!Number.isInteger(n) || n < 1 || n > 600) return setAviso('Escribe los minutos (1 a 600).');
          inglesApi
            .inmersion({ cliente_id: uid(), minutos: n, tipo, detalle: detalle || undefined })
            .then(() => (setM(''), setDetalle(''), setAviso('Guardado.'), onCambio()))
            .catch(() => setAviso('No se pudo guardar.'));
        }}
      >
        <input value={m} onChange={(e) => (setM(e.target.value), setAviso(''))} inputMode="numeric" aria-label="Minutos" placeholder="Minutos" className="min-h-11 rounded-xl border border-white/15 bg-surface px-3 text-[16px]" />
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Qué hiciste" className="min-h-11 rounded-xl border border-white/15 bg-surface px-3 text-[16px]">
          <option value="escuchar">Escuché</option>
          <option value="ver">Vi</option>
          <option value="leer">Leí</option>
          <option value="conversar">Conversé</option>
        </select>
        <input value={detalle} onChange={(e) => setDetalle(e.target.value)} maxLength={300} aria-label="Qué (opcional)" placeholder="Qué (opcional)" className="col-span-2 min-h-11 rounded-xl border border-white/15 bg-surface px-3 text-[16px]" />
        <button type="submit" className="col-span-2 min-h-11 rounded-full border border-accent/50 text-accent">
          Anotar
        </button>
      </form>
      {aviso && <p role="status" className="mt-1 text-[14px] text-muted">{aviso}</p>}
    </section>
  );
}

function PracticaTab({ r, recargarResumen }: { r: ResumenIngles; recargarResumen: () => void }) {
  const { datos: p, estado, error, cargar } = useDatos(() => inglesApi.practica());
  if (!p) return <Estado estado={estado} error={error} />;
  const abiertos = p.errores.filter((e) => !e.cerrado);
  const cerrados = p.errores.filter((e) => e.cerrado);
  return (
    <>
      <header className="pt-4">
        <h1 className="font-display text-[28px] font-bold leading-tight">Práctica</h1>
        <p className="mt-1 text-[15px] text-muted">Primero los repasos de hoy: son lo que más pesa en tu memoria a largo plazo.</p>
      </header>
      <section aria-label="Repasos de hoy" className={caja}>
        <p className={etiqueta}>Repasos de hoy</p>
        <Tarjetas p={p} onCambio={cargar} />
      </section>
      <section aria-label="Mis errores" className={caja}>
        <p className={etiqueta}>Mis errores · {abiertos.length} abiertos</p>
        {p.errores.length === 0 && <p className="mt-1 text-[15px] text-muted">Aún no hay errores registrados.</p>}
        <ul className="divide-y divide-white/5">
          {abiertos.map((e) => (
            <ErrorItem key={e.id} e={e} onCambio={cargar} />
          ))}
        </ul>
        {cerrados.length > 0 && (
          <details className="mt-2">
            <summary className="cursor-pointer text-[14px] text-accent">Resueltos ({cerrados.length})</summary>
            <ul className="divide-y divide-white/5">
              {cerrados.map((e) => (
                <ErrorItem key={e.id} e={e} onCambio={cargar} />
              ))}
            </ul>
          </details>
        )}
      </section>
      <Cuaderno />
      <ListaLecturas />
      <Inmersion minutosSemana={r.semana.inmersion_min} onCambio={recargarResumen} />
    </>
  );
}

// ── Progreso ─────────────────────────────────────────────────────────────────
function ProgresoTab({ r }: { r: ResumenIngles }) {
  const { datos: p, estado, error } = useDatos(() => inglesApi.estadisticas());
  if (!p) return <Estado estado={estado} error={error} />;
  const primero = p.primer_intento.filter((x) => x.modo === 'primero');
  const bien = primero.find((x) => x.correcto === 1)?.n ?? 0;
  const totalPrimero = primero.reduce((a, x) => a + x.n, 0);
  return (
    <>
      <header className="pt-4">
        <h1 className="font-display text-[28px] font-bold leading-tight">Progreso</h1>
        <p className="mt-1 text-[15px] text-muted">Solo cifras medidas. Lo que aún no se evaluó dice «sin evaluar».</p>
      </header>
      <section aria-label="Tiempo" className={caja}>
        <p className={etiqueta}>Tiempo real de estudio</p>
        <p className="mt-1 font-display text-[30px] font-semibold">{reloj(p.total_ms)}</p>
        <p className="text-[14px] text-muted">
          Esta semana: {reloj(r.semana.total)} de {r.plan.horasSemana} h · inmersión {r.semana.inmersion_min} min
        </p>
        <Barra valor={r.semana.total} max={r.plan.horasSemana * 3_600_000} />
      </section>
      <ResumenesSemanales />
      <PanelVoz />
      <section aria-label="Tipos de práctica" className={caja}>
        <p className={etiqueta}>Los cuatro tipos de práctica</p>
        {p.balance.partes ? (
          <ul className="mt-2 space-y-2">
            {TIPOS_PRACTICA.map((t) => (
              <li key={t} className="text-[15px]">
                <div className="flex justify-between">
                  <span>{NOMBRE_TIPO[t]}</span>
                  <span className="text-muted">
                    {p.balance.partes![t]} % · {minutos(p.por_tipo[t] ?? 0)} min
                  </span>
                </div>
                <Barra valor={p.balance.partes![t]} max={50} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[15px] text-muted">Sin tiempo medido todavía.</p>
        )}
        {p.balance.falta && <p className="mt-2 text-[14px] text-amber-200">«{NOMBRE_TIPO[p.balance.falta]}» va por debajo del 20 %: dale más tiempo esta semana.</p>}
      </section>
      <section aria-label="Primer intento" className={caja}>
        <p className={etiqueta}>Aciertos al primer intento (sin ayuda)</p>
        <p className="mt-1 text-[16px]">{totalPrimero ? `${bien} de ${totalPrimero} (${Math.round((bien / totalPrimero) * 100)} %)` : 'Sin respuestas todavía.'}</p>
        <p className="mt-1 text-[13px] text-muted">
          Grabaciones: {p.tomas} · tiempo hablando: {reloj(p.habla_ms)}
        </p>
      </section>
      <section aria-label="Habilidades" className={caja}>
        <p className={etiqueta}>Nota interna por habilidad</p>
        <ul className="mt-2 divide-y divide-white/5">
          {Object.keys(HABILIDAD).map((h) => (
            <li key={h} className="flex justify-between py-1.5 text-[15px]">
              <span>{HABILIDAD[h]}</span>
              <span className="text-muted">{p.evaluacion[h] ?? 'sin evaluar'}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[13px] text-muted">Se llena con las pruebas de nivel (fase 4). Aprobar un nivel exige ≥90 en total y ≥85 en cada habilidad, en dos pruebas.</p>
      </section>
    </>
  );
}

// ── Plan B (15 min) ──────────────────────────────────────────────────────────
const TEMAS_PLANB = [
  { en: 'Describe your day today.', es: 'Describe tu día de hoy.' },
  { en: 'Talk about your work this week.', es: 'Habla de tu trabajo esta semana.' },
  { en: 'Talk about your plans for the weekend.', es: 'Habla de tus planes para el fin de semana.' },
  { en: 'Describe a person in your family.', es: 'Describe a una persona de tu familia.' },
  { en: 'Talk about the place where you live.', es: 'Habla del lugar donde vives.' },
  { en: 'Explain what you learnt in your last English class.', es: 'Explica qué aprendiste en tu última clase de inglés.' },
  { en: 'Talk about your favourite food.', es: 'Habla de tu comida favorita.' },
];
type PasoB = 'repasos' | 'shadowing' | 'speaking';
const PASOS_B: { id: PasoB; titulo: string; que: string }[] = [
  { id: 'repasos', titulo: '1 · Repasos (5 min)', que: 'Lo que vence hoy. Es lo que más protege tu memoria.' },
  { id: 'shadowing', titulo: '2 · Shadowing (5 min)', que: 'Cinco frases de tu clase: escucha y repite encima del audio, tres veces cada una.' },
  { id: 'speaking', titulo: '3 · Un minuto hablando (5 min)', que: 'Habla sin leer. Si te trabas, sigue con palabras más simples.' },
];
function PasoTiempo({ id }: { id: PasoB }) {
  const ms = useTiempoReal('PLANB', id);
  return <span className="text-[13px] text-muted">⏱ {reloj(ms)} / 5:00</span>;
}
function PlanB({ r }: { r: ResumenIngles }) {
  const [paso, setPaso] = useState<PasoB>('repasos');
  const { datos: p, cargar } = useDatos(() => inglesApi.practica());
  const leccionId = r.cursor?.leccion_id ?? r.lecciones.find((l) => l.hechas < l.actividades)?.id ?? r.lecciones[0]?.id ?? null;
  const [frases, setFrases] = useState<string[]>([]);
  const [tomas, setTomas] = useState<Record<string, string | null>>({});
  useEffect(() => {
    if (leccionId) void inglesApi.leccion(leccionId).then((d) => setFrases(d.leccion.tarjetas.map((t) => t.en[0]).slice(0, 5))).catch(() => undefined);
  }, [leccionId]);
  const tema = TEMAS_PLANB[new Date().getDay() % TEMAS_PLANB.length];
  return (
    <article data-testid="ingles-planb">
      <header className="pt-4">
        <Link to={BASE_INGLES} className="text-[14px] text-accent">
          ← Clase
        </Link>
        <h1 className="mt-2 font-display text-[28px] font-bold leading-tight">Plan B · 15 min</h1>
        <p className="mt-1 text-[15px] text-muted">Para días cortos: mantiene el hábito y tu memoria activa. No reemplaza la clase; el tiempo sí cuenta en tu semana.</p>
      </header>
      <nav aria-label="Pasos del Plan B" className="mt-3 grid grid-cols-3 gap-1 rounded-2xl border border-white/10 bg-surface p-1">
        {PASOS_B.map((x, i) => (
          <button key={x.id} type="button" aria-pressed={paso === x.id} onClick={() => setPaso(x.id)} className={`min-h-11 rounded-xl text-[13px] font-semibold ${paso === x.id ? 'bg-accent text-bg' : 'text-muted'}`}>
            {i + 1}. {x.id === 'repasos' ? 'Repasos' : x.id === 'shadowing' ? 'Shadowing' : 'Hablar'}
          </button>
        ))}
      </nav>
      {PASOS_B.filter((x) => x.id === paso).map((x) => (
        <section key={x.id} aria-label={x.titulo} className={caja}>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[16px] font-semibold">{x.titulo}</p>
            <PasoTiempo id={x.id} />
          </div>
          <p className="mt-1 text-[14px] text-muted">{x.que}</p>
          {x.id === 'repasos' && <div className="mt-3">{p ? <Tarjetas p={p} onCambio={cargar} /> : <p className="text-muted">Cargando…</p>}</div>}
          {x.id === 'shadowing' && (
            <ol className="mt-3 space-y-3">
              {!frases.length && <li className="text-[14px] text-muted">Aún no hay frases de clase cargadas.</li>}
              {frases.map((f, k) => (
                <li key={f} className="rounded-xl border border-white/10 p-3">
                  <p className="text-[17px] font-medium" lang="en-GB">
                    {f}
                  </p>
                  <div className="mt-2">
                    <Escuchar id={`planb-f${k}`} texto={f} />
                  </div>
                  <GrabadoraIngles leccionId="LIBRE" actividadId="shadowing" tipo="shadowing" esperado={f} comparar limiteMs={15_000} etiqueta="Grabarme" onGuardada={(t) => setTomas((o) => ({ ...o, [f]: t.texto }))} />
                  {tomas[f] != null && <Diferencias esperado={f} dicho={tomas[f]!} />}
                </li>
              ))}
            </ol>
          )}
          {x.id === 'speaking' && (
            <div className="mt-3">
              <p className="text-[17px] font-medium" lang="en-GB">
                {tema.en}
              </p>
              <p className="text-[14px] text-muted">{tema.es}</p>
              <GrabadoraIngles leccionId="LIBRE" actividadId="libre" tipo="libre" limiteMs={60_000} etiqueta="Grabar 1 minuto" onGuardada={(t) => setTomas((o) => ({ ...o, __habla: t.texto }))} />
              {tomas.__habla != null && (
                <p className="mt-2 text-[15px]" lang="en">
                  «{tomas.__habla}»
                </p>
              )}
            </div>
          )}
          {x.id !== 'speaking' ? (
            <button type="button" onClick={() => setPaso(x.id === 'repasos' ? 'shadowing' : 'speaking')} className="mt-4 min-h-12 w-full rounded-full border border-accent/50 font-semibold text-accent">
              Siguiente paso →
            </button>
          ) : (
            <Link to={BASE_INGLES} className="mt-4 flex min-h-12 items-center justify-center rounded-full bg-accent font-semibold text-bg">
              Terminar el Plan B
            </Link>
          )}
        </section>
      ))}
    </article>
  );
}

// ── Página ───────────────────────────────────────────────────────────────────
export function Ingles() {
  const params = new URLSearchParams(window.location.search);
  const tab = (PESTANAS.find((p) => p.id === params.get('tab'))?.id ?? 'clase') as Pestana;
  const leccion = /^ENG-[A-Z0-9]{2}-\d{3}$/.test(params.get('leccion') ?? '') ? params.get('leccion') : null;
  const actividad = params.get('actividad');
  const lectura = /^LEC-[A-C][12]-\d{3}$/.test(params.get('lectura') ?? '') ? params.get('lectura') : null;
  const planB = params.get('planb') === '1';
  const { datos: r, estado, error, cargar } = useDatos(() => inglesApi.resumen());
  const uso = usePomodoro();
  const [pantalla, setPantalla] = useState(false);
  const [avisoPomodoro, setAvisoPomodoro] = useState('');

  async function estudiar(id: string, titulo: string) {
    try {
      uso.aplicar(await pomodoroApi.iniciar({ tipo: 'enfoque', clase_id: id, titulo }));
      setPantalla(true);
    } catch (e) {
      setAvisoPomodoro(e instanceof Error ? e.message : 'No se pudo iniciar el Pomodoro.');
    }
  }
  const botonPomodoro = (id: string, titulo: string) =>
    uso.activo ? null : (
      <>
        <button type="button" onClick={() => void estudiar(id, titulo)} className="mt-3 min-h-11 rounded-full border border-white/15 px-4 text-[14px] font-semibold">
          ⏱️ Estudiar con Pomodoro
        </button>
        {avisoPomodoro && <p role="alert" className="mt-1 text-[13px] text-amber-200">{avisoPomodoro}</p>}
      </>
    );

  let contenido: ReactNode = <Estado estado={estado} error={error} />;
  if (r) {
    const horas = (r.total_ms || 0) / 3_600_000;
    contenido =
      tab === 'ruta' ? (
        <Ruta r={r} horasHechas={horas} />
      ) : tab === 'practica' && lectura ? (
        <LecturaVista id={lectura} />
      ) : tab === 'practica' ? (
        <PracticaTab r={r} recargarResumen={cargar} />
      ) : tab === 'progreso' ? (
        <ProgresoTab r={r} />
      ) : planB ? (
        <PlanB r={r} />
      ) : (
        <Clase r={r} leccionId={leccion} actividadId={actividad} pomodoro={botonPomodoro} />
      );
  }
  return (
    <div data-testid="ingles">
      <div className="flex items-center justify-between pt-4">
        <Link to="/explorar" className="text-[14px] text-accent">
          ← Mi espacio
        </Link>
        <span className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Stark English Academy</span>
      </div>
      <nav aria-label="Secciones de la academia" className="mt-3">
        <ul className="grid grid-cols-4 gap-1 rounded-2xl border border-white/10 bg-surface p-1">
          {PESTANAS.map((p) => (
            <li key={p.id}>
              <Link
                to={`${BASE_INGLES}${p.id === 'clase' ? '' : `?tab=${p.id}`}`}
                aria-current={tab === p.id ? 'page' : undefined}
                className={`flex min-h-11 items-center justify-center rounded-xl text-[14px] font-semibold ${tab === p.id ? 'bg-accent text-bg' : 'text-muted'}`}
              >
                {p.nombre}
                {p.id === 'practica' && r && r.repasos_hoy + r.errores.hoy > 0 && (
                  <span className={`ml-1 rounded-full px-1.5 text-[11px] ${tab === p.id ? 'bg-bg/20' : 'bg-accent/20 text-accent'}`} aria-label={`${r.repasos_hoy + r.errores.hoy} pendientes`}>
                    {r.repasos_hoy + r.errores.hoy}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {contenido}
      {!pantalla && <BarraPomodoro uso={uso} abrir={() => setPantalla(true)} />}
      {pantalla && <PantallaPomodoro uso={uso} pendientes={[]} cerrar={() => (setPantalla(false), cargar())} completarPendiente={() => {}} />}
    </div>
  );
}
