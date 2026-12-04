import type { ComponentType, SVGProps } from 'react';
import { JarvisNavEmblem } from './Brand';
import { IconBuilding, IconCompass, IconGlobe, IconHouse } from './Icons';
import { Link, useRouter } from '../lib/router';

type Item = { to: string; label: string; Icon: ComponentType<SVGProps<SVGSVGElement>> };

const left: Item[] = [
  { to: '/', label: 'Inicio', Icon: IconHouse },
  { to: '/radar', label: 'Radar', Icon: IconGlobe },
];
const right: Item[] = [
  { to: '/caene', label: 'CAENE', Icon: IconBuilding },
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
    <nav aria-label="Navegación principal" className="fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(var(--safe-bottom),10px)]">
      <ul className="mx-auto grid h-[var(--nav-height)] max-w-xl grid-cols-5 items-center rounded-2xl border border-white/8 bg-[#070d17]/95 px-1 shadow-[0_8px_30px_rgb(0_0_0/0.45)] backdrop-blur-xl">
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
            <span className="text-[12px] font-semibold text-accent">JARVIS</span>
          </Link>
        </li>
        {right.map((item) => (
          <NavItem key={item.to} item={item} path={path} />
        ))}
      </ul>
    </nav>
  );
}
