import { useEffect, useState } from 'react';
import { api, type AuthState } from '../lib/api';
import { PruebaVoz } from '../components/PruebaVoz';

interface CacheInfo {
  name: string;
  entries: number;
  privateEntries: number;
}

function displayMode(): string {
  const nav = navigator as Navigator & { standalone?: boolean };
  if (window.matchMedia('(display-mode: standalone)').matches || nav.standalone) return 'standalone (app instalada)';
  return 'navegador';
}

async function swVersion(): Promise<string> {
  if (!('serviceWorker' in navigator)) return 'no disponible';
  const reg = await navigator.serviceWorker.getRegistration();
  const worker = reg?.active;
  if (!worker) return 'sin registrar todavía';
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve('activo (sin respuesta)'), 1500);
    navigator.serviceWorker.addEventListener(
      'message',
      (e) => {
        if (e.data?.type === 'VERSION') {
          clearTimeout(timer);
          resolve(e.data.version);
        }
      },
      { once: true },
    );
    worker.postMessage('GET_VERSION');
  });
}

async function cacheInfo(): Promise<CacheInfo[]> {
  if (!('caches' in window)) return [];
  const names = await caches.keys();
  return Promise.all(
    names.map(async (name) => {
      const keys = await (await caches.open(name)).keys();
      const privateEntries = keys.filter((r) => /\/api\/(private|auth)\//.test(new URL(r.url).pathname)).length;
      return { name, entries: keys.length, privateEntries };
    }),
  );
}

export function Diagnostico() {
  const [rows, setRows] = useState<[string, string][]>([]);
  const [caches_, setCaches] = useState<CacheInfo[]>([]);

  useEffect(() => {
    (async () => {
      const [sw, health, auth, cs] = await Promise.all([
        swVersion(),
        api.get<{ version: string }>('/api/public/health').then((h) => h.version).catch(() => 'sin conexión'),
        api.get<AuthState>('/api/auth/state').catch(() => null),
        cacheInfo(),
      ]);
      setRows([
        ['Modo', displayMode()],
        ['Versión de la app (servidor)', health],
        ['Service worker', sw],
        ['Conexión', navigator.onLine ? 'en línea' : 'sin conexión'],
        ['Sesión', auth ? (auth.authenticated ? 'iniciada' : 'sin sesión') : 'desconocida'],
        ['Passkeys en este navegador', 'PublicKeyCredential' in window ? 'admitidas' : 'no admitidas'],
        ['Pantalla', `${window.innerWidth} × ${window.innerHeight} px · ${window.devicePixelRatio}x`],
      ]);
      setCaches(cs);
    })();
  }, []);

  const leaked = caches_.reduce((n, c) => n + c.privateEntries, 0);

  return (
    <>
      <header className="pb-2 pt-6">
        <h1 className="font-display text-cifra font-semibold">Diagnóstico</h1>
        <p className="mt-1 text-muted">Datos técnicos para las pruebas. No muestra secretos.</p>
      </header>
      <dl className="mt-4 divide-y divide-white/10 rounded-2xl border border-white/10 bg-surface">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 px-6 py-4">
            <dt className="text-muted">{k}</dt>
            <dd className="text-right font-medium" data-testid={`diag-${k}`}>
              {v}
            </dd>
          </div>
        ))}
      </dl>
      <h2 className="mt-6 font-display text-sub font-semibold">Cachés locales</h2>
      <p className="mt-1 text-cuerpo" data-testid="diag-private-cache">
        {leaked === 0 ? 'Ninguna entrada privada ni de autenticación en caché.' : `ATENCIÓN: ${leaked} entradas privadas en caché.`}
      </p>
      <ul className="mt-4 space-y-2 text-cuerpo text-muted">
        {caches_.map((c) => (
          <li key={c.name}>
            {c.name}: {c.entries} entradas
          </li>
        ))}
      </ul>
      <PruebaVoz />
    </>
  );
}
