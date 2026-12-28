// ARGOS, «el que todo lo ve»: búsqueda en los correos empresariales que ya leyó ARGOS Mail, en todos los buzones,
// y el hilo completo de la comunicación con una organización (correos de todo el equipo + facturas + abonos), en orden.
// Solo lectura sobre la base privada: no usa ninguna IA externa y nada de los correos sale de STARK OS.
import type { Env } from './env';

export const norm = (s: string) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const VACIAS = new Set(
  (
    'que cual cuales fue fueron era eran la el los las lo de del a al en con conmigo nosotros nos me mi mis yo tu su sus un una unos unas y o u e ' +
    'no si ya por para sobre ultima ultimo ultimos ultimas reciente recientes comunicacion comunicaciones correo correos mail mails email emails ' +
    'mensaje mensajes envio enviado enviada enviaron enviamos envie enviaba enviaban mando mandaron mande mandaba escribio escribieron escribi escribia ' +
    'respondio respondieron contesto busca buscar busco buscame encuentra encontrar dime dame muestra muestrame ver hay algun alguna alguno ' +
    'cuando donde quien quienes como caene argos hizo hace tiene tienen tenemos tenia le les se ha han hemos habia tenido hubo entre todo toda todos ' +
    'hoy ayer semana mes ano anio desde hasta este esta estos estas ese esa esto eso sido llego llegaron recibi recibimos recibio puedes podrias ' +
    'favor porfa x informacion info datos dijo dice decia paso pasaron sabes saber necesito quiero queria conversacion trato trataron pedia pedian ' +
    'pidio pidieron solicitaba solicitaron otro otra anterior anteriores antes previo previa primer primero primera inicial original ' +
    'mapeo mapea mapear cadena hilo hilos historial cronologia cronologico linea tiempo timeline completo completa haz hazme arma armame ' +
    'tenido sucesivamente estar tanto sirve luego ellos ellas flujo seguimiento pide piden pidan pidio donde mandan envian'
  ).split(/\s+/),
);
// Palabras de nombres de empresas o partes de dominio que no bastan para reconocer una organización.
const GENERICAS = new Set(
  'peru del de la las los y sa sac saa srl eirl sociedad anonima cerrada abierta grupo corporacion universidad empresa compania cia inc ltd group servicios internacional nacional'.split(' '),
);
const ETIQUETAS_DOMINIO_GENERICAS = new Set(
  'com pe org net edu gob mil co mx es us uk br cl ar www mail correo email info gmail hotmail outlook yahoo live icloud caene'.split(' '),
);

/** Raíz corta de una palabra (documentos → docum), para no depender de plurales ni conjugaciones. */
const raiz = (w: string) => (w.length >= 6 ? w.slice(0, 5) : w);
// Palabras que en los correos se dicen de otra forma («llenar» un formato = «diligenciarlo» o «completarlo»).
const GRUPOS_SINONIMOS = [
  ['llena', 'relle', 'dilig', 'compl'],
  ['pago', 'pagar', 'abono', 'abona', 'trans', 'depos'],
  ['factu', 'compr'],
  ['firma', 'firme', 'suscr'],
  ['reuni', 'citas', 'agend'],
];
export const variantes = (p: string) => GRUPOS_SINONIMOS.find((g) => g.includes(p)) ?? [p];

/** Patrón LIKE: en palabras de 4+ letras cada vocal vale por cualquier letra (tildes); se confirma luego en JS. */
const like = (p: string) => `%${p.length >= 4 ? p.replace(/[%_]/g, '').replace(/[aeiou]/g, '_') : p.replace(/[%_]/g, '')}%`;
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
  etiquetas: string[];
  adjuntos: { nombre: string; bytes: number | null; sha?: string }[];
  grupo?: string | null;
  dominio?: string | null;
};
export type Busqueda = {
  consulta: string;
  organizaciones: string[];
  grupos?: string[];
  dominios?: string[];
  palabras: string[];
  parcial: boolean;
  total: number;
  correos: CorreoHallado[];
  leido_hasta: string | null;
};

type Entendido = { grupos: string[]; dominios: string[]; contactos: string[]; nombres: string[]; palabras: string[]; originales: string[]; anio: number | null; anterior: boolean; primero: boolean };

const anioLima = () => Number(new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 4));

/** Organizaciones que nombra la consulta (por nombre, sigla o dominio de correo), palabras clave y año. */
async function entender(env: Env, consulta: string): Promise<Entendido> {
  const q = norm(consulta);
  const anio = Number(q.match(/\b(20\d{2})\b/)?.[1]) || (/\beste (ano|anio)\b/.test(q) ? anioLima() : null);
  const tokens = q
    .split(/[^a-z0-9ñ@.]+/)
    .map((w) => w.replace(/^\.+|\.+$/g, ''))
    .filter((w) => w.length >= 2 && !VACIAS.has(w) && !/^(19|20)\d{2}$/.test(w));
  const [orgs, clientes, dominiosOrg, dominiosCorreo] = await Promise.all([
    env.DB.prepare('SELECT grupo, nombre_comercial nombre FROM ar_org WHERE nombre_comercial IS NOT NULL').all<{ grupo: string; nombre: string }>(),
    env.DB.prepare('SELECT grupo, cliente nombre FROM ar_comprobante GROUP BY grupo, cliente').all<{ grupo: string; nombre: string }>(),
    env.DB.prepare('SELECT dominio, grupo FROM ar_dominio').all<{ dominio: string; grupo: string }>(),
    env.DB.prepare('SELECT dominio FROM ar_dominio_visto').all<{ dominio: string }>(),
  ]);
  const nombres = [...orgs.results, ...clientes.results].filter((o) => o.grupo && o.nombre);
  const etiquetas = (d: string) =>
    norm(d)
      .split('.')
      .filter((x) => x && !ETIQUETAS_DOMINIO_GENERICAS.has(x));
  const grupos = new Set<string>();
  const dominios = new Set<string>();
  const usadas: string[] = [];
  // Se normaliza una sola vez (el Worker gratuito tiene poco tiempo de CPU por consulta).
  const nombresN = nombres.map((o) => ({ grupo: o.grupo, palabras: norm(o.nombre).split(/[^a-z0-9ñ]+/).filter(Boolean), sigla: sigla(o.nombre) }));
  const domOrgN = dominiosOrg.results.map((x) => ({ grupo: x.grupo, d: norm(x.dominio), et: etiquetas(x.dominio) }));
  const domCorreoN = dominiosCorreo.results.map((x) => ({ d: norm(x.dominio), et: etiquetas(x.dominio) }));
  for (const tk of tokens) {
    const g = new Set<string>();
    const d = new Set<string>();
    for (const o of nombresN) {
      if (tk.length >= 2 && tk.length <= 5 && o.sigla === tk) g.add(o.grupo);
      else if (tk.length >= 3 && !GENERICAS.has(tk) && o.palabras.includes(tk)) g.add(o.grupo);
    }
    for (const x of domOrgN) if (x.et.includes(tk) || x.d === tk) g.add(x.grupo);
    for (const x of domCorreoN) if (x.et.includes(tk) || x.d === tk || tk.endsWith(`@${x.d}`)) d.add(x.d);
    // Una palabra que calza con demasiadas empresas o dominios no identifica a ninguna: queda como palabra clave.
    const okG = g.size > 0 && g.size <= 6;
    const okD = d.size > 0 && d.size <= 12;
    if (okG || okD) {
      if (okG) g.forEach((x) => grupos.add(x));
      if (okD) d.forEach((x) => dominios.add(x));
      usadas.push(tk);
    }
  }
  for (const x of dominiosOrg.results) if (grupos.has(x.grupo)) dominios.add(norm(x.dominio));
  // Personas de la empresa que escriben desde otro correo (p. ej. uno personal), según los contactos de ARGOS.
  const contactos = grupos.size
    ? (
        await env.DB.prepare(`SELECT DISTINCT lower(correo) correo FROM ar_contacto WHERE correo IS NOT NULL AND grupo IN (${[...grupos].map(() => '?').join(',')}) LIMIT 40`)
          .bind(...grupos)
          .all<{ correo: string }>()
      ).results
        .map((c) => c.correo)
        .filter((c) => c.includes('@') && ![...dominios].some((d) => c.endsWith(`@${d}`)))
    : [];
  const nombresOrg = grupos.size
    ? (
        await env.DB.prepare(`SELECT grupo, nombre_comercial FROM ar_org WHERE grupo IN (${[...grupos].map(() => '?').join(',')})`)
          .bind(...grupos)
          .all<{ grupo: string; nombre_comercial: string | null }>()
      ).results.map((o) => o.nombre_comercial || o.grupo)
    : [];
  return {
    grupos: [...grupos],
    dominios: [...dominios].slice(0, 20),
    contactos,
    nombres: nombresOrg.length ? nombresOrg : usadas.map((k) => k.toUpperCase()),
    palabras: tokens.filter((t) => !usadas.includes(t) && t.length >= 3).map(raiz),
    originales: tokens.filter((t) => !usadas.includes(t) && t.length >= 3),
    anio,
    anterior: /\b(anterior|antes|previo|previa|otro|otra)\b/.test(q),
    primero: /\b(primer|primero|primera|inicial|original|inicio)\b/.test(q),
  };
}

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
  etiquetas: string | null;
  masivo: number;
  message_id: string | null;
  n_adj: number;
  grupo?: string | null;
  dominio?: string | null;
};
const columnas = (largo: number) => `c.rowid rid, c.id, c.buzon, c.direccion, c.fecha, c.grupo, c.dominio, c.de_nombre, c.de_correo, c.para, c.asunto, c.extracto, c.responsable, c.etiquetas, c.masivo, c.message_id,
  substr(x.texto, 1, ${largo}) texto, x.adjuntos, (SELECT COUNT(*) FROM ar_correo_adjunto a WHERE a.correo_id = c.id) n_adj`;

// Los valores van escritos en la consulta (D1 admite como máximo 100 parámetros). Solo pasan valores con caracteres
// seguros; cualquier otro se descarta, así que nunca puede colarse una comilla.
const lit = (v: string, re: RegExp) => (re.test(v) ? `'${v}'` : null);
const SEGURO_DOMINIO = /^[a-z0-9.-]{1,120}$/;
const SEGURO_CORREO = /^[a-z0-9._+-]{1,80}@[a-z0-9.-]{1,120}$/;
const SEGURO_GRUPO = /^[A-Za-z0-9_-]{1,40}$/;
const SEGURO_LIKE = /^[a-z0-9ñ@._%-]{1,140}$/;
const lista = (vals: (string | null)[]) => vals.filter((v): v is string => !!v).join(',');

function filtroEntidad(e: Entendido) {
  const partes: string[] = [];
  const grupos = lista(e.grupos.map((g) => lit(g, SEGURO_GRUPO)));
  if (grupos) partes.push(`c.grupo IN (${grupos})`);
  const doms = e.dominios.filter((d) => SEGURO_DOMINIO.test(d));
  if (doms.length) {
    partes.push(`c.dominio IN (${lista(doms.map((d) => lit(d, SEGURO_DOMINIO)))})`);
    // También los correos con copia a alguien de ese dominio (p. ej. la respuesta de un socio con la empresa en copia).
    for (const d of doms) partes.push(`c.de_correo LIKE '%@${d}' OR c.para LIKE '%@${d}"%'`);
  }
  const contactos = e.contactos.filter((x) => SEGURO_CORREO.test(x));
  if (contactos.length) {
    partes.push(`c.de_correo IN (${lista(contactos.map((x) => lit(x, SEGURO_CORREO)))})`);
    for (const x of contactos) partes.push(`c.para LIKE '%"${x}"%'`);
  }
  return partes.length ? { sql: `(${partes.join(' OR ')})`, args: [] as unknown[] } : null;
}
const filtroAnio = (anio: number | null) => (anio ? { sql: 'c.fecha >= ? AND c.fecha < ?', args: [`${anio}-01-01`, `${anio + 1}-01-01`] } : null);

/** Expresiones SQL de una palabra (con sus sinónimos): dónde aparece. Todo se calcula en la base, no en el Worker. */
function aciertos(p: string) {
  const pats = variantes(p)
    .map((v) => like(v))
    .filter((l) => SEGURO_LIKE.test(l));
  const o = (campos: string[]) => (pats.length ? `(${pats.flatMap((l) => campos.map((c) => `${c} LIKE '${l}'`)).join(' OR ')})` : '0');
  const enAsunto = o(['c.asunto']);
  const enCuerpo = o(['x.texto', 'c.extracto']);
  const enAdj = pats.length
    ? `(${o(['x.adjuntos'])} OR EXISTS (SELECT 1 FROM ar_correo_adjunto a WHERE a.correo_id = c.id AND (${pats.map((l) => `a.nombre LIKE '${l}'`).join(' OR ')})))`
    : '0';
  const enGente = o(['c.de_nombre', 'c.de_correo', 'c.para', 'c.responsable']);
  return {
    calza: `(CASE WHEN ${enAsunto} OR ${enCuerpo} OR ${enAdj} OR ${enGente} THEN 1 ELSE 0 END)`,
    peso: `(CASE WHEN ${enAsunto} THEN 3 ELSE 0 END + CASE WHEN ${enCuerpo} THEN 2 ELSE 0 END + CASE WHEN ${enAdj} THEN 2 ELSE 0 END + CASE WHEN ${enGente} THEN 1 ELSE 0 END)`,
  };
}

type Liviana = { rid: number; id: string; buzon: string; fecha: string; masivo: number; message_id: string | null; cz: number };

/**
 * Candidatos ordenados por relevancia, calculada en D1: cuántas palabras calzan (lo principal), dónde aparecen,
 * si trae adjuntos, si es el original o una respuesta, y su antigüedad (lo de hace dos años solo gana si calza claramente mejor).
 */
async function candidatos(env: Env, conds: { sql: string; args: unknown[] }[], palabras: string[], minimo: number, limite = 60) {
  const ac = palabras.map(aciertos);
  const cz = ac.length ? ac.map((x) => x.calza).join(' + ') : '0';
  const ps = ac.length ? ac.map((x) => x.peso).join(' + ') : '0';
  const extra = `(CASE WHEN (x.adjuntos IS NOT NULL AND x.adjuntos != '[]') OR EXISTS (SELECT 1 FROM ar_correo_adjunto a WHERE a.correo_id = c.id) THEN 1.5 ELSE 0 END)
    - (CASE WHEN c.asunto LIKE 're:%' OR c.asunto LIKE 'rv:%' OR c.asunto LIKE 'fw%' THEN 0.5 ELSE 0 END)
    - (julianday('now') - julianday(c.fecha)) / 365.0 * 3`;
  const where = [...conds.map((c) => c.sql), ...(minimo > 0 ? [`(${cz}) >= ${Math.floor(minimo)}`] : [])].join(' AND ') || '1';
  const orden = ac.length ? `c.masivo ASC, puntos DESC, c.fecha DESC` : `c.masivo ASC, c.fecha DESC`;
  const r = await env.DB.prepare(
    `SELECT c.rowid rid, c.id, c.buzon, c.fecha, c.masivo, c.message_id, (${cz}) cz, ((${cz}) * 4 + ${ps} + ${extra}) puntos
       FROM ar_correo c LEFT JOIN ar_correo_texto x ON x.correo_id = c.id
      WHERE ${where} ORDER BY ${orden} LIMIT ?`,
  )
    .bind(...conds.flatMap((c) => c.args), limite)
    .all<Liviana>();
  return r.results;
}

async function filas(env: Env, conds: { sql: string; args: unknown[] }[], limite: number, orden = 'c.fecha DESC', largo = 8000) {
  const r = await env.DB.prepare(`SELECT ${columnas(largo)} FROM ar_correo c LEFT JOIN ar_correo_texto x ON x.correo_id = c.id WHERE ${conds.map((c) => c.sql).join(' AND ') || '1'} ORDER BY ${orden} LIMIT ?`)
    .bind(...conds.flatMap((c) => c.args), limite)
    .all<Fila>();
  return r.results;
}

const parse = <T>(s: string | null, d: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : d;
  } catch {
    return d;
  }
};

/** El mismo correo puede estar en varios buzones (todos en copia): se muestra una vez. */
function sinRepetir(lista: Fila[]) {
  const vistos = new Map<string, Fila & { buzones: string[] }>();
  for (const f of lista) {
    const k = f.message_id || f.id;
    const ya = vistos.get(k);
    if (ya) ya.buzones.includes(f.buzon) || ya.buzones.push(f.buzon);
    else vistos.set(k, { ...f, buzones: [f.buzon] });
  }
  return [...vistos.values()];
}

async function completar(env: Env, elegidos: (Fila & { buzones: string[] })[]): Promise<CorreoHallado[]> {
  const guardados: { correo_id: string; sha: string; nombre: string; bytes: number | null }[] = [];
  for (let i = 0; i < elegidos.length; i += 90) {
    const parte = elegidos.slice(i, i + 90);
    guardados.push(
      ...(
        await env.DB.prepare(
          `SELECT a.correo_id, a.sha, a.nombre, a.bytes FROM ar_correo_adjunto a JOIN ar_archivo f ON f.sha = a.sha AND f.completo = 1 WHERE a.correo_id IN (${parte.map(() => '?').join(',')})`,
        )
          .bind(...parte.map((f) => f.id))
          .all<{ correo_id: string; sha: string; nombre: string; bytes: number | null }>()
      ).results,
    );
  }
  return elegidos.map((f) => {
    const adj: CorreoHallado['adjuntos'] = guardados.filter((g) => g.correo_id === f.id).map((p) => ({ nombre: p.nombre, bytes: p.bytes, sha: p.sha }));
    for (const a of parse<{ nombre: string; bytes: number | null }[]>(f.adjuntos, [])) if (!adj.some((x) => norm(x.nombre) === norm(a.nombre))) adj.push(a);
    return {
      rid: f.rid,
      buzones: f.buzones,
      direccion: f.direccion,
      fecha: f.fecha,
      de_nombre: f.de_nombre,
      de_correo: f.de_correo,
      para: parse<string[]>(f.para, []),
      asunto: f.asunto,
      texto: (f.texto || f.extracto || '').trim(),
      masivo: f.masivo === 1,
      etiquetas: parse<string[]>(f.etiquetas, []),
      adjuntos: adj,
      grupo: f.grupo ?? null,
      dominio: f.dominio ?? null,
    };
  });
}

const leidoHasta = async (env: Env) => (await env.DB.prepare("SELECT MAX(fin) fin FROM ar_mail_corrida WHERE estado = 'ok'").first<{ fin: string | null }>())?.fin ?? null;

export async function buscarCorreos(env: Env, consulta: string, max = 5, opciones: { buzones?: string[]; desde?: string } = {}): Promise<Busqueda | null> {
  const e = await entender(env, consulta);
  const ent = filtroEntidad(e);
  // Solo los buzones de una persona (p. ej. «correos de Amira»): sus direcciones vienen de la base, nunca del texto.
  const bz = (opciones.buzones ?? []).filter((b) => SEGURO_CORREO.test(b));
  const deBuzon = bz.length ? { sql: `c.buzon IN (${bz.map((b) => `'${b}'`).join(',')})`, args: [] as unknown[] } : null;
  if (!ent && !e.palabras.length && !deBuzon) return null;
  const anio = filtroAnio(e.anio);
  const desde = opciones.desde && /^\d{4}-\d{2}-\d{2}$/.test(opciones.desde) ? { sql: 'c.fecha >= ?', args: [opciones.desde] as unknown[] } : null;
  const conds = [...(ent ? [ent] : []), ...(anio ? [anio] : []), ...(deBuzon ? [deBuzon] : []), ...(desde ? [desde] : [])];
  const n = e.palabras.length;
  let lista: Liviana[];
  let parcial = false;
  if (ent) {
    lista = await candidatos(env, conds, e.palabras, 0);
    if (n) parcial = !lista.some((f) => f.cz === n) && lista.some((f) => f.cz > 0);
  } else {
    lista = await candidatos(env, conds, e.palabras, n);
    if (!lista.length && n > 1) {
      lista = await candidatos(env, conds, e.palabras, Math.max(1, Math.ceil(n * 0.6)));
      parcial = lista.length > 0;
    }
  }
  if (!n && e.primero) lista.reverse();
  // El mismo correo puede estar en varios buzones (todos en copia): se muestra una vez.
  const vistos = new Map<string, Liviana & { buzones: string[] }>();
  for (const f of lista) {
    const k = f.message_id || f.id;
    const ya = vistos.get(k);
    if (ya) ya.buzones.includes(f.buzon) || ya.buzones.push(f.buzon);
    else vistos.set(k, { ...f, buzones: [f.buzon] });
  }
  let unicos = [...vistos.values()];
  // «El correo anterior»: sin palabras que lo distingan, es el que vino antes del más reciente.
  if (e.anterior && !n && unicos.length > 1) unicos = unicos.slice(1);
  // Con palabras clave, «Otros» muestra solo correos que también calzan (no cualquier correo de esa empresa).
  const elegidos = (n && unicos[0]?.cz ? [unicos[0], ...unicos.slice(1).filter((f) => f.cz > 0)] : unicos).slice(0, max);
  // Solo de los que se muestran se trae el texto (así el Worker no procesa cientos de correos).
  const completas = elegidos.length ? await filas(env, [{ sql: `c.id IN (${elegidos.map(() => '?').join(',')})`, args: elegidos.map((f) => f.id) }], max) : [];
  const ordenadas = elegidos
    .map((f) => {
      const fila = completas.find((x) => x.id === f.id);
      return fila ? { ...fila, buzones: f.buzones } : null;
    })
    .filter((x): x is Fila & { buzones: string[] } => !!x);
  const correos = await completar(env, ordenadas);
  return { consulta, organizaciones: e.nombres, grupos: e.grupos, dominios: e.dominios, palabras: e.originales, parcial, total: unicos.length, correos, leido_hasta: await leidoHasta(env) };
}

/** Un correo por su número interno (para «ver otro» desde el bot). */
export async function correoPorRid(env: Env, rid: number): Promise<CorreoHallado | null> {
  const f = (await filas(env, [{ sql: 'c.rowid = ?', args: [rid] }], 1))[0];
  if (!f) return null;
  return (await completar(env, [{ ...f, buzones: [f.buzon] }]))[0];
}

// ── Hilo de la comunicación con una organización ─────────────────────────────────────────────────────────────────
export type EventoHilo =
  | { tipo: 'correo'; fecha: string; correo: CorreoHallado }
  | { tipo: 'factura'; fecha: string; id: string; total_c: number; moneda: string; nc: boolean; sha: string | null }
  | { tipo: 'abono'; fecha: string; comprobante: string; monto_c: number | null; moneda: string | null; clase: string; estado: string };
export type Hilo = { organizaciones: string[]; anio: number; eventos: EventoHilo[]; correos: number; omitidos: number; leido_hasta: string | null };

/** Todos los correos con la organización, de todos los buzones (y sus facturas y abonos en ARGOS), del más antiguo al más reciente. */
export async function hiloOrganizacion(env: Env, consulta: string, maxCorreos = 150): Promise<Hilo | null> {
  const e = await entender(env, consulta);
  const ent = filtroEntidad(e);
  if (!ent) return null;
  const anio = e.anio ?? anioLima();
  // En el hilo basta el comienzo de cada correo (su primera idea): así el Worker procesa poco texto.
  const todos = sinRepetir(await filas(env, [ent, filtroAnio(anio)!, { sql: 'c.masivo = 0', args: [] }], 800, 'c.fecha ASC', 600));
  const elegidos = todos.slice(0, maxCorreos);
  const eventos: EventoHilo[] = (await completar(env, elegidos)).map((c) => ({ tipo: 'correo', fecha: c.fecha, correo: c }));
  if (e.grupos.length) {
    const marcas = e.grupos.map(() => '?').join(',');
    const rango = [`${anio}-01-01`, `${anio + 1}-01-01`];
    const comp = await env.DB.prepare(`SELECT id, tipo, fecha, moneda, total_c, archivo_sha FROM ar_comprobante WHERE grupo IN (${marcas}) AND fecha >= ? AND fecha < ? ORDER BY fecha`)
      .bind(...e.grupos, ...rango)
      .all<{ id: string; tipo: string; fecha: string; moneda: string; total_c: number; archivo_sha: string | null }>();
    for (const c of comp.results) eventos.push({ tipo: 'factura', fecha: `${c.fecha}T17:00:00Z`, id: c.id, total_c: c.total_c, moneda: c.moneda, nc: c.tipo === 'NC', sha: c.archivo_sha });
    const cobros = await env.DB.prepare(
      `SELECT b.comprobante_id, b.tipo, b.monto_c, b.moneda, b.fecha, b.estado FROM ar_cobro b JOIN ar_comprobante c ON c.id = b.comprobante_id
        WHERE c.grupo IN (${marcas}) AND b.estado != 'descartado' AND b.fecha >= ? AND b.fecha < ? ORDER BY b.fecha`,
    )
      .bind(...e.grupos, ...rango)
      .all<{ comprobante_id: string; tipo: string; monto_c: number | null; moneda: string | null; fecha: string; estado: string }>();
    for (const b of cobros.results)
      eventos.push({ tipo: 'abono', fecha: `${b.fecha}T17:00:01Z`, comprobante: b.comprobante_id, monto_c: b.monto_c, moneda: b.moneda, clase: b.tipo, estado: b.estado });
  }
  eventos.sort((a, b) => a.fecha.localeCompare(b.fecha));
  return { organizaciones: e.nombres, anio, eventos, correos: todos.length, omitidos: Math.max(0, todos.length - elegidos.length), leido_hasta: await leidoHasta(env) };
}

// ── Formato ──────────────────────────────────────────────────────────────────────────────────────────────────────
export const fechaLima = (iso: string) => {
  const d = new Date(Date.parse(iso) - 5 * 3600e3).toISOString();
  return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)} ${d.slice(11, 16)}`;
};
const kb = (b: number | null) => (b == null ? '' : b >= 1048576 ? ` (${(b / 1048576).toFixed(1)} MB)` : ` (${Math.max(1, Math.round(b / 1024))} KB)`);
const quien = (n: string | null, c: string | null) => (n && c ? `${n} <${c}>` : n || c || 'sin remitente');
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const nf = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dinero = (c: number | null, moneda: string | null) => (c == null ? 'monto no indicado' : `${moneda === 'USD' ? 'US$' : 'S/'} ${nf.format(c / 100)}`);
const urlArchivo = (env: Env, sha: string) => `${env.APP_URL ?? ''}/api/private/argos/archivo/${sha}`;

/** Botones bajo un correo: recibir sus adjuntos aquí mismo (para descargarlos o reenviarlos) y leerlo completo. */
export function botonesCorreo(c: CorreoHallado, largoMostrado = 1200) {
  const guardados = c.adjuntos.filter((a) => a.sha).length;
  const fila: { text: string; callback_data: string }[] = [];
  if (guardados) fila.push({ text: `📎 Enviarme los adjuntos (${guardados})`, callback_data: `aj:${c.rid}` });
  if (c.texto.length > largoMostrado) fila.push({ text: '📄 Correo completo', callback_data: `tx:${c.rid}` });
  return fila.length ? [fila] : [];
}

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
      const url = a.sha ? urlArchivo(env, a.sha) : null;
      const falta = /\.(docx?|xlsx?|pptx?)$/i.test(a.nombre) ? ' — ARGOS lo guardará en la próxima lectura' : ' — está solo en el correo';
      l.push(
        html && url
          ? `• <a href="${url}">${esc(a.nombre)}</a>${kb(a.bytes)} · <a href="${url}?descargar=1">descargar</a>`
          : `• ${x(a.nombre)}${kb(a.bytes)}${url ? ` — ${url}` : falta}`,
      );
    }
  } else l.push('', 'Sin adjuntos.');
  return l.join('\n');
}

export function textoBusqueda(r: Busqueda, env: Env, html: boolean) {
  const b = (s: string) => (html ? `<b>${s}</b>` : s);
  const x = html ? esc : (s: unknown) => String(s ?? '');
  const sobre = [r.organizaciones.join(', '), r.palabras.length ? `«${r.palabras.join(' ')}»` : ''].filter(Boolean).join(' · ');
  const pie = r.leido_hasta ? `\n\nARGOS leyó los buzones por última vez el ${fechaLima(r.leido_hasta)}; lo posterior aún no está.` : '';
  if (!r.correos.length) return `No encontré correos sobre ${x(sobre)} en los buzones que lee ARGOS.${pie}`;
  const l = [
    `${b(`📧 ${r.total === 1 ? 'Un correo' : `${r.total} correos`} sobre ${x(sobre)}`)}${r.parcial ? ' (calzan solo algunas de tus palabras)' : ''}. ${r.palabras.length ? 'El que mejor calza:' : 'El más reciente:'}`,
    '',
    detalleCorreo(r.correos[0], env, html, html ? 1200 : 2000),
  ];
  if (r.correos.length > 1) {
    l.push('', b('Otros:'));
    for (const c of r.correos.slice(1)) l.push(`• ${fechaLima(c.fecha).slice(0, 10)} · ${x(quien(c.de_nombre, c.de_correo))} · ${x(c.asunto || '(sin asunto)')}`);
  }
  return l.join('\n') + pie;
}

/** Primera idea del correo, sin saludo, en una línea. */
export function resumenCorto(texto: string, largo = 170) {
  const lineas = texto
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((l) => !/^(hola|estimad[oa]s?|buen[oa]s? (dias|días|tardes|noches)|querid[oa]s?|dear|hi|buenas)\b[^.!?]{0,60}[,:!]?$/i.test(l));
  const t = lineas.join(' ').replace(/\s+/g, ' ').trim();
  return t.length > largo ? `${t.slice(0, largo).trimEnd()}…` : t;
}
const nombreCorto = (n: string | null, correo: string | null) => n?.split(/\s+/).slice(0, 2).join(' ') || correo?.split('@')[0] || '—';
const destino = (c: CorreoHallado) => {
  const caene = c.para.filter((p) => p.endsWith('@caene.org.pe'));
  const externos = c.para.filter((p) => !p.endsWith('@caene.org.pe'));
  const lista = (c.direccion === 'saliente' ? externos : caene).length ? (c.direccion === 'saliente' ? externos : caene) : c.para;
  const base = lista.map((p) => p.split('@')[0]);
  return base.length > 2 ? `${base.slice(0, 2).join(', ')} y ${base.length - 2} más` : base.join(', ') || '—';
};
// Etapa del proceso con la empresa, según lo que ARGOS reconoció en el correo.
const ETAPAS: [RegExp, string][] = [
  [/\b(propuesta|brochure)/, 'propuesta'],
  [/\b(cotizaci)/, 'cotización'],
  [/\b(contrato|adenda)/, 'contrato'],
  [/\b(orden de (compra|servicio)|\boc\b|\bos\b|purchase order|\bpo\b)/, 'OC'],
  [/\b(hes|conformidad)/, 'HES'],
  [/\b(factura)/, 'factura'],
  [/\b(abono|transferencia|constancia de pago|deposito|pago realizado)/, 'pago'],
  [/\b(documentos|due diligence|formatos?|ficha (de )?proveedor|alta de proveedor)/, 'documentos'],
  [/\b(reunion|agenda|coordinaci)/, 'coordinación'],
];
export function etapas(c: CorreoHallado) {
  const t = norm(`${c.asunto ?? ''} ${c.adjuntos.map((a) => a.nombre).join(' ')}`);
  const out = new Set<string>(c.etiquetas.map((x) => ({ oc: 'OC', hes: 'HES', contrato: 'contrato', factura: 'factura', pago: 'pago' })[x] ?? '').filter(Boolean));
  for (const [re, n] of ETAPAS) if (re.test(t)) out.add(n);
  return [...out].slice(0, 3);
}

/** El hilo en líneas, listo para enviarse en uno o varios mensajes. */
export function lineasHilo(h: Hilo, env: Env, html: boolean): string[] {
  const b = (s: string) => (html ? `<b>${s}</b>` : s);
  const x = html ? esc : (s: unknown) => String(s ?? '');
  const facturas = h.eventos.filter((e) => e.tipo === 'factura').length;
  const abonos = h.eventos.filter((e) => e.tipo === 'abono').length;
  const personas = new Set<string>();
  const ellos = new Map<string, number>();
  for (const e of h.eventos)
    if (e.tipo === 'correo') {
      for (const bz of e.correo.buzones) personas.add(bz.split('@')[0]);
      const externos = e.correo.direccion === 'entrante' ? [e.correo.de_nombre || e.correo.de_correo || ''] : e.correo.para.filter((p) => !p.endsWith('@caene.org.pe'));
      for (const p of externos.filter(Boolean)) ellos.set(p, (ellos.get(p) ?? 0) + 1);
    }
  const top = [...ellos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n]) => n);
  const l = [
    b(`🧵 Hilo con ${x(h.organizaciones.join(', '))} · ${h.anio}`),
    `${h.correos} correos${h.omitidos ? ` (muestro los primeros ${h.correos - h.omitidos})` : ''}${facturas ? ` · ${facturas} comprobantes` : ''}${abonos ? ` · ${abonos} abonos` : ''}${personas.size ? ` · buzones de CAENE: ${x([...personas].join(', '))}` : ''}.`,
    ...(top.length ? [`De la empresa participan: ${x(top.join(', '))}${ellos.size > 8 ? ` y ${ellos.size - 8} más` : ''}.`] : []),
    '📤 enviado por CAENE · 📩 recibido · 🧾 comprobante · 💰 abono',
    '',
  ];
  if (!h.eventos.length) l.push('No hay correos ni movimientos con esa organización en ese año.');
  let mes = '';
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];
  for (const e of h.eventos) {
    const f = fechaLima(e.fecha);
    if (f.slice(3, 10) !== mes) {
      mes = f.slice(3, 10);
      l.push('', b(`— ${MESES[Number(f.slice(3, 5)) - 1]} —`));
    }
    if (e.tipo === 'correo') {
      const c = e.correo;
      const et = etapas(c);
      const res = resumenCorto(c.texto);
      const adj = c.adjuntos.slice(0, 4).map((a) => (html && a.sha ? `<a href="${urlArchivo(env, a.sha)}">${esc(a.nombre)}</a>` : x(a.nombre) + (a.sha && !html ? ` (${urlArchivo(env, a.sha)})` : '')));
      l.push(
        `${c.direccion === 'saliente' ? '📤' : '📩'} ${b(f.slice(0, 5))} ${x(nombreCorto(c.de_nombre, c.de_correo))} → ${x(destino(c))}${et.length ? ` · [${et.join(', ')}]` : ''}`,
        `   «${x(c.asunto || 'sin asunto')}»${res ? ` ${x(res)}` : ''}`,
        ...(adj.length ? [`   📎 ${adj.join(' · ')}${c.adjuntos.length > 4 ? ` y ${c.adjuntos.length - 4} más` : ''}`] : []),
      );
    } else if (e.tipo === 'factura') {
      const doc = `${e.nc ? 'Nota de crédito' : 'Factura'} ${e.id}`;
      l.push(`🧾 ${b(f.slice(0, 5))} ${b(html && e.sha ? `<a href="${urlArchivo(env, e.sha)}">${esc(doc)}</a>` : x(doc))} · ${dinero(e.total_c, e.moneda)}`);
    } else {
      l.push(`💰 ${b(f.slice(0, 5))} ${b(`${e.clase === 'detraccion' ? 'Detracción' : 'Abono'} de ${dinero(e.monto_c, e.moneda)}`)} a ${x(e.comprobante)}${e.estado === 'confirmado' ? '' : ' (por confirmar)'}`);
    }
  }
  if (h.leido_hasta) l.push('', `ARGOS leyó los buzones por última vez el ${fechaLima(h.leido_hasta)}.`);
  return l;
}

/** Junta líneas en mensajes de hasta `max` caracteres (Telegram admite 4096), sin cortar una línea. */
export function partir(lineas: string[], max = 3500) {
  const out: string[] = [];
  let actual = '';
  // Una línea más larga que el límite (un párrafo enorme) se corta en espacios.
  const piezas = lineas.flatMap((l) => {
    const out: string[] = [];
    let resto = l;
    while (resto.length > max) {
      const corte = resto.lastIndexOf(' ', max) > max * 0.5 ? resto.lastIndexOf(' ', max) : max;
      out.push(resto.slice(0, corte));
      resto = resto.slice(corte).trimStart();
    }
    out.push(resto);
    return out;
  });
  for (const l of piezas) {
    if (actual && actual.length + l.length + 1 > max) {
      out.push(actual);
      actual = '';
    }
    actual += (actual ? '\n' : '') + l;
  }
  if (actual) out.push(actual);
  return out;
}

/** ¿La pregunta es sobre correos o comunicaciones? */
export const preguntaDeCorreo = (texto: string) =>
  /\b(correos?|e-?mails?|mails?|comunicaci\w*|escribi\w*|envi[oó]|enviaron|enviamos|envi[eé]|enviaba\w*|mand[oó]|mandaron|respondi\w*|contest\w*|adjunt\w*|bandeja|buz[oó]n\w*)\b/.test(norm(texto));
/** ¿Pide el hilo o mapeo completo de la comunicación? */
export const preguntaDeHilo = (texto: string) => /\b(mapeo|mapea\w*|cadena|hilo|historial|cronolog\w*|linea de tiempo|timeline|toda la comunicacion|todos los correos|flujo)\b/.test(norm(texto));
