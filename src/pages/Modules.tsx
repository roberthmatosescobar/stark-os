import { JarvisEmblem } from '../components/Brand';
import { PendingModule } from '../components/PendingModule';

function PageTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <header className="pb-2 pt-6">
      <h1 className="font-display text-[32px] font-bold leading-tight">{title}</h1>
      <p className="mt-1 text-muted">{subtitle}</p>
    </header>
  );
}

export function Radar() {
  return (
    <>
      <PageTitle title="Radar global" subtitle="Tendencias, riesgos y movimientos clave." />
      <div className="mt-4 space-y-3">
        <PendingModule title="Radar mundial y filtros por región" version="0.2">
          Perú, Latinoamérica y el mundo, con fuentes verificables y traducción al español.
        </PendingModule>
      </div>
    </>
  );
}

export function Jarvis() {
  return (
    <>
      <section className="flex flex-col items-center pb-4 pt-10 text-center">
        <div className="grid h-36 w-36 place-items-center rounded-full glow-border bg-bg">
          <JarvisEmblem size={96} />
        </div>
        <h1 className="mt-6 font-display text-[34px] font-bold tracking-[0.2em]">JARVIS</h1>
        <p className="mt-1 text-muted">Mi asistente IA</p>
      </section>
      <PendingModule title="Asistente, memoria, análisis y voz" version="0.5">
        Respuestas que citan el corpus de STARK OS, motor esencial sin costo y consultas preparadas para ChatGPT y Claude.
      </PendingModule>
    </>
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

const explore = ['Catálogo de IA', 'Academia IA', 'Biblioteca y recursos', 'Skills & Prompts'];

export function Explorar() {
  return (
    <>
      <PageTitle title="Explorar" subtitle="Catálogo, Academia, recursos y Skills & Prompts." />
      <ul className="mt-4 space-y-3" aria-label="Secciones de Explorar">
        {explore.map((e) => (
          <li key={e} className="flex items-center justify-between rounded-2xl border border-white/10 bg-surface p-4">
            <span className="font-medium">{e}</span>
            <span className="text-[13px] text-muted">Disponible en 0.4</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function NoEncontrado() {
  return <PageTitle title="Página no encontrada" subtitle="Usa la barra inferior para volver." />;
}
