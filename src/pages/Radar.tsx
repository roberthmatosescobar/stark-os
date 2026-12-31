import { useMemo, useState } from 'react';
import { FlipCard } from '../components/FlipCard';
import { Cargando, ErrorCarga, EstadoEdicion, usePublico } from '../components/EstadoEdicion';
import { REGIONES, TEMAS, type Region, type RespuestaRadar } from '../lib/noticias';

function leerFiltros(): { region: Region | null; tema: string | null } {
  const p = new URLSearchParams(window.location.search);
  const region = p.get('region');
  const tema = p.get('tema');
  return {
    region: REGIONES.some((r) => r.id === region) ? (region as Region) : null,
    tema: TEMAS.some((t) => t.id === tema) ? tema : null,
  };
}

function guardarFiltros(region: Region | null, tema: string | null) {
  const p = new URLSearchParams();
  if (region) p.set('region', region);
  if (tema) p.set('tema', tema);
  const q = p.toString();
  window.history.replaceState(null, '', `/radar${q ? `?${q}` : ''}`);
}

const chip = (activo: boolean) =>
  `min-h-11 shrink-0 rounded-full border px-3.5 text-cuerpo font-medium transition-colors ${
    activo ? 'border-accent bg-accent text-bg' : 'border-white/15 bg-surface/80 text-ink hover:border-accent/50'
  }`;

export function Radar() {
  const { datos, estado, error, reintentar } = usePublico<RespuestaRadar>('/api/public/radar');
  const [{ region, tema }, setFiltros] = useState(leerFiltros);

  const cambiar = (r: Region | null, t: string | null) => {
    setFiltros({ region: r, tema: t });
    guardarFiltros(r, t);
  };

  const lista = useMemo(
    () => (datos?.articulos ?? []).filter((a) => (!region || a.region === region) && (!tema || a.temas.includes(tema))),
    [datos, region, tema],
  );
  const total = datos?.articulos?.length ?? 0;

  return (
    <>
      <header className="pb-2 pt-6">
        <h1 className="font-display text-cifra font-semibold leading-tight">Radar global</h1>
        <p className="mt-1 text-muted">Perú, Latinoamérica y el mundo, ordenado por relevancia.</p>
      </header>

      <fieldset className="mt-4">
        <legend className="sr-only">Región</legend>
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filtrar por región">
          <button type="button" aria-pressed={!region} className={chip(!region)} onClick={() => cambiar(null, tema)}>
            Todo{total ? ` · ${total}` : ''}
          </button>
          {REGIONES.map((r) => (
            <button key={r.id} type="button" aria-pressed={region === r.id} className={chip(region === r.id)} onClick={() => cambiar(r.id, tema)}>
              {r.corto}
              {datos?.conteo ? ` · ${datos.conteo[r.id] ?? 0}` : ''}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-2">
        <legend className="sr-only">Tema</legend>
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filtrar por tema">
          {TEMAS.map((t) => (
            <button key={t.id} type="button" aria-pressed={tema === t.id} className={chip(tema === t.id)} onClick={() => cambiar(region, tema === t.id ? null : t.id)}>
              {t.nombre}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="mt-4">
        {estado === 'cargando' && <Cargando />}
        {estado === 'error' && <ErrorCarga mensaje={error} reintentar={reintentar} />}
        {estado === 'ok' && !datos?.edicion && <p className="rounded-2xl border border-white/10 bg-surface p-5 text-muted">Todavía no hay una edición publicada.</p>}
        {estado === 'ok' && datos?.edicion && (
          <>
            <EstadoEdicion edicion={datos.edicion} />
            <p className="mt-4 text-cuerpo text-muted" role="status" aria-live="polite">
              {lista.length === 1 ? '1 nota' : `${lista.length} notas`}
              {region || tema ? ' con estos filtros' : ''}
            </p>
            {lista.length === 0 ? (
              <div className="mt-3 rounded-2xl border border-white/10 bg-surface p-5">
                <p>No hay notas con estos filtros en la edición actual.</p>
                <button type="button" onClick={() => cambiar(null, null)} className="mt-3 min-h-11 rounded-full border border-accent/60 px-4 font-semibold text-accent">
                  Quitar filtros
                </button>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <h2 className="sr-only">Notas del radar</h2>
                {lista.map((a) => (
                  <FlipCard key={a.id} articulo={a} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
