// Prueba las imágenes de la última edición con las mismas cabeceras que usa el Worker y con otras variantes,
// para saber por qué un medio no entrega su imagen. Uso: node scripts/probar-imagenes.mjs
import { readFileSync, appendFileSync } from 'node:fs';

const { articulos } = JSON.parse(readFileSync('ediciones/ultima.json', 'utf8'));
const variantes = {
  worker: { Accept: 'image/avif,image/webp,image/jpeg,image/png', 'User-Agent': 'STARK-OS-worker' },
  ingesta: { Accept: 'image/avif,image/webp,image/jpeg,image/png', 'User-Agent': 'Mozilla/5.0 (compatible; STARK-OS/0.2; +https://github.com/roberthmatosescobar/stark-os)' },
  sinAvif: { Accept: 'image/webp,image/jpeg,image/png,*/*;q=0.5', 'User-Agent': 'Mozilla/5.0 (compatible; STARK-OS/0.2; +https://github.com/roberthmatosescobar/stark-os)' },
};
const filas = [];
for (const a of articulos.filter((x) => x.imagen && (x.portada || x.destacada))) {
  const r = { medio: a.medio };
  for (const [nombre, headers] of Object.entries(variantes)) {
    try {
      const res = await fetch(a.imagen, { headers, redirect: 'follow', signal: AbortSignal.timeout(10_000) });
      const cuerpo = await res.arrayBuffer();
      r[nombre] = `${res.status} ${res.headers.get('content-type')} ${cuerpo.byteLength}`;
    } catch (e) {
      r[nombre] = `error ${e.message}`;
    }
  }
  filas.push(r);
  console.log(JSON.stringify(r));
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, '```\n' + filas.map((f) => JSON.stringify(f)).join('\n') + '\n```\n');
