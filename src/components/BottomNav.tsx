import type { ComponentType, SVGProps } from 'react';
import { JarvisNavEmblem } from './Brand';
import { IconBuilding, IconGlobe, IconGrid, IconSun } from './Icons';
import { Link, useRouter } from '../lib/router';

type Item = { to: string; label: string; Icon: ComponentType<SVGProps<SVGSVGElement>>; activa: (path: string) => boolean };

// 0.18: cada pestaña reúne una parte de tu vida. Las rutas antiguas siguen funcionando y marcan su pestaña nueva.
const NOTICIAS = ['/inteligencia', '/radar', '/buscar', '/guardados', '/seguimientos', '/compartir', '/explorar/casos'];
const left: Item[] = [
  { to: '/', label: 'Hoy', Icon: IconSun, activa: (p) => p === '/' },
  { to: '/inteligencia', label: 'Inteligencia', Icon: IconGlobe, activa: (p) => NOTICIAS.some((r) => p.startsWith(r)) },
];
const right: Item[] = [
  { to: '/caene', label: 'CAENE', Icon: IconBuilding, activa: (p) => p.startsWith('/caene') },
  {
    to: '/explorar',
    label: 'Mi espacio',
    Icon: IconGrid,
    activa: (p) => (p.startsWith('/explorar') && !p.startsWith('/explorar/casos')) || p.startsWith('/arc'),
  },
];

function NavItem({ item, path }: { item: Item; path: string }) {
  const active = item.activa(path);
  return (
    <li className="flex">
      <Link
        to={item.to}
        aria-current={active ? 'page' : undefined}
        className={`flex min-h-11 min-w-16 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11.5px] ${
          active ? 'text-accent' : 'text-muted hover:text-ink'
        }`}
      >
        <item.Icon width={24} height={24} />
        {item.label}
      </Link>
    </li>
  );
}

/** Barra inferior. Orden: Hoy, Inteligencia, JARVIS, CAENE, Mi espacio. JARVIS ocupa el centro. */
export function BottomNav() {
  const { path } = useRouter();
  const jarvisActive = path.startsWith('/jarvis');
  return (
    <nav aria-label="Navegación principal" className="fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(var(--safe-bottom),10px)]">
      <ul className="mx-auto grid h-[var(--nav-height)] max-w-xl grid-cols-5 items-center rounded-2xl border border-white/8 bg-bg/95 px-1 backdrop-blur-xl">
        {left.map((item) => (
          <NavItem key={item.to} item={item} path={path} />
        ))}
        <li className="flex justify-center">
          <Link
            to="/jarvis"
            aria-current={jarvisActive ? 'page' : undefined}
            aria-label="JARVIS, Mi asistente IA"
            className={`jarvis-nav flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-xl px-2 ${jarvisActive ? 'is-active' : ''}`}
          >
            <JarvisNavEmblem size={44} />
            <span className="text-[11.5px] font-semibold text-accent">JARVIS</span>
          </Link>
        </li>
        {right.map((item) => (
          <NavItem key={item.to} item={item} path={path} />
        ))}
      </ul>
    </nav>
  );
}
