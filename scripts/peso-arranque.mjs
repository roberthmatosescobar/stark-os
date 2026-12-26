// Control de peso del arranque: suma lo que index.html carga al abrir (JS de entrada, CSS y precargas) y falla si
// supera la referencia en más de 5 KB. Si un aumento es a propósito, actualiza la referencia en peso-arranque.json.
import { readFileSync, statSync } from 'node:fs';

const dist = new URL('../dist/', import.meta.url).pathname;
const ref = JSON.parse(readFileSync(new URL('./peso-arranque.json', import.meta.url), 'utf8'));
const html = readFileSync(dist + 'index.html', 'utf8');
const archivos = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]))];
const total = archivos.reduce((s, f) => s + statSync(dist + f.slice(1)).size, 0);
const margen = 5 * 1024;
console.log(`Peso de arranque: ${(total / 1024).toFixed(1)} KB (referencia ${(ref.bytes / 1024).toFixed(1)} KB, margen 5 KB)`);
for (const f of archivos) console.log(`  ${f} ${(statSync(dist + f.slice(1)).size / 1024).toFixed(1)} KB`);
if (total > ref.bytes + margen) {
  console.error('El arranque creció más de 5 KB. Carga lo nuevo bajo demanda o actualiza la referencia si es a propósito.');
  process.exit(1);
}
