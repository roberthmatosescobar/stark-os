// STARK OS 0.54 · MARK, entrenamiento (PRIVADO). La rutina semanal vive en D1 (mk_ajuste 'rutina'), cargada por el dueño
// desde la consola de D1: nunca va en el repositorio. Aquí se guardan ajustes, series por ejercicio y día, sesiones y peso.
// Al terminar una sesión se marca solo el paso de ejercicio de la rutina de mañana (Ritmo diario).
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { ntfy } from './seguimientos';

const iso = () => new Date().toISOString();
const fechaOk = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));
const hoyLima = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const sumarDias = (f: string, n: number) => new Date(Date.parse(`${f}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const leer = <T>(s: string | null | undefined, d: T): T => {
  if (!s) return d;
  try {
    return JSON.parse(s) as T;
  } catch {
    return d;
  }
};

export type Serie = { kg: string; n: string; ok: boolean };
export type Rutina = { dias: { d: string; t: string; casa?: unknown; sf?: unknown }[] } & Record<string, unknown>;

/** Una rutina mínima válida: siete días con nombre y título. El resto lo interpreta la app. */
export function rutinaValida(r: unknown): r is Rutina {
  if (!r || typeof r !== 'object') return false;
  const dias = (r as Rutina).dias;
  return Array.isArray(dias) && dias.length === 7 && dias.every((d) => d && typeof d.d === 'string' && typeof d.t === 'string');
}

/** Limpia las series que llegan del teléfono: máximo 10, textos cortos, números simples. */
export function limpiarSeries(v: unknown): Serie[] | null {
  if (!Array.isArray(v) || v.length > 10) return null;
  const num = (x: unknown) => (typeof x === 'string' || typeof x === 'number' ? String(x).trim().replace(',', '.').slice(0, 8) : '');
  return v.map((s) => {
    const o = (s ?? {}) as Record<string, unknown>;
    const kg = num(o.kg);
    const n = num(o.n);
    return { kg: /^\d{0,3}(\.\d{1,2})?$/.test(kg) ? kg : '', n: /^\d{0,4}$/.test(n) ? n : '', ok: o.ok === true };
  });
}

/** Racha de días con al menos una serie hecha, hasta hoy o ayer. */
export function rachaDias(fechas: string[], hoy: string) {
  const set = new Set(fechas);
  let d = set.has(hoy) ? hoy : sumarDias(hoy, -1);
  let n = 0;
  while (set.has(d)) {
    n++;
    d = sumarDias(d, -1);
  }
  return n;
}

/** Récord por ejercicio: el mayor peso hecho; a igual peso, más repeticiones. Sin peso, más repeticiones. */
export function records(filas: { ejercicio: number; fecha: string; series: string }[]) {
  const r: Record<number, { kg: number; n: number; fecha: string }> = {};
  for (const f of filas) {
    for (const s of leer<Serie[]>(f.series, [])) {
      if (!s.ok) continue;
      const kg = Number(s.kg) || 0;
      const n = Number(s.n) || 0;
      if (!kg && !n) continue;
      const act = r[f.ejercicio];
      if (!act || kg > act.kg || (kg === act.kg && n > act.n)) r[f.ejercicio] = { kg, n, fecha: f.fecha };
    }
  }
  return r;
}

async function ajustes(env: Env) {
  const filas = await env.DB.prepare('SELECT clave, valor FROM mk_ajuste').all<{ clave: string; valor: string }>();
  const a = Object.fromEntries(filas.results.map((f) => [f.clave, f.valor]));
  const rutina = leer<unknown>(a.rutina, null);
  return {
    lugar: (a.lugar === 'sf' ? 'sf' : 'casa') as 'casa' | 'sf',
    series: a.series === '4' ? 4 : 3,
    rutina: rutinaValida(rutina) ? rutina : null,
    rutina_invalida: !!a.rutina && !rutinaValida(rutina),
    equipo: typeof a.equipo === 'string' ? a.equipo.slice(0, 500) : '',
    aviso: a.aviso !== 'no',
    aviso_hora: horaAvisoOk(a.aviso_hora) ? a.aviso_hora : AVISO_HORA,
  };
}
// M4.4: aviso diario de entrenamiento por ntfy (por defecto a las 7:00 de Lima; se puede apagar o mover en medias horas).
export const AVISO_HORA = '07:00';
export const horaAvisoOk = (v: unknown): v is string => typeof v === 'string' && /^(0[4-9]|1\d|2[0-3]):(00|30)$/.test(v);
const aMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

/** Texto del aviso con lo que trae la rutina de hoy (sin datos privados más allá del título y los conteos). */
export function textoAviso(r: Rutina, diaSemana: number, lugar: 'casa' | 'sf') {
  const d = r.dias[diaSemana] as Rutina['dias'][number] & { casa?: unknown[][] | null; sf?: unknown[][]; suave?: number; c?: string };
  if (!d) return null;
  const lista = (lugar === 'casa' && Array.isArray(d.casa) ? d.casa : Array.isArray(d.sf) ? d.sf : []) as unknown[][];
  const series = lista.reduce((n, x) => n + (Number(x[1]) || 0), 0);
  const detalle = d.suave ? `Día suave · ${lista.length} ejercicios.` : `${lista.length} ejercicios · ${series} series${d.c ? ' · con calentamiento y estiramiento' : ''}.`;
  return { title: `MARK · Hoy: ${String(d.t).slice(0, 80)}`, message: detalle };
}

/** Cron cada 30 min: desde la hora elegida, un solo aviso al día; no avisa si la sesión de hoy ya está terminada. */
export async function avisoMark(env: Env, ahoraMs = Date.now()): Promise<boolean> {
  const lima = new Date(ahoraMs - 5 * 3600e3);
  const fecha = lima.toISOString().slice(0, 10);
  const a = await ajustes(env);
  if (!a.aviso || !a.rutina) return false;
  const min = lima.getUTCHours() * 60 + lima.getUTCMinutes();
  // Solo en la ventana de 3 h desde la hora elegida: si el aviso falló temprano, no llega de noche.
  if (min < aMin(a.aviso_hora) || min > aMin(a.aviso_hora) + 180) return false;
  const ya = await env.DB.prepare("SELECT valor FROM sistema_estado WHERE clave = 'mark_aviso'").first<{ valor: string }>();
  if (ya?.valor === fecha) return false;
  const hecha = await env.DB.prepare('SELECT 1 AS x FROM mk_sesion WHERE fecha = ?').bind(fecha).first();
  const texto = hecha ? null : textoAviso(a.rutina, (lima.getUTCDay() + 6) % 7, a.lugar);
  const enviado = texto ? await ntfy(env, { clase: 'urgente', ...texto, click: `${env.APP_URL}/explorar/mark`, tags: ['muscle'] }) : false;
  if (enviado || !texto)
    await env.DB.prepare(
      "INSERT INTO sistema_estado (clave, valor, actualizado) VALUES ('mark_aviso', ?1, ?2) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado",
    )
      .bind(fecha, new Date(ahoraMs).toISOString())
      .run();
  return enviado;
}
async function guardarAjuste(env: Env, clave: string, valor: string) {
  await env.DB.prepare('INSERT INTO mk_ajuste (clave, valor, actualizado) VALUES (?1, ?2, ?3) ON CONFLICT(clave) DO UPDATE SET valor = ?2, actualizado = ?3').bind(clave, valor, iso()).run();
}

/** Marca el paso de ejercicio de la rutina de mañana (el primero cuyo id empieza por «ejercicio»). */
async function marcarPasoEjercicio(env: Env, fecha: string) {
  const fila = await env.DB.prepare("SELECT valor FROM rt_ajuste WHERE clave = 'rutina'").first<{ valor: string }>();
  const pasos = leer<{ id: string }[]>(fila?.valor, [{ id: 'despertar' }, { id: 'activacion' }, { id: 'ejercicio' }, { id: 'briefing' }, { id: 'primera-meta' }]);
  const paso = pasos.find((p) => p.id.startsWith('ejercicio'));
  if (!paso) return false;
  const dia = await env.DB.prepare('SELECT rutina FROM rt_dia WHERE fecha = ?').bind(fecha).first<{ rutina: string }>();
  const hechos = new Set(leer<string[]>(dia?.rutina, []));
  hechos.add(paso.id);
  const lista = pasos.map((p) => p.id).filter((id) => hechos.has(id));
  const completa = lista.length === pasos.length ? 1 : 0;
  await env.DB.prepare(
    'INSERT INTO rt_dia (fecha, rutina, manana_completa, actualizado) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(fecha) DO UPDATE SET rutina = ?2, manana_completa = ?3, actualizado = ?4',
  )
    .bind(fecha, JSON.stringify(lista), completa, iso())
    .run();
  return true;
}

/** Resumen semanal para la Revisión: sesiones terminadas y series hechas. */
export async function resumenMark(env: Env, desde: string, hasta: string) {
  const [s, h] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) AS n FROM mk_sesion WHERE fecha >= ?1 AND fecha <= ?2').bind(desde, hasta).first<{ n: number }>(),
    env.DB.prepare('SELECT COALESCE(SUM(hechas), 0) AS n FROM mk_serie WHERE fecha >= ?1 AND fecha <= ?2').bind(desde, hasta).first<{ n: number }>(),
  ]);
  return { sesiones: s?.n ?? 0, series: h?.n ?? 0 };
}

export async function rutasMark(request: Request, env: Env, path: string): Promise<Response | null> {
  if (!path.startsWith('/api/private/mark')) return null;
  const m = request.method;
  if (m !== 'GET' && !sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');
  const mal = (msg: string) => error(400, 'invalido', 'private', msg);
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;

  if (path === '/api/private/mark' && m === 'GET') {
    const hoy = hoyLima();
    const desde = sumarDias(hoy, -180);
    const [a, filas, pesos, sesiones] = await Promise.all([
      ajustes(env),
      env.DB.prepare('SELECT fecha, ejercicio, series, hechas FROM mk_serie WHERE fecha >= ?1 ORDER BY fecha').bind(desde).all<{ fecha: string; ejercicio: number; series: string; hechas: number }>(),
      env.DB.prepare('SELECT fecha, kg FROM mk_peso ORDER BY fecha DESC LIMIT 30').all<{ fecha: string; kg: number }>(),
      env.DB.prepare('SELECT fecha FROM mk_sesion WHERE fecha >= ?1').bind(desde).all<{ fecha: string }>(),
    ]);
    const log: Record<string, Record<number, Serie[]>> = {};
    for (const f of filas.results) (log[f.fecha] ??= {})[f.ejercicio] = leer<Serie[]>(f.series, []);
    return json(
      {
        ok: true,
        hoy,
        ajustes: { lugar: a.lugar, series: a.series, equipo: a.equipo, aviso: a.aviso, aviso_hora: a.aviso_hora },
        rutina: a.rutina,
        rutina_invalida: a.rutina_invalida,
        log,
        pesos: pesos.results.reverse().map((p) => [p.fecha, p.kg]),
        sesiones: sesiones.results.map((s) => s.fecha),
        racha: rachaDias(filas.results.filter((f) => f.hechas > 0).map((f) => f.fecha), hoy),
        records: records(filas.results),
      },
      { surface: 'private' },
    );
  }

  if (path === '/api/private/mark/ajustes' && m === 'PUT') {
    const b = await cuerpo();
    if ('lugar' in b) {
      if (b.lugar !== 'casa' && b.lugar !== 'sf') return mal('Lugar no válido.');
      await guardarAjuste(env, 'lugar', b.lugar);
    }
    if ('series' in b) {
      if (b.series !== 3 && b.series !== 4) return mal('Las series deben ser 3 o 4.');
      await guardarAjuste(env, 'series', String(b.series));
    }
    if ('aviso' in b) {
      if (typeof b.aviso !== 'boolean') return mal('Aviso no válido.');
      await guardarAjuste(env, 'aviso', b.aviso ? 'si' : 'no');
    }
    if ('aviso_hora' in b) {
      if (!horaAvisoOk(b.aviso_hora)) return mal('Elige una hora entre las 4:00 y las 23:30, en punto o y media.');
      await guardarAjuste(env, 'aviso_hora', b.aviso_hora);
    }
    return json({ ok: true }, { surface: 'private' });
  }

  // Guarda las series de un ejercicio en un día (reemplaza las de ese día).
  if (path === '/api/private/mark/series' && m === 'PUT') {
    const b = await cuerpo();
    const ej = Number(b.ejercicio);
    const series = limpiarSeries(b.series);
    if (!fechaOk(b.fecha) || b.fecha > sumarDias(hoyLima(), 1)) return mal('Fecha no válida.');
    if (!Number.isInteger(ej) || ej < 0 || ej > 5000) return mal('Ejercicio no válido.');
    if (!series) return mal('Series no válidas.');
    const hechas = series.filter((s) => s.ok).length;
    await env.DB.prepare(
      'INSERT INTO mk_serie (fecha, ejercicio, series, hechas, actualizado) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(fecha, ejercicio) DO UPDATE SET series = ?3, hechas = ?4, actualizado = ?5',
    )
      .bind(b.fecha, ej, JSON.stringify(series), hechas, iso())
      .run();
    return json({ ok: true, hechas }, { surface: 'private' });
  }

  // Termina la sesión del día: queda registrada y marca «Ejercicio» en Tu mañana.
  if (path === '/api/private/mark/sesion' && m === 'POST') {
    const b = await cuerpo();
    const fecha = fechaOk(b.fecha) ? b.fecha : hoyLima();
    if (fecha > sumarDias(hoyLima(), 1)) return mal('Fecha no válida.');
    const dia = typeof b.dia === 'string' ? b.dia.slice(0, 60) : '';
    const lugar = b.lugar === 'sf' ? 'sf' : 'casa';
    const hechas = await env.DB.prepare('SELECT COALESCE(SUM(hechas), 0) AS n FROM mk_serie WHERE fecha = ?').bind(fecha).first<{ n: number }>();
    await env.DB.prepare('INSERT INTO mk_sesion (fecha, dia, lugar, series, terminada) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(fecha) DO UPDATE SET dia = ?2, lugar = ?3, series = ?4, terminada = ?5')
      .bind(fecha, dia, lugar, hechas?.n ?? 0, iso())
      .run();
    const marcado = fecha === hoyLima() ? await marcarPasoEjercicio(env, fecha) : false;
    return json({ ok: true, series: hechas?.n ?? 0, paso_marcado: marcado }, { surface: 'private' });
  }

  if (path === '/api/private/mark/peso' && m === 'POST') {
    const b = await cuerpo();
    const kg = Number(String(b.kg ?? '').replace(',', '.'));
    if (!(kg > 25 && kg < 250)) return mal('Escribe tu peso en kilos (entre 25 y 250).');
    await env.DB.prepare('INSERT INTO mk_peso (fecha, kg, actualizado) VALUES (?1, ?2, ?3) ON CONFLICT(fecha) DO UPDATE SET kg = ?2, actualizado = ?3').bind(hoyLima(), Math.round(kg * 10) / 10, iso()).run();
    return json({ ok: true }, { surface: 'private' });
  }
  return null;
}
