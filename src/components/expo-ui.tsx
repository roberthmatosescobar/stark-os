// EXPO · piezas de interfaz compartidas entre sus pantallas.
import { useState, type ReactNode } from 'react';
import type { EstadoExpo } from '../lib/expo';

export const boton = 'min-h-11 rounded-full border border-white/20 px-4 text-[15px] font-semibold hover:border-accent/60 disabled:opacity-45';
export const botonFuerte = 'min-h-11 rounded-full bg-accent px-4 text-[15px] font-semibold text-bg disabled:opacity-45';
export const campo = 'mt-1 block w-full rounded-xl border border-white/15 bg-bg px-3 py-2 text-[16px] text-ink';
export const tarjeta = 'rounded-2xl border border-white/10 bg-surface p-4';
export const enlace = 'text-[14px] font-semibold text-accent';
export type Hacer = (fn: () => Promise<EstadoExpo>, ok?: string) => Promise<boolean>;
export type Props = { datos: EstadoExpo; hacer: Hacer; ocupado: boolean };

export function Seccion({ titulo, children, extra }: { titulo: string; children: ReactNode; extra?: ReactNode }) {
  return (
    <section aria-label={titulo} className="mt-6">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h2 className="text-[12px] font-semibold uppercase tracking-[0.16em] text-muted">{titulo}</h2>
        {extra}
      </div>
      {children}
    </section>
  );
}

export function Copiar({ texto, etiqueta = 'Copiar' }: { texto: string; etiqueta?: string }) {
  const [hecho, setHecho] = useState(false);
  return (
    <button
      type="button"
      className={boton}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          setHecho(true);
          setTimeout(() => setHecho(false), 2500);
        } catch {
          setHecho(false);
        }
      }}
    >
      {hecho ? 'Copiado ✓' : etiqueta}
    </button>
  );
}

/** Texto de ayuda corto bajo un título. */
export const Ayuda = ({ children }: { children: ReactNode }) => <p className="mb-2.5 text-[14px] text-muted">{children}</p>;
