// ARGOS Mail · recepción de lo que trae el lector de la laptop. No usa la sesión con passkey (corre solo de madrugada):
// se autentica con ARGOS_MAIL_TOKEN (secreto del despliegue y de la laptop), comparado en tiempo constante.
// El lector ya filtró lo personal: aquí llegan encabezados, un extracto corto y adjuntos empresariales.
import { comprobantesDeCorreo } from './argos-ubl';
import type { Env } from './env';
import { error, json } from './http/headers';
import { guardarArchivo, recibirTextos, servirArchivo } from './argos';
import { guardarTrozo, leerParte, PARTE } from './argos-almacen';
import { procesarCuerpo, textosPendientes } from './argos-cobranza-db';
import { marcarRevisada, propuestasPendientes, reemplazarPropuesta } from './argos-propuestas';
import { claveHilo, datosDeFirma, dominioEmpresa } from './argos-seguimiento';
import { avisarArgos } from './argos-bot';

const iso = () => new Date().toISOString();
const MIMES: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const mimeDeNombre = (nombre: string) => MIMES[nombre.toLowerCase().split('.').pop() ?? ''] ?? 'application/pdf';
const OFFICE_LIKE = ['.doc"', '.docx"', '.xls"', '.xlsx"', '.ppt"', '.pptx"'];
const t = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

async function tokenValido(request: Request, env: Env): Promise<boolean> {
  const esperado = env.ARGOS_MAIL_TOKEN;
  const h = request.headers.get('Authorization') ?? '';
  if (!esperado || esperado.length < 32 || !h.startsWith('Bearer ')) return false;
  const [a, b] = await Promise.all(
    [h.slice(7), esperado].map(async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))),
  );
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

export async function grupoDeDominio(env: Env, dominio: string | null): Promise<string | null> {
  if (!dominio) return null;
  const r = await env.DB.prepare('SELECT grupo FROM ar_dominio WHERE dominio = ?').bind(dominio).first<{ grupo: string }>();
  return r?.grupo ?? null;
}

const fechaCorta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/**
 * Cargo y teléfono del remitente desde la firma (la firma no se guarda). Se queda con el correo más reciente y nunca
 * cambia lo que el dueño escribió a mano. Si el remitente es de una empresa conocida y no estaba, se agrega con su fuente.
 */
async function contactoDesdeFirma(env: Env, d: { correo: string; nombre: string | null; firma: string | null; fecha: string; grupo: string | null }) {
  const { cargo, telefono } = datosDeFirma(d.firma, d.nombre);
  const fecha = new Date(d.fecha).toISOString();
  const fuente = `firma del correo del ${fechaCorta(fecha)}`;
  const ya = await env.DB.prepare('SELECT id, cargo_fecha, cargo_manual FROM ar_contacto WHERE lower(correo) = ? LIMIT 1').bind(d.correo).first<{ id: string; cargo_fecha: string | null; cargo_manual: number }>();
  if (ya) {
    if (ya.cargo_manual || !(cargo || telefono) || (ya.cargo_fecha && ya.cargo_fecha >= fecha)) return;
    await env.DB.prepare('UPDATE ar_contacto SET cargo = COALESCE(?, cargo), telefono = COALESCE(?, telefono), cargo_fuente = ?, cargo_fecha = ? WHERE id = ?')
      .bind(cargo, telefono, fuente, fecha, ya.id)
      .run();
    return;
  }
  if (!d.grupo || !d.nombre || d.nombre.includes('@')) return;
  await env.DB.prepare(
    'INSERT INTO ar_contacto (id, grupo, nombre, cargo, correo, telefono, fuente, cargo_fuente, cargo_fecha, creado) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',
  )
    .bind(`auto-${d.correo}`.slice(0, 60), d.grupo, d.nombre, cargo, d.correo, telefono, `Remitente de correos de la empresa (desde el ${fechaCorta(fecha)})`, cargo || telefono ? fuente : null, cargo || telefono ? fecha : null, new Date().toISOString())
    .run();
}

/** Texto propio del correo y lista de todos sus adjuntos (solo nombre y tamaño). */
function filaTexto(id: string, b: Record<string, unknown>) {
  const texto = t(b.texto, 8000);
  const lista = (Array.isArray(b.adjuntos_lista) ? b.adjuntos_lista : [])
    .slice(0, 40)
    .map((a) => a as Record<string, unknown>)
    .map((a) => ({ nombre: t(a.nombre, 200), bytes: Number.isFinite(Number(a.bytes)) ? Number(a.bytes) : null }))
    .filter((a) => a.nombre);
  if (!texto && !lista.length) return null;
  return (env: Env) =>
    env.DB.prepare(
      'INSERT INTO ar_correo_texto (correo_id, texto, adjuntos, office) VALUES (?,?,?,1) ON CONFLICT(correo_id) DO UPDATE SET texto = excluded.texto, adjuntos = excluded.adjuntos, office = 1',
    ).bind(id, texto, JSON.stringify(lista));
}

async function guardarMensaje(env: Env, b: Record<string, unknown>) {
  const buzon = t(b.buzon, 120)?.toLowerCase();
  const carpeta = t(b.carpeta, 200);
  const uid = Number(b.uid);
  const fecha = t(b.fecha, 40);
  const direccion = b.direccion === 'saliente' ? 'saliente' : 'entrante';
  if (!buzon || !buzon.endsWith('@caene.org.pe') || !carpeta || !Number.isInteger(uid) || uid < 1 || !fecha || Number.isNaN(Date.parse(fecha)))
    return { error: 'Mensaje incompleto.' };
  const para = (Array.isArray(b.para) ? b.para : []).slice(0, 30).map((x) => String(x).toLowerCase().slice(0, 160));
  const deCorreo = t(b.de_correo, 160)?.toLowerCase() ?? null;
  // Dominio externo principal: del remitente si entra; del primer destinatario externo si sale.
  const dominio = direccion === 'entrante' ? dominioEmpresa(deCorreo) : (para.map(dominioEmpresa).find(Boolean) ?? null);
  const grupo = await grupoDeDominio(env, dominio);
  const asunto = t(b.asunto, 300);
  const id = `${buzon}|${carpeta}|${uid}`;
  const adjuntos = (Array.isArray(b.adjuntos) ? b.adjuntos : []).slice(0, 30) as Record<string, unknown>[];
  const etiquetas = (Array.isArray(b.etiquetas) ? b.etiquetas : []).slice(0, 10).map((x) => String(x).slice(0, 20));
  const stmts = [
    env.DB.prepare(
      `INSERT INTO ar_correo (id, buzon, responsable, carpeta, uid, message_id, in_reply_to, hilo, direccion, fecha, de_nombre, de_correo, para, dominio, grupo, asunto, extracto, etiquetas, masivo, creado)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`,
    ).bind(
      id,
      buzon,
      t(b.responsable, 60),
      carpeta,
      uid,
      t(b.message_id, 300),
      t(b.in_reply_to, 300),
      claveHilo(asunto, dominio),
      direccion,
      new Date(fecha).toISOString(),
      t(b.de_nombre, 120),
      deCorreo,
      JSON.stringify(para),
      dominio,
      grupo,
      asunto,
      t(b.extracto, 600),
      JSON.stringify(etiquetas),
      b.masivo === true ? 1 : 0,
      iso(),
    ),
  ];
  if (dominio) stmts.push(env.DB.prepare('INSERT OR IGNORE INTO ar_dominio_visto (dominio) VALUES (?)').bind(dominio));
  const textoCorreo = filaTexto(id, b);
  if (textoCorreo) stmts.push(textoCorreo(env));
  const validos = adjuntos.filter((a) => typeof a.sha === 'string' && /^[0-9a-f]{64}$/.test(a.sha) && t(a.nombre, 200));
  // Propuesta aligerada: si esa misma propuesta (por su huella original) ya está guardada, se reutiliza (no se duplica).
  for (const a of validos) {
    if (typeof a.sha_original !== 'string' || !/^[0-9a-f]{64}$/.test(a.sha_original)) continue;
    const ya = await env.DB.prepare('SELECT sha FROM ar_archivo WHERE sha_original = ? AND completo = 1 LIMIT 1').bind(a.sha_original).first<{ sha: string }>();
    if (ya) a.sha = ya.sha;
  }
  for (const a of validos)
    stmts.push(
      env.DB.prepare('INSERT INTO ar_correo_adjunto (correo_id, sha, nombre, mime, bytes) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING').bind(
        id,
        a.sha,
        t(a.nombre, 200),
        t(a.mime, 100),
        Number.isFinite(Number(a.bytes)) ? Number(a.bytes) : null,
      ),
    );
  // Si el correo se vuelve a leer (le faltaba un PDF), se quitan los adjuntos que nunca llegaron completos y se anotan los de ahora.
  stmts.splice(1, 0, env.DB.prepare('DELETE FROM ar_correo_adjunto WHERE correo_id = ? AND sha NOT IN (SELECT sha FROM ar_archivo WHERE completo = 1)').bind(id));
  await env.DB.batch(stmts);
  if (direccion === 'entrante' && b.masivo !== true && deCorreo) await contactoDesdeFirma(env, { correo: deCorreo, nombre: t(b.de_nombre, 120), firma: t(b.firma, 800), fecha, grupo });
  // Aviso de pago escrito en el cuerpo del correo (sin PDF): se lee con las mismas reglas conservadoras.
  if (direccion === 'entrante' && etiquetas.includes('pago')) {
    const cuerpo = t(b.cuerpo, 4000) ?? t(b.extracto, 600);
    if (cuerpo) await procesarCuerpo(env, { id, grupo, fecha: new Date(fecha).toISOString(), asunto }, cuerpo);
  }
  const shas = validos.map((a) => String(a.sha));
  const ya = shas.length
    ? new Set(
        (
          await env.DB.prepare(`SELECT sha FROM ar_archivo WHERE completo = 1 AND sha IN (${shas.map(() => '?').join(',')})`)
            .bind(...shas)
            .all<{ sha: string }>()
        ).results.map((r) => r.sha),
      )
    : new Set<string>();
  return { id, grupo, adjuntos_faltantes: shas.filter((s) => !ya.has(s)) };
}

/** Lo que entra en el respaldo (nunca otras tablas de STARK OS). Los PDF van aparte, uno por archivo. */
export const TABLAS_RESPALDO = [
  'ar_comprobante',
  'ar_importacion',
  'ar_revision',
  'ar_org',
  'ar_documento',
  'ar_obligacion',
  'ar_contacto',
  'ar_dominio',
  'ar_correo',
  'ar_correo_adjunto',
  'ar_correo_texto',
  'ar_mail_corrida',
  'ar_cobro',
  'ar_archivo',
  'ar_archivo_texto',
  'ar_atendido',
] as const;

export async function rutasArgosMail(request: Request, env: Env, path: string): Promise<Response | null> {
  if (!path.startsWith('/api/argos-mail/')) return null;
  if (!(await tokenValido(request, env))) return error(401, 'unauthorized', 'private', 'Token de ARGOS Mail no válido.');
  const ok = (d: Record<string, unknown>) => json({ ok: true, ...d }, { surface: 'private' });
  const sub = path.slice('/api/argos-mail'.length);
  const body = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;

  if (sub === '/mensaje' && request.method === 'POST') {
    const r = await guardarMensaje(env, await body());
    return 'error' in r ? error(400, 'invalid', 'private', String(r.error)) : ok(r);
  }
  // Trozo de un archivo grande: /archivo/<huella>/parte/<n> (X-Partes = total de trozos).
  const trozo = sub.match(/^\/archivo\/([0-9a-f]{64})\/parte\/(\d{1,3})$/);
  if (trozo && request.method === 'PUT') {
    const n = Number(trozo[2]),
      total = Number(request.headers.get('X-Partes'));
    const datos = new Uint8Array(await request.arrayBuffer());
    if (!Number.isInteger(total) || total < 1 || total > 20 || n >= total || !datos.length || datos.length > PARTE)
      return error(400, 'invalid', 'private', 'Trozo no válido.');
    const so = request.headers.get('X-Sha-Original');
    const shaOriginal = so && /^[0-9a-f]{64}$/.test(so) ? so : null;
    const nombre = (decodeURIComponent(request.headers.get('X-Nombre') ?? '') || `${trozo[1].slice(0, 12)}.pdf`).replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 120);
    const r = await guardarTrozo(env, {
      sha: trozo[1],
      n,
      total,
      datos,
      nombre,
      mime: mimeDeNombre(nombre),
      origen: 'correo',
      shaOriginal,
      bytesOriginal: shaOriginal ? Number(request.headers.get('X-Bytes-Original')) || null : null,
    });
    return ok(r);
  }
  // Correos guardados a los que les falta algún PDF (por un error al subirlo): la laptop los vuelve a leer.
  if (sub === '/faltantes' && request.method === 'POST') {
    const b = await body();
    const buzon = typeof b.buzon === 'string' ? b.buzon.toLowerCase().slice(0, 120) : '';
    const r = await env.DB.prepare(
      `SELECT DISTINCT c.carpeta, c.uid FROM ar_correo_adjunto a JOIN ar_correo c ON c.id = a.correo_id
       LEFT JOIN ar_archivo f ON f.sha = a.sha AND f.completo = 1
       WHERE c.buzon = ? AND f.sha IS NULL LIMIT 300`,
    )
      .bind(buzon)
      .all<{ carpeta: string; uid: number }>();
    return ok({ correos: r.results });
  }
  const arch = sub.match(/^\/archivo\/([0-9a-f]{64})$/);
  if (arch && request.method === 'PUT') {
    const r = await guardarArchivo(env, arch[1], request, 'correo');
    return r instanceof Response ? r : ok(r);
  }
  // Respaldo cifrado (lo cifra la laptop antes de dejarlo en tu Google Drive): lectura por páginas, solo tablas de ARGOS.
  if (sub === '/respaldo' && request.method === 'POST') {
    const b = await body();
    const tabla = TABLAS_RESPALDO.find((x) => x === b.tabla);
    if (!tabla) return error(400, 'invalid', 'private', 'Tabla no válida.');
    const desde = Number.isInteger(b.desde) ? Number(b.desde) : 0;
    const limite = Math.min(Math.max(Number(b.limite) || 500, 1), tabla === 'ar_archivo_texto' || tabla === 'ar_correo_texto' ? 200 : 1000);
    const r = await env.DB.prepare(`SELECT rowid AS _fila, * FROM ${tabla} WHERE rowid > ? ORDER BY rowid LIMIT ?`).bind(desde, limite).all<Record<string, unknown>>();
    const filas = r.results.map(({ _fila, ...x }) => x);
    return ok({ tabla, filas, siguiente: r.results.length === limite ? Number(r.results.at(-1)!._fila) : null });
  }
  if (sub === '/respaldo/archivos' && request.method === 'POST') {
    const b = await body();
    const desde = typeof b.desde === 'string' && /^[0-9a-f]{0,64}$/.test(b.desde) ? b.desde : '';
    const r = await env.DB.prepare('SELECT sha, bytes FROM ar_archivo WHERE completo = 1 AND sha > ? ORDER BY sha LIMIT 500').bind(desde).all<{ sha: string; bytes: number }>();
    return ok({ archivos: r.results, siguiente: r.results.length === 500 ? r.results.at(-1)!.sha : null });
  }
  if (arch && request.method === 'GET') return servirArchivo(env, arch[1], false);
  // Descarga por trozos (respaldo y aligerado en la laptop): cada pedido lee una sola fila, así nunca se pasa del
  // tiempo de cálculo del plan gratuito. X-Partes dice cuántos trozos tiene el archivo.
  if (trozo && request.method === 'GET') {
    const a = await env.DB.prepare('SELECT partes, almacen FROM ar_archivo WHERE sha = ? AND completo = 1').bind(trozo[1]).first<{ partes: number; almacen: number | null }>();
    const datos = a ? await leerParte(env, trozo[1], a.almacen, Number(trozo[2])) : null;
    if (!a || !datos) return error(404, 'not_found', 'private', 'Ese trozo no está en ARGOS.');
    return new Response(datos, { headers: { 'Content-Type': 'application/octet-stream', 'X-Partes': String(a.partes), 'Cache-Control': 'private, no-store' } });
  }
  if (sub === '/propuestas/pendientes' && request.method === 'POST') return ok({ propuestas: await propuestasPendientes(env) });
  if (sub === '/propuestas/reemplazar' && request.method === 'POST') {
    const b = await body();
    const hex = (x: unknown) => (typeof x === 'string' && /^[0-9a-f]{64}$/.test(x) ? x : null);
    const v = hex(b.viejo),
      n = hex(b.nuevo);
    if (!v || !n || v === n) return error(400, 'invalid', 'private', 'Huellas no válidas.');
    const r = await reemplazarPropuesta(env, v, n);
    return 'error' in r ? error(400, 'invalid', 'private', String(r.error)) : ok(r);
  }
  if (sub === '/propuestas/revisada' && request.method === 'POST') {
    const b = await body();
    if (typeof b.sha === 'string' && /^[0-9a-f]{64}$/.test(b.sha)) await marcarRevisada(env, b.sha);
    return ok({});
  }
  // Correos ya guardados que aún no tienen su texto (leídos antes de esta mejora): la laptop los completa de a pocos.
  if (sub === '/sin-texto' && request.method === 'POST') {
    const b = await body();
    const buzon = t(b.buzon, 120)?.toLowerCase();
    const carpeta = t(b.carpeta, 200);
    const limite = Math.min(500, Math.max(1, Number(b.limite) || 200));
    if (!buzon || !carpeta) return error(400, 'invalid', 'private', 'Falta el buzón o la carpeta.');
    const r = await env.DB.prepare(
      'SELECT c.uid FROM ar_correo c WHERE c.buzon = ? AND c.carpeta = ? AND NOT EXISTS (SELECT 1 FROM ar_correo_texto x WHERE x.correo_id = c.id) ORDER BY c.uid DESC LIMIT ?',
    )
      .bind(buzon, carpeta, limite)
      .all<{ uid: number }>();
    return ok({ uids: r.results.map((x) => x.uid) });
  }
  // Correos con Word, Excel o PowerPoint que ARGOS aún no guardó (leídos cuando solo se guardaban los PDF).
  if (sub === '/sin-office' && request.method === 'POST') {
    const b = await body();
    const buzon = t(b.buzon, 120)?.toLowerCase();
    const carpeta = t(b.carpeta, 200);
    const limite = Math.min(500, Math.max(1, Number(b.limite) || 200));
    if (!buzon || !carpeta) return error(400, 'invalid', 'private', 'Falta el buzón o la carpeta.');
    const r = await env.DB.prepare(
      `SELECT c.uid FROM ar_correo c JOIN ar_correo_texto x ON x.correo_id = c.id
        WHERE c.buzon = ? AND c.carpeta = ? AND x.office IS NULL AND (${OFFICE_LIKE.map(() => 'lower(x.adjuntos) LIKE ?').join(' OR ')})
        ORDER BY c.uid DESC LIMIT ?`,
    )
      .bind(buzon, carpeta, ...OFFICE_LIKE.map((e) => `%${e}%`), limite)
      .all<{ uid: number }>();
    return ok({ uids: r.results.map((x) => x.uid) });
  }
  // Adjuntos útiles de un correo que ARGOS ya tiene: se anotan y se devuelve cuáles faltan subir.
  if (sub === '/adjuntos-correo' && request.method === 'POST') {
    const b = await body();
    const buzon = t(b.buzon, 120)?.toLowerCase();
    const carpeta = t(b.carpeta, 200);
    const uid = Number(b.uid);
    if (!buzon || !carpeta || !Number.isInteger(uid) || uid < 1) return error(400, 'invalid', 'private', 'Correo incompleto.');
    const id = `${buzon}|${carpeta}|${uid}`;
    if (!(await env.DB.prepare('SELECT 1 FROM ar_correo WHERE id = ?').bind(id).first())) return ok({ adjuntos_faltantes: [] });
    const adj = ((Array.isArray(b.adjuntos) ? b.adjuntos : []).slice(0, 30) as Record<string, unknown>[]).filter(
      (a) => typeof a.sha === 'string' && /^[0-9a-f]{64}$/.test(a.sha) && t(a.nombre, 200),
    );
    const stmts = adj.map((a) =>
      env.DB.prepare('INSERT INTO ar_correo_adjunto (correo_id, sha, nombre, mime, bytes) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING').bind(
        id,
        a.sha,
        t(a.nombre, 200),
        mimeDeNombre(String(a.nombre)),
        Number.isFinite(Number(a.bytes)) ? Number(a.bytes) : null,
      ),
    );
    stmts.push(env.DB.prepare('UPDATE ar_correo_texto SET office = 1 WHERE correo_id = ?').bind(id));
    await env.DB.batch(stmts);
    const shas = adj.map((a) => String(a.sha));
    const ya = shas.length
      ? new Set(
          (await env.DB.prepare(`SELECT sha FROM ar_archivo WHERE completo = 1 AND sha IN (${shas.map(() => '?').join(',')})`).bind(...shas).all<{ sha: string }>()).results.map(
            (r) => r.sha,
          ),
        )
      : new Set<string>();
    return ok({ adjuntos_faltantes: shas.filter((s) => !ya.has(s)) });
  }
  if (sub === '/texto-correo' && request.method === 'POST') {
    const b = await body();
    const buzon = t(b.buzon, 120)?.toLowerCase();
    const carpeta = t(b.carpeta, 200);
    const items = ((Array.isArray(b.items) ? b.items : []).slice(0, 50) as Record<string, unknown>[]).filter((x) => Number.isInteger(Number(x.uid)) && Number(x.uid) > 0);
    if (!buzon || !carpeta) return error(400, 'invalid', 'private', 'Falta el buzón o la carpeta.');
    const ids = items.map((x) => `${buzon}|${carpeta}|${Number(x.uid)}`);
    // Solo correos que ARGOS ya tiene (no se crean correos nuevos por esta vía).
    const existen = ids.length
      ? new Set((await env.DB.prepare(`SELECT id FROM ar_correo WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<{ id: string }>()).results.map((r) => r.id))
      : new Set<string>();
    // Si no trae texto ni adjuntos, se anota vacío para no volver a pedirlo.
    const validos = items
      .map((x, i) => [x, ids[i]] as const)
      .filter(([, id]) => existen.has(id))
      .map(([x, id]) => (filaTexto(id, x) ?? ((e: Env) => e.DB.prepare("INSERT INTO ar_correo_texto (correo_id, texto, adjuntos, office) VALUES (?, NULL, '[]', 1) ON CONFLICT(correo_id) DO NOTHING").bind(id)))(env));
    if (validos.length) await env.DB.batch(validos);
    return ok({ guardados: validos.length });
  }
  // PDF guardados que aún no tienen su texto (por ejemplo, de antes de que la laptop los leyera): la laptop los baja y los lee.
  if (sub === '/pdf-pendientes' && request.method === 'POST') {
    const b = await body();
    return ok(await textosPendientes(env, Math.min(200, Math.max(1, Number(b.limite) || 60))));
  }
  if (sub === '/texto' && request.method === 'POST') return ok(await recibirTextos(env, await body()));
  // Facturas y notas de crédito desde el XML oficial que llega en un ZIP junto al PDF (0.45).
  if (sub === '/comprobantes' && request.method === 'POST') return ok(await comprobantesDeCorreo(env, await body()));
  // Lectura única del histórico: qué correos ya guardados son de comprobantes electrónicos (SUNAT), para volver a
  // abrir solo esos y tomar su XML, sin descargar el buzón completo.
  if (sub === '/xml-historico' && request.method === 'POST') {
    const b = await body();
    const buzon = t(b.buzon, 120)?.toLowerCase();
    if (!buzon) return error(400, 'invalid', 'private', 'Falta el buzón.');
    const filas = (
      await env.DB.prepare(
        `SELECT carpeta, uid FROM ar_correo WHERE buzon = ?1
           AND (asunto LIKE '%Factura Electr%' OR asunto LIKE '%Nota de Cr%dito Electr%' OR de_correo LIKE '%sunat.gob.pe')
         ORDER BY fecha LIMIT 3000`,
      )
        .bind(buzon)
        .all<{ carpeta: string; uid: number }>()
    ).results;
    return ok({ correos: filas });
  }
  if (sub === '/conocidos' && request.method === 'POST') {
    // Para reanudar sin duplicar: qué uid de esta carpeta ya están en ARGOS.
    const b = await body();
    const buzon = t(b.buzon, 120)?.toLowerCase(),
      carpeta = t(b.carpeta, 200);
    if (!buzon || !carpeta) return error(400, 'invalid', 'private', 'Falta buzón o carpeta.');
    const r = await env.DB.prepare('SELECT uid FROM ar_correo WHERE buzon = ? AND carpeta = ?').bind(buzon, carpeta).all<{ uid: number }>();
    return ok({ uids: r.results.map((x) => x.uid) });
  }
  if (sub === '/corrida' && request.method === 'POST') {
    const b = await body();
    const id = t(b.id, 60);
    const estado = ['en_curso', 'ok', 'sesion_vencida', 'error', 'alerta_lectura'].includes(String(b.estado)) ? String(b.estado) : null;
    if (!id || !estado) return error(400, 'invalid', 'private', 'Corrida no válida.');
    const detalle = t(typeof b.detalle === 'string' ? b.detalle : JSON.stringify(b.detalle ?? null), 4000);
    await env.DB.prepare(
      `INSERT INTO ar_mail_corrida (id, inicio, fin, estado, detalle) VALUES (?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET fin = excluded.fin, estado = excluded.estado, detalle = excluded.detalle`,
    )
      .bind(id, iso(), estado === 'en_curso' ? null : iso(), estado, detalle)
      .run();
    if (estado === 'sesion_vencida')
      await avisarArgos(env, 'ARGOS Mail no pudo entrar a SiteGround: la sesión venció. Abre ARGOS Mail en tu laptop con «Iniciar sesión» y vuelve a entrar.');
    if (estado === 'alerta_lectura')
      await avisarArgos(env, 'ARGOS Mail se detuvo por seguridad: notó un cambio en los correos sin leer durante la lectura. No siguió con ningún buzón. Revisa el detalle en ARGOS.');
    if (estado === 'error') await avisarArgos(env, `ARGOS Mail tuvo un problema y se detuvo: ${(detalle ?? '').slice(0, 300)}`);
    return ok({ id, estado });
  }
  return error(404, 'not_found', 'private', 'Ruta de ARGOS Mail no encontrada.');
}
