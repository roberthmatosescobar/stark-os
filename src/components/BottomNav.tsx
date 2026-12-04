import type { ComponentType, SVGProps } from 'react';
import { JarvisEmblem } from './Brand';
import { IconCompass, IconHome, IconLayers, IconRadar } from './Icons';
import { Link, useRouter } from '../lib/router';

type Item = { to: string; label: string; Icon: ComponentType<SVGProps<SVGSVGElement>> };

const left: Item[] = [
  { to: '/', label: 'Inicio', Icon: IconHome },
  { to: '/radar', label: 'Radar', Icon: IconRadar },
];
const right: Item[] = [
  { to: '/caene', label: 'CAENE', Icon: IconLayers },
  { to: '/explorar', label: 'Explorar', Icon: IconCompass },
];

function isActive(path: string, to: string) {
  return to === '/' ? path === '/' : path.startsWith(to);
}

function NavItem({ item, path }: { item: Item; path: string }) {
  const active = isActive(path, item.to);
  return (
    <li className="flex">
      <Link
        to={item.to}
        aria-current={active ? 'page' : undefined}
        className={`flex min-h-11 min-w-16 flex-col items-center justify-center gap-1 rounded-xl px-2 text-[12px] ${
          active ? 'text-accent' : 'text-muted hover:text-ink'
        }`}
      >
        <item.Icon width={24} height={24} />
        {item.label}
      </Link>
    </li>
  );
}

/** Barra inferior. Orden obligatorio: Inicio, Radar, JARVIS, CAENE, Explorar. JARVIS ocupa el centro. */
export function BottomNav() {
  const { path } = useRouter();
  const jarvisActive = path.startsWith('/jarvis');
  return (
    <nav
      aria-label="Navegación principal"
      className="fixed inset-x-0 bottom-0 z-30 glass border-t border-white/5 pb-[var(--safe-bottom)]"
    >
      <ul className="mx-auto grid h-[var(--nav-height)] max-w-xl grid-cols-5 items-center px-2">
        {left.map((item) => (
          <NavItem key={item.to} item={item} path={path} />
        ))}
        <li className="flex justify-center">
          <Link
            to="/jarvis"
            aria-current={jarvisActive ? 'page' : undefined}
            aria-label="JARVIS, Mi asistente IA"
            className={`jarvis-orb -mt-8 flex h-[80px] w-[80px] flex-col items-center justify-center gap-1 rounded-full ${jarvisActive ? 'is-active' : ''}`}
          >
            <JarvisEmblem size={34} glow={false} />
            <span className="font-display text-[11px] font-semibold leading-none tracking-[0.2em] text-ink">JARVIS</span>
          </Link>
        </li>
        {right.map((item) => (
          <NavItem key={item.to} item={item} path={path} />
        ))}
      </ul>
    </nav>
  );
}
