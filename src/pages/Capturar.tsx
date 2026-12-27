// 0.55 Bandeja de captura: lo que anotas al vuelo (aquí, con Siri o en el bot de EXPO) y lo que propone el cierre del
// día. JARVIS sugiere el destino; tú confirmas. El atajo de Siri abre /capturar?texto=… con lo que dictaste.
import { useEffect, useState } from 'react';
import { Link } from '../lib/router';
import { ApiError } from '../lib/api';
import { capturaApi, type Bandeja } from '../lib/captura';
import { Propuesta } from '../components/Propuesta';

export function Capturar() {
  const params = new URLSearchParams(window.location.search);
  const [texto, setTexto] = useState(params.get('texto') ?? '');
  const [b, setB] = useState<Bandeja | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [aviso, setAviso] = useState(params.get('aviso') === 'cierre' ? 'Tu cierre ya está en la bandeja: revisa y confirma cada cosa.' : '');
  const [ocupado, setOcupado] = useState(false);
  const deSiri = params.get('origen') === 'siri';

  useEffect(() => {
    capturaApi
      .bandeja()
      .then((d) => (setB(d), setEstado('ok')))
      .catch((e) => setEstado(e instanceof ApiError && e.status === 401 ? 'sin_sesion' : 'error'));
  }, []);

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    if (texto.trim().length < 2) return setAviso('Escribe qué quieres capturar.');
    setOcupado(true);
    capturaApi
      .capturar(texto.trim(), deSiri ? 'siri' : 'app')
      .then((d) => {
        setB(d);
        setTexto('');
        setAviso('JARVIS propuso un destino. Revísalo abajo y confirma.');
        if (params.has('texto')) window.history.replaceState(null, '', '/capturar');
      })
      .catch((er) => setAviso(er instanceof ApiError ? er.message : 'No se pudo capturar.'))
      .finally(() => setOcupado(false));
  };

  return (
    <>
      <header className="pt-6">
        <Link to="/" className="text-[14px] text-accent">
          ← Hoy
        </Link>
        <h1 className="mt-2 font-display text-[34px] font-semibold leading-tight">Captura</h1>
        <p className="mt-1 text-muted">Anota al vuelo. JARVIS propone si es pendiente, logro, pregunta o idea, y tú confirmas.</p>
      </header>

      {estado === 'sin_sesion' ? (
        <p className="mt-5 text-[15px] text-muted">
          Tu bandeja es privada.{' '}
          <Link to="/perfil" className="text-accent">
            Entra con tu passkey
          </Link>
          .
        </p>
      ) : (
        <>
          <form onSubmit={enviar} className="mt-5">
            <label htmlFor="captura-texto" className="text-[12px] font-semibold uppercase tracking-[0.14em] text-muted">
              Nueva captura
            </label>
            <textarea
              id="captura-texto"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              maxLength={2000}
              rows={3}
              placeholder="Ej.: el lunes a las 10 llamar a la gerente de un gremio"
              className="mt-2 w-full rounded-2xl border border-white/15 bg-surface p-3 text-[16px]"
            />
            <button type="submit" disabled={ocupado} className="mt-2 min-h-11 w-full rounded-full bg-accent px-4 text-[15px] font-semibold text-bg disabled:opacity-60">
              {ocupado ? 'JARVIS está proponiendo…' : 'Capturar'}
            </button>
          </form>
          {aviso && (
            <p role="status" className="mt-3 text-[14px] text-accent">
              {aviso}
            </p>
          )}

          <section aria-label="Por confirmar" className="mt-6">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.14em] text-muted">Por confirmar {b ? `(${b.pendientes.length})` : ''}</h2>
            {estado === 'cargando' && <p className="mt-2 text-[15px] text-muted">Cargando…</p>}
            {estado === 'error' && <p className="mt-2 text-[15px] text-muted">No se pudo cargar la bandeja.</p>}
            {b && b.pendientes.length === 0 && <p className="mt-2 text-[15px] text-muted">Bandeja vacía. Todo está en su lugar.</p>}
            <div className="mt-2 space-y-3">
              {b?.pendientes.map((e) => (
                <Propuesta key={e.id} entrada={e} alCambiar={(d, a) => (setB(d), setAviso(a))} />
              ))}
            </div>
          </section>

          {b && b.preguntas.length > 0 && (
            <section aria-label="Preguntas de gerentes" className="mt-6">
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.14em] text-muted">Preguntas de gerentes ({b.preguntas.length})</h2>
              <p className="mt-1 text-[13px] text-muted">
                Están en tu <Link to="/mostrar/radar" className="text-accent">radar de preguntas</Link>, agrupadas por tema.
              </p>
              <ul className="mt-2 space-y-2">
                {b.preguntas.map((q) => (
                  <li key={q.id} className="rounded-xl bg-surface p-3 text-[15px]">
                    {q.titulo}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <details className="mt-6 rounded-2xl border border-white/10 bg-surface p-4">
            <summary className="min-h-8 cursor-pointer text-[15px] font-medium">Capturar con Siri o Telegram</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-[14px] text-muted">
              <li>En el iPhone, abre Atajos y crea un atajo nuevo llamado «Capturar en STARK».</li>
              <li>Añade la acción «Dictar texto».</li>
              <li>
                Añade «Abrir URL» con: <span className="break-all text-ink">{window.location.origin}/capturar?origen=siri&amp;texto=</span> y, al final, la variable «Texto dictado».
              </li>
              <li>Di «Oye Siri, Capturar en STARK», dicta y toca «Capturar».</li>
            </ol>
            <p className="mt-3 text-[14px] text-muted">En Telegram: escribe cualquier texto al bot de EXPO (o usa /captura) y llega a esta bandeja.</p>
          </details>
        </>
      )}
    </>
  );
}
