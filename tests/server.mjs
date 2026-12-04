// Levanta `wrangler dev` con una base D1 local y temporal, solo para pruebas.
// El código de alta es un FIXTURE de prueba; el real vive solo en los secretos del despliegue.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const TEST_ENROLL_CODE = 'fixture-alta-0001-prueba';

export async function startServer(port) {
  const url = `http://localhost:${port}`;
  // Un servidor anterior en el mismo puerto daría resultados falsos: se detiene la prueba.
  const busy = await fetch(`${url}/api/public/health`).then(() => true, () => false);
  if (busy) throw new Error(`El puerto ${port} ya está ocupado por otro servidor`);
  const persist = mkdtempSync(join(tmpdir(), 'stark-d1-'));
  const root = new URL('..', import.meta.url).pathname;
  writeFileSync(join(root, '.dev.vars'), `ENROLL_CODE=${TEST_ENROLL_CODE}\n`);
  const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' };
  execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'stark-os-db', '--local', '--persist-to', persist], {
    cwd: root,
    env,
    stdio: 'ignore',
  });
  const child = spawn('npx', ['wrangler', 'dev', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', persist], {
    cwd: root,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true, // grupo de procesos propio: al detenerlo se apagan también wrangler y workerd
  });
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(`${url}/api/public/health`);
      if (res.ok) break;
    } catch {
      /* todavía arrancando */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return {
    url,
    stop() {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        child.kill('SIGTERM');
      }
      rmSync(join(root, '.dev.vars'), { force: true });
      rmSync(persist, { recursive: true, force: true });
    },
  };
}
