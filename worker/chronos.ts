// Chronos (0.28) · biblioteca y aprendizaje. PRIVADO.
// - Libros, avance, diario de lectura, notas y colecciones viven en D1, detrás de la passkey (sincroniza iPhone y computadora).
// - Los paquetes de conocimiento llegan solos desde el repositorio privado (chronos/libros/*.json).
// - Migración desde CHRONOS v1.5 y restauración de respaldos: primero vista previa con conteos, luego una sola
//   transacción. Repetir la importación no duplica; un archivo dañado no cambia nada.
// - Nada se borra de verdad desde la app: archivar y borrar marcan una fecha y se deshacen.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import {
  AREAS, ESTADOS, FORMATOS, NUEVAS_POR_DIA, RESULTADOS, TIPOS_NOTA, VENTANA_RITMO, calcularRitmo, clavesDuplicado, estadoPorPagina, fechaLimaDe, limpiarIsbn,
  lunesDe, medirRecuerdo, normalizar, paginasAvanzadas, paginasLeidas, siguienteRepaso, sumarDiasFecha, textoResumen, validarMetas, validarPagina, validarTotal,
  type EstadoLibro, type Metas, type Resultado, type ResumenSemana,
} from './chronos-calculo';
import { buscar, ideasParecidas, librosParecidos, type IdeaLibro } from './chronos-similar';
import { ntfy } from './seguimientos';
import { PATRON_ID, convertirV15, leerEstadoV15, sinPortada, validarPaquete, type Paquete, type PasoPlan } from './chronos-paquete';
import { crearAviso, validarNuevo } from './avisos';

const iso = () => new Date().toISOString();
const CARPETA = 'chronos/libros';
const FORMATO_RESPALDO = 'stark-chronos-respaldo/1';
const idCliente = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(v) ? v : null);
const idLibro = (v: unknown) => (typeof v === 'string' && /^(CH-[A-Z0-9][A-Z0-9-]{1,60}|L-[A-Za-z0-9_-]{8,64})$/.test(v) ? v : null);
const texto = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

async function sha256(datos: Uint8Array | string): Promise<string> {
  const bytes = typeof datos === 'string' ? new TextEncoder().encode(datos) : datos;
  const h = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function deDataUri(uri: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(uri);
  if (!m) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { mime: m[1], bytes };
}
function aBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

interface FilaLibro {
  id: string; titulo: string; subtitulo: string | null; autor: string; edicion: string | null; isbn: string | null; idioma: string | null;
  area: string | null; etiquetas: string; formato: string; paginas_total: number | null; pagina_actual: number; ronda: number; estado: EstadoLibro;
  paquete_id: string | null; tiene_portada: number; ultima_lectura: string | null; archivado: string | null; borrado: string | null; creado: string; actualizado: string;
}
const libroPublico = (l: FilaLibro) => ({ ...l, etiquetas: JSON.parse(l.etiquetas || '[]') as string[], tiene_portada: !!l.tiene_portada });

async function portadaStmt(env: Env, id: string, uri: string, ahora: string) {
  const p = deDataUri(uri);
  if (!p) return null;
  return env.DB.prepare(
    `INSERT INTO ch_portada (id, mime, datos, bytes, sha, actualizado) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
     ON CONFLICT(id) DO UPDATE SET mime = excluded.mime, datos = excluded.datos, bytes = excluded.bytes, sha = excluded.sha, actualizado = excluded.actualizado`,
  ).bind(id, p.mime, aBase64(p.bytes), p.bytes.length, await sha256(p.bytes), ahora);
}

/** Libro existente que corresponde a un paquete: el mismo id, ya enlazado, o un registro manual del mismo ejemplar. */
async function libroDePaquete(env: Env, p: Paquete): Promise<FilaLibro | null> {
  const directo = await env.DB.prepare('SELECT * FROM ch_libro WHERE id = ?1 OR paquete_id = ?1 LIMIT 1').bind(p.id).first<FilaLibro>();
  if (directo) return directo;
  return buscarDuplicado(env, { isbn: p.libro.isbn, titulo: p.libro.titulo, autor: p.libro.autor, edicion: p.libro.edicion }, true);
}

async function buscarDuplicado(env: Env, l: { isbn?: string | null; titulo: string; autor: string; edicion?: string | null }, soloSinPaquete = false, excepto?: string) {
  const claves = new Set(clavesDuplicado(l));
  const todos = await env.DB.prepare('SELECT * FROM ch_libro WHERE borrado IS NULL').all<FilaLibro>();
  return (
    todos.results.find(
      (x) => x.id !== excepto && (!soloSinPaquete || !x.paquete_id) && clavesDuplicado(x).some((k) => claves.has(k)),
    ) ?? null
  );
}

/** Sentencias para guardar un paquete (y crear o enlazar su libro). Se ejecutan juntas en un batch. */
async function stmtsPaquete(env: Env, p: Paquete, origen: string, ahora: string, enlazados = new Set<string>()) {
  const stmts: D1PreparedStatement[] = [];
  stmts.push(
    env.DB.prepare(
      `INSERT INTO ch_paquete (id, version, origen, datos, actualizado) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(id) DO UPDATE SET version = excluded.version, origen = excluded.origen, datos = excluded.datos, actualizado = excluded.actualizado`,
    ).bind(p.id, p.version, origen, JSON.stringify(sinPortada(p)), ahora),
  );
  const existente = await libroDePaquete(env, p);
  const libroId = existente?.id ?? p.id;
  if (existente && !enlazados.has(existente.id)) {
    // Respeta lo que editaste: solo completa lo que falta.
    stmts.push(
      env.DB.prepare(
        `UPDATE ch_libro SET paquete_id = ?1, subtitulo = COALESCE(subtitulo, ?2), edicion = COALESCE(edicion, ?3), isbn = COALESCE(isbn, ?4),
           idioma = COALESCE(idioma, ?5), paginas_total = COALESCE(paginas_total, ?6), area = COALESCE(area, ?7),
           tiene_portada = CASE WHEN ?8 = 1 THEN 1 ELSE tiene_portada END, actualizado = ?9 WHERE id = ?10`,
      ).bind(p.id, p.libro.subtitulo ?? null, p.libro.edicion ?? null, limpiarIsbn(p.libro.isbn) ?? null, p.libro.idioma ?? null, p.libro.paginas ?? null,
        p.libro.area ?? null, p.portada ? 1 : 0, ahora, existente.id),
    );
  } else if (!existente) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO ch_libro (id, titulo, subtitulo, autor, edicion, isbn, idioma, area, etiquetas, formato, paginas_total, estado, paquete_id, tiene_portada, creado, actualizado)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'otro', ?10, 'pendiente', ?1, ?11, ?12, ?12)`,
      ).bind(p.id, p.libro.titulo, p.libro.subtitulo ?? null, p.libro.autor, p.libro.edicion ?? null, limpiarIsbn(p.libro.isbn) ?? null, p.libro.idioma ?? null,
        p.libro.area ?? null, JSON.stringify(p.libro.etiquetas ?? []), p.libro.paginas ?? null, p.portada ? 1 : 0, ahora),
    );
  }
  enlazados.add(libroId);
  if (p.portada) {
    const s = await portadaStmt(env, libroId, p.portada, ahora);
    if (s) stmts.push(s);
  }
  return stmts;
}

// ── Sincronización con el repositorio privado ────────────────────────────────
export interface ResultadoSyncChronos {
  estado: 'ok' | 'sin_token' | 'error';
  revisados: number;
  cargados: string[];
  errores: { archivo: string; motivo: string }[];
  momento: string;
}
export async function sincronizarChronos(env: Env): Promise<ResultadoSyncChronos> {
  const momento = iso();
  const r: ResultadoSyncChronos = { estado: 'ok', revisados: 0, cargados: [], errores: [], momento };
  if (!env.GH_PRIVADO_TOKEN) return { ...r, estado: 'sin_token' };
  const api = env.GITHUB_API ?? 'https://api.github.com';
  const repo = env.CLASES_REPO ?? 'roberthmatosescobar/stark-os-privado';
  const cab = { Authorization: `Bearer ${env.GH_PRIVADO_TOKEN}`, 'User-Agent': 'stark-os', 'X-GitHub-Api-Version': '2022-11-28' };
  try {
    const res = await fetch(`${api}/repos/${repo}/contents/${CARPETA}`, { headers: { ...cab, Accept: 'application/vnd.github+json' } });
    if (res.status === 404) {
      r.estado = 'ok';
    } else if (!res.ok) throw new Error(`GitHub respondió ${res.status}.`);
    else {
      const lista = ((await res.json()) as { name: string; path: string; sha: string; type: string }[]).filter((f) => f.type === 'file' && /\.json$/i.test(f.name));
      const previos = await env.DB.prepare('SELECT archivo, sha FROM ch_fuente').all<{ archivo: string; sha: string }>();
      const conocido = new Map(previos.results.map((p) => [p.archivo, p.sha]));
      for (const f of lista) {
        r.revisados++;
        if (conocido.get(f.path) === f.sha) continue;
        const raw = await fetch(`${api}/repos/${repo}/contents/${f.path.split('/').map(encodeURIComponent).join('/')}`, { headers: { ...cab, Accept: 'application/vnd.github.raw' } });
        let resultado = 'ok';
        let p: Paquete | null = null;
        if (!raw.ok) resultado = `GitHub respondió ${raw.status}.`;
        else {
          const v = validarPaquete(await raw.text());
          if (typeof v === 'string') resultado = v;
          else {
            p = v;
            await env.DB.batch(await stmtsPaquete(env, p, 'repositorio', momento));
            r.cargados.push(`${p.id} v${p.version}`);
          }
        }
        if (resultado !== 'ok') r.errores.push({ archivo: f.name, motivo: resultado });
        await env.DB.prepare(
          `INSERT INTO ch_fuente (archivo, sha, paquete_id, version, resultado, actualizado) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
           ON CONFLICT(archivo) DO UPDATE SET sha = excluded.sha, paquete_id = excluded.paquete_id, version = excluded.version, resultado = excluded.resultado, actualizado = excluded.actualizado`,
        )
          .bind(f.path, resultado === 'ok' ? f.sha : `error:${f.sha}`, p?.id ?? null, p?.version ?? null, resultado, momento)
          .run();
      }
    }
  } catch (e) {
    r.estado = 'error';
    r.errores.push({ archivo: CARPETA, motivo: e instanceof Error ? e.message : 'error' });
  }
  await env.DB.prepare(
    `INSERT INTO sistema_estado (clave, valor, actualizado) VALUES ('chronos_sync', ?1, ?2)
     ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado`,
  )
    .bind(JSON.stringify(r), momento)
    .run();
  return r;
}

// ── Repaso espaciado ─────────────────────────────────────────────────────────
interface TarjetaRepaso { paquete_id: string; libro_id: string; libro_titulo: string; tarjeta_id: string; pregunta: string; respuesta: string; idea: string | null; temas: string[] }
interface FilaRepaso { id: string; paquete_id: string; tarjeta_id: string; intervalo: number; facilidad: number; repeticiones: number; lapsos: number; vence: string; creado: string }

/** Tarjetas de los libros activos (ni archivados ni borrados) que tienen ficha. */
async function tarjetasActivas(env: Env): Promise<TarjetaRepaso[]> {
  const filas = await env.DB.prepare(
    `SELECT l.id AS libro_id, l.titulo, l.etiquetas, p.id AS paquete_id, json_extract(p.datos, '$.tarjetas') AS tarjetas, json_extract(p.datos, '$.ideas') AS ideas,
       json_extract(p.datos, '$.libro.etiquetas') AS etiquetas_paquete
     FROM ch_libro l JOIN ch_paquete p ON p.id = l.paquete_id WHERE l.borrado IS NULL AND l.archivado IS NULL ORDER BY COALESCE(l.ultima_lectura, l.creado) DESC`,
  ).all<{ libro_id: string; titulo: string; etiquetas: string; paquete_id: string; tarjetas: string | null; ideas: string | null; etiquetas_paquete: string | null }>();
  const vistos = new Set<string>();
  const r: TarjetaRepaso[] = [];
  for (const f of filas.results) {
    if (vistos.has(f.paquete_id)) continue;
    vistos.add(f.paquete_id);
    const ideas = new Map(((JSON.parse(f.ideas ?? '[]') ?? []) as { id: string; titulo: string }[]).map((i) => [i.id, i.titulo]));
    const temas = temasDe(f.etiquetas, f.etiquetas_paquete);
    for (const t of (JSON.parse(f.tarjetas ?? '[]') ?? []) as { id: string; pregunta: string; respuesta: string; idea?: string }[])
      r.push({ paquete_id: f.paquete_id, libro_id: f.libro_id, libro_titulo: f.titulo, tarjeta_id: t.id, pregunta: t.pregunta, respuesta: t.respuesta, idea: (t.idea && ideas.get(t.idea)) || null, temas });
  }
  return r;
}

/** Temas de un libro: tus etiquetas y las de su ficha, sin repetir (en minúsculas, como se escriben). */
function temasDe(propias: string | null, paquete: string | null): string[] {
  const todas = [...(JSON.parse(propias || '[]') as string[]), ...((JSON.parse(paquete || '[]') ?? []) as string[])].filter((x) => typeof x === 'string' && x.trim());
  const vistos = new Map<string, string>();
  for (const t of todas) if (!vistos.has(normalizar(t))) vistos.set(normalizar(t), t.trim().toLocaleLowerCase('es'));
  return [...vistos.values()];
}

/** Inicio del día en Lima, hace `dias` días, como instante UTC. */
const desdeLima = (hoy: string, dias: number) => new Date(Date.parse(`${hoy}T00:00:00-05:00`) - dias * 86_400_000).toISOString();

/** Cola de hoy (vencidas primero, luego nuevas hasta el cupo diario) y medición de recuerdo. */
async function estadoRepaso(env: Env, ahora: string, libro?: string, tema?: string) {
  const hoy = fechaLimaDe(ahora);
  const todas = await tarjetasActivas(env);
  const conteoTemas = new Map<string, number>();
  for (const t of todas) for (const x of t.temas) conteoTemas.set(x, (conteoTemas.get(x) ?? 0) + 1);
  const tarjetas = tema ? todas.filter((t) => t.temas.some((x) => normalizar(x) === normalizar(tema))) : todas;
  const filas = (await env.DB.prepare('SELECT * FROM ch_repaso').all<FilaRepaso>()).results;
  const porId = new Map(filas.map((f) => [f.id, f]));
  const cupo = Math.max(0, NUEVAS_POR_DIA - filas.filter((f) => fechaLimaDe(f.creado) === hoy).length);
  const vencidas: (TarjetaRepaso & { vence: string })[] = [];
  const nuevas: TarjetaRepaso[] = [];
  let enRepaso = 0;
  for (const t of tarjetas) {
    if (libro && t.libro_id !== libro) continue;
    const f = porId.get(`${t.paquete_id}|${t.tarjeta_id}`);
    if (!f) nuevas.push(t);
    else {
      enRepaso++;
      if (f.vence <= hoy) vencidas.push({ ...t, vence: f.vence });
    }
  }
  vencidas.sort((a, b) => a.vence.localeCompare(b.vence));
  const nuevasHoy = nuevas.slice(0, cupo);
  const intentos = (await env.DB.prepare('SELECT resultado, creado FROM ch_intento WHERE creado >= ?1').bind(desdeLima(hoy, 29)).all<{ resultado: string; creado: string }>()).results;
  const d7 = desdeLima(hoy, 6);
  return {
    cola: [...vencidas.map((t) => ({ ...t, nueva: false })), ...nuevasHoy.map((t) => ({ ...t, nueva: true }))],
    vencidas: vencidas.length,
    nuevas_hoy: nuevasHoy.length,
    nuevas_sin_empezar: nuevas.length,
    en_repaso: enRepaso,
    total: enRepaso + nuevas.length,
    medicion: { dias7: medirRecuerdo(intentos.filter((i) => i.creado >= d7)), dias30: medirRecuerdo(intentos) },
    temas: [...conteoTemas].map(([nombre, total]) => ({ nombre, total })).sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre)),
  };
}

// ── Aplicación (transferencia) y ritmo ───────────────────────────────────────
/** Lo aplicado: aplicaciones verificadas (con resultado y evidencia), las que siguen en prueba y los pasos del plan cumplidos en ARC. */
async function medirAplicacion(env: Env, ahora: string) {
  const desde30 = desdeLima(fechaLimaDe(ahora), 29);
  const a = await env.DB.prepare(
    `SELECT COUNT(*) AS total, SUM(CASE WHEN verificada IS NOT NULL THEN 1 ELSE 0 END) AS verificadas,
       SUM(CASE WHEN verificada >= ?1 THEN 1 ELSE 0 END) AS verificadas30
     FROM ch_nota WHERE tipo = 'aplicacion' AND borrado IS NULL`,
  ).bind(desde30).first<{ total: number; verificadas: number | null; verificadas30: number | null }>();
  const p = await env.DB.prepare(
    `SELECT COUNT(*) AS enviados, SUM(CASE WHEN a.estado = 'confirmado' THEN 1 ELSE 0 END) AS cumplidos
     FROM ch_plan c LEFT JOIN aviso a ON a.id = c.aviso_id`,
  ).first<{ enviados: number; cumplidos: number | null }>();
  const c = await env.DB.prepare(
    `SELECT SUM(CASE WHEN estado = 'verificada' THEN 1 ELSE 0 END) AS verificados, SUM(CASE WHEN verificada >= ?1 THEN 1 ELSE 0 END) AS verificados30,
       SUM(CASE WHEN estado IN ('propuesta', 'prueba') THEN 1 ELSE 0 END) AS abiertos
     FROM ch_caso WHERE borrado IS NULL`,
  ).bind(desde30).first<{ verificados: number | null; verificados30: number | null; abiertos: number | null }>();
  return {
    verificadas: (a?.verificadas ?? 0) + (c?.verificados ?? 0),
    verificadas_30: (a?.verificadas30 ?? 0) + (c?.verificados30 ?? 0),
    en_prueba: (a?.total ?? 0) - (a?.verificadas ?? 0) + (c?.abiertos ?? 0),
    pasos_enviados: p?.enviados ?? 0,
    pasos_cumplidos: p?.cumplidos ?? 0,
  };
}

// ── Metas y resumen semanal ──────────────────────────────────────────────────
async function leerMetas(env: Env): Promise<Metas> {
  const f = await env.DB.prepare("SELECT valor FROM sistema_estado WHERE clave = 'chronos_metas'").first<{ valor: string }>();
  return f ? (JSON.parse(f.valor) as Metas) : { horas_semana: null, libros_anio: null };
}

/** Resumen de la semana (lunes a hoy) con datos registrados. */
export async function resumenSemanal(env: Env, ahora: string): Promise<ResumenSemana> {
  const hoy = fechaLimaDe(ahora);
  const desde = lunesDe(hoy);
  const desdeIso = new Date(Date.parse(`${desde}T00:00:00-05:00`)).toISOString();
  const ses = (await env.DB.prepare('SELECT libro_id, ronda, desde, hasta, minutos, creado FROM ch_sesion WHERE creado >= ?1').bind(desdeIso).all<{ libro_id: string; ronda: number; desde: number; hasta: number; minutos: number | null; creado: string }>()).results;
  const porLibro = new Map<string, typeof ses>();
  for (const x of ses) porLibro.set(x.libro_id, [...(porLibro.get(x.libro_id) ?? []), x]);
  let paginas = 0;
  for (const l of porLibro.values()) paginas += paginasAvanzadas(l);
  const terminados = (await env.DB.prepare("SELECT titulo FROM ch_libro WHERE estado = 'terminado' AND borrado IS NULL AND ultima_lectura >= ?1").bind(desdeIso).all<{ titulo: string }>()).results.map((x) => x.titulo);
  const intentos = (await env.DB.prepare('SELECT resultado FROM ch_intento WHERE creado >= ?1').bind(desdeIso).all<{ resultado: string }>()).results;
  const notas = await env.DB.prepare("SELECT COUNT(*) AS n FROM ch_nota WHERE verificada >= ?1 AND borrado IS NULL").bind(desdeIso).first<{ n: number }>();
  const casos = await env.DB.prepare(
    "SELECT SUM(CASE WHEN verificada >= ?1 THEN 1 ELSE 0 END) AS v, SUM(CASE WHEN estado = 'prueba' THEN 1 ELSE 0 END) AS p FROM ch_caso WHERE borrado IS NULL",
  ).bind(desdeIso).first<{ v: number | null; p: number | null }>();
  const metas = await leerMetas(env);
  const rep = await estadoRepaso(env, ahora);
  return {
    desde, hasta: hoy, paginas, minutos: ses.reduce((a, x) => a + (x.minutos ?? 0), 0), meta_minutos: metas.horas_semana ? Math.round(metas.horas_semana * 60) : null,
    sesiones: ses.length, dias: new Set(ses.map((x) => fechaLimaDe(x.creado))).size, terminados, recuerdo: medirRecuerdo(intentos),
    aplicadas: (notas?.n ?? 0) + (casos?.v ?? 0), casos_en_prueba: casos?.p ?? 0, repasos_hoy: rep.cola.length,
  };
}

/** El domingo desde las 19:00 (Lima) envía el resumen de la semana por ntfy, una sola vez por semana y solo si usas Chronos. */
export async function resumenChronosAuto(env: Env, ahoraMs = Date.now()): Promise<boolean> {
  const ahora = new Date(ahoraMs).toISOString();
  const lima = new Date(ahoraMs - 5 * 3_600_000);
  if (lima.getUTCDay() !== 0 || lima.getUTCHours() < 19) return false;
  const semana = lunesDe(fechaLimaDe(ahora));
  const ya = await env.DB.prepare("SELECT valor FROM sistema_estado WHERE clave = 'chronos_resumen'").first<{ valor: string }>();
  if (ya?.valor === semana) return false;
  const libros = await env.DB.prepare('SELECT COUNT(*) AS n FROM ch_libro WHERE borrado IS NULL').first<{ n: number }>();
  if (!libros?.n) return false;
  const r = await resumenSemanal(env, ahora);
  const enviado = await ntfy(env, { title: 'Chronos · tu semana', message: textoResumen(r), click: `${env.APP_URL}/explorar/chronos?ver=progreso`, tags: ['books'] });
  if (enviado)
    await env.DB.prepare(
      `INSERT INTO sistema_estado (clave, valor, actualizado) VALUES ('chronos_resumen', ?1, ?2) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado`,
    ).bind(semana, ahora).run();
  return enviado;
}

// ── Laboratorio de casos ─────────────────────────────────────────────────────
export const AMBITOS_CASO = ['caene', 'personal', 'academico'] as const;
export const ESTADOS_CASO = ['propuesta', 'prueba', 'verificada', 'descartada'] as const;
const CAMPOS_CASO = ['titulo', 'problema', 'concepto', 'alternativas', 'hipotesis', 'accion', 'indicador', 'meta', 'resultado', 'evidencia', 'decision'] as const;
interface FilaCaso {
  id: string; libro_id: string; idea_id: string | null; ambito: string; titulo: string; problema: string | null; concepto: string | null; alternativas: string | null;
  hipotesis: string | null; accion: string | null; indicador: string | null; meta: string | null; resultado: string | null; evidencia: string | null; decision: string | null;
  estado: string; entrevistas: string; aviso_id: string | null; verificada: string | null; borrado: string | null; creado: string; actualizado: string;
}
const casoPublico = (c: FilaCaso & { libro_titulo?: string }) => ({ ...c, entrevistas: JSON.parse(c.entrevistas || '[]') });

/** Reglas para cambiar de estado: la prueba exige acción e indicador; verificar exige resultado y evidencia; descartar, la decisión. */
export function validarEstadoCaso(c: Record<string, unknown>, estado: string): string | null {
  const t = (k: string) => typeof c[k] === 'string' && (c[k] as string).trim().length > 0;
  if (!(ESTADOS_CASO as readonly string[]).includes(estado)) return 'Estado no válido.';
  if (estado === 'prueba' && !(t('accion') && t('indicador'))) return 'Para ponerlo a prueba define la acción y el indicador.';
  if (estado === 'verificada' && !(t('resultado') && t('evidencia'))) return 'Para verificarlo escribe el resultado y la evidencia.';
  if (estado === 'descartada' && !t('decision')) return 'Para descartarlo escribe la decisión y por qué.';
  return null;
}

async function ritmoDe(env: Env, l: FilaLibro, hoy: string) {
  const ses = await env.DB.prepare('SELECT ronda, desde, hasta FROM ch_sesion WHERE libro_id = ?1 AND creado >= ?2')
    .bind(l.id, desdeLima(hoy, VENTANA_RITMO - 1))
    .all<{ ronda: number; desde: number; hasta: number }>();
  return calcularRitmo(l, ses.results, hoy);
}

/** Ideas de todos los libros con ficha, para «ideas parecidas» y la búsqueda de JARVIS. */
async function ideasDeTodos(env: Env): Promise<IdeaLibro[]> {
  const filas = await env.DB.prepare(
    `SELECT l.id AS libro_id, l.titulo, json_extract(p.datos, '$.ideas') AS ideas FROM ch_libro l JOIN ch_paquete p ON p.id = l.paquete_id WHERE l.borrado IS NULL`,
  ).all<{ libro_id: string; titulo: string; ideas: string | null }>();
  const r: IdeaLibro[] = [];
  for (const f of filas.results)
    for (const i of (JSON.parse(f.ideas ?? '[]') ?? []) as { id: string; titulo: string; que_dice: string; mecanismo?: string; etiquetas?: string[] }[])
      r.push({ libro_id: f.libro_id, libro_titulo: f.titulo, idea_id: i.id, titulo: i.titulo, texto: [i.que_dice, i.mecanismo ?? '', ...(i.etiquetas ?? [])].join(' ') });
  return r;
}

// ── JARVIS con el contexto de tus libros ─────────────────────────────────────
// Corre en Workers AI dentro de tu propia cuenta de Cloudflare (no entrena con tus datos y entra en la asignación gratuita).
// Nunca se envía a servicios externos el contenido de las fichas ni tus notas.
export const MODELO_CHRONOS = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
interface Fragmento { clave: string; texto: string; extra: { etiqueta: string; libro: string; libro_id: string } }

async function fragmentosBiblioteca(env: Env, libroId: string | null): Promise<Fragmento[]> {
  const filas = await env.DB.prepare(
    `SELECT l.id, l.titulo, p.datos FROM ch_libro l JOIN ch_paquete p ON p.id = l.paquete_id WHERE l.borrado IS NULL ${libroId ? 'AND l.id = ?1' : ''}`,
  )
    .bind(...(libroId ? [libroId] : []))
    .all<{ id: string; titulo: string; datos: string }>();
  const r: Fragmento[] = [];
  const add = (l: { id: string; titulo: string }, clave: string, etiqueta: string, texto: string | undefined) => {
    if (texto && texto.trim()) r.push({ clave: `${l.id}|${clave}`, texto: texto.slice(0, 2500), extra: { etiqueta, libro: l.titulo, libro_id: l.id } });
  };
  for (const l of filas.results) {
    const p = JSON.parse(l.datos) as Paquete;
    add(l, 'tesis', 'Tesis', [p.tesis, p.para_ti].filter(Boolean).join(' '));
    if (libroId) add(l, 'resumen', 'Resumen', p.resumen);
    for (const i of p.ideas ?? [])
      add(l, `i:${i.id}`, `Idea: ${i.titulo}`, [i.titulo, i.que_dice, i.mecanismo, i.usar_cuando && `Úsala cuando: ${i.usar_cuando}`, i.evitar_cuando && `Evítala cuando: ${i.evitar_cuando}`].filter(Boolean).join(' '));
    if (libroId) {
      for (const c of p.capitulos ?? []) add(l, `c:${c.n}`, `Cap. ${c.n}: ${c.titulo}`, `${c.titulo}. ${c.esencia}`);
      for (const c of p.resumen_extenso ?? []) add(l, `r:${c.n}`, `Resumen extenso ${c.n}: ${c.titulo}`, `${c.titulo}. ${c.texto} ${c.te_llevas ?? ''}`);
      if (p.red_team) add(l, 'crit', 'Crítica', [p.red_team.respaldo, ...(p.red_team.criticas ?? []).map((x) => x.texto), p.red_team.limites, p.red_team.riesgo].filter(Boolean).join(' '));
      for (const x of p.aplicacion?.propuestas ?? []) add(l, `ap:${x.titulo}`, `Propuesta: ${x.titulo}`, `${x.titulo}. ${x.detalle}`);
    }
  }
  const notas = await env.DB.prepare(
    `SELECT n.id, n.tipo, n.texto, n.pagina, n.resultado, l.id AS libro_id, l.titulo FROM ch_nota n JOIN ch_libro l ON l.id = n.libro_id
     WHERE n.borrado IS NULL ${libroId ? 'AND n.libro_id = ?1' : ''} ORDER BY n.creado DESC LIMIT 400`,
  )
    .bind(...(libroId ? [libroId] : []))
    .all<{ id: string; tipo: string; texto: string; pagina: string | null; resultado: string | null; libro_id: string; titulo: string }>();
  for (const n of notas.results)
    add({ id: n.libro_id, titulo: n.titulo }, `n:${n.id}`, `Tu nota (${n.tipo}${n.pagina ? `, ${n.pagina}` : ''})`, [n.texto, n.resultado && `Resultado: ${n.resultado}`].filter(Boolean).join(' '));
  return r;
}

async function llmChronos(env: Env, mensajes: { role: 'system' | 'user'; content: string }[]): Promise<{ ok: true; texto: string } | { ok: false; motivo: 'cuota' | 'sin_servicio' | 'error' }> {
  try {
    if (env.WHISPER_API) {
      const r = await fetch(`${env.WHISPER_API}/llm`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ modelo: MODELO_CHRONOS, messages: mensajes }) });
      if (r.status === 429) return { ok: false, motivo: 'cuota' };
      if (!r.ok) return { ok: false, motivo: 'error' };
      const t = ((await r.json()) as { response?: string }).response?.trim();
      return t ? { ok: true, texto: t.slice(0, 6000) } : { ok: false, motivo: 'error' };
    }
    if (!env.AI) return { ok: false, motivo: 'sin_servicio' };
    const r = (await env.AI.run(MODELO_CHRONOS as Parameters<Ai['run']>[0], { messages: mensajes, max_tokens: 800, temperature: 0.3 } as never)) as { response?: string };
    const t = r?.response?.trim();
    return t ? { ok: true, texto: t.slice(0, 6000) } : { ok: false, motivo: 'error' };
  } catch (e) {
    return { ok: false, motivo: /4006|limit|quota|neuron/i.test(String(e)) ? 'cuota' : 'error' };
  }
}

const INSTRUCCIONES_CHRONOS = `Eres JARVIS, el asistente de lectura de Roberth dentro de STARK OS. Responde en español, claro y directo, en un máximo de 250 palabras.
Usa SOLO los fragmentos numerados que te doy (fichas de sus libros y sus propias notas). Cita cada afirmación con su número entre corchetes, por ejemplo [2].
Distingue lo que dice el autor, lo que interpreta la ficha y lo que escribió Roberth en sus notas.
Si los fragmentos no alcanzan para responder, dilo con honestidad. No inventes cifras, casos, nombres ni páginas.
Puedes conectar ideas de distintos fragmentos, marcando la conexión como tuya.`;

// ── Respaldo ─────────────────────────────────────────────────────────────────
const TABLAS_RESPALDO = ['ch_libro', 'ch_sesion', 'ch_nota', 'ch_coleccion', 'ch_coleccion_libro', 'ch_paquete', 'ch_legado', 'ch_repaso', 'ch_intento', 'ch_plan', 'ch_caso'] as const;
/** Tablas que no existían en los respaldos de 0.28: si faltan, se restauran vacías. */
const TABLAS_NUEVAS = new Set<string>(['ch_repaso', 'ch_intento', 'ch_plan', 'ch_caso']);
const COLUMNAS: Record<(typeof TABLAS_RESPALDO)[number] | 'ch_portada', string[]> = {
  ch_libro: ['id', 'titulo', 'subtitulo', 'autor', 'edicion', 'isbn', 'idioma', 'area', 'etiquetas', 'formato', 'paginas_total', 'pagina_actual', 'ronda', 'estado', 'paquete_id', 'tiene_portada', 'ultima_lectura', 'archivado', 'borrado', 'creado', 'actualizado'],
  ch_sesion: ['id', 'libro_id', 'ronda', 'desde', 'hasta', 'nota', 'creado', 'minutos'],
  ch_nota: ['id', 'libro_id', 'tipo', 'texto', 'pagina', 'borrado', 'creado', 'actualizado', 'verificada', 'resultado', 'evidencia', 'origen'],
  ch_coleccion: ['id', 'nombre', 'creado'],
  ch_coleccion_libro: ['coleccion_id', 'libro_id'],
  ch_paquete: ['id', 'version', 'origen', 'datos', 'actualizado'],
  ch_legado: ['id', 'origen', 'datos', 'creado'],
  ch_repaso: ['id', 'paquete_id', 'tarjeta_id', 'intervalo', 'facilidad', 'repeticiones', 'lapsos', 'vence', 'creado', 'actualizado'],
  ch_intento: ['id', 'paquete_id', 'tarjeta_id', 'resultado', 'creado'],
  ch_plan: ['id', 'paquete_id', 'paso_id', 'aviso_id', 'evento', 'creado'],
  ch_caso: ['id', 'libro_id', 'idea_id', 'ambito', 'titulo', 'problema', 'concepto', 'alternativas', 'hipotesis', 'accion', 'indicador', 'meta', 'resultado', 'evidencia',
    'decision', 'estado', 'entrevistas', 'aviso_id', 'verificada', 'borrado', 'creado', 'actualizado'],
  ch_portada: ['id', 'mime', 'datos', 'bytes', 'sha', 'actualizado'],
};
const CLAVE: Record<string, string[]> = { ch_coleccion_libro: ['coleccion_id', 'libro_id'] };

async function exportar(env: Env) {
  const datos: Record<string, unknown[]> = {};
  for (const t of [...TABLAS_RESPALDO, 'ch_portada'] as const) datos[t] = (await env.DB.prepare(`SELECT * FROM ${t}`).all()).results;
  const cuerpo = JSON.stringify(datos);
  const conteos = Object.fromEntries(Object.entries(datos).map(([k, v]) => [k, v.length]));
  return { formato: FORMATO_RESPALDO, exportado: iso(), aviso: 'Este archivo contiene tus notas privadas. Guárdalo en un lugar seguro.', conteos, sha256: await sha256(cuerpo), datos };
}

interface PlanRestauracion { nuevos: Record<string, number>; actualizados: Record<string, number>; iguales: Record<string, number>; stmts: D1PreparedStatement[] }
async function planRestaurar(env: Env, r: any): Promise<PlanRestauracion | string> {
  if (!r || r.formato !== FORMATO_RESPALDO || typeof r.datos !== 'object') return 'El archivo no es un respaldo de Chronos.';
  if ((await sha256(JSON.stringify(r.datos))) !== r.sha256) return 'La huella del respaldo no coincide: el archivo está alterado o incompleto.';
  const plan: PlanRestauracion = { nuevos: {}, actualizados: {}, iguales: {}, stmts: [] };
  for (const t of [...TABLAS_RESPALDO, 'ch_portada'] as const) {
    const filas = r.datos[t] ?? (TABLAS_NUEVAS.has(t) ? [] : undefined);
    if (!Array.isArray(filas)) return `Falta la tabla ${t} en el respaldo.`;
    const cols = COLUMNAS[t];
    const clave = CLAVE[t] ?? ['id'];
    plan.nuevos[t] = plan.actualizados[t] = plan.iguales[t] = 0;
    const actuales = (await env.DB.prepare(`SELECT * FROM ${t}`).all<Record<string, unknown>>()).results;
    const porClave = new Map(actuales.map((a) => [clave.map((c) => a[c]).join('|'), a]));
    for (const f of filas as Record<string, unknown>[]) {
      if (!f || clave.some((c) => typeof f[c] !== 'string')) return `Hay un registro sin identificador en ${t}.`;
      const valores = cols.map((c) => {
        const v = f[c] ?? null;
        return v === null || typeof v === 'string' || typeof v === 'number' ? v : JSON.stringify(v);
      });
      if (t === 'ch_portada' && !(typeof f.datos === 'string' && /^[A-Za-z0-9+/=]+$/.test(f.datos) && typeof f.mime === 'string' && /^image\/(jpeg|png|webp)$/.test(f.mime)))
        return 'Una portada del respaldo está dañada.';
      if (t === 'ch_libro' && !(typeof f.titulo === 'string' && typeof f.autor === 'string')) return 'Un libro del respaldo no tiene título o autor.';
      const k = clave.map((c) => f[c]).join('|');
      const a = porClave.get(k);
      if (a && cols.every((c, i) => (a[c] ?? null) === valores[i])) {
        plan.iguales[t]++;
        continue;
      }
      a ? plan.actualizados[t]++ : plan.nuevos[t]++;
      const ph = cols.map((_, i) => `?${i + 1}`).join(', ');
      const set = cols.filter((c) => !clave.includes(c)).map((c) => `${c} = excluded.${c}`).join(', ');
      plan.stmts.push(
        env.DB.prepare(`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${ph}) ON CONFLICT(${clave.join(', ')}) DO ${set ? `UPDATE SET ${set}` : 'NOTHING'}`).bind(...valores),
      );
    }
  }
  return plan;
}

// ── Rutas ────────────────────────────────────────────────────────────────────
export async function rutasChronos(request: Request, env: Env, path: string): Promise<Response | null> {
  if (path !== '/api/private/chronos' && !path.startsWith('/api/private/chronos/')) return null;
  if (request.method !== 'GET' && !sameOrigin(request)) return error(403, 'forbidden_origin', 'private', 'Origen no permitido.');
  const invalido = (m: string) => error(400, 'invalid', 'private', m);
  const ok = (d: Record<string, unknown>) => json({ ok: true, ...d }, { surface: 'private' });
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, any>;
  const ahora = iso();
  const url = new URL(request.url);

  // Estante y resumen: libros, colecciones, último leído, avance de la semana y estado de la sincronización.
  if (path === '/api/private/chronos' && request.method === 'GET') {
    const libros = await env.DB.prepare(
      `SELECT l.*, (SELECT COUNT(*) FROM ch_nota n WHERE n.libro_id = l.id AND n.borrado IS NULL) AS n_notas,
         COALESCE(json_extract(p.datos, '$.vista_rapida[0]'), json_extract(p.datos, '$.tesis')) AS idea_paquete,
         json_array_length(COALESCE(json_extract(p.datos, '$.ideas'), '[]')) AS n_ideas,
         (SELECT texto FROM ch_nota n WHERE n.libro_id = l.id AND n.borrado IS NULL AND n.tipo = 'idea' ORDER BY n.creado DESC LIMIT 1) AS idea_propia,
         (SELECT group_concat(coleccion_id) FROM ch_coleccion_libro c WHERE c.libro_id = l.id) AS colecciones
       FROM ch_libro l LEFT JOIN ch_paquete p ON p.id = l.paquete_id WHERE l.borrado IS NULL ORDER BY COALESCE(l.ultima_lectura, l.creado) DESC`,
    ).all<FilaLibro & { n_notas: number; idea_paquete: string | null; n_ideas: number; idea_propia: string | null; colecciones: string | null }>();
    const colecciones = await env.DB.prepare('SELECT id, nombre FROM ch_coleccion ORDER BY nombre').all();
    const hoy = fechaLimaDe(ahora);
    const desde = new Date(Date.parse(`${hoy}T00:00:00-05:00`) - 6 * 86_400_000).toISOString();
    const semana = await env.DB.prepare('SELECT ronda, desde, hasta, libro_id, minutos, creado FROM ch_sesion WHERE creado >= ?1').bind(desde).all<{ ronda: number; desde: number; hasta: number; libro_id: string; minutos: number | null; creado: string }>();
    const porLibro = new Map<string, { ronda: number; desde: number; hasta: number }[]>();
    for (const s of semana.results) porLibro.set(s.libro_id, [...(porLibro.get(s.libro_id) ?? []), s]);
    let paginasSemana = 0;
    for (const l of porLibro.values()) paginasSemana += paginasAvanzadas(l);
    const sync = await env.DB.prepare("SELECT valor FROM sistema_estado WHERE clave = 'chronos_sync'").first<{ valor: string }>();
    const notas = await env.DB.prepare('SELECT COUNT(*) AS n FROM ch_nota WHERE borrado IS NULL').first<{ n: number }>();
    return ok({
      libros: libros.results.map(({ idea_paquete, idea_propia, colecciones: cs, ...l }) => ({
        ...libroPublico(l), idea: idea_propia ?? idea_paquete ?? null, colecciones: cs ? cs.split(',') : [],
      })),
      colecciones: colecciones.results,
      semana: {
        desde: fechaLimaDe(desde), paginas: paginasSemana, sesiones: semana.results.length, dias: new Set(semana.results.map((s) => fechaLimaDe(s.creado))).size,
        minutos: semana.results.reduce((a, s) => a + (s.minutos ?? 0), 0),
      },
      metas: await leerMetas(env),
      notas: notas?.n ?? 0,
      repaso: await (async () => {
        const r = await estadoRepaso(env, ahora);
        return { pendientes: r.cola.length, vencidas: r.vencidas, nuevas_hoy: r.nuevas_hoy, en_repaso: r.en_repaso, total: r.total, medicion: r.medicion };
      })(),
      aplicacion: await medirAplicacion(env, ahora),
      ritmo: Object.fromEntries(
        await Promise.all(
          libros.results.filter((l) => l.estado === 'leyendo' && !l.archivado).map(async (l) => [l.id, await ritmoDe(env, l, hoy)] as const),
        ),
      ),
      sync: sync ? JSON.parse(sync.valor) : null,
      sync_configurado: !!env.GH_PRIVADO_TOKEN,
    });
  }

  if (path === '/api/private/chronos/sincronizar' && request.method === 'POST') return ok({ resultado: await sincronizarChronos(env) });

  // Alta manual. Si parece el mismo ejemplar, avisa antes de crear otro (salvo que confirmes).
  if (path === '/api/private/chronos/libro' && request.method === 'POST') {
    const b = await cuerpo();
    const cliente = idCliente(b.cliente_id);
    if (!cliente) return invalido('Falta el identificador del registro.');
    const id = `L-${cliente}`;
    const previo = await env.DB.prepare('SELECT * FROM ch_libro WHERE id = ?1').bind(id).first<FilaLibro>();
    if (previo) return ok({ libro: libroPublico(previo), repetido: true });
    const titulo = texto(b.titulo, 300);
    const autor = texto(b.autor, 300);
    if (!titulo || !autor) return invalido('Escribe el título y el autor.');
    const total = validarTotal(b.paginas_total);
    if (total === 'invalido') return invalido('El total de páginas debe ser un número entero positivo.');
    const isbnCrudo = texto(b.isbn, 20);
    const isbn = isbnCrudo ? limpiarIsbn(isbnCrudo) : null;
    if (isbnCrudo && !isbn) return invalido('El ISBN no es válido (10 o 13 dígitos).');
    const area = AREAS.includes(b.area) ? b.area : null;
    const formato = FORMATOS.includes(b.formato) ? b.formato : 'fisico';
    const etiquetas = Array.isArray(b.etiquetas) ? b.etiquetas.filter((x: unknown) => typeof x === 'string' && x.trim()).map((x: string) => x.trim().slice(0, 40)).slice(0, 12) : [];
    const edicion = texto(b.edicion, 200);
    if (!b.confirmar_duplicado) {
      const dup = await buscarDuplicado(env, { isbn, titulo, autor, edicion });
      if (dup) return json({ ok: false, error: 'duplicado', message: `Ya tienes «${dup.titulo}» de ${dup.autor}.`, existente: libroPublico(dup) }, { status: 409, surface: 'private' });
    }
    const stmts = [
      env.DB.prepare(
        `INSERT INTO ch_libro (id, titulo, subtitulo, autor, edicion, isbn, idioma, area, etiquetas, formato, paginas_total, estado, tiene_portada, creado, actualizado)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 'pendiente', ?12, ?13, ?13)`,
      ).bind(id, titulo, texto(b.subtitulo, 300), autor, edicion, isbn, texto(b.idioma, 40), area, JSON.stringify(etiquetas), formato, total, b.portada ? 1 : 0, ahora),
    ];
    if (typeof b.portada === 'string') {
      if (b.portada.length > 400_000 * 1.37) return invalido('La portada supera 400 KB.');
      const s = await portadaStmt(env, id, b.portada, ahora);
      if (!s) return invalido('La portada debe ser una imagen JPEG, PNG o WebP.');
      stmts.push(s);
    }
    await env.DB.batch(stmts);
    const l = await env.DB.prepare('SELECT * FROM ch_libro WHERE id = ?1').bind(id).first<FilaLibro>();
    return ok({ libro: libroPublico(l!) });
  }

  // Datos de un libro por ISBN (Open Library, gratis y sin clave). Solo sugiere: nada se guarda hasta que confirmes.
  if (path === '/api/private/chronos/isbn' && request.method === 'GET') {
    const isbn = limpiarIsbn(url.searchParams.get('isbn'));
    if (!isbn) return invalido('El ISBN no es válido (10 o 13 dígitos).');
    const base = env.OPENLIBRARY_API ?? 'https://openlibrary.org';
    const covers = env.OPENLIBRARY_COVERS ?? 'https://covers.openlibrary.org';
    const r = await fetch(`${base}/isbn/${isbn}.json`, { headers: { 'User-Agent': 'stark-os (uso personal)' }, redirect: 'follow' }).catch(() => null);
    if (!r) return error(502, 'servicio', 'private', 'Open Library no respondió.');
    if (r.status === 404) return error(404, 'not_found', 'private', 'Open Library no tiene ese ISBN. Puedes registrarlo a mano.');
    if (!r.ok) return error(502, 'servicio', 'private', 'Open Library no respondió.');
    const d = (await r.json()) as { title?: string; subtitle?: string; number_of_pages?: number; publishers?: string[]; publish_date?: string; authors?: { key: string }[]; languages?: { key: string }[]; edition_name?: string };
    const autores: string[] = [];
    for (const a of (d.authors ?? []).slice(0, 3)) {
      const ra = await fetch(`${base}${a.key}.json`, { headers: { 'User-Agent': 'stark-os (uso personal)' } }).catch(() => null);
      const nombre = ra?.ok ? ((await ra.json()) as { name?: string }).name : null;
      if (nombre) autores.push(nombre);
    }
    let portada: string | null = null;
    const rc = await fetch(`${covers}/b/isbn/${isbn}-L.jpg?default=false`).catch(() => null);
    if (rc?.ok) {
      const bytes = new Uint8Array(await rc.arrayBuffer());
      if (bytes.length > 1000 && bytes.length <= 400_000) portada = `data:image/jpeg;base64,${aBase64(bytes)}`;
    }
    return ok({
      sugerencia: {
        isbn, titulo: d.title ?? null, subtitulo: d.subtitle ?? null, autor: autores.join(' · ') || null, paginas_total: Number.isInteger(d.number_of_pages) ? d.number_of_pages : null,
        edicion: [d.edition_name, d.publishers?.[0], d.publish_date].filter(Boolean).join(' · ') || null, portada,
      },
      fuente: 'Open Library',
    });
  }

  // Portada (privada, cacheable en tu navegador).
  const mPort = /^\/api\/private\/chronos\/portada\/([^/]+)$/.exec(path);
  if (mPort && request.method === 'GET') {
    const p = await env.DB.prepare('SELECT mime, datos, sha FROM ch_portada WHERE id = ?1').bind(decodeURIComponent(mPort[1])).first<{ mime: string; datos: string; sha: string }>();
    if (!p) return error(404, 'not_found', 'private', 'Sin portada.');
    return new Response(deDataUri(`data:${p.mime};base64,${p.datos}`)!.bytes, {
      headers: { 'Content-Type': p.mime, 'Cache-Control': 'private, max-age=86400', ETag: `"${p.sha.slice(0, 16)}"`, 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie' },
    });
  }

  // Ficha: libro, paquete, notas, diario y colecciones.
  const mLibro = /^\/api\/private\/chronos\/libro\/([^/]+)$/.exec(path);
  if (mLibro && request.method === 'GET') {
    const id = idLibro(decodeURIComponent(mLibro[1]));
    const l = id ? await env.DB.prepare('SELECT * FROM ch_libro WHERE id = ?1').bind(id).first<FilaLibro>() : null;
    if (!l) return error(404, 'not_found', 'private', 'Ese libro no existe.');
    const paquete = l.paquete_id ? await env.DB.prepare('SELECT version, origen, datos FROM ch_paquete WHERE id = ?1').bind(l.paquete_id).first<{ version: string; origen: string; datos: string }>() : null;
    const notas = await env.DB.prepare(
      'SELECT id, tipo, texto, pagina, verificada, resultado, evidencia, origen, creado, actualizado FROM ch_nota WHERE libro_id = ?1 AND borrado IS NULL ORDER BY creado DESC',
    )
      .bind(l.id)
      .all();
    const sesiones = await env.DB.prepare('SELECT id, ronda, desde, hasta, nota, minutos, creado FROM ch_sesion WHERE libro_id = ?1 ORDER BY creado DESC').bind(l.id).all<{ ronda: number; desde: number; hasta: number }>();
    const cols = await env.DB.prepare('SELECT coleccion_id FROM ch_coleccion_libro WHERE libro_id = ?1').bind(l.id).all<{ coleccion_id: string }>();
    const plan = l.paquete_id
      ? (await env.DB.prepare('SELECT paso_id, aviso_id, evento FROM ch_plan WHERE paquete_id = ?1').bind(l.paquete_id).all<{ paso_id: string; aviso_id: string; evento: string | null }>()).results
      : [];
    const rep = l.paquete_id ? await estadoRepaso(env, ahora, l.id) : null;
    const parecidas = l.paquete_id ? ideasParecidas(await ideasDeTodos(env), l.id) : {};
    const casos = await env.DB.prepare('SELECT * FROM ch_caso WHERE libro_id = ?1 AND borrado IS NULL ORDER BY creado DESC').bind(l.id).all<FilaCaso>();
    return ok({
      casos: casos.results.map(casoPublico),
      parecidas,
      ritmo: l.estado === 'leyendo' ? await ritmoDe(env, l, fechaLimaDe(ahora)) : null,
      plan_enviado: plan,
      repaso: rep ? { pendientes: rep.cola.length, en_repaso: rep.en_repaso, total: rep.total } : null,
      libro: { ...libroPublico(l), colecciones: cols.results.map((c) => c.coleccion_id) },
      paquete: paquete ? { version: paquete.version, origen: paquete.origen, datos: JSON.parse(paquete.datos) } : null,
      notas: notas.results,
      sesiones: sesiones.results,
      paginas_leidas: paginasLeidas(sesiones.results),
    });
  }

  // Editar, archivar o borrar (con recuperación) un libro.
  if (mLibro && request.method === 'POST') {
    const id = idLibro(decodeURIComponent(mLibro[1]));
    const l = id ? await env.DB.prepare('SELECT * FROM ch_libro WHERE id = ?1').bind(id).first<FilaLibro>() : null;
    if (!l) return error(404, 'not_found', 'private', 'Ese libro no existe.');
    const b = await cuerpo();
    const campos: Record<string, unknown> = {};
    if ('titulo' in b) {
      const t = texto(b.titulo, 300);
      if (!t) return invalido('El título no puede quedar vacío.');
      campos.titulo = t;
    }
    if ('autor' in b) {
      const a = texto(b.autor, 300);
      if (!a) return invalido('El autor no puede quedar vacío.');
      campos.autor = a;
    }
    for (const [k, max] of [['subtitulo', 300], ['edicion', 200], ['idioma', 40]] as const) if (k in b) campos[k] = texto(b[k], max);
    if ('isbn' in b) {
      const i = b.isbn ? limpiarIsbn(String(b.isbn)) : null;
      if (b.isbn && !i) return invalido('El ISBN no es válido.');
      campos.isbn = i;
    }
    if ('area' in b) campos.area = AREAS.includes(b.area) ? b.area : null;
    if ('formato' in b) campos.formato = FORMATOS.includes(b.formato) ? b.formato : 'otro';
    if ('etiquetas' in b) campos.etiquetas = JSON.stringify(Array.isArray(b.etiquetas) ? b.etiquetas.filter((x: unknown) => typeof x === 'string' && x.trim()).map((x: string) => x.trim().slice(0, 40)).slice(0, 12) : []);
    if ('paginas_total' in b) {
      const t = validarTotal(b.paginas_total);
      if (t === 'invalido') return invalido('El total de páginas debe ser un número entero positivo.');
      if (t !== null && l.pagina_actual > t) return invalido(`Vas en la página ${l.pagina_actual}: el total no puede ser menor.`);
      campos.paginas_total = t;
      campos.estado = estadoPorPagina(l.pagina_actual, t, l.estado);
    }
    if ('estado' in b) {
      if (!ESTADOS.includes(b.estado)) return invalido('Estado no válido.');
      // Pausa y abandono los decides tú; volver de ellos recalcula según la página.
      campos.estado = b.estado === 'pausa' || b.estado === 'abandonado' ? b.estado : b.estado === 'terminado' ? 'terminado' : estadoPorPagina(l.pagina_actual, l.paginas_total, 'leyendo');
    }
    if ('archivar' in b) campos.archivado = b.archivar ? ahora : null;
    if ('borrar' in b) campos.borrado = b.borrar ? ahora : null;
    if (typeof b.portada === 'string') {
      const s = await portadaStmt(env, l.id, b.portada, ahora);
      if (!s) return invalido('La portada debe ser una imagen JPEG, PNG o WebP.');
      await s.run();
      campos.tiene_portada = 1;
    }
    const claves = Object.keys(campos);
    if (claves.length) {
      await env.DB.prepare(`UPDATE ch_libro SET ${claves.map((k, i) => `${k} = ?${i + 1}`).join(', ')}, actualizado = ?${claves.length + 1} WHERE id = ?${claves.length + 2}`)
        .bind(...claves.map((k) => campos[k] as string | number | null), ahora, l.id)
        .run();
    }
    if (Array.isArray(b.colecciones)) {
      const validas = (await env.DB.prepare('SELECT id FROM ch_coleccion').all<{ id: string }>()).results.map((c) => c.id);
      const elegidas = b.colecciones.filter((c: unknown) => typeof c === 'string' && validas.includes(c));
      await env.DB.batch([
        env.DB.prepare('DELETE FROM ch_coleccion_libro WHERE libro_id = ?1').bind(l.id),
        ...elegidas.map((c: string) => env.DB.prepare('INSERT OR IGNORE INTO ch_coleccion_libro (coleccion_id, libro_id) VALUES (?1, ?2)').bind(c, l.id)),
      ]);
    }
    const nuevo = await env.DB.prepare('SELECT * FROM ch_libro WHERE id = ?1').bind(l.id).first<FilaLibro>();
    return ok({ libro: libroPublico(nuevo!) });
  }

  // Registrar avance: la página donde vas. Cada registro es una sesión del diario; el mismo id no duplica.
  const mAvance = /^\/api\/private\/chronos\/libro\/([^/]+)\/avance$/.exec(path);
  if (mAvance && request.method === 'POST') {
    const id = idLibro(decodeURIComponent(mAvance[1]));
    const l = id ? await env.DB.prepare('SELECT * FROM ch_libro WHERE id = ?1').bind(id).first<FilaLibro>() : null;
    if (!l) return error(404, 'not_found', 'private', 'Ese libro no existe.');
    const b = await cuerpo();
    const cliente = idCliente(b.cliente_id);
    if (!cliente) return invalido('Falta el identificador del registro.');
    if (await env.DB.prepare('SELECT 1 FROM ch_sesion WHERE id = ?1').bind(cliente).first()) return ok({ repetido: true });
    let ronda = l.ronda;
    let desde = l.pagina_actual;
    let estado: EstadoLibro;
    let pagina: number;
    if (b.releer) {
      ronda = l.ronda + 1;
      desde = 0;
      pagina = 0;
      estado = 'leyendo';
    } else if (b.terminar) {
      pagina = l.paginas_total ?? l.pagina_actual;
      estado = 'terminado';
    } else {
      const p = validarPagina(b.pagina, l.paginas_total);
      if (p === null) return invalido(l.paginas_total ? `Escribe una página entera entre 0 y ${l.paginas_total}.` : 'Escribe una página entera desde 0.');
      pagina = p;
      // Registrar una página reanuda una lectura en pausa o abandonada.
      estado = estadoPorPagina(p, l.paginas_total, l.estado === 'pendiente' ? 'pendiente' : 'leyendo');
    }
    const nota = texto(b.nota, 1000);
    let minutos: number | null = null;
    if (b.minutos !== undefined && b.minutos !== null && b.minutos !== '') {
      minutos = Number(b.minutos);
      if (!(Number.isInteger(minutos) && minutos > 0 && minutos <= 600)) return invalido('Los minutos deben ser un entero entre 1 y 600.');
    }
    await env.DB.batch([
      env.DB.prepare('INSERT INTO ch_sesion (id, libro_id, ronda, desde, hasta, nota, minutos, creado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)').bind(cliente, l.id, ronda, desde, pagina, nota, minutos, ahora),
      env.DB.prepare('UPDATE ch_libro SET pagina_actual = ?1, ronda = ?2, estado = ?3, ultima_lectura = ?4, actualizado = ?4 WHERE id = ?5').bind(pagina, ronda, estado, ahora, l.id),
    ]);
    return ok({ pagina, estado, ronda });
  }

  // Notas: nota, idea, cita (con página), aplicación o pregunta. El texto se guarda tal cual y se muestra como texto.
  const mNotaLibro = /^\/api\/private\/chronos\/libro\/([^/]+)\/nota$/.exec(path);
  if (mNotaLibro && request.method === 'POST') {
    const id = idLibro(decodeURIComponent(mNotaLibro[1]));
    if (!id || !(await env.DB.prepare('SELECT 1 FROM ch_libro WHERE id = ?1').bind(id).first())) return error(404, 'not_found', 'private', 'Ese libro no existe.');
    const b = await cuerpo();
    const cliente = idCliente(b.cliente_id);
    if (!cliente) return invalido('Falta el identificador de la nota.');
    if (await env.DB.prepare('SELECT 1 FROM ch_nota WHERE id = ?1').bind(cliente).first()) return ok({ id: cliente, repetido: true });
    const tipo = TIPOS_NOTA.includes(b.tipo) ? b.tipo : null;
    const t = typeof b.texto === 'string' ? b.texto.trim() : '';
    if (!tipo) return invalido('Elige el tipo de nota.');
    if (!t || t.length > 4000) return invalido('La nota debe tener entre 1 y 4000 caracteres.');
    const pagina = texto(b.pagina, 40);
    if (tipo === 'cita' && !pagina) return invalido('Una cita necesita su página o ubicación.');
    await env.DB.prepare('INSERT INTO ch_nota (id, libro_id, tipo, texto, pagina, creado, actualizado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)').bind(cliente, id, tipo, t, pagina, ahora).run();
    return ok({ id: cliente });
  }
  const mNota = /^\/api\/private\/chronos\/nota\/([A-Za-z0-9_-]{8,64})$/.exec(path);
  if (mNota && request.method === 'POST') {
    const n = await env.DB.prepare('SELECT * FROM ch_nota WHERE id = ?1').bind(mNota[1]).first<{ tipo: string; texto: string; pagina: string | null }>();
    if (!n) return error(404, 'not_found', 'private', 'Esa nota no existe.');
    const b = await cuerpo();
    if ('borrar' in b) {
      await env.DB.prepare('UPDATE ch_nota SET borrado = ?1, actualizado = ?2 WHERE id = ?3').bind(b.borrar ? ahora : null, ahora, mNota[1]).run();
      return ok({ borrada: !!b.borrar });
    }
    // Aplicación verificada: solo para notas de aplicación y con resultado y evidencia escritos. Sin eso sigue «en prueba».
    if ('verificar' in b) {
      if (n.tipo !== 'aplicacion') return invalido('Solo una aplicación se puede marcar como verificada.');
      if (!b.verificar) {
        await env.DB.prepare('UPDATE ch_nota SET verificada = NULL, actualizado = ?1 WHERE id = ?2').bind(ahora, mNota[1]).run();
        return ok({ verificada: null });
      }
      const resultado = texto(b.verificar.resultado, 2000);
      const evidencia = texto(b.verificar.evidencia, 2000);
      if (!resultado || !evidencia) return invalido('Para marcarla como verificada escribe qué resultado tuvo y cuál es la evidencia.');
      await env.DB.prepare('UPDATE ch_nota SET verificada = ?1, resultado = ?2, evidencia = ?3, actualizado = ?1 WHERE id = ?4').bind(ahora, resultado, evidencia, mNota[1]).run();
      return ok({ verificada: ahora });
    }
    const tipo = 'tipo' in b ? (TIPOS_NOTA.includes(b.tipo) ? b.tipo : null) : n.tipo;
    const t = 'texto' in b ? (typeof b.texto === 'string' ? b.texto.trim() : '') : n.texto;
    const pagina = 'pagina' in b ? texto(b.pagina, 40) : n.pagina;
    if (!tipo) return invalido('Elige el tipo de nota.');
    if (!t || t.length > 4000) return invalido('La nota debe tener entre 1 y 4000 caracteres.');
    if (tipo === 'cita' && !pagina) return invalido('Una cita necesita su página o ubicación.');
    await env.DB.prepare('UPDATE ch_nota SET tipo = ?1, texto = ?2, pagina = ?3, actualizado = ?4 WHERE id = ?5').bind(tipo, t, pagina, ahora, mNota[1]).run();
    return ok({ id: mNota[1] });
  }

  // Subrayados de Kindle (u otro lote de notas). Los ids vienen del contenido: importar dos veces no duplica.
  const mLote = /^\/api\/private\/chronos\/libro\/([^/]+)\/notas-lote$/.exec(path);
  if (mLote && request.method === 'POST') {
    const id = idLibro(decodeURIComponent(mLote[1]));
    if (!id || !(await env.DB.prepare('SELECT 1 FROM ch_libro WHERE id = ?1').bind(id).first())) return error(404, 'not_found', 'private', 'Ese libro no existe.');
    const b = await cuerpo();
    if (!Array.isArray(b.notas) || !b.notas.length || b.notas.length > 2000) return invalido('Envía entre 1 y 2000 notas.');
    const origen = b.origen === 'kindle' ? 'kindle' : null;
    const filas: [string, string, string, string | null][] = [];
    for (const x of b.notas as any[]) {
      const cid = idCliente(x?.cliente_id);
      const tipo = x?.tipo === 'cita' || x?.tipo === 'nota' ? x.tipo : null;
      const t = typeof x?.texto === 'string' ? x.texto.trim() : '';
      const pagina = texto(x?.pagina, 40);
      if (!cid || !tipo || !t || t.length > 4000) return invalido('Hay una nota sin identificador, tipo o texto válido.');
      filas.push([cid, tipo, t, tipo === 'cita' ? (pagina ?? 'Sin ubicación') : pagina]);
    }
    const ya = new Set<string>();
    for (let i = 0; i < filas.length; i += 90) {
      const ids = filas.slice(i, i + 90).map((f) => f[0]);
      const r = await env.DB.prepare(`SELECT id FROM ch_nota WHERE id IN (${ids.map((_, j) => `?${j + 1}`).join(', ')})`).bind(...ids).all<{ id: string }>();
      for (const x of r.results) ya.add(x.id);
    }
    const nuevas = filas.filter((f) => !ya.has(f[0]));
    for (let i = 0; i < nuevas.length; i += 50)
      await env.DB.batch(
        nuevas.slice(i, i + 50).map(([cid, tipo, t, pagina]) =>
          env.DB.prepare('INSERT OR IGNORE INTO ch_nota (id, libro_id, tipo, texto, pagina, origen, creado, actualizado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)').bind(cid, id, tipo, t, pagina, origen, ahora),
        ),
      );
    return ok({ nuevas: nuevas.length, repetidas: filas.length - nuevas.length });
  }

  // JARVIS con el contexto de un libro (o de toda tu biblioteca si no indicas libro).
  if (path === '/api/private/chronos/jarvis' && request.method === 'POST') {
    const b = await cuerpo();
    const pregunta = typeof b.pregunta === 'string' ? b.pregunta.trim().slice(0, 1000) : '';
    if (pregunta.length < 3) return invalido('Escribe tu pregunta.');
    const libroId = b.libro ? idLibro(b.libro) : null;
    if (b.libro && !libroId) return invalido('Ese libro no existe.');
    const todos = await fragmentosBiblioteca(env, libroId);
    if (!todos.length) return ok({ respuesta: libroId ? 'Este libro todavía no tiene ficha ni notas para responder.' : 'Tu biblioteca todavía no tiene fichas ni notas.', motor: 'esencial', aviso: null, fuentes: [] });
    const elegidos = buscar(todos, pregunta, 10);
    if (libroId && !elegidos.some((x) => x.clave.endsWith('|tesis'))) {
      const t = todos.find((x) => x.clave.endsWith('|tesis'));
      if (t) elegidos.unshift({ ...t, parecido: 0 });
    }
    const usados = elegidos.length ? elegidos : todos.slice(0, 6).map((x) => ({ ...x, parecido: 0 }));
    let total = 0;
    const recortados = usados.filter((x) => (total += x.texto.length) <= 14_000);
    const fuentes = recortados.map((x, i) => ({ n: i + 1, etiqueta: x.extra.etiqueta, libro: x.extra.libro, libro_id: x.extra.libro_id }));
    const bloque = recortados.map((x, i) => `[${i + 1}] (${x.extra.libro} · ${x.extra.etiqueta}) ${x.texto}`).join('\n\n');
    const r = await llmChronos(env, [
      { role: 'system', content: INSTRUCCIONES_CHRONOS },
      { role: 'user', content: `Fragmentos:\n${bloque}\n\nPregunta: ${pregunta}` },
    ]);
    if (r.ok) return ok({ respuesta: r.texto, motor: 'workers-ai', aviso: null, fuentes });
    const aviso =
      r.motivo === 'cuota'
        ? 'Se agotó por hoy la cuota gratuita de IA de tu cuenta: te muestro lo más relacionado de tu biblioteca.'
        : r.motivo === 'sin_servicio'
          ? 'JARVIS no tiene motor de IA en este entorno: te muestro lo más relacionado de tu biblioteca.'
          : 'El motor de IA no respondió: te muestro lo más relacionado de tu biblioteca.';
    const respuesta = elegidos.length
      ? `Esto es lo más relacionado en tu biblioteca:\n${recortados.map((x, i) => `[${i + 1}] ${x.extra.libro} · ${x.extra.etiqueta}`).join('\n')}`
      : 'No encontré nada relacionado en tu biblioteca. Prueba con otras palabras.';
    return ok({ respuesta, motor: 'esencial', aviso, fuentes: elegidos.length ? fuentes : [] });
  }

  // Metas de lectura.
  if (path === '/api/private/chronos/metas' && request.method === 'POST') {
    const m = validarMetas(await cuerpo());
    if (typeof m === 'string') return invalido(m);
    await env.DB.prepare(
      `INSERT INTO sistema_estado (clave, valor, actualizado) VALUES ('chronos_metas', ?1, ?2) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado`,
    ).bind(JSON.stringify(m), ahora).run();
    return ok({ metas: m });
  }
  if (path === '/api/private/chronos/resumen-semanal' && request.method === 'GET') {
    const r = await resumenSemanal(env, ahora);
    return ok({ resumen: r, texto: textoResumen(r) });
  }

  // Mapa de conexiones: libros con ficha, sus conexiones declaradas y los pares con ideas parecidas.
  if (path === '/api/private/chronos/mapa' && request.method === 'GET') {
    const filas = await env.DB.prepare(
      `SELECT l.id, l.titulo, l.autor, l.area, l.tiene_portada, l.actualizado, l.estado, json_extract(p.datos, '$.conexiones') AS conexiones
       FROM ch_libro l JOIN ch_paquete p ON p.id = l.paquete_id WHERE l.borrado IS NULL AND l.archivado IS NULL ORDER BY l.titulo`,
    ).all<{ id: string; titulo: string; autor: string; area: string | null; tiene_portada: number; actualizado: string; estado: string; conexiones: string | null }>();
    const ids = new Set(filas.results.map((f) => f.id));
    const declaradas: { desde: string; hacia: string; relacion: string; porque: string }[] = [];
    for (const f of filas.results)
      for (const c of (JSON.parse(f.conexiones ?? '[]') ?? []) as { hacia_libro?: string; relacion: string; porque: string }[])
        if (c.hacia_libro && c.hacia_libro !== f.id && ids.has(c.hacia_libro)) declaradas.push({ desde: f.id, hacia: c.hacia_libro, relacion: c.relacion, porque: c.porque });
    const parecidos = librosParecidos(await ideasDeTodos(env)).filter((x) => ids.has(x.a) && ids.has(x.b));
    return ok({
      libros: filas.results.map(({ conexiones: _c, ...l }) => ({ ...l, tiene_portada: !!l.tiene_portada })),
      conexiones: declaradas,
      parecidos: parecidos.map((x) => ({ desde: x.a, hacia: x.b, parecido: x.parecido, ideas: x.ideas })),
    });
  }

  // Laboratorio de casos.
  if (path === '/api/private/chronos/casos' && request.method === 'GET') {
    const r = await env.DB.prepare(
      'SELECT c.*, l.titulo AS libro_titulo FROM ch_caso c JOIN ch_libro l ON l.id = c.libro_id WHERE c.borrado IS NULL ORDER BY c.actualizado DESC',
    ).all<FilaCaso & { libro_titulo: string }>();
    return ok({ casos: r.results.map(casoPublico) });
  }
  if (path === '/api/private/chronos/casos' && request.method === 'POST') {
    const b = await cuerpo();
    const cid = idCliente(b.cliente_id);
    if (!cid) return invalido('Falta el identificador del caso.');
    const previo = await env.DB.prepare('SELECT * FROM ch_caso WHERE id = ?1').bind(cid).first<FilaCaso>();
    if (previo) return ok({ caso: casoPublico(previo), repetido: true });
    const libroId = idLibro(b.libro_id);
    if (!libroId || !(await env.DB.prepare('SELECT 1 FROM ch_libro WHERE id = ?1').bind(libroId).first())) return invalido('Elige el libro del caso.');
    const titulo = texto(b.titulo, 200);
    if (!titulo) return invalido('Ponle un título al caso.');
    if (!(AMBITOS_CASO as readonly string[]).includes(b.ambito)) return invalido('El ámbito debe ser CAENE, personal o académico.');
    const v = CAMPOS_CASO.map((k) => (k === 'titulo' ? titulo : texto(b[k], 3000)));
    await env.DB.prepare(
      `INSERT INTO ch_caso (id, libro_id, idea_id, ambito, ${CAMPOS_CASO.join(', ')}, estado, entrevistas, creado, actualizado)
       VALUES (?1, ?2, ?3, ?4, ${CAMPOS_CASO.map((_, i) => `?${i + 5}`).join(', ')}, 'propuesta', '[]', ?16, ?16)`,
    ).bind(cid, libroId, texto(b.idea_id, 40), b.ambito, ...v, ahora).run();
    const c = await env.DB.prepare('SELECT * FROM ch_caso WHERE id = ?1').bind(cid).first<FilaCaso>();
    return ok({ caso: casoPublico(c!) });
  }
  const mCaso = /^\/api\/private\/chronos\/caso\/([A-Za-z0-9_-]{8,64})(\/arc)?$/.exec(path);
  if (mCaso && request.method === 'POST') {
    const c = await env.DB.prepare('SELECT * FROM ch_caso WHERE id = ?1').bind(mCaso[1]).first<FilaCaso>();
    if (!c) return error(404, 'not_found', 'private', 'Ese caso no existe.');
    const b = await cuerpo();
    if (mCaso[2]) {
      // Pendiente en ARC con la siguiente acción del caso.
      const hoy = fechaLimaDe(ahora);
      if (typeof b.fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.fecha) || b.fecha < hoy || b.fecha > sumarDiasFecha(hoy, 300)) return invalido('Elige una fecha desde hoy y en los próximos 300 días.');
      if (typeof b.hora !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.hora)) return invalido('Elige la hora del recordatorio.');
      const l = await env.DB.prepare('SELECT titulo, area FROM ch_libro WHERE id = ?1').bind(c.libro_id).first<{ titulo: string; area: string | null }>();
      const tema = c.ambito === 'personal' ? 'personal' : c.ambito === 'academico' ? 'estudios' : l?.area && ['corpcaene', 'caeneeducacion', 'ele'].includes(l.area) ? l.area : 'corpcaene';
      const que = c.estado === 'prueba' ? `Revisar el indicador: ${c.indicador ?? ''}` : `Siguiente paso: ${c.accion ?? c.hipotesis ?? 'definir la acción'}`;
      const datos = validarNuevo({
        origen: 'arc', tema, titulo: `Caso: ${c.titulo}`.slice(0, 200), detalle: `Chronos · ${l?.titulo ?? ''}\n${que}`.slice(0, 1000),
        evento: new Date(`${b.fecha}T${b.hora}:00-05:00`).toISOString(), previos: [],
      });
      if (typeof datos === 'string') return invalido(datos);
      const a = await crearAviso(env, datos);
      await env.DB.prepare('UPDATE ch_caso SET aviso_id = ?1, actualizado = ?2 WHERE id = ?3').bind(a.id, ahora, c.id).run();
      return ok({ aviso_id: a.id, evento: a.evento });
    }
    if ('borrar' in b) {
      await env.DB.prepare('UPDATE ch_caso SET borrado = ?1, actualizado = ?2 WHERE id = ?3').bind(b.borrar ? ahora : null, ahora, c.id).run();
      return ok({ borrado: !!b.borrar });
    }
    const nuevo: Record<string, unknown> = { ...c };
    for (const k of CAMPOS_CASO) if (k in b) nuevo[k] = k === 'titulo' ? texto(b[k], 200) : texto(b[k], 3000);
    if (!nuevo.titulo) return invalido('El caso necesita un título.');
    if ('ambito' in b) {
      if (!(AMBITOS_CASO as readonly string[]).includes(b.ambito)) return invalido('El ámbito debe ser CAENE, personal o académico.');
      nuevo.ambito = b.ambito;
    }
    if ('entrevistas' in b) {
      if (!Array.isArray(b.entrevistas) || b.entrevistas.length > 50) return invalido('Las entrevistas deben ser una lista (hasta 50).');
      const lista = [];
      for (const e of b.entrevistas as any[]) {
        const quien = texto(e?.quien, 120);
        if (!quien || typeof e?.id !== 'string') return invalido('Cada entrevista necesita a quién.');
        if (e.fecha && !(typeof e.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.fecha))) return invalido('La fecha de la entrevista no es válida.');
        lista.push({ id: e.id.slice(0, 40), quien, fecha: e.fecha || null, hecha: !!e.hecha, nota: texto(e.nota, 1000) });
      }
      nuevo.entrevistas = JSON.stringify(lista);
    }
    let verificada = c.verificada;
    if ('estado' in b) {
      const problema = validarEstadoCaso(nuevo, b.estado);
      if (problema) return invalido(problema);
      nuevo.estado = b.estado;
      verificada = b.estado === 'verificada' ? (c.verificada ?? ahora) : null;
    }
    await env.DB.prepare(
      `UPDATE ch_caso SET ${CAMPOS_CASO.map((k, i) => `${k} = ?${i + 1}`).join(', ')}, ambito = ?12, estado = ?13, entrevistas = ?14, verificada = ?15, actualizado = ?16 WHERE id = ?17`,
    ).bind(...CAMPOS_CASO.map((k) => (nuevo[k] as string | null) ?? null), nuevo.ambito as string, nuevo.estado as string, nuevo.entrevistas as string, verificada, ahora, c.id).run();
    const r = await env.DB.prepare('SELECT * FROM ch_caso WHERE id = ?1').bind(c.id).first<FilaCaso>();
    return ok({ caso: casoPublico(r!) });
  }

  // Colecciones.
  if (path === '/api/private/chronos/coleccion' && request.method === 'POST') {
    const b = await cuerpo();
    if (b.borrar && typeof b.id === 'string') {
      await env.DB.batch([env.DB.prepare('DELETE FROM ch_coleccion_libro WHERE coleccion_id = ?1').bind(b.id), env.DB.prepare('DELETE FROM ch_coleccion WHERE id = ?1').bind(b.id)]);
      return ok({ borrada: true });
    }
    const nombre = texto(b.nombre, 60);
    if (!nombre) return invalido('Ponle un nombre a la colección.');
    const id = typeof b.id === 'string' && /^C-[A-Za-z0-9_-]{6,64}$/.test(b.id) ? b.id : `C-${crypto.randomUUID()}`;
    await env.DB.prepare('INSERT INTO ch_coleccion (id, nombre, creado) VALUES (?1, ?2, ?3) ON CONFLICT(id) DO UPDATE SET nombre = excluded.nombre').bind(id, nombre, ahora).run();
    return ok({ id, nombre });
  }

  // Papelera: libros y notas borrados, para recuperarlos.
  if (path === '/api/private/chronos/papelera' && request.method === 'GET') {
    const libros = await env.DB.prepare('SELECT id, titulo, autor, borrado FROM ch_libro WHERE borrado IS NOT NULL ORDER BY borrado DESC').all();
    const notas = await env.DB.prepare('SELECT n.id, n.tipo, n.texto, n.borrado, l.titulo FROM ch_nota n JOIN ch_libro l ON l.id = n.libro_id WHERE n.borrado IS NOT NULL ORDER BY n.borrado DESC LIMIT 100').all();
    return ok({ libros: libros.results, notas: notas.results });
  }

  // Repaso espaciado: la cola de hoy (de todos tus libros o de uno) y la medición de recuerdo.
  if (path === '/api/private/chronos/repaso' && request.method === 'GET') {
    const libro = url.searchParams.get('libro');
    const tema = url.searchParams.get('tema')?.slice(0, 40) || undefined;
    return ok(await estadoRepaso(env, ahora, libro ? (idLibro(libro) ?? '-') : undefined, tema));
  }
  if (path === '/api/private/chronos/repaso' && request.method === 'POST') {
    const b = await cuerpo();
    const cid = idCliente(b.cliente_id);
    if (!cid) return invalido('Falta el identificador de la respuesta.');
    if (!RESULTADOS.includes(b.resultado)) return invalido('La respuesta debe ser sin_ayuda, con_duda o fallo.');
    if (typeof b.paquete_id !== 'string' || !PATRON_ID.test(b.paquete_id) || typeof b.tarjeta_id !== 'string' || !b.tarjeta_id) return invalido('Falta la tarjeta.');
    if (await env.DB.prepare('SELECT id FROM ch_intento WHERE id = ?1').bind(cid).first()) return ok({ repetido: true });
    const p = await env.DB.prepare("SELECT json_extract(datos, '$.tarjetas') AS t FROM ch_paquete WHERE id = ?1").bind(b.paquete_id).first<{ t: string | null }>();
    if (!p || !((JSON.parse(p.t ?? '[]') ?? []) as { id: string }[]).some((t) => t.id === b.tarjeta_id)) return error(404, 'not_found', 'private', 'Esa tarjeta ya no existe.');
    const id = `${b.paquete_id}|${b.tarjeta_id}`;
    const previo = await env.DB.prepare('SELECT * FROM ch_repaso WHERE id = ?1').bind(id).first<FilaRepaso>();
    const sig = siguienteRepaso(previo, b.resultado as Resultado);
    const vence = sumarDiasFecha(fechaLimaDe(ahora), sig.intervalo);
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO ch_repaso (id, paquete_id, tarjeta_id, intervalo, facilidad, repeticiones, lapsos, vence, creado, actualizado)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)
         ON CONFLICT(id) DO UPDATE SET intervalo = excluded.intervalo, facilidad = excluded.facilidad, repeticiones = excluded.repeticiones,
           lapsos = excluded.lapsos, vence = excluded.vence, actualizado = excluded.actualizado`,
      ).bind(id, b.paquete_id, b.tarjeta_id, sig.intervalo, sig.facilidad, sig.repeticiones, sig.lapsos, vence, ahora),
      env.DB.prepare('INSERT INTO ch_intento (id, paquete_id, tarjeta_id, resultado, creado) VALUES (?1, ?2, ?3, ?4, ?5)').bind(cid, b.paquete_id, b.tarjeta_id, b.resultado, ahora),
    ]);
    return ok({ vence, intervalo: sig.intervalo });
  }

  // Plan del libro → ARC. Cada paso se vuelve un pendiente con fecha; repetir el envío no duplica.
  const mPlan = /^\/api\/private\/chronos\/libro\/([^/]+)\/plan$/.exec(path);
  if (mPlan && request.method === 'POST') {
    const id = idLibro(decodeURIComponent(mPlan[1]));
    const l = id ? await env.DB.prepare('SELECT * FROM ch_libro WHERE id = ?1').bind(id).first<FilaLibro>() : null;
    if (!l || !l.paquete_id) return error(404, 'not_found', 'private', 'Ese libro no tiene ficha.');
    const fila = await env.DB.prepare("SELECT json_extract(datos, '$.plan') AS plan FROM ch_paquete WHERE id = ?1").bind(l.paquete_id).first<{ plan: string | null }>();
    const plan = fila?.plan ? (JSON.parse(fila.plan) as { pasos: PasoPlan[] }) : null;
    if (!plan?.pasos?.length) return invalido('Este libro no tiene plan.');
    const b = await cuerpo();
    const hoy = fechaLimaDe(ahora);
    if (typeof b.inicio !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.inicio) || Number.isNaN(Date.parse(b.inicio))) return invalido('Elige la fecha de inicio.');
    if (b.inicio < hoy || b.inicio > sumarDiasFecha(hoy, 300)) return invalido('El plan debe empezar hoy o en los próximos 300 días.');
    if (typeof b.hora !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.hora)) return invalido('Elige la hora del recordatorio.');
    const elegidos = Array.isArray(b.pasos) ? plan.pasos.filter((x) => (b.pasos as unknown[]).includes(x.id)) : [];
    if (!elegidos.length) return invalido('Elige al menos un paso.');
    const ya = new Set((await env.DB.prepare('SELECT paso_id FROM ch_plan WHERE paquete_id = ?1').bind(l.paquete_id).all<{ paso_id: string }>()).results.map((r) => r.paso_id));
    const creados: { paso_id: string; aviso_id: string; evento: string | null }[] = [];
    for (const x of elegidos) {
      if (ya.has(x.id)) continue;
      const evento = new Date(`${sumarDiasFecha(b.inicio, x.dia - 1)}T${b.hora}:00-05:00`).toISOString();
      const cabecera = `Chronos · ${l.titulo.slice(0, 120)} · día ${x.dia} del plan`;
      const datos = validarNuevo({ origen: 'arc', tema: l.area ?? 'personal', titulo: x.titulo, detalle: x.detalle ? `${cabecera}\n${x.detalle.slice(0, 1000 - cabecera.length - 1)}` : cabecera, evento, previos: [] });
      if (typeof datos === 'string') return invalido(`Paso «${x.titulo}»: ${datos}`);
      const a = await crearAviso(env, datos);
      await env.DB.prepare('INSERT INTO ch_plan (id, paquete_id, paso_id, aviso_id, evento, creado) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
        .bind(`${l.paquete_id}|${x.id}`, l.paquete_id, x.id, a.id, a.evento, ahora)
        .run();
      creados.push({ paso_id: x.id, aviso_id: a.id, evento: a.evento });
    }
    return ok({ creados: creados.length, ya_enviados: elegidos.length - creados.length, enviados: creados });
  }

  // Respaldo completo (incluye portadas y lo heredado de v1.5).
  if (path === '/api/private/chronos/respaldo' && request.method === 'GET') return ok({ respaldo: await exportar(env) });

  // Restaurar: primero vista previa; con «confirmar» se aplica en una sola transacción. Nunca borra lo que ya tienes.
  if (path === '/api/private/chronos/restaurar' && request.method === 'POST') {
    const b = await cuerpo();
    const plan = await planRestaurar(env, b.respaldo);
    if (typeof plan === 'string') return invalido(plan);
    if (b.confirmar && plan.stmts.length) await env.DB.batch(plan.stmts);
    return ok({ aplicado: !!b.confirmar, nuevos: plan.nuevos, actualizados: plan.actualizados, iguales: plan.iguales });
  }

  // Migración desde CHRONOS v1.5 (respaldo exportado, estado crudo o el estado del HTML).
  if (path === '/api/private/chronos/importar-v15' && request.method === 'POST') {
    const b = await cuerpo();
    const e = leerEstadoV15(b.estado);
    if (typeof e === 'string') return invalido(e);
    const m = convertirV15(e);
    const errores: string[] = [];
    const validos: Paquete[] = [];
    for (const p of m.paquetes) {
      const v = validarPaquete(p as unknown as Record<string, unknown>);
      if (typeof v === 'string') errores.push(`${p.libro.titulo}: ${v}`);
      else validos.push(v);
    }
    const previos = (await env.DB.prepare('SELECT id, origen FROM ch_paquete').all<{ id: string; origen: string }>()).results;
    const existentes = new Set(previos.map((r) => r.id));
    // Un libro que ya procesé a fondo (ficha del repositorio) no se pisa con la versión antigua de v1.5.
    const procesados = new Set(previos.filter((r) => r.origen !== 'v1.5').map((r) => r.id));
    const nuevos = validos.filter((p) => !existentes.has(p.id)).length;
    const huella = await sha256(JSON.stringify(e));
    const vista = {
      conteos: m.conteos, avisos: procesados.size && validos.some((p) => procesados.has(p.id)) ? [...m.avisos, `${validos.filter((p) => procesados.has(p.id)).length} libros ya tienen su ficha nueva: de v1.5 solo se guarda el historial, sin reemplazar la ficha.`] : m.avisos,
      errores, libros: validos.map((p) => ({ id: p.id, titulo: p.libro.titulo, autor: p.libro.autor, ideas: p.ideas?.length ?? 0, portada: !!p.portada, nuevo: !existentes.has(p.id), ficha_nueva: procesados.has(p.id) })),
      nuevos, ya_importados: validos.length - nuevos, huella,
    };
    if (!b.confirmar) return ok({ aplicado: false, ...vista });
    if (errores.length) return invalido('Hay libros que no pasaron la validación; corrige el archivo antes de importar.');
    const stmts: D1PreparedStatement[] = [];
    const enlazados = new Set<string>();
    for (const p of validos) if (!procesados.has(p.id)) stmts.push(...(await stmtsPaquete(env, p, 'v1.5', ahora, enlazados)));
    const { core: _core, ...resto } = e;
    stmts.push(
      env.DB.prepare('INSERT INTO ch_legado (id, origen, datos, creado) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(id) DO NOTHING').bind(
        `v15-${huella.slice(0, 24)}`, 'v1.5', JSON.stringify({ ...resto, conocimiento_original: e.core.knowledge.map(({ review, masteryState, id }: any) => ({ id, review, masteryState })) }), ahora,
      ),
    );
    await env.DB.batch(stmts);
    return ok({ aplicado: true, ...vista });
  }

  return null;
}
