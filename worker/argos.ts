// ARGOS 0.34 · Memoria comercial, contractual y documental de CAENE. PRIVADO: todas las rutas pasan por la sesión
// con passkey del dueño (handlePrivate), también las descargas. Los números salen de argos-calculo.ts.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import {
  alMismoCorte,
  calcular,
  concentracion,
  deFila,
  EMISORES,
  movimientosCartera,
  soles,
  TC_INFORME,
  type Calculo,
  type Comprobante,
  type Emisor,
} from './argos-calculo';
import { dominioEmpresa, nivel, sinRespuesta, type CorreoHilo } from './argos-seguimiento';
import { guardarPartes, leerParte, leerPartes, PARTE } from './argos-almacen';
import { decidirPropuesta, propuestos } from './argos-compromisos';
import { frescura } from './argos-frescura';
import { responder } from './argos-preguntas';
import { cobranza, cobroDeGrupo, decidirCobro, procesarTexto, releerAvisosDeCorreo, textosPendientes } from './argos-cobranza-db';

const iso = () => new Date().toISOString();
const MAX_ARCHIVO = 25 * 1024 * 1024;
const MAX_FILAS = 2000;
const texto = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const fecha = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
const TIPOS_DOC = ['contrato', 'propuesta', 'adenda', 'convenio', 'oc', 'os', 'hes', 'acta', 'cotizacion', 'comunicacion', 'otro'] as const;
const ESTADOS_DOC = ['propuesto', 'negociado', 'firmado', 'observado', 'pendiente', 'citado'] as const;
const TIPOS_OBL = ['cobro', 'entregable', 'beneficio', 'preaviso', 'renovacion', 'documento', 'seguimiento'] as const;
const ESTADOS_OBL = ['pendiente', 'cumplido', 'sin_verificar', 'anulado'] as const;
const de = <T extends readonly string[]>(l: T, v: unknown): T[number] | null => (typeof v === 'string' && (l as readonly string[]).includes(v) ? (v as T[number]) : null);

type Fila = Comprobante & { archivo_sha: string | null };

async function cargar(env: Env): Promise<Fila[]> {
  const r = await env.DB.prepare(
    'SELECT id, emisor, tipo, fecha, ruc, cliente, grupo, clase, moneda, total_c, igv_c, referencia, archivo_sha FROM ar_comprobante ORDER BY fecha, id',
  ).all<Fila>();
  return r.results;
}

const s = (mc: number) => soles(mc);

function vistaAnios(calc: Calculo) {
  return calc.anios.map((a) => ({
    anio: a.anio,
    soles: s(a.eq_mc),
    pen: a.pen_c / 100,
    usd: a.usd_c / 100,
    facturas: a.facturas,
    notas: a.notas,
    por_emisor: { HIST: s(a.por_emisor.HIST), CC: s(a.por_emisor.CC), CEE: s(a.por_emisor.CEE) },
    cartera: a.cartera,
  }));
}


/** Fecha de hoy en Lima (UTC−5, sin horario de verano). */
export const hoyLima = (ms = Date.now()) => new Date(ms - 5 * 3600e3).toISOString().slice(0, 10);

type Atendido = { hilo: string; desde: string; nota: string; asunto: string | null; grupo: string | null; creado: string };

/** Marcar un pendiente como atendido fuera del correo (con nota), o deshacerlo. */
async function atender(env: Env, b: Record<string, unknown>) {
  const hilo = typeof b.hilo === 'string' ? b.hilo.slice(0, 400) : '';
  if (!hilo) return { error: 'Falta el hilo.' };
  if (b.deshacer === true) {
    await env.DB.prepare('DELETE FROM ar_atendido WHERE hilo = ?').bind(hilo).run();
    return { ok: true };
  }
  const nota = typeof b.nota === 'string' ? b.nota.trim().slice(0, 200) : '';
  const desde = typeof b.desde === 'string' && !Number.isNaN(Date.parse(b.desde)) ? new Date(b.desde).toISOString() : '';
  if (nota.length < 3) return { error: 'Escribe una nota corta: cómo se atendió (por ejemplo, «confirmado por WhatsApp»).' };
  if (!desde) return { error: 'Falta la fecha del correo.' };
  await env.DB.prepare(
    `INSERT INTO ar_atendido (hilo, desde, nota, asunto, grupo, creado) VALUES (?,?,?,?,?,?)
     ON CONFLICT(hilo) DO UPDATE SET desde = excluded.desde, nota = excluded.nota, asunto = excluded.asunto, grupo = excluded.grupo, creado = excluded.creado`,
  )
    .bind(hilo, desde, nota, typeof b.asunto === 'string' ? b.asunto.slice(0, 300) : null, typeof b.grupo === 'string' ? b.grupo.slice(0, 40) : null, new Date().toISOString())
    .run();
  return { ok: true };
}

/** Quién está atrasado y en qué: compromisos escalonados y correos de empresas sin respuesta. */
export async function seguimiento(env: Env, hoy = hoyLima()) {
  const [filas, obl, correos, corrida] = await Promise.all([
    cargar(env),
    env.DB.prepare("SELECT id, grupo, tipo, descripcion, fecha, monto_c, moneda, estado, responsable, parte FROM ar_obligacion WHERE estado IN ('pendiente','sin_verificar') AND fecha IS NOT NULL").all<
      Record<string, any>
    >(),
    env.DB.prepare('SELECT hilo, direccion, fecha, masivo, responsable, grupo, asunto, de_correo, dominio, extracto, para, etiquetas FROM ar_correo WHERE fecha >= ?')
      .bind(new Date(Date.parse(hoy) - 120 * 864e5).toISOString())
      .all<CorreoHilo>(),
    env.DB.prepare('SELECT inicio, fin, estado, detalle FROM ar_mail_corrida ORDER BY inicio DESC LIMIT 1').first<Record<string, unknown>>(),
  ]);
  const atendidos = (await env.DB.prepare('SELECT hilo, desde, nota, asunto, grupo, creado FROM ar_atendido ORDER BY creado DESC').all<Atendido>()).results;
  const cerrado = new Map(atendidos.map((a) => [a.hilo, a.desde]));
  const nombres = new Map(calcular(filas).grupos.map((g) => [g.grupo, g.nombre]));
  const compromisos = obl.results
    .map((o) => ({
      id: o.id as string,
      grupo: o.grupo as string,
      nombre: nombres.get(o.grupo) ?? o.grupo,
      tipo: o.tipo as string,
      descripcion: o.descripcion as string,
      fecha: o.fecha as string,
      monto: o.monto_c == null ? null : Number(o.monto_c) / 100,
      moneda: o.moneda as string | null,
      estado: o.estado as string,
      responsable: (o.responsable as string | null) ?? (o.parte === 'contraparte' ? 'Roberth (seguimiento)' : 'Roberth'),
      nivel: nivel(o.fecha, hoy),
    }))
    .filter((o) => o.nivel)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  // Lo atendido fuera del correo no vuelve, salvo que la empresa escriba algo más nuevo.
  const pendientes = sinRespuesta(correos.results, hoy)
    .filter((p) => !(cerrado.get(p.hilo) && cerrado.get(p.hilo)! >= p.desde))
    .map((p) => ({ ...p, nombre: p.grupo ? (nombres.get(p.grupo) ?? p.grupo) : p.dominio }));
  const por: Record<string, { atrasados: number; criticos: number; por_vencer: number; sin_respuesta: number }> = {};
  const de = (n: string) => (por[n] ??= { atrasados: 0, criticos: 0, por_vencer: 0, sin_respuesta: 0 });
  for (const c of compromisos) {
    const x = de(c.responsable);
    if (c.nivel === 'critico') x.criticos++;
    else if (c.nivel === 'atrasado') x.atrasados++;
    else x.por_vencer++;
  }
  for (const p of pendientes) for (const r of p.responsables) de(r).sin_respuesta++;
  // Todos los buzones que ARGOS lee, aunque no tengan pendientes: así se ve que cada socio está cubierto.
  const desde30 = new Date(Date.parse(hoy) - 30 * 864e5).toISOString();
  const bz: Record<string, { ultimo: string; recibidos_30d: number; enviados_30d: number }> = {};
  for (const c of correos.results) {
    if (!c.responsable) continue;
    const x = (bz[c.responsable] ??= { ultimo: '', recibidos_30d: 0, enviados_30d: 0 });
    if (c.fecha > x.ultimo) x.ultimo = c.fecha;
    if (c.fecha < desde30) continue;
    if (c.direccion === 'saliente') x.enviados_30d++;
    else x.recibidos_30d++;
  }
  return { hoy, compromisos, sin_respuesta: pendientes, por_responsable: por, buzones: bz, corrida: corrida ?? null, atendidos: atendidos.slice(0, 20) };
}

async function resumen(env: Env) {
  const filas = await cargar(env);
  if (!filas.length) return { importado: false };
  const calc = calcular(filas);
  const corte = filas.reduce((m, f) => (f.fecha > m ? f.fecha : m), '');
  const ultimo = calc.anios.at(-1)!.anio;
  const emisores = (Object.keys(EMISORES) as Emisor[]).map((e) => {
    const de = filas.filter((f) => f.emisor === e);
    return {
      codigo: e,
      ...EMISORES[e],
      facturas: de.filter((f) => f.tipo === 'FE').length,
      notas: de.filter((f) => f.tipo === 'NC').length,
      desde: de[0]?.fecha ?? null,
      hasta: de.at(-1)?.fecha ?? null,
    };
  });
  const mov = movimientosCartera(calc, ultimo);
  const nombre = new Map(calc.grupos.map((g) => [g.grupo, g.nombre]));
  const hoy = iso().slice(0, 10);
  const en90 = new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10);
  const [obl, docs, rev, imp, faltan, fres] = await Promise.all([
    env.DB.prepare(
      "SELECT o.id, o.grupo, o.tipo, o.descripcion, o.fecha, o.monto_c, o.moneda, o.estado FROM ar_obligacion o WHERE o.estado IN ('pendiente','sin_verificar') AND (o.fecha IS NULL OR o.fecha <= ?) ORDER BY o.fecha IS NULL, o.fecha LIMIT 20",
    )
      .bind(en90)
      .all<Record<string, unknown>>(),
    env.DB.prepare("SELECT COUNT(*) n FROM ar_documento WHERE estado IN ('pendiente','observado','citado')").first<{ n: number }>(),
    env.DB.prepare('SELECT COUNT(*) n FROM ar_revision WHERE resuelto = 0').first<{ n: number }>(),
    env.DB.prepare('SELECT momento, fuente, corte, filas, nuevos, repetidos, conflictos FROM ar_importacion ORDER BY momento DESC LIMIT 1').first<Record<string, unknown>>(),
    env.DB.prepare('SELECT COUNT(*) n FROM ar_comprobante c LEFT JOIN ar_archivo a ON a.sha = c.archivo_sha AND a.completo = 1 WHERE a.sha IS NULL').first<{ n: number }>(),
    frescura(env),
  ]);
  const anioActual = calc.anios.find((a) => a.anio === ultimo)!;
  return {
    importado: true,
    corte,
    hoy,
    tc: TC_INFORME / 1000,
    total: s(calc.total_mc),
    anios: vistaAnios(calc),
    mismo_corte: alMismoCorte(filas, corte).map((x) => ({ anio: x.anio, corte: x.corte, soles: s(x.eq_mc) })),
    emisores,
    certificado: calc.incidencias.length === 0,
    incidencias: calc.incidencias.length,
    cartera: {
      anio: ultimo,
      total: calc.cartera[ultimo]?.length ?? 0,
      movimientos: mov.map((m) => ({ ...m, nombre: nombre.get(m.grupo) ?? m.grupo })),
    },
    concentracion_top5: concentracion(calc, ultimo),
    ticket_promedio: anioActual.facturas ? s(anioActual.eq_mc / anioActual.facturas) : 0,
    organizaciones: calc.grupos.length,
    top: calc.grupos
      .filter((g) => (g.anios[ultimo] ?? 0) > 0)
      .sort((a, b) => (b.anios[ultimo] ?? 0) - (a.anios[ultimo] ?? 0))
      .slice(0, 8)
      .map((g) => ({ grupo: g.grupo, nombre: g.nombre, soles: s(g.anios[ultimo] ?? 0) })),
    proximos: obl.results.map((o) => ({ ...o, monto: o.monto_c == null ? null : Number(o.monto_c) / 100, nombre: nombre.get(String(o.grupo)) ?? o.grupo, vencido: !!o.fecha && String(o.fecha) < hoy })),
    documentos_pendientes: docs?.n ?? 0,
    revisiones: rev?.n ?? 0,
    sin_pdf: faltan?.n ?? 0,
    ultima_importacion: imp ?? null,
    frescura: fres,
  };
}

async function organizaciones(env: Env, url: URL) {
  const filas = await cargar(env);
  const calc = calcular(filas);
  const ultimo = calc.anios.at(-1)?.anio ?? 0;
  const estados = new Map(movimientosCartera(calc, ultimo).map((m) => [m.grupo, m.estado]));
  const extra = new Map(
    (await env.DB.prepare('SELECT grupo, categoria, sector, tipo FROM ar_org').all<{ grupo: string; categoria: string | null; sector: string | null; tipo: string | null }>()).results.map(
      (o) => [o.grupo, o],
    ),
  );
  const q = norm(url.searchParams.get('q') ?? '');
  const soloCartera = url.searchParams.get('cartera') === '1';
  const lista = calc.grupos
    .filter((g) => !q || norm(g.nombre).includes(q) || g.rucs.some((r) => r.includes(q)))
    .filter((g) => !soloCartera || (calc.cartera[ultimo] ?? []).includes(g.grupo))
    .map((g) => ({
      grupo: g.grupo,
      nombre: g.nombre,
      rucs: g.rucs,
      clase: g.clase,
      total: s(g.total_mc),
      anios: Object.fromEntries(Object.entries(g.anios).map(([y, v]) => [y, s(v)])),
      facturas: g.facturas,
      primera: g.primera,
      ultima: g.ultima,
      estado: estados.get(g.grupo) ?? null,
      categoria: extra.get(g.grupo)?.categoria ?? null,
    }));
  return { anio: ultimo, total: lista.length, organizaciones: lista };
}

async function ficha(env: Env, grupo: string) {
  const filas = (await cargar(env)).filter((f) => f.grupo === grupo);
  const [org, docs, obl, contactos, correos] = await Promise.all([
    env.DB.prepare('SELECT * FROM ar_org WHERE grupo = ?').bind(grupo).first<Record<string, unknown>>(),
    env.DB.prepare('SELECT * FROM ar_documento WHERE grupo = ? ORDER BY fecha IS NULL, fecha').bind(grupo).all<Record<string, unknown>>(),
    env.DB.prepare("SELECT * FROM ar_obligacion WHERE grupo = ? AND estado NOT IN ('propuesto','descartado') ORDER BY fecha IS NULL, fecha").bind(grupo).all<Record<string, unknown>>(),
    env.DB.prepare('SELECT * FROM ar_contacto WHERE grupo = ? ORDER BY nombre').bind(grupo).all<Record<string, unknown>>(),
    env.DB.prepare(
      `SELECT c.id, c.buzon, c.responsable, c.carpeta, c.direccion, c.fecha, c.de_nombre, c.de_correo, c.asunto, c.extracto, c.etiquetas,
         (SELECT json_group_array(json_object('sha', a.sha, 'nombre', a.nombre)) FROM ar_correo_adjunto a WHERE a.correo_id = c.id) AS adjuntos
       FROM ar_correo c WHERE c.grupo = ? AND c.masivo = 0 ORDER BY c.fecha DESC LIMIT 40`,
    )
      .bind(grupo)
      .all<Record<string, unknown>>(),
  ]);
  if (!filas.length && !org) return null;
  const calc = calcular(filas);
  const g = calc.grupos[0];
  const archivos = new Set(
    (await env.DB.prepare('SELECT sha FROM ar_archivo WHERE completo = 1').all<{ sha: string }>()).results.map((a) => a.sha),
  );
  const notas = filas.filter((f) => f.tipo === 'NC');
  const cobro = await cobroDeGrupo(env, grupo, hoyLima());
  const comprobantes = filas
    .filter((f) => f.tipo === 'FE')
    .reverse()
    .map((f) => ({
      id: f.id,
      emisor: f.emisor,
      fecha: f.fecha,
      ruc: f.ruc,
      cliente: f.cliente,
      moneda: f.moneda,
      total: f.total_c / 100,
      igv: f.igv_c / 100,
      base: (f.total_c - f.igv_c) / 100,
      pdf: f.archivo_sha && archivos.has(f.archivo_sha) ? f.archivo_sha : null,
      cobro: cobro.get(f.id) ?? null,
      notas: notas
        .filter((n) => n.referencia === f.id)
        .map((n) => ({ id: n.id, fecha: n.fecha, base: (n.total_c - n.igv_c) / 100, total: n.total_c / 100, pdf: n.archivo_sha && archivos.has(n.archivo_sha) ? n.archivo_sha : null })),
    }));
  const conArchivo = (d: Record<string, unknown>) => ({ ...d, archivo_sha: d.archivo_sha && archivos.has(String(d.archivo_sha)) ? d.archivo_sha : null });
  return {
    grupo,
    nombre: g?.nombre ?? String(org?.nombre_comercial ?? grupo),
    rucs: g?.rucs ?? [],
    org: org ?? null,
    total: g ? s(g.total_mc) : 0,
    pen: g ? g.pen_c / 100 : 0,
    usd: g ? g.usd_c / 100 : 0,
    anios: calc.anios.map((a) => ({ anio: a.anio, soles: s(a.eq_mc), facturas: a.facturas, notas: a.notas, cartera: a.cartera > 0 })),
    primera: g?.primera ?? null,
    ultima: g?.ultima ?? null,
    comprobantes,
    documentos: docs.results.map(conArchivo),
    obligaciones: obl.results.map((o) => ({ ...o, monto: o.monto_c == null ? null : Number(o.monto_c) / 100 })),
    contactos: contactos.results,
    correos: correos.results.map((c) => ({
      ...c,
      etiquetas: JSON.parse(String(c.etiquetas ?? '[]')),
      adjuntos: (JSON.parse(String(c.adjuntos ?? '[]')) as { sha: string; nombre: string }[]).map((a) => ({ ...a, disponible: archivos.has(a.sha) })),
    })),
  };
}

/** Importación idempotente: lo idéntico se cuenta como repetido; lo distinto no se pisa, va a revisión. */
export async function importar(env: Env, b: Record<string, unknown>) {
  const filas = Array.isArray(b.filas) ? b.filas.slice(0, MAX_FILAS) : [];
  if (!filas.length) return { error: 'No llegaron filas.' };
  const simular = b.simular === true;
  const fuente = de(['paquete', 'sire', 'manual', 'correo'] as const, b.fuente) ?? 'paquete';
  const corte = fecha(b.corte);
  const id = crypto.randomUUID();
  const ahora = iso();
  const existentes = new Map((await cargar(env)).map((f) => [f.id, f]));
  const nuevos: (Comprobante & { sha: string | null })[] = [];
  const rechazos: { documento: string; motivo: string }[] = [];
  let repetidos = 0;
  const vistos = new Set<string>();
  for (const r of filas as Record<string, unknown>[]) {
    const c = deFila(r);
    const doc = String(r.documento ?? '?').slice(0, 40);
    if (typeof c === 'string') {
      rechazos.push({ documento: doc, motivo: c });
      continue;
    }
    if (vistos.has(c.id)) {
      rechazos.push({ documento: c.id, motivo: 'Documento repetido en el lote' });
      continue;
    }
    vistos.add(c.id);
    const sha = typeof r.sha256 === 'string' && /^[0-9a-f]{64}$/.test(r.sha256) ? r.sha256 : null;
    const ya = existentes.get(c.id);
    if (ya) {
      const igual = (['emisor', 'tipo', 'fecha', 'ruc', 'moneda', 'total_c', 'igv_c', 'referencia'] as const).every((k) => (ya[k] ?? null) === (c[k] ?? null));
      if (igual) repetidos++;
      else rechazos.push({ documento: c.id, motivo: 'Ya existe con datos distintos: no se sobrescribe' });
      continue;
    }
    nuevos.push({ ...c, sha });
  }
  // Las NC nuevas deben cuadrar con su factura (ya guardada o en este lote) antes de entrar.
  const todo = [...existentes.values(), ...nuevos];
  const malas = new Set(
    calcular(todo)
      .incidencias.filter((i) => nuevos.some((n) => n.id === i.documento))
      .map((i) => {
        rechazos.push(i);
        return i.documento;
      }),
  );
  const entran = nuevos.filter((n) => !malas.has(n.id));
  if (!simular) {
    const stmts = entran.map((c) =>
      env.DB.prepare(
        `INSERT INTO ar_comprobante (id, emisor, tipo, fecha, ruc, cliente, grupo, clase, moneda, total_c, igv_c, referencia, archivo_sha, fuente, importacion_id, creado)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
      ).bind(c.id, c.emisor, c.tipo, c.fecha, c.ruc, c.cliente, c.grupo, c.clase, c.moneda, c.total_c, c.igv_c, c.referencia, c.sha, fuente, id, ahora),
    );
    for (const r of rechazos)
      stmts.push(env.DB.prepare('INSERT INTO ar_revision (id, momento, documento, motivo) VALUES (?,?,?,?)').bind(crypto.randomUUID(), ahora, r.documento, r.motivo));
    stmts.push(
      env.DB.prepare('INSERT INTO ar_importacion (id, momento, fuente, corte, filas, nuevos, repetidos, conflictos, detalle) VALUES (?,?,?,?,?,?,?,?,?)').bind(
        id,
        ahora,
        fuente,
        corte,
        filas.length,
        entran.length,
        repetidos,
        rechazos.length,
        JSON.stringify(rechazos.slice(0, 100)),
      ),
    );
    for (let i = 0; i < stmts.length; i += 90) await env.DB.batch(stmts.slice(i, i + 90));
  }
  const completos = new Set(
    (await env.DB.prepare('SELECT sha FROM ar_archivo WHERE completo = 1').all<{ sha: string }>()).results.map((a) => a.sha),
  );
  const huellas = [...entran.map((c) => c.sha), ...[...existentes.values()].map((c) => c.archivo_sha)];
  const pdfPendientes = [...new Set(huellas.filter((x): x is string => !!x && !completos.has(x)))];
  return { importacion: simular ? null : id, simulacion: simular, filas: filas.length, nuevos: entran.length, repetidos, conflictos: rechazos.length, rechazos: rechazos.slice(0, 50), pdf_pendientes: pdfPendientes };
}

export async function guardarArchivo(env: Env, sha: string, request: Request, origenFijo?: 'correo'): Promise<Response | Record<string, unknown>> {
  const ya = await env.DB.prepare('SELECT completo FROM ar_archivo WHERE sha = ?').bind(sha).first<{ completo: number }>();
  if (ya?.completo) return { sha, repetido: true };
  const buf = new Uint8Array(await request.arrayBuffer());
  if (!buf.length || buf.length > MAX_ARCHIVO) return error(400, 'invalid', 'private', 'El archivo está vacío o supera 25 MB.');
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf)), (b) => b.toString(16).padStart(2, '0')).join('');
  if (digest !== sha) return error(400, 'invalid', 'private', 'La huella del archivo no coincide: no se guardó.');
  const mime = buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46 ? 'application/pdf' : (request.headers.get('Content-Type') ?? 'application/octet-stream').slice(0, 80);
  const nombre = (decodeURIComponent(request.headers.get('X-Nombre') ?? '') || `${sha.slice(0, 12)}.pdf`).replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 120);
  const origen = origenFijo ?? de(['paquete', 'manual'] as const, request.headers.get('X-Origen')) ?? 'manual';
  const partes = Math.ceil(buf.length / PARTE);
  // Propuesta comercial aligerada en la laptop: se anota de qué original viene y cuánto pesaba.
  const shaOriginal = /^[0-9a-f]{64}$/.test(request.headers.get('X-Sha-Original') ?? '') ? request.headers.get('X-Sha-Original') : null;
  const bytesOriginal = shaOriginal ? Number(request.headers.get('X-Bytes-Original')) || null : null;
  // Datos del archivo en la base principal; los trozos, en un almacén aparte (la base principal tiene tope de 500 MB).
  await env.DB.prepare(
    'INSERT INTO ar_archivo (sha, nombre, mime, bytes, partes, completo, origen, creado) VALUES (?,?,?,?,?,0,?,?) ON CONFLICT(sha) DO UPDATE SET partes = excluded.partes',
  )
    .bind(sha, nombre, mime, buf.length, partes, origen, iso())
    .run();
  const almacen = await guardarPartes(env, sha, buf);
  await env.DB.prepare('UPDATE ar_archivo SET completo = 1, almacen = ?, sha_original = ?, bytes_original = ?, optimizado = ? WHERE sha = ?')
    .bind(almacen, shaOriginal, bytesOriginal, shaOriginal ? 1 : null, sha)
    .run();
  return { sha, guardado: true, bytes: buf.length };
}

export async function servirArchivo(env: Env, sha: string, descargar: boolean): Promise<Response> {
  const a = await env.DB.prepare('SELECT nombre, mime, bytes, almacen FROM ar_archivo WHERE sha = ? AND completo = 1').bind(sha).first<{ nombre: string; mime: string; bytes: number; almacen: number | null }>();
  if (!a) return error(404, 'not_found', 'private', 'Ese documento no está en ARGOS.');
  // Se envía trozo por trozo (cada uno, una lectura): un archivo grande no se junta entero en memoria.
  const partes = (await env.DB.prepare('SELECT partes FROM ar_archivo WHERE sha = ?').bind(sha).first<{ partes: number }>())?.partes ?? 1;
  let n = 0;
  const out =
    partes <= 1
      ? await leerPartes(env, sha, a.almacen, a.bytes)
      : new ReadableStream<Uint8Array>({
          async pull(c) {
            if (n >= partes) return c.close();
            const t = await leerParte(env, sha, a.almacen, n++);
            if (t) c.enqueue(t);
            else c.close();
          },
        });
  return new Response(out, {
    headers: {
      'Content-Type': a.mime,
      'Content-Length': String(a.bytes),
      'Content-Disposition': `${descargar ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(a.nombre)}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'",
      'Referrer-Policy': 'no-referrer',
    },
  });
}

/** Expediente (ficha, documentos, compromisos y contactos). Idempotente: los id vienen del archivo y se reemplazan. */
async function guardarExpediente(env: Env, b: Record<string, unknown>) {
  const grupo = texto(b.grupo, 40);
  if (!grupo) return { error: 'Falta el grupo de la organización.' };
  const ahora = iso();
  const stmts: D1PreparedStatement[] = [];
  const o = (b.org ?? null) as Record<string, unknown> | null;
  // Sin «org» en el envío, la ficha de la organización queda como estaba.
  if (o) stmts.push(
    env.DB.prepare(
      `INSERT INTO ar_org (grupo, nombre_comercial, sector, categoria, tipo, notas, actualizado) VALUES (?,?,?,?,?,?,?)
       ON CONFLICT(grupo) DO UPDATE SET nombre_comercial = excluded.nombre_comercial, sector = excluded.sector, categoria = excluded.categoria, tipo = excluded.tipo, notas = excluded.notas, actualizado = excluded.actualizado`,
    ).bind(grupo, texto(o.nombre_comercial, 120), texto(o.sector, 60), texto(o.categoria, 20), texto(o.tipo, 20), texto(o.notas, 2000), ahora),
  );
  let docs = 0,
    obls = 0,
    conts = 0;
  for (const d of (Array.isArray(b.documentos) ? b.documentos : []).slice(0, 200) as Record<string, unknown>[]) {
    const id = texto(d.id, 60),
      tipo = de(TIPOS_DOC, d.tipo),
      estado = de(ESTADOS_DOC, d.estado),
      titulo = texto(d.titulo, 200);
    if (!id || !tipo || !estado || !titulo) continue;
    const monto = typeof d.monto === 'string' || typeof d.monto === 'number' ? Math.round(Number(d.monto) * 100) : null;
    stmts.push(
      env.DB.prepare(
        `INSERT INTO ar_documento (id, grupo, tipo, titulo, estado, fecha, vigencia_desde, vigencia_hasta, renovacion_automatica, monto_c, moneda, numero, comprobante_id, archivo_sha, fuente, notas, creado, actualizado)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET tipo=excluded.tipo, titulo=excluded.titulo, estado=excluded.estado, fecha=excluded.fecha, vigencia_desde=excluded.vigencia_desde, vigencia_hasta=excluded.vigencia_hasta,
           renovacion_automatica=excluded.renovacion_automatica, monto_c=excluded.monto_c, moneda=excluded.moneda, numero=excluded.numero, comprobante_id=excluded.comprobante_id, archivo_sha=excluded.archivo_sha,
           fuente=excluded.fuente, notas=excluded.notas, actualizado=excluded.actualizado`,
      ).bind(
        id,
        grupo,
        tipo,
        titulo,
        estado,
        fecha(d.fecha),
        fecha(d.vigencia_desde),
        fecha(d.vigencia_hasta),
        typeof d.renovacion_automatica === 'boolean' ? (d.renovacion_automatica ? 1 : 0) : null,
        Number.isFinite(monto) ? monto : null,
        de(['PEN', 'USD'] as const, d.moneda),
        texto(d.numero, 40),
        texto(d.comprobante_id, 40),
        typeof d.archivo_sha === 'string' && /^[0-9a-f]{64}$/.test(d.archivo_sha) ? d.archivo_sha : null,
        texto(d.fuente, 300) ?? 'manual',
        texto(d.notas, 2000),
        ahora,
        ahora,
      ),
    );
    docs++;
  }
  for (const d of (Array.isArray(b.obligaciones) ? b.obligaciones : []).slice(0, 200) as Record<string, unknown>[]) {
    const id = texto(d.id, 60),
      tipo = de(TIPOS_OBL, d.tipo),
      descripcion = texto(d.descripcion, 400);
    if (!id || !tipo || !descripcion) continue;
    const monto = d.monto == null ? null : Math.round(Number(d.monto) * 100);
    stmts.push(
      env.DB.prepare(
        `INSERT INTO ar_obligacion (id, grupo, documento_id, parte, tipo, descripcion, fecha, monto_c, moneda, estado, evidencia, responsable, creado, actualizado) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET documento_id=excluded.documento_id, parte=excluded.parte, tipo=excluded.tipo, descripcion=excluded.descripcion, fecha=excluded.fecha, monto_c=excluded.monto_c,
           moneda=excluded.moneda, estado=excluded.estado, evidencia=excluded.evidencia, responsable=excluded.responsable, actualizado=excluded.actualizado`,
      ).bind(
        id,
        grupo,
        texto(d.documento_id, 60),
        de(['caene', 'contraparte'] as const, d.parte) ?? 'caene',
        tipo,
        descripcion,
        fecha(d.fecha),
        Number.isFinite(monto) ? monto : null,
        de(['PEN', 'USD'] as const, d.moneda),
        de(ESTADOS_OBL, d.estado) ?? 'pendiente',
        texto(d.evidencia, 400),
        texto(d.responsable, 60),
        ahora,
        ahora,
      ),
    );
    obls++;
  }
  for (const d of (Array.isArray(b.contactos) ? b.contactos : []).slice(0, 100) as Record<string, unknown>[]) {
    const id = texto(d.id, 60),
      nombre = texto(d.nombre, 120),
      fuente = texto(d.fuente, 300);
    if (!id || !nombre || !fuente) continue; // un contacto sin fuente no entra
    stmts.push(
      env.DB.prepare(
        `INSERT INTO ar_contacto (id, grupo, nombre, cargo, correo, telefono, fuente, notas, creado) VALUES (?,?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET nombre=excluded.nombre, cargo=CASE WHEN cargo_manual = 1 THEN cargo ELSE COALESCE(excluded.cargo, cargo) END, correo=excluded.correo, telefono=CASE WHEN cargo_manual = 1 THEN telefono ELSE COALESCE(excluded.telefono, telefono) END, fuente=excluded.fuente, notas=excluded.notas`,
      ).bind(id, grupo, nombre, texto(d.cargo, 120), texto(d.correo, 160), texto(d.telefono, 40), fuente, texto(d.notas, 600), ahora),
    );
    conts++;
    // El dominio del correo del contacto enlaza los correos de esa empresa con su ficha.
    const dom = dominioEmpresa(texto(d.correo, 160));
    if (dom)
      stmts.push(
        env.DB.prepare('INSERT INTO ar_dominio (dominio, grupo, fuente) VALUES (?,?,?) ON CONFLICT(dominio) DO NOTHING').bind(dom, grupo, `contacto ${nombre}`),
        env.DB.prepare('UPDATE ar_correo SET grupo = ? WHERE dominio = ? AND grupo IS NULL').bind(grupo, dom),
      );
  }
  await env.DB.batch(stmts);
  return { grupo, documentos: docs, obligaciones: obls, contactos: conts };
}

/** Textos de PDF leídos en tu navegador o en la laptop (de a pocos: el Worker tiene poco tiempo por pedido). */
export async function recibirTextos(env: Env, b: Record<string, unknown>) {
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 10) as Record<string, unknown>[];
  const hechos: { sha: string; clase: string; cambios: number }[] = [];
  for (const it of items) {
    const sha = typeof it.sha === 'string' && /^[0-9a-f]{64}$/.test(it.sha) ? it.sha : null;
    if (!sha || typeof it.texto !== 'string') continue;
    const existe = await env.DB.prepare('SELECT 1 FROM ar_archivo WHERE sha = ? AND completo = 1').bind(sha).first();
    if (!existe) continue;
    hechos.push({ sha, ...(await procesarTexto(env, sha, it.texto)) });
  }
  return { procesados: hechos.length, detalle: hechos };
}

export async function rutasArgos(request: Request, env: Env, path: string): Promise<Response | null> {
  if (path !== '/api/private/argos' && !path.startsWith('/api/private/argos/')) return null;
  if (request.method !== 'GET' && !sameOrigin(request)) return error(403, 'forbidden_origin', 'private', 'Origen no permitido.');
  const ok = (data: Record<string, unknown>) => json({ ok: true, ...data }, { surface: 'private' });
  const sub = path.slice('/api/private/argos'.length) || '/';
  const url = new URL(request.url);
  const m = request.method;
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;

  if (sub === '/' && m === 'GET') return ok(await resumen(env));
  if (sub === '/organizaciones' && m === 'GET') return ok(await organizaciones(env, url));
  const org = sub.match(/^\/org\/([A-Za-z0-9-]{1,40})$/);
  if (org && m === 'GET') {
    const f = await ficha(env, org[1]);
    return f ? ok(f) : error(404, 'not_found', 'private', 'Esa organización no está en ARGOS.');
  }
  const arch = sub.match(/^\/archivo\/([0-9a-f]{64})$/);
  if (arch && m === 'GET') return servirArchivo(env, arch[1], url.searchParams.get('descargar') === '1');
  if (arch && m === 'PUT') {
    const r = await guardarArchivo(env, arch[1], request);
    return r instanceof Response ? r : ok(r);
  }
  if (sub === '/importar' && m === 'POST') {
    const r = await importar(env, await cuerpo());
    return 'error' in r ? error(400, 'invalid', 'private', String(r.error)) : ok(r);
  }
  if (sub === '/expediente' && m === 'POST') {
    const r = await guardarExpediente(env, await cuerpo());
    return 'error' in r ? error(400, 'invalid', 'private', String(r.error)) : ok(r);
  }
  if (sub === '/seguimiento' && m === 'GET') return ok(await seguimiento(env));
  if (sub === '/seguimiento/atendido' && m === 'POST') {
    const r = await atender(env, await cuerpo());
    return 'error' in r ? error(400, 'invalid', 'private', String(r.error)) : ok(r);
  }
  if (sub === '/pregunta' && m === 'POST') {
    const b = await cuerpo();
    const q = typeof b.pregunta === 'string' ? b.pregunta.trim() : '';
    if (q.length < 3) return error(400, 'invalid', 'private', 'Escribe tu pregunta.');
    return ok({ ...(await responder(env, q)) });
  }
  if (sub === '/propuestos' && m === 'GET') return ok({ propuestos: await propuestos(env) });
  if (sub === '/propuesto' && m === 'POST') {
    const r = await decidirPropuesta(env, await cuerpo());
    return 'error' in r ? error(400, 'invalid', 'private', r.error) : ok(r);
  }
  if (sub === '/cobranza' && m === 'GET') {
    const a = Number(url.searchParams.get('anio'));
    return ok(await cobranza(env, Number.isInteger(a) && a > 2000 ? a : null, hoyLima()));
  }
  if (sub === '/cobro' && m === 'POST') {
    const r = await decidirCobro(env, await cuerpo(), hoyLima());
    return 'error' in r ? error(400, 'invalid', 'private', String(r.error)) : ok(r);
  }
  if (sub === '/cobro/releer-correos' && m === 'POST') {
    const d = Math.min(120, Math.max(1, Number((await cuerpo()).dias) || 60));
    return ok(await releerAvisosDeCorreo(env, new Date(Date.now() - d * 86_400_000).toISOString()));
  }
  if (sub === '/textos/pendientes' && m === 'GET') return ok(await textosPendientes(env));
  if (sub === '/textos' && m === 'POST') return ok(await recibirTextos(env, await cuerpo()));
  if (sub === '/contacto' && m === 'POST') {
    // Cargo y teléfono escritos por el dueño: mandan sobre las firmas de los correos.
    const b = await cuerpo();
    const id = texto(b.id, 60);
    if (!id) return error(400, 'invalid', 'private', 'Falta el contacto.');
    const hoy = hoyLima();
    const r = await env.DB.prepare(
      "UPDATE ar_contacto SET cargo = ?, telefono = ?, cargo_manual = 1, cargo_fuente = ?, cargo_fecha = ? WHERE id = ?",
    )
      .bind(texto(b.cargo, 120), texto(b.telefono, 40), `ingresado por ti el ${hoy.slice(8, 10)}/${hoy.slice(5, 7)}/${hoy.slice(0, 4)}`, new Date().toISOString(), id)
      .run();
    return r.meta.changes ? ok({ id }) : error(404, 'not_found', 'private', 'Ese contacto no está en ARGOS.');
  }
  if (sub === '/revision' && m === 'GET') {
    const r = await env.DB.prepare('SELECT id, momento, documento, motivo, resuelto FROM ar_revision ORDER BY resuelto, momento DESC LIMIT 200').all();
    return ok({ revision: r.results });
  }
  const imp = sub.match(/^\/importacion\/([0-9a-f-]{36})$/);
  if (imp && m === 'DELETE') {
    // Reversión de una importación: quita solo lo que entró en ella (los archivos por huella se conservan).
    const r = await env.DB.prepare('DELETE FROM ar_comprobante WHERE importacion_id = ?').bind(imp[1]).run();
    await env.DB.prepare('DELETE FROM ar_importacion WHERE id = ?').bind(imp[1]).run();
    return ok({ revertidos: r.meta.changes ?? 0 });
  }
  return error(404, 'not_found', 'private', 'Ruta de ARGOS no encontrada.');
}
