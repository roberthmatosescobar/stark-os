function PageTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <header className="pb-2 pt-6">
      <h1 className="font-display text-[32px] font-bold leading-tight">{title}</h1>
      <p className="mt-1 text-muted">{subtitle}</p>
    </header>
  );
}

export function NoEncontrado() {
  return <PageTitle title="Página no encontrada" subtitle="Usa la barra inferior para volver." />;
}
