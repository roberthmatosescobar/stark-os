import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { Link } from '../lib/router';
import { FlipCard } from '../components/FlipCard';
import type { Articulo } from '../lib/noticias';
import { borrarCopiasPrivadas, copiaGuardados, copiarGuardados } from '../lib/offline';

interface Seguimiento {
  id: number;
  termino: string;
  total: number;
  nuevas: number;
}
interface Coincidencia {
  articulo: Articulo;
  terminos: string[];
  nueva: boolean;
}
interface Guardados {
  articulos: Articulo[];
}
interface Respuesta {
  seguimientos: Seguimiento[];
  coincidencias: Coincidencia[];
}

const SUGERENCIAS = ['Ley de IA Perú', 'OpenAI', 'Startups Perú', 'BCRP', 'Educación ejecutiva', 'Puertos'];

export function Seguimientos() {
  const [datos, setDatos] = useState<Respuesta | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error' | 'sin_conexion'>('cargando');
  const [copia] = useState(copiaGuardados);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [termino, setTermino] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [guardados, setGuardados] = useState<Articulo[]>([]);

  const cargar = useCallback(async () => {
    try {
      const [d, g] = await Promise.all([api.get<Respuesta>('/api/private/seguimientos'), api.get<Guardados>('/api/private/guardados')]);
      setDatos(d);
      setGuardados(g.articulos);
      copiarGuardados(g.articulos);
      setEstado('ok');
      if (d.coincidencias.some((c) => c.nueva)) void api.post('/api/private/seguimientos/vistas').then(() => window.dispatchEvent(new Event('stark:alertas')));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        borrarCopiasPrivadas();
        setEstado('sin_sesion');
      } else if (e instanceof ApiError && e.status === 0 && copiaGuardados()) setEstado('sin_conexion');
      else {
        setMensaje(e instanceof ApiError ? e.message : 'No se pudo cargar.');
        setEstado('error');
      }
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function seguir(texto: string) {
    setOcupado(true);
    setMensaje(null);
    try {
      setDatos(await api.post<Respuesta>('/api/private/seguimientos', { termino: texto }));
      setTermino('');
      setMensaje(`Ahora sigues «${texto.trim()}».`);
    } catch (e) {
      setMensaje(e instanceof ApiError ? e.message : 'No se pudo guardar.');
    } finally {
      setOcupado(false);
    }
  }

  async function dejar(s: Seguimiento) {
    setOcupado(true);
    try {
      setDatos(await api.del<Respuesta>(`/api/private/seguimientos/${s.id}`));
      setMensaje(`Dejaste de seguir «${s.termino}».`);
    } catch (e) {
      setMensaje(e instanceof ApiError ? e.message : 'No se pudo borrar.');
    } finally {
      setOcupado(false);
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (termino.trim().length >= 2) void seguir(termino);
  };

  return (
    <>
      <header className="pb-2 pt-6">
        <h1 className="font-display text-[32px] font-bold leading-tight">Seguimientos</h1>
        <p className="mt-1 text-muted">Temas que sigues y las notas que los mencionan. Solo tú los ves.</p>
      </header>

      {estado === 'cargando' && <p className="mt-4 text-muted">Cargando…</p>}
      {estado === 'sin_conexion' && copia && (
        <section aria-labelledby="guardados-offline" className="mt-4">
          <h2 id="guardados-offline" className="font-display text-[22px] font-semibold">
            Guardados
          </h2>
          <p className="mt-1 text-[14px] text-muted">Sin conexión: tu copia en este iPhone ({new Date(copia.copiado).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' })}).</p>
          <div className="mt-3 space-y-3">
            {copia.articulos.map((a) => (
              <FlipCard key={a.id} articulo={a} />
            ))}
          </div>
        </section>
      )}
      {estado === 'error' && (
        <p role="alert" className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          {mensaje}
        </p>
      )}
      {estado === 'sin_sesion' && (
        <div className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          <p>Tus seguimientos son privados: entra con tu passkey para verlos.</p>
          <Link to="/perfil" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-accent px-4 font-semibold text-bg">
            Ir a Perfil
          </Link>
        </div>
      )}

      {estado === 'ok' && datos && (
        <>
          <form onSubmit={onSubmit} className="mt-4 flex gap-2">
            <label htmlFor="seguir-termino" className="sr-only">
              Tema o palabra a seguir
            </label>
            <input
              id="seguir-termino"
              value={termino}
              onChange={(e) => setTermino(e.target.value)}
              maxLength={60}
              autoComplete="off"
              enterKeyHint="done"
              placeholder="Ej.: Ley de IA Perú"
              className="min-h-12 min-w-0 flex-1 rounded-2xl border border-white/15 bg-surface px-4 text-[17px] placeholder:text-muted/80 focus:border-accent focus:outline-none"
            />
            <button type="submit" disabled={ocupado || termino.trim().length < 2} className="min-h-12 rounded-2xl bg-accent px-5 font-semibold text-bg disabled:opacity-50">
              Seguir
            </button>
          </form>
          <p role="status" aria-live="polite" className="mt-2 min-h-5 text-[14px] text-muted">
            {mensaje}
          </p>

          {datos.seguimientos.length === 0 ? (
            <div className="mt-2 rounded-2xl border border-white/10 bg-surface p-5">
              <p>Aún no sigues ningún tema. Algunas ideas:</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {SUGERENCIAS.map((s) => (
                  <button key={s} type="button" disabled={ocupado} onClick={() => void seguir(s)} className="min-h-11 rounded-full border border-accent/50 px-4 text-[15px] text-accent">
                    + {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <ul aria-label="Temas que sigues" className="mt-2 flex flex-wrap gap-2">
              {datos.seguimientos.map((s) => (
                <li key={s.id} className="flex min-h-11 items-center gap-1 rounded-full border border-white/15 bg-surface/80 pl-4 pr-1 text-[15px]">
                  <span>{s.termino}</span>
                  <span className="text-muted">· {s.total}</span>
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => void dejar(s)}
                    aria-label={`Dejar de seguir ${s.termino}`}
                    className="ml-1 grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-ink"
                  >
                    <span aria-hidden="true">✕</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {guardados.length > 0 && (
            <section aria-labelledby="guardados" className="mt-6">
              <h2 id="guardados" className="font-display text-[22px] font-semibold">
                Guardados
              </h2>
              <div className="mt-3 space-y-3">
                {guardados.map((a) => (
                  <FlipCard key={a.id} articulo={a} />
                ))}
              </div>
            </section>
          )}

          {datos.seguimientos.length > 0 && (
            <section aria-labelledby="coincidencias" className="mt-6">
              <h2 id="coincidencias" className="font-display text-[22px] font-semibold">
                Notas de tus temas
              </h2>
              {datos.coincidencias.length === 0 ? (
                <p className="mt-2 text-muted">Todavía nada en los últimos 7 días. Te aviso por ntfy cuando aparezca algo en una edición.</p>
              ) : (
                <div className="mt-3 space-y-3">
                  {datos.coincidencias.map((c) => (
                    <div key={c.articulo.id}>
                      <p className="mb-1.5 text-[13px] text-muted">
                        {c.nueva && <span className="mr-2 rounded-full bg-accent px-2 py-0.5 font-semibold text-bg">Nueva</span>}
                        Por: {c.terminos.join(', ')}
                      </p>
                      <FlipCard articulo={c.articulo} />
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}
