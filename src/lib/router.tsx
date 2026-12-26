import { createContext, useCallback, useContext, useEffect, useState, type AnchorHTMLAttributes, type ReactNode } from 'react';

// path: solo la ruta; ubicacion: ruta + consulta al navegar (cambia al pasar de ?semana=1 a ?semana=2).
const RouterContext = createContext<{ path: string; ubicacion: string; go: (to: string, opciones?: { reemplazar?: boolean }) => void }>({ path: '/', ubicacion: '/', go: () => {} });

export function Router({ children }: { children: ReactNode }) {
  const [path, setPath] = useState(() => window.location.pathname);
  const [ubicacion, setUbicacion] = useState(() => window.location.pathname + window.location.search);
  useEffect(() => {
    const onPop = () => {
      setPath(window.location.pathname);
      setUbicacion(window.location.pathname + window.location.search);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const go = useCallback((to: string, opciones?: { reemplazar?: boolean }) => {
    if (to === window.location.pathname + window.location.search) return;
    if (opciones?.reemplazar) window.history.replaceState(null, '', to);
    else window.history.pushState(null, '', to);
    const u = new URL(to, window.location.origin);
    setPath(u.pathname);
    setUbicacion(u.pathname + u.search);
    window.scrollTo(0, 0);
  }, []);
  return <RouterContext.Provider value={{ path, ubicacion, go }}>{children}</RouterContext.Provider>;
}

export function useRouter() {
  return useContext(RouterContext);
}

export function Link({ to, children, onClick, ...rest }: { to: string; children: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const { go } = useRouter();
  return (
    <a
      href={to}
      onClick={(e) => {
        onClick?.(e);
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        go(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
