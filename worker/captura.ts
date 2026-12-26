// STARK OS 0.55 · Captura rápida, cierre del día y bitácora de logros (PRIVADO).
// Todo lo que capturas (botón, atajo de Siri, bot de EXPO o cierre por voz) llega a una bandeja con una propuesta de
// destino: pendiente (ARC), logro (bitácora), pregunta de un gerente o idea (banco de ideas). Nada se guarda en su
// destino hasta que lo confirmas. JARVIS propone; si no hay IA disponible, una regla simple propone igual.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { gemini, usoDelDia, sumarUso, LIMITE_DIARIO } from './jarvis';
import { crearAviso } from './avisos';
import { esTema } from './arc-texto';
import { ntfy } from './seguimientos';

export const TIPOS = ['pendiente', 'logro', 'pregunta', 'idea'] as const;
export type Tipo = (typeof TIPOS)[number];
export const FRENTES = ['competencia', 'prueba', 'pensamiento', 'presencia', 'escenario', 'red', 'trayectoria'] as const;
export type Frente = (typeof FRENTES)[number];
export const ORIGENES = ['app', 'siri', 'telegram', 'cierre'] as const;
export type Propuesta = { tipo: Tipo; titulo: string; frente: Frente | null; cuando: string | null };

const iso = () => new Date().toISOString();
const hoyLima = (ms = Date.now()) => new Date(ms - 5 * 3600e3).toISOString().slice(0, 10);
const sumarDias = (f: string, n: number) => new Date(Date.parse(`${f}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const esTipo = (v: unknown): v is Tipo => typeof v === 'string' && (TIPOS as readonly string[]).includes(v);
const esFrente = (v: unknown): v is Frente => typeof v === 'string' && (FRENTES as readonly string[]).includes(v);
const limpio = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** «YYYY-MM-DDTHH:MM» en hora de Lima → ISO; null si no es válida. */
export function cuandoIso(v: unknown): string | null {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const ms = Date.parse(`${v}:00-05:00`);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

/** Regla sin IA: verbos de logro, signo de pregunta o la palabra «idea». Lo demás, pendiente. */
export function proponerSinIA(texto: string): Propuesta {
  const t = texto.trim();
  const n = t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const tipo: Tipo = /^(logre|termine|publique|di |dicte|complete|cerre|gane|consegui|presente|entregue|aprobe)/.test(n)
    ? 'logro'
    : /\?\s*$/.test(t) || /^(pregunta|me preguntaron|un gerente)/.test(n)
      ? 'pregunta'
      : /^idea\b|^idea:/.test(n)
        ? 'idea'
        : 'pendiente';
  return { tipo, titulo: t.replace(/^idea:?\s*/i, '').slice(0, 160), frente: null, cuando: null };
}

/** Valida lo que propone la IA: tipo, título corto, frente y fecha si vienen bien; si no, se descartan. */
export function validarPropuestas(crudo: unknown, max = 5): Propuesta[] {
  const items = (crudo as { items?: unknown })?.items;
  if (!Array.isArray(items)) return [];
  return items
    .slice(0, max)
    .map((x) => {
      const o = (x ?? {}) as Record<string, unknown>;
      const titulo = limpio(o.titulo, 160);
      if (!esTipo(o.tipo) || !titulo) return null;
      const cuando = typeof o.cuando === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(o.cuando) ? o.cuando : null;
      return { tipo: o.tipo, titulo, frente: esFrente(o.frente) ? o.frente : null, cuando: o.tipo === 'pendiente' ? cuando : null };
    })
    .filter((p): p is Propuesta => p !== null);
}

const GUIA_FRENTES =
  'Frentes: competencia (aprender: academias, inglés, cursos), prueba (aplicar y medir: casos, ARGOS, STARK OS), pensamiento (Índice, método, tesis), presencia (LinkedIn, artículos, newsletter), escenario (charlas, clases, talleres), red (gremios, prensa, universidades, contactos), trayectoria (responsabilidad ejecutiva en CAENE).';

async function preguntarIA(env: Env, prompt: string, max: number): Promise<Propuesta[] | null> {
  if ((await usoDelDia(env)) >= LIMITE_DIARIO) return null;
  const r = await gemini(env, prompt, { json: true, max: 700 });
  if (!r.ok) return null;
  await sumarUso(env);
  try {
    const p = validarPropuestas(JSON.parse(r.respuesta), max);
    return p.length ? p : null;
  } catch {
    return null;
  }
}

/** Una captura: JARVIS propone un destino (o la regla simple si no hay IA). */
export async function proponerCaptura(env: Env, texto: string): Promise<Propuesta> {
  const hoy = hoyLima();
  const ia = await preguntarIA(
    env,
    `STARK-CAPTURA
Clasifica esta nota rápida de un ejecutivo. Responde solo JSON: {"items":[{"tipo":"pendiente|logro|pregunta|idea","titulo":"...","frente":"...","cuando":"YYYY-MM-DDTHH:MM o null"}]} con un solo item.
- pendiente: algo por hacer. Si menciona un día u hora, pon "cuando" en hora de Lima (hoy es ${hoy}); si no, null.
- logro: algo que ya hizo y que suma a su trayectoria.
- pregunta: una pregunta que le hizo un gerente o una empresa sobre IA.
- idea: una idea para contenido, una charla o un proyecto.
El título: una frase corta, en español, con sus palabras, sin inventar datos.
${GUIA_FRENTES}
Nota: """${texto.slice(0, 1500)}"""`,
    1,
  );
  return ia?.[0] ?? proponerSinIA(texto);
}

/** El cierre del día: logros de hoy y pendientes para mañana, a partir de lo que dictaste o escribiste. */
export async function proponerCierre(env: Env, texto: string): Promise<Propuesta[]> {
  const hoy = hoyLima();
  const manana = sumarDias(hoy, 1);
  const ia = await preguntarIA(
    env,
    `STARK-CIERRE
Es el cierre del día de un ejecutivo (hoy es ${hoy}). De lo que cuenta, extrae como máximo 6 items. Responde solo JSON: {"items":[{"tipo":"logro|pendiente|pregunta|idea","titulo":"...","frente":"...","cuando":"YYYY-MM-DDTHH:MM o null"}]}.
- logro: lo que hizo hoy y vale la pena registrar, con sus palabras y sin exagerar.
- pendiente: lo que dejó para mañana; "cuando" = ${manana}T09:00 salvo que diga otra hora.
- pregunta o idea solo si las menciona.
No inventes nada que no esté en el texto.
${GUIA_FRENTES}
Cierre: """${texto.slice(0, 4000)}"""`,
    6,
  );
  if (ia) return ia;
  // Sin IA: cada oración es una propuesta según la regla simple.
  return texto
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3)
    .slice(0, 6)
    .map(proponerSinIA);
}

async function guardarEntrada(env: Env, texto: string, origen: string, p: Propuesta) {
  const ahora = iso();
  const r = await env.DB.prepare(
    `INSERT INTO cp_entrada (texto, origen, tipo, titulo, frente, cuando, estado, creado, actualizado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'pendiente', ?7, ?7) RETURNING id`,
  )
    .bind(texto.slice(0, 2000), origen, p.tipo, p.titulo, p.frente, p.cuando, ahora)
    .first<{ id: number }>();
  return r!.id;
}

/** Captura desde fuera de la app (bot de EXPO): la deja en la bandeja y devuelve la propuesta. */
export async function capturar(env: Env, texto: string, origen: (typeof ORIGENES)[number]) {
  const t = texto.trim().slice(0, 2000);
  const p = await proponerCaptura(env, t);
  const id = await guardarEntrada(env, t, origen, p);
  return { id, ...p };
}

type FilaEntrada = { id: number; texto: string; origen: string; tipo: Tipo; titulo: string; frente: string | null; cuando: string | null; estado: string; destino: string | null; creado: string };

async function bandeja(env: Env) {
  const [pend, preguntas] = await Promise.all([
    env.DB.prepare("SELECT * FROM cp_entrada WHERE estado = 'pendiente' ORDER BY creado DESC LIMIT 100").all<FilaEntrada>(),
    env.DB.prepare("SELECT id, titulo, texto, frente, creado FROM cp_entrada WHERE estado = 'confirmada' AND tipo = 'pregunta' ORDER BY creado DESC LIMIT 50").all(),
  ]);
  return { pendientes: pend.results, preguntas: preguntas.results };
}

/** Confirma una entrada: la crea en su destino (ARC, bitácora, banco de ideas) o la deja como pregunta guardada. */
async function confirmar(env: Env, id: number, b: Record<string, unknown>) {
  const e = await env.DB.prepare("SELECT * FROM cp_entrada WHERE id = ? AND estado = 'pendiente'").bind(id).first<FilaEntrada>();
  if (!e) return { error: 'Esa entrada ya no está en tu bandeja.' };
  const tipo = esTipo(b.tipo) ? b.tipo : e.tipo;
  const titulo = limpio(b.titulo, 160) || e.titulo;
  const frente = esFrente(b.frente) ? b.frente : b.frente === null ? null : (e.frente as Frente | null);
  let destino: string;
  if (tipo === 'pendiente') {
    const evento = 'cuando' in b ? cuandoIso(b.cuando) : cuandoIso(e.cuando);
    const tema = esTema(b.tema) ? b.tema : null;
    const a = await crearAviso(env, { origen: 'arc', titulo, detalle: e.texto !== titulo ? e.texto.slice(0, 500) : null, evento, tema, previos: evento ? [15] : [] });
    destino = `arc:${a.id}`;
  } else if (tipo === 'logro') {
    if (!frente) return { error: 'Elige el frente del logro.' };
    const fecha = typeof b.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.fecha) ? b.fecha : hoyLima();
    const prueba = limpio(b.prueba, 500) || null;
    const r = await env.DB.prepare('INSERT INTO bt_logro (fecha, titulo, detalle, frente, prueba, origen, creado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) RETURNING id')
      .bind(fecha, titulo, e.texto !== titulo ? e.texto.slice(0, 1000) : null, frente, prueba, e.origen, iso())
      .first<{ id: number }>();
    destino = `logro:${r!.id}`;
  } else if (tipo === 'idea') {
    const ahora = iso();
    const r = await env.DB.prepare(
      `INSERT INTO idea (origen_tipo, origen_id, titulo, url, medio, nota, destino, creado, actualizado) VALUES ('libre', NULL, ?1, NULL, NULL, ?2, 'linkedin', ?3, ?3) ON CONFLICT DO NOTHING RETURNING id`,
    )
      .bind(titulo.slice(0, 200), e.texto !== titulo ? e.texto.slice(0, 1000) : '', ahora)
      .first<{ id: number }>();
    destino = r ? `idea:${r.id}` : 'idea';
  } else destino = 'pregunta';
  await env.DB.prepare("UPDATE cp_entrada SET estado = 'confirmada', tipo = ?1, titulo = ?2, frente = ?3, destino = ?4, actualizado = ?5 WHERE id = ?6")
    .bind(tipo, titulo, frente, destino, iso(), id)
    .run();
  return { destino };
}

async function bitacora(env: Env, mes: string) {
  const filas = await env.DB.prepare('SELECT * FROM bt_logro WHERE fecha >= ?1 AND fecha <= ?2 ORDER BY fecha DESC, id DESC').bind(`${mes}-01`, `${mes}-31`).all();
  const meses = await env.DB.prepare("SELECT substr(fecha, 1, 7) AS mes, COUNT(*) AS n FROM bt_logro GROUP BY mes ORDER BY mes DESC LIMIT 24").all<{ mes: string; n: number }>();
  return { mes, logros: filas.results, meses: meses.results };
}

/** Cron (cada 30 min): desde la hora del cierre, un solo recordatorio al día por ntfy. */
export async function avisoCierre(env: Env, ahora = Date.now()) {
  const fecha = hoyLima(ahora);
  const filas = await env.DB.prepare("SELECT clave, valor FROM rt_ajuste WHERE clave IN ('hora_cierre', 'cierre_avisado')").all<{ clave: string; valor: string }>();
  const a = Object.fromEntries(filas.results.map((f) => [f.clave, f.valor]));
  const [h, m] = (/^\d{2}:\d{2}$/.test(a.hora_cierre ?? '') ? a.hora_cierre : '23:30').split(':').map(Number);
  const d = new Date(ahora - 5 * 3600e3);
  if (d.getUTCHours() * 60 + d.getUTCMinutes() < h * 60 + m || a.cierre_avisado === fecha) return false;
  const enviado = await ntfy(env, { title: 'Cierra tu día', message: 'Dos minutos: cuenta qué lograste y qué queda para mañana. Tú confirmas cada cosa.', click: `${env.APP_URL}/cierre`, tags: ['crescent_moon'] });
  await env.DB.prepare("INSERT INTO rt_ajuste (clave, valor, actualizado) VALUES ('cierre_avisado', ?1, ?2) ON CONFLICT(clave) DO UPDATE SET valor = ?1, actualizado = ?2").bind(fecha, iso()).run();
  return enviado;
}

export async function rutasCaptura(request: Request, env: Env, path: string): Promise<Response | null> {
  const esCaptura = path.startsWith('/api/private/captura');
  if (!esCaptura && !path.startsWith('/api/private/cierre') && !path.startsWith('/api/private/bitacora')) return null;
  const m = request.method;
  if (m !== 'GET' && !sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');
  const mal = (msg: string) => error(400, 'invalido', 'private', msg);
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const ok = (extra: Record<string, unknown> = {}) => json({ ok: true, ...extra }, { surface: 'private' });

  if (path === '/api/private/captura' && m === 'GET') return ok(await bandeja(env));

  if (path === '/api/private/captura' && m === 'POST') {
    const b = await cuerpo();
    const texto = typeof b.texto === 'string' ? b.texto.trim().slice(0, 2000) : '';
    if (texto.length < 2) return mal('Escribe qué quieres capturar.');
    const origen = b.origen === 'siri' ? 'siri' : 'app';
    const p = await proponerCaptura(env, texto);
    const id = await guardarEntrada(env, texto, origen, p);
    return ok({ entrada: { id, texto, origen, ...p }, ...(await bandeja(env)) });
  }

  const c = path.match(/^\/api\/private\/captura\/(\d{1,9})\/(confirmar|descartar)$/);
  if (c && m === 'POST') {
    const id = Number(c[1]);
    if (c[2] === 'descartar') {
      await env.DB.prepare("UPDATE cp_entrada SET estado = 'descartada', actualizado = ?1 WHERE id = ?2 AND estado = 'pendiente'").bind(iso(), id).run();
      return ok(await bandeja(env));
    }
    const r = await confirmar(env, id, await cuerpo());
    if ('error' in r) return mal(r.error!);
    return ok({ destino: r.destino, ...(await bandeja(env)) });
  }

  // Cierre: recibe el texto (dictado y transcrito con Whisper, o escrito) y deja propuestas en la bandeja.
  if (path === '/api/private/cierre' && m === 'POST') {
    const b = await cuerpo();
    const texto = typeof b.texto === 'string' ? b.texto.trim().slice(0, 4000) : '';
    if (texto.length < 5) return mal('Cuenta en unas frases qué hiciste hoy y qué queda para mañana.');
    const propuestas = await proponerCierre(env, texto);
    const ids = [];
    for (const p of propuestas) ids.push(await guardarEntrada(env, texto, 'cierre', p));
    return ok({ nuevas: ids, ...(await bandeja(env)) });
  }

  if (path === '/api/private/bitacora' && m === 'GET') {
    const q = new URL(request.url).searchParams.get('mes');
    return ok(await bitacora(env, q && /^\d{4}-\d{2}$/.test(q) ? q : hoyLima().slice(0, 7)));
  }
  if (path === '/api/private/bitacora' && m === 'POST') {
    const b = await cuerpo();
    const titulo = limpio(b.titulo, 160);
    if (!titulo) return mal('Escribe el logro.');
    if (!esFrente(b.frente)) return mal('Elige el frente del logro.');
    const fecha = typeof b.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.fecha) && b.fecha <= hoyLima() ? b.fecha : hoyLima();
    await env.DB.prepare("INSERT INTO bt_logro (fecha, titulo, detalle, frente, prueba, origen, creado) VALUES (?1, ?2, ?3, ?4, ?5, 'app', ?6)")
      .bind(fecha, titulo, limpio(b.detalle, 1000) || null, b.frente, limpio(b.prueba, 500) || null, iso())
      .run();
    return ok(await bitacora(env, fecha.slice(0, 7)));
  }
  const d = path.match(/^\/api\/private\/bitacora\/(\d{1,9})$/);
  if (d && m === 'DELETE') {
    const f = await env.DB.prepare('SELECT fecha FROM bt_logro WHERE id = ?').bind(Number(d[1])).first<{ fecha: string }>();
    if (!f) return error(404, 'no_existe', 'private', 'Ese logro ya no existe.');
    await env.DB.prepare('DELETE FROM bt_logro WHERE id = ?').bind(Number(d[1])).run();
    return ok(await bitacora(env, f.fecha.slice(0, 7)));
  }
  return null;
}
