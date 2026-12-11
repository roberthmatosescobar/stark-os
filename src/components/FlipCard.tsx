import { useId, useRef, useState } from 'react';
import { fechaHora, haceCuanto, lugar, nombreCategoria, nombreIdioma, textoEnlace, type Articulo, type Profundo } from '../lib/noticias';
import { useGuardado } from '../lib/guardados';
import { senal } from '../lib/intereses';
import { guardarComoIdea } from '../lib/ideas';
import { Link } from '../lib/router';
import { detener, useVoz } from '../lib/voz';

const etiqueta = 'text-[12px] font-semibold uppercase tracking-[0.12em] text-accent';
const accion =
  'min-h-11 rounded-full border border-white/20 px-2 text-[14px] font-semibold hover:border-accent/60 aria-pressed:border-accent aria-pressed:text-accent disabled:opacity-45';

/** Solo se menciona el plan si la nota lo dice explícitamente (verificado en la ingesta). */
function textoPlanes(p: Profundo): string | null {
  if (!p.planes) return null;
  const partes: string[] = [];
  if (p.planes.chatgpt_plus === 'si') partes.push('disponible con tu ChatGPT Plus');
  if (p.planes.chatgpt_plus === 'no') partes.push('no incluido en ChatGPT Plus');
  if (p.planes.claude_pro === 'si') partes.push('disponible con tu Claude Pro');
  if (p.planes.claude_pro === 'no') partes.push('no incluido en Claude Pro');
  if (!partes.length) return null;
  const t = partes.join('; ');
  return `Según la nota: ${t}.`;
}

function textoBase(base: Profundo['base'], medio: string): string {
  if (base === 'articulo') return `Basado en el artículo de ${medio}. Análisis preparado por IA; «¿Qué debo saber?» es explicación general.`;
  if (base === 'pago') return `Basado en el extracto: el artículo completo de ${medio} es de pago.`;
  return `Basado en el extracto: no se pudo leer el artículo completo de ${medio}.`;
}

function textoParaVoz(a: Articulo): string {
  const p = a.profundo;
  if (!p) return `${a.titulo}. ${a.resumen ?? ''}`;
  return [
    a.titulo,
    p.ampliado,
    p.datos.length ? `Datos clave. ${p.datos.join('. ')}` : '',
    p.porque ? `Por qué importa. ${p.porque}` : '',
    p.saber.length ? `Qué debo saber. ${p.saber.map((c) => `${c.concepto}: ${c.explicacion}`).join('. ')}` : '',
  ]
    .filter(Boolean)
    .join('. ');
}

/**
 * Tarjeta reversible. Frente: titular, categoría, lugar, medio, hora y resumen.
 * Reverso: resumen ampliado, datos clave verificados, por qué importa, qué debo saber; fuente, guardar, escuchar, JARVIS y volver.
 * Solo la cara visible es navegable (la otra queda «inert»). Con «Reducir movimiento» cambia de cara sin giro.
 */
/** Un toque en la tarjeta la voltea, salvo que se toque un enlace, un botón o un campo. */
function tocarParaVoltear(accion: () => void) {
  return (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('a, button, input, textarea, label, select, summary')) return;
    if (window.getSelection()?.toString()) return; // estaba seleccionando texto
    accion();
  };
}

export function FlipCard({ articulo: a, grande = false, imagenGrande = grande }: { articulo: Articulo; grande?: boolean; imagenGrande?: boolean }) {
  const [volteada, setVolteada] = useState(false);
  const [imagenRota, setImagenRota] = useState(false);
  const [aviso, setAviso] = useState('');
  const { guardado, alternar: alternarGuardado, precargar } = useGuardado(a.id);
  const { hablando, alternar: alternarVoz, disponible: vozOk, mensaje: mensajeVoz } = useVoz(a.id);
  const p = a.profundo;
  const onGuardar = async () => {
    if (!guardado) senal(a.id, 'guardar');
    setAviso(await alternarGuardado());
  };
  const onEscuchar = () => {
    if (!hablando) senal(a.id, 'escuchar');
    alternarVoz(textoParaVoz(a));
  };
  const imagen = a.imagen && !imagenRota ? a.imagen : null;
  const id = useId();
  const frenteRef = useRef<HTMLHeadingElement>(null);
  const reversoRef = useRef<HTMLHeadingElement>(null);

  const voltear = (v: boolean) => {
    setVolteada(v);
    setAviso('');
    if (v) {
      void precargar();
      senal(a.id, 'ampliar');
    }
    else if (hablando) detener();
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
        <div
          className={`${cara} cursor-pointer ${volteada ? superpuesta : enFlujo} ${grande ? 'glow-border bg-card/70' : 'border border-white/10 bg-surface/90'}`}
          inert={volteada}
          aria-hidden={volteada}
          onClick={tocarParaVoltear(() => voltear(true))}
        >
          {imagen && imagenGrande && (
            <figure className="-mx-5 -mt-5 mb-4">
              <img
                src={imagen}
                alt=""
                // La foto de la nota principal es lo primero que se ve: se pide de inmediato y con prioridad.
                loading={grande ? 'eager' : 'lazy'}
                fetchPriority={grande ? 'high' : 'auto'}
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
            {imagen && !imagenGrande && (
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

        {/* Reverso: la cara frontal informa; el reverso ayuda a comprender y aprender. */}
        <div
          className={`${cara} cursor-pointer ${volteada ? enFlujo : superpuesta} border border-accent/40 bg-card [transform:rotateY(180deg)]`}
          inert={!volteada}
          aria-hidden={!volteada}
          onClick={tocarParaVoltear(() => voltear(false))}
        >
          <h3 ref={reversoRef} tabIndex={-1} className="font-display text-[18px] font-semibold leading-snug">
            {a.titulo}
          </h3>
          {p ? (
            <div className="mt-3 space-y-4 text-[16px] leading-relaxed">
              {p.ampliado && (
                <section aria-label="Resumen ampliado">
                  <h4 className={etiqueta}>Resumen ampliado</h4>
                  <p className="mt-1 text-ink/95">{p.ampliado}</p>
                </section>
              )}
              {p.datos.length > 0 && (
                <section aria-label="Datos clave">
                  <h4 className={etiqueta}>Datos clave</h4>
                  <ul className="mt-1 space-y-1.5">
                    {p.datos.map((d) => (
                      <li key={d} className="flex gap-2">
                        <span aria-hidden="true" className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                        <span>{d}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {p.porque && (
                <section aria-label="Por qué importa">
                  <h4 className={etiqueta}>¿Por qué importa?</h4>
                  <p className="mt-1">{p.porque}</p>
                </section>
              )}
              {p.saber.length > 0 && (
                <section aria-label="Qué debo saber">
                  <h4 className={`${etiqueta} flex items-center gap-2`}>
                    ¿Qué debo saber?
                    <span className="rounded-full border border-white/15 px-2 py-px text-[10px] font-medium normal-case tracking-normal text-muted">Explicación general</span>
                  </h4>
                  <dl className="mt-1 space-y-2">
                    {p.saber.map((c) => (
                      <div key={c.concepto}>
                        <dt className="font-semibold text-accent">{c.concepto}</dt>
                        <dd>{c.explicacion}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}
              {textoPlanes(p) && <p className="rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-[15px]">{textoPlanes(p)}</p>}
              <p className="text-[13px] text-muted">{textoBase(p.base, a.medio)}</p>
            </div>
          ) : (
            <p className="mt-3 text-[15px] text-muted">Esta nota no tiene análisis ampliado. Las destacadas de cada edición sí lo tienen; la fuente original está a un toque.</p>
          )}

          <p className="mt-4 border-t border-white/10 pt-3 text-[13px] leading-relaxed text-muted">
            {textoEnlace(a)} · {fechaHora(a.publicado)}
            {a.relacionadas.length > 0 && (
              <>
                {' · También lo cubren: '}
                {a.relacionadas.map((r, i) => (
                  <span key={r.url}>
                    {i > 0 && ', '}
                    <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-accent underline decoration-accent/50 underline-offset-4 hover:decoration-accent">
                      {r.medio}
                    </a>
                  </span>
                ))}
              </>
            )}
          </p>

          <div className="mt-4 space-y-2">
            <a
              href={a.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => senal(a.id, 'fuente')}
              className="flex min-h-11 items-center justify-center rounded-full bg-accent px-4 text-[15px] font-semibold text-bg">
              Fuente original · {a.medio}
              <span className="sr-only"> (se abre en otra pestaña)</span>
            </a>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={onGuardar} aria-pressed={guardado} className={accion}>
                {guardado ? 'Guardada' : 'Guardar'}
              </button>
              <button type="button" onClick={onEscuchar} disabled={!vozOk} aria-pressed={hablando} className={accion}>
                {hablando ? 'Detener' : 'Escuchar'}
              </button>
              <Link to={`/jarvis?articulo=${a.id}`} onClick={() => senal(a.id, 'jarvis')} aria-label={`Profundizar con JARVIS: ${a.titulo}`} className={`${accion} inline-flex items-center justify-center`}>
                JARVIS
              </Link>
              <button type="button" onClick={async () => setAviso(await guardarComoIdea('articulo', a.id))} aria-label={`Llevar a Mis ideas: ${a.titulo}`} className={accion}>
                Idea
              </button>
            </div>
            <p role="status" aria-live="polite" className="min-h-4 text-center text-[13px] text-accent">
              {mensajeVoz || aviso}
            </p>
            <button type="button" onClick={() => voltear(false)} className="min-h-11 w-full rounded-full border border-white/20 px-4 text-[15px] font-semibold">
              Volver
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
