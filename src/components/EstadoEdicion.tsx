import { useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { haceCuanto, fechaLarga, nombreEdicion, type MetaEdicion } from '../lib/noticias';

/** Carga una ruta pública y expone estado de carga, error y reintento. */
export function usePublico<T>(ruta: string) {
  const [datos, setDatos] = useState<T | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'error'>('cargando');
  const [error, setError] = useState<string>('');
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    let vivo = true;
    setEstado('cargando');
    api
      .get<T>(ruta)
      .then((d) => {
        if (!vivo) return;
        setDatos(d);
        setEstado('ok');
      })
      .catch((e: unknown) => {
        if (!vivo) return;
        setError(e instanceof ApiError ? e.message : 'No se pudo cargar.');
        setEstado('error');
      });
    return () => {
      vivo = false;
    };
  }, [ruta, intento]);
  return { datos, estado, error, reintentar: () => setIntento((i) => i + 1) };
}

const ATRASADA_MIN = 8 * 60;

/** Fecha, frescura y avisos de degradación de la edición. */
export function EstadoEdicion({ edicion }: { edicion: MetaEdicion }) {
  const caidas = edicion.fuentes.fallidas.length;
  const atrasada = edicion.antiguedadMin > ATRASADA_MIN;
  return (
    <div className="space-y-2">
      <p className="font-display text-[17px] font-semibold text-accent">{nombreEdicion(edicion.slot)}</p>
      <p className="text-[14px] text-muted">
        {fechaLarga(edicion.generado)} · actualizada <time dateTime={edicion.generado}>{haceCuanto(edicion.generado)}</time> · {edicion.articulos} notas de{' '}
        {edicion.fuentes.ok} fuentes
      </p>
      {atrasada && (
        <p role="status" className="rounded-xl border border-amber-300/40 bg-amber-300/10 px-3 py-2 text-[14px] text-amber-100">
          Estás viendo la última edición disponible, de {haceCuanto(edicion.generado)}. La siguiente aparecerá aquí apenas se publique.
        </p>
      )}
      {caidas > 0 && (
        <details className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[14px] text-muted">
          <summary className="cursor-pointer">
            {caidas === 1 ? '1 fuente no respondió' : `${caidas} fuentes no respondieron`}; la edición se armó con las demás.
          </summary>
          <ul className="mt-2 list-disc pl-5">
            {edicion.fuentes.fallidas.map((f) => (
              <li key={f.id}>{f.nombre}</li>
            ))}
          </ul>
        </details>
      )}
      {!edicion.traduccion.activa && (
        <p className="text-[13px] text-muted">Las notas en inglés y portugués se muestran por ahora en su idioma original.</p>
      )}
    </div>
  );
}

export function ErrorCarga({ mensaje, reintentar }: { mensaje: string; reintentar: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-white/10 bg-surface p-5">
      <p>{mensaje}</p>
      <p className="mt-1 text-[14px] text-muted">Si estás sin conexión, se muestra la última edición guardada en el teléfono cuando existe.</p>
      <button type="button" onClick={reintentar} className="mt-3 min-h-11 rounded-full border border-accent/60 px-4 font-semibold text-accent">
        Reintentar
      </button>
    </div>
  );
}

export function Cargando({ texto = 'Cargando la edición…' }: { texto?: string }) {
  return (
    <div aria-busy="true" className="space-y-3">
      <p className="sr-only">{texto}</p>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-40 animate-pulse rounded-2xl bg-surface/80" />
      ))}
    </div>
  );
}
