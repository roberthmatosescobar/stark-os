// EXPO · carrusel de LinkedIn (documento PDF): una diapositiva por página, lista para imprimir o guardar como PDF.
import { useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { Link } from '../lib/router';
import type { EstadoExpo } from '../lib/expo';

type Diapo = { titulo: string; texto: string };

export function ExpoCarrusel() {
  const id = Number(new URLSearchParams(window.location.search).get('id'));
  const [titulo, setTitulo] = useState('');
  const [diapos, setDiapos] = useState<Diapo[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api
      .get<EstadoExpo>('/api/private/expo')
      .then((d) => {
        const p = d.piezas.find((x) => x.id === id);
        if (!p?.carrusel) return setError('Esta pieza aún no tiene carrusel.');
        setTitulo(p.titulo);
        setDiapos(JSON.parse(p.carrusel) as Diapo[]);
      })
      .catch((e) => setError(e instanceof ApiError && e.status === 401 ? 'EXPO es privado: entra con tu passkey.' : 'No se pudo cargar el carrusel.'));
  }, [id]);

  return (
    <>
      <style>{`
        @media print {
          @page { size: 1080px 1350px; margin: 0; }
          body * { visibility: hidden; }
          #carrusel, #carrusel * { visibility: visible; }
          #carrusel { position: absolute; inset: 0; }
          .diapo { width: 1080px !important; height: 1350px !important; border-radius: 0 !important; border: 0 !important; margin: 0 !important; break-after: page; padding: 110px !important; }
          .diapo h2 { font-size: 78px !important; }
          .diapo p.texto { font-size: 44px !important; }
          .diapo .num { font-size: 30px !important; }
        }
      `}</style>
      <header className="pb-2 pt-6 print:hidden">
        <Link to="/explorar/expo?vista=contenido" className="text-[14px] text-accent">
          ← Contenido
        </Link>
        <h1 className="mt-2 font-display text-[26px] font-bold leading-tight">Carrusel</h1>
        {titulo && <p className="mt-1 text-[15px] text-muted">{titulo}</p>}
        {diapos && (
          <>
            <p className="mt-2 text-[14px] text-muted">Toca «Descargar PDF» y elige «Guardar como PDF» (en el iPhone: Compartir → Opciones → PDF). Súbelo a LinkedIn como documento.</p>
            <button type="button" className="mt-3 min-h-11 rounded-full bg-accent px-4 text-[15px] font-semibold text-bg" onClick={() => window.print()}>
              Descargar PDF
            </button>
          </>
        )}
      </header>
      {error && <p className="mt-3 rounded-2xl border border-white/10 bg-surface p-4 text-[15px]">{error}</p>}
      {diapos && (
        <div id="carrusel" className="mt-4 space-y-4">
          {diapos.map((d, i) => (
            <section
              key={i}
              className="diapo relative flex aspect-[4/5] flex-col justify-center overflow-hidden rounded-2xl border border-white/10 bg-bg p-8"
              style={{ printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact', background: 'linear-gradient(160deg, var(--color-surface, #1c1c1e) 0%, var(--color-bg, #111) 70%)' }}
            >
              <div className="absolute left-0 top-0 h-2 w-full bg-accent" />
              <h2 className="font-display text-[28px] font-bold leading-tight text-accent">{d.titulo}</h2>
              <p className="texto mt-4 text-[17px] leading-relaxed text-ink">{d.texto}</p>
              <span className="num absolute bottom-6 right-8 text-[13px] text-muted">
                {i + 1} / {diapos.length}
              </span>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
