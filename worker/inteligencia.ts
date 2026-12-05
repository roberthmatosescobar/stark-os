// 0.2 Intelligence: sincroniza la última edición pública (instantánea confirmada en GitHub) hacia D1
// y sirve edición, radar, búsqueda y archivo. Todo es público: aquí no entra ningún dato privado
// (la vigilancia CAENE solo se dispara desde aquí; sus datos viven en caene.ts).
import type { Env } from './env';
import { pareceEspanol } from './idioma';
import { error, json } from './http/headers';
import { avisarCoincidencias, buscarCoincidencias } from './seguimientos';
import { avisarNormativa, avisarVigilancia, buscarVigilancia } from './caene';

const CONSULTA_MIN = 10; // como máximo una consulta a GitHub cada 10 minutos por petición de la app
const MAX_ARTICULOS = 300;

interface ArticuloEntrada {
  id: string;
  titulo: string;
  tituloOriginal: string | null;
  resumen: string | null;
  resumenGenerado: boolean;
  idioma: string;
  traducida: boolean;
  url: string;
  enlace: 'directo' | 'resuelto' | 'google_news';
  imagen: string | null;
  profundo: Profundo | null;
  medio: string;
  fuente: { id: string; nombre: string; categoria: string };
  publicado: string | null;
  region: 'PE' | 'LATAM' | 'INT';
  pais: string | null;
  temas: string[];
  areas: string[];
  puntaje: number;
  portada: boolean;
  destacada: boolean;
  relacionadas: {
    titulo: string;
    url: string;
    medio: string;
    enlace: string;
    idioma: string;
  }[];
}

export interface Profundo {
  ampliado: string;
  datos: string[];
  porque: string;
  saber: { concepto: string; explicacion: string }[];
  planes: { chatgpt_plus: string; claude_pro: string } | null;
  base: 'articulo' | 'extracto' | 'pago';
}

const PLAN = new Set(['si', 'no', 'no_indica']);

/** Reverso validado: texto plano con límites; cualquier cosa rara lo anula sin invalidar la edición. */
function profundoSeguro(v: any): Profundo | null {
  if (!v || typeof v !== 'object') return null;
  const t = (x: unknown, max: number) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
  const p: Profundo = {
    ampliado: t(v.ampliado, 1600),
    datos: (Array.isArray(v.datos) ? v.datos : [])
      .map((d: unknown) => t(d, 240))
      .filter(Boolean)
      .slice(0, 5),
    porque: t(v.porque, 500),
    saber: (Array.isArray(v.saber) ? v.saber : [])
      .filter((s: any) => s && typeof s.concepto === 'string' && typeof s.explicacion === 'string')
      .slice(0, 2)
      .map((s: any) => ({
        concepto: t(s.concepto, 80),
        explicacion: t(s.explicacion, 400),
      })),
    planes:
      v.planes && PLAN.has(v.planes.chatgpt_plus) && PLAN.has(v.planes.claude_pro)
        ? {
            chatgpt_plus: v.planes.chatgpt_plus,
            claude_pro: v.planes.claude_pro,
          }
        : null,
    base: v.base === 'articulo' || v.base === 'pago' ? v.base : 'extracto',
  };
  return p.ampliado || p.datos.length || p.porque || p.saber.length ? p : null;
}

interface EdicionEntrada {
  id: string;
  fechaLima: string;
  slot: string;
  generado: string;
  fuentes: {
    total: number;
    ok: number;
    fallidas: { id: string; nombre: string; motivo: string | null }[];
  };
  enlaces: { intentadas: number; resueltas: number };
  enriquecimiento: {
    activo: boolean;
    motivo: string;
    modelo: string | null;
    traducidas: number;
  };
  articulos: ArticuloEntrada[];
  caene: { indice: Record<string, string[]>; articulos: ArticuloEntrada[]; normativa: { titulo: string; url: string; medio: string; publicado: string | null; fuente: string }[] };
  casos: CasoEntrada[];
}

export type CasoEntrada = {
  id: string;
  titulo: string;
  url: string;
  medio: string;
  publicado: string | null;
  region: string;
  pais: string | null;
  cifra: string;
  resultado: string;
  empresa: string | null;
  sector: string;
  uso: string;
};

export const SECTORES_CASO = ['finanzas', 'retail', 'mineria', 'salud', 'educacion', 'agro', 'logistica', 'industria', 'telecom', 'publico', 'servicios', 'otros'] as const;
export const USOS_CASO = ['atencion', 'ventas', 'riesgo', 'talento', 'logistica', 'software', 'operaciones', 'otros'] as const;

export const AREAS_CAENE = ['legal', 'administrativo', 'financiero', 'tecnologico'] as const;
export const SECCIONES_CAENE = [...AREAS_CAENE, 'oportunidades'] as const;

// ---------- Validación estricta de la instantánea (dato externo aunque venga de nuestro repositorio) ----------

function cadena(v: unknown, max: number, opcional = false): string | null {
  if (v == null || v === '') {
    if (opcional) return null;
    throw new Error('campo de texto ausente');
  }
  if (typeof v !== 'string') throw new Error('campo de texto inválido');
  return v.trim().slice(0, max);
}

function urlSegura(v: unknown): string {
  const s = cadena(v, 2000)!;
  const u = new URL(s);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('URL no permitida');
  return u.toString();
}

function fecha(v: unknown, opcional = false): string | null {
  if (v == null && opcional) return null;
  const t = Date.parse(String(v));
  if (!Number.isFinite(t)) {
    if (opcional) return null;
    throw new Error('fecha inválida');
  }
  return new Date(t).toISOString();
}

/** Solo imágenes https; cualquier otra cosa se descarta sin invalidar la edición. */
function imagenSegura(v: unknown): string | null {
  if (typeof v !== 'string' || !v) return null;
  try {
    const u = new URL(v.slice(0, 2000));
    // http solo para el servidor local de pruebas; en producción el Worker no puede llegar a 127.0.0.1.
    const permitido = u.protocol === 'https:' || (u.protocol === 'http:' && u.hostname === '127.0.0.1');
    return permitido && !u.username && !u.password ? u.toString() : null;
  } catch {
    return null;
  }
}

const ENLACES = new Set(['directo', 'resuelto', 'google_news']);
const REGIONES = new Set(['PE', 'LATAM', 'INT']);

function validarArticulo(a: any): ArticuloEntrada {
  const aid = cadena(a.id, 32)!;
  if (!/^[a-f0-9]{8,32}$/.test(aid)) throw new Error('id de artículo inválido');
  if (!ENLACES.has(a.enlace)) throw new Error('tipo de enlace inválido');
  if (!REGIONES.has(a.region)) throw new Error('región inválida');
  return {
    id: aid,
    titulo: cadena(a.titulo, 300)!,
    tituloOriginal: cadena(a.tituloOriginal, 300, true),
    resumen: cadena(a.resumen, 500, true),
    resumenGenerado: Boolean(a.resumenGenerado),
    idioma: cadena(a.idioma, 5)!,
    traducida: Boolean(a.traducida),
    url: urlSegura(a.url),
    enlace: a.enlace,
    imagen: imagenSegura(a.imagen),
    profundo: profundoSeguro(a.profundo),
    medio: cadena(a.medio, 120)!,
    fuente: {
      id: cadena(a.fuente?.id, 60)!,
      nombre: cadena(a.fuente?.nombre, 120)!,
      categoria: cadena(a.fuente?.categoria, 40)!,
    },
    publicado: fecha(a.publicado, true),
    region: a.region,
    pais: cadena(a.pais, 2, true),
    areas: Array.isArray(a.areas) ? a.areas.filter((x: unknown) => typeof x === 'string' && (AREAS_CAENE as readonly string[]).includes(x as string)) : [],
    temas: Array.isArray(a.temas)
      ? a.temas
          .filter((t: unknown) => typeof t === 'string')
          .slice(0, 10)
          .map((t: string) => t.slice(0, 20))
      : [],
    puntaje: Number.isFinite(a.puntaje) ? Number(a.puntaje) : 0,
    portada: Boolean(a.portada),
    destacada: Boolean(a.destacada),
    relacionadas: (Array.isArray(a.relacionadas) ? a.relacionadas : []).slice(0, 5).map((r: any) => ({
      titulo: cadena(r.titulo, 300)!,
      url: urlSegura(r.url),
      medio: cadena(r.medio, 120)!,
      enlace: ENLACES.has(r.enlace) ? r.enlace : 'directo',
      idioma: cadena(r.idioma, 5, true) ?? 'es',
    })),
  };
}

export function validarEdicion(d: unknown): EdicionEntrada {
  const e = d as Record<string, any>;
  if (!e || e.formato !== 1) throw new Error('formato de edición desconocido');
  const id = cadena(e.id, 20)!;
  if (!/^\d{4}-\d{2}-\d{2}-\d{4}$/.test(id)) throw new Error('id de edición inválido');
  if (!Array.isArray(e.articulos) || e.articulos.length === 0) throw new Error('edición sin artículos');
  const articulos = (e.articulos as any[]).slice(0, MAX_ARTICULOS).map(validarArticulo);
  // Sección CAENE (0.6): opcional; si viene mal formada se descarta sin tumbar la edición.
  let caene: EdicionEntrada['caene'] = { indice: {}, articulos: [], normativa: [] };
  try {
    if (e.caene && typeof e.caene === 'object') {
      const extra = (Array.isArray(e.caene.articulos) ? e.caene.articulos : []).slice(0, 80).map(validarArticulo);
      const validos = new Set([...articulos, ...extra].map((a) => a.id));
      const indice: Record<string, string[]> = {};
      for (const sec of SECCIONES_CAENE) {
        const lista = Array.isArray(e.caene.indice?.[sec]) ? e.caene.indice[sec] : [];
        indice[sec] = [...new Set(lista.filter((x: unknown): x is string => typeof x === 'string' && validos.has(x)))].slice(0, 20);
      }
      const normativa = (Array.isArray(e.caene.normativa) ? e.caene.normativa : []).slice(0, 15).flatMap((x: any) => {
        try {
          return [{ titulo: cadena(x.titulo, 300)!, url: urlSegura(x.url), medio: cadena(x.medio, 120)!, publicado: fecha(x.publicado, true), fuente: cadena(x.fuente, 60)! }];
        } catch {
          return [];
        }
      });
      caene = { indice, articulos: extra, normativa };
    }
  } catch {
    caene = { indice: {}, articulos: [], normativa: [] };
  }
  // Radar de casos: opcional; cada caso mal formado se descarta solo.
  const casos = (Array.isArray(e.casos) ? e.casos : []).slice(0, 30).flatMap((c: any): CasoEntrada[] => {
    try {
      const cid = cadena(c.id, 32)!;
      if (!/^[a-f0-9]{8,32}$/.test(cid) || !REGIONES.has(c.region)) return [];
      const titulo = cadena(c.titulo, 300)!;
      const cifra = cadena(c.cifra, 60)!;
      const resultado = cadena(c.resultado, 300)!;
      // La cifra tiene que estar dentro de la oración citada.
      if (!resultado.includes(cifra) || !pareceEspanol(titulo)) return [];
      return [
        {
          id: cid,
          titulo,
          url: urlSegura(c.url),
          medio: cadena(c.medio, 120)!,
          publicado: fecha(c.publicado, true),
          region: c.region,
          pais: cadena(c.pais, 2, true),
          cifra,
          resultado,
          empresa: cadena(c.empresa, 80, true),
          sector: (SECTORES_CASO as readonly string[]).includes(c.sector) ? c.sector : 'otros',
          uso: (USOS_CASO as readonly string[]).includes(c.uso) ? c.uso : 'otros',
        },
      ];
    } catch {
      return [];
    }
  });
  return {
    id,
    fechaLima: id.slice(0, 10),
    slot: cadena(e.slot, 20) ?? 'manual',
    generado: fecha(e.generado)!,
    fuentes: {
      total: Number(e.fuentes?.total) || 0,
      ok: Number(e.fuentes?.ok) || 0,
      fallidas: (Array.isArray(e.fuentes?.fallidas) ? e.fuentes.fallidas : []).slice(0, 200).map((f: any) => ({
        id: cadena(f.id, 60)!,
        nombre: cadena(f.nombre, 120)!,
        motivo: cadena(f.motivo, 200, true),
      })),
    },
    enlaces: {
      intentadas: Number(e.enlaces?.intentadas) || 0,
      resueltas: Number(e.enlaces?.resueltas) || 0,
    },
    enriquecimiento: {
      activo: Boolean(e.enriquecimiento?.activo),
      motivo: cadena(e.enriquecimiento?.motivo, 40, true) ?? 'sin_clave',
      modelo: cadena(e.enriquecimiento?.modelo, 60, true),
      traducidas: Number(e.enriquecimiento?.traducidas) || 0,
    },
    articulos,
    caene,
    casos,
  };
}

// ---------- Sincronización GitHub → D1 ----------

async function leerClave(env: Env, clave: string): Promise<string | null> {
  const fila = await env.DB.prepare('SELECT valor FROM sincronizacion WHERE clave = ?').bind(clave).first<{ valor: string }>();
  return fila?.valor ?? null;
}

const GUARDAR_CLAVE = 'INSERT INTO sincronizacion (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor';

export async function sincronizar(
  env: Env,
  { fresco = false }: { fresco?: boolean } = {},
): Promise<{
  estado: 'nueva' | 'sin_cambios' | 'error';
  id?: string;
  detalle?: string;
}> {
  const ahora = new Date().toISOString();
  await env.DB.prepare(GUARDAR_CLAVE).bind('ultima_consulta', ahora).run();
  let edicion: EdicionEntrada;
  try {
    // «fresco»: se salta las cachés (de Cloudflare y de GitHub) cuando el workflow avisa de una edición recién publicada.
    const url = fresco ? `${env.EDICION_URL}${env.EDICION_URL.includes('?') ? '&' : '?'}t=${Date.now()}` : env.EDICION_URL;
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'STARK-OS-worker' },
      cf: fresco ? { cacheTtl: 0 } : { cacheTtl: 60 },
    } as RequestInit);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    edicion = validarEdicion(await res.json());
  } catch (err) {
    const detalle = err instanceof Error ? err.message : 'desconocido';
    await env.DB.prepare(GUARDAR_CLAVE).bind('ultimo_error', `${ahora} · ${detalle}`).run();
    console.error(JSON.stringify({ level: 'warn', evento: 'sincronizacion', detalle }));
    return { estado: 'error', detalle };
  }
  const existe = await env.DB.prepare('SELECT 1 FROM edicion WHERE id = ?').bind(edicion.id).first();
  if (existe) return { estado: 'sin_cambios', id: edicion.id };

  const sentencias: D1PreparedStatement[] = [
    env.DB.prepare(
      `INSERT INTO edicion (id, fecha_lima, slot, generado, sincronizado, fuentes_total, fuentes_ok, fuentes_fallidas, enriquecimiento, enlaces, articulos)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      edicion.id,
      edicion.fechaLima,
      edicion.slot,
      edicion.generado,
      ahora,
      edicion.fuentes.total,
      edicion.fuentes.ok,
      JSON.stringify(edicion.fuentes.fallidas),
      JSON.stringify(edicion.enriquecimiento),
      JSON.stringify(edicion.enlaces),
      edicion.articulos.length,
    ),
  ];
  // Una sola consulta por bloque con json_each: pocas sentencias por invocación (límite del plan gratuito).
  // Las notas extra de CAENE entran al archivo (búsqueda, JARVIS, seguimientos) pero no a la portada ni al radar.
  const todos = [...edicion.articulos, ...edicion.caene.articulos];
  const enEdicion = edicion.articulos.length;
  for (let i = 0; i < todos.length; i += 60) {
    const bloque = JSON.stringify(
      todos.slice(i, i + 60).map((a, k) => ({
        ...a,
        orden: i + k,
        temas: JSON.stringify(a.temas),
        relacionadas: JSON.stringify(a.relacionadas),
        profundo: a.profundo ? JSON.stringify(a.profundo) : null,
      })),
    );
    sentencias.push(
      env.DB.prepare(
        `INSERT INTO articulo (id, titulo, titulo_original, resumen, resumen_generado, idioma, traducida, url, enlace, imagen, profundo, medio, fuente_id, fuente_nombre, categoria, publicado, region, pais, temas, relacionadas, primera_edicion, ultima_edicion)
         SELECT j->>'$.id', j->>'$.titulo', j->>'$.tituloOriginal', j->>'$.resumen', j->>'$.resumenGenerado', j->>'$.idioma', j->>'$.traducida', j->>'$.url', j->>'$.enlace', j->>'$.imagen', j->>'$.profundo', j->>'$.medio',
                j->>'$.fuente.id', j->>'$.fuente.nombre', j->>'$.fuente.categoria', j->>'$.publicado', j->>'$.region', j->>'$.pais', j->>'$.temas', j->>'$.relacionadas', ?2, ?2
         FROM (SELECT value AS j FROM json_each(?1)) WHERE true
         ON CONFLICT(id) DO UPDATE SET titulo = excluded.titulo, titulo_original = excluded.titulo_original, resumen = excluded.resumen,
           resumen_generado = excluded.resumen_generado, traducida = excluded.traducida, url = excluded.url, enlace = excluded.enlace,
           imagen = coalesce(excluded.imagen, articulo.imagen), profundo = coalesce(excluded.profundo, articulo.profundo),
           temas = excluded.temas, relacionadas = excluded.relacionadas, region = excluded.region, pais = excluded.pais, ultima_edicion = excluded.ultima_edicion`,
      ).bind(bloque, edicion.id),
      env.DB.prepare(
        `INSERT INTO edicion_articulo (edicion_id, articulo_id, orden, puntaje, portada, destacada)
         SELECT ?2, j->>'$.id', j->>'$.orden', j->>'$.puntaje', j->>'$.portada', j->>'$.destacada' FROM (SELECT value AS j FROM json_each(?1))
         WHERE CAST(j->>'$.orden' AS INTEGER) < ?3`,
      ).bind(bloque, edicion.id, enEdicion),
      env.DB.prepare(`DELETE FROM articulo_fts WHERE id IN (SELECT value->>'$.id' FROM json_each(?1))`).bind(bloque),
      env.DB.prepare(
        `INSERT INTO articulo_fts (id, titulo, titulo_original, resumen, medio)
         SELECT j->>'$.id', j->>'$.titulo', coalesce(j->>'$.tituloOriginal', ''), coalesce(j->>'$.resumen', ''), j->>'$.medio' FROM (SELECT value AS j FROM json_each(?1))`,
      ).bind(bloque),
    );
  }
  const secciones = Object.entries(edicion.caene.indice).flatMap(([seccion, ids]) => ids.map((id, orden) => ({ seccion, id, orden })));
  if (secciones.length) {
    sentencias.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO caene_seccion (edicion_id, seccion, articulo_id, orden)
         SELECT ?2, j->>'$.seccion', j->>'$.id', j->>'$.orden' FROM (SELECT value AS j FROM json_each(?1))`,
      ).bind(JSON.stringify(secciones), edicion.id),
    );
  }
  const normativaAntes = (await env.DB.prepare('SELECT COUNT(*) AS n FROM normativa_novedad').first<{ n: number }>())?.n ?? 0;
  if (edicion.caene.normativa.length) {
    sentencias.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO normativa_novedad (url, titulo, medio, publicado, fuente, detectado)
         SELECT j->>'$.url', j->>'$.titulo', j->>'$.medio', j->>'$.publicado', j->>'$.fuente', ?2 FROM (SELECT value AS j FROM json_each(?1))`,
      ).bind(JSON.stringify(edicion.caene.normativa), ahora),
    );
  }
  if (edicion.casos.length) {
    sentencias.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO caso (id, titulo, url, medio, publicado, region, pais, cifra, resultado, empresa, sector, uso, detectado)
         SELECT j->>'$.id', j->>'$.titulo', j->>'$.url', j->>'$.medio', j->>'$.publicado', j->>'$.region', j->>'$.pais', j->>'$.cifra', j->>'$.resultado',
                j->>'$.empresa', j->>'$.sector', j->>'$.uso', ?2 FROM (SELECT value AS j FROM json_each(?1))`,
      ).bind(JSON.stringify(edicion.casos), ahora),
    );
  }
  const actual = await leerClave(env, 'actual');
  const actualGenerado = actual ? (await env.DB.prepare('SELECT generado FROM edicion WHERE id = ?').bind(actual).first<{ generado: string }>())?.generado : null;
  if (!actualGenerado || actualGenerado < edicion.generado) sentencias.push(env.DB.prepare(GUARDAR_CLAVE).bind('actual', edicion.id));
  await env.DB.batch(sentencias); // un lote de D1 es una transacción: o entra todo o nada
  try {
    const nuevas = await buscarCoincidencias(env, edicion.id);
    await avisarCoincidencias(env, nuevas);
    await avisarVigilancia(env, await buscarVigilancia(env, edicion.id));
    const normativaDespues = (await env.DB.prepare('SELECT COUNT(*) AS n FROM normativa_novedad').first<{ n: number }>())?.n ?? 0;
    await avisarNormativa(env, normativaDespues - normativaAntes);
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'warn',
        evento: 'seguimientos',
        detalle: err instanceof Error ? err.message : 'error',
      }),
    );
  }
  console.log(
    JSON.stringify({
      level: 'info',
      evento: 'sincronizacion',
      id: edicion.id,
      articulos: edicion.articulos.length,
    }),
  );
  return { estado: 'nueva', id: edicion.id };
}

async function edicionActual(env: Env, ctx: ExecutionContext, esperar: string | null = null): Promise<string | null> {
  let actual = await leerClave(env, 'actual');
  // El workflow (o el aviso de ntfy) pide una edición concreta que aún no está: se sincroniza ya, como mucho cada 20 s.
  if (esperar && /^\d{4}-\d{2}-\d{2}-\d{4}$/.test(esperar) && esperar !== actual) {
    const ultima = await leerClave(env, 'ultima_consulta');
    if (!ultima || Date.now() - Date.parse(ultima) > 20_000) {
      await sincronizar(env, { fresco: true });
      return leerClave(env, 'actual');
    }
  }
  if (!actual) {
    await sincronizar(env);
    return leerClave(env, 'actual');
  }
  const ultima = await leerClave(env, 'ultima_consulta');
  if (!ultima || Date.now() - Date.parse(ultima) > CONSULTA_MIN * 60_000) ctx.waitUntil(sincronizar(env).then(() => undefined));
  return actual;
}

// ---------- Serialización pública ----------

export interface FilaArticulo {
  id: string;
  titulo: string;
  titulo_original: string | null;
  resumen: string | null;
  resumen_generado: number;
  idioma: string;
  traducida: number;
  url: string;
  enlace: string;
  imagen: string | null;
  profundo: string | null;
  medio: string;
  fuente_id: string;
  fuente_nombre: string;
  categoria: string;
  publicado: string | null;
  region: string;
  pais: string | null;
  temas: string;
  relacionadas: string;
  portada?: number;
  destacada?: number;
  puntaje?: number;
}

export function tarjeta(f: FilaArticulo) {
  return {
    id: f.id,
    titulo: f.titulo,
    tituloOriginal: f.titulo_original,
    resumen: pareceEspanol(f.resumen) ? f.resumen : null, // un resumen que quedó en otro idioma no se muestra
    resumenGenerado: Boolean(f.resumen_generado),
    idioma: f.idioma,
    traducida: Boolean(f.traducida),
    url: f.url,
    enlace: f.enlace,
    // La app recibe una ruta propia, nunca la URL del medio: el iPhone no contacta al medio para ver la imagen.
    imagen: f.imagen ? `/api/public/imagen/${f.id}` : null,
    profundo: f.profundo ? (JSON.parse(f.profundo) as Profundo) : null,
    medio: f.medio,
    fuente: {
      id: f.fuente_id,
      nombre: f.fuente_nombre,
      categoria: f.categoria,
    },
    publicado: f.publicado,
    region: f.region,
    pais: f.pais,
    temas: JSON.parse(f.temas || '[]') as string[],
    relacionadas: JSON.parse(f.relacionadas || '[]'),
    portada: Boolean(f.portada),
    destacada: Boolean(f.destacada),
  };
}

/** Nada en otro idioma sin traducir llega a la app. */
export const enEspanol = (t: { idioma: string; traducida: boolean | number; titulo: string }) => (t.idioma === 'es' || t.traducida) && pareceEspanol(t.titulo);

function metaEdicion(f: Record<string, any>) {
  const enr = JSON.parse(f.enriquecimiento);
  return {
    id: f.id,
    fechaLima: f.fecha_lima,
    slot: f.slot,
    generado: f.generado,
    antiguedadMin: Math.max(0, Math.round((Date.now() - Date.parse(f.generado)) / 60_000)),
    fuentes: {
      total: f.fuentes_total,
      ok: f.fuentes_ok,
      fallidas: JSON.parse(f.fuentes_fallidas),
    },
    traduccion: {
      activa: Boolean(enr.activo),
      traducidas: enr.traducidas ?? 0,
    },
    enlaces: JSON.parse(f.enlaces),
    articulos: f.articulos,
  };
}

export const COLUMNAS = `a.id, a.titulo, a.titulo_original, a.resumen, a.resumen_generado, a.idioma, a.traducida, a.url, a.enlace, a.imagen, a.profundo, a.medio,
  a.fuente_id, a.fuente_nombre, a.categoria, a.publicado, a.region, a.pais, a.temas, a.relacionadas`;

const SIN_EDICION = () =>
  json(
    {
      ok: true,
      edicion: null,
      mensaje: 'Todavía no hay una edición publicada.',
    },
    { surface: 'public' },
  );

export async function rutasInteligencia(request: Request, env: Env, ctx: ExecutionContext, path: string): Promise<Response | null> {
  const url = new URL(request.url);

  if (path === '/api/public/casos') {
    const region = url.searchParams.get('region');
    const sector = url.searchParams.get('sector');
    const filtros: string[] = [];
    const valores: string[] = [];
    if (region && REGIONES.has(region)) {
      filtros.push(`region = ?${valores.length + 1}`);
      valores.push(region);
    }
    if (sector && (SECTORES_CASO as readonly string[]).includes(sector)) {
      filtros.push(`sector = ?${valores.length + 1}`);
      valores.push(sector);
    }
    const donde = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';
    const { results } = await env.DB.prepare(
      `SELECT id, titulo, url, medio, publicado, region, pais, cifra, resultado, empresa, sector, uso FROM caso ${donde}
       ORDER BY CASE region WHEN 'PE' THEN 0 WHEN 'LATAM' THEN 1 ELSE 2 END, coalesce(publicado, detectado) DESC LIMIT 80`,
    )
      .bind(...valores)
      .all();
    const { results: conteo } = await env.DB.prepare('SELECT region, COUNT(*) AS n FROM caso GROUP BY region').all<{ region: string; n: number }>();
    return json(
      { ok: true, casos: results, porRegion: Object.fromEntries(conteo.map((c) => [c.region, c.n])) },
      { surface: 'public' },
    );
  }

  if (path === '/api/public/edicion') {
    const id = await edicionActual(env, ctx, url.searchParams.get('esperar'));
    if (!id) return SIN_EDICION();
    const meta = await env.DB.prepare('SELECT * FROM edicion WHERE id = ?').bind(id).first();
    const { results } = await env.DB.prepare(
      `SELECT ${COLUMNAS}, ea.portada, ea.destacada, ea.puntaje FROM edicion_articulo ea JOIN articulo a ON a.id = ea.articulo_id
       WHERE ea.edicion_id = ? AND (ea.portada = 1 OR ea.destacada = 1) ORDER BY ea.orden`,
    )
      .bind(id)
      .all<FilaArticulo>();
    // Inicio: solo IA y solo en español (las ediciones nuevas ya vienen así; esto cubre las anteriores).
    const tarjetas = results.map(tarjeta).filter((t) => t.temas.includes('ia') && enEspanol(t));
    return json(
      {
        ok: true,
        edicion: metaEdicion(meta!),
        portada: tarjetas.filter((t) => t.portada),
        destacadas: tarjetas.filter((t) => !t.portada),
      },
      { surface: 'public' },
    );
  }

  if (path === '/api/public/radar') {
    const id = await edicionActual(env, ctx);
    if (!id) return SIN_EDICION();
    const region = url.searchParams.get('region');
    const filtroRegion = region && REGIONES.has(region) ? region : null;
    const { results } = await env.DB.prepare(
      `SELECT ${COLUMNAS}, ea.portada, ea.destacada, ea.puntaje FROM edicion_articulo ea JOIN articulo a ON a.id = ea.articulo_id
       WHERE ea.edicion_id = ? ORDER BY ea.puntaje DESC`,
    )
      .bind(id)
      .all<FilaArticulo>();
    const conteo = { PE: 0, LATAM: 0, INT: 0 } as Record<string, number>;
    for (const r of results) if ((r.idioma === 'es' || r.traducida) && pareceEspanol(r.titulo)) conteo[r.region] = (conteo[r.region] ?? 0) + 1;
    const lista = (filtroRegion ? results.filter((r) => r.region === filtroRegion) : results).map(tarjeta).filter(enEspanol);
    const meta = await env.DB.prepare('SELECT * FROM edicion WHERE id = ?').bind(id).first();
    return json(
      {
        ok: true,
        edicion: metaEdicion(meta!),
        region: filtroRegion,
        conteo,
        articulos: lista,
      },
      { surface: 'public' },
    );
  }

  if (path === '/api/public/buscar') {
    const q = (url.searchParams.get('q') ?? '').trim().slice(0, 80);
    const fichas = q
      .normalize('NFKC')
      .split(/[^\p{L}\p{N}]+/u)
      .filter((t) => t.length >= 2)
      .slice(0, 6);
    if (!fichas.length) return error(400, 'consulta_corta', 'public', 'Escribe al menos dos letras.');
    // Cada palabra va entre comillas: el usuario nunca escribe sintaxis de FTS5.
    const consulta = fichas.map((t) => `"${t.replace(/"/g, '')}"*`).join(' ');
    const region = url.searchParams.get('region');
    const filtroRegion = region && REGIONES.has(region) ? region : null;
    const { results } = await env.DB.prepare(
      `SELECT ${COLUMNAS} FROM articulo_fts f JOIN articulo a ON a.id = f.id
       WHERE articulo_fts MATCH ?1 AND (?2 IS NULL OR a.region = ?2)
       ORDER BY bm25(articulo_fts), a.publicado DESC LIMIT 40`,
    )
      .bind(consulta, filtroRegion)
      .all<FilaArticulo>();
    return json({ ok: true, q, resultados: results.map(tarjeta).filter(enEspanol) }, { surface: 'public' });
  }

  const img = path.match(/^\/api\/public\/imagen\/([a-f0-9]{8,32})$/);
  if (img) return servirImagen(request, env, ctx, img[1]);

  if (path === '/api/public/ediciones') {
    const { results } = await env.DB.prepare('SELECT * FROM edicion ORDER BY generado DESC LIMIT 30').all();
    // Estado público del reloj (sin datos sensibles): cuándo se lanzó la última edición y cuándo se revisó GitHub.
    const reloj = {
      ultimoDisparo: await leerClave(env, 'ultimo_disparo'),
      ultimaConsulta: await leerClave(env, 'ultima_consulta'),
    };
    return json({ ok: true, reloj, ediciones: results.map(metaEdicion) }, { surface: 'public' });
  }

  return null;
}

// ---------- Imágenes servidas por STARK OS ----------
// Solo se piden URLs guardadas desde una edición validada (no es un proxy abierto), con tipo, tamaño y tiempo limitados.

const TIPOS_IMAGEN = /^image\/(jpeg|png|webp|avif)$/;
const MAX_IMAGEN = 4_000_000;

const sinImagen = () =>
  new Response(null, {
    status: 404,
    headers: {
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
    },
  });

async function servirImagen(request: Request, env: Env, ctx: ExecutionContext, id: string): Promise<Response> {
  const cache = caches.default;
  const clave = new Request(new URL(request.url).toString(), { method: 'GET' });
  const enCache = await cache.match(clave);
  if (enCache) return enCache;
  const fila = await env.DB.prepare('SELECT imagen FROM articulo WHERE id = ?').bind(id).first<{ imagen: string | null }>();
  if (!fila?.imagen) return sinImagen();
  let res: Response;
  try {
    res = await fetch(fila.imagen, {
      headers: {
        Accept: 'image/avif,image/webp,image/jpeg,image/png',
        'User-Agent': 'STARK-OS-worker',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
      cf: { cacheTtl: 86400, cacheEverything: true },
    } as RequestInit);
  } catch {
    return sinImagen();
  }
  const tipo = (res.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase().replace('image/jpg', 'image/jpeg');
  const largo = Number(res.headers.get('Content-Length') ?? '0');
  // Rechazo definitivo del medio (bloqueo, enlace roto o no es imagen): se olvida la imagen para no reintentar.
  const olvidar = () => {
    ctx.waitUntil(
      env.DB.prepare('UPDATE articulo SET imagen = NULL WHERE id = ?')
        .bind(id)
        .run()
        .then(() => undefined),
    );
    return sinImagen();
  };
  if (res.status >= 500) return sinImagen();
  if (!res.ok || !TIPOS_IMAGEN.test(tipo) || largo > MAX_IMAGEN) return olvidar();
  const cuerpo = await res.arrayBuffer();
  if (cuerpo.byteLength > MAX_IMAGEN || cuerpo.byteLength < 500) return olvidar();
  const salida = new Response(cuerpo, {
    headers: {
      'Content-Type': tipo,
      'Cache-Control': 'public, max-age=604800',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Robots-Tag': 'noindex',
      'Cross-Origin-Resource-Policy': 'same-origin',
    },
  });
  ctx.waitUntil(cache.put(clave, salida.clone()));
  return salida;
}

// ---------- Reloj principal de las seis ediciones ----------
// El Cron Trigger lanza el workflow «Edición» con slot «auto». El token (permiso solo de Actions sobre stark-os) es un secreto del Worker.

export async function dispararEdicion(env: Env): Promise<{ ok: boolean; detalle: string }> {
  const ahora = new Date().toISOString();
  if (!env.GH_DISPATCH_TOKEN) {
    await env.DB.prepare(GUARDAR_CLAVE).bind('ultimo_disparo', `${ahora} · sin token: queda el reloj de respaldo de GitHub`).run();
    return { ok: false, detalle: 'sin_token' };
  }
  let detalle = '';
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const res = await fetch(`${env.GITHUB_API ?? 'https://api.github.com'}/repos/${env.GITHUB_REPO}/actions/workflows/edicion.yml/dispatches`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.GH_DISPATCH_TOKEN}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'User-Agent': 'STARK-OS-worker',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({ ref: 'main', inputs: { slot: 'auto' } }),
      });
      if (res.status === 204 || res.ok) {
        await env.DB.prepare(GUARDAR_CLAVE).bind('ultimo_disparo', `${ahora} · ok (intento ${intento})`).run();
        return { ok: true, detalle: 'ok' };
      }
      detalle = `HTTP ${res.status}`;
      if (res.status === 401 || res.status === 403 || res.status === 404) break; // token inválido o sin permiso: no insistir
    } catch (err) {
      detalle = err instanceof Error ? err.message : 'error de red';
    }
    await new Promise((r) => setTimeout(r, 4000 * intento));
  }
  await env.DB.prepare(GUARDAR_CLAVE).bind('ultimo_disparo', `${ahora} · falló: ${detalle}`).run();
  console.error(JSON.stringify({ level: 'error', evento: 'disparo_edicion', detalle }));
  return { ok: false, detalle };
}
