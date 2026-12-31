// Diseño 2.0 · Luz ambiental. Automático: con el iPhone en modo oscuro, siempre oscuro; con el modo claro,
// claro de 6:00 a 19:00 y oscuro de noche (por la hora del celular). También se puede fijar claro u oscuro.
export type PreferenciaTema = 'auto' | 'claro' | 'oscuro';
const CLAVE = 'stark-tema';
export const NOCHE_DESDE = 19;
export const DIA_DESDE = 6;

export function preferencia(): PreferenciaTema {
  try {
    const v = localStorage.getItem(CLAVE);
    return v === 'claro' || v === 'oscuro' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function temaEfectivo(p = preferencia(), ahora = new Date()): 'claro' | 'oscuro' {
  if (p !== 'auto') return p;
  const sistemaOscuro = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  if (sistemaOscuro) return 'oscuro';
  const h = ahora.getHours();
  return h >= DIA_DESDE && h < NOCHE_DESDE ? 'claro' : 'oscuro';
}

export function aplicarTema() {
  const t = temaEfectivo();
  const raiz = document.documentElement;
  if (raiz.dataset.tema !== t) raiz.dataset.tema = t;
  for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) m.content = t === 'claro' ? '#F5F1EA' : '#0F1013';
}

export function guardarPreferencia(p: PreferenciaTema) {
  try {
    if (p === 'auto') localStorage.removeItem(CLAVE);
    else localStorage.setItem(CLAVE, p);
  } catch {
    /* sin almacenamiento: queda solo en esta sesión */
  }
  aplicarTema();
  window.dispatchEvent(new Event('stark-tema'));
}

/** Revisa la hora cada minuto y sigue los cambios del modo del iPhone. */
export function vigilarTema() {
  aplicarTema();
  setInterval(aplicarTema, 60_000);
  if (typeof matchMedia === 'function') matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', aplicarTema);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && aplicarTema());
}
