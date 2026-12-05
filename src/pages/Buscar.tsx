import { useEffect, useRef, useState } from 'react';
import { FlipCard } from '../components/FlipCard';
import { api, ApiError } from '../lib/api';
import type { Articulo } from '../lib/noticias';

export function Buscar() {
  const inicial = new URLSearchParams(window.location.search).get('q') ?? '';
  const [q, setQ] = useState(inicial);
  const [resultados, setResultados] = useState<Articulo[] | null>(null);
  const [estado, setEstado] = useState<'inicio' | 'buscando' | 'ok' | 'error'>('inicio');
  const [error, setError] = useState('');
  const turno = useRef(0);

  useEffect(() => {
    const texto = q.trim();
    window.history.replaceState(null, '', texto ? `/buscar?q=${encodeURIComponent(texto)}` : '/buscar');
    if (texto.length < 2) {
      setResultados(null);
      setEstado('inicio');
      return;
    }
    const mio = ++turno.current;
    const reloj = setTimeout(() => {
      setEstado('buscando');
      api
        .get<{ resultados: Articulo[] }>(`/api/public/buscar?q=${encodeURIComponent(texto)}`)
        .then((d) => {
          if (mio !== turno.current) return;
          setResultados(d.resultados);
          setEstado('ok');
        })
        .catch((e: unknown) => {
          if (mio !== turno.current) return;
          setError(e instanceof ApiError ? e.message : 'No se pudo buscar.');
          setEstado('error');
        });
    }, 300);
    return () => clearTimeout(reloj);
  }, [q]);

  return (
    <>
      <header className="pb-2 pt-6">
        <h1 className="font-display text-[32px] font-bold leading-tight">Buscar</h1>
        <p className="mt-1 text-muted">En todas las ediciones publicadas, sin importar tildes.</p>
      </header>
      <form role="search" className="mt-4" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="buscar-q" className="sr-only">
          Texto a buscar
        </label>
        <input
          id="buscar-q"
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ej.: OpenAI, Sunat, startups, regulación"
          className="min-h-12 w-full rounded-2xl border border-white/15 bg-surface px-4 text-[17px] text-ink placeholder:text-muted/80 focus:border-accent focus:outline-none"
        />
      </form>

      <div className="mt-4" aria-live="polite">
        {estado === 'inicio' && <p className="text-muted">Escribe al menos dos letras.</p>}
        {estado === 'buscando' && <p className="text-muted">Buscando…</p>}
        {estado === 'error' && (
          <p role="alert" className="rounded-2xl border border-white/10 bg-surface p-5">
            {error}
          </p>
        )}
        {estado === 'ok' && resultados && (
          <>
            <p className="text-[14px] text-muted">{resultados.length === 0 ? 'Sin resultados.' : resultados.length === 1 ? '1 resultado' : `${resultados.length} resultados`}</p>
            <div className="mt-3 space-y-3">
              {resultados.map((a) => (
                <FlipCard key={a.id} articulo={a} />
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}
