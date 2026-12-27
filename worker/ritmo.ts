// STARK OS 0.53 · Ritmo diario (PRIVADO, solo el dueño). Lo que hacen las mejores apps de uso diario, llevado a tu meta:
// - Rutina de mañana guiada paso a paso (apps de rutinas): cada paso se marca con un toque y la mañana completa suma racha.
// - Tres metas del día, una por pestaña: aprender, probar y mostrar (la idea de «cerrar los anillos», con diseño propio).
// - Briefing de la mañana (ChatGPT Pulse): pocas tarjetas, personalizadas, accionables y que tú afinas con útil / no útil.
// - Carga y disponibilidad (WHOOP): verde, amarillo o rojo según tus horas libres reales de hoy.
// - Agenda suscribible en el iPhone (ICS) con pendientes de ARC, publicaciones, convocatorias y charlas.
// Casi todo sale de tus datos sin usar IA: no gasta el límite diario de JARVIS. Lo pesado se arma en el cron.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { leerPresupuesto, ntfy } from './seguimientos';

export const TIPOS_META = ['aprender', 'probar', 'mostrar'] as const;
export type TipoMeta = (typeof TIPOS_META)[number];
export type Meta = { tipo: TipoMeta; texto: string; enlace: string; hecha: boolean; editada: boolean };
export type Paso = { id: string; titulo: string; minutos: number };
export type Bloque = { dias: number[]; inicio: string; fin: string; desde?: string };
export type Disponibilidad = { despertar: string; dormir: string; caene: Bloque; universidad: Bloque };
export type Tarjeta = { id: string; titulo: string; texto: string; enlace?: string; nivel?: 'verde' | 'amarillo' | 'rojo'; items?: string[] };

// Valores genéricos: el dueño los cambia desde Tu espacio personal → Ritmo diario.
export const RUTINA_BASE: Paso[] = [
  { id: 'despertar', titulo: 'Despertar a tu hora', minutos: 0 },
  { id: 'activacion', titulo: 'Activación con agua fría', minutos: 1 },
  { id: 'ejercicio', titulo: 'Ejercicio en casa', minutos: 25 },
  { id: 'briefing', titulo: 'Revisar el briefing', minutos: 3 },
  { id: 'primera-meta', titulo: 'Empezar la primera meta', minutos: 0 },
];
export const DISPONIBILIDAD_BASE: Disponibilidad = {
  despertar: '07:30',
  dormir: '23:30',
  caene: { dias: [1, 2, 3, 4, 5], inicio: '12:00', fin: '18:00' },
  universidad: { dias: [], inicio: '19:00', fin: '22:30', desde: '2027-03-01' },
};
export const HORA_BRIEFING_BASE = '08:00';

const iso = () => new Date().toISOString();
export const hoyLima = (ms = Date.now()) => new Date(ms - 5 * 3600e3).toISOString().slice(0, 10);
const horaLimaMin = (ms = Date.now()) => {
  const d = new Date(ms - 5 * 3600e3);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};
const sumarDias = (f: string, n: number) => new Date(Date.parse(`${f}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const diaSemana = (f: string) => new Date(`${f}T12:00:00Z`).getUTCDay();
export const aMin = (h: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(h);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};
const horaOk = (v: unknown) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);
const leer = <T>(s: string | null | undefined, porDefecto: T): T => {
  if (!s) return porDefecto;
  try {
    return JSON.parse(s) as T;
  } catch {
    return porDefecto;
  }
};

/** Horas libres de hoy: del despertar a dormir, menos CAENE, universidad (si ya empezó) y 30 min por pendiente con hora. */
export function cargaDelDia(d: Disponibilidad, fecha: string, pendientesConHora: number, enfoqueSemanaMin: number) {
  const dow = diaSemana(fecha);
  const total = Math.max(0, aMin(d.dormir) - aMin(d.despertar));
  const ocupado = (b: Bloque) => (b.dias.includes(dow) && (!b.desde || fecha >= b.desde) ? Math.max(0, aMin(b.fin) - aMin(b.inicio)) : 0);
  const caene = ocupado(d.caene);
  const universidad = ocupado(d.universidad);
  const libresMin = Math.max(0, total - caene - universidad - pendientesConHora * 30);
  const libres = Math.round((libresMin / 60) * 10) / 10;
  const nivel: 'verde' | 'amarillo' | 'rojo' = libres >= 6 ? 'verde' : libres >= 3 ? 'amarillo' : 'rojo';
  return { libres, nivel, caene: caene > 0, universidad: universidad > 0, enfoque_semana: Math.round((enfoqueSemanaMin / 60) * 10) / 10 };
}

/** Racha de mañanas completas que termina hoy o ayer. */
export function racha(fechas: string[], hoy: string) {
  const set = new Set(fechas);
  let dia = set.has(hoy) ? hoy : sumarDias(hoy, -1);
  let n = 0;
  while (set.has(dia)) {
    n++;
    dia = sumarDias(dia, -1);
  }
  return n;
}

async function ajustes(env: Env) {
  const filas = await env.DB.prepare('SELECT clave, valor FROM rt_ajuste').all<{ clave: string; valor: string }>();
  const a = Object.fromEntries(filas.results.map((f) => [f.clave, f.valor]));
  return {
    hora_briefing: horaOk(a.hora_briefing) ?? HORA_BRIEFING_BASE,
    hora_cierre: horaOk(a.hora_cierre) ?? '23:30',
    disponibilidad: { ...DISPONIBILIDAD_BASE, ...leer<Partial<Disponibilidad>>(a.disponibilidad, {}) } as Disponibilidad,
    rutina: leer<Paso[]>(a.rutina, RUTINA_BASE),
    calendario_version: a.calendario_version ?? '1',
  };
}
async function guardarAjuste(env: Env, clave: string, valor: string) {
  await env.DB.prepare('INSERT INTO rt_ajuste (clave, valor, actualizado) VALUES (?1, ?2, ?3) ON CONFLICT(clave) DO UPDATE SET valor = ?2, actualizado = ?3')
    .bind(clave, valor, iso())
    .run();
}

type FilaDia = { fecha: string; rutina: string; manana_completa: number; metas: string | null; briefing: string | null; util: string; avisado: string | null };

/** Propone las tres metas y arma las tarjetas del briefing con tus datos de hoy. */
export async function armarDia(env: Env, fecha: string, disp: Disponibilidad) {
  const inicioDia = new Date(Date.parse(`${fecha}T00:00:00-05:00`)).toISOString();
  const finDia = new Date(Date.parse(`${fecha}T23:59:59-05:00`)).toISOString();
  const lunes = sumarDias(fecha, -((diaSemana(fecha) + 6) % 7));
  const inicioSemana = new Date(Date.parse(`${lunes}T00:00:00-05:00`)).toISOString();
  const [cursor, avisos, pieza, comentarios, metaCom, repasoIngles, repasoAcad, enfoque, guardados] = await Promise.all([
    env.DB.prepare("SELECT l.titulo FROM in_cursor c JOIN in_leccion l ON l.id = c.leccion_id AND l.vigente = 1 WHERE c.clave = 'actual'").first<{ titulo: string }>(),
    env.DB.prepare("SELECT id, titulo, tema, evento FROM aviso WHERE origen = 'arc' AND estado NOT IN ('cancelado', 'confirmado') AND evento >= ?1 AND evento <= ?2 ORDER BY evento LIMIT 30")
      .bind(inicioDia, finDia)
      .all<{ id: string; titulo: string; tema: string | null; evento: string }>(),
    env.DB.prepare("SELECT id, titulo, fecha FROM ex_pieza WHERE estado NOT IN ('publicado', 'descartado') AND fecha <= ?1 ORDER BY fecha LIMIT 1").bind(sumarDias(fecha, 1)).first<{ id: number; titulo: string; fecha: string }>(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM ex_comentario WHERE fecha >= ?1').bind(lunes).first<{ n: number }>(),
    env.DB.prepare("SELECT valor FROM ex_ajuste WHERE clave = 'meta_comentarios'").first<{ valor: string }>(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM in_tarjeta WHERE vence <= ?1').bind(fecha).first<{ n: number }>(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM ac_tarjeta WHERE vence <= ?1').bind(fecha).first<{ n: number }>(),
    env.DB.prepare("SELECT COALESCE(SUM(minutos), 0) AS m FROM pomodoro WHERE tipo = 'enfoque' AND estado = 'completado' AND inicio >= ?1").bind(inicioSemana).first<{ m: number }>(),
    env.DB.prepare("SELECT titulo, mensaje FROM av_envio WHERE estado = 'guardado' AND entregado IS NULL ORDER BY id LIMIT 12").all<{ titulo: string; mensaje: string }>(),
  ]);
  const trabajo = avisos.results.find((a) => a.tema === 'corpcaene' || a.tema === 'caeneeducacion' || a.tema === 'ele');
  const metas: Meta[] = [
    { tipo: 'aprender', texto: cursor?.titulo ? `Clase de inglés: ${cursor.titulo}` : 'Tu clase de inglés de hoy', enlace: '/explorar/ingles', hecha: false, editada: false },
    { tipo: 'probar', texto: trabajo ? `Resolver: ${trabajo.titulo}` : 'Avanzar un pendiente clave de CAENE', enlace: trabajo ? `/arc?aviso=${encodeURIComponent(trabajo.id)}` : '/caene', hecha: false, editada: false },
    { tipo: 'mostrar', texto: pieza ? `Avanzar la pieza «${pieza.titulo}»` : 'Comentar con criterio a un referente', enlace: pieza ? '/mostrar?vista=contenido' : '/mostrar?vista=red', hecha: false, editada: false },
  ];
  const carga = cargaDelDia(disp, fecha, avisos.results.length, enfoque?.m ?? 0);
  const hora = (e: string) => new Date(Date.parse(e) - 5 * 3600e3).toISOString().slice(11, 16);
  const repasos = (repasoIngles?.n ?? 0) + (repasoAcad?.n ?? 0);
  const meta = Number(metaCom?.valor) || 10;
  const hechos = comentarios?.n ?? 0;
  const tarjetas: Tarjeta[] = [
    {
      id: 'carga',
      titulo: carga.nivel === 'verde' ? 'Día con espacio' : carga.nivel === 'amarillo' ? 'Día ajustado' : 'Día muy cargado',
      texto: `${carga.libres} h libres hoy${carga.caene ? ', con CAENE de tarde' : ''}${carga.universidad ? ' y universidad de noche' : ''}. Enfoque medido esta semana: ${carga.enfoque_semana} h.${carga.nivel === 'rojo' ? ' Prioriza la meta de aprender y deja lo demás para mañana.' : ''}`,
      nivel: carga.nivel,
    },
    {
      id: 'agenda',
      titulo: avisos.results.length ? `Agenda de hoy (${avisos.results.length})` : 'Agenda libre',
      texto: avisos.results.length ? 'Tus pendientes con hora:' : 'No tienes pendientes con hora hoy.',
      items: avisos.results.slice(0, 6).map((a) => `${hora(a.evento)} · ${a.titulo}`),
      enlace: '/arc',
    },
    {
      id: 'repaso',
      titulo: repasos ? `${repasos} tarjetas para repasar` : 'Repaso al día',
      texto: repasos ? 'Unos minutos de repaso fijan lo que aprendiste en las academias.' : 'No tienes tarjetas pendientes hoy.',
      enlace: '/explorar/repaso',
    },
    {
      id: 'autoridad',
      titulo: hechos >= meta ? 'Meta de comentarios cumplida' : `Comentarios: ${hechos} de ${meta}`,
      texto: hechos >= meta ? 'Ya cumpliste tu meta semanal de comentarios. Hoy, profundidad antes que volumen.' : 'Un comentario con criterio a un referente suma más que diez reacciones.',
      enlace: '/mostrar?vista=red',
    },
  ];
  // Presupuesto de avisos: lo que no se envió (silencio o máximo del día) llega aquí, junto.
  if (guardados.results.length)
    tarjetas.push({
      id: 'guardados',
      titulo: `${guardados.results.length} avisos guardados`,
      texto: 'Llegaron en horas de silencio o pasaban tu máximo diario.',
      items: guardados.results.map((g) => `${g.titulo}: ${g.mensaje}`.slice(0, 160)),
    });
  return { metas, tarjetas };
}

async function diaDe(env: Env, fecha: string): Promise<FilaDia> {
  const fila = await env.DB.prepare('SELECT * FROM rt_dia WHERE fecha = ?').bind(fecha).first<FilaDia>();
  if (fila?.metas && fila.briefing) return fila;
  const { disponibilidad } = await ajustes(env);
  const { metas, tarjetas } = await armarDia(env, fecha, disponibilidad);
  await env.DB.prepare(
    "INSERT INTO rt_dia (fecha, metas, briefing, actualizado) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(fecha) DO UPDATE SET metas = COALESCE(rt_dia.metas, ?2), briefing = ?3, actualizado = ?4",
  )
    .bind(fecha, JSON.stringify(metas), JSON.stringify(tarjetas), iso())
    .run();
  return (await env.DB.prepare('SELECT * FROM rt_dia WHERE fecha = ?').bind(fecha).first<FilaDia>())!;
}

/** Cron (cada 30 min): desde la hora del briefing, lo arma (si falta) y avisa una sola vez por ntfy. */
export async function avisoBriefing(env: Env, ahora = Date.now()) {
  const fecha = hoyLima(ahora);
  const a = await ajustes(env);
  if (horaLimaMin(ahora) < aMin(a.hora_briefing)) return false;
  const dia = await diaDe(env, fecha);
  if (dia.avisado) return false;
  const metas = leer<Meta[]>(dia.metas, []);
  // Las tarjetas se rearman a la hora del briefing para incluir lo último (agenda y avisos guardados).
  const { tarjetas } = await armarDia(env, fecha, a.disponibilidad);
  await env.DB.prepare('UPDATE rt_dia SET briefing = ?1, actualizado = ?2 WHERE fecha = ?3').bind(JSON.stringify(tarjetas), iso(), fecha).run();
  const carga = tarjetas.find((t) => t.id === 'carga');
  const enviado = await ntfy(env, {
    clase: 'urgente',
    title: 'Tu día en STARK OS',
    message: [`${carga?.titulo ?? 'Tu día'}.`, ...metas.map((m) => `• ${m.texto}`), ...(tarjetas.find((t) => t.id === 'guardados') ? [`+ ${tarjetas.find((t) => t.id === 'guardados')!.titulo}`] : [])].join('\n').slice(0, 600),
    click: `${env.APP_URL}/`,
    tags: ['sunrise'],
  });
  await env.DB.prepare('UPDATE rt_dia SET avisado = ?1 WHERE fecha = ?2').bind(enviado ? iso() : 'sin-canal', fecha).run();
  // Los avisos guardados que el briefing de hoy ya muestra quedan entregados.
  if (tarjetas.some((t) => t.id === 'guardados')) await env.DB.prepare("UPDATE av_envio SET entregado = ?1 WHERE estado = 'guardado' AND entregado IS NULL AND creado <= ?1").bind(iso()).run();
  return enviado;
}

// ── Agenda ICS (pública solo con el enlace secreto) ─────────────────────────────────────────────────────────────────
const b64url = (b: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
/** Clave del enlace privado: derivada de un secreto del servidor; al renovar la versión, el enlace anterior deja de servir. */
export async function claveCalendario(env: Env, version: string) {
  return b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`stark-os:calendario:${env.ENROLL_CODE ?? 'local'}:${version}`))).slice(0, 32);
}
const escIcs = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n').slice(0, 900);
const horaIcs = (t: string) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const plegar = (linea: string) => {
  const partes: string[] = [];
  for (let i = 0; i < linea.length; i += 72) partes.push((i ? ' ' : '') + linea.slice(i, i + 72));
  return partes.join('\r\n');
};
type Evento = { uid: string; titulo: string; dia?: string; inicio?: string; minutos?: number; detalle?: string };

export function armarIcs(eventos: Evento[], ahora: string) {
  const lineas = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//STARK OS//Agenda//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:STARK OS', 'X-WR-TIMEZONE:America/Lima', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  for (const e of eventos) {
    lineas.push('BEGIN:VEVENT', `UID:${e.uid}@stark-os`, `DTSTAMP:${horaIcs(ahora)}`);
    if (e.inicio) lineas.push(`DTSTART:${horaIcs(e.inicio)}`, `DTEND:${horaIcs(new Date(Date.parse(e.inicio) + (e.minutos ?? 30) * 60e3).toISOString())}`);
    else if (e.dia) lineas.push(`DTSTART;VALUE=DATE:${e.dia.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${sumarDias(e.dia, 1).replace(/-/g, '')}`);
    lineas.push(`SUMMARY:${escIcs(e.titulo)}`);
    if (e.detalle) lineas.push(`DESCRIPTION:${escIcs(e.detalle)}`);
    lineas.push('END:VEVENT');
  }
  lineas.push('END:VCALENDAR');
  return lineas.map(plegar).join('\r\n') + '\r\n';
}

const NOMBRE_PIEZA: Record<string, string> = { semana_ia: 'La señal de la semana', libro_mes: 'Libro del mes', post: 'Post', articulo: 'Artículo', infografia: 'Infografía', criterio: 'Criterio', newsletter: 'Newsletter' };

export async function rutaCalendario(request: Request, env: Env, path: string): Promise<Response> {
  const m = path.match(/^\/api\/calendario\/([A-Za-z0-9_-]{32})\.ics$/);
  if (!m || request.method !== 'GET') return error(404, 'not_found', 'public', 'Ruta no encontrada.');
  const { calendario_version } = await ajustes(env);
  if (m[1] !== (await claveCalendario(env, calendario_version))) return error(404, 'not_found', 'public', 'Ruta no encontrada.');
  const hoy = hoyLima();
  const desde = sumarDias(hoy, -14);
  const hasta = sumarDias(hoy, 120);
  const [avisos, piezas, convocatorias, dictados] = await Promise.all([
    env.DB.prepare("SELECT id, titulo, evento FROM aviso WHERE origen = 'arc' AND estado NOT IN ('cancelado', 'confirmado') AND evento >= ?1 AND evento <= ?2 ORDER BY evento LIMIT 300")
      .bind(`${desde}T00:00:00Z`, `${hasta}T23:59:59Z`)
      .all<{ id: string; titulo: string; evento: string }>(),
    env.DB.prepare("SELECT id, tipo, titulo, fecha FROM ex_pieza WHERE estado NOT IN ('publicado', 'descartado') AND fecha >= ?1 AND fecha <= ?2 ORDER BY fecha LIMIT 200")
      .bind(desde, hasta)
      .all<{ id: number; tipo: string; titulo: string; fecha: string }>(),
    env.DB.prepare("SELECT id, nombre, fecha_limite, fecha_evento FROM ex_convocatoria WHERE estado IN ('abierta', 'postulada', 'aceptada') LIMIT 100").all<{
      id: number;
      nombre: string;
      fecha_limite: string | null;
      fecha_evento: string | null;
    }>(),
    env.DB.prepare('SELECT d.id, d.fecha, d.lugar, c.titulo FROM ex_dictado d LEFT JOIN ex_charla c ON c.id = d.charla_id WHERE d.fecha >= ?1 AND d.fecha <= ?2 LIMIT 100')
      .bind(desde, hasta)
      .all<{ id: number; fecha: string; lugar: string; titulo: string | null }>(),
  ]);
  const eventos: Evento[] = [
    // Los pendientes de ARC van sin observaciones: el detalle se queda en STARK OS.
    ...avisos.results.map((a) => ({ uid: `arc-${a.id}`, titulo: a.titulo, inicio: a.evento, minutos: 30 })),
    ...piezas.results.map((p) => ({ uid: `pieza-${p.id}`, titulo: `Publicar: ${NOMBRE_PIEZA[p.tipo] ?? 'Pieza'} · ${p.titulo}`, dia: p.fecha, detalle: 'Borrador y botones en Mostrar.' })),
    ...convocatorias.results.flatMap((c) => [
      ...(c.fecha_limite && c.fecha_limite >= desde ? [{ uid: `conv-${c.id}-limite`, titulo: `Cierra convocatoria: ${c.nombre}`, dia: c.fecha_limite }] : []),
      ...(c.fecha_evento && c.fecha_evento >= desde ? [{ uid: `conv-${c.id}-evento`, titulo: `Evento: ${c.nombre}`, dia: c.fecha_evento }] : []),
    ]),
    ...dictados.results.map((d) => ({ uid: `charla-${d.id}`, titulo: `Charla: ${d.titulo ?? 'charla'} · ${d.lugar}`, dia: d.fecha })),
  ];
  return new Response(armarIcs(eventos, iso()), {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=900', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex' },
  });
}

// ── Rutas privadas ─────────────────────────────────────────────────────────────────────────────────────────────────
const limpiarBloque = (v: unknown, base: Bloque): Bloque | null => {
  if (!v || typeof v !== 'object') return base;
  const o = v as Record<string, unknown>;
  const dias = Array.isArray(o.dias) ? [...new Set(o.dias.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : base.dias;
  const inicio = horaOk(o.inicio) ?? base.inicio;
  const fin = horaOk(o.fin) ?? base.fin;
  if (aMin(fin) <= aMin(inicio)) return null;
  const desde = typeof o.desde === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.desde) ? o.desde : o.desde === null ? undefined : base.desde;
  return { dias, inicio, fin, ...(desde ? { desde } : {}) };
};

export async function rutasRitmo(request: Request, env: Env, path: string): Promise<Response | null> {
  if (!path.startsWith('/api/private/ritmo')) return null;
  const m = request.method;
  if (m !== 'GET' && !sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');
  const mal = (msg: string) => error(400, 'invalido', 'private', msg);
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const fecha = hoyLima();

  const estado = async () => {
    const a = await ajustes(env);
    const dia = await diaDe(env, fecha);
    const completas = await env.DB.prepare('SELECT fecha FROM rt_dia WHERE manana_completa = 1 AND fecha >= ?1').bind(sumarDias(fecha, -120)).all<{ fecha: string }>();
    return json(
      {
        ok: true,
        fecha,
        rutina: { pasos: a.rutina, hechos: leer<string[]>(dia.rutina, []), completa: dia.manana_completa === 1, racha: racha(completas.results.map((f) => f.fecha), fecha) },
        metas: leer<Meta[]>(dia.metas, []),
        tarjetas: leer<Tarjeta[]>(dia.briefing, []),
        util: leer<Record<string, number>>(dia.util, {}),
        ajustes: { hora_briefing: a.hora_briefing, hora_cierre: a.hora_cierre, disponibilidad: a.disponibilidad, avisos: await leerPresupuesto(env) },
        avisos_hoy: await env.DB.prepare('SELECT estado, COUNT(*) AS n FROM av_envio WHERE fecha = ?1 GROUP BY estado').bind(fecha).all<{ estado: string; n: number }>().then((r) => Object.fromEntries(r.results.map((x) => [x.estado, x.n]))),
        calendario_url: `${env.APP_URL}/api/calendario/${await claveCalendario(env, a.calendario_version)}.ics`,
      },
      { surface: 'private' },
    );
  };

  if (path === '/api/private/ritmo' && m === 'GET') return estado();

  // Marca o desmarca un paso de la rutina de mañana.
  const pa = path.match(/^\/api\/private\/ritmo\/paso\/([a-z0-9-]{1,40})$/);
  if (pa && m === 'POST') {
    const { rutina } = await ajustes(env);
    if (!rutina.some((p) => p.id === pa[1])) return mal('Ese paso no existe.');
    const dia = await diaDe(env, fecha);
    const hechos = new Set(leer<string[]>(dia.rutina, []));
    if (hechos.has(pa[1])) hechos.delete(pa[1]);
    else hechos.add(pa[1]);
    const lista = rutina.map((p) => p.id).filter((id) => hechos.has(id));
    const completa = rutina.length > 0 && lista.length === rutina.length ? 1 : 0;
    await env.DB.prepare('UPDATE rt_dia SET rutina = ?1, manana_completa = ?2, actualizado = ?3 WHERE fecha = ?4').bind(JSON.stringify(lista), completa, iso(), fecha).run();
    return estado();
  }

  // Edita o marca una de las tres metas.
  const me = path.match(/^\/api\/private\/ritmo\/meta\/(aprender|probar|mostrar)$/);
  if (me && m === 'PUT') {
    const b = await cuerpo();
    const dia = await diaDe(env, fecha);
    const metas = leer<Meta[]>(dia.metas, []);
    const meta = metas.find((x) => x.tipo === me[1]);
    if (!meta) return mal('Esa meta no existe.');
    if ('texto' in b) {
      const texto = typeof b.texto === 'string' ? b.texto.trim().slice(0, 160) : '';
      if (!texto) return mal('Escribe la meta.');
      meta.texto = texto;
      meta.editada = true;
    }
    if ('hecha' in b) meta.hecha = b.hecha === true;
    await env.DB.prepare('UPDATE rt_dia SET metas = ?1, actualizado = ?2 WHERE fecha = ?3').bind(JSON.stringify(metas), iso(), fecha).run();
    return estado();
  }

  // Útil / no útil de una tarjeta del briefing (afina lo que se muestra).
  if (path === '/api/private/ritmo/util' && m === 'POST') {
    const b = await cuerpo();
    const id = typeof b.tarjeta === 'string' ? b.tarjeta.slice(0, 30) : '';
    const valor = b.util === 1 || b.util === -1 ? b.util : null;
    if (!id || valor === null) return mal('Indica la tarjeta y si fue útil.');
    const dia = await diaDe(env, fecha);
    const util = { ...leer<Record<string, number>>(dia.util, {}), [id]: valor };
    await env.DB.prepare('UPDATE rt_dia SET util = ?1, actualizado = ?2 WHERE fecha = ?3').bind(JSON.stringify(util), iso(), fecha).run();
    return estado();
  }

  // Vuelve a armar las metas y el briefing de hoy con los datos actuales (conserva lo que marcaste o editaste).
  if (path === '/api/private/ritmo/actualizar' && m === 'POST') {
    const dia = await diaDe(env, fecha);
    const { disponibilidad } = await ajustes(env);
    const nuevo = await armarDia(env, fecha, disponibilidad);
    const previas = leer<Meta[]>(dia.metas, []);
    const metas = nuevo.metas.map((n) => {
      const p = previas.find((x) => x.tipo === n.tipo);
      return p && (p.editada || p.hecha) ? p : n;
    });
    await env.DB.prepare('UPDATE rt_dia SET metas = ?1, briefing = ?2, actualizado = ?3 WHERE fecha = ?4').bind(JSON.stringify(metas), JSON.stringify(nuevo.tarjetas), iso(), fecha).run();
    return estado();
  }

  // Ajustes: hora del briefing, disponibilidad y pasos de la rutina.
  if (path === '/api/private/ritmo/ajustes' && m === 'PUT') {
    const b = await cuerpo();
    const a = await ajustes(env);
    if ('hora_briefing' in b) {
      const h = horaOk(b.hora_briefing);
      if (!h) return mal('La hora debe tener el formato HH:MM.');
      await guardarAjuste(env, 'hora_briefing', h);
    }
    if ('avisos' in b) {
      const v = (b.avisos ?? {}) as Record<string, unknown>;
      if ('max' in v) {
        const max = Number(v.max);
        if (!Number.isInteger(max) || max < 1 || max > 30) return mal('El máximo de avisos va de 1 a 30.');
        await guardarAjuste(env, 'max_avisos', String(max));
      }
      for (const [k, clave] of [['silencioInicio', 'silencio_inicio'], ['silencioFin', 'silencio_fin']] as const)
        if (k in v) {
          const h = horaOk(v[k]);
          if (!h) return mal('Las horas de silencio deben tener el formato HH:MM.');
          await guardarAjuste(env, clave, h);
        }
    }
    if ('hora_cierre' in b) {
      const h = horaOk(b.hora_cierre);
      if (!h) return mal('La hora del cierre debe tener el formato HH:MM.');
      await guardarAjuste(env, 'hora_cierre', h);
    }
    if ('disponibilidad' in b) {
      const d = (b.disponibilidad ?? {}) as Record<string, unknown>;
      const despertar = horaOk(d.despertar) ?? a.disponibilidad.despertar;
      const dormir = horaOk(d.dormir) ?? a.disponibilidad.dormir;
      const caene = limpiarBloque(d.caene, a.disponibilidad.caene);
      const universidad = limpiarBloque(d.universidad, a.disponibilidad.universidad);
      if (!caene || !universidad) return mal('La hora de fin debe ser posterior a la de inicio.');
      if (aMin(dormir) <= aMin(despertar)) return mal('La hora de dormir debe ser posterior a la de despertar (antes de la medianoche).');
      await guardarAjuste(env, 'disponibilidad', JSON.stringify({ despertar, dormir, caene, universidad }));
    }
    if ('rutina' in b) {
      if (!Array.isArray(b.rutina)) return mal('La rutina debe ser una lista.');
      const pasos: Paso[] = [];
      for (const x of b.rutina.slice(0, 12)) {
        const o = (x ?? {}) as Record<string, unknown>;
        const titulo = typeof o.titulo === 'string' ? o.titulo.trim().slice(0, 80) : '';
        if (!titulo) continue;
        const base = titulo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'paso';
        let id = base;
        for (let i = 2; pasos.some((p) => p.id === id); i++) id = `${base}-${i}`;
        const minutos = Math.max(0, Math.min(180, Math.round(Number(o.minutos) || 0)));
        pasos.push({ id, titulo, minutos });
      }
      if (!pasos.length) return mal('La rutina necesita al menos un paso.');
      await guardarAjuste(env, 'rutina', JSON.stringify(pasos));
    }
    return estado();
  }

  // Renueva el enlace de la agenda (el anterior deja de funcionar).
  if (path === '/api/private/ritmo/calendario/renovar' && m === 'POST') {
    const { calendario_version } = await ajustes(env);
    await guardarAjuste(env, 'calendario_version', String((Number(calendario_version) || 1) + 1));
    return estado();
  }
  return null;
}
