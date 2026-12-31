// Ajustes de 0.7 en Perfil: intereses, lectura sin conexión y cómo compartir a STARK OS.
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Link } from '../lib/router';
import { MIN_SENALES, type Pesos } from '../lib/intereses';
import { activarGuardadosSinConexion, guardadosSinConexion } from '../lib/offline';
import { TEMAS } from '../lib/noticias';

const tarjeta = 'rounded-2xl border border-white/10 bg-surface p-6';

export function Intereses() {
  const [pesos, setPesos] = useState<Pesos | null>(null);
  const [aviso, setAviso] = useState('');
  useEffect(() => {
    api
      .get<Pesos>('/api/private/intereses')
      .then(setPesos)
      .catch(() => undefined);
  }, []);
  if (!pesos) return null;
  const total = Object.values(pesos.temas).reduce((s, x) => s + x, 0) || 1;
  const orden = Object.entries(pesos.temas)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const nombre = (t: string) => TEMAS.find((x) => x.id === t)?.nombre ?? t;
  async function restablecer() {
    setPesos(await api.del<Pesos>('/api/private/intereses'));
    setAviso('Listo: Inteligencia vuelve al orden editorial.');
  }
  return (
    <section id="intereses" aria-labelledby="intereses-t" className={tarjeta}>
      <h2 id="intereses-t" className="font-display text-sub font-semibold">
        Tus intereses
      </h2>
      <p className="mt-1 text-cuerpo text-muted">
        Las destacadas de Inteligencia suben según lo que amplías, guardas, escuchas o llevas a JARVIS (últimos 30 días). Es privado y solo vive en tu base.
      </p>
      {pesos.senales < MIN_SENALES ? (
        <p className="mt-4 text-cuerpo">
          Aún aprendo: llevo {pesos.senales} de {MIN_SENALES} señales para empezar a ordenar.
        </p>
      ) : (
        <ul className="mt-4 space-y-2" aria-label="Temas que más lees">
          {orden.map(([t, p]) => (
            <li key={t}>
              <div className="flex justify-between text-cuerpo">
                <span>{nombre(t)}</span>
                <span className="text-muted">{Math.round((p / total) * 100)} %</span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-white/10">
                <div className="h-2 rounded-full bg-accent" style={{ width: `${Math.max(4, (p / total) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {pesos.senales > 0 && (
        <button type="button" onClick={() => void restablecer()} className="mt-4 min-h-11 rounded-full border border-white/15 px-4 font-medium">
          Restablecer
        </button>
      )}
      <p role="status" aria-live="polite" className="mt-2 min-h-5 text-cuerpo text-muted">
        {aviso}
      </p>
    </section>
  );
}

export function SinConexion() {
  const [activo, setActivo] = useState(guardadosSinConexion);
  return (
    <section aria-labelledby="sin-conexion" className={tarjeta}>
      <h2 id="sin-conexion" className="font-display text-sub font-semibold">
        Leer sin conexión
      </h2>
      <p className="mt-1 text-cuerpo text-muted">
        La última edición que abriste y sus imágenes quedan en el iPhone automáticamente. Tus guardados son privados: tú decides si se copian.
      </p>
      <label className="mt-4 flex min-h-11 items-center gap-4">
        <input
          type="checkbox"
          checked={activo}
          onChange={(e) => {
            activarGuardadosSinConexion(e.target.checked);
            setActivo(e.target.checked);
          }}
          className="h-6 w-6 accent-[var(--color-accent)]"
        />
        <span>Copiar mis guardados a este iPhone</span>
      </label>
      <p className="mt-1 text-nota text-muted">
        {activo ? 'Se actualizan cada vez que abres Seguimientos. Se borran al cerrar sesión.' : 'Apagado: nada privado se guarda en el teléfono.'}
      </p>
    </section>
  );
}

export function CompartirInfo() {
  return (
    <section aria-labelledby="compartir-t" className={tarjeta}>
      <h2 id="compartir-t" className="font-display text-sub font-semibold">
        Compartir a STARK OS
      </h2>
      <p className="mt-1 text-cuerpo text-muted">Guarda enlaces desde Safari, LinkedIn o cualquier app, y STARK OS te muestra notas relacionadas del archivo.</p>
      <Link to="/compartir" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-accent px-4 font-semibold text-bg">
        Abrir mi bandeja
      </Link>
    </section>
  );
}
