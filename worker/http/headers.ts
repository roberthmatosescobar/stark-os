/** Cabeceras comunes a todas las respuestas de la API. */
const BASE: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

export type Surface = 'public' | 'private' | 'auth';

export function json(data: unknown, init: { status?: number; surface: Surface; headers?: HeadersInit }): Response {
  const headers = new Headers(init.headers);
  for (const [k, v] of Object.entries(BASE)) headers.set(k, v);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  // Lo privado y la autenticación nunca se guardan en cachés intermedias ni del navegador.
  headers.set('Cache-Control', init.surface === 'public' ? 'public, max-age=60' : 'no-store');
  if (init.surface !== 'public') headers.set('Vary', 'Cookie');
  return new Response(JSON.stringify(data), { status: init.status ?? 200, headers });
}

export function error(status: number, code: string, surface: Surface, message: string): Response {
  return json({ ok: false, error: code, message }, { status, surface });
}

/** Respuesta en texto plano (para el Atajo de iPhone, que muestra el cuerpo tal cual en una notificación). */
export function texto(mensaje: string, status = 200): Response {
  const headers = new Headers();
  for (const [k, v] of Object.entries(BASE)) headers.set(k, v);
  headers.set('Content-Type', 'text/plain; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  return new Response(mensaje, { status, headers });
}
