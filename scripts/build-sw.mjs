// Genera dist/sw.js con la lista exacta de archivos del build y una versión única.
// Regla de privacidad: nunca se cachean /api/private ni /api/auth.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const skip = new Set(['sw.js', '_headers', 'robots.txt']);
const files = walk(dist)
  .map((f) => '/' + relative(dist, f).split('\\').join('/'))
  .filter((f) => !skip.has(f.slice(1)))
  // Las fuentes de alfabetos que la app no usa se descargan solo si hicieran falta.
  .filter((f) => !/(cyrillic|greek|vietnamese)/.test(f))
  .sort();

const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(dist, f)));
const version = `${pkg.version}-${hash.digest('hex').slice(0, 10)}`;

const sw = `/* STARK OS service worker · generado por scripts/build-sw.mjs */
const VERSION = ${JSON.stringify(version)};
const SHELL = 'stark-shell-' + VERSION;
const PUBLIC_DATA = 'stark-public'; // la última edición vista se conserva entre versiones para leer sin conexión
const IMAGES = 'stark-img'; // se conserva entre versiones
const PRECACHE = ${JSON.stringify(files)};
const NEVER_CACHE = ['/api/private/', '/api/auth/'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('stark-') && k !== SHELL && k !== PUBLIC_DATA && k !== IMAGES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'GET_VERSION') event.source && event.source.postMessage({ type: 'VERSION', version: VERSION });
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (NEVER_CACHE.some((p) => url.pathname.startsWith(p))) return; // red directa, sin caché

  if (url.pathname.startsWith('/api/public/imagen/')) {
    // Imágenes de noticias: primero la caché local, con un máximo de 150 para no llenar el teléfono.
    event.respondWith(
      caches.open(IMAGES).then((c) =>
        c.match(req).then(
          (hit) =>
            hit ||
            fetch(req).then((res) => {
              if (res.ok) {
                c.put(req, res.clone()).then(() => c.keys().then((k) => Promise.all(k.slice(0, Math.max(0, k.length - 150)).map((x) => c.delete(x)))));
              }
              return res;
            }),
        ),
      ),
    );
    return;
  }

  if (url.pathname.startsWith('/api/public/')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(PUBLIC_DATA).then((c) => c.put(req, copy)); }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || Response.json({ ok: false, offline: true }, { status: 503 }))),
    );
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match('/index.html')));
    return;
  }

  event.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
});
`;

writeFileSync(join(dist, 'sw.js'), sw);
writeFileSync(join(dist, 'version.json'), JSON.stringify({ version }) + '\n');
console.log(`sw.js generado · versión ${version} · ${files.length} archivos en precache`);
