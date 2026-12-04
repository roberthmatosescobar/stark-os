import { useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { Link } from '../lib/router';
import { FixtureBadge } from '../components/PendingModule';

export function Privado() {
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ status: number; message: string } | null>(null);

  useEffect(() => {
    api
      .get<{ item: { note: string } }>('/api/private/fixture')
      .then((d) => setNote(d.item.note))
      .catch((e: unknown) => setProblem(e instanceof ApiError ? { status: e.status, message: e.message } : { status: 0, message: 'Error.' }));
  }, []);

  return (
    <>
      <header className="pb-2 pt-6">
        <h1 className="font-display text-[32px] font-bold">Privado</h1>
        <p className="mt-1 text-muted">Recurso protegido de prueba.</p>
      </header>
      <section className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
        {!note && !problem && <p className="text-muted">Comprobando tu sesión…</p>}
        {note && (
          <>
            <FixtureBadge />
            <p className="mt-3 text-[17px]" data-testid="private-note">
              {note}
            </p>
          </>
        )}
        {problem?.status === 401 && (
          <p>
            Datos restringidos. <Link to="/perfil" className="text-accent underline">Inicia sesión con tu passkey</Link> para verlos.
          </p>
        )}
        {problem && problem.status !== 401 && <p className="text-muted">{problem.message}</p>}
      </section>
    </>
  );
}
