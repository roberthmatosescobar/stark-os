// 0.55 Botón fijo de captura: un toque y anotas al vuelo. Solo aparece con tu sesión iniciada y se oculta donde estorba.
import { useEffect, useState } from 'react';
import { Link, useRouter } from '../lib/router';
import { api, type AuthState } from '../lib/api';

const OCULTO = ['/capturar', '/cierre', '/jarvis', '/explorar/mark', '/perfil'];

export function BotonCaptura() {
  const { path } = useRouter();
  const [dueno, setDueno] = useState(false);
  useEffect(() => {
    api
      .get<AuthState>('/api/auth/state')
      .then((s) => setDueno(s.authenticated))
      .catch(() => setDueno(false));
  }, []);
  if (!dueno || OCULTO.some((r) => path === r || path.startsWith(`${r}/`))) return null;
  return (
    <Link
      to="/capturar"
      aria-label="Capturar al vuelo"
      className="fixed right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-[28px] font-semibold leading-none text-bg shadow-lg shadow-black/40"
      style={{ bottom: 'calc(var(--nav-height) + var(--safe-bottom) + 16px)' }}
    >
      +
    </Link>
  );
}
