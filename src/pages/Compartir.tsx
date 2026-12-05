// 0.7 Compartir a STARK OS: bandeja privada de enlaces. Llega aquí desde el Atajo de iPhone
// (/compartir?url=…) o pegando el enlace. Nada de esto va a Gemini.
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

function leerEntrada() {
  const p = new URLSearchParams(window.location.search);
  const url = p.get('url') ?? '';
  const texto = p.get('text') ?? '';
  const titulo = p.get('title') ?? '';
  return url || texto ? { url, texto, titulo } : null;
}

export function Compartir() {
  const [entrada] = useState(leerEntrada);
  const [lista, setLista] = useState<Compartido[]>([]);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [enlace, setEnlace] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const recibido = useRef(false);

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
        if (ok) return;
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
          <p>Tu bandeja es privada: entra con tu passkey y vuelve a compartir el enlace.</p>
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

          <section aria-labelledby="atajo" className="mt-8 rounded-2xl border border-white/10 bg-surface p-5">
            <h2 id="atajo" className="font-display text-xl font-semibold">
              Crear el atajo «STARK OS» en tu iPhone
            </h2>
            <p className="mt-1 text-[14px] text-muted">Se hace una sola vez (2 minutos). Luego aparece en el menú Compartir de cualquier app.</p>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-[15px] leading-snug">
              <li>Abre la app Atajos y toca «+» para crear uno nuevo. Llámalo «STARK OS».</li>
              <li>Toca la «i» (detalles) y activa «Mostrar en hoja para compartir». En tipos, deja solo «URL» y «Texto».</li>
              <li>Agrega la acción «Codificar URL» y elige como entrada «Entrada del atajo».</li>
              <li>
                Agrega la acción «Texto» y escribe <code className="break-all rounded bg-bg/70 px-1">{`${window.location.origin}/compartir?url=`}</code> seguido de la variable
                «Texto codificado como URL».
              </li>
              <li>Agrega la acción «Abrir URLs» con ese texto. Listo.</li>
            </ol>
            <p className="mt-3 text-[14px] text-muted">
              Prueba: en Safari, toca Compartir → STARK OS. Se abre Safari con esta bandeja y el enlace guardado. La primera vez, entra ahí también con tu passkey.
            </p>
          </section>
        </>
      )}
    </>
  );
}
