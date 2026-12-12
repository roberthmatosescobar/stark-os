import type { Env } from '../env';

let aplicado = false;

/**
 * Solo pruebas: corre el reloj del Worker `DESFASE_RELOJ_MS` milisegundos. El servidor de pruebas lo usa cerca de la
 * medianoche de Lima, para que los bloques que las pruebas mueven al pasado no caigan en el día anterior.
 * En producción la variable no existe y esta función no hace nada.
 */
export function relojDePruebas(env: Env): void {
  const desfase = Number(env.DESFASE_RELOJ_MS ?? 0);
  if (!desfase || aplicado) return;
  aplicado = true;
  const Real = Date;
  const ahoraReal = Real.now.bind(Real);
  class FechaDesfasada extends Real {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(ahoraReal() + desfase);
      else super(...(args as [string | number | Date]));
    }
    static now() {
      return ahoraReal() + desfase;
    }
  }
  globalThis.Date = FechaDesfasada as DateConstructor;
}
