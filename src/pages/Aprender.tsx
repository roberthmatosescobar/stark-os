// Aprender (0.52): la meta 1 del día. Reúne la formación (academias, laboratorios y repaso), la información (radar,
// casos del mundo, seguimientos) y la biblioteca (Chronos, que ya incluye la Biblioteca semanal, y el catálogo).
// Hasta English IV (junio de 2027) el inglés va primero: es la prioridad absoluta.
import type { ReactNode } from 'react';
import { Link } from '../lib/router';

const tarjeta = 'block rounded-2xl border border-white/10 bg-surface p-4 hover:border-accent/50';
const destacada = 'block rounded-2xl border border-accent/40 bg-card/70 p-5 hover:border-accent';
const sub = `${tarjeta} ml-4 mt-2 border-l-2 border-l-accent/50`;

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="mt-7">
      <h2 className="mb-2.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-muted">{titulo}</h2>
      {children}
    </section>
  );
}

export function Aprender() {
  return (
    <>
      <header className="pb-1 pt-6">
        <h1 className="font-display text-[36px] font-semibold leading-tight">Aprender</h1>
        <p className="mt-1 text-muted">Tu meta 1 del día: formarte con estructura y estar informado.</p>
      </header>

      <Grupo titulo="Prioridad: inglés hacia English IV">
        <Link to="/explorar/ingles" className={destacada}>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Stark English Academy</p>
          <h3 className="mt-1 font-display text-[22px] font-semibold leading-snug">Del English I al C2</h3>
          <p className="mt-2 text-[15px] text-muted">
            Clases diarias en tres bloques, repasos espaciados, tus errores hasta resolverlos y JARVIS corrigiendo lo que escribes y lo que dices.
          </p>
          <p className="mt-3 text-[15px] font-semibold text-accent">Ir a la clase →</p>
        </Link>
        <Link to="/explorar/ingles/laboratorio" className={sub}>
          <h3 className="text-[16px] font-medium">🎧 Laboratorio de inglés</h3>
          <p className="mt-0.5 text-[14px] text-muted">Habla en inglés, escúchate y deja que JARVIS te corrija.</p>
        </Link>
      </Grupo>

      <Grupo titulo="Dirección del trimestre">
        <Link to="/aprender/consejo" className={tarjeta}>
          <h3 className="font-display text-[20px] font-semibold leading-snug">🧭 OKR y Consejo de mentores</h3>
          <p className="mt-1 text-[14px] text-muted">Tus metas del trimestre con números, y siete mentores virtuales para pensarlas.</p>
        </Link>
      </Grupo>

      <Grupo titulo="Repaso">
        <Link to="/explorar/repaso" className={`${tarjeta} border-violet-400/40`}>
          <h3 className="font-display text-[20px] font-semibold leading-snug">🗂️ Repaso diario</h3>
          <p className="mt-1 text-[14px] text-muted">Executive, IA e inglés en una sola cola, más las tarjetas de tus libros.</p>
        </Link>
      </Grupo>

      <Grupo titulo="Academias">
        <Link to="/explorar/ia" className={destacada}>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">STARK Academy · Programa 2027</p>
          <h3 className="mt-1 font-display text-[22px] font-semibold leading-snug">Líder en estrategia y transformación con IA</h3>
          <p className="mt-2 text-[15px] text-muted">
            Aprende cómo funciona la IA, dónde aporta valor y dónde no, y cómo liderar su adopción en CAENE con evidencia, gobernanza y números.
          </p>
          <p className="mt-3 text-[15px] font-semibold text-accent">Ir al Aula →</p>
        </Link>
        <Link to="/explorar/ia/laboratorio" className={sub}>
          <h3 className="text-[16px] font-medium">🧪 Laboratorio de IA</h3>
          <p className="mt-0.5 text-[14px] text-muted">Prompts, respuestas de cada modelo y tu evaluación con rúbrica.</p>
        </Link>

        <Link to="/explorar/executive" className={`${tarjeta} mt-5 p-5`}>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">STARK Executive Academy</p>
          <h3 className="mt-1 font-display text-[22px] font-semibold leading-snug">Comunicación, voz y negociación del fundador</h3>
          <p className="mt-2 text-[15px] text-muted">
            Entrena tu voz, tu presencia y tu forma de argumentar, vender y negociar como cofundador y accionista, con casos reales de CAENE.
          </p>
          <p className="mt-3 text-[15px] font-semibold text-accent">Ir al Aula →</p>
        </Link>
        <Link to="/explorar/executive/laboratorio" className={sub}>
          <h3 className="text-[16px] font-medium">🎙️ Laboratorio de voz</h3>
          <p className="mt-0.5 text-[14px] text-muted">Graba, mide tu velocidad y tus pausas, y compara con tu línea base.</p>
        </Link>
      </Grupo>

      <Grupo titulo="Información">
        <Link to="/inteligencia" className={destacada}>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Radar</p>
          <h3 className="mt-1 font-display text-[22px] font-semibold leading-snug">IA, negocios y mercados</h3>
          <p className="mt-2 text-[15px] text-muted">La edición del día, el radar global, tus búsquedas y lo que guardaste. Es la fuente de «La señal de la semana».</p>
          <p className="mt-3 text-[15px] font-semibold text-accent">Abrir el radar →</p>
        </Link>
        <div className="mt-2.5 grid grid-cols-2 gap-2.5">
          <Link to="/explorar/casos" className={tarjeta}>
            <h3 className="text-[16px] font-medium">Casos del mundo</h3>
            <p className="mt-0.5 text-[14px] text-muted">Resultados reales con IA, con la cifra de la fuente.</p>
          </Link>
          <Link to="/seguimientos" className={tarjeta}>
            <h3 className="text-[16px] font-medium">Seguimientos</h3>
            <p className="mt-0.5 text-[14px] text-muted">Temas que vigilas.</p>
          </Link>
          <Link to="/guardados" className={tarjeta}>
            <h3 className="text-[16px] font-medium">Guardados</h3>
            <p className="mt-0.5 text-[14px] text-muted">Para leer luego.</p>
          </Link>
          <Link to="/buscar" className={tarjeta}>
            <h3 className="text-[16px] font-medium">Buscar</h3>
            <p className="mt-0.5 text-[14px] text-muted">En todo el archivo.</p>
          </Link>
        </div>
      </Grupo>

      <Grupo titulo="Biblioteca">
        <Link to="/explorar/chronos" className={destacada}>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Chronos</p>
          <h3 className="mt-1 font-display text-[22px] font-semibold leading-snug">Tu biblioteca personal</h3>
          <p className="mt-2 text-[15px] text-muted">
            Tus libros en un estante, dónde vas en cada uno, tus notas y citas, lo esencial de cada libro y la Biblioteca semanal con novedades.
          </p>
          <p className="mt-3 text-[15px] font-semibold text-accent">Abrir Chronos →</p>
        </Link>
        <Link to="/explorar/catalogo" className={`${tarjeta} mt-2.5`}>
          <h3 className="text-[16px] font-medium">Catálogo verificado de herramientas de IA</h3>
          <p className="mt-0.5 text-[14px] text-muted">Qué incluyen tus suscripciones y qué hay gratis, con fecha de verificación.</p>
        </Link>
      </Grupo>
    </>
  );
}
