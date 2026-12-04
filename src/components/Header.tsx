import { BrandLogo } from './Brand';
import { IconBell, IconSearch, IconUser } from './Icons';
import { Link } from '../lib/router';

const btn =
  'relative grid h-11 w-11 place-items-center rounded-full text-ink/90 hover:bg-white/5 active:bg-white/10';

/** Cabecera: logotipo y eslogan centrados; laterales simétricos para no desplazar el eje. */
export function Header() {
  return (
    <header className="sticky top-0 z-20 glass border-b border-white/5 pt-[var(--safe-top)]">
      <div className="mx-auto grid max-w-xl grid-cols-[88px_1fr_88px] items-center px-3 py-2">
        <div className="flex justify-start">
          <Link to="/explorar" className={btn} aria-label="Buscar (disponible en 0.2)">
            <IconSearch />
          </Link>
        </div>
        <Link to="/" className="flex flex-col items-center gap-1 py-1" aria-label="STARK OS, Tu sistema personal de inteligencia. Ir a Inicio">
          <BrandLogo />
          <span className="text-[13px] text-muted">Tu sistema personal de inteligencia</span>
        </Link>
        <div className="flex justify-end gap-0.5">
          <Link to="/perfil" className={btn} aria-label="Alertas (disponibles en 0.3)">
            <IconBell />
            <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
          </Link>
          <Link to="/perfil" className={btn} aria-label="Perfil y configuración">
            <IconUser />
          </Link>
        </div>
      </div>
    </header>
  );
}
