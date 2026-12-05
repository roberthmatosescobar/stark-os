// CAENE · Normativa de IA en Perú: diagrama de fases con fuentes oficiales y novedades detectadas.
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import datos from '../data/normativa-ia.json';

type Estado = 'vigente' | 'en_tramite' | 'pendiente';
const ETIQUETA: Record<Estado, string> = { vigente: 'Vigente', en_tramite: 'En trámite', pendiente: 'Por venir' };
type Novedad = { titulo: string; url: string; medio: string; publicado: string | null; detectado: string };

const fecha = (iso: string) =>
  new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));

function Punto({ estado }: { estado: Estado }) {
  const base = 'relative z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2';
  if (estado === 'vigente')
    return (
      <span className={`${base} border-accent bg-accent text-bg`} aria-hidden="true">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12l5 5L20 7" />
        </svg>
      </span>
    );
  if (estado === 'en_tramite') return <span className={`${base} border-dashed border-accent bg-bg`} aria-hidden="true" />;
  return <span className={`${base} border-white/30 bg-bg`} aria-hidden="true" />;
}

export function NormativaIA() {
  const [novedades, setNovedades] = useState<Novedad[] | null>(null);
  useEffect(() => {
    api
      .get<{ novedades: Novedad[] }>('/api/public/normativa-ia')
      .then((r) => setNovedades(r.novedades))
      .catch(() => setNovedades([]));
  }, []);

  const hoy = new Date().toISOString().slice(0, 10);
  const hitos = datos.plazos.hitos;
  const inicio = Date.parse('2026-01-22');
  const fin = Date.parse(hitos[hitos.length - 1].fecha);
  const avance = Math.min(100, Math.max(0, ((Date.now() - inicio) / (fin - inicio)) * 100));
  const fases = datos.fases as {
    id: string;
    nombre: string;
    periodo: string;
    estado: Estado;
    items: { norma: string; titulo: string; fecha?: string; vigencia?: string; estado: string; resumen: string; fuente: { nombre: string; url: string } }[];
  }[];
  const vigentes = fases.filter((f) => f.estado === 'vigente').length;

  return (
    <section aria-labelledby="normativa-t" className="mt-4">
      <h2 id="normativa-t" className="font-display text-[22px] font-semibold">
        Cómo va el Perú en normativa de IA
      </h2>
      <p className="mt-1 text-[14px] text-muted">
        {vigentes} de {fases.length} fases con normas vigentes · Actualizado el {fecha(datos.actualizado)} · Solo fuentes oficiales
      </p>

      <ol
        aria-label="Fases de la normativa de IA"
        className="relative mt-4 space-y-4 before:absolute before:bottom-3 before:left-[11px] before:top-3 before:w-0.5 before:bg-white/15"
      >
        {fases.map((f) => (
          <li key={f.id} className="relative flex gap-3">
            <Punto estado={f.estado} />
            <div className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-surface p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <h3 className="font-display text-[17px] font-semibold">{f.nombre}</h3>
                <span className="text-[13px] text-muted">
                  {f.periodo} · <span className={f.estado === 'vigente' ? 'text-accent' : ''}>{ETIQUETA[f.estado]}</span>
                </span>
              </div>
              <ul className="mt-2 space-y-3">
                {f.items.map((it) => (
                  <li key={it.norma}>
                    <p className="text-[15px] font-semibold">
                      {it.norma}
                      {it.fecha && <span className="font-normal text-muted"> · {fecha(it.fecha)}</span>}
                    </p>
                    <p className="text-[14px] leading-snug text-muted">{it.titulo}</p>
                    <p className="mt-1 text-[15px] leading-relaxed">{it.resumen}</p>
                    <a
                      href={it.fuente.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex min-h-11 items-center text-[14px] font-medium text-accent underline-offset-2 hover:underline"
                    >
                      Ver en {it.fuente.nombre}
                      <span className="sr-only"> (se abre en otra pestaña)</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ol>

      <section aria-labelledby="plazos-t" className="mt-6 rounded-2xl border border-white/10 bg-surface p-5">
        <h3 id="plazos-t" className="font-display text-[18px] font-semibold">
          Plazos de adecuación de las empresas
        </h3>
        <p className="mt-1 text-[14px] text-muted">{datos.plazos.titulo}</p>
        <div className="mt-4" aria-hidden="true">
          <div className="relative h-2 rounded-full bg-white/10">
            <div className="h-2 rounded-full bg-accent" style={{ width: `${avance}%` }} />
          </div>
        </div>
        <ol className="mt-4 space-y-2.5">
          {hitos.map((h) => {
            const paso = h.fecha <= hoy;
            return (
              <li key={h.fecha} className="flex gap-3">
                <span className={`mt-1 h-3 w-3 shrink-0 rounded-full ${paso ? 'bg-accent' : 'border-2 border-white/30'}`} aria-hidden="true" />
                <p className="text-[15px] leading-snug">
                  <span className="font-semibold">{fecha(h.fecha)}</span> {paso ? '(vencido)' : ''} · {h.sectores}
                </p>
              </li>
            );
          })}
        </ol>
        <p className="mt-3 text-[13px] text-muted">{datos.plazos.nota}</p>
        <a
          href={datos.plazos.fuente.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center text-[14px] font-medium text-accent underline-offset-2 hover:underline"
        >
          Ver en {datos.plazos.fuente.nombre}
        </a>
      </section>

      <section aria-labelledby="para-caene" className="mt-4 rounded-2xl border border-accent/40 p-5">
        <h3 id="para-caene" className="font-display text-[18px] font-semibold">
          Qué significa para CAENE
        </h3>
        <p className="mt-2 text-[15px] leading-relaxed">{datos.paraCaene}</p>
      </section>

      <section aria-labelledby="novedades-t" className="mt-4">
        <h3 id="novedades-t" className="font-display text-[18px] font-semibold">
          Novedades por revisar
        </h3>
        <p className="mt-1 text-[14px] text-muted">
          Lo detecta solo el sistema en El Peruano, gob.pe y la prensa peruana. Se suma al diagrama cuando la norma se confirma en su fuente oficial.
        </p>
        {novedades === null ? (
          <p className="mt-2 text-muted">Cargando…</p>
        ) : novedades.length === 0 ? (
          <p className="mt-2 text-muted">Sin novedades en los últimos cuatro meses.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {novedades.map((n) => (
              <li key={n.url} className="rounded-xl border border-white/10 bg-surface p-3">
                <a href={n.url} target="_blank" rel="noopener noreferrer" className="font-medium leading-snug hover:underline">
                  {n.titulo}
                </a>
                <p className="mt-0.5 text-[13px] text-muted">
                  {n.medio} · detectada el {fecha(n.detectado)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="mt-4 text-[12px] text-muted">{datos.nota}</p>
    </section>
  );
}
