// «Qué tienes que hacer»: la consigna del ejercicio, tomada de la clase, encima del laboratorio.
import { useEffect, useState, type ReactNode } from 'react';
import { consignaDe, type Consigna } from '../lib/consigna';
import { executiveApi } from '../lib/executive';

/** Negritas, cursivas y enlaces como texto; nada de HTML. */
export function enLinea(t: string): ReactNode[] {
  const partes = t.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return partes.map((p, i) =>
    /^\*\*[^*]+\*\*$/.test(p) ? <strong key={i} className="font-semibold text-ink">{p.slice(2, -2)}</strong> : /^\*[^*]+\*$/.test(p) ? <em key={i}>{p.slice(1, -1)}</em> : p,
  );
}

export function TarjetaConsigna({ consigna, origen }: { consigna: Consigna; origen?: string }) {
  const [abierta, setAbierta] = useState(true);
  return (
    <section aria-label="Qué tienes que hacer" className="mt-3 rounded-2xl border border-accent/40 bg-accent/10 p-4">
      <button type="button" onClick={() => setAbierta(!abierta)} aria-expanded={abierta} className="flex w-full items-start justify-between gap-3 text-left">
        <span className="min-w-0">
          <span className="block text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Qué tienes que hacer</span>
          <span className="mt-0.5 block font-display text-[18px] font-semibold leading-snug">{consigna.titulo}</span>
          {(consigna.duracion || origen) && <span className="mt-0.5 block text-[13px] text-muted">{[origen, consigna.duracion].filter(Boolean).join(' · ')}</span>}
        </span>
        <span aria-hidden="true" className="mt-1 text-accent">{abierta ? '▴' : '▾'}</span>
      </button>
      {abierta && (
        <div className="mt-3 space-y-2.5 text-[15px] leading-relaxed text-ink/90">
          {consigna.bloques.map((b, i) =>
            b.tipo === 'parrafo' ? (
              <p key={i}>{enLinea(b.texto)}</p>
            ) : b.tipo === 'cita' ? (
              <blockquote key={i} className="rounded-xl border-l-2 border-accent bg-surface/70 px-3 py-2 text-[14px]">
                {enLinea(b.texto)}
              </blockquote>
            ) : b.tipo === 'tabla' ? (
              <div key={i} className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <tbody>
                    {b.filas.map((f, j) => (
                      <tr key={j} className={j === 0 ? 'font-semibold' : 'border-t border-white/10'}>
                        {f.map((c, k) => (
                          <td key={k} className="px-1.5 py-1 align-top">
                            {enLinea(c)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : b.tipo === 'numerada' ? (
              <ol key={i} className="list-decimal space-y-1 pl-5">
                {b.items.map((x, j) => (
                  <li key={j}>{enLinea(x)}</li>
                ))}
              </ol>
            ) : (
              <ul key={i} className="list-disc space-y-1 pl-5">
                {b.items.map((x, j) => (
                  <li key={j}>{enLinea(x)}</li>
                ))}
              </ul>
            ),
          )}
        </div>
      )}
    </section>
  );
}

/** Busca la consigna en la clase (sincronizada desde el repositorio privado). Si no la encuentra, no muestra nada. */
export function ConsignaEjercicio({ clase, ejercicio, marcador }: { clase: string; ejercicio: string; marcador: 'Grabar' | 'Practicar' }) {
  const [consigna, setConsigna] = useState<Consigna | null | 'cargando'>('cargando');
  useEffect(() => {
    let vivo = true;
    setConsigna('cargando');
    executiveApi
      .clase(clase)
      .then((r) => vivo && setConsigna(consignaDe(r.clase.markdown, marcador, ejercicio)))
      .catch(() => vivo && setConsigna(null));
    return () => {
      vivo = false;
    };
  }, [clase, ejercicio, marcador]);
  if (consigna === 'cargando') return <p className="mt-3 text-[13px] text-muted" role="status">Cargando la consigna…</p>;
  if (!consigna) return null;
  return <TarjetaConsigna consigna={consigna} origen={`De ${clase}`} />;
}
