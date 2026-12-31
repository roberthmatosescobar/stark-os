// Tu espacio personal (0.52): lo que es tuyo y no es parte de las tres metas del día. Productividad (ARC y Pomodoro),
// tu semana, tus finanzas y tu perfil. Se abre desde Hoy y desde el ícono de perfil de la cabecera.
// La formación pasó a Aprender y EXPO e ideas a Mostrar.
import { useState, type ReactNode } from 'react';
import { DIA_DESDE, NOCHE_DESDE, guardarPreferencia, preferencia, type PreferenciaTema } from '../lib/tema';
import { Link } from '../lib/router';

const tarjeta = 'block rounded-2xl border border-white/10 bg-surface p-4 hover:border-accent/50';
const destacada = 'block rounded-2xl border border-accent/40 bg-card/70 p-6 hover:border-accent';

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="mt-8">
      <h2 className="mb-2 text-nota font-semibold uppercase tracking-[0.16em] text-muted">{titulo}</h2>
      {children}
    </section>
  );
}

const OPCIONES: { v: PreferenciaTema; t: string }[] = [
  { v: 'auto', t: 'Automático' },
  { v: 'claro', t: 'Claro' },
  { v: 'oscuro', t: 'Oscuro' },
];

/** Diseño 2.0 · luz ambiental: automático (de noche, oscuro), o fijo en claro u oscuro. */
function Apariencia() {
  const [p, setP] = useState<PreferenciaTema>(preferencia);
  return (
    <div className={tarjeta}>
      <div role="radiogroup" aria-label="Tema de STARK OS" className="grid grid-cols-3 gap-2">
        {OPCIONES.map((o) => (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={p === o.v}
            onClick={() => (guardarPreferencia(o.v), setP(o.v))}
            className={`min-h-11 rounded-full text-cuerpo font-medium ${p === o.v ? 'bg-accent text-bg' : 'border border-white/15 text-ink'}`}
          >
            {o.t}
          </button>
        ))}
      </div>
      <p className="mt-2 text-nota text-muted">
        {p === 'auto' ? `Con tu iPhone en modo claro: claro de ${DIA_DESDE}:00 a ${NOCHE_DESDE}:00 y oscuro de noche. Con el modo oscuro, siempre oscuro.` : `Fijo en ${p}.`}
      </p>
    </div>
  );
}

export function Personal() {
  return (
    <>
      <header className="pb-1 pt-6">
        <Link to="/" className="text-cuerpo text-accent">
          ← Hoy
        </Link>
        <h1 className="mt-2 font-display text-cifra font-semibold leading-tight">Tu espacio personal</h1>
        <p className="mt-1 text-muted">Tus pendientes, tu semana, tus finanzas y tu perfil.</p>
      </header>

      <Grupo titulo="Apariencia">
        <Apariencia />
      </Grupo>

      <Grupo titulo="Ritmo diario">
        <Link to="/explorar/ritmo" className={tarjeta}>
          <h3 className="font-display text-sub font-semibold leading-snug">Ritmo diario</h3>
          <p className="mt-1 text-cuerpo text-muted">Tu rutina de mañana, la hora del briefing, tus horarios y la agenda en tu iPhone.</p>
        </Link>
      </Grupo>

      <Grupo titulo="Cuerpo">
        <Link to="/explorar/mark" className={destacada}>
          <p className="text-nota font-semibold uppercase tracking-[0.12em] text-accent">MARK</p>
          <h3 className="mt-1 font-display text-titulo font-semibold leading-snug">Tu entrenamiento</h3>
          <p className="mt-2 text-cuerpo text-muted">Tu rutina en casa o en el gimnasio, la técnica con figura 3D, tus series, récords y racha.</p>
          <p className="mt-4 text-cuerpo font-semibold text-accent">Abrir MARK →</p>
        </Link>
      </Grupo>

      <Grupo titulo="Productividad">
        <Link to="/arc" className={tarjeta}>
          <h3 className="font-display text-sub font-semibold leading-snug">ARC</h3>
          <p className="mt-1 text-cuerpo text-muted">Pendientes, calendario, vencidos y Pomodoro.</p>
        </Link>
        <Link to="/arc?vista=reportes" className={`${tarjeta} mt-2`}>
          <h3 className="text-cuerpo font-medium">Reportes de enfoque</h3>
          <p className="mt-1 text-cuerpo text-muted">Tu tiempo de enfoque por semana y por tema.</p>
        </Link>
      </Grupo>

      <Grupo titulo="Tus logros">
        <Link to="/explorar/bitacora" className={tarjeta}>
          <h3 className="font-display text-sub font-semibold leading-snug">Bitácora de logros</h3>
          <p className="mt-1 text-cuerpo text-muted">Lo que hiciste, por mes y por frente, con fecha y prueba.</p>
        </Link>
        <Link to="/capturar" className={`${tarjeta} mt-2`}>
          <h3 className="text-cuerpo font-medium">Bandeja de captura</h3>
          <p className="mt-1 text-cuerpo text-muted">Lo que anotaste al vuelo o en el cierre, esperando tu confirmación.</p>
        </Link>
        <Link to="/cierre" className={`${tarjeta} mt-2`}>
          <h3 className="text-cuerpo font-medium">Cierra tu día</h3>
          <p className="mt-1 text-cuerpo text-muted">Dos minutos por voz o por escrito: logros de hoy y pendientes de mañana.</p>
        </Link>
      </Grupo>

      <Grupo titulo="Tu semana">
        <Link to="/revision" className={destacada}>
          <p className="text-nota font-semibold uppercase tracking-[0.12em] text-accent">Revisión semanal</p>
          <h3 className="mt-1 font-display text-titulo font-semibold leading-snug">Tu semana en una sola vista</h3>
          <p className="mt-2 text-cuerpo text-muted">Cobros y pendientes de CAENE, tus gastos, tus horas de estudio y lo que hiciste, solo con cifras medidas.</p>
          <p className="mt-4 text-cuerpo font-semibold text-accent">Abrir revisión →</p>
        </Link>
      </Grupo>

      <Grupo titulo="Finanzas">
        <Link to="/reactor" className={destacada}>
          <p className="text-nota font-semibold uppercase tracking-[0.12em] text-accent">REACTOR</p>
          <h3 className="mt-1 font-display text-titulo font-semibold leading-snug">Tus finanzas personales</h3>
          <p className="mt-2 text-cuerpo text-muted">Cuánto puedes gastar hoy sin descuidar lo que vence, en qué se va tu dinero y tus sobres del mes.</p>
          <p className="mt-4 text-cuerpo font-semibold text-accent">Abrir REACTOR →</p>
        </Link>
      </Grupo>

      <Grupo titulo="Cuenta">
        <Link to="/perfil" className={tarjeta}>
          <h3 className="text-cuerpo font-medium">Perfil y configuración</h3>
          <p className="mt-1 text-cuerpo text-muted">Tu sesión, tus intereses y los ajustes de STARK OS.</p>
        </Link>
      </Grupo>
    </>
  );
}
