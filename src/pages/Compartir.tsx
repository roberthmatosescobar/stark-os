// 0.7 Compartir a STARK OS: bandeja privada de enlaces. Llega aquí desde el Atajo de iPhone
// (/compartir?url=…) o pegando el enlace. Nada de esto va a Gemini.
// 0.18: el Atajo guarda directo con su llave (POST /api/compartir), sin abrir Safari. Si alguien llega aquí sin sesión,
// el enlace queda en espera en este navegador y se guarda solo al volver con la passkey.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { Link } from '../lib/router';
import { FlipCard } from '../components/FlipCard';
import { armarPrompt, traspasar, type Destino } from '../lib/traspaso';
import type { Articulo } from '../lib/noticias';

interface Compartido {
  id: number;
  url: string;
  titulo: string | null;
  descripcion: string | null;
  medio: string;
  nota: string | null;
  creado: string;
  relacionadas: Articulo[];
}

interface Entrada {
  url: string;
  texto: string;
  titulo: string;
}

interface EstadoLlave {
  activa: boolean;
  creada: string | null;
  usada: string | null;
}

const PENDIENTE = 'stark-compartir-pendiente';

function leerEntrada(): Entrada | null {
  const p = new URLSearchParams(window.location.search);
  const url = p.get('url') ?? '';
  const texto = p.get('text') ?? '';
  const titulo = p.get('title') ?? '';
  if (url || texto) return { url, texto, titulo };
  // Enlace que llegó sin sesión (p. ej., el Atajo antiguo abrió Safari): se guarda ahora que hay sesión.
  try {
    const guardada = JSON.parse(localStorage.getItem(PENDIENTE) ?? 'null') as Entrada | null;
    return guardada && (guardada.url || guardada.texto) ? guardada : null;
  } catch {
    return null;
  }
}

const fechaCorta = (iso: string) => new Date(iso).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'medium', timeStyle: 'short' });

export function Compartir() {
  const [entrada] = useState(leerEntrada);
  const [lista, setLista] = useState<Compartido[]>([]);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [enlace, setEnlace] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const recibido = useRef(false);
  const [pendiente, setPendiente] = useState(false);

  const guardar = useCallback(async (datos: { url: string; texto?: string; titulo?: string }) => {
    setOcupado(true);
    setMensaje(null);
    try {
      const r = await api.post<{ compartidos: Compartido[] }>('/api/private/compartidos', datos);
      setLista(r.compartidos);
      setMensaje('Guardado en tu bandeja.');
      setEstado('ok');
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setEstado('sin_sesion');
      else setMensaje(e instanceof ApiError ? e.message : 'No se pudo guardar.');
      return false;
    } finally {
      setOcupado(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      if (entrada && !recibido.current) {
        recibido.current = true;
        window.history.replaceState(null, '', '/compartir');
        const ok = await guardar(entrada);
        if (ok) {
          localStorage.removeItem(PENDIENTE);
          return;
        }
        // Sin sesión: el enlace no se pierde; queda en espera en este navegador.
        try {
          localStorage.setItem(PENDIENTE, JSON.stringify(entrada));
          setPendiente(true);
        } catch {
          /* modo privado: no se puede guardar en espera */
        }
      }
      try {
        const r = await api.get<{ compartidos: Compartido[] }>('/api/private/compartidos');
        setLista(r.compartidos);
        setEstado('ok');
      } catch (e) {
        setEstado(e instanceof ApiError && e.status === 401 ? 'sin_sesion' : 'error');
      }
    })();
  }, [entrada, guardar]);

  async function borrar(c: Compartido) {
    try {
      setLista((await api.del<{ compartidos: Compartido[] }>(`/api/private/compartidos/${c.id}`)).compartidos);
      setMensaje('Quitado de tu bandeja.');
    } catch (e) {
      setMensaje(e instanceof ApiError ? e.message : 'No se pudo borrar.');
    }
  }

  async function analizar(c: Compartido, destino: Destino) {
    const texto = armarPrompt({
      pedido: 'Lee este enlace y dame: de qué trata, los datos clave, por qué importa para un ejecutivo en Perú que se especializa en IA y negocios, y qué podría hacer con esto.',
      contexto: [c.titulo, c.descripcion, c.nota ? `Mi nota: ${c.nota}` : ''].filter(Boolean).join('\n'),
      fuentes: [{ titulo: c.titulo ?? c.url, medio: c.medio, url: c.url }, ...c.relacionadas.map((a) => ({ titulo: a.titulo, medio: a.medio, url: a.url }))],
    });
    setMensaje(await traspasar(destino, texto));
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (enlace.trim()) void guardar({ url: enlace.trim(), texto: enlace.trim() }).then((ok) => ok && setEnlace(''));
  };

  return (
    <>
      <header className="pb-2 pt-6">
        <h1 className="font-display text-[32px] font-bold leading-tight">Compartidos</h1>
        <p className="mt-1 text-muted">Enlaces que guardas desde otras apps, con notas relacionadas del archivo. Solo tú los ves.</p>
      </header>

      {estado === 'cargando' && <p className="mt-4 text-muted">{entrada ? 'Guardando el enlace…' : 'Cargando…'}</p>}
      {estado === 'error' && (
        <p role="alert" className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          No se pudo cargar tu bandeja.
        </p>
      )}
      {estado === 'sin_sesion' && (
        <div className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          <p>
            {pendiente
              ? 'Tu bandeja es privada. Este enlace quedó en espera en este navegador: entra con tu passkey y vuelve a abrir tu bandeja para que se guarde.'
              : 'Tu bandeja es privada: entra con tu passkey para verla.'}
          </p>
          <p className="mt-2 text-[14px] text-muted">Para no tener que entrar desde Safari, usa la llave del Atajo (abajo en tu bandeja, ya con sesión).</p>
          <Link to="/perfil" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-accent px-4 font-semibold text-bg">
            Ir a Perfil
          </Link>
        </div>
      )}

      {estado === 'ok' && (
        <>
          <form onSubmit={onSubmit} className="mt-4 flex gap-2">
            <label htmlFor="enlace" className="sr-only">
              Enlace para guardar
            </label>
            <input
              id="enlace"
              type="url"
              inputMode="url"
              value={enlace}
              onChange={(e) => setEnlace(e.target.value)}
              placeholder="Pega un enlace https://…"
              autoComplete="off"
              className="min-h-12 min-w-0 flex-1 rounded-2xl border border-white/15 bg-surface px-4 text-[17px] placeholder:text-muted/80 focus:border-accent focus:outline-none"
            />
            <button type="submit" disabled={ocupado || !enlace.trim()} className="min-h-12 rounded-2xl bg-accent px-5 font-semibold text-bg disabled:opacity-50">
              Guardar
            </button>
          </form>
          <p role="status" aria-live="polite" className="mt-2 min-h-5 text-[14px] text-muted">
            {mensaje}
          </p>

          {lista.length === 0 ? (
            <p className="mt-2 text-muted">Tu bandeja está vacía.</p>
          ) : (
            <ul aria-label="Enlaces compartidos" className="mt-2 space-y-4">
              {lista.map((c) => (
                <li key={c.id} className="rounded-2xl border border-white/10 bg-surface p-5">
                  <p className="text-[12px] font-semibold uppercase tracking-wide text-accent">{c.medio}</p>
                  <a href={c.url} target="_blank" rel="noopener noreferrer" className="mt-1 block font-display text-[19px] font-semibold leading-snug hover:underline">
                    {c.titulo ?? c.url}
                  </a>
                  {c.descripcion && <p className="mt-2 text-[15px] leading-relaxed text-muted">{c.descripcion}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => void analizar(c, 'claude')} className="min-h-11 rounded-full bg-accent px-4 font-semibold text-bg">
                      Analizar en Claude
                    </button>
                    <button type="button" onClick={() => void analizar(c, 'chatgpt')} className="min-h-11 rounded-full border border-white/15 px-4 font-medium">
                      en ChatGPT
                    </button>
                    <button type="button" onClick={() => void analizar(c, 'gemini')} className="min-h-11 rounded-full border border-white/15 px-4 font-medium">
                      en Gemini
                    </button>
                    <button
                      type="button"
                      onClick={() => void borrar(c)}
                      aria-label={`Quitar ${c.titulo ?? c.url}`}
                      className="min-h-11 rounded-full px-3 text-muted hover:text-ink"
                    >
                      Quitar
                    </button>
                  </div>
                  {c.relacionadas.length > 0 && (
                    <details className="mt-3">
                      <summary className="min-h-11 cursor-pointer py-2 text-[15px] font-medium text-accent">Notas relacionadas en STARK OS ({c.relacionadas.length})</summary>
                      <div className="mt-2 space-y-3">
                        {c.relacionadas.map((a) => (
                          <FlipCard key={a.id} articulo={a} />
                        ))}
                      </div>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}

          <AtajoIphone />
        </>
      )}
    </>
  );
}

/** Llave del Atajo «STARK OS»: guarda enlaces sin abrir Safari. Solo sirve para AÑADIR a la bandeja. */
function AtajoIphone() {
  const [llave, setLlave] = useState<EstadoLlave | null>(null);
  const [nueva, setNueva] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const destino = `${window.location.origin}/api/compartir?url=`;

  useEffect(() => {
    api
      .get<{ llave: EstadoLlave }>('/api/private/compartir/llave')
      .then((r) => setLlave(r.llave))
      .catch(() => setLlave(null));
  }, []);

  async function crear() {
    if (llave?.activa && !window.confirm('La llave actual dejará de funcionar y tendrás que pegar la nueva en el Atajo. ¿Continuar?')) return;
    setOcupado(true);
    setAviso(null);
    try {
      const r = await api.post<{ llave: EstadoLlave; llaveNueva: string }>('/api/private/compartir/llave');
      setLlave(r.llave);
      setNueva(r.llaveNueva);
    } catch (e) {
      setAviso(e instanceof ApiError ? e.message : 'No se pudo crear la llave.');
    } finally {
      setOcupado(false);
    }
  }

  async function desactivar() {
    if (!window.confirm('El Atajo dejará de guardar enlaces hasta que crees una llave nueva. ¿Desactivar?')) return;
    try {
      const r = await api.del<{ llave: EstadoLlave }>('/api/private/compartir/llave');
      setLlave(r.llave);
      setNueva(null);
      setAviso('Llave desactivada.');
    } catch (e) {
      setAviso(e instanceof ApiError ? e.message : 'No se pudo desactivar.');
    }
  }

  async function copiar(valor: string, que: string) {
    try {
      await navigator.clipboard.writeText(valor);
      setAviso(`${que} copiado.`);
    } catch {
      setAviso('No se pudo copiar: mantén pulsado el texto para copiarlo.');
    }
  }

  const codigo = 'block break-all rounded-lg bg-bg/70 px-2 py-1 font-mono text-[13px]';
  return (
    <section aria-labelledby="atajo" className="mt-8 rounded-2xl border border-white/10 bg-surface p-5">
      <h2 id="atajo" className="font-display text-xl font-semibold">
        Atajo «STARK OS» del iPhone
      </h2>
      <p className="mt-1 text-[14px] text-muted">
        En Safari tocas Compartir → STARK OS y el enlace se guarda aquí sin salir de Safari ni pedir tu passkey. La llave solo sirve para añadir enlaces a esta
        bandeja.
      </p>

      <p className="mt-3 text-[15px]">
        {llave === null
          ? 'Revisando la llave…'
          : llave.activa
            ? `Llave activa desde ${fechaCorta(llave.creada!)}. ${llave.usada ? `Último enlace recibido: ${fechaCorta(llave.usada)}.` : 'Aún no recibe enlaces.'}`
            : 'Aún no tienes llave.'}
      </p>

      {nueva && (
        <div className="mt-3 rounded-2xl border border-accent/50 p-4">
          <p className="text-[14px] font-semibold">Tu llave (cópiala ahora: no se vuelve a mostrar)</p>
          <code className={`mt-2 ${codigo}`}>{nueva}</code>
          <button type="button" onClick={() => void copiar(`Bearer ${nueva}`, 'Valor del encabezado')} className="mt-2 min-h-11 rounded-full bg-accent px-4 font-semibold text-bg">
            Copiar «Bearer + llave»
          </button>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => void crear()} disabled={ocupado || llave === null} className="min-h-11 rounded-full border border-white/15 px-4 font-medium disabled:opacity-50">
          {llave?.activa ? 'Cambiar llave' : 'Crear llave'}
        </button>
        {llave?.activa && (
          <button type="button" onClick={() => void desactivar()} className="min-h-11 rounded-full px-3 text-muted hover:text-ink">
            Desactivar
          </button>
        )}
      </div>
      <p role="status" aria-live="polite" className="mt-2 min-h-5 text-[14px] text-muted">
        {aviso}
      </p>

      <h3 className="mt-4 font-semibold">Configurar el Atajo (una sola vez)</h3>
      <ol className="mt-2 list-decimal space-y-2 pl-5 text-[15px] leading-snug">
        <li>En Atajos, abre «STARK OS». Arriba debe decir «Recibir URL de Hoja de compartir» y luego «Codificar URL: Entrada del atajo».</li>
        <li>
          En la acción «Texto», deja solo esta dirección seguida de la variable «Texto codificado de URL»:
          <code className={`mt-1 ${codigo}`}>{destino}</code>
          <button type="button" onClick={() => void copiar(destino, 'Dirección')} className="mt-1 min-h-11 text-[14px] font-semibold text-accent">
            Copiar dirección
          </button>
        </li>
        <li>Borra la acción «Abrir Texto».</li>
        <li>
          Agrega «Obtener contenido de URL» con el «Texto». Toca «Mostrar más»: Método «POST»; en Encabezados, agrega la clave <code>Authorization</code> y como valor
          pega «Bearer + llave».
        </li>
        <li>Agrega «Mostrar notificación» con «Contenido de URL». Listo.</li>
      </ol>
      <p className="mt-3 text-[14px] text-muted">Prueba: en Safari, Compartir → STARK OS. Verás la notificación «Guardado en tu bandeja de STARK OS» y el enlace aparecerá aquí.</p>
    </section>
  );
}
