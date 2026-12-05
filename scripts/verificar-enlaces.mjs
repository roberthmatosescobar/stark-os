// Comprueba que cada recurso de la Academia responde y guarda la fecha de verificación.
// Uso: node scripts/verificar-enlaces.mjs src/data/academia-ruta.json [--escribir]  (también sirve para src/data/catalogo.json)
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';

const archivo = process.argv[2] ?? 'src/data/academia-ruta.json';
const escribir = process.argv.includes('--escribir');
const datos = JSON.parse(readFileSync(archivo, 'utf8'));
const UA = 'Mozilla/5.0 (compatible; STARK-OS/0.4; +https://github.com/roberthmatosescobar/stark-os)';

function recursos(d) {
  const lista = [];
  for (const s of d.semanas ?? []) for (const l of s.lecciones ?? []) lista.push(l);
  for (const l of d.recursos ?? []) lista.push(l);
  for (const it of d.items ?? []) for (const f of it.fuentes ?? []) lista.push(f);
  // Normativa de IA: cada norma y los plazos enlazan a su fuente oficial.
  for (const f of d.fases ?? []) for (const it of f.items ?? []) lista.push(it.fuente);
  if (d.plazos?.fuente) lista.push(d.plazos.fuente);
  return lista;
}

async function comprobar(url) {
  for (const metodo of ['HEAD', 'GET']) {
    try {
      const res = await fetch(url, { method: metodo, redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'text/html,*/*' }, signal: AbortSignal.timeout(20_000) });
      if (res.ok) return { ok: true, status: res.status, final: res.url };
      if (metodo === 'GET') return { ok: false, status: res.status, final: res.url };
    } catch (e) {
      if (metodo === 'GET') return { ok: false, status: 0, error: e.message };
    }
  }
}

const hoy = new Date().toISOString().slice(0, 10);
const filas = [];
let fallos = 0;
for (const r of recursos(datos)) {
  const c = await comprobar(r.url);
  if (c.ok) r.verificado = hoy;
  else fallos++;
  filas.push(`${c.ok ? 'OK ' : 'MAL'} ${c.status} ${r.url}${c.final && c.final !== r.url ? ` → ${c.final}` : ''}${c.error ? ` (${c.error})` : ''}`);
}
console.log(filas.join('\n'));
console.log(`\n${filas.length - fallos} de ${filas.length} enlaces responden.`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, '```\n' + filas.join('\n') + '\n```\n');
if (escribir && !datos.fases) writeFileSync(archivo, JSON.stringify(datos, null, 1) + '\n');
process.exitCode = fallos ? 1 : 0;
