// Falla si el build público contiene datos privados de prueba, códigos de alta o patrones de secretos.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dist = new URL('../../dist/', import.meta.url).pathname;
const forbidden = [
  { name: 'fixture privado', re: /FIXTURE-PRIVADO/ },
  { name: 'código de alta de prueba', re: /fixture-alta-\d{4}/ },
  { name: 'ENROLL_CODE con valor', re: /ENROLL_CODE\s*[:=]\s*['"][^'"]+/ },
  { name: 'token de GitHub', re: /\b(ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{20,}/ },
  { name: 'clave privada', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'clave de Google', re: /AIza[0-9A-Za-z_-]{30,}/ },
  { name: 'token de bot de Telegram', re: /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/ },
];

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const f = join(dir, n);
    return statSync(f).isDirectory() ? walk(f) : [f];
  });
}

const textFiles = walk(dist).filter((f) => /\.(html|js|css|json|webmanifest|txt|map)$|_headers$/.test(f));
const hits = [];
for (const file of textFiles) {
  const content = readFileSync(file, 'utf8');
  for (const { name, re } of forbidden) if (re.test(content)) hits.push(`${file.replace(dist, 'dist/')}: ${name}`);
}

if (hits.length) {
  console.error('Fugas encontradas en el build:\n' + hits.join('\n'));
  process.exit(1);
}
console.log(`Escaneo de fugas: ${textFiles.length} archivos revisados, sin hallazgos.`);
