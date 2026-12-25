// Kit de la clase (frases, verbos, consejo, «úsalo hoy», errores típicos) e inmersión de la clase.
import { useState } from 'react';
import { inglesApi, uid, useHablar, usePrecargarAudio, type Leccion } from '../lib/ingles';
import { PalabrasTocables } from './HablaIngles';

const caja = 'mt-3 rounded-2xl border border-white/10 bg-card/70 p-4';
const etiqueta = 'text-[12px] font-semibold uppercase tracking-[0.12em] text-muted';

/** Botón compacto: un toque escucha la frase (diálogos con su voz por personaje). */
export function EscucharMini({ id, texto }: { id: string; texto: string }) {
  const h = useHablar(id);
  return (
    <button
      type="button"
      onClick={() => h.hablar(texto, 1)}
      aria-label={`Escuchar «${texto}»`}
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border text-[15px] ${h.hablando ? 'border-accent text-accent' : 'border-white/15'}`}
    >
      {h.cargando ? '…' : h.hablando ? '■' : '▶'}
    </button>
  );
}

export function KitClase({ l, abierto = true }: { l: Leccion; abierto?: boolean }) {
  usePrecargarAudio(l.tarjetas.map((t) => t.en[0]));
  if (!l.kit && !l.errores_tipicos?.length && !l.tips?.length && !l.datos?.length) return null;
  return (
    <details open={abierto} aria-label="Kit de la clase" className={`${caja} group`} data-testid="ingles-kit">
      <summary className="cursor-pointer list-none">
        <span className="flex items-baseline justify-between gap-2">
          <span className="font-display text-[20px] font-semibold">Kit de la clase</span>
          <span className="text-[13px] text-accent group-open:hidden">Ver ▾</span>
          <span className="hidden text-[13px] text-muted group-open:inline">Ocultar ▴</span>
        </span>
        <span className="mt-0.5 block text-[14px] text-muted">
          {l.tarjetas.length} frases{l.kit ? ` · ${l.kit.verbos.length} verbos · consejo y reto del día` : ''}. Al terminar la clase, las frases entran a tus repasos.
        </span>
      </summary>

      <p className={`${etiqueta} mt-4`}>Frases clave</p>
      <ul className="mt-1 divide-y divide-white/5">
        {l.tarjetas.map((t) => (
          <li key={t.id} className="flex items-center gap-3 py-2">
            <EscucharMini id={`kit-${t.id}`} texto={t.en[0]} />
            <span className="min-w-0">
              <span className="block text-[16px] font-medium" lang="en-GB">
                <PalabrasTocables texto={t.en[0]} />
              </span>
              <span className="block text-[13px] text-muted">
                {t.es}
                {t.us && <span className="ml-1 rounded bg-white/10 px-1.5 text-[12px]">en EE. UU.: {t.us}</span>}
              </span>
            </span>
          </li>
        ))}
      </ul>

      {l.kit && l.kit.verbos.length > 0 && (
        <>
          <p className={`${etiqueta} mt-4`}>Verbos del día</p>
          <ul className="mt-1 space-y-3">
            {l.kit.verbos.map((v) => (
              <li key={v.verbo} className="rounded-xl border border-white/10 p-3">
                <p className="text-[16px]">
                  <span className="font-semibold" lang="en-GB">
                    {v.verbo}
                  </span>{' '}
                  <span className="text-muted">· {v.es}</span>
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5" lang="en-GB">
                  {v.formas.map((f) => (
                    <span key={f} className="rounded-full bg-accent/15 px-2.5 py-0.5 text-[14px] text-accent">
                      {f}
                    </span>
                  ))}
                </div>
                <p className="mt-1.5 text-[15px] italic" lang="en-GB">
                  <PalabrasTocables texto={v.ejemplo} />
                </p>
              </li>
            ))}
          </ul>
        </>
      )}

      {l.kit && (
        <div className="mt-4 grid gap-2">
          <div className="rounded-xl bg-accent/10 p-3">
            <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Consejo del día</p>
            <p className="mt-1 text-[15px]">{l.kit.consejo}</p>
          </div>
          <div className="rounded-xl bg-emerald-400/10 p-3">
            <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-emerald-300">Úsalo hoy</p>
            <p className="mt-1 text-[15px]">{l.kit.usalo_hoy}</p>
          </div>
        </div>
      )}

      {[...(l.tips ?? []).map((t) => ({ ...t, clase: 'tip' as const })), ...(l.datos ?? []).map((t) => ({ ...t, clase: 'dato' as const }))].map((t, i) => (
        <div key={i} className={`mt-2 rounded-xl p-3 ${t.clase === 'tip' ? 'bg-amber-400/10' : 'bg-teal-400/10'}`}>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em]">{t.clase === 'tip' ? '💡 Tip' : '📊 Dato'}</p>
          <p className="mt-1 text-[15px]">{t.texto}</p>
          {t.fuente && (
            <p className="mt-1 text-[12px] text-muted">
              Fuente:{' '}
              {t.url && /^https:\/\//.test(t.url) ? (
                <a href={t.url} target="_blank" rel="noopener noreferrer" className="text-accent underline">
                  {t.fuente}
                </a>
              ) : (
                t.fuente
              )}
            </p>
          )}
        </div>
      ))}

      {!!l.errores_tipicos?.length && (
        <>
          <p className={`${etiqueta} mt-4`}>Errores típicos de hispanohablantes</p>
          <ul className="mt-1 space-y-2">
            {l.errores_tipicos.map((e) => (
              <li key={e.mal} className="rounded-xl border border-white/10 p-3 text-[15px]">
                <p lang="en-GB">
                  <span className="text-red-300 line-through">✗ {e.mal}</span>
                </p>
                <p lang="en-GB" className="text-emerald-300">
                  ✓ {e.bien}
                </p>
                <p className="mt-0.5 text-[14px] text-muted">{e.por_que}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}

const ICONO = { video: '🎬', audio: '🎧', lectura: '📖', cancion: '🎵' } as const;
const TIPO = { video: 'Video', audio: 'Audio', lectura: 'Lectura', cancion: 'Canción' } as const;

export function InmersionClase({ l, onAnotado }: { l: Leccion; onAnotado?: () => void }) {
  const [anotados, setAnotados] = useState<Record<string, 'ok' | 'error'>>({});
  if (!l.inmersion?.length) return null;
  return (
    <section aria-label="Inmersión de la clase" className={caja} data-testid="ingles-inmersion">
      <h2 className="font-display text-[20px] font-semibold">Inmersión de la clase</h2>
      <p className="mt-0.5 text-[14px] text-muted">Material gratuito con hablantes reales, elegido para este tema y tu nivel. Cuenta para tus 7 h semanales.</p>
      <ul className="mt-2 space-y-3">
        {l.inmersion.map((r) => (
          <li key={r.url} className="rounded-xl border border-white/10 p-3">
            <p className="text-[13px] text-muted">
              {ICONO[r.tipo]} {TIPO[r.tipo]} · {r.fuente} · {r.minutos} min
            </p>
            <p className="mt-0.5 text-[16px] font-semibold" lang="en-GB">
              {r.titulo}
            </p>
            <p className="mt-1 text-[15px]">
              <span className="font-semibold">Tu tarea:</span> {r.tarea}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <a href={r.url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center rounded-full border border-accent/50 px-4 text-[15px] text-accent">
                Abrir ↗
              </a>
              <button
                type="button"
                disabled={anotados[r.url] === 'ok'}
                onClick={() =>
                  inglesApi
                    .inmersion({ cliente_id: uid(), minutos: r.minutos, tipo: r.tipo === 'lectura' ? 'leer' : r.tipo === 'video' ? 'ver' : 'escuchar', detalle: `${l.id} · ${r.titulo}` })
                    .then(() => (setAnotados((x) => ({ ...x, [r.url]: 'ok' })), onAnotado?.()))
                    .catch(() => setAnotados((x) => ({ ...x, [r.url]: 'error' })))
                }
                className="min-h-11 rounded-full border border-white/15 px-4 text-[15px] disabled:opacity-60"
              >
                {anotados[r.url] === 'ok' ? '✓ Anotado' : `Anotar ${r.minutos} min`}
              </button>
            </div>
            {anotados[r.url] === 'error' && <p className="mt-1 text-[13px] text-red-300">No se pudo anotar. Inténtalo otra vez.</p>}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[12px] text-muted">Las letras de canciones se leen en su sitio oficial: no se copian aquí.</p>
    </section>
  );
}
