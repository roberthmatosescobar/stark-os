import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Link } from '../lib/router';
import { FixtureBadge, PendingModule, SectionTitle } from '../components/PendingModule';
import { IconBriefcase, IconChart, IconChip, IconLayers } from '../components/Icons';

interface PublicFixture {
  item: { id: string; title: string; summary: string; category: string } | null;
}

const categories = [
  { label: 'Negocios', Icon: IconBriefcase, to: '/radar' },
  { label: 'Tecnología', Icon: IconChip, to: '/radar' },
  { label: 'Mercados', Icon: IconChart, to: '/radar' },
  { label: 'CAENE', Icon: IconLayers, to: '/caene' },
];

export function Inicio() {
  const [data, setData] = useState<PublicFixture | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');

  useEffect(() => {
    api
      .get<PublicFixture>('/api/public/fixture')
      .then((d) => {
        setData(d);
        setState('ok');
      })
      .catch(() => setState('error'));
  }, []);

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
        {categories.map(({ label, Icon, to }) => (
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

      <SectionTitle action={<span className="text-[13px] text-muted">Ediciones reales en 0.2</span>}>Edición del día</SectionTitle>

      <article className="glow-border rounded-2xl bg-card/60 p-5" aria-busy={state === 'loading'}>
        {state === 'loading' && <p className="text-muted">Cargando la edición…</p>}
        {state === 'error' && (
          <p className="text-muted">No se pudo cargar la edición. Revisa tu conexión; si estás sin red, se muestra la última guardada cuando exista.</p>
        )}
        {state === 'ok' && data?.item && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
              <FixtureBadge />
              <span>{data.item.category}</span>
            </div>
            <h3 className="mt-3 font-display text-[22px] font-semibold leading-snug">{data.item.title}</h3>
            <p className="mt-2 text-[16px] leading-relaxed text-muted">{data.item.summary}</p>
          </>
        )}
      </article>

      <SectionTitle>Más destacadas</SectionTitle>
      <PendingModule title="Tarjetas reversibles con análisis" version="0.2">
        Frente con titular y resumen; reverso con por qué importa, impacto empresarial y verificación.
      </PendingModule>
    </>
  );
}
