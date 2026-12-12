// Mis guardados: notas que guardaste desde cualquier tarjeta. Privado; con copia sin conexión si la activaste.
import { useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { Link } from '../lib/router';
import { FlipCard } from '../components/FlipCard';
import type { Articulo } from '../lib/noticias';
import { borrarCopiasPrivadas, copiaGuardados, copiarGuardados } from '../lib/offline';

export function Guardados() {
  const [articulos, setArticulos] = useState<Articulo[]>([]);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error' | 'sin_conexion'>('cargando');
  const [copia] = useState(copiaGuardados);

  useEffect(() => {
    api
      .get<{ articulos: Articulo[] }>('/api/private/guardados')
      .then((g) => {
        setArticulos(g.articulos);
        copiarGuardados(g.articulos);
        setEstado('ok');
      })
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 401) {
          borrarCopiasPrivadas();
          setEstado('sin_sesion');
        } else if (e instanceof ApiError && e.status === 0 && copia) setEstado('sin_conexion');
        else setEstado('error');
      });
  }, [copia]);

  const lista = estado === 'sin_conexion' && copia ? copia.articulos : articulos;

  return (
    <>
      <header className="pb-2 pt-6">
        <h1 className="font-display text-[32px] font-bold leading-tight">Mis guardados</h1>
        <p className="mt-1 text-muted">Las notas que guardaste con «Guardar» en el reverso de una tarjeta. Solo tú las ves.</p>
        <div className="mt-2 flex flex-wrap gap-x-5">
          <Link to="/explorar/ideas" className="inline-flex min-h-11 items-center text-[15px] font-semibold text-accent">
            Ver Mis ideas →
          </Link>
          <Link to="/compartir" className="inline-flex min-h-11 items-center text-[15px] font-semibold text-accent">
            Compartidos desde Safari →
          </Link>
        </div>
      </header>

      {estado === 'cargando' && <p className="mt-4 text-muted">Cargando…</p>}
      {estado === 'error' && (
        <p role="alert" className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          No se pudieron cargar tus guardados.
        </p>
      )}
      {estado === 'sin_sesion' && (
        <div className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          <p>Tus guardados son privados: entra con tu passkey para verlos.</p>
          <Link to="/perfil" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-accent px-4 font-semibold text-bg">
            Ir a Perfil
          </Link>
        </div>
      )}
      {estado === 'sin_conexion' && copia && (
        <p className="mt-2 text-[14px] text-muted">
          Sin conexión: tu copia en este iPhone ({new Date(copia.copiado).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' })}).
        </p>
      )}
      {(estado === 'ok' || estado === 'sin_conexion') &&
        (lista.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-white/10 bg-surface p-5 text-muted">Aún no guardas notas. Toca una tarjeta y, en el reverso, elige «Guardar».</p>
        ) : (
          <>
            <p className="mt-2 text-[14px] text-muted">
              {lista.length} {lista.length === 1 ? 'nota' : 'notas'}
            </p>
            <div className="mt-3 space-y-3">
              {lista.map((a) => (
                <FlipCard key={a.id} articulo={a} />
              ))}
            </div>
          </>
        ))}
    </>
  );
}
