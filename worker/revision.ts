// 0.43 Revisión semanal: una sola vista de la semana (lunes a domingo, hora de Lima) con lo medido en STARK OS:
// CAENE (cobros con evidencia, facturas emitidas, pendientes por responsable), REACTOR (gastos e ingresos),
// las academias (minutos reales), ARC (completados y enfoque) y Chronos (sesiones de lectura).
// Solo cifras registradas: lo que no se midió no aparece y no se estima. PRIVADO.
import { resumenMark } from './mark';
import type { Env } from "./env";
import { error, json } from "./http/headers";
import { seguimiento } from "./argos";
import { MINUTOS_SQL } from "./pomodoro";
import { brujula } from "./brujula";
import { ntfy } from "./seguimientos";

const LIMA_MS = -5 * 3_600_000;
const fechaLima = (ms: number) =>
  new Date(ms + LIMA_MS).toISOString().slice(0, 10);
const sumarDias = (f: string, n: number) =>
  new Date(Date.parse(`${f}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const lunesDe = (f: string) => {
  const d = new Date(`${f}T12:00:00Z`).getUTCDay();
  return sumarDias(f, -((d + 6) % 7));
};
const esFecha = (v: unknown): v is string =>
  typeof v === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(v));
/** Inicio de un día de Lima en UTC (ISO), para comparar con marcas de tiempo guardadas en UTC. */
const inicioUtc = (f: string) =>
  new Date(Date.parse(`${f}T00:00:00-05:00`)).toISOString();

/** La semana que se revisa por defecto: el domingo, la que termina hoy; los demás días, la anterior. */
export function semanaPorDefecto(ahoraMs = Date.now()): string {
  const hoy = fechaLima(ahoraMs);
  const lunes = lunesDe(hoy);
  return new Date(`${hoy}T12:00:00Z`).getUTCDay() === 0
    ? lunes
    : sumarDias(lunes, -7);
}

type Rango = { desde: string; hasta: string; ini: string; fin: string };
const rango = (lunes: string): Rango => ({
  desde: lunes,
  hasta: sumarDias(lunes, 6),
  ini: inicioUtc(lunes),
  fin: inicioUtc(sumarDias(lunes, 7)),
});

async function estudio(env: Env, r: Rango) {
  const academias = await env.DB.prepare(
    `SELECT substr(clase_id, 1, 3) AS programa, COALESCE(SUM(${MINUTOS_SQL}), 0) AS m, COUNT(*) AS n FROM pomodoro
     WHERE clase_id IS NOT NULL AND tipo = 'enfoque' AND estado = 'completado' AND inicio >= ?1 AND inicio < ?2 GROUP BY programa`,
  )
    .bind(r.ini, r.fin)
    .all<{ programa: string; m: number; n: number }>();
  const ingles = await env.DB.prepare(
    "SELECT COALESCE(SUM((julianday(fin) - julianday(inicio)) * 1440), 0) AS m FROM in_sesion WHERE fecha >= ?1 AND fecha <= ?2",
  )
    .bind(r.desde, r.hasta)
    .first<{ m: number }>();
  const de = (p: string) =>
    Math.round(academias.results.find((a) => a.programa === p)?.m ?? 0);
  return {
    executive: de("SEA"),
    ia: de("SAI"),
    ingles: Math.round(ingles?.m ?? 0),
  };
}

async function finanzas(env: Env, r: Rango) {
  const tot = await env.DB.prepare(
    "SELECT tipo, COALESCE(SUM(monto), 0) AS s FROM reactor_movimiento WHERE fecha >= ?1 AND fecha <= ?2 AND tipo IN ('gasto','ingreso') GROUP BY tipo",
  )
    .bind(r.desde, r.hasta)
    .all<{ tipo: string; s: number }>();
  const cats = await env.DB.prepare(
    `SELECT COALESCE(c.nombre, 'Sin categoría') AS nombre, SUM(m.monto) AS s FROM reactor_movimiento m LEFT JOIN reactor_categoria c ON c.id = m.categoria_id
     WHERE m.fecha >= ?1 AND m.fecha <= ?2 AND m.tipo = 'gasto' GROUP BY nombre ORDER BY s DESC LIMIT 5`,
  )
    .bind(r.desde, r.hasta)
    .all<{ nombre: string; s: number }>();
  const t = (k: string) => tot.results.find((x) => x.tipo === k)?.s ?? 0;
  return {
    gastos: t("gasto") / 100,
    ingresos: t("ingreso") / 100,
    categorias: cats.results.map((c) => ({
      nombre: c.nombre,
      monto: c.s / 100,
    })),
  };
}

async function productividad(env: Env, r: Rango) {
  const hechos = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM aviso WHERE origen = 'arc' AND completado >= ?1 AND completado < ?2",
  )
    .bind(r.ini, r.fin)
    .first<{ n: number }>();
  const enfoque = await env.DB.prepare(
    `SELECT COALESCE(SUM(${MINUTOS_SQL}), 0) AS m FROM pomodoro WHERE tipo = 'enfoque' AND estado = 'completado' AND inicio >= ?1 AND inicio < ?2`,
  )
    .bind(r.ini, r.fin)
    .first<{ m: number }>();
  const entreno = await resumenMark(env, r.desde, r.hasta);
  const lectura = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM ch_sesion WHERE creado >= ?1 AND creado < ?2",
  )
    .bind(r.ini, r.fin)
    .first<{ n: number }>();
  return {
    arc_completados: hechos?.n ?? 0,
    enfoque_min: Math.round(enfoque?.m ?? 0),
    sesiones_lectura: lectura?.n ?? 0,
    entrenos: entreno.sesiones,
    series_entreno: entreno.series,
  };
}

async function caene(env: Env, r: Rango) {
  // Cobrado: solo evidencias que cuentan (alta o confirmada), nunca una factura emitida.
  const cobros = await env.DB.prepare(
    `SELECT COALESCE(moneda, 'PEN') AS moneda, SUM(monto_c) AS s, COUNT(*) AS n FROM ar_cobro
     WHERE tipo IN ('pago','detraccion','manual') AND estado != 'descartado' AND monto_c IS NOT NULL AND (confianza = 'alta' OR estado = 'confirmado')
       AND fecha >= ?1 AND fecha <= ?2 GROUP BY moneda`,
  )
    .bind(r.desde, r.hasta)
    .all<{ moneda: string; s: number; n: number }>();
  const porConfirmar = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM ar_cobro WHERE estado = 'detectado' AND confianza = 'media' AND fecha >= ?1 AND fecha <= ?2",
  )
    .bind(r.desde, r.hasta)
    .first<{ n: number }>();
  const emitidas = await env.DB.prepare(
    "SELECT moneda, SUM(total_c) AS s, COUNT(*) AS n FROM ar_comprobante WHERE tipo = 'FE' AND fecha >= ?1 AND fecha <= ?2 GROUP BY moneda",
  )
    .bind(r.desde, r.hasta)
    .all<{ moneda: string; s: number; n: number }>();
  const seg = await seguimiento(env, sumarDias(r.hasta, 1));
  return {
    cobrado: cobros.results.map((c) => ({
      moneda: c.moneda,
      monto: c.s / 100,
      evidencias: c.n,
    })),
    cobros_por_confirmar: porConfirmar?.n ?? 0,
    emitidas: emitidas.results.map((e) => ({
      moneda: e.moneda,
      monto: e.s / 100,
      facturas: e.n,
    })),
    por_hacer: seg.sin_respuesta.filter((p) => p.motivo === "accion").length,
    por_responsable: seg.por_responsable,
  };
}

export async function revision(env: Env, lunes: string) {
  const r = rango(lunes);
  const ant = rango(sumarDias(lunes, -7));
  const [e, eAnt, f, fAnt, p, c, b] = await Promise.all([
    estudio(env, r),
    estudio(env, ant),
    finanzas(env, r),
    finanzas(env, ant),
    productividad(env, r),
    caene(env, r),
    brujula(env, r),
  ]);
  return {
    semana: { desde: r.desde, hasta: r.hasta },
    estudio: { ...e, anterior: eAnt },
    finanzas: { ...f, gastos_anterior: fAnt.gastos },
    productividad: p,
    caene: c,
    brujula: b,
  };
}

export async function rutasRevision(
  request: Request,
  env: Env,
  path: string,
): Promise<Response | null> {
  if (path !== "/api/private/revision") return null;
  if (request.method !== "GET")
    return error(405, "method_not_allowed", "private", "Método no permitido.");
  const q = new URL(request.url).searchParams.get("semana");
  const lunes = esFecha(q) ? lunesDe(q) : semanaPorDefecto();
  return json(
    { ok: true, ...(await revision(env, lunes)) },
    { surface: "private" },
  );
}

/** Domingo desde las 20:00 de Lima: un aviso por ntfy, una sola vez por semana. */
export async function avisoRevisionSemanal(
  env: Env,
  ahoraMs = Date.now(),
): Promise<boolean> {
  const lima = new Date(ahoraMs + LIMA_MS);
  if (lima.getUTCDay() !== 0 || lima.getUTCHours() < 20) return false;
  const semana = lunesDe(fechaLima(ahoraMs));
  const ya = await env.DB.prepare(
    "SELECT valor FROM sistema_estado WHERE clave = 'revision_semanal'",
  ).first<{ valor: string }>();
  if (ya?.valor === semana) return false;
  const enviado = await ntfy(env, {
    title: "STARK OS · revisión semanal",
    message:
      "Tu semana en una sola vista: CAENE, finanzas, academias y productividad.",
    tags: ["bar_chart"],
    click: `${env.APP_URL}/revision`,
  });
  if (enviado)
    await env.DB.prepare(
      "INSERT INTO sistema_estado (clave, valor, actualizado) VALUES ('revision_semanal', ?1, ?2) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado",
    )
      .bind(semana, new Date(ahoraMs).toISOString())
      .run();
  return enviado;
}
