// Estante de Chronos: tres portadas por fila (como Kindle). Un toque a la portada la voltea; el título abre la ficha.
import { useRef, useState } from 'react';
import { Link } from '../lib/router';
import { avanceDe, BASE_CHRONOS, COLOR_AREA, NOMBRE_AREA, NOMBRE_ESTADO, urlPortada, type Libro } from '../lib/chronos';

export function PortadaTipografica({ libro, grande = false }: { libro: Pick<Libro, 'titulo' | 'autor' | 'area'>; grande?: boolean }) {
  const [fondo, tinta] = COLOR_AREA[libro.area ?? 'sin'];
  return (
    <div className="flex h-full w-full flex-col justify-between p-2.5" style={{ background: fondo, color: tinta }} aria-hidden="true">
      <span className="block h-px w-8 opacity-60" style={{ background: tinta }} />
      <p className={`font-display font-semibold leading-tight [overflow-wrap:break-word] hyphens-auto ${grande ? 'text-[16px]' : 'line-clamp-5 text-[13px]'}`}>{libro.titulo}</p>
      <p className={`uppercase tracking-[0.08em] opacity-80 ${grande ? 'text-[12px]' : 'line-clamp-2 text-[9px]'}`}>{libro.autor}</p>
    </div>
  );
}

export function Portada({ libro, grande = false }: { libro: Libro; grande?: boolean }) {
  const [fallo, setFallo] = useState(false);
  if (!libro.tiene_portada || fallo) return <PortadaTipografica libro={libro} grande={grande} />;
  return <img src={urlPortada(libro)} alt="" loading="lazy" decoding="async" onError={() => setFallo(true)} className="h-full w-full object-cover" />;
}

export function BarraLectura({ libro, fina = false }: { libro: Libro; fina?: boolean }) {
  const pct = avanceDe(libro);
  if (pct === null) return null;
  return (
    <div
      role="progressbar"
      aria-label={`Avance de ${libro.titulo}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={libro.paginas_total ? `Página ${libro.pagina_actual} de ${libro.paginas_total} (${pct} %)` : `${pct} %`}
      className={`overflow-hidden rounded-full bg-white/10 ${fina ? 'h-1' : 'h-2'}`}
    >
      <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
    </div>
  );
}

function LibroEstante({ libro }: { libro: Libro }) {
  const [volteado, setVolteado] = useState(false);
  const atras = useRef<HTMLDivElement>(null);
  const pct = avanceDe(libro);
  const ficha = `${BASE_CHRONOS}?libro=${encodeURIComponent(libro.id)}`;
  return (
    <li className="min-w-0" data-libro={libro.id}>
      <div className="[perspective:900px]">
        <div
          className={`relative aspect-[2/3] transition-transform duration-[280ms] ease-out [transform-style:preserve-3d] motion-reduce:transition-none ${volteado ? '[transform:rotateY(180deg)]' : ''}`}
        >
          <button
            type="button"
            onClick={() => {
              setVolteado(true);
              requestAnimationFrame(() => atras.current?.focus());
            }}
            aria-label={`Voltear ${libro.titulo}`}
            aria-hidden={volteado}
            tabIndex={volteado ? -1 : 0}
            className="absolute inset-0 overflow-hidden rounded-md shadow-[0_6px_16px_rgba(0,0,0,0.45)] ring-1 ring-white/10 [backface-visibility:hidden] [-webkit-backface-visibility:hidden]"
          >
            <Portada libro={libro} />
            {libro.estado === 'terminado' ? (
              <span className="absolute right-1 top-1 rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">✓</span>
            ) : (
              pct !== null && pct > 0 && (
                <span data-testid="pct-portada" className="absolute right-0 top-0 rounded-bl-md bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {pct}%
                </span>
              )
            )}
          </button>
          <div
            ref={atras}
            tabIndex={-1}
            inert={!volteado}
            aria-hidden={!volteado}
            className="absolute inset-0 flex flex-col overflow-hidden rounded-md border border-accent/40 bg-card p-2 outline-none [backface-visibility:hidden] [-webkit-backface-visibility:hidden] [transform:rotateY(180deg)]"
          >
            <button type="button" onClick={() => setVolteado(false)} className="flex min-h-0 flex-1 flex-col text-left" aria-label={`Volver a la portada de ${libro.titulo}`}>
              <span className="line-clamp-2 text-[11px] font-semibold leading-tight">{libro.autor}</span>
              <span className="mt-1 text-[10px] uppercase tracking-[0.06em] text-accent">{NOMBRE_ESTADO[libro.estado]}</span>
              {libro.area && <span className="text-[10px] text-muted">{NOMBRE_AREA[libro.area]}</span>}
              {pct !== null && (
                <span className="text-[10px] text-muted">
                  {libro.paginas_total ? `Pág. ${libro.pagina_actual}/${libro.paginas_total} · ` : ''}
                  {pct} %
                </span>
              )}
              {libro.idea && <span className="mt-1 line-clamp-4 text-[10.5px] leading-snug">{libro.idea}</span>}
            </button>
            <Link to={ficha} className="mt-1 flex min-h-9 items-center justify-center rounded-full bg-accent text-[12px] font-semibold text-bg">
              Abrir ficha
            </Link>
          </div>
        </div>
      </div>
      <div className="mt-1.5">
        <BarraLectura libro={libro} fina />
      </div>
      <Link to={ficha} className="mt-1 line-clamp-2 block text-[12.5px] font-medium leading-snug hover:text-accent">
        {libro.titulo}
      </Link>
    </li>
  );
}

export function Estante({ libros }: { libros: Libro[] }) {
  return (
    <ul aria-label="Estante" className="grid grid-cols-3 gap-x-2.5 gap-y-5" data-estante>
      {libros.map((l) => (
        <LibroEstante key={l.id} libro={l} />
      ))}
    </ul>
  );
}
