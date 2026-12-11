import { BrandLogo } from './Brand';
import { IconBell, IconBookmark, IconSearch, IconUser } from './Icons';
import { Link, useRouter } from '../lib/router';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

/** Notas nuevas de los seguimientos (0 sin sesión). Se actualiza al navegar y al marcarlas como vistas. */
function useAlertasNuevas(path: string) {
  const [nuevas, setNuevas] = useState(0);
  useEffect(() => {
    let vivo = true;
    const leer = () =>
      api
        .get<{ nuevas: number }>('/api/private/seguimientos/resumen')
        .then((d) => vivo && setNuevas(d.nuevas))
        .catch(() => vivo && setNuevas(0));
    void leer();
    window.addEventListener('stark:alertas', leer);
    return () => {
      vivo = false;
      window.removeEventListener('stark:alertas', leer);
    };
  }, [path]);
  return nuevas;
}

const btn =
  'relative grid h-11 w-11 place-items-center rounded-full text-ink/90 hover:bg-white/5 active:bg-white/10';

/** Cabecera: logotipo y eslogan centrados; laterales simétricos para no desplazar el eje. */
export function Header() {
  const { path } = useRouter();
  const nuevas = useAlertasNuevas(path);
  // Alto real de la cabecera (cambia si el eslogan ocupa dos líneas): lo usan las barras fijas de ARC y del Aula.
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--alto-cabecera', `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <header ref={ref} className="sticky top-0 z-20 glass border-b border-white/5 pt-[var(--safe-top)]">
      <div className="mx-auto grid max-w-xl grid-cols-[88px_1fr_88px] items-center px-3 py-2">
        <div className="flex justify-start gap-0.5">
          <Link to="/buscar" className={btn} aria-label="Buscar noticias">
            <IconSearch />
          </Link>
          <Link to="/guardados" className={btn} aria-label="Mis guardados" aria-current={path === '/guardados' ? 'page' : undefined}>
            <IconBookmark />
          </Link>
        </div>
        <Link to="/" className="flex flex-col items-center gap-1 py-1" aria-label="STARK OS, Tu sistema personal de inteligencia. Ir a Inicio">
          <BrandLogo />
          <span className="text-[13px] text-muted">Tu sistema personal de inteligencia</span>
        </Link>
        <div className="flex justify-end gap-0.5">
          <Link to="/seguimientos" className={btn} aria-label={nuevas ? `Seguimientos: ${nuevas} ${nuevas === 1 ? 'nota nueva' : 'notas nuevas'}` : 'Seguimientos'}>
            <IconBell />
            {nuevas > 0 && <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-accent" aria-hidden="true" />}
          </Link>
          <Link to="/perfil" className={btn} aria-label="Perfil y configuración">
            <IconUser />
          </Link>
        </div>
      </div>
    </header>
  );
}
