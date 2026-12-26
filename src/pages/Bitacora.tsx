// 0.55 Bitácora de logros: lo que hiciste, por mes y por frente, con fecha y prueba. Es la base del mapa de autoridad
// (Fase C) y de tu revisión trimestral. Llega desde la bandeja (captura y cierre) o lo agregas aquí.
import { useEffect, useState } from 'react';
import { Link } from '../lib/router';
import { ApiError } from '../lib/api';
import { FRENTES, capturaApi, nombreFrente, type Bitacora as Datos, type Frente } from '../lib/captura';

const campo = 'min-h-11 w-full rounded-xl border border-white/15 bg-bg px-3 text-[15px]';
const nombreMes = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('es-PE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const mesDe = (d: Date) => new Date(d.getTime() - 5 * 3600e3).toISOString().slice(0, 7);
const moverMes = (m: string, n: number) => {
  const [a, mm] = m.split('-').map(Number);
  const d = new Date(Date.UTC(a, mm - 1 + n, 15));
  return d.toISOString().slice(0, 7);
};

export function Bitacora() {
  const [d, setD] = useState<Datos | null>(null);
  const [mes, setMes] = useState(mesDe(new Date()));
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [aviso, setAviso] = useState('');
  const [titulo, setTitulo] = useState('');
  const [frente, setFrente] = useState<Frente | ''>('');
  const [prueba, setPrueba] = useState('');

  useEffect(() => {
    setEstado('cargando');
    capturaApi
      .bitacora(mes)
      .then((x) => (setD(x), setEstado('ok')))
      .catch((e) => setEstado(e instanceof ApiError && e.status === 401 ? 'sin_sesion' : 'error'));
  }, [mes]);

  const agregar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!titulo.trim()) return setAviso('Escribe el logro.');
    if (!frente) return setAviso('Elige el frente.');
    capturaApi
      .agregarLogro({ titulo: titulo.trim(), frente, prueba: prueba.trim() || undefined })
      .then((x) => {
        setD(x);
        setMes(x.mes);
        setTitulo('');
        setPrueba('');
        setAviso('Logro guardado.');
      })
      .catch((er) => setAviso(er instanceof ApiError ? er.message : 'No se pudo guardar.'));
  };
  const borrar = (id: number) => {
    if (!window.confirm('¿Borrar este logro de tu bitácora? No se puede deshacer.')) return;
    capturaApi
      .borrarLogro(id)
      .then((x) => (setD(x), setAviso('Logro borrado.')))
      .catch((er) => setAviso(er instanceof ApiError ? er.message : 'No se pudo borrar.'));
  };

  const porFrente = FRENTES.map((f) => ({ ...f, logros: (d?.logros ?? []).filter((l) => l.frente === f.id) })).filter((g) => g.logros.length);
  return (
    <>
      <header className="pt-6">
        <Link to="/explorar" className="text-[14px] text-accent">
          ← Personal
        </Link>
        <h1 className="mt-2 font-display text-[34px] font-semibold leading-tight">Bitácora de logros</h1>
        <p className="mt-1 text-muted">Lo que hiciste, con fecha y prueba, ordenado por tus siete frentes.</p>
      </header>
      {estado === 'sin_sesion' ? (
        <p className="mt-5 text-[15px] text-muted">
          Tu bitácora es privada.{' '}
          <Link to="/perfil" className="text-accent">
            Entra con tu passkey
          </Link>
          .
        </p>
      ) : (
        <>
          <div className="mt-5 flex items-center justify-between gap-2">
            <button type="button" onClick={() => setMes(moverMes(mes, -1))} aria-label="Mes anterior" className="min-h-11 min-w-11 rounded-full border border-white/15">
              ←
            </button>
            <h2 className="text-[17px] font-semibold capitalize">{nombreMes(mes)}</h2>
            <button type="button" onClick={() => setMes(moverMes(mes, 1))} disabled={mes >= mesDe(new Date())} aria-label="Mes siguiente" className="min-h-11 min-w-11 rounded-full border border-white/15 disabled:opacity-40">
              →
            </button>
          </div>
          {aviso && (
            <p role="status" className="mt-2 text-[14px] text-accent">
              {aviso}
            </p>
          )}
          {estado === 'cargando' && <p className="mt-3 text-[15px] text-muted">Cargando…</p>}
          {estado === 'ok' && d && d.logros.length === 0 && <p className="mt-3 text-[15px] text-muted">Sin logros este mes. Usa el cierre del día o agrégalos aquí.</p>}
          {porFrente.map((g) => (
            <section key={g.id} aria-label={g.nombre} className="mt-4 rounded-2xl border border-white/10 bg-surface p-4">
              <h3 className="text-[12px] font-semibold uppercase tracking-[0.14em] text-muted">
                {g.nombre} · {g.logros.length}
              </h3>
              <ul className="mt-2 divide-y divide-white/5">
                {g.logros.map((l) => (
                  <li key={l.id} className="flex items-start gap-3 py-2">
                    <span className="w-12 shrink-0 text-[13px] text-muted">{l.fecha.slice(8)}/{l.fecha.slice(5, 7)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px]">{l.titulo}</p>
                      {l.prueba &&
                        (/^https?:\/\//.test(l.prueba) ? (
                          <a href={l.prueba} target="_blank" rel="noopener noreferrer" className="break-all text-[13px] text-accent">
                            Prueba
                          </a>
                        ) : (
                          <p className="text-[13px] text-muted">Prueba: {l.prueba}</p>
                        ))}
                    </div>
                    <button type="button" onClick={() => borrar(l.id)} aria-label={`Borrar ${l.titulo}`} className="min-h-9 min-w-9 text-muted">
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {d && d.meses.length > 1 && <p className="mt-3 text-[13px] text-muted">Meses con logros: {d.meses.map((m) => `${nombreMes(m.mes)} (${m.n})`).join(' · ')}</p>}

          <form onSubmit={agregar} aria-label="Agregar logro" className="mt-6 rounded-2xl border border-white/10 bg-surface p-4">
            <h3 className="text-[12px] font-semibold uppercase tracking-[0.14em] text-muted">Agregar un logro de hoy</h3>
            <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={160} aria-label="Logro" placeholder="Ej.: di la clase invitada en la universidad" className={`${campo} mt-2`} />
            <select value={frente} onChange={(e) => setFrente(e.target.value as Frente | '')} aria-label="Frente" className={`${campo} mt-2`}>
              <option value="">Elige el frente</option>
              {FRENTES.map((f) => (
                <option key={f.id} value={f.id}>
                  {nombreFrente(f.id)}
                </option>
              ))}
            </select>
            <input value={prueba} onChange={(e) => setPrueba(e.target.value)} maxLength={500} aria-label="Prueba" placeholder="Prueba: enlace o dato (opcional)" className={`${campo} mt-2`} />
            <button type="submit" className="mt-3 min-h-11 w-full rounded-full bg-accent px-4 text-[15px] font-semibold text-bg">
              Guardar logro
            </button>
          </form>
        </>
      )}
    </>
  );
}
