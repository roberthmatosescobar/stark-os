// Tu espacio personal (0.52): lo que es tuyo y no es parte de las tres metas del día. Productividad (ARC y Pomodoro),
// tu semana, tus finanzas y tu perfil. Se abre desde Hoy y desde el ícono de perfil de la cabecera.
// La formación pasó a Aprender y EXPO e ideas a Mostrar.
import type { ReactNode } from 'react';
import { Link } from '../lib/router';

const tarjeta = 'block rounded-2xl border border-white/10 bg-surface p-4 hover:border-accent/50';
const destacada = 'block rounded-2xl border border-accent/40 bg-card/70 p-5 hover:border-accent';

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="mt-7">
      <h2 className="mb-2.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-muted">{titulo}</h2>
      {children}
    </section>
  );
}

export function Personal() {
  return (
    <>
      <header className="pb-1 pt-6">
        <Link to="/" className="text-[14px] text-accent">
          ← Hoy
        </Link>
        <h1 className="mt-2 font-display text-[34px] font-semibold leading-tight">Tu espacio personal</h1>
        <p className="mt-1 text-muted">Tus pendientes, tu semana, tus finanzas y tu perfil.</p>
      </header>

      <Grupo titulo="Ritmo diario">
        <Link to="/explorar/ritmo" className={tarjeta}>
          <h3 className="font-display text-[20px] font-semibold leading-snug">Ritmo diario</h3>
          <p className="mt-1 text-[14px] text-muted">Tu rutina de mañana, la hora del briefing, tus horarios y la agenda en tu iPhone.</p>
        </Link>
      </Grupo>

      <Grupo titulo="Cuerpo">
        <Link to="/explorar/mark" className={destacada}>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">MARK</p>
          <h3 className="mt-1 font-display text-[22px] font-semibold leading-snug">Tu entrenamiento</h3>
          <p className="mt-2 text-[15px] text-muted">Tu rutina en casa o en el gimnasio, la técnica con figura 3D, tus series, récords y racha.</p>
          <p className="mt-3 text-[15px] font-semibold text-accent">Abrir MARK →</p>
        </Link>
      </Grupo>

      <Grupo titulo="Productividad">
        <Link to="/arc" className={tarjeta}>
          <h3 className="font-display text-[20px] font-semibold leading-snug">ARC</h3>
          <p className="mt-1 text-[14px] text-muted">Pendientes, calendario, vencidos y Pomodoro.</p>
        </Link>
        <Link to="/arc?vista=reportes" className={`${tarjeta} mt-2.5`}>
          <h3 className="text-[16px] font-medium">Reportes de enfoque</h3>
          <p className="mt-0.5 text-[14px] text-muted">Tu tiempo de enfoque por semana y por tema.</p>
        </Link>
      </Grupo>

      <Grupo titulo="Tus logros">
        <Link to="/explorar/bitacora" className={tarjeta}>
          <h3 className="font-display text-[20px] font-semibold leading-snug">Bitácora de logros</h3>
          <p className="mt-1 text-[14px] text-muted">Lo que hiciste, por mes y por frente, con fecha y prueba.</p>
        </Link>
        <Link to="/capturar" className={`${tarjeta} mt-2.5`}>
          <h3 className="text-[16px] font-medium">Bandeja de captura</h3>
          <p className="mt-0.5 text-[14px] text-muted">Lo que anotaste al vuelo o en el cierre, esperando tu confirmación.</p>
        </Link>
        <Link to="/cierre" className={`${tarjeta} mt-2.5`}>
          <h3 className="text-[16px] font-medium">Cierra tu día</h3>
          <p className="mt-0.5 text-[14px] text-muted">Dos minutos por voz o por escrito: logros de hoy y pendientes de mañana.</p>
        </Link>
      </Grupo>

      <Grupo titulo="Tu semana">
        <Link to="/revision" className={destacada}>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Revisión semanal</p>
          <h3 className="mt-1 font-display text-[22px] font-semibold leading-snug">Tu semana en una sola vista</h3>
          <p className="mt-2 text-[15px] text-muted">Cobros y pendientes de CAENE, tus gastos, tus horas de estudio y lo que hiciste, solo con cifras medidas.</p>
          <p className="mt-3 text-[15px] font-semibold text-accent">Abrir revisión →</p>
        </Link>
      </Grupo>

      <Grupo titulo="Finanzas">
        <Link to="/reactor" className={destacada}>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">REACTOR</p>
          <h3 className="mt-1 font-display text-[22px] font-semibold leading-snug">Tus finanzas personales</h3>
          <p className="mt-2 text-[15px] text-muted">Cuánto puedes gastar hoy sin descuidar lo que vence, en qué se va tu dinero y tus sobres del mes.</p>
          <p className="mt-3 text-[15px] font-semibold text-accent">Abrir REACTOR →</p>
        </Link>
      </Grupo>

      <Grupo titulo="Cuenta">
        <Link to="/perfil" className={tarjeta}>
          <h3 className="text-[16px] font-medium">Perfil y configuración</h3>
          <p className="mt-0.5 text-[14px] text-muted">Tu sesión, tus intereses y los ajustes de STARK OS.</p>
        </Link>
      </Grupo>
    </>
  );
}
