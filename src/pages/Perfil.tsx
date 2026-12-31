import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, type AuthState, type Whoami } from '../lib/api';
import { addPasskey, enroll, login, logout, passkeyErrorMessage, passkeysSupported, recover } from '../lib/passkey';
import { Link } from '../lib/router';
import { reiniciarGuardados } from '../lib/guardados';
import { reiniciarSenales } from '../lib/intereses';
import { borrarCopiasPrivadas } from '../lib/offline';
import { CompartirInfo, Intereses, SinConexion } from '../components/Conectado';
import { IconChevron, IconLock } from '../components/Icons';

const primary = 'min-h-12 w-full rounded-xl bg-accent px-4 font-semibold text-bg hover:brightness-110 disabled:opacity-50';
const secondary = 'min-h-11 w-full rounded-xl border border-white/15 px-4 font-medium hover:border-accent/60 disabled:opacity-50';
const input = 'min-h-12 w-full rounded-xl border border-white/15 bg-bg px-4 text-cuerpo placeholder:text-muted/70';

export function Perfil() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [me, setMe] = useState<Whoami | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [showRecovery, setShowRecovery] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const state = await api.get<AuthState>('/api/auth/state');
      setAuth(state);
      setMe(state.authenticated ? await api.get<Whoami>('/api/private/whoami') : null);
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : 'No se pudo consultar tu sesión.');
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function run(action: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      reiniciarGuardados(); // la sesión cambió: las tarjetas vuelven a consultar qué notas están guardadas
      reiniciarSenales();
      if (ok) setMessage(ok);
      await refresh();
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : passkeyErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function onEnroll(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get('code') ?? '');
    void run(async () => setCodes(await enroll(code)), 'Passkey creada. Ya iniciaste sesión.');
  }

  function onRecover(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get('recovery') ?? '');
    void run(() => recover(code), 'Entraste con un código de recuperación. Agrega una passkey nueva ahora.');
  }

  const supported = passkeysSupported();

  return (
    <>
      <header className="pb-2 pt-6">
        <h1 className="font-display text-cifra font-semibold">Perfil</h1>
        <p className="mt-1 text-muted">Acceso, preferencias y datos privados.</p>
      </header>

      <section aria-labelledby="acceso" className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
        <h2 id="acceso" className="flex items-center gap-2 font-display text-sub font-semibold">
          <IconLock className="text-accent" /> Acceso
        </h2>

        {!auth && <p className="mt-3 text-muted">Consultando tu sesión…</p>}

        {auth && !supported && <p className="mt-3 text-muted">Este navegador no admite passkeys. Usa Safari o la app instalada en tu iPhone.</p>}

        {auth && supported && auth.authenticated && me && (
          <div className="mt-3 space-y-3">
            <p>
              Sesión iniciada con {me.session.method === 'passkey' ? 'passkey' : 'código de recuperación'}. Passkeys registradas: {me.passkeys}. Códigos de recuperación
              disponibles: {me.recoveryCodesLeft}.
            </p>
            <Link to="/privado" className="flex min-h-12 items-center justify-between rounded-xl border border-accent/40 px-4 font-medium">
              Ver datos privados de prueba <IconChevron />
            </Link>
            <button className={secondary} disabled={busy} onClick={() => run(addPasskey, 'Passkey adicional registrada.')}>
              Agregar otra passkey
            </button>
            <button
              className={secondary}
              disabled={busy}
              onClick={() =>
                run(async () => {
                  borrarCopiasPrivadas();
                  await logout();
                }, 'Sesión cerrada.')
              }
            >
              Cerrar sesión
            </button>
          </div>
        )}

        {auth && supported && !auth.authenticated && auth.enrollmentOpen && (
          <form className="mt-3 space-y-3" onSubmit={onEnroll}>
            <p className="text-muted">Alta inicial: escribe el código de alta que guardaste en GitHub y crea tu passkey con Face ID.</p>
            <label className="block">
              <span className="mb-1 block text-cuerpo">Código de alta</span>
              <input name="code" className={input} autoComplete="off" autoCapitalize="off" spellCheck={false} required minLength={12} />
            </label>
            <button className={primary} disabled={busy}>
              Crear passkey
            </button>
          </form>
        )}

        {auth && supported && !auth.authenticated && auth.enrolled && (
          <div className="mt-3 space-y-3">
            <button className={primary} disabled={busy} onClick={() => run(login, 'Sesión iniciada.')}>
              Entrar con passkey
            </button>
            <button className="min-h-11 text-cuerpo text-muted underline" onClick={() => setShowRecovery((v) => !v)}>
              Usar un código de recuperación
            </button>
            {showRecovery && (
              <form className="space-y-3" onSubmit={onRecover}>
                <input name="recovery" className={input} placeholder="XXXX-XXXX-XXXX-XXXX" autoComplete="off" autoCapitalize="characters" required />
                <button className={secondary} disabled={busy}>
                  Entrar con el código
                </button>
              </form>
            )}
          </div>
        )}

        {auth && supported && !auth.authenticated && !auth.enrolled && !auth.enrollmentOpen && (
          <p className="mt-3 text-muted">El alta está cerrada. Para abrirla, define un código de alta nuevo en los secretos del despliegue.</p>
        )}

        {message && (
          <p role="status" className="mt-4 rounded-xl bg-bg/70 p-3 text-cuerpo">
            {message}
          </p>
        )}

        {codes && (
          <div className="mt-4 rounded-xl border border-accent/50 p-4" role="alert">
            <p className="font-semibold">Guarda estos códigos de recuperación ahora. No se volverán a mostrar.</p>
            <p className="mt-1 text-cuerpo text-muted">Guárdalos en una nota bloqueada o en papel. No los pegues en ningún chat.</p>
            <ul className="mt-3 grid grid-cols-1 gap-1 font-mono text-cuerpo">
              {codes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            <button className={`${secondary} mt-3`} onClick={() => setCodes(null)}>
              Ya los guardé
            </button>
          </div>
        )}
      </section>

      <div className="mt-4 space-y-3">
        {auth?.authenticated && me && (
          <>
            <Intereses />
            <SinConexion />
            <CompartirInfo />
          </>
        )}
        <Link to="/diagnostico" className="flex min-h-12 items-center justify-between rounded-2xl border border-white/10 bg-surface px-5 font-medium">
          Diagnóstico y prueba de voz <IconChevron />
        </Link>
      </div>
    </>
  );
}
