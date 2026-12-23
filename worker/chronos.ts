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
import { IDIOMAS_TRADUCCION, leerWikcionario, type Idioma } from './chronos-consulta';
import { elegirResultado, ESTADOS_MENCION, normalizarTitulo, resultadoSimple, type DocOL } from './chronos-menciones';
import { COLORES, porcentajeLeido, validarCapitulo, validarIndice, validarResaltado, type Bloque, type Color } from './chronos-lector';
const CARPETA_TEXTOS = 'chronos/textos';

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
  porcentaje: number | null;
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
  await sincronizarTextos(env, api, repo, cab, r, momento).catch((e) => r.errores.push({ archivo: CARPETA_TEXTOS, motivo: e instanceof Error ? e.message : 'error' }));
  await env.DB.prepare(
    `INSERT INTO sistema_estado (clave, valor, actualizado) VALUES ('chronos_sync', ?1, ?2)
     ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado`,
  )
    .bind(JSON.stringify(r), momento)
    .run();
  return r;
}

// ── Texto completo desde el repositorio privado ─────────────────────────────
// Solo se lee el índice de cada libro (chronos/textos/<ID>/indice.json). Cada capítulo se trae de GitHub la primera vez
// que lo abres y queda guardado, así cada visita hace poco trabajo. Un EPUB que subiste desde la app tiene prioridad.
async function sincronizarTextos(env: Env, api: string, repo: string, cab: Record<string, string>, r: ResultadoSyncChronos, momento: string) {
  const res = await fetch(`${api}/repos/${repo}/contents/${CARPETA_TEXTOS}`, { headers: { ...cab, Accept: 'application/vnd.github+json' } });
  if (res.status === 404) return;
  if (!res.ok) throw new Error(`GitHub respondió ${res.status} al listar los textos.`);
  const dirs = ((await res.json()) as { name: string; path: string; sha: string; type: string }[]).filter((d) => d.type === 'dir' && /^CH-[A-Z0-9-]+$/.test(d.name));
  const previos = new Map((await env.DB.prepare("SELECT archivo, sha FROM ch_fuente WHERE archivo LIKE 'chronos/textos/%'").all<{ archivo: string; sha: string }>()).results.map((p) => [p.archivo, p.sha]));
  let hechos = 0;
  for (const d of dirs) {
    if (previos.get(d.path) === d.sha) continue;
    if (++hechos > 10) break; // el resto, en la próxima revisión
    r.revisados++;
    let resultado = 'ok';
    const raw = await fetch(`${api}/repos/${repo}/contents/${d.path}/indice.json`, { headers: { ...cab, Accept: 'application/vnd.github.raw' } });
    if (!raw.ok) resultado = `GitHub respondió ${raw.status}.`;
    else {
      const v = validarIndice(await raw.json().catch(() => null), d.path);
      if (typeof v === 'string') resultado = v;
      else if (v.libro !== d.name) resultado = 'El id del índice no coincide con su carpeta.';
      else {
        const actual = await env.DB.prepare('SELECT origen FROM ch_texto_info WHERE libro_id = ?1').bind(v.libro).first<{ origen: string }>();
        if (actual?.origen !== 'epub') {
          const total = v.capitulos.reduce((a, c) => a + c.caracteres, 0);
          await env.DB.batch([
            env.DB.prepare('DELETE FROM ch_texto WHERE libro_id = ?1').bind(v.libro),
            ...v.capitulos.map((c) =>
              env.DB.prepare('INSERT INTO ch_texto (libro_id, n, titulo, bloques, caracteres, fuente, sha) VALUES (?1, ?2, ?3, NULL, ?4, ?5, ?6)').bind(v.libro, c.n, c.titulo.trim().slice(0, 300), c.caracteres, `${d.path}/${c.archivo}`, d.sha),
            ),
            env.DB.prepare(
              `INSERT INTO ch_texto_info (libro_id, origen, carga, capitulos, recibidos, caracteres, archivo, completo, creado) VALUES (?1, 'repo', ?2, ?3, ?3, ?4, ?5, ?6, ?6)
               ON CONFLICT(libro_id) DO UPDATE SET origen = 'repo', carga = excluded.carga, capitulos = excluded.capitulos, recibidos = excluded.recibidos, caracteres = excluded.caracteres, archivo = excluded.archivo, completo = excluded.completo`,
            ).bind(v.libro, d.sha, v.capitulos.length, total, v.archivo ?? null, momento),
          ]);
          r.cargados.push(`${v.libro} (texto)`);
        }
      }
    }
    if (resultado !== 'ok') r.errores.push({ archivo: d.path, motivo: resultado });
    await env.DB.prepare(
      `INSERT INTO ch_fuente (archivo, sha, paquete_id, version, resultado, actualizado) VALUES (?1, ?2, ?3, 'texto', ?4, ?5)
       ON CONFLICT(archivo) DO UPDATE SET sha = excluded.sha, resultado = excluded.resultado, actualizado = excluded.actualizado`,
    ).bind(d.path, resultado === 'ok' ? d.sha : `error:${d.sha}`, d.name, resultado, momento).run();
  }
}

/** Dónde está el texto de un libro: el propio (subido desde la app) o el de su ficha en el repositorio. */
async function claveTexto(env: Env, l: { id: string; paquete_id: string | null }): Promise<string | null> {
  for (const k of [l.id, l.paquete_id]) if (k && (await env.DB.prepare('SELECT 1 FROM ch_texto_info WHERE libro_id = ?1').bind(k).first())) return k;
  return null;
}

/** Bloques de un capítulo; si viene del repositorio y aún no se guardó, se trae de GitHub una sola vez. */
async function bloquesDe(env: Env, clave: string, n: number): Promise<{ titulo: string; bloques: Bloque[] } | null | string> {
  const c = await env.DB.prepare('SELECT titulo, bloques, fuente FROM ch_texto WHERE libro_id = ?1 AND n = ?2').bind(clave, n).first<{ titulo: string; bloques: string | null; fuente: string | null }>();
  if (!c) return null;
  if (c.bloques) return { titulo: c.titulo, bloques: JSON.parse(c.bloques) as Bloque[] };
  if (!c.fuente || !env.GH_PRIVADO_TOKEN) return 'Este capítulo aún no se puede traer del repositorio.';
  const api = env.GITHUB_API ?? 'https://api.github.com';
  const repo = env.CLASES_REPO ?? 'roberthmatosescobar/stark-os-privado';
  const raw = await fetch(`${api}/repos/${repo}/contents/${c.fuente.split('/').map(encodeURIComponent).join('/')}`, {
    headers: { Authorization: `Bearer ${env.GH_PRIVADO_TOKEN}`, 'User-Agent': 'stark-os', 'X-GitHub-Api-Version': '2022-11-28', Accept: 'application/vnd.github.raw' },
  });
  if (!raw.ok) return `GitHub respondió ${raw.status} al traer el capítulo.`;
  const v = validarCapitulo(await raw.json().catch(() => null));
  if (typeof v === 'string') return v;
  await env.DB.prepare('UPDATE ch_texto SET bloques = ?1, caracteres = ?2 WHERE libro_id = ?3 AND n = ?4').bind(JSON.stringify(v.bloques), v.caracteres, clave, n).run();
  return { titulo: c.titulo, bloques: v.bloques };
}

interface FilaResaltado { id: string; libro_id: string; n: number; b: number; ini: number; b2: number; fin: number; texto: string; color: Color; nota: string | null; borrado: string | null; creado: string; actualizado: string }
const resaltadoPublico = ({ libro_id: _l, borrado: _b, ...r }: FilaResaltado) => r;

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
  const ses = await env.DB.prepare('SELECT ronda, desde, hasta, pct_desde, pct_hasta FROM ch_sesion WHERE libro_id = ?1 AND creado >= ?2')
    .bind(l.id, desdeLima(hoy, VENTANA_RITMO - 1))
    .all<{ ronda: number; desde: number; hasta: number; pct_desde: number | null; pct_hasta: number | null }>();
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
const TABLAS_RESPALDO = ['ch_libro', 'ch_sesion', 'ch_nota', 'ch_coleccion', 'ch_coleccion_libro', 'ch_paquete', 'ch_legado', 'ch_repaso', 'ch_intento', 'ch_plan', 'ch_caso', 'ch_resaltado', 'ch_lectura', 'ch_mencion', 'ch_mencion_busqueda', 'ch_marcador'] as const;
/** Tablas que no existían en los respaldos de 0.28: si faltan, se restauran vacías. */
const TABLAS_NUEVAS = new Set<string>(['ch_repaso', 'ch_intento', 'ch_plan', 'ch_caso', 'ch_resaltado', 'ch_lectura', 'ch_mencion', 'ch_mencion_busqueda', 'ch_marcador']);
const COLUMNAS: Record<(typeof TABLAS_RESPALDO)[number] | 'ch_portada', string[]> = {
  ch_libro: ['id', 'titulo', 'subtitulo', 'autor', 'edicion', 'isbn', 'idioma', 'area', 'etiquetas', 'formato', 'paginas_total', 'pagina_actual', 'ronda', 'estado', 'paquete_id', 'tiene_portada', 'ultima_lectura', 'archivado', 'borrado', 'creado', 'actualizado', 'porcentaje'],
  ch_sesion: ['id', 'libro_id', 'ronda', 'desde', 'hasta', 'nota', 'creado', 'minutos', 'pct_desde', 'pct_hasta'],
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
  ch_resaltado: ['id', 'libro_id', 'n', 'b', 'ini', 'b2', 'fin', 'texto', 'color', 'nota', 'borrado', 'creado', 'actualizado'],
  ch_lectura: ['libro_id', 'n', 'b', 'porcentaje', 'actualizado'],
  ch_mencion: ['id', 'libro_id', 'clave', 'titulo', 'autor', 'anio', 'titulo_ol', 'editorial', 'isbn', 'enlace', 'olid', 'n', 'b', 'donde', 'fragmento', 'veces', 'origen', 'estado', 'verificado', 'creado', 'actualizado'],
  ch_mencion_busqueda: ['libro_id', 'fecha', 'candidatos', 'verificados'],
  ch_marcador: ['id', 'libro_id', 'n', 'b', 'texto', 'creado'],
  ch_portada: ['id', 'mime', 'datos', 'bytes', 'sha', 'actualizado'],
};
const CLAVE: Record<string, string[]> = { ch_coleccion_libro: ['coleccion_id', 'libro_id'], ch_lectura: ['libro_id'], ch_mencion_busqueda: ['libro_id'] };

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

  // ── Ficha de consulta del lector: diccionario, Wikipedia y traducción ──────
  if (path === '/api/private/chronos/consulta' && request.method === 'GET') {
    const q = texto(url.searchParams.get('q'), 120);
    const tipo = url.searchParams.get('tipo');
    if (!q) return invalido('Falta la palabra.');
    const cab = { 'User-Agent': 'stark-os/1.0 (uso personal; lector de Chronos)', Accept: 'application/json' };
    if (tipo === 'diccionario') {
      const api = env.WIKCIONARIO_API ?? 'https://es.wiktionary.org/w/api.php';
      const traer = async (palabra: string) => {
        const u = `${api}?action=parse&format=json&formatversion=2&prop=wikitext&redirects=1&page=${encodeURIComponent(palabra)}`;
        const r = await fetch(u, { headers: cab }).catch(() => null);
        if (!r?.ok) return null;
        const d = (await r.json().catch(() => null)) as { parse?: { title?: string; wikitext?: string } } | null;
        return d?.parse?.wikitext ? { titulo: d.parse.title ?? palabra, wiki: d.parse.wikitext } : null;
      };
      const palabra = q.trim().split(/\s+/)[0].replace(/[^\p{L}\p{N}-]/gu, '');
      let pag = (await traer(palabra)) ?? (palabra !== palabra.toLowerCase() ? await traer(palabra.toLowerCase()) : null);
      let def = pag ? leerWikcionario(pag.titulo, pag.wiki) : null;
      let forma: string | null = null;
      if (def?.lema) {
        const otra = await traer(def.lema);
        const d2 = otra ? leerWikcionario(otra.titulo, otra.wiki) : null;
        if (d2?.entradas.length) {
          forma = def.palabra;
          def = d2;
          pag = otra;
        }
      }
      if (!def) return ok({ diccionario: null, fuente: 'Wikcionario' });
      return ok({ diccionario: { ...def, forma }, fuente: 'Wikcionario', enlace: `https://es.wiktionary.org/wiki/${encodeURIComponent(pag!.titulo)}` });
    }
    if (tipo === 'wikipedia') {
      const api = env.WIKIPEDIA_API ?? 'https://es.wikipedia.org/api/rest_v1';
      const r = await fetch(`${api}/page/summary/${encodeURIComponent(q.trim().replace(/\s+/g, '_'))}?redirect=true`, { headers: cab }).catch(() => null);
      if (!r || r.status === 404) return ok({ wikipedia: null, fuente: 'Wikipedia' });
      if (!r.ok) return error(502, 'servicio', 'private', 'Wikipedia no respondió.');
      const d = (await r.json().catch(() => null)) as { type?: string; title?: string; extract?: string; content_urls?: { mobile?: { page?: string } } } | null;
      if (!d?.extract) return ok({ wikipedia: null, fuente: 'Wikipedia' });
      const enlace = d.content_urls?.mobile?.page;
      return ok({
        wikipedia: { titulo: d.title ?? q, resumen: d.extract.slice(0, 1200), desambiguacion: d.type === 'disambiguation', enlace: enlace && /^https:\/\/es\.m\.wikipedia\.org\//.test(enlace) ? enlace : null },
        fuente: 'Wikipedia',
      });
    }
    return invalido('Tipo de consulta no válido.');
  }
  if (path === '/api/private/chronos/traducir' && request.method === 'POST') {
    const b = await cuerpo();
    const t = texto(b.texto, 1500);
    const a = (Object.keys(IDIOMAS_TRADUCCION) as Idioma[]).includes(b.a) ? (b.a as Idioma) : 'en';
    const de = (Object.keys(IDIOMAS_TRADUCCION) as Idioma[]).includes(b.de) ? (b.de as Idioma) : 'es';
    if (!t) return invalido('Falta el texto.');
    if (!env.AI) return error(503, 'servicio', 'private', 'La traducción no está disponible ahora.');
    try {
      const r = (await env.AI.run('@cf/meta/m2m100-1.2b' as Parameters<Ai['run']>[0], { text: t, source_lang: de, target_lang: a } as never)) as { translated_text?: string };
      if (!r?.translated_text) throw new Error('sin texto');
      return ok({ traduccion: r.translated_text, a, fuente: 'Traducción automática (Workers AI · m2m100)' });
    } catch {
      return error(502, 'servicio', 'private', 'No pude traducir ahora. Intenta de nuevo.');
    }
  }

  // ── Libros que menciona cada libro (0.33) ───────────────────────────────────
  const olBase = env.OPENLIBRARY_API ?? 'https://openlibrary.org';
  const buscarOL = async (titulo: string, autor: string | null, limite = 5): Promise<DocOL[] | null> => {
    const q = new URLSearchParams({ title: titulo, limit: String(limite), fields: 'key,title,subtitle,author_name,first_publish_year,publisher,isbn,editions,editions.title,editions.publisher,editions.isbn' });
    if (autor) q.set('author', autor);
    const r = await fetch(`${olBase}/search.json?${q}`, { headers: { 'User-Agent': 'stark-os (uso personal)' } }).catch(() => null);
    if (!r?.ok) return null;
    return (((await r.json().catch(() => null)) as { docs?: DocOL[] } | null)?.docs ?? []) as DocOL[];
  };
  if (path === '/api/private/chronos/obras' && request.method === 'GET') {
    const q = texto(url.searchParams.get('q'), 200);
    if (!q || q.length < 2) return invalido('Escribe al menos dos letras del título.');
    const docs = await buscarOL(q, texto(url.searchParams.get('autor'), 200), 8);
    if (!docs) return error(502, 'servicio', 'private', 'Open Library no respondió. Intenta de nuevo.');
    return ok({ resultados: docs.map(resultadoSimple).filter(Boolean), fuente: 'Open Library' });
  }
  const mMen = /^\/api\/private\/chronos\/libro\/([^/]+)\/(menciones|menciones\/verificar|mencion)$/.exec(path);
  if (mMen) {
    const id = idLibro(decodeURIComponent(mMen[1]));
    const l = id ? await env.DB.prepare('SELECT id, titulo FROM ch_libro WHERE id = ?1').bind(id).first<{ id: string; titulo: string }>() : null;
    if (!l) return error(404, 'not_found', 'private', 'Ese libro no existe.');
    if (mMen[2] === 'menciones' && request.method === 'GET') {
      const rs = await env.DB.prepare('SELECT * FROM ch_mencion WHERE libro_id = ?1 ORDER BY COALESCE(n, 99999), COALESCE(b, 0), creado').bind(l.id).all<Record<string, unknown>>();
      const bq = await env.DB.prepare('SELECT fecha, candidatos, verificados FROM ch_mencion_busqueda WHERE libro_id = ?1').bind(l.id).first();
      return ok({ menciones: rs.results.map(({ libro_id: _l, clave: _c, ...m }) => ({ ...m, verificado: !!m.verificado })), busqueda: bq ?? null });
    }
    // Verificar en Open Library los candidatos que encontró la búsqueda en el texto (hasta 12 por llamada).
    if (mMen[2] === 'menciones/verificar' && request.method === 'POST') {
      const b = await cuerpo();
      const lista = Array.isArray(b.candidatos) ? (b.candidatos as Record<string, unknown>[]).slice(0, 12) : [];
      const nuevas: string[] = [];
      let verificados = 0;
      for (const c of lista) {
        const titulo = texto(c.titulo, 300);
        if (!titulo) continue;
        const clave = normalizarTitulo(titulo);
        if (!clave || (await env.DB.prepare('SELECT 1 FROM ch_mencion WHERE libro_id = ?1 AND clave = ?2').bind(l.id, clave).first())) continue;
        const autor = texto(c.autor, 200);
        const puntos = Number.isInteger(c.puntos) ? (c.puntos as number) : 0;
        const docs = await buscarOL(titulo, autor);
        const dato = docs ? elegirResultado(titulo, autor, docs) : null;
        if (!dato && puntos < 3) continue; // pista débil y sin coincidencia: no se guarda
        if (dato) verificados++;
        const nid = crypto.randomUUID();
        await env.DB.prepare(
          `INSERT INTO ch_mencion (id, libro_id, clave, titulo, autor, anio, titulo_ol, editorial, isbn, enlace, olid, n, b, donde, fragmento, veces, origen, estado, verificado, creado, actualizado)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, 'auto', 'pendiente', ?17, ?18, ?18)`,
        )
          .bind(nid, l.id, clave, titulo, dato?.autor ?? autor, dato?.anio ?? null, dato?.titulo_ol ?? null, dato?.editorial ?? null, dato?.isbn ?? null, dato?.enlace ?? null, dato?.olid ?? null,
            Number.isInteger(c.n) ? c.n : null, Number.isInteger(c.b) ? c.b : null, texto(c.donde, 120), texto(c.fragmento, 300), Number.isInteger(c.veces) ? Math.min(c.veces as number, 9999) : 1, dato ? 1 : 0, ahora)
          .run();
        nuevas.push(nid);
      }
      if (b.fin) {
        const tot = Number.isInteger(b.total) ? b.total : 0;
        const ver = (await env.DB.prepare("SELECT COUNT(*) AS n FROM ch_mencion WHERE libro_id = ?1 AND origen = 'auto' AND verificado = 1").bind(l.id).first<{ n: number }>())!.n;
        await env.DB.prepare('INSERT INTO ch_mencion_busqueda (libro_id, fecha, candidatos, verificados) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(libro_id) DO UPDATE SET fecha = excluded.fecha, candidatos = excluded.candidatos, verificados = excluded.verificados')
          .bind(l.id, ahora, tot, ver).run();
      }
      return ok({ nuevas: nuevas.length, verificados });
    }
    // Agregar a mano (desde el lector o la ficha): con los datos de un resultado de Open Library o sin datos.
    if (mMen[2] === 'mencion' && request.method === 'POST') {
      const b = await cuerpo();
      const cliente = idCliente(b.cliente_id);
      if (!cliente) return invalido('Falta el identificador.');
      if (await env.DB.prepare('SELECT 1 FROM ch_mencion WHERE id = ?1').bind(cliente).first()) return ok({ repetido: true });
      const titulo = texto(b.titulo, 300);
      if (!titulo) return invalido('Escribe el título del libro.');
      const clave = normalizarTitulo(titulo);
      const enlace = typeof b.enlace === 'string' && /^https:\/\/openlibrary\.org\/works\/OL\d+W$/.test(b.enlace) ? b.enlace : null;
      const anio = Number.isInteger(b.anio) && b.anio > -3000 && b.anio < 2100 ? b.anio : null;
      const previo = await env.DB.prepare('SELECT id FROM ch_mencion WHERE libro_id = ?1 AND clave = ?2').bind(l.id, clave).first<{ id: string }>();
      if (previo) {
        await env.DB.prepare(
          "UPDATE ch_mencion SET estado = 'confirmado', autor = COALESCE(?1, autor), anio = COALESCE(?2, anio), titulo_ol = COALESCE(?3, titulo_ol), editorial = COALESCE(?4, editorial), isbn = COALESCE(?5, isbn), enlace = COALESCE(?6, enlace), olid = COALESCE(?7, olid), verificado = MAX(verificado, ?8), actualizado = ?9 WHERE id = ?10",
        ).bind(texto(b.autor, 200), anio, texto(b.titulo_ol, 300), texto(b.editorial, 200), texto(b.isbn, 20), enlace, enlace ? enlace.replace('https://openlibrary.org', '') : null, enlace ? 1 : 0, ahora, previo.id).run();
        return ok({ id: previo.id, unida: true });
      }
      await env.DB.prepare(
        `INSERT INTO ch_mencion (id, libro_id, clave, titulo, autor, anio, titulo_ol, editorial, isbn, enlace, olid, n, b, donde, fragmento, veces, origen, estado, verificado, creado, actualizado)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, 1, 'manual', 'confirmado', ?16, ?17, ?17)`,
      )
        .bind(cliente, l.id, clave, titulo, texto(b.autor, 200), anio, texto(b.titulo_ol, 300), texto(b.editorial, 200), texto(b.isbn, 20), enlace, enlace ? enlace.replace('https://openlibrary.org', '') : null,
          Number.isInteger(b.n) ? b.n : null, Number.isInteger(b.b) ? b.b : null, texto(b.donde, 120), texto(b.fragmento, 300), enlace ? 1 : 0, ahora)
        .run();
      return ok({ id: cliente });
    }
    return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
  }
  const mMen1 = /^\/api\/private\/chronos\/mencion\/([A-Za-z0-9_-]{8,64})$/.exec(path);
  if (mMen1 && request.method === 'POST') {
    const m = await env.DB.prepare('SELECT id FROM ch_mencion WHERE id = ?1').bind(mMen1[1]).first<{ id: string }>();
    if (!m) return error(404, 'not_found', 'private', 'Esa mención no existe.');
    const b = await cuerpo();
    if (b.borrar) {
      await env.DB.prepare('DELETE FROM ch_mencion WHERE id = ?1').bind(m.id).run();
      return ok({ borrado: true });
    }
    if (!ESTADOS_MENCION.includes(b.estado)) return invalido('Estado no válido.');
    await env.DB.prepare('UPDATE ch_mencion SET estado = ?1, actualizado = ?2 WHERE id = ?3').bind(b.estado, ahora, m.id).run();
    return ok({ estado: b.estado });
  }
  if (path.startsWith('/api/private/chronos/libro/') && path.endsWith('/menciones/confirmar-verificadas') && request.method === 'POST') {
    const id = idLibro(decodeURIComponent(path.split('/')[5]));
    if (!id) return error(404, 'not_found', 'private', 'Ese libro no existe.');
    const r = await env.DB.prepare("UPDATE ch_mencion SET estado = 'confirmado', actualizado = ?1 WHERE libro_id = ?2 AND estado = 'pendiente' AND verificado = 1").bind(ahora, id).run();
    return ok({ confirmadas: r.meta.changes ?? 0 });
  }

  // ── Lector: texto completo, posición y resaltados ─────────────────────────
  const mLec = /^\/api\/private\/chronos\/libro\/([^/]+)\/(texto|texto\/borrar|posicion|resaltado|marcador)$/.exec(path) ?? /^\/api\/private\/chronos\/libro\/([^/]+)\/(texto)\/(\d{1,4})$/.exec(path);
  if (mLec) {
    const id = idLibro(decodeURIComponent(mLec[1]));
    const l = id ? await env.DB.prepare('SELECT id, titulo, autor, paquete_id, paginas_total FROM ch_libro WHERE id = ?1').bind(id).first<{ id: string; titulo: string; autor: string; paquete_id: string | null; paginas_total: number | null }>() : null;
    if (!l) return error(404, 'not_found', 'private', 'Ese libro no existe.');
    const que = mLec[2];
    const clave = await claveTexto(env, l);

    if (que === 'texto' && mLec[3] !== undefined && request.method === 'GET') {
      if (!clave) return error(404, 'not_found', 'private', 'Este libro aún no tiene texto.');
      const c = await bloquesDe(env, clave, Number(mLec[3]));
      if (c === null) return error(404, 'not_found', 'private', 'Ese capítulo no existe.');
      if (typeof c === 'string') return error(502, 'upstream', 'private', c);
      return ok({ n: Number(mLec[3]), ...c });
    }
    if (que === 'texto' && request.method === 'GET') {
      const info = clave ? await env.DB.prepare('SELECT * FROM ch_texto_info WHERE libro_id = ?1').bind(clave).first<{ origen: string; capitulos: number; recibidos: number; caracteres: number; archivo: string | null; completo: string | null }>() : null;
      const indice = clave ? (await env.DB.prepare('SELECT n, titulo, caracteres FROM ch_texto WHERE libro_id = ?1 ORDER BY n').bind(clave).all<{ n: number; titulo: string; caracteres: number }>()).results : [];
      const posicion = await env.DB.prepare('SELECT n, b, porcentaje, actualizado FROM ch_lectura WHERE libro_id = ?1').bind(l.id).first();
      const rs = await env.DB.prepare('SELECT * FROM ch_resaltado WHERE libro_id = ?1 AND borrado IS NULL ORDER BY n, b, ini').bind(l.id).all<FilaResaltado>();
      const marcadores = (await env.DB.prepare('SELECT id, n, b, texto, creado FROM ch_marcador WHERE libro_id = ?1 ORDER BY n, b').bind(l.id).all()).results;
      return ok({
        marcadores,
        info: info ? { origen: info.origen, capitulos: info.capitulos, recibidos: info.recibidos, caracteres: info.caracteres, archivo: info.archivo, completo: info.completo } : null,
        indice, posicion: posicion ?? null, resaltados: rs.results.map(resaltadoPublico), paginas_total: l.paginas_total, titulo: l.titulo, autor: l.autor,
      });
    }
    // Subir el texto desde un EPUB convertido en el navegador: un capítulo por llamada, en orden. n = 0 reemplaza el anterior.
    if (que === 'texto' && request.method === 'POST') {
      const b = await cuerpo();
      const carga = idCliente(b.carga);
      const total = Number(b.total), n = Number(b.n);
      if (!carga) return invalido('Falta el identificador de la carga.');
      if (!Number.isInteger(total) || total < 1 || total > 600 || !Number.isInteger(n) || n < 0 || n >= total) return invalido('El número de capítulos no es válido.');
      const cap = validarCapitulo(b);
      if (typeof cap === 'string') return invalido(cap);
      if (n === 0) {
        await env.DB.batch([
          env.DB.prepare('DELETE FROM ch_texto WHERE libro_id = ?1').bind(l.id),
          env.DB.prepare(
            `INSERT INTO ch_texto_info (libro_id, origen, carga, capitulos, recibidos, caracteres, archivo, completo, creado) VALUES (?1, 'epub', ?2, ?3, 0, 0, ?4, NULL, ?5)
             ON CONFLICT(libro_id) DO UPDATE SET origen = 'epub', carga = excluded.carga, capitulos = excluded.capitulos, recibidos = 0, caracteres = 0, archivo = excluded.archivo, completo = NULL, creado = excluded.creado`,
          ).bind(l.id, carga, total, texto(b.archivo, 200), ahora),
        ]);
      } else {
        const info = await env.DB.prepare('SELECT carga, recibidos, capitulos FROM ch_texto_info WHERE libro_id = ?1').bind(l.id).first<{ carga: string; recibidos: number; capitulos: number }>();
        if (!info || info.carga !== carga || info.capitulos !== total) return error(409, 'conflict', 'private', 'Esta carga ya no es la vigente; vuelve a subir el EPUB.');
        if (n < info.recibidos) return ok({ recibidos: info.recibidos, repetido: true });
        if (n !== info.recibidos) return error(409, 'conflict', 'private', `Falta el capítulo ${info.recibidos + 1}.`);
      }
      const fin = n + 1 === total;
      await env.DB.batch([
        env.DB.prepare('INSERT INTO ch_texto (libro_id, n, titulo, bloques, caracteres, fuente, sha) VALUES (?1, ?2, ?3, ?4, ?5, NULL, NULL)').bind(l.id, n, cap.titulo, JSON.stringify(cap.bloques), cap.caracteres),
        env.DB.prepare('UPDATE ch_texto_info SET recibidos = ?1, caracteres = caracteres + ?2, completo = ?3 WHERE libro_id = ?4').bind(n + 1, cap.caracteres, fin ? ahora : null, l.id),
      ]);
      return ok({ recibidos: n + 1, completo: fin });
    }
    // Quitar el texto subido. Los resaltados y la posición se conservan.
    if (que === 'texto/borrar' && request.method === 'POST') {
      await env.DB.batch([env.DB.prepare('DELETE FROM ch_texto WHERE libro_id = ?1').bind(l.id), env.DB.prepare('DELETE FROM ch_texto_info WHERE libro_id = ?1').bind(l.id)]);
      return ok({ borrado: true });
    }
    if (que === 'posicion' && request.method === 'POST') {
      const b = await cuerpo();
      if (!clave) return invalido('Este libro aún no tiene texto.');
      const n = Number(b.n), bl = Number(b.b);
      const caps = (await env.DB.prepare('SELECT n, caracteres, bloques FROM ch_texto WHERE libro_id = ?1 ORDER BY n').bind(clave).all<{ n: number; caracteres: number; bloques: string | null }>()).results;
      if (!Number.isInteger(n) || n < 0 || n >= caps.length || !Number.isInteger(bl) || bl < 0) return invalido('La posición no es válida.');
      const bloques = caps[n].bloques ? (JSON.parse(caps[n].bloques!) as Bloque[]) : null;
      const pct = porcentajeLeido(caps.map((c) => c.caracteres), n, Math.min(bl, bloques ? bloques.length : bl), bloques);
      await env.DB.prepare(
        `INSERT INTO ch_lectura (libro_id, n, b, porcentaje, actualizado) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(libro_id) DO UPDATE SET n = excluded.n, b = excluded.b, porcentaje = excluded.porcentaje, actualizado = excluded.actualizado`,
      ).bind(l.id, n, bl, pct, ahora).run();
      await env.DB.prepare("UPDATE ch_libro SET ultima_lectura = ?1, porcentaje = ?3, pagina_actual = CASE WHEN paginas_total > 0 THEN CAST(ROUND(?3 * paginas_total / 100.0) AS INTEGER) ELSE pagina_actual END, estado = CASE WHEN estado = 'pendiente' THEN 'leyendo' ELSE estado END WHERE id = ?2").bind(ahora, l.id, pct).run();
      return ok({ porcentaje: pct });
    }
    // Marcador (la cinta del Kindle): si ya hay uno en ese bloque, se quita.
    if (que === 'marcador' && request.method === 'POST') {
      const b = await cuerpo();
      const n = Number(b.n), bl = Number(b.b);
      if (!Number.isInteger(n) || n < 0 || !Number.isInteger(bl) || bl < 0) return invalido('La posición del marcador no es válida.');
      const previo = await env.DB.prepare('SELECT id FROM ch_marcador WHERE libro_id = ?1 AND n = ?2 AND b = ?3').bind(l.id, n, bl).first<{ id: string }>();
      if (previo) {
        await env.DB.prepare('DELETE FROM ch_marcador WHERE id = ?1').bind(previo.id).run();
        return ok({ quitado: previo.id });
      }
      const mid = idCliente(b.cliente_id) ?? crypto.randomUUID();
      const t = texto(b.texto, 200) ?? '';
      await env.DB.prepare('INSERT INTO ch_marcador (id, libro_id, n, b, texto, creado) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(mid, l.id, n, bl, t, ahora).run();
      return ok({ marcador: { id: mid, n, b: bl, texto: t, creado: ahora } });
    }
    if (que === 'resaltado' && request.method === 'POST') {
      const b = await cuerpo();
      const cliente = idCliente(b.cliente_id);
      if (!cliente) return invalido('Falta el identificador del resaltado.');
      const previo = await env.DB.prepare('SELECT * FROM ch_resaltado WHERE id = ?1').bind(cliente).first<FilaResaltado>();
      if (previo) return ok({ resaltado: resaltadoPublico(previo), repetido: true });
      if (!clave) return invalido('Este libro aún no tiene texto.');
      const cap = Number.isInteger(b.n) ? await bloquesDe(env, clave, b.n) : null;
      const v = validarResaltado(b, cap && typeof cap !== 'string' ? cap.bloques : null);
      if (typeof v === 'string') return invalido(v);
      await env.DB.prepare('INSERT INTO ch_resaltado (id, libro_id, n, b, ini, b2, fin, texto, color, nota, creado, actualizado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)')
        .bind(cliente, l.id, v.n, v.b, v.ini, v.b2, v.fin, v.texto, v.color, v.nota, ahora).run();
      return ok({ resaltado: resaltadoPublico((await env.DB.prepare('SELECT * FROM ch_resaltado WHERE id = ?1').bind(cliente).first<FilaResaltado>())!) });
    }
    return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
  }
  const mRes = /^\/api\/private\/chronos\/resaltado\/([A-Za-z0-9_-]{8,64})$/.exec(path);
  if (mRes && request.method === 'POST') {
    const r = await env.DB.prepare('SELECT * FROM ch_resaltado WHERE id = ?1').bind(mRes[1]).first<FilaResaltado>();
    if (!r) return error(404, 'not_found', 'private', 'Ese resaltado no existe.');
    const b = await cuerpo();
    if (b.borrar) {
      await env.DB.prepare('UPDATE ch_resaltado SET borrado = ?1, actualizado = ?1 WHERE id = ?2').bind(ahora, r.id).run();
      return ok({ borrado: true });
    }
    if (b.restaurar) await env.DB.prepare('UPDATE ch_resaltado SET borrado = NULL, actualizado = ?1 WHERE id = ?2').bind(ahora, r.id).run();
    if ('color' in b) {
      if (!COLORES.includes(b.color)) return invalido('Elige aguamarina, rosa, naranja, amarillo o verde.');
      await env.DB.prepare('UPDATE ch_resaltado SET color = ?1, actualizado = ?2 WHERE id = ?3').bind(b.color, ahora, r.id).run();
    }
    if ('nota' in b) {
      const t = typeof b.nota === 'string' && b.nota.trim() ? b.nota.trim() : null;
      if (t && t.length > 4000) return invalido('La nota puede tener hasta 4000 caracteres.');
      await env.DB.prepare('UPDATE ch_resaltado SET nota = ?1, actualizado = ?2 WHERE id = ?3').bind(t, ahora, r.id).run();
    }
    return ok({ resaltado: resaltadoPublico((await env.DB.prepare('SELECT * FROM ch_resaltado WHERE id = ?1').bind(r.id).first<FilaResaltado>())!) });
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
    const clave = await claveTexto(env, l);
    const info = clave ? await env.DB.prepare('SELECT capitulos, recibidos, completo, origen, caracteres FROM ch_texto_info WHERE libro_id = ?1').bind(clave).first<{ capitulos: number; recibidos: number; completo: string | null; origen: string; caracteres: number }>() : null;
    const pos = await env.DB.prepare('SELECT porcentaje FROM ch_lectura WHERE libro_id = ?1').bind(l.id).first<{ porcentaje: number }>();
    const nRes = await env.DB.prepare('SELECT COUNT(*) AS n FROM ch_resaltado WHERE libro_id = ?1 AND borrado IS NULL').bind(l.id).first<{ n: number }>();
    return ok({
      lector: { disponible: !!info?.completo, caracteres: info?.caracteres ?? 0, capitulos: info?.capitulos ?? 0, origen: info?.origen ?? null, incompleto: !!info && !info.completo, porcentaje: pos?.porcentaje ?? null, resaltados: nRes?.n ?? 0 },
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
    let porcentajeNuevo: number | null = l.porcentaje;
    // Desde dónde empezó la sesión: el lector lo manda (porque guarda la posición mientras lees); si no, el % anterior.
    const pd = Number(b.porcentaje_desde);
    let pctDesde: number | null = b.porcentaje_desde !== undefined && Number.isFinite(pd) && pd >= 0 && pd <= 100 ? Math.round(pd * 10) / 10 : l.porcentaje;
    if (b.releer) {
      ronda = l.ronda + 1;
      desde = 0;
      pagina = 0;
      porcentajeNuevo = 0;
      pctDesde = 0;
      estado = 'leyendo';
    } else if (b.terminar) {
      pagina = l.paginas_total ?? l.pagina_actual;
      porcentajeNuevo = 100;
      estado = 'terminado';
    } else if (b.porcentaje !== undefined && b.porcentaje !== null && b.porcentaje !== '') {
      // Avance en porcentaje (el lector de Chronos o lo que muestra la app de Kindle).
      const pc = Number(b.porcentaje);
      if (!(Number.isFinite(pc) && pc >= 0 && pc <= 100)) return invalido('El porcentaje debe estar entre 0 y 100.');
      porcentajeNuevo = Math.round(pc * 10) / 10;
      pagina = l.paginas_total ? Math.round((porcentajeNuevo / 100) * l.paginas_total) : l.pagina_actual;
      estado = porcentajeNuevo >= 100 ? 'terminado' : porcentajeNuevo > 0 ? 'leyendo' : l.estado === 'pendiente' ? 'pendiente' : 'leyendo';
    } else {
      const p = validarPagina(b.pagina, l.paginas_total);
      if (p === null) return invalido(l.paginas_total ? `Escribe una página entera entre 0 y ${l.paginas_total}.` : 'Escribe una página entera desde 0.');
      pagina = p;
      if (l.paginas_total) porcentajeNuevo = Math.round((p / l.paginas_total) * 1000) / 10;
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
      env.DB.prepare('INSERT INTO ch_sesion (id, libro_id, ronda, desde, hasta, nota, minutos, creado, pct_desde, pct_hasta) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)').bind(cliente, l.id, ronda, desde, pagina, nota, minutos, ahora, pctDesde, porcentajeNuevo),
      env.DB.prepare('UPDATE ch_libro SET pagina_actual = ?1, ronda = ?2, estado = ?3, ultima_lectura = ?4, actualizado = ?4, porcentaje = ?6 WHERE id = ?5').bind(pagina, ronda, estado, ahora, l.id, porcentajeNuevo),
    ]);
    return ok({ pagina, estado, ronda, porcentaje: porcentajeNuevo });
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
