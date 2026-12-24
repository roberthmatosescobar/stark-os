// 0.5 JARVIS (modo híbrido). Responde sobre el contenido PÚBLICO de las ediciones con el nivel gratuito de Gemini,
// citando las notas. Si no hay clave o se agota la cuota, el «motor esencial» responde con la búsqueda del archivo.
// Nunca envía a Gemini la memoria, el perfil, los seguimientos ni nada de CAENE: lo de CAENE lo responde ARGOS (argos-jarvis.ts).
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { COLUMNAS, tarjeta, type FilaArticulo } from './inteligencia';
import { responderArgos } from './argos-jarvis';

export const MODELO = 'gemini-flash-lite-latest';
export const LIMITE_DIARIO = 150;
const MAX_PREGUNTA = 1000;

type Fuente = {
  n: number;
  id: string;
  titulo: string;
  medio: string;
  url: string;
};

function fichasDe(texto: string): string | null {
  const vacias = new Set([
    'que',
    'qué',
    'como',
    'cómo',
    'para',
    'por',
    'los',
    'las',
    'del',
    'una',
    'uno',
    'con',
    'sobre',
    'esta',
    'este',
    'esto',
    'cual',
    'cuál',
    'hay',
    'son',
    'fue',
    'más',
    'mas',
    'puedo',
    'debo',
    'dame',
    'explica',
    'explícame',
    'resume',
    'noticias',
    'noticia',
  ]);
  const fichas = texto
    .normalize('NFKC')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length >= 3 && !vacias.has(t.toLowerCase()))
    .slice(0, 8);
  if (!fichas.length) return null;
  // OR entre palabras: JARVIS busca contexto amplio y luego el modelo decide qué sirve.
  return fichas.map((t) => `"${t.replace(/"/g, '')}"${t.length >= 4 ? '*' : ''}`).join(' OR ');
}

async function contexto(env: Env, pregunta: string, articuloId: string | null): Promise<FilaArticulo[]> {
  const filas: FilaArticulo[] = [];
  if (articuloId) {
    const a = await env.DB.prepare(`SELECT ${COLUMNAS} FROM articulo a WHERE a.id = ?`).bind(articuloId).first<FilaArticulo>();
    if (a) filas.push(a);
  }
  const consulta = fichasDe(pregunta);
  if (consulta) {
    const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const { results } = await env.DB.prepare(
      `SELECT ${COLUMNAS} FROM articulo_fts f JOIN articulo a ON a.id = f.id
       WHERE articulo_fts MATCH ?1 AND (a.publicado IS NULL OR a.publicado >= ?2)
       ORDER BY bm25(articulo_fts) LIMIT 8`,
    )
      .bind(consulta, desde)
      .all<FilaArticulo>();
    for (const r of results) if (!filas.some((f) => f.id === r.id)) filas.push(r);
  }
  return filas.slice(0, 8);
}

export function bloqueNota(f: FilaArticulo, n: number): string {
  const p = f.profundo ? JSON.parse(f.profundo) : null;
  return [
    `[${n}] ${f.titulo} — ${f.medio}${f.publicado ? `, ${f.publicado.slice(0, 10)}` : ''}`,
    f.resumen ? `Resumen: ${f.resumen}` : '',
    p?.ampliado ? `Detalle: ${p.ampliado}` : '',
    p?.datos?.length ? `Datos: ${p.datos.join(' | ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function gemini(
  env: Env,
  texto: string,
  { json: comoJson = false, max = 900 }: { json?: boolean; max?: number } = {},
): Promise<{ ok: true; respuesta: string } | { ok: false; motivo: 'sin_clave' | 'cuota' | 'error' }> {
  if (!env.GEMINI_API_KEY) return { ok: false, motivo: 'sin_clave' };
  try {
    const res = await fetch(`${env.GEMINI_API ?? 'https://generativelanguage.googleapis.com'}/v1beta/models/${MODELO}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: texto }] }],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: max,
          ...(comoJson ? { responseMimeType: 'application/json' } : {}),
        },
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (res.status === 429) return { ok: false, motivo: 'cuota' };
    if (!res.ok) return { ok: false, motivo: 'error' };
    const cuerpo = (await res.json()) as any;
    const respuesta = (cuerpo?.candidates?.[0]?.content?.parts ?? [])
      .map((p: any) => p.text ?? '')
      .join('')
      .trim();
    return respuesta ? { ok: true, respuesta: respuesta.slice(0, 6000) } : { ok: false, motivo: 'error' };
  } catch {
    return { ok: false, motivo: 'error' };
  }
}

function instrucciones(pregunta: string, notas: string): string {
  return `Eres JARVIS, el asistente de STARK OS para un ejecutivo en Perú que se especializa en inteligencia artificial.
Responde en español, claro y directo, en un máximo de 220 palabras.
Usa SOLO las notas de abajo. Cita cada afirmación con el número de su nota entre corchetes, por ejemplo [2].
Si las notas no alcanzan para responder, dilo con honestidad y sugiere continuar en Claude o ChatGPT. No inventes cifras, nombres ni fechas.
Puedes explicar conceptos generales para que se entienda la respuesta, marcándolos como explicación general.

Notas:
${notas || '(no hay notas relacionadas en el archivo)'}

Pregunta: ${pregunta}`;
}

function instruccionesLinkedin(nota: string): string {
  return `Escribe en español un borrador de publicación de LinkedIn (120 a 180 palabras) a partir de esta noticia, para un profesional peruano que comparte análisis sobre IA y negocios.
Estructura: una primera línea que enganche sin exagerar, qué pasó (con el dato clave), por qué importa para empresas en Perú y Latinoamérica, y una pregunta final para conversar.
Sin emojis en exceso (máximo 2), sin hashtags inventados de moda (máximo 3, relevantes), sin inventar cifras. Cita el medio al final: «Fuente: <medio>».
Es un borrador: el autor añadirá su experiencia personal.

Noticia:
${nota}`;
}

export async function usoDelDia(env: Env): Promise<number> {
  const hoy = new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
  const fila = await env.DB.prepare('SELECT valor FROM jarvis_ajuste WHERE clave = ?').bind(`uso:${hoy}`).first<{ valor: string }>();
  return Number(fila?.valor ?? 0);
}

export async function sumarUso(env: Env) {
  const hoy = new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
  await env.DB.prepare(
    `INSERT INTO jarvis_ajuste (clave, valor, actualizado) VALUES (?1, '1', ?2)
     ON CONFLICT(clave) DO UPDATE SET valor = CAST(CAST(valor AS INTEGER) + 1 AS TEXT), actualizado = ?2`,
  )
    .bind(`uso:${hoy}`, new Date().toISOString())
    .run();
}

async function guardarConversacion(env: Env, tipo: string, pregunta: string, respuesta: string, motor: string, fuentes: Fuente[], articuloId: string | null) {
  await env.DB.prepare('INSERT INTO jarvis_conversacion (creado, tipo, pregunta, respuesta, motor, fuentes, articulo_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(new Date().toISOString(), tipo, pregunta, respuesta, motor, JSON.stringify(fuentes), articuloId)
    .run();
}

const leerJson = async (request: Request): Promise<any | null> => {
  try {
    return await request.json();
  } catch {
    return null;
  }
};

export async function rutasJarvis(request: Request, env: Env, path: string): Promise<Response | null> {
  if (!path.startsWith('/api/private/jarvis')) return null;
  const metodo = request.method;
  if (metodo !== 'GET' && !sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');

  // Preguntar
  if (path === '/api/private/jarvis/preguntar' && metodo === 'POST') {
    const d = await leerJson(request);
    const pregunta = typeof d?.pregunta === 'string' ? d.pregunta.trim().slice(0, MAX_PREGUNTA) : '';
    const articuloId = typeof d?.articuloId === 'string' && /^[a-f0-9]{8,32}$/.test(d.articuloId) ? d.articuloId : null;
    if (pregunta.length < 3) return error(400, 'pregunta', 'private', 'Escribe tu pregunta.');
    // Preguntas sobre CAENE: responde ARGOS con tus datos, sin IA externa (nada de CAENE sale a Gemini).
    if (!articuloId) {
      const a = await responderArgos(env, pregunta);
      if (a) {
        await guardarConversacion(env, 'pregunta', pregunta, a.respuesta, 'argos', [], null);
        return json({ ok: true, respuesta: a.respuesta, motor: 'argos', aviso: null, fuentes: [], notas: [], enlaces: a.enlaces }, { surface: 'private' });
      }
    }
    const filas = await contexto(env, pregunta, articuloId);
    const fuentes: Fuente[] = filas.map((f, i) => ({
      n: i + 1,
      id: f.id,
      titulo: f.titulo,
      medio: f.medio,
      url: f.url,
    }));
    let motor: 'gemini' | 'esencial' = 'esencial';
    let aviso: string | null = null;
    let respuesta = '';
    if ((await usoDelDia(env)) >= LIMITE_DIARIO) aviso = 'Llegaste al límite diario de JARVIS en la app: respondo con el motor esencial.';
    else {
      const r = await gemini(env, instrucciones(pregunta, filas.map((f, i) => bloqueNota(f, i + 1)).join('\n\n')));
      if (r.ok) {
        respuesta = r.respuesta;
        motor = 'gemini';
        await sumarUso(env);
      } else
        aviso =
          r.motivo === 'cuota'
            ? 'Se agotó por ahora la cuota gratuita de Gemini: respondo con el motor esencial.'
            : r.motivo === 'sin_clave'
              ? 'JARVIS no tiene motor de IA configurado: respondo con el motor esencial.'
              : 'Gemini no respondió: respondo con el motor esencial.';
    }
    if (motor === 'esencial') {
      // Motor esencial: lo que dice el archivo, sin generar texto.
      respuesta = filas.length
        ? `Esto encontré en tus ediciones:\n${filas.map((f, i) => `[${i + 1}] ${f.titulo}${f.resumen ? ` — ${f.resumen}` : ''}`).join('\n')}`
        : 'No encontré notas sobre eso en tus ediciones de los últimos 30 días. Prueba con otras palabras o continúa en Claude o ChatGPT.';
    }
    await guardarConversacion(env, 'pregunta', pregunta, respuesta, motor, fuentes, articuloId);
    return json({ ok: true, respuesta, motor, aviso, fuentes, notas: filas.map(tarjeta) }, { surface: 'private' });
  }

  // Borrador de LinkedIn (solo a partir de la noticia, contenido público)
  if (path === '/api/private/jarvis/linkedin' && metodo === 'POST') {
    const d = await leerJson(request);
    const articuloId = typeof d?.articuloId === 'string' && /^[a-f0-9]{8,32}$/.test(d.articuloId) ? d.articuloId : null;
    if (!articuloId) return error(400, 'articulo', 'private', 'Elige una noticia.');
    const f = await env.DB.prepare(`SELECT ${COLUMNAS} FROM articulo a WHERE a.id = ?`).bind(articuloId).first<FilaArticulo>();
    if (!f) return error(404, 'not_found', 'private', 'Esa nota ya no está disponible.');
    if ((await usoDelDia(env)) >= LIMITE_DIARIO) return error(429, 'limite', 'private', 'Llegaste al límite diario de JARVIS en la app. Usa «Personalizar en Claude».');
    const r = await gemini(env, instruccionesLinkedin(bloqueNota(f, 1)));
    if (!r.ok)
      return error(
        503,
        r.motivo,
        'private',
        r.motivo === 'cuota' ? 'Se agotó por ahora la cuota gratuita de Gemini. Usa «Personalizar en Claude».' : 'No se pudo generar el borrador ahora. Usa «Personalizar en Claude».',
      );
    await sumarUso(env);
    const fuentes: Fuente[] = [{ n: 1, id: f.id, titulo: f.titulo, medio: f.medio, url: f.url }];
    await guardarConversacion(env, 'linkedin', f.titulo, r.respuesta, 'gemini', fuentes, f.id);
    return json({ ok: true, borrador: r.respuesta, fuentes }, { surface: 'private' });
  }

  // Historial
  if (path === '/api/private/jarvis/historial' && metodo === 'GET') {
    const { results } = await env.DB.prepare('SELECT id, creado, tipo, pregunta, respuesta, motor, fuentes, articulo_id FROM jarvis_conversacion ORDER BY id DESC LIMIT 40').all<any>();
    return json(
      {
        ok: true,
        conversaciones: results.map((r) => ({
          ...r,
          fuentes: JSON.parse(r.fuentes),
        })),
        usoHoy: await usoDelDia(env),
        limite: LIMITE_DIARIO,
      },
      { surface: 'private' },
    );
  }
  const borrarConv = path.match(/^\/api\/private\/jarvis\/historial\/(\d{1,9})$/);
  if (borrarConv && metodo === 'DELETE') {
    await env.DB.prepare('DELETE FROM jarvis_conversacion WHERE id = ?').bind(Number(borrarConv[1])).run();
    return json({ ok: true }, { surface: 'private' });
  }

  // Memoria
  if (path === '/api/private/jarvis/memoria' && metodo === 'GET') {
    const { results } = await env.DB.prepare('SELECT id, creado, texto FROM jarvis_memoria ORDER BY id DESC LIMIT 200').all();
    return json({ ok: true, memoria: results }, { surface: 'private' });
  }
  if (path === '/api/private/jarvis/memoria' && metodo === 'POST') {
    const d = await leerJson(request);
    const texto = typeof d?.texto === 'string' ? d.texto.trim() : '';
    if (texto.length < 2 || texto.length > 2000) return error(400, 'texto', 'private', 'Escribe entre 2 y 2000 caracteres.');
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM jarvis_memoria').first<{ n: number }>();
    if ((n?.n ?? 0) >= 200) return error(400, 'limite', 'private', 'La memoria admite hasta 200 entradas.');
    await env.DB.prepare('INSERT INTO jarvis_memoria (creado, texto) VALUES (?, ?)').bind(new Date().toISOString(), texto).run();
    return json({ ok: true }, { status: 201, surface: 'private' });
  }
  const borrarMem = path.match(/^\/api\/private\/jarvis\/memoria\/(\d{1,9})$/);
  if (borrarMem && metodo === 'DELETE') {
    await env.DB.prepare('DELETE FROM jarvis_memoria WHERE id = ?').bind(Number(borrarMem[1])).run();
    return json({ ok: true }, { surface: 'private' });
  }

  // Perfil profesional (para personalizar en Claude o ChatGPT)
  if (path === '/api/private/jarvis/perfil' && metodo === 'GET') {
    const f = await env.DB.prepare("SELECT valor, actualizado FROM jarvis_ajuste WHERE clave = 'perfil'").first<{ valor: string; actualizado: string }>();
    return json({ ok: true, perfil: f?.valor ?? '', actualizado: f?.actualizado ?? null }, { surface: 'private' });
  }
  if (path === '/api/private/jarvis/perfil' && metodo === 'PUT') {
    const d = await leerJson(request);
    const perfil = typeof d?.perfil === 'string' ? d.perfil.trim() : null;
    if (perfil === null || perfil.length > 3000) return error(400, 'perfil', 'private', 'El perfil admite hasta 3000 caracteres.');
    await env.DB.prepare("INSERT INTO jarvis_ajuste (clave, valor, actualizado) VALUES ('perfil', ?1, ?2) ON CONFLICT(clave) DO UPDATE SET valor = ?1, actualizado = ?2")
      .bind(perfil, new Date().toISOString())
      .run();
    return json({ ok: true }, { surface: 'private' });
  }

  return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
}
