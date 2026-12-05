import { useId, useRef, useState } from 'react';
import { fechaHora, haceCuanto, lugar, nombreCategoria, nombreIdioma, nombreTema, textoEnlace, type Articulo } from '../lib/noticias';

/**
 * Tarjeta reversible. Frente: titular, categoría, lugar, medio, hora y resumen.
 * Reverso: verificación, temas, otras coberturas y enlace a la fuente.
 * Solo la cara visible es navegable (la otra queda «inert»). Con «Reducir movimiento» cambia de cara sin giro.
 */
export function FlipCard({ articulo: a, grande = false }: { articulo: Articulo; grande?: boolean }) {
  const [volteada, setVolteada] = useState(false);
  const [imagenRota, setImagenRota] = useState(false);
  const imagen = a.imagen && !imagenRota ? a.imagen : null;
  const id = useId();
  const frenteRef = useRef<HTMLHeadingElement>(null);
  const reversoRef = useRef<HTMLHeadingElement>(null);

  const voltear = (v: boolean) => {
    setVolteada(v);
    // El foco pasa al titular de la cara que queda visible.
    requestAnimationFrame(() => (v ? reversoRef : frenteRef).current?.focus());
  };

  const enOtroIdioma = a.idioma !== 'es' && !a.traducida;
  // La cara visible ocupa el flujo (y define la altura); la oculta queda superpuesta sin estirar la tarjeta.
  const cara = 'flex flex-col rounded-2xl p-5 [backface-visibility:hidden] [-webkit-backface-visibility:hidden]';
  const enFlujo = 'relative';
  const superpuesta = 'absolute inset-x-0 top-0';

  return (
    <article aria-labelledby={`${id}-t`} className="flip [perspective:1400px]" data-volteada={volteada || undefined}>
      <div className={`relative transition-transform duration-500 [transform-style:preserve-3d] ${volteada ? '[transform:rotateY(180deg)]' : ''}`}>
        {/* Frente */}
        <div className={`${cara} ${volteada ? superpuesta : enFlujo} ${grande ? 'glow-border bg-card/70' : 'border border-white/10 bg-surface/90'}`} inert={volteada} aria-hidden={volteada}>
          {imagen && grande && (
            <figure className="-mx-5 -mt-5 mb-4">
              <img
                src={imagen}
                alt=""
                loading="lazy"
                decoding="async"
                onError={() => setImagenRota(true)}
                className="aspect-[16/9] w-full rounded-t-2xl bg-bg object-cover"
              />
              <figcaption className="px-5 pt-1.5 text-right text-[11px] text-muted">Imagen: {a.medio}</figcaption>
            </figure>
          )}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">
            <span>{nombreCategoria(a.fuente.categoria)}</span>
            <span aria-hidden="true" className="text-muted">·</span>
            <span className="text-muted">{lugar(a)}</span>
          </div>
          <div className="mt-2 flex items-start gap-3">
            <h3 id={`${id}-t`} ref={frenteRef} tabIndex={-1} className={`min-w-0 flex-1 font-display font-semibold leading-snug ${grande ? 'text-[23px]' : 'text-[19px]'}`}>
              {a.titulo}
            </h3>
            {imagen && !grande && (
              <img
                src={imagen}
                alt=""
                loading="lazy"
                decoding="async"
                onError={() => setImagenRota(true)}
                className="h-[84px] w-[84px] shrink-0 rounded-xl bg-bg object-cover"
              />
            )}
          </div>
          <p className="mt-2 text-[14px] text-muted">
            {a.medio} · <time dateTime={a.publicado ?? undefined}>{haceCuanto(a.publicado)}</time>
            {enOtroIdioma && <span className="ml-2 rounded-full border border-white/15 px-2 py-0.5 text-[12px]">En {nombreIdioma(a.idioma)}</span>}
          </p>
          {a.resumen && <p className={`mt-3 text-[16px] leading-relaxed text-ink/90 ${grande ? 'line-clamp-5' : 'line-clamp-3'}`}>{a.resumen}</p>}
          <div className="mt-4 flex items-center justify-between gap-3">
            <a
              href={a.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center text-[15px] font-medium text-accent underline-offset-4 hover:underline"
            >
              Abrir en {a.medio}
              <span className="sr-only"> (se abre en otra pestaña)</span>
            </a>
            <button
              type="button"
              onClick={() => voltear(true)}
              aria-label={`Ampliar: ${a.titulo}`}
              className="min-h-11 rounded-full border border-accent/60 px-4 text-[15px] font-semibold text-accent hover:bg-accent/10"
            >
              Ampliar
            </button>
          </div>
        </div>

        {/* Reverso */}
        <div
          className={`${cara} ${volteada ? enFlujo : superpuesta} border border-accent/40 bg-card [transform:rotateY(180deg)]`}
          inert={!volteada}
          aria-hidden={!volteada}
        >
          <h3 ref={reversoRef} tabIndex={-1} className="font-display text-[17px] font-semibold leading-snug">
            {a.titulo}
          </h3>
          {a.tituloOriginal && <p className="mt-1 text-[14px] italic text-muted">Original: {a.tituloOriginal}</p>}

          <dl className="mt-4 space-y-3 text-[15px]">
            <div>
              <dt className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Verificación</dt>
              <dd className="mt-0.5">{textoEnlace(a)}. Fuente: {a.fuente.nombre}.</dd>
            </div>
            <div>
              <dt className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Publicado</dt>
              <dd className="mt-0.5">{fechaHora(a.publicado)} (hora de Lima)</dd>
            </div>
            {a.temas.length > 0 && (
              <div>
                <dt className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Temas</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {a.temas.map((t) => (
                    <span key={t} className="rounded-full bg-white/8 px-2.5 py-0.5 text-[13px]">
                      {nombreTema(t)}
                    </span>
                  ))}
                </dd>
              </div>
            )}
            {a.relacionadas.length > 0 && (
              <div>
                <dt className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">También lo cubren</dt>
                <dd className="mt-1">
                  <ul className="space-y-1.5">
                    {a.relacionadas.map((r) => (
                      <li key={r.url}>
                        <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-accent underline-offset-4 hover:underline">
                          {r.medio}
                        </a>
                        <span className="text-muted"> · {r.titulo}</span>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            )}
            <div>
              <dt className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Por qué importa</dt>
              <dd className="mt-0.5 text-muted">
                {a.resumenGenerado
                  ? 'Resumen preparado por IA a partir del titular y el extracto del medio.'
                  : 'El análisis de impacto llegará con JARVIS. Mientras tanto, la fuente original está a un toque.'}
              </dd>
            </div>
          </dl>

          <div className="flex items-center justify-between gap-3 pt-5">
            <a href={a.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-full bg-accent px-4 text-[15px] font-semibold text-bg">
              Leer en {a.medio}
              <span className="sr-only"> (se abre en otra pestaña)</span>
            </a>
            <button type="button" onClick={() => voltear(false)} className="min-h-11 rounded-full border border-white/20 px-4 text-[15px] font-semibold">
              Volver
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
