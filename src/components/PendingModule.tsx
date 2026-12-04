import type { ReactNode } from 'react';

/** Estado explícito de un módulo que todavía no está habilitado en esta versión. */
export function PendingModule({ title, version, children }: { title: string; version: string; children?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-surface p-5" aria-label={`${title}, disponible en ${version}`}>
      <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-accent">Disponible en {version}</p>
      <h2 className="mt-2 font-display text-xl font-semibold">{title}</h2>
      {children && <div className="mt-2 text-[15px] leading-relaxed text-muted">{children}</div>}
    </section>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 mt-8 flex items-center justify-between">
      <h2 className="flex items-center gap-3 font-display text-[22px] font-semibold">
        <span className="h-6 w-1 rounded-full bg-accent" aria-hidden="true" />
        {children}
      </h2>
      {action}
    </div>
  );
}

export function FixtureBadge() {
  return (
    <span className="inline-flex items-center rounded-full border border-accent/40 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-accent">
      Fixture de prueba
    </span>
  );
}
