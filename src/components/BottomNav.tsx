import type { ComponentType, SVGProps } from 'react';
import { JarvisNavEmblem } from './Brand';
import { IconBook, IconBuilding, IconMegaphone, IconSun } from './Icons';
import { Link, useRouter } from '../lib/router';

type Item = { to: string; label: string; Icon: ComponentType<SVGProps<SVGSVGElement>>; activa: (path: string) => boolean };

// 0.52: la barra sigue tus tres metas del día. Hoy guía el día; Aprender, CAENE (probar) y Mostrar son las tres metas.
// Las rutas antiguas siguen funcionando y marcan su pestaña nueva.
export const RUTAS_APRENDER = [
  '/aprender',
  '/inteligencia',
  '/radar',
  '/buscar',
  '/guardados',
  '/seguimientos',
  '/compartir',
  '/explorar/casos',
  '/explorar/ia',
  '/explorar/executive',
  '/explorar/ingles',
  '/explorar/repaso',
  '/explorar/catalogo',
  '/explorar/biblioteca',
  '/explorar/chronos',
];
export const RUTAS_MOSTRAR = ['/mostrar', '/explorar/expo', '/explorar/ideas'];
const empieza = (p: string, rutas: string[]) => rutas.some((r) => p === r || p.startsWith(`${r}/`) || p.startsWith(`${r}?`));
const left: Item[] = [
  { to: '/', label: 'Hoy', Icon: IconSun, activa: (p) => p === '/' || ['/explorar', '/arc', '/revision', '/reactor', '/perfil', '/capturar', '/cierre'].some((r) => p === r || p.startsWith(`${r}/`)) },
  { to: '/aprender', label: 'Aprender', Icon: IconBook, activa: (p) => empieza(p, RUTAS_APRENDER) },
];
const right: Item[] = [
  { to: '/caene', label: 'CAENE', Icon: IconBuilding, activa: (p) => p.startsWith('/caene') || p.startsWith('/argos') },
  { to: '/mostrar', label: 'Mostrar', Icon: IconMegaphone, activa: (p) => empieza(p, RUTAS_MOSTRAR) },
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

/** Barra inferior pegada al borde, como la cabecera. Orden: Hoy, Aprender, JARVIS, CAENE, Mostrar. JARVIS ocupa el centro. */
export function BottomNav() {
  const { path } = useRouter();
  const jarvisActive = path.startsWith('/jarvis');
  return (
    <nav aria-label="Navegación principal" className="glass fixed inset-x-0 bottom-0 z-30 border-t border-white/5 pb-[var(--safe-bottom)]">
      <ul className="mx-auto grid h-[var(--nav-height)] max-w-xl grid-cols-5 items-center px-1">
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
