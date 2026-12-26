// ARGOS, «el que todo lo ve»: búsqueda en los correos empresariales que ya leyó ARGOS Mail, en todos los buzones.
// Responde con fecha, buzón, remitente, destinatarios, asunto, lo que dice el correo y sus adjuntos.
// Solo lectura sobre la base privada: no usa ninguna IA externa y nada de los correos sale de STARK OS.
import type { Env } from './env';

export const norm = (s: string) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const VACIAS = new Set(
  (
    'que cual cuales fue fueron era la el los las lo de del a al en con conmigo nosotros nos me mi mis yo tu su sus un una unos unas y o u ' +
    'por para sobre ultima ultimo ultimos ultimas reciente recientes comunicacion comunicaciones correo correos mail mails email emails ' +
    'mensaje mensajes envio enviado enviada enviaron enviamos envie mando mandaron mande escribio escribieron escribi respondio respondieron ' +
    'contesto busca buscar busco encuentra encontrar dime dame muestra muestrame ver hay algun alguna alguno si es son cuando donde quien quienes ' +
    'como caene argos hizo tiene tienen tenemos le les se ha han hemos tenido hubo entre todo toda todos hoy ayer semana mes ano anio desde hasta ' +
    'este esta ese esa esto eso sido llego recibi recibimos recibio puedes podrias favor porfa x informacion info datos dijo dice decia ' +
    'paso pasaron sabes saber necesito quiero conversacion hilo trato trataron'
  ).split(/\s+/),
);
// Palabras de nombres de empresas que no bastan para reconocer una organización.
const GENERICAS = new Set(
  'peru del de la las los y sa sac saa srl eirl sociedad anonima cerrada abierta grupo corporacion universidad empresa compania cia inc ltd group servicios internacional nacional'.split(' '),
);

/** Patrón LIKE tolerante a tildes: cada vocal vale por cualquier letra (luego se confirma en JS). */
const like = (palabra: string) => `%${palabra.replace(/[%_]/g, '').replace(/[aeiou]/g, '_')}%`;
const sigla = (nombre: string) =>
  norm(nombre)
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !GENERICAS.has(w))
    .map((w) => w[0])
    .join('');

export type CorreoHallado = {
  rid: number;
  buzones: string[];
  direccion: string;
  fecha: string;
  de_nombre: string | null;
  de_correo: string | null;
  para: string[];
  asunto: string | null;
  texto: string;
  masivo: boolean;
  adjuntos: { nombre: string; bytes: number | null; sha?: string }[];
};
export type Busqueda = {
  consulta: string;
  organizaciones: string[];
  palabras: string[];
  parcial: boolean;
  total: number;
  correos: CorreoHallado[];
  leido_hasta: string | null;
};

/** Organizaciones que nombra la consulta (por nombre, sigla o dominio) y las palabras que quedan. */
async function entender(env: Env, consulta: string) {
  const tokens = norm(consulta)
    .split(/[^a-z0-9ñ@.]+/)
    .map((w) => w.replace(/^\.+|\.+$/g, ''))
    .filter((w) => w.length >= 2 && !VACIAS.has(w));
  const [orgs, clientes, dominios] = await Promise.all([
    env.DB.prepare('SELECT grupo, nombre_comercial nombre FROM ar_org WHERE nombre_comercial IS NOT NULL').all<{ grupo: string; nombre: string }>(),
    env.DB.prepare('SELECT grupo, cliente nombre FROM ar_comprobante GROUP BY grupo, cliente').all<{ grupo: string; nombre: string }>(),
    env.DB.prepare('SELECT dominio, grupo FROM ar_dominio').all<{ dominio: string; grupo: string }>(),
  ]);
  const nombres = [...orgs.results, ...clientes.results].filter((o) => o.grupo && o.nombre);
  const grupos = new Set<string>();
  const usadas = new Set<string>();
  for (const tk of tokens) {
    const hall = new Set<string>();
    for (const d of dominios.results) {
      const raiz = norm(d.dominio).split('.')[0];
      if (raiz === tk || norm(d.dominio) === tk || tk.endsWith(`@${norm(d.dominio)}`)) hall.add(d.grupo);
    }
    for (const o of nombres) {
      const palabras = norm(o.nombre).split(/[^a-z0-9ñ]+/).filter(Boolean);
      if (tk.length >= 2 && tk.length <= 5 && sigla(o.nombre) === tk) hall.add(o.grupo);
      else if (tk.length >= 3 && !GENERICAS.has(tk) && palabras.includes(tk)) hall.add(o.grupo);
      else if (norm(o.nombre) === tk) hall.add(o.grupo);
    }
    // Una palabra que calza con demasiadas empresas no identifica a ninguna: queda como palabra de búsqueda.
    if (hall.size && hall.size <= 6) {
      hall.forEach((g) => grupos.add(g));
      usadas.add(tk);
    }
  }
  const doms = dominios.results.filter((d) => grupos.has(d.grupo)).map((d) => norm(d.dominio));
  return { grupos: [...grupos], dominios: doms, palabras: tokens.filter((t) => !usadas.has(t)) };
}

const CAMPOS = ['c.asunto', 'c.extracto', 'x.texto', 'x.adjuntos', 'c.de_nombre', 'c.de_correo', 'c.para', 'c.responsable'];

function condicionPalabra(p: string) {
  const l = like(p);
  return {
    sql: `(${CAMPOS.map((c) => `${c} LIKE ?`).join(' OR ')} OR EXISTS (SELECT 1 FROM ar_correo_adjunto a WHERE a.correo_id = c.id AND a.nombre LIKE ?))`,
    args: [...CAMPOS.map(() => l), l],
  };
}

const contiene = (hay: string, p: string) => (p.length <= 3 ? new RegExp(`(^|[^a-z0-9ñ])${p.replace(/[.@]/g, '\\$&')}([^a-z0-9ñ]|$)`).test(hay) : hay.includes(p));

type Fila = {
  rid: number;
  id: string;
  buzon: string;
  direccion: string;
  fecha: string;
  de_nombre: string | null;
  de_correo: string | null;
  para: string | null;
  asunto: string | null;
  extracto: string | null;
  texto: string | null;
  adjuntos: string | null;
  responsable: string | null;
  masivo: number;
  message_id: string | null;
};

async function consultar(env: Env, filtroOrg: { sql: string; args: unknown[] } | null, palabras: string[], modo: 'y' | 'o') {
  const conds: string[] = [];
  const args: unknown[] = [];
  if (filtroOrg) {
    conds.push(filtroOrg.sql);
    args.push(...filtroOrg.args);
  }
  if (palabras.length) {
    const partes = palabras.map(condicionPalabra);
    conds.push(`(${partes.map((p) => p.sql).join(modo === 'y' ? ' AND ' : ' OR ')})`);
    partes.forEach((p) => args.push(...p.args));
  }
  const r = await env.DB.prepare(
    `SELECT c.rowid rid, c.id, c.buzon, c.direccion, c.fecha, c.de_nombre, c.de_correo, c.para, c.asunto, c.extracto, c.responsable, c.masivo, c.message_id,
            x.texto, x.adjuntos
       FROM ar_correo c LEFT JOIN ar_correo_texto x ON x.correo_id = c.id
      WHERE ${conds.join(' AND ')}
      ORDER BY c.masivo ASC, c.fecha DESC LIMIT 80`,
  )
    .bind(...args)
    .all<Fila>();
  // Confirmación sin tildes ni mayúsculas (el LIKE es solo un primer filtro).
  return r.results.filter((f) => {
    if (!palabras.length) return true;
    const hay = norm([f.asunto, f.extracto, f.texto, f.adjuntos, f.de_nombre, f.de_correo, f.para, f.responsable].join(' '));
    const ok = palabras.map((p) => contiene(hay, p));
    return modo === 'y' ? ok.every(Boolean) : ok.some(Boolean);
  });
}

const parse = <T>(s: string | null, d: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : d;
  } catch {
    return d;
  }
};

/** Busca en los correos de ARGOS. Devuelve los más recientes primero (los correos masivos al final). */
export async function buscarCorreos(env: Env, consulta: string, max = 5): Promise<Busqueda | null> {
  const e = await entender(env, consulta);
  if (!e.grupos.length && !e.palabras.length) return null;
  const filtroOrg = e.grupos.length
    ? {
        sql: `(c.grupo IN (${e.grupos.map(() => '?').join(',')})${e.dominios.length ? ` OR c.dominio IN (${e.dominios.map(() => '?').join(',')})` : ''})`,
        args: [...e.grupos, ...e.dominios],
      }
    : null;
  let filas = await consultar(env, filtroOrg, e.palabras, 'y');
  let parcial = false;
  if (!filas.length && e.palabras.length > 1) {
    filas = await consultar(env, filtroOrg, e.palabras, 'o');
    parcial = filas.length > 0;
  }
  // El mismo correo puede estar en varios buzones (todos en copia): se muestra una vez.
  const vistos = new Map<string, Fila & { buzones: string[] }>();
  for (const f of filas) {
    const k = f.message_id || f.id;
    const ya = vistos.get(k);
    if (ya) ya.buzones.includes(f.buzon) || ya.buzones.push(f.buzon);
    else vistos.set(k, { ...f, buzones: [f.buzon] });
  }
  const unicos = [...vistos.values()];
  const elegidos = unicos.slice(0, max);
  const guardados = elegidos.length
    ? (
        await env.DB.prepare(
          `SELECT correo_id, sha, nombre, bytes FROM ar_correo_adjunto WHERE correo_id IN (${elegidos.map(() => '?').join(',')})`,
        )
          .bind(...elegidos.map((f) => f.id))
          .all<{ correo_id: string; sha: string; nombre: string; bytes: number | null }>()
      ).results
    : [];
  const correos: CorreoHallado[] = elegidos.map((f) => {
    const pdfs = guardados.filter((g) => g.correo_id === f.id);
    const lista = parse<{ nombre: string; bytes: number | null }[]>(f.adjuntos, []);
    const adj: CorreoHallado['adjuntos'] = pdfs.map((p) => ({ nombre: p.nombre, bytes: p.bytes, sha: p.sha }));
    for (const a of lista) if (!adj.some((x) => norm(x.nombre) === norm(a.nombre))) adj.push(a);
    return {
      rid: f.rid,
      buzones: f.buzones,
      direccion: f.direccion,
      fecha: f.fecha,
      de_nombre: f.de_nombre,
      de_correo: f.de_correo,
      para: parse<string[]>(f.para, []),
      asunto: f.asunto,
      texto: (f.texto ?? f.extracto ?? '').trim(),
      masivo: f.masivo === 1,
      adjuntos: adj,
    };
  });
  const corrida = await env.DB.prepare("SELECT MAX(fin) fin FROM ar_mail_corrida WHERE estado = 'ok'").first<{ fin: string | null }>();
  const nombresOrg = e.grupos.length
    ? (
        await env.DB.prepare(`SELECT grupo, nombre_comercial FROM ar_org WHERE grupo IN (${e.grupos.map(() => '?').join(',')})`)
          .bind(...e.grupos)
          .all<{ grupo: string; nombre_comercial: string | null }>()
      ).results.map((o) => o.nombre_comercial || o.grupo)
    : [];
  return { consulta, organizaciones: nombresOrg.length ? nombresOrg : e.grupos, palabras: e.palabras, parcial, total: unicos.length, correos, leido_hasta: corrida?.fin ?? null };
}

/** Un correo por su número interno (para «ver otro» desde el bot). */
export async function correoPorRid(env: Env, rid: number): Promise<CorreoHallado | null> {
  const f = await env.DB.prepare(
    `SELECT c.rowid rid, c.id, c.buzon, c.direccion, c.fecha, c.de_nombre, c.de_correo, c.para, c.asunto, c.extracto, c.masivo, x.texto, x.adjuntos
       FROM ar_correo c LEFT JOIN ar_correo_texto x ON x.correo_id = c.id WHERE c.rowid = ?`,
  )
    .bind(rid)
    .first<Fila>();
  if (!f) return null;
  const pdfs = (await env.DB.prepare('SELECT sha, nombre, bytes FROM ar_correo_adjunto WHERE correo_id = ?').bind(f.id).all<{ sha: string; nombre: string; bytes: number | null }>()).results;
  const adj: CorreoHallado['adjuntos'] = pdfs.map((p) => ({ ...p }));
  for (const a of parse<{ nombre: string; bytes: number | null }[]>(f.adjuntos, [])) if (!adj.some((x) => norm(x.nombre) === norm(a.nombre))) adj.push(a);
  return {
    rid: f.rid,
    buzones: [f.buzon],
    direccion: f.direccion,
    fecha: f.fecha,
    de_nombre: f.de_nombre,
    de_correo: f.de_correo,
    para: parse<string[]>(f.para, []),
    asunto: f.asunto,
    texto: (f.texto ?? f.extracto ?? '').trim(),
    masivo: f.masivo === 1,
    adjuntos: adj,
  };
}

// ── Formato ──────────────────────────────────────────────────────────────────────────────────────────────────────
export const fechaLima = (iso: string) => {
  const d = new Date(Date.parse(iso) - 5 * 3600e3).toISOString();
  return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)} ${d.slice(11, 16)}`;
};
const kb = (b: number | null) => (b == null ? '' : b >= 1048576 ? ` (${(b / 1048576).toFixed(1)} MB)` : ` (${Math.max(1, Math.round(b / 1024))} KB)`);
const quien = (n: string | null, c: string | null) => (n && c ? `${n} <${c}>` : n || c || 'sin remitente');
const esc = (s: unknown) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

/** Detalle de un correo. html = para Telegram; si no, texto plano (JARVIS). */
export function detalleCorreo(c: CorreoHallado, env: Env, html: boolean, largo = 1500) {
  const b = (s: string) => (html ? `<b>${s}</b>` : s);
  const x = html ? esc : (s: unknown) => String(s ?? '');
  const cuerpo = c.texto.length > largo ? `${c.texto.slice(0, largo).trimEnd()}…` : c.texto;
  const l = [
    `${b('Fecha:')} ${fechaLima(c.fecha)} (hora de Lima) · ${c.direccion === 'saliente' ? 'enviado por CAENE' : 'recibido'}${c.masivo ? ' · correo masivo' : ''}`,
    `${b('Buzón:')} ${x(c.buzones.join(', '))}`,
    `${b('De:')} ${x(quien(c.de_nombre, c.de_correo))}`,
    `${b('Para:')} ${x(c.para.slice(0, 8).join(', ') || '—')}${c.para.length > 8 ? ` y ${c.para.length - 8} más` : ''}`,
    `${b('Asunto:')} ${x(c.asunto || '(sin asunto)')}`,
    '',
    cuerpo ? x(cuerpo) : html ? '<i>(sin texto guardado todavía)</i>' : '(sin texto guardado todavía)',
  ];
  if (c.adjuntos.length) {
    l.push('', b(`Adjuntos (${c.adjuntos.length}):`));
    for (const a of c.adjuntos.slice(0, 12)) {
      const url = a.sha ? `${env.APP_URL ?? ''}/api/private/argos/archivo/${a.sha}` : null;
      l.push(html && url ? `• <a href="${url}">${esc(a.nombre)}</a>${kb(a.bytes)}` : `• ${a.nombre}${kb(a.bytes)}${url ? ` — ${url}` : ' — está en el correo'}`);
    }
  } else l.push('', 'Sin adjuntos.');
  return l.join('\n');
}

export function textoBusqueda(r: Busqueda, env: Env, html: boolean) {
  const b = (s: string) => (html ? `<b>${s}</b>` : s);
  const x = html ? esc : (s: unknown) => String(s ?? '');
  const sobre = [r.organizaciones.length ? r.organizaciones.join(', ') : '', r.palabras.length ? `«${r.palabras.join(' ')}»` : ''].filter(Boolean).join(' · ');
  const pie = r.leido_hasta ? `\n\nARGOS leyó los buzones por última vez el ${fechaLima(r.leido_hasta)}; lo posterior aún no está.` : '';
  if (!r.correos.length) return `No encontré correos sobre ${x(sobre)} en los buzones que lee ARGOS.${pie}`;
  const l = [
    `${b(`📧 ${r.total === 1 ? 'Un correo' : `${r.total} correos`} sobre ${x(sobre)}`)}${r.parcial ? ' (con solo algunas de tus palabras)' : ''}. El más reciente:`,
    '',
    detalleCorreo(r.correos[0], env, html, html ? 1200 : 2000),
  ];
  if (r.correos.length > 1) {
    l.push('', b('Otros recientes:'));
    for (const c of r.correos.slice(1)) l.push(`• ${fechaLima(c.fecha).slice(0, 10)} · ${x(quien(c.de_nombre, c.de_correo))} · ${x(c.asunto || '(sin asunto)')}`);
  }
  return l.join('\n') + pie;
}

/** ¿La pregunta es sobre correos o comunicaciones? */
export const preguntaDeCorreo = (texto: string) =>
  /\b(correos?|e-?mails?|mails?|comunicaci\w*|escribi\w*|envi[oó]|enviaron|enviamos|envi[eé]|mand[oó]|mandaron|respondi\w*|contest\w*|adjunt\w*|bandeja|buz[oó]n\w*)\b/.test(norm(texto));
