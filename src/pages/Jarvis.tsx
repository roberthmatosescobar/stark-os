import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { Link } from '../lib/router';
import { JarvisEmblem } from '../components/Brand';
import { FlipCard } from '../components/FlipCard';
import { useVoz } from '../lib/voz';
import { armarPrompt, traspasar, type Destino } from '../lib/traspaso';
import type { Articulo } from '../lib/noticias';

type Fuente = { n: number; id: string; titulo: string; medio: string; url: string };
type Respuesta = { respuesta: string; motor: 'gemini' | 'esencial' | 'argos'; aviso: string | null; fuentes: Fuente[]; notas: Articulo[]; enlaces?: { texto: string; url: string }[] };
type Conversacion = { id: number; creado: string; tipo: string; pregunta: string; respuesta: string; motor: string; fuentes: Fuente[] };
type Memoria = { id: number; creado: string; texto: string };

const SUGERENCIAS = ['¿Qué significa esto para mi trabajo?', 'Explícame los conceptos clave', '¿Qué debería hacer al respecto?'];
const boton = 'min-h-11 rounded-full border border-white/20 px-4 text-[15px] font-semibold hover:border-accent/60 disabled:opacity-45';
const fechaHora = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' });

/** Texto con [n] convertidos en enlaces a sus fuentes. */
function ConCitas({ texto, fuentes }: { texto: string; fuentes: Fuente[] }) {
  const partes = texto.split(/(\[\d{1,2}\])/g);
  return (
    <p className="whitespace-pre-wrap text-[16px] leading-relaxed">
      {partes.map((p, i) => {
        const m = p.match(/^\[(\d{1,2})\]$/);
        const f = m ? fuentes.find((x) => x.n === Number(m[1])) : null;
        return f ? (
          <a key={i} href={f.url} target="_blank" rel="noopener noreferrer" aria-label={`Fuente ${f.n}: ${f.medio}`} className="text-accent underline-offset-2 hover:underline">
            [{f.n}]
          </a>
        ) : (
          <span key={i}>{p}</span>
        );
      })}
    </p>
  );
}

export function Jarvis() {
  const [articuloId] = useState(() => {
    const id = new URLSearchParams(window.location.search).get('articulo');
    return id && /^[a-f0-9]{8,32}$/.test(id) ? id : null;
  });
  const [sesion, setSesion] = useState<'cargando' | 'si' | 'no'>('cargando');
  const [articulo, setArticulo] = useState<Articulo | null>(null);
  const [pregunta, setPregunta] = useState('');
  const [resp, setResp] = useState<(Respuesta & { pregunta: string }) | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState('');
  const [incluirPrivado, setIncluirPrivado] = useState(false);
  const [historial, setHistorial] = useState<Conversacion[]>([]);
  const [uso, setUso] = useState<{ hoy: number; limite: number } | null>(null);
  const [memoria, setMemoria] = useState<Memoria[]>([]);
  const [perfil, setPerfil] = useState('');
  const [borrador, setBorrador] = useState('');
  const voz = useVoz('jarvis');

  const cargar = useCallback(async () => {
    try {
      const [h, m, p] = await Promise.all([
        api.get<{ conversaciones: Conversacion[]; usoHoy: number; limite: number }>('/api/private/jarvis/historial'),
        api.get<{ memoria: Memoria[] }>('/api/private/jarvis/memoria'),
        api.get<{ perfil: string }>('/api/private/jarvis/perfil'),
      ]);
      setHistorial(h.conversaciones);
      setUso({ hoy: h.usoHoy, limite: h.limite });
      setMemoria(m.memoria);
      setPerfil(p.perfil);
      setSesion('si');
    } catch (e) {
      setSesion(e instanceof ApiError && e.status === 401 ? 'no' : 'si');
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (!articuloId) return;
    // La nota viene del archivo público: se busca en el radar de la edición actual.
    api
      .get<{ articulos: Articulo[] }>('/api/public/radar')
      .then((d) => setArticulo(d.articulos.find((a) => a.id === articuloId) ?? null))
      .catch(() => undefined);
  }, [articuloId]);

  async function preguntar(texto: string) {
    const q = texto.trim();
    if (q.length < 3) {
      setAviso('Escribe tu pregunta.');
      return;
    }
    setOcupado(true);
    setAviso('');
    try {
      const r = await api.post<Respuesta>('/api/private/jarvis/preguntar', { pregunta: q, articuloId });
      setResp({ ...r, pregunta: q });
      setPregunta('');
      void cargar();
    } catch (e) {
      setAviso(e instanceof ApiError ? e.message : 'No pude responder ahora.');
    } finally {
      setOcupado(false);
    }
  }

  async function linkedin() {
    if (!articuloId) return;
    setOcupado(true);
    setAviso('');
    try {
      const r = await api.post<{ borrador: string }>('/api/private/jarvis/linkedin', { articuloId });
      setBorrador(r.borrador);
      void cargar();
    } catch (e) {
      setAviso(e instanceof ApiError ? e.message : 'No pude preparar el borrador.');
    } finally {
      setOcupado(false);
    }
  }

  function privado() {
    return incluirPrivado ? { perfil: perfil || undefined, memoria: memoria.map((m) => m.texto).slice(0, 20) } : {};
  }

  async function continuar(destino: Destino) {
    const texto = armarPrompt({
      pedido: resp ? `Profundiza en esto: ${resp.pregunta}` : pregunta || (articulo ? `Analiza esta noticia para mi trabajo: ${articulo.titulo}` : 'Ayúdame a pensar esto.'),
      contexto: resp?.respuesta ?? (articulo ? `${articulo.titulo}\n${articulo.profundo?.ampliado ?? articulo.resumen ?? ''}` : undefined),
      fuentes: resp?.fuentes ?? (articulo ? [{ titulo: articulo.titulo, medio: articulo.medio, url: articulo.url }] : []),
      ...privado(),
    });
    setAviso(await traspasar(destino, texto));
  }

  async function personalizarLinkedin(destino: Destino) {
    const texto = armarPrompt({
      pedido: 'Mejora este borrador de publicación de LinkedIn con mi experiencia y mi voz. Mantén los datos de la fuente y no inventes logros. Dame la versión final y una alternativa más breve.',
      contexto: borrador,
      fuentes: articulo ? [{ titulo: articulo.titulo, medio: articulo.medio, url: articulo.url }] : [],
      perfil: perfil || undefined,
    });
    setAviso(await traspasar(destino, texto));
  }

  async function guardarEnMemoria(texto: string) {
    try {
      await api.post('/api/private/jarvis/memoria', { texto: texto.slice(0, 2000) });
      setAviso('Guardado en tu memoria privada.');
      void cargar();
    } catch (e) {
      setAviso(e instanceof ApiError ? e.message : 'No se pudo guardar.');
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void preguntar(pregunta);
  };

  return (
    <>
      <header className="flex flex-col items-center pb-2 pt-6 text-center">
        <JarvisEmblem size={72} />
        <h1 className="mt-3 font-display text-[30px] font-bold leading-tight">JARVIS</h1>
        <p className="mt-1 max-w-[34ch] text-[15px] text-muted">Pregúntame por tus ediciones. Para lo personal o lo profundo, te llevo a tu Claude Pro o ChatGPT Plus.</p>
      </header>

      <Link to="/arc" className="glow-border mt-3 flex min-h-16 items-center gap-3 rounded-2xl bg-card/70 px-4 py-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent/15 text-[20px]" aria-hidden="true">
          ◎
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-[18px] font-semibold">ARC · Tus pendientes</span>
          <span className="block text-[14px] text-muted">Vencidos, Hoy, Próximo y Hechos. Los avisos llegan por Telegram.</span>
        </span>
        <span className="text-accent" aria-hidden="true">
          →
        </span>
      </Link>

      {sesion === 'no' && (
        <div className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          <p>JARVIS es privado: entra con tu passkey para usarlo.</p>
          <Link to="/perfil" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-accent px-4 font-semibold text-bg">
            Ir a Perfil
          </Link>
        </div>
      )}

      {sesion === 'si' && (
        <>
          <p className="mt-3 rounded-xl border border-white/10 bg-surface px-3 py-2 text-[14px] text-muted">
            Aquí respondo sobre tus ediciones con Gemini gratuito (Google puede usar lo que escribes). Para lo personal, lo de CAENE o lo profundo, «Continuar en Claude», «en ChatGPT» o «en Gemini» abre tu suscripción con el contexto listo: esas cuentas no
            permiten conectarse a otras apps.
          </p>

          {articulo && (
            <section aria-label="Nota en contexto" className="mt-4">
              <p className="mb-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-muted">Profundizando en</p>
              <FlipCard articulo={articulo} />
            </section>
          )}

          <form onSubmit={onSubmit} className="mt-4">
            <label htmlFor="pregunta" className="sr-only">
              Tu pregunta para JARVIS
            </label>
            <textarea
              id="pregunta"
              value={pregunta}
              onChange={(e) => setPregunta(e.target.value)}
              rows={3}
              maxLength={1000}
              enterKeyHint="send"
              placeholder={articulo ? 'Pregunta sobre esta nota…' : 'Ej.: ¿Qué novedades de IA afectan a las empresas peruanas esta semana?'}
              className="w-full rounded-2xl border border-white/15 bg-surface p-4 text-[17px] leading-relaxed placeholder:text-muted/80 focus:border-accent focus:outline-none"
            />
            <p className="mt-1 text-[13px] text-muted">Para dictar, toca el micrófono del teclado del iPhone.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {articulo &&
                SUGERENCIAS.map((s) => (
                  <button key={s} type="button" disabled={ocupado} onClick={() => void preguntar(s)} className="min-h-11 rounded-full border border-accent/50 px-3.5 text-[14px] text-accent">
                    {s}
                  </button>
                ))}
            </div>
            <div className="mt-3 flex gap-2">
              <button type="submit" disabled={ocupado} className="min-h-12 flex-1 rounded-full bg-accent px-4 font-semibold text-bg disabled:opacity-50">
                {ocupado ? 'Pensando…' : 'Preguntar'}
              </button>
              {articulo && (
                <button type="button" disabled={ocupado} onClick={() => void linkedin()} className={boton}>
                  Borrador LinkedIn
                </button>
              )}
            </div>
          </form>

          <p role="status" aria-live="polite" className="mt-2 min-h-5 text-[14px] text-accent">
            {voz.mensaje || aviso}
          </p>

          {resp && (
            <section aria-label="Respuesta de JARVIS" className="glow-border mt-2 rounded-2xl bg-card/80 p-5">
              <p className="text-[13px] text-muted">{resp.pregunta}</p>
              <p className="mt-1 text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">{resp.motor === 'gemini' ? 'JARVIS · Gemini gratis' : resp.motor === 'argos' ? 'JARVIS · ARGOS (tus datos, sin IA externa)' : 'JARVIS · motor esencial'}</p>
              {resp.aviso && <p className="mt-1 text-[13px] text-amber-200">{resp.aviso}</p>}
              <div className="mt-2">
                <ConCitas texto={resp.respuesta} fuentes={resp.fuentes} />
              </div>
              {resp.enlaces?.length ? (
                <p className="mt-3 flex flex-wrap gap-2 border-t border-white/10 pt-3">
                  {resp.enlaces.map((e) => (
                    <Link key={e.url} to={e.url} className="inline-flex min-h-11 items-center rounded-full border border-white/15 px-4 text-[14px] text-accent">
                      {e.texto}
                    </Link>
                  ))}
                </p>
              ) : null}
              {resp.fuentes.length > 0 && (
                <ol className="mt-3 space-y-1 border-t border-white/10 pt-3 text-[13px] text-muted">
                  {resp.fuentes.map((f) => (
                    <li key={f.id}>
                      [{f.n}]{' '}
                      <a href={f.url} target="_blank" rel="noopener noreferrer" className="text-accent underline-offset-2 hover:underline">
                        {f.medio}
                      </a>{' '}
                      · {f.titulo}
                    </li>
                  ))}
                </ol>
              )}
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => voz.alternar(resp.respuesta.replace(/\[\d{1,2}\]/g, ''))} aria-pressed={voz.hablando} className={boton}>
                  {voz.hablando ? 'Detener' : 'Escuchar'}
                </button>
                <button type="button" onClick={() => void guardarEnMemoria(`${resp.pregunta}\n${resp.respuesta}`)} className={boton}>
                  Guardar en memoria
                </button>
              </div>
            </section>
          )}

          {borrador && (
            <section aria-label="Borrador de LinkedIn" className="mt-4 rounded-2xl border border-accent/40 bg-card p-5">
              <h2 className="font-display text-[18px] font-semibold">Borrador para LinkedIn</h2>
              <p className="mt-1 text-[13px] text-muted">Revísalo y edítalo: es un punto de partida a partir de la noticia.</p>
              <label htmlFor="borrador" className="sr-only">
                Texto del borrador
              </label>
              <textarea id="borrador" value={borrador} onChange={(e) => setBorrador(e.target.value)} rows={10} className="mt-2 w-full rounded-xl border border-white/15 bg-bg p-3 text-[16px] leading-relaxed" />
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(borrador)
                      .then(() => setAviso('Borrador copiado.'))
                      .catch(() => setAviso('No se pudo copiar.'))
                  }
                  className={boton}
                >
                  Copiar
                </button>
                <button type="button" onClick={() => void personalizarLinkedin('claude')} className={boton}>
                  Personalizar en Claude
                </button>
              </div>
              {!perfil && <p className="mt-2 text-[13px] text-muted">Escribe tu perfil profesional abajo para que «Personalizar» use tu voz.</p>}
            </section>
          )}

          <section aria-label="Continuar fuera de la app" className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
            <h2 className="font-display text-[18px] font-semibold">Profundizar en tu cuenta</h2>
            <p className="mt-1 text-[14px] text-muted">Abro tu Claude Pro, ChatGPT Plus o Gemini (Google AI Plus) con el contexto listo. Lo privado solo viaja si lo marcas.</p>
            <label className="mt-2 flex min-h-11 items-center gap-2 text-[15px]">
              <input type="checkbox" checked={incluirPrivado} onChange={(e) => setIncluirPrivado(e.target.checked)} className="h-5 w-5" />
              Incluir mi perfil y mi memoria
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => void continuar('claude')} className={boton}>
                Continuar en Claude
              </button>
              <button type="button" onClick={() => void continuar('chatgpt')} className={boton}>
                Continuar en ChatGPT
              </button>
              <button type="button" onClick={() => void continuar('gemini')} className={`${boton} col-span-2`}>
                Continuar en Gemini
              </button>
            </div>
          </section>

          <Perfil perfil={perfil} alGuardar={cargar} />
          <MemoriaLista memoria={memoria} alCambiar={cargar} />

          {historial.length > 0 && (
            <details className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
              <summary className="cursor-pointer font-display text-[18px] font-semibold">Historial ({historial.length})</summary>
              {uso && <p className="mt-1 text-[13px] text-muted">Hoy: {uso.hoy} de {uso.limite} respuestas con Gemini.</p>}
              <ul className="mt-3 space-y-3">
                {historial.map((c) => (
                  <li key={c.id} className="border-t border-white/10 pt-3">
                    <p className="text-[12px] text-muted">
                      {fechaHora.format(new Date(c.creado))} · {c.tipo === 'linkedin' ? 'LinkedIn' : c.motor === 'gemini' ? 'Gemini' : c.motor === 'argos' ? 'ARGOS' : 'Motor esencial'}
                    </p>
                    <p className="font-medium">{c.pregunta}</p>
                    <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-[14px] text-muted">{c.respuesta}</p>
                    <button
                      type="button"
                      onClick={() => void api.del(`/api/private/jarvis/historial/${c.id}`).then(cargar)}
                      className="mt-1 min-h-11 text-[14px] text-muted underline"
                      aria-label={`Borrar del historial: ${c.pregunta}`}
                    >
                      Borrar
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </>
  );
}

function Perfil({ perfil, alGuardar }: { perfil: string; alGuardar: () => void }) {
  const [texto, setTexto] = useState(perfil);
  const [aviso, setAviso] = useState('');
  useEffect(() => setTexto(perfil), [perfil]);
  return (
    <details className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
      <summary className="cursor-pointer font-display text-[18px] font-semibold">Mi perfil profesional (privado)</summary>
      <p className="mt-1 text-[14px] text-muted">Rol, temas, logros y tono. Solo se usa al personalizar en Claude o ChatGPT; nunca va a Gemini.</p>
      <label htmlFor="perfil-texto" className="sr-only">
        Perfil profesional
      </label>
      <textarea
        id="perfil-texto"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        rows={6}
        maxLength={3000}
        placeholder="Ej.: Cofundador y VP de una organización de educación ejecutiva en Lima. Escribo sobre IA aplicada a negocios. Tono: claro, práctico, sin exageraciones."
        className="mt-2 w-full rounded-xl border border-white/15 bg-bg p-3 text-[16px] leading-relaxed"
      />
      <button
        type="button"
        onClick={() =>
          void api
            .request('/api/private/jarvis/perfil', 'PUT', { perfil: texto })
            .then(() => {
              setAviso('Perfil guardado.');
              alGuardar();
            })
            .catch(() => setAviso('No se pudo guardar.'))
        }
        className="mt-2 min-h-11 rounded-full border border-accent/60 px-4 font-semibold text-accent"
      >
        Guardar perfil
      </button>
      <p role="status" aria-live="polite" className="mt-1 min-h-5 text-[14px] text-accent">
        {aviso}
      </p>
    </details>
  );
}

function MemoriaLista({ memoria, alCambiar }: { memoria: Memoria[]; alCambiar: () => void }) {
  const [nueva, setNueva] = useState('');
  return (
    <details className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
      <summary className="cursor-pointer font-display text-[18px] font-semibold">Memoria de JARVIS ({memoria.length})</summary>
      <p className="mt-1 text-[14px] text-muted">Lo que decides guardar. Es privada y nunca va a Gemini.</p>
      <div className="mt-2 flex gap-2">
        <label htmlFor="memoria-nueva" className="sr-only">
          Nueva nota de memoria
        </label>
        <input
          id="memoria-nueva"
          value={nueva}
          onChange={(e) => setNueva(e.target.value)}
          maxLength={2000}
          placeholder="Ej.: Me interesa la regulación de IA en Perú"
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/15 bg-bg px-3 text-[16px]"
        />
        <button
          type="button"
          disabled={nueva.trim().length < 2}
          onClick={() => void api.post('/api/private/jarvis/memoria', { texto: nueva }).then(() => {
            setNueva('');
            alCambiar();
          })}
          className="min-h-11 rounded-full border border-accent/60 px-4 font-semibold text-accent disabled:opacity-45"
        >
          Guardar
        </button>
      </div>
      <ul className="mt-3 space-y-2">
        {memoria.map((m) => (
          <li key={m.id} className="flex items-start justify-between gap-2 border-t border-white/10 pt-2 text-[15px]">
            <span className="whitespace-pre-wrap">{m.texto}</span>
            <button type="button" onClick={() => void api.del(`/api/private/jarvis/memoria/${m.id}`).then(alCambiar)} aria-label={`Olvidar: ${m.texto.slice(0, 40)}`} className="min-h-11 shrink-0 px-2 text-muted">
              ✕
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
