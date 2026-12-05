import { PendingModule } from '../components/PendingModule';

function PageTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <header className="pb-2 pt-6">
      <h1 className="font-display text-[32px] font-bold leading-tight">{title}</h1>
      <p className="mt-1 text-muted">{subtitle}</p>
    </header>
  );
}

const areas = ['Legal', 'Administrativo', 'Financiero', 'Tecnológico'];

export function Caene() {
  return (
    <>
      <PageTitle title="CAENE" subtitle="Análisis y proyectos de nuestro ecosistema." />
      <ul className="mt-4 grid grid-cols-2 gap-3" aria-label="Áreas de CAENE">
        {areas.map((a) => (
          <li key={a} className="rounded-2xl border border-white/10 bg-surface p-4">
            <p className="font-display text-lg font-semibold">{a}</p>
            <p className="mt-1 text-[13px] text-muted">Disponible en 0.6</p>
          </li>
        ))}
      </ul>
      <div className="mt-4">
        <PendingModule title="Vigilancia, oportunidades e informes" version="0.6">
          Lo publicable de CAENE será público; los informes internos requerirán tu passkey.
        </PendingModule>
      </div>
    </>
  );
}

export function NoEncontrado() {
  return <PageTitle title="Página no encontrada" subtitle="Usa la barra inferior para volver." />;
}
