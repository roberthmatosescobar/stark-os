// Stark English Academy · entrega 3 (0.27). PRIVADO.
// Cuaderno de frases, lecturas graduadas, muestras de voz, resumen semanal de JARVIS y recordatorios por ntfy.
// Solo cifras medidas: lo que no se midió no aparece, y JARVIS comenta las cifras sin inventar otras.
import type { Env } from './env';
import { error, json } from './http/headers';
import { gemini } from './jarvis';
import { ntfy } from './seguimientos';
import { PLAN, diasEntre, fechaLima, planDelDia, sumarDias, tiempoEfectivo } from './ingles-calculo';
import { analizarLectura, contarPalabrasLectura, PATRON_LECTURA, type Lectura } from './ingles-lecturas';

const iso = () => new Date().toISOString();
const LIMA_MS = -5 * 3_600_000;
const idCliente = (v: unknown) => (typeof v === 'string' && /^[\w-]{8,64}$/.test(v) ? v : null);
const textoCorto = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

// ── Tiempo de actividades que no son de una lección ────────────────────────────
// Plan B, laboratorio y lecturas graduadas también cuentan como estudio real (con su bloque, tipo y habilidad).
type Virtual = { bloque: string; practica: string; habilidad: string };
const PLANB: Record<string, Virtual> = {
  repasos: { bloque: 'academico', practica: 'lengua', habilidad: 'vocabulary' },
  shadowing: { bloque: 'escucha', practica: 'fluidez', habilidad: 'pronunciation' },
  speaking: { bloque: 'comunicacion', practica: 'output', habilidad: 'speaking' },
};
const LAB: Record<string, Virtual> = {
  conversacion: { bloque: 'comunicacion', practica: 'output', habilidad: 'speaking' },
  libre: { bloque: 'comunicacion', practica: 'output', habilidad: 'speaking' },
  larga: { bloque: 'comunicacion', practica: 'output', habilidad: 'speaking' },
  muestra: { bloque: 'comunicacion', practica: 'output', habilidad: 'speaking' },
  shadowing: { bloque: 'escucha', practica: 'fluidez', habilidad: 'pronunciation' },
  lectura: { bloque: 'escucha', practica: 'fluidez', habilidad: 'pronunciation' },
  sonidos: { bloque: 'escucha', practica: 'lengua', habilidad: 'pronunciation' },
};
export function actividadVirtual(leccionId: unknown, actividadId: unknown): Virtual | null {
  if (typeof actividadId !== 'string') return null;
  if (leccionId === 'PLANB') return PLANB[actividadId] ?? null;
  if (leccionId === 'LAB') return LAB[actividadId] ?? null;
  if (leccionId === 'LECTURAS' && PATRON_LECTURA.test(actividadId)) return { bloque: 'escucha', practica: 'input', habilidad: 'reading' };
  return null;
}

// ── Lecturas graduadas ─────────────────────────────────────────────────────────
export async function guardarLectura(env: Env, crudo: string, ahora = iso()): Promise<Lectura | string> {
  const l = analizarLectura(crudo);
  if (typeof l === 'string') return l;
  await env.DB.prepare(
    `INSERT INTO in_lectura (id, version, nivel, titulo, palabras, contenido, importado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
     ON CONFLICT(id) DO UPDATE SET version = excluded.version, nivel = excluded.nivel, titulo = excluded.titulo, palabras = excluded.palabras,
       contenido = excluded.contenido, importado = excluded.importado`,
  )
    .bind(l.id, l.version, l.nivel, l.titulo, contarPalabrasLectura(l.texto), JSON.stringify(l), ahora)
    .run();
  return l;
}

// ── Resumen semanal ────────────────────────────────────────────────────────────
export const lunesDe = (f: string) => sumarDias(f, -((new Date(`${f}T00:00:00Z`).getUTCDay() + 6) % 7));
const inicioDiaLima = (f: string) => new Date(Date.parse(`${f}T00:00:00-05:00`)).toISOString();

export interface DatosSemana {
  semana: string;
  hasta: string;
  dias_con_estudio: number;
  estudio_min: number;
  plan_min: number;
  por_tipo_min: Record<string, number>;
  inmersion_min: number;
  tomas: number;
  habla_min: number;
  reconocido_medio: number | null;
  muletillas: number;
  primer_intento: { aciertos: number; total: number };
  errores_nuevos: number;
  errores_cerrados: number;
  tarjetas_repasadas: number;
  lecturas: number;
  conversaciones: number;
}

export async function datosSemana(env: Env, lunes: string, hoy = fechaLima()): Promise<DatosSemana> {
  const domingo = sumarDias(lunes, 6);
  const hasta = domingo < hoy ? domingo : hoy;
  const desdeIso = inicioDiaLima(lunes);
  const hastaIso = inicioDiaLima(sumarDias(hasta, 1));
  const ses = await env.DB.prepare('SELECT practica, inicio, fin, fecha FROM in_sesion WHERE fecha >= ?1 AND fecha <= ?2').bind(lunes, hasta).all<{ practica: string; inicio: string; fin: string; fecha: string }>();
  const tramo = (f: { inicio: string; fin: string }) => ({ inicio: Date.parse(f.inicio), fin: Date.parse(f.fin) });
  const porTipo: Record<string, number> = {};
  for (const t of new Set(ses.results.map((s) => s.practica))) porTipo[t] = Math.round(tiempoEfectivo(ses.results.filter((s) => s.practica === t).map(tramo)) / 60_000);
  let plan = 0;
  for (let f = lunes; f <= hasta; f = sumarDias(f, 1)) if (f >= PLAN.inicio) plan += planDelDia(f).reduce((a, m) => a + m, 0);
  const uno = async <T>(sql: string, ...b: unknown[]) => (await env.DB.prepare(sql).bind(...b).first<T>())!;
  const inm = await uno<{ m: number }>('SELECT COALESCE(SUM(minutos), 0) AS m FROM in_inmersion WHERE fecha >= ?1 AND fecha <= ?2', lunes, hasta);
  const tom = await uno<{ n: number; habla: number | null; rec: number | null; mul: number | null }>(
    'SELECT COUNT(*) AS n, SUM(habla_ms) AS habla, AVG(reconocido) AS rec, SUM(muletillas) AS mul FROM in_toma WHERE creado >= ?1 AND creado < ?2', desdeIso, hastaIso,
  );
  const pri = await uno<{ a: number | null; t: number }>(
    "SELECT SUM(correcto) AS a, COUNT(*) AS t FROM in_intento WHERE modo = 'primero' AND correcto IS NOT NULL AND fecha >= ?1 AND fecha <= ?2", lunes, hasta,
  );
  const errN = await uno<{ n: number }>('SELECT COUNT(*) AS n FROM in_error WHERE creado >= ?1 AND creado < ?2', desdeIso, hastaIso);
  const errC = await uno<{ n: number }>('SELECT COUNT(*) AS n FROM in_error WHERE cerrado = 1 AND actualizado >= ?1 AND actualizado < ?2', desdeIso, hastaIso);
  const tar = await uno<{ n: number }>('SELECT COUNT(*) AS n FROM in_tarjeta WHERE ultima >= ?1 AND ultima <= ?2', lunes, hasta);
  const lec = await uno<{ n: number }>('SELECT COUNT(*) AS n FROM in_lectura_hecha WHERE fecha >= ?1 AND fecha <= ?2', lunes, hasta);
  const con = await uno<{ n: number }>("SELECT COUNT(*) AS n FROM in_conversacion WHERE creado >= ?1 AND creado < ?2 AND mensajes LIKE '%\"yo\"%'", desdeIso, hastaIso);
  return {
    semana: lunes,
    hasta,
    dias_con_estudio: new Set(ses.results.map((s) => s.fecha)).size,
    estudio_min: Math.round(tiempoEfectivo(ses.results.map(tramo)) / 60_000),
    plan_min: plan,
    por_tipo_min: porTipo,
    inmersion_min: inm.m,
    tomas: tom.n,
    habla_min: Math.round((tom.habla ?? 0) / 60_000),
    reconocido_medio: tom.rec === null ? null : Math.round(tom.rec),
    muletillas: tom.mul ?? 0,
    primer_intento: { aciertos: pri.a ?? 0, total: pri.t },
    errores_nuevos: errN.n,
    errores_cerrados: errC.n,
    tarjetas_repasadas: tar.n,
    lecturas: lec.n,
    conversaciones: con.n,
  };
}

function promptSemana(d: DatosSemana) {
  return `STARK-ENGLISH-SEMANA
Eres JARVIS, tutor de inglés británico de Roberth (hispanohablante, objetivo: 20/20 en English IV y luego C2).
Estas son las cifras MEDIDAS de su semana del ${d.semana} al ${d.hasta}, en JSON:
${JSON.stringify(d)}
Escribe en español un resumen breve y honesto:
- Usa SOLO estas cifras. No inventes cifras, porcentajes ni comparaciones con otras personas. Si algo es 0, dilo sin dramatizar.
- "plan_min" son los minutos planificados de clase; "estudio_min" los medidos. "reconocido_medio" es el % de palabras que el transcriptor reconoció al leer o repetir (no mide acento).
- Señala el tipo de práctica con menos tiempo si se nota en "por_tipo_min" (input, output, lengua, fluidez).
Responde SOLO JSON: {"texto": "3 o 4 frases", "foco": "una acción concreta para la próxima semana"}`;
}

export async function generarResumenSemanal(env: Env, lunes: string): Promise<{ datos: DatosSemana; texto: string | null; foco: string | null; aviso?: string }> {
  const datos = await datosSemana(env, lunes);
  let texto: string | null = null;
  let foco: string | null = null;
  let aviso: string | undefined;
  const g = await gemini(env, promptSemana(datos), { json: true, max: 500 });
  if (g.ok) {
    try {
      const j = JSON.parse(g.respuesta.replace(/^```(json)?|```$/g, '').trim()) as { texto?: unknown; foco?: unknown };
      texto = textoCorto(j.texto, 1200);
      foco = textoCorto(j.foco, 400);
    } catch {
      aviso = 'JARVIS respondió en un formato que no entendí.';
    }
  } else aviso = g.motivo === 'cuota' ? 'Se agotó la cuota gratuita de JARVIS por ahora: tus cifras sí quedaron guardadas.' : 'JARVIS no respondió: tus cifras sí quedaron guardadas.';
  await env.DB.prepare(
    `INSERT INTO in_resumen_semanal (semana, datos, texto, creado) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT(semana) DO UPDATE SET datos = excluded.datos, texto = COALESCE(excluded.texto, in_resumen_semanal.texto), creado = excluded.creado`,
  )
    .bind(lunes, JSON.stringify(datos), texto ? JSON.stringify({ texto, foco }) : null, iso())
    .run();
  return { datos, texto, foco, aviso };
}

/** Cron (*\/30): el domingo desde las 20:00 de Lima prepara el resumen de la semana; el lunes, si faltó, el de la anterior. */
export async function resumenSemanalAuto(env: Env, ahoraMs = Date.now()): Promise<string | null> {
  const lima = new Date(ahoraMs + LIMA_MS);
  const hoy = fechaLima(ahoraMs);
  const dow = lima.getUTCDay();
  let semana: string | null = null;
  if (dow === 0 && lima.getUTCHours() >= 20) semana = lunesDe(hoy);
  else if (dow === 1) semana = sumarDias(lunesDe(hoy), -7);
  if (!semana || semana < lunesDe(PLAN.inicio)) return null;
  const ya = await env.DB.prepare('SELECT texto FROM in_resumen_semanal WHERE semana = ?1').bind(semana).first<{ texto: string | null }>();
  if (ya?.texto) return null;
  const r = await generarResumenSemanal(env, semana);
  if (r.texto && !ya)
    await ntfy(env, { title: 'Stark English · resumen semanal', message: 'Tu resumen de la semana de inglés está listo.', tags: ['books'], click: `${env.APP_URL}/explorar/ingles?tab=progreso` });
  return semana;
}

// ── Recordatorios por ntfy ─────────────────────────────────────────────────────
export interface AjustesAvisos {
  activo: boolean;
  estudio: string; // HH:MM de Lima
  repasos: string;
}
const AVISOS_DEFECTO: AjustesAvisos = { activo: false, estudio: '19:00', repasos: '21:00' };
const esHora = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

async function leerEstado<T>(env: Env, clave: string): Promise<T | null> {
  const f = await env.DB.prepare('SELECT valor FROM sistema_estado WHERE clave = ?1').bind(clave).first<{ valor: string }>();
  if (!f) return null;
  try {
    return JSON.parse(f.valor) as T;
  } catch {
    return null;
  }
}
async function guardarEstado(env: Env, clave: string, valor: unknown) {
  await env.DB.prepare(
    `INSERT INTO sistema_estado (clave, valor, actualizado) VALUES (?1, ?2, ?3)
     ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado`,
  )
    .bind(clave, JSON.stringify(valor), iso())
    .run();
}
export const leerAvisos = async (env: Env) => ({ ...AVISOS_DEFECTO, ...((await leerEstado<AjustesAvisos>(env, 'ingles_avisos')) ?? {}) });

/** Qué recordatorios tocan revisar ahora (pura): a partir de su hora, una vez por día, desde el inicio del plan. */
export function tocaAviso(a: AjustesAvisos, hhmm: string, hoy: string, enviados: Record<string, string>): ('estudio' | 'repasos')[] {
  if (!a.activo || hoy < PLAN.inicio) return [];
  return (['estudio', 'repasos'] as const).filter((t) => hhmm >= a[t] && enviados[t] !== hoy);
}

/** Motor (cada minuto): a la hora elegida, un aviso por día si falta estudio o hay repasos pendientes. */
export async function avisosIngles(env: Env, ahoraMs = Date.now()): Promise<string[]> {
  const a = await leerAvisos(env);
  if (!a.activo) return [];
  const lima = new Date(ahoraMs + LIMA_MS);
  const hhmm = `${String(lima.getUTCHours()).padStart(2, '0')}:${String(lima.getUTCMinutes()).padStart(2, '0')}`;
  const hoy = fechaLima(ahoraMs);
  const enviados = (await leerEstado<Record<string, string>>(env, 'ingles_avisos_enviados')) ?? {};
  const tocan = tocaAviso(a, hhmm, hoy, enviados);
  const salida: string[] = [];
  const url = `${env.APP_URL}/explorar/ingles`;
  if (tocan.includes('estudio')) {
    enviados.estudio = hoy;
    const plan = planDelDia(hoy).reduce((x, m) => x + m, 0);
    const ses = await env.DB.prepare('SELECT inicio, fin FROM in_sesion WHERE fecha = ?1').bind(hoy).all<{ inicio: string; fin: string }>();
    const hecho = Math.round(tiempoEfectivo(ses.results.map((s) => ({ inicio: Date.parse(s.inicio), fin: Date.parse(s.fin) }))) / 60_000);
    if (hecho < plan) {
      await ntfy(env, {
        title: 'Stark English · inglés de hoy',
        message: hecho ? `Llevas ${hecho} de ${plan} min de clase hoy. ¿Día corto? El Plan B son 15 min.` : `Hoy tocan ${plan} min de clase. ¿Día corto? El Plan B son 15 min.`,
        tags: ['gb'],
        click: url,
      });
      salida.push('estudio');
    }
  }
  if (tocan.includes('repasos')) {
    enviados.repasos = hoy;
    const t = await env.DB.prepare('SELECT COUNT(*) AS n FROM in_tarjeta WHERE vence <= ?1').bind(hoy).first<{ n: number }>();
    const e = await env.DB.prepare('SELECT COUNT(*) AS n FROM in_error WHERE cerrado = 0 AND siguiente <= ?1').bind(hoy).first<{ n: number }>();
    const n = (t?.n ?? 0) + (e?.n ?? 0);
    if (n > 0) {
      await ntfy(env, { title: 'Stark English · repasos', message: `Te quedan ${n} repasos de hoy (unos minutos).`, tags: ['repeat'], click: `${url}?tab=practica` });
      salida.push('repasos');
    }
  }
  if (tocan.length) await guardarEstado(env, 'ingles_avisos_enviados', enviados);
  return salida;
}

// ── Rutas ──────────────────────────────────────────────────────────────────────
export async function rutasInglesExtra(request: Request, env: Env, path: string): Promise<Response | null> {
  const invalido = (m: string) => error(400, 'invalid', 'private', m);
  const ok = (d: Record<string, unknown>) => json({ ok: true, ...d }, { surface: 'private' });
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, any>;
  const hoy = fechaLima();

  // Cuaderno de frases
  if (path === '/api/private/ingles/cuaderno' && request.method === 'GET') {
    const f = await env.DB.prepare('SELECT id, en, es, nota, origen, repasar, creado FROM in_cuaderno ORDER BY creado DESC LIMIT 500').all<Record<string, unknown>>();
    return ok({ frases: f.results.map((x) => ({ ...x, repasar: x.repasar === 1 })) });
  }
  if (path === '/api/private/ingles/cuaderno' && request.method === 'POST') {
    const b = await cuerpo();
    const cid = idCliente(b.cliente_id);
    const en = textoCorto(b.en, 300);
    const es = textoCorto(b.es, 300);
    if (!cid || !en) return invalido('Escribe la frase en inglés.');
    const origen = ['manual', 'diccionario', 'conversacion', 'correccion', 'lectura'].includes(b.origen) ? b.origen : 'manual';
    const ya = await env.DB.prepare('SELECT id FROM in_cuaderno WHERE cliente_id = ?1 OR lower(en) = lower(?2)').bind(cid, en).first<{ id: string }>();
    if (ya) return ok({ id: ya.id, repetido: true });
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO in_cuaderno (id, cliente_id, en, es, nota, origen, repasar, creado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7)')
      .bind(id, cid, en, es, textoCorto(b.nota, 500), origen, iso())
      .run();
    if (b.repasar === true && es) await activarRepaso(env, id, en, es, hoy);
    return ok({ id, repasar: b.repasar === true && !!es });
  }
  const mCuaderno = /^\/api\/private\/ingles\/cuaderno\/([\w-]{8,64})$/.exec(path);
  if (mCuaderno && request.method === 'POST') {
    const f = await env.DB.prepare('SELECT id, en, es FROM in_cuaderno WHERE id = ?1').bind(mCuaderno[1]).first<{ id: string; en: string; es: string | null }>();
    if (!f) return error(404, 'not_found', 'private', 'La frase no existe.');
    const b = await cuerpo();
    const es = textoCorto(b.es, 300) ?? f.es;
    if (typeof b.es === 'string') await env.DB.prepare('UPDATE in_cuaderno SET es = ?1 WHERE id = ?2').bind(es, f.id).run();
    if (b.repasar === true) {
      if (!es) return invalido('Para repasarla, escribe primero qué significa en español.');
      await activarRepaso(env, f.id, f.en, es, hoy);
    } else if (b.repasar === false) {
      await env.DB.batch([env.DB.prepare('DELETE FROM in_tarjeta WHERE id = ?1').bind(`CUADERNO|${f.id}`), env.DB.prepare('UPDATE in_cuaderno SET repasar = 0 WHERE id = ?1').bind(f.id)]);
    }
    return ok({});
  }
  if (mCuaderno && request.method === 'DELETE') {
    await env.DB.batch([env.DB.prepare('DELETE FROM in_tarjeta WHERE id = ?1').bind(`CUADERNO|${mCuaderno[1]}`), env.DB.prepare('DELETE FROM in_cuaderno WHERE id = ?1').bind(mCuaderno[1])]);
    return ok({});
  }

  // Lecturas graduadas
  if (path === '/api/private/ingles/lecturas' && request.method === 'GET') {
    const l = await env.DB.prepare('SELECT id, nivel, titulo, palabras, contenido FROM in_lectura ORDER BY id').all<{ id: string; nivel: string; titulo: string; palabras: number; contenido: string }>();
    const h = await env.DB.prepare('SELECT lectura_id, MAX(aciertos * 1.0 / total) AS mejor, COUNT(*) AS veces FROM in_lectura_hecha GROUP BY lectura_id').all<{ lectura_id: string; mejor: number; veces: number }>();
    const hechas = new Map(h.results.map((x) => [x.lectura_id, x]));
    return ok({
      lecturas: l.results.map(({ contenido, ...x }) => ({
        ...x,
        tema: (JSON.parse(contenido) as Lectura).tema,
        veces: hechas.get(x.id)?.veces ?? 0,
        mejor: hechas.has(x.id) ? Math.round(hechas.get(x.id)!.mejor * 100) : null,
      })),
    });
  }
  const mLectura = /^\/api\/private\/ingles\/lectura\/(LEC-[A-C][12]-\d{3})(\/hecha)?$/.exec(path);
  if (mLectura) {
    const f = await env.DB.prepare('SELECT contenido FROM in_lectura WHERE id = ?1').bind(mLectura[1]).first<{ contenido: string }>();
    if (!f) return error(404, 'not_found', 'private', 'La lectura no existe.');
    const l = JSON.parse(f.contenido) as Lectura;
    if (!mLectura[2] && request.method === 'GET') {
      // Las respuestas correctas no viajan: se corrige aquí.
      return ok({ lectura: { ...l, preguntas: l.preguntas.map(({ correcta: _c, explicacion: _e, ...p }) => p) } });
    }
    if (mLectura[2] && request.method === 'POST') {
      const b = await cuerpo();
      const cid = idCliente(b.cliente_id);
      const r = (b.respuestas ?? {}) as Record<string, unknown>;
      if (!cid) return invalido('Falta el id.');
      const resultado = l.preguntas.map((p) => ({ id: p.id, correcta: p.correcta, elegida: Number.isInteger(r[p.id]) ? (r[p.id] as number) : null, explicacion: p.explicacion }));
      if (resultado.some((x) => x.elegida === null)) return invalido('Responde todas las preguntas.');
      const aciertos = resultado.filter((x) => x.elegida === x.correcta).length;
      await env.DB.prepare('INSERT OR IGNORE INTO in_lectura_hecha (id, cliente_id, lectura_id, aciertos, total, fecha, creado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
        .bind(crypto.randomUUID(), cid, l.id, aciertos, resultado.length, hoy, iso())
        .run();
      return ok({ aciertos, total: resultado.length, resultado });
    }
  }

  // Muestras de voz (para el panel de evolución)
  if (path === '/api/private/ingles/muestras' && request.method === 'GET') {
    const t = await env.DB.prepare(
      "SELECT cliente_id, actividad_id, duracion_ms, habla_ms, pausas, palabras, reconocido, ppm, pausas_mitad, muletillas, texto, creado FROM in_toma WHERE tipo = 'muestra' ORDER BY creado",
    ).all<Record<string, unknown>>();
    return ok({ muestras: t.results, cada_dias: 14 });
  }

  // Resumen semanal
  if (path === '/api/private/ingles/semanal' && request.method === 'GET') {
    const f = await env.DB.prepare('SELECT semana, datos, texto, creado FROM in_resumen_semanal ORDER BY semana DESC LIMIT 12').all<{ semana: string; datos: string; texto: string | null; creado: string }>();
    return ok({ resumenes: f.results.map((x) => ({ semana: x.semana, creado: x.creado, datos: JSON.parse(x.datos), ...(x.texto ? JSON.parse(x.texto) : { texto: null, foco: null }) })) });
  }
  if (path === '/api/private/ingles/semanal' && request.method === 'POST') {
    const b = await cuerpo();
    const semana = typeof b.semana === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.semana) ? lunesDe(b.semana) : lunesDe(hoy);
    if (semana > hoy || diasEntre(semana, hoy) > 120) return invalido('Elige una semana de los últimos 4 meses.');
    return ok({ semana, ...(await generarResumenSemanal(env, semana)) });
  }

  // Recordatorios
  if (path === '/api/private/ingles/avisos' && request.method === 'GET') return ok({ avisos: await leerAvisos(env), ntfy: Boolean(env.NTFY_TOPIC && env.NTFY_TOPIC.length >= 20) });
  if (path === '/api/private/ingles/avisos' && request.method === 'POST') {
    const b = await cuerpo();
    const actual = await leerAvisos(env);
    const nuevo: AjustesAvisos = {
      activo: typeof b.activo === 'boolean' ? b.activo : actual.activo,
      estudio: esHora(b.estudio) ? b.estudio : actual.estudio,
      repasos: esHora(b.repasos) ? b.repasos : actual.repasos,
    };
    if ((b.estudio !== undefined && !esHora(b.estudio)) || (b.repasos !== undefined && !esHora(b.repasos))) return invalido('La hora debe ser como 19:00.');
    await guardarEstado(env, 'ingles_avisos', nuevo);
    return ok({ avisos: nuevo });
  }
  if (path === '/api/private/ingles/avisos/probar' && request.method === 'POST') {
    const enviado = await ntfy(env, { clase: 'urgente', title: 'Stark English · prueba', message: 'Así te llegarán los recordatorios de inglés.', tags: ['gb'], click: `${env.APP_URL}/explorar/ingles` });
    return enviado ? ok({ enviado }) : error(503, 'sin_ntfy', 'private', 'No se pudo enviar: ntfy no está configurado o no respondió.');
  }
  return null;
}

async function activarRepaso(env: Env, id: string, en: string, es: string, hoy: string) {
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO in_tarjeta (id, leccion_id, es, en, paso, vence, introducida) VALUES (?1, 'CUADERNO', ?2, ?3, 0, ?4, ?5)
       ON CONFLICT(id) DO UPDATE SET es = excluded.es, en = excluded.en`,
    ).bind(`CUADERNO|${id}`, es, JSON.stringify([en]), sumarDias(hoy, 1), hoy),
    env.DB.prepare('UPDATE in_cuaderno SET repasar = 1 WHERE id = ?1').bind(id),
  ]);
}
