import { useState } from 'react';
import { Link } from '../lib/router';
import { SectionTitle } from '../components/PendingModule';
import { IconBriefcase, IconChart, IconChip, IconLayers } from '../components/Icons';
import { FlipCard } from '../components/FlipCard';
import { Cargando, ErrorCarga, EstadoEdicion, usePublico } from '../components/EstadoEdicion';
import type { RespuestaEdicion } from '../lib/noticias';

const categorias = [
  { label: 'Negocios', Icon: IconBriefcase, to: '/radar?tema=negocios' },
  { label: 'Tecnología', Icon: IconChip, to: '/radar?tema=ia' },
  { label: 'Mercados', Icon: IconChart, to: '/radar?tema=economia' },
  { label: 'CAENE', Icon: IconLayers, to: '/caene' },
];

export function Inicio() {
  // Al tocar el aviso de ntfy se abre /?edicion=ID: se pide esa edición aunque acabe de publicarse.
  const [ruta] = useState(() => {
    const id = new URLSearchParams(window.location.search).get('edicion');
    if (id) window.history.replaceState(null, '', '/');
    return id && /^\d{4}-\d{2}-\d{2}-\d{4}$/.test(id) ? `/api/public/edicion?esperar=${id}` : '/api/public/edicion';
  });
  const { datos, estado, error, reintentar } = usePublico<RespuestaEdicion>(ruta);
  const edicion = datos?.edicion ?? null;

  return (
    <>
      <section className="pt-6">
        <p className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.24em] text-muted">
          <span className="h-4 w-1 rounded-full bg-accent" aria-hidden="true" />
          Inteligencia global
        </p>
        <h1 className="mt-3 font-display text-[40px] font-bold leading-[1.05] tracking-tight">Panorama estratégico</h1>
        <p className="mt-3 max-w-[30ch] text-[17px] leading-snug text-muted">Noticias, análisis y oportunidades que importan.</p>
      </section>

      <nav aria-label="Categorías" className="mt-6 grid grid-cols-4 gap-2.5">
        {categorias.map(({ label, Icon, to }) => (
          <Link
            key={label}
            to={to}
            className="flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-surface/80 text-[13px] font-medium hover:border-accent/50"
          >
            <Icon className="text-accent" width={26} height={26} />
            {label}
          </Link>
        ))}
      </nav>

      <SectionTitle action={<Link to="/radar" className="text-[14px] font-medium text-accent">Ver radar</Link>}>Edición del día</SectionTitle>

      {estado === 'cargando' && <Cargando />}
      {estado === 'error' && <ErrorCarga mensaje={error} reintentar={reintentar} />}
      {estado === 'ok' && !edicion && (
        <p className="rounded-2xl border border-white/10 bg-surface p-5 text-muted">Todavía no hay una edición publicada. Aparecerá aquí en cuanto salga la primera.</p>
      )}
      {estado === 'ok' && edicion && (
        <>
          <EstadoEdicion edicion={edicion} />
          <h2 className="sr-only">Portada</h2>
          <div className="mt-4 space-y-3">
            {datos?.portada?.map((a, i) => <FlipCard key={a.id} articulo={a} grande={i === 0} imagenGrande />)}
          </div>
          <SectionTitle>Más destacadas</SectionTitle>
          <div className="space-y-3">
            {datos?.destacadas?.map((a) => <FlipCard key={a.id} articulo={a} />)}
          </div>
        </>
      )}
    </>
  );
}
