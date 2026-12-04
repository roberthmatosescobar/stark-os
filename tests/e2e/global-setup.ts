// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';

export default async function globalSetup() {
  const server = await startServer(8792);
  return () => server.stop();
}
