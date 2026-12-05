// Tarjeta que se voltea con un toque (libros, cursos, novedades). Misma mecánica que las noticias:
// solo la cara visible es navegable y con «Reducir movimiento» cambia sin giro.
import { useId, useRef, useState, type ReactNode } from 'react';

function tocar(accion: () => void) {
  return (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('a, button, input, textarea, label, select, summary')) return;
    if (window.getSelection()?.toString()) return;
    accion();
  };
}

export function Volteable({
  titulo,
  frente,
  reverso,
  destacada = false,
  etiquetaAbrir = 'Ver resumen',
}: {
  titulo: string;
  frente: ReactNode;
  reverso: ReactNode;
  destacada?: boolean;
  etiquetaAbrir?: string;
}) {
  const [volteada, setVolteada] = useState(false);
  const id = useId();
  const frenteRef = useRef<HTMLDivElement>(null);
  const reversoRef = useRef<HTMLDivElement>(null);
  const voltear = (v: boolean) => {
    setVolteada(v);
    requestAnimationFrame(() => (v ? reversoRef : frenteRef).current?.focus());
  };
  const cara = 'flex flex-col rounded-2xl p-5 [backface-visibility:hidden] [-webkit-backface-visibility:hidden]';
  const borde = destacada ? 'glow-border bg-card/70' : 'border border-white/10 bg-surface/90';
  return (
    <article aria-label={titulo} className="flip [perspective:1400px]" data-volteada={volteada || undefined}>
      <div className={`relative transition-transform duration-500 [transform-style:preserve-3d] ${volteada ? '[transform:rotateY(180deg)]' : ''}`}>
        <div
          ref={frenteRef}
          tabIndex={-1}
          className={`${cara} cursor-pointer outline-none ${volteada ? 'absolute inset-x-0 top-0' : 'relative'} ${borde}`}
          inert={volteada}
          aria-hidden={volteada}
          onClick={tocar(() => voltear(true))}
        >
          {frente}
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={() => voltear(true)}
              aria-label={`${etiquetaAbrir}: ${titulo}`}
              className="min-h-11 rounded-full border border-accent/60 px-4 text-[15px] font-semibold text-accent"
            >
              {etiquetaAbrir}
            </button>
          </div>
        </div>
        <div
          ref={reversoRef}
          tabIndex={-1}
          className={`${cara} cursor-pointer outline-none [transform:rotateY(180deg)] ${volteada ? 'relative' : 'absolute inset-x-0 top-0'} ${borde}`}
          inert={!volteada}
          aria-hidden={!volteada}
          onClick={tocar(() => voltear(false))}
        >
          {reverso}
          <button type="button" onClick={() => voltear(false)} className="mt-4 min-h-11 w-full rounded-full border border-white/20 px-4 text-[15px] font-semibold">
            Volver
          </button>
        </div>
      </div>
      <span id={id} className="sr-only" />
    </article>
  );
}
