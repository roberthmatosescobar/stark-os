// ARGOS 0.36 · Cobranza: guarda el texto de los PDF, lo interpreta con argos-cobranza.ts y arma el estado de cobro.
import type { Env } from './env';
import { EMISORES, soles, TC_INFORME, type Emisor } from './argos-calculo';
import { estadoCobro, leerAviso, leerConstancia, leerFactura, montosDeAviso, type Evidencia, type FacturaParaCobro, type Moneda } from './argos-cobranza';

const iso = () => new Date().toISOString();
const RUCS = Object.values(EMISORES).map((e) => e.ruc);
const EMISOR_DE_RUC = new Map(Object.entries(EMISORES).map(([k, v]) => [v.ruc, k as Emisor]));
const fechaCorta = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`;
const MAX_TEXTO = 20_000;

type FilaFactura = {
  id: string;
  grupo: string;
  ruc: string;
  cliente: string;
  fecha: string;
  moneda: Moneda;
  total_c: number;
  detraccion_c: number | null;
  neto_c: number | null;
  forma_pago: string | null;
  vencimiento: string | null;
  notas_c: number;
};

const SQL_FACTURAS = `SELECT c.id, c.grupo, c.ruc, c.cliente, c.fecha, c.moneda, c.total_c, c.detraccion_c, c.neto_c, c.forma_pago, c.vencimiento,
  COALESCE((SELECT SUM(n.total_c) FROM ar_comprobante n WHERE n.tipo = 'NC' AND n.referencia = c.id), 0) AS notas_c
  FROM ar_comprobante c WHERE c.tipo = 'FE'`;

async function facturasPorRef(env: Env, serie: string, numero: number): Promise<FilaFactura[]> {
  const ids = Object.keys(EMISORES).map((e) => `${e}-${serie}-${numero}`);
  return (await env.DB.prepare(`${SQL_FACTURAS} AND c.id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<FilaFactura>()).results;
}

/** Correo(s) donde llegó este archivo: de ellos sale la empresa y la fecha del aviso. */
async function correosDe(env: Env, sha: string) {
  return (
    await env.DB.prepare(
      "SELECT c.id, c.grupo, c.fecha, c.direccion, c.asunto, a.nombre FROM ar_correo_adjunto a JOIN ar_correo c ON c.id = a.correo_id WHERE a.sha = ? ORDER BY c.fecha",
    )
      .bind(sha)
      .all<{ id: string; grupo: string | null; fecha: string; direccion: string; asunto: string | null; nombre: string }>()
  ).results;
}

const insertarCobro = (env: Env, c: { id: string; comprobante_id: string; tipo: string; monto_c: number | null; moneda: string | null; fecha: string | null; referencia: string | null; confianza: 'alta' | 'media'; archivo_sha: string | null; correo_id: string | null; fuente: string }) =>
  env.DB.prepare(
    `INSERT INTO ar_cobro (id, comprobante_id, tipo, monto_c, moneda, fecha, referencia, confianza, estado, archivo_sha, correo_id, fuente, creado, actualizado)
     VALUES (?,?,?,?,?,?,?,?, 'detectado', ?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET monto_c = excluded.monto_c, fecha = excluded.fecha, referencia = excluded.referencia, confianza = excluded.confianza,
       fuente = excluded.fuente, actualizado = excluded.actualizado WHERE ar_cobro.estado = 'detectado'`,
  ).bind(c.id, c.comprobante_id, c.tipo, c.monto_c, c.moneda, c.fecha, c.referencia, c.confianza, c.archivo_sha, c.correo_id, c.fuente.slice(0, 300), iso(), iso());

const comoFactura = (f: FilaFactura): FacturaParaCobro => ({ ...f, notas_c: Number(f.notas_c) || 0 });

/** Avisos de pago: cada factura citada se busca en la empresa del correo (o por el RUC del cliente en el texto). */
async function aplicarAviso(env: Env, texto: string, origen: { sha: string | null; correo_id: string | null; grupo: string | null; fecha: string; nombre: string }) {
  const aviso = leerAviso(texto);
  if (!aviso) return 0;
  const rucsTexto = new Set([...texto.matchAll(/(?<!\d)(\d{11})(?!\d)/g)].map((m) => m[1]));
  const facturas: FilaFactura[] = [];
  for (const r of aviso.refs.slice(0, 20)) {
    const cand = (await facturasPorRef(env, r.serie, r.numero)).filter((f) => (origen.grupo ? f.grupo === origen.grupo : rucsTexto.has(f.ruc)));
    if (cand.length === 1) facturas.push(cand[0]);
    else if (cand.length > 1) {
      // Misma serie y número en dos empresas de CAENE: solo se elige si el monto del aviso calza con una sola.
      const calzan = cand.filter((f) => montosDeAviso(aviso, [comoFactura(f)]).get(f.id) != null);
      if (calzan.length === 1) facturas.push(calzan[0]);
    }
  }
  if (!facturas.length) return 0;
  const montos = montosDeAviso(aviso, facturas.map(comoFactura));
  const stmts = facturas.map((f) => {
    const monto = montos.get(f.id) ?? null;
    return insertarCobro(env, {
      id: `${origen.sha ? `pdf-${origen.sha.slice(0, 16)}` : `cor-${origen.correo_id}`}-${f.id}`.slice(0, 200),
      comprobante_id: f.id,
      tipo: aviso.programado ? 'programado' : 'pago',
      monto_c: monto,
      moneda: monto != null ? f.moneda : null,
      fecha: aviso.fecha ?? origen.fecha.slice(0, 10),
      referencia: aviso.operacion,
      confianza: monto != null && !aviso.programado ? 'alta' : 'media',
      archivo_sha: origen.sha,
      correo_id: origen.correo_id,
      fuente: `${aviso.programado ? 'Aviso de pago programado' : 'Aviso de pago del cliente'} (${origen.nombre}, ${fechaCorta(origen.fecha.slice(0, 10))})`,
    });
  });
  await env.DB.batch(stmts);
  return stmts.length;
}

/** Guarda el texto de un PDF y aplica lo que diga: datos de la factura, depósito de detracción o aviso de pago. */
export async function procesarTexto(env: Env, sha: string, textoCrudo: string): Promise<{ clase: string; cambios: number }> {
  const texto = String(textoCrudo ?? '').slice(0, MAX_TEXTO);
  let clase = 'otro',
    cambios = 0;
  const fac = leerFactura(texto, RUCS);
  if (fac) {
    clase = 'factura';
    const id = `${EMISOR_DE_RUC.get(fac.ruc_emisor)}-${fac.serie}-${fac.numero}`;
    const r = await env.DB.prepare(
      "UPDATE ar_comprobante SET forma_pago = COALESCE(?, forma_pago), vencimiento = COALESCE(?, vencimiento), detraccion_c = COALESCE(?, detraccion_c), neto_c = COALESCE(?, neto_c) WHERE id = ? AND tipo = 'FE'",
    )
      .bind(fac.forma_pago, fac.vencimiento, fac.detraccion_c, fac.neto_c, id)
      .run();
    cambios = r.meta.changes ?? 0;
  } else {
    const dep = leerConstancia(texto, RUCS);
    const correos = await correosDe(env, sha);
    const nombre = correos[0]?.nombre ?? (await env.DB.prepare('SELECT nombre FROM ar_archivo WHERE sha = ?').bind(sha).first<{ nombre: string }>())?.nombre ?? 'PDF';
    if (dep) {
      clase = 'detraccion';
      const id = `${EMISOR_DE_RUC.get(dep.ruc_proveedor)}-${dep.serie}-${dep.numero}`;
      const f = (await env.DB.prepare(`${SQL_FACTURAS} AND c.id = ?`).bind(id).first<FilaFactura>()) ?? null;
      if (f) {
        // Si el PDF de la factura dice cuánto era la detracción, el depósito debe calzar; si no calza, queda por confirmar.
        const calza = f.detraccion_c == null || Math.abs(f.detraccion_c - dep.monto_c) <= 100;
        await insertarCobro(env, {
          id: `det-${sha.slice(0, 16)}-${f.id}`,
          comprobante_id: f.id,
          tipo: 'detraccion',
          monto_c: dep.monto_c,
          moneda: 'PEN',
          fecha: dep.fecha,
          referencia: dep.constancia,
          confianza: calza ? 'alta' : 'media',
          archivo_sha: sha,
          correo_id: correos[0]?.id ?? null,
          fuente: `Constancia de detracción (${nombre}${dep.fecha ? `, ${fechaCorta(dep.fecha)}` : ''})`,
        }).run();
        cambios = 1;
      }
    } else {
      const entrante = correos.find((c) => c.direccion === 'entrante');
      if (entrante) {
        cambios = await aplicarAviso(env, texto, { sha, correo_id: entrante.id, grupo: entrante.grupo, fecha: entrante.fecha, nombre });
        if (cambios) clase = 'aviso_pago';
      }
    }
  }
  await env.DB.prepare(
    'INSERT INTO ar_archivo_texto (sha, texto, clase, extraido) VALUES (?,?,?,?) ON CONFLICT(sha) DO UPDATE SET texto = excluded.texto, clase = excluded.clase, extraido = excluded.extraido',
  )
    .bind(sha, texto, clase, iso())
    .run();
  return { clase, cambios };
}

/** Avisos de pago escritos en el cuerpo del correo (sin PDF). */
export async function procesarCuerpo(env: Env, correo: { id: string; grupo: string | null; fecha: string; asunto: string | null }, cuerpo: string) {
  return aplicarAviso(env, `${correo.asunto ?? ''}\n${cuerpo}`.slice(0, MAX_TEXTO), { sha: null, correo_id: correo.id, grupo: correo.grupo, fecha: correo.fecha, nombre: `correo «${(correo.asunto ?? '').slice(0, 60)}»` });
}

/** Vuelve a leer los avisos de pago escritos en correos ya guardados (cuando mejoran las reglas, p. ej. conformidades de FNE). */
export async function releerAvisosDeCorreo(env: Env, desde: string) {
  const filas = (
    await env.DB.prepare(
      `SELECT c.id, c.grupo, c.fecha, c.asunto, COALESCE(t.texto, c.extracto) AS texto FROM ar_correo c LEFT JOIN ar_correo_texto t ON t.correo_id = c.id
       WHERE c.direccion = 'entrante' AND c.fecha >= ? AND (c.asunto LIKE '%FNE%' OR c.asunto LIKE '%conformidad%' OR c.asunto LIKE '%pago%' OR c.asunto LIKE '%abono%')
       ORDER BY c.fecha DESC LIMIT 200`,
    )
      .bind(desde)
      .all<{ id: string; grupo: string | null; fecha: string; asunto: string | null; texto: string | null }>()
  ).results;
  let cambios = 0;
  for (const f of filas) if (f.texto) cambios += await procesarCuerpo(env, { id: f.id, grupo: f.grupo, fecha: new Date(f.fecha).toISOString(), asunto: f.asunto }, f.texto);
  return { revisados: filas.length, cambios };
}

/** PDF guardados que aún no se han leído (facturas del paquete y adjuntos de correo). */
export async function textosPendientes(env: Env, limite = 60) {
  const [lista, total] = await Promise.all([
    env.DB.prepare(
      "SELECT a.sha, a.nombre FROM ar_archivo a LEFT JOIN ar_archivo_texto t ON t.sha = a.sha WHERE a.completo = 1 AND t.sha IS NULL AND (a.mime LIKE '%pdf%' OR lower(a.nombre) LIKE '%.pdf') ORDER BY a.creado LIMIT ?",
    )
      .bind(limite)
      .all<{ sha: string; nombre: string }>(),
    env.DB.prepare(
      "SELECT COUNT(*) n FROM ar_archivo a LEFT JOIN ar_archivo_texto t ON t.sha = a.sha WHERE a.completo = 1 AND t.sha IS NULL AND (a.mime LIKE '%pdf%' OR lower(a.nombre) LIKE '%.pdf')",
    ).first<{ n: number }>(),
  ]);
  return { pendientes: lista.results, total: total?.n ?? 0 };
}

type FilaCobro = Evidencia & { id: string; comprobante_id: string; referencia: string | null; archivo_sha: string | null; correo_id: string | null; fuente: string };

async function evidenciasPor(env: Env, ids?: string[]) {
  const q = ids?.length
    ? env.DB.prepare(`SELECT * FROM ar_cobro WHERE comprobante_id IN (${ids.map(() => '?').join(',')}) ORDER BY fecha`).bind(...ids)
    : env.DB.prepare('SELECT * FROM ar_cobro ORDER BY fecha');
  const m = new Map<string, FilaCobro[]>();
  for (const e of (await q.all<FilaCobro>()).results) m.set(e.comprobante_id, [...(m.get(e.comprobante_id) ?? []), e]);
  return m;
}

const vistaEvidencia = (e: FilaCobro) => ({
  id: e.id,
  tipo: e.tipo,
  monto: e.monto_c == null ? null : e.monto_c / 100,
  moneda: e.moneda,
  fecha: e.fecha,
  referencia: e.referencia,
  confianza: e.confianza,
  estado: e.estado,
  archivo_sha: e.archivo_sha,
  correo_id: e.correo_id,
  fuente: e.fuente,
});

/** Cobro de las facturas de una empresa (para su ficha). */
export async function cobroDeGrupo(env: Env, grupo: string, hoy: string) {
  const fs = (await env.DB.prepare(`${SQL_FACTURAS} AND c.grupo = ?`).bind(grupo).all<FilaFactura>()).results;
  const evs = await evidenciasPor(env, fs.map((f) => f.id));
  return new Map(
    fs.map((f) => {
      const e = evs.get(f.id) ?? [];
      const st = estadoCobro(comoFactura(f), e, hoy);
      return [
        f.id,
        {
          ...st,
          esperado: st.esperado_c / 100,
          cobrado: st.cobrado_c / 100,
          falta: st.falta_c / 100,
          detraccion: f.detraccion_c == null ? null : f.detraccion_c / 100,
          forma_pago: f.forma_pago,
          evidencias: e.map(vistaEvidencia),
        },
      ];
    }),
  );
}

const enSoles = (c: number, moneda: string) => soles(moneda === 'USD' ? c * TC_INFORME : c * 1000);

/** Panorama de cobranza de un año: cuánto tiene evidencia de cobro y cuánto no, por empresa. */
export async function cobranza(env: Env, anio: number | null, hoy: string) {
  const fs = (await env.DB.prepare(`${SQL_FACTURAS}${anio ? ' AND substr(c.fecha, 1, 4) = ?' : ''} ORDER BY c.fecha`).bind(...(anio ? [String(anio)] : [])).all<FilaFactura>()).results;
  const evs = await evidenciasPor(env);
  const anios = (await env.DB.prepare("SELECT DISTINCT substr(fecha, 1, 4) a FROM ar_comprobante WHERE tipo = 'FE' ORDER BY a").all<{ a: string }>()).results.map((x) => Number(x.a));
  const tot = { facturado: 0, cobrado: 0, por_confirmar: 0, vencido: 0, por_vencer: 0, sin_fecha: 0, programado: 0 };
  const cuenta: Record<string, number> = {};
  const porOrg = new Map<string, { grupo: string; nombre: string; vencido: number; por_vencer: number; sin_fecha: number; por_confirmar: number; facturas: number; dias_max: number | null }>();
  const porConfirmar: Record<string, unknown>[] = [];
  const vencidas: Record<string, unknown>[] = [];
  for (const f of fs) {
    const e = evs.get(f.id) ?? [];
    const st = estadoCobro(comoFactura(f), e, hoy);
    cuenta[st.estado] = (cuenta[st.estado] ?? 0) + 1;
    if (st.estado === 'anulada') continue;
    const S = (c: number) => enSoles(c, f.moneda);
    tot.facturado += S(st.esperado_c);
    tot.cobrado += S(st.cobrado_c);
    const o = porOrg.get(f.grupo) ?? { grupo: f.grupo, nombre: f.cliente, vencido: 0, por_vencer: 0, sin_fecha: 0, por_confirmar: 0, facturas: 0, dias_max: null };
    const falta = S(st.falta_c);
    if (st.estado === 'por_confirmar') {
      tot.por_confirmar += falta;
      o.por_confirmar += falta;
      for (const x of e.filter((y) => y.estado === 'detectado' && (y.confianza === 'media' || y.monto_c == null)))
        porConfirmar.push({ ...vistaEvidencia(x), comprobante_id: f.id, nombre: f.cliente, grupo: f.grupo, total: f.total_c / 100, moneda_factura: f.moneda });
    } else if (st.estado === 'vencida' || st.estado === 'parcial') {
      if (st.dias != null && st.dias > 0) {
        tot.vencido += falta;
        o.vencido += falta;
        o.dias_max = Math.max(o.dias_max ?? 0, st.dias);
        vencidas.push({ id: f.id, grupo: f.grupo, nombre: f.cliente, fecha: f.fecha, vence: st.vence, dias: st.dias, falta: st.falta_c / 100, moneda: f.moneda, estado: st.estado });
      } else {
        tot.por_vencer += falta;
        o.por_vencer += falta;
      }
    } else if (st.estado === 'por_vencer') {
      tot.por_vencer += falta;
      o.por_vencer += falta;
    } else if (st.estado === 'programada') tot.programado += falta;
    else if (st.estado === 'sin_evidencia') {
      tot.sin_fecha += falta;
      o.sin_fecha += falta;
    }
    if (st.estado !== 'cobrada') o.facturas++;
    porOrg.set(f.grupo, o);
  }
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const [pend, textos] = await Promise.all([
    textosPendientes(env, 0),
    env.DB.prepare('SELECT clase, COUNT(*) n FROM ar_archivo_texto GROUP BY clase').all<{ clase: string; n: number }>(),
  ]);
  return {
    anio,
    anios,
    hoy,
    totales: Object.fromEntries(Object.entries(tot).map(([k, v]) => [k, r2(v)])),
    facturas: cuenta,
    organizaciones: [...porOrg.values()]
      .filter((o) => o.facturas > 0)
      .map((o) => ({ ...o, vencido: r2(o.vencido), por_vencer: r2(o.por_vencer), sin_fecha: r2(o.sin_fecha), por_confirmar: r2(o.por_confirmar) }))
      .sort((a, b) => b.vencido - a.vencido || b.por_confirmar - a.por_confirmar || b.sin_fecha + b.por_vencer - (a.sin_fecha + a.por_vencer))
      .slice(0, 60),
    por_confirmar: porConfirmar.slice(0, 40),
    vencidas: vencidas.sort((a, b) => Number(b.dias) - Number(a.dias)).slice(0, 60),
    documentos: { por_leer: pend.total, leidos: Object.fromEntries(textos.results.map((t) => [t.clase ?? 'otro', t.n])) },
  };
}

/** Tus decisiones: confirmar o descartar una evidencia dudosa, o registrar un cobro que tú sabes (con nota). */
export async function decidirCobro(env: Env, b: Record<string, unknown>, hoy: string) {
  const accion = String(b.accion ?? '');
  const ahora = iso();
  const marca = `${hoy.slice(8, 10)}/${hoy.slice(5, 7)}/${hoy.slice(0, 4)}`;
  if (accion === 'confirmar' || accion === 'descartar') {
    const id = typeof b.id === 'string' ? b.id.slice(0, 200) : '';
    const monto = b.monto == null || b.monto === '' ? null : Math.round(Number(b.monto) * 100);
    if (monto != null && (!Number.isFinite(monto) || monto <= 0)) return { error: 'Monto no válido.' };
    const antes = await env.DB.prepare('SELECT monto_c FROM ar_cobro WHERE id = ?').bind(id).first<{ monto_c: number | null }>();
    if (!antes) return { error: 'Esa evidencia no está en ARGOS.' };
    if (accion === 'confirmar' && antes.monto_c == null && monto == null) return { error: 'Para confirmarlo, escribe el monto que se cobró.' };
    await env.DB.prepare(
      `UPDATE ar_cobro SET estado = ?, monto_c = COALESCE(?, monto_c), moneda = CASE WHEN ? IS NULL THEN moneda ELSE COALESCE(moneda, (SELECT moneda FROM ar_comprobante WHERE id = ar_cobro.comprobante_id)) END,
         fuente = fuente || ?, actualizado = ? WHERE id = ?`,
    )
      .bind(accion === 'confirmar' ? 'confirmado' : 'descartado', monto, monto, ` · ${accion === 'confirmar' ? 'confirmado' : 'descartado'} por ti el ${marca}`, ahora, id)
      .run();
    return { id };
  }
  if (accion === 'registrar') {
    const comp = typeof b.comprobante_id === 'string' ? b.comprobante_id.slice(0, 60) : '';
    const f = await env.DB.prepare("SELECT id, moneda FROM ar_comprobante WHERE id = ? AND tipo = 'FE'").bind(comp).first<{ id: string; moneda: string }>();
    if (!f) return { error: 'Esa factura no está en ARGOS.' };
    const monto = Math.round(Number(b.monto) * 100);
    const fecha = typeof b.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.fecha) ? b.fecha : null;
    const nota = typeof b.nota === 'string' ? b.nota.trim().slice(0, 200) : '';
    if (!Number.isFinite(monto) || monto <= 0) return { error: 'Escribe el monto cobrado.' };
    if (!nota) return { error: 'Escribe de dónde sale (por ejemplo: «estado de cuenta BCP, abono del 05/11»).' };
    const id = `man-${f.id}-${Date.now().toString(36)}`;
    await env.DB.prepare(
      `INSERT INTO ar_cobro (id, comprobante_id, tipo, monto_c, moneda, fecha, referencia, confianza, estado, archivo_sha, correo_id, fuente, creado, actualizado)
       VALUES (?,?, 'manual', ?,?,?, NULL, 'alta', 'confirmado', NULL, NULL, ?,?,?)`,
    )
      .bind(id, f.id, monto, f.moneda, fecha, `Registrado por ti el ${marca}: ${nota}`, ahora, ahora)
      .run();
    return { id };
  }
  return { error: 'Acción no válida.' };
}

/** 0.72 Para las preguntas libres: estado de cobro y pagos con evidencia de cada factura (montos en céntimos). */
export interface CobroFactura {
  estado: string;
  moneda: string;
  esperado_c: number;
  cobrado_c: number;
  falta_c: number;
  pagos: { tipo: string; fecha: string | null; monto_c: number | null; moneda: string | null; seguro: boolean }[];
}
export async function cobrosTodos(env: Env, hoy: string): Promise<Map<string, CobroFactura>> {
  const fs = (await env.DB.prepare(SQL_FACTURAS).all<FilaFactura>()).results;
  const evs = await evidenciasPor(env);
  const out = new Map<string, CobroFactura>();
  for (const f of fs) {
    const e = evs.get(f.id) ?? [];
    const st = estadoCobro(comoFactura(f), e, hoy);
    out.set(f.id, {
      estado: st.estado,
      moneda: f.moneda,
      esperado_c: st.esperado_c,
      cobrado_c: st.cobrado_c,
      falta_c: st.falta_c,
      pagos: e
        .filter((x) => x.estado !== 'descartado' && x.tipo !== 'programado')
        .map((x) => ({ tipo: x.tipo, fecha: x.fecha, monto_c: x.monto_c, moneda: x.moneda, seguro: x.confianza === 'alta' || x.estado === 'confirmado' })),
    });
  }
  return out;
}
