// ARGOS Mail · Respaldo cifrado semanal en tu Google Drive (carpeta sincronizada de Google Drive para escritorio).
// Todo se cifra AQUÍ, en tu laptop, con AES-256-GCM y una clave que solo existe en tu config.json (y donde tú la guardes).
// Google Drive solo recibe archivos cifrados: sin la clave no se pueden leer. Nada de esto pasa por el repositorio.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const MAGIA = Buffer.from('ARGOS1\n');
export const TABLAS = ['ar_comprobante', 'ar_importacion', 'ar_revision', 'ar_org', 'ar_documento', 'ar_obligacion', 'ar_contacto', 'ar_dominio', 'ar_correo', 'ar_correo_adjunto', 'ar_correo_texto', 'ar_mail_corrida', 'ar_cobro', 'ar_archivo', 'ar_archivo_texto', 'ar_atendido'];
const PENDIENTE = 'pendiente.txt'; // marca de un respaldo con PDF por bajar
const CONSERVAR = 8; // copias semanales de los datos que se guardan (unos dos meses)

export const nuevaClave = () => randomBytes(32).toString('base64');
const clave = (b64) => {
  const k = Buffer.from(String(b64 ?? ''), 'base64');
  if (k.length !== 32) throw new Error('La clave de respaldo no es válida (debe tener 32 bytes en base64).');
  return k;
};

/** Cifra (gzip + AES-256-GCM): MAGIA | iv(12) | etiqueta(16) | datos. */
export function cifrar(datos, claveB64) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', clave(claveB64), iv);
  const cuerpo = Buffer.concat([c.update(gzipSync(datos)), c.final()]);
  return Buffer.concat([MAGIA, iv, c.getAuthTag(), cuerpo]);
}

export function descifrar(buf, claveB64) {
  if (!buf.subarray(0, MAGIA.length).equals(MAGIA)) throw new Error('No es un respaldo de ARGOS.');
  const o = MAGIA.length;
  const d = createDecipheriv('aes-256-gcm', clave(claveB64), buf.subarray(o, o + 12));
  d.setAuthTag(buf.subarray(o + 12, o + 28));
  return gunzipSync(Buffer.concat([d.update(buf.subarray(o + 28)), d.final()]));
}

/** Carpeta de Google Drive para escritorio en esta laptop (la de config.json manda). */
export function carpetaDrive(conf) {
  if (conf?.respaldo?.carpeta) return conf.respaldo.carpeta;
  const posibles = ['G:\\Mi unidad', 'G:\\My Drive', join(homedir(), 'Google Drive', 'Mi unidad'), join(homedir(), 'Google Drive', 'My Drive'), join(homedir(), 'Mi unidad'), join(homedir(), 'My Drive')];
  const base = posibles.find((p) => existsSync(p));
  return base ? join(base, 'ARGOS-respaldo') : null;
}

const hoy = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);

/** ¿Toca respaldar? Una vez por semana (o si se pide con --respaldo). */
export function tocaRespaldo(carpeta, ahora = Date.now()) {
  if (!carpeta || !existsSync(carpeta)) return true;
  const copias = readdirSync(carpeta).filter((n) => /^datos-\d{4}-\d{2}-\d{2}\.argos$/.test(n));
  if (!copias.length) return true;
  // Si el último respaldo dejó PDF sin bajar (un corte de red o del servidor), se completa en la próxima lectura.
  if (existsSync(join(carpeta, PENDIENTE))) return true;
  const ultima = copias.sort().at(-1).slice(6, 16);
  return ahora - Date.parse(ultima) >= 6.5 * 864e5;
}

/**
 * Hace el respaldo: todas las tablas de ARGOS (por páginas) en un archivo «datos-AAAA-MM-DD.argos» y cada PDF nuevo
 * en «archivos/<huella>.argos». Lo ya respaldado no se vuelve a bajar. Devuelve un resumen.
 * api(ruta, cuerpo) → JSON; bajar(sha) → Buffer.
 */
export async function hacerRespaldo({ api, bajar, carpeta, claveB64, log = () => {} }) {
  mkdirSync(join(carpeta, 'archivos'), { recursive: true });
  const tablas = {};
  for (const t of TABLAS) {
    tablas[t] = [];
    let desde = 0;
    for (let vuelta = 0; vuelta < 10_000; vuelta++) {
      const r = await api('/api/argos-mail/respaldo', { tabla: t, desde });
      tablas[t].push(...r.filas);
      if (r.siguiente == null) break;
      desde = r.siguiente;
    }
  }
  const datos = Buffer.from(JSON.stringify({ version: 1, creado: new Date().toISOString(), tablas }));
  const nombre = `datos-${hoy()}.argos`;
  writeFileSync(join(carpeta, nombre), cifrar(datos, claveB64));
  // PDF: solo los que faltan en Drive.
  const ya = new Set(readdirSync(join(carpeta, 'archivos')).map((n) => n.replace(/\.argos$/, '')));
  let nuevos = 0,
    fallidos = 0,
    desde = '';
  for (let vuelta = 0; vuelta < 1000; vuelta++) {
    const r = await api('/api/argos-mail/respaldo/archivos', { desde });
    for (const a of r.archivos) {
      if (ya.has(a.sha)) continue;
      // Un PDF que no baja (corte de red o del servidor) no detiene el respaldo: se anota y se reintenta después.
      let b = null;
      for (let i = 1; i <= 2 && !b; i++) b = await bajar(a.sha).catch(() => null);
      if (!b) {
        fallidos++;
        continue;
      }
      writeFileSync(join(carpeta, 'archivos', `${a.sha}.argos`), cifrar(b, claveB64));
      nuevos++;
    }
    if (r.siguiente == null) break;
    desde = r.siguiente;
  }
  // Se conservan las últimas copias semanales de los datos (los PDF no se borran nunca).
  const copias = readdirSync(carpeta)
    .filter((n) => /^datos-\d{4}-\d{2}-\d{2}\.argos$/.test(n))
    .sort();
  for (const viejo of copias.slice(0, Math.max(0, copias.length - CONSERVAR))) rmSync(join(carpeta, viejo));
  if (fallidos) writeFileSync(join(carpeta, PENDIENTE), `${fallidos} PDF por bajar (${new Date().toISOString()})\n`);
  else rmSync(join(carpeta, PENDIENTE), { force: true });
  const filas = Object.fromEntries(Object.entries(tablas).map(([k, v]) => [k, v.length]));
  log(`Respaldo cifrado en ${carpeta}: ${nombre} (${Math.round(statSync(join(carpeta, nombre)).size / 1024)} KB), ${nuevos} PDF nuevos${fallidos ? `, ${fallidos} por bajar (se completan en la próxima lectura)` : ''}.`);
  return { nombre, filas, pdf_nuevos: nuevos, pdf_pendientes: fallidos };
}

/** Restaura un respaldo en una carpeta local (descifrado): datos.json y los PDF con su nombre original. */
export function restaurar({ carpeta, claveB64, destino, fecha }) {
  const copias = readdirSync(carpeta)
    .filter((n) => /^datos-\d{4}-\d{2}-\d{2}\.argos$/.test(n))
    .sort();
  const elegido = fecha ? `datos-${fecha}.argos` : copias.at(-1);
  if (!elegido || !copias.includes(elegido)) throw new Error('No encontré ese respaldo en la carpeta.');
  const datos = JSON.parse(descifrar(readFileSync(join(carpeta, elegido)), claveB64).toString('utf8'));
  mkdirSync(join(destino, 'pdf'), { recursive: true });
  writeFileSync(join(destino, 'datos.json'), JSON.stringify(datos, null, 1));
  let pdf = 0;
  for (const a of datos.tablas.ar_archivo ?? []) {
    const f = join(carpeta, 'archivos', `${a.sha}.argos`);
    if (!existsSync(f)) continue;
    const nombre = `${String(a.nombre).replace(/[\\/:*?"<>|]/g, '_').slice(0, 100)}-${a.sha.slice(0, 8)}${/\.\w{2,4}$/.test(a.nombre) ? '' : '.pdf'}`;
    writeFileSync(join(destino, 'pdf', nombre), descifrar(readFileSync(f), claveB64));
    pdf++;
  }
  return { respaldo: elegido, tablas: Object.fromEntries(Object.entries(datos.tablas).map(([k, v]) => [k, v.length])), pdf };
}
