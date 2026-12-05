// Banco de ideas con destino (PRIVADO): cada idea nace de una nota, un caso o de cero, y va a
// LinkedIn, a una conferencia, a un taller o a un libro. Solo al pedir un borrador de LinkedIn se envían
// a Gemini la nota pública de origen y el comentario propio (texto pensado para publicarse).
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { COLUMNAS, type FilaArticulo } from './inteligencia';
import { LIMITE_DIARIO, bloqueNota, gemini, sumarUso, usoDelDia } from './jarvis';

export const DESTINOS = ['linkedin', 'conferencia', 'taller', 'libro'] as const;
export const ESTADOS = ['idea', 'borrador', 'publicada', 'usada'] as const;
const MAX_IDEAS = 500;
const MAX_NOTA = 2000;
const MAX_BORRADOR = 3500;

type Destino = (typeof DESTINOS)[number];
type Fila = {
  id: number;
  origen_tipo: string;
  origen_id: string | null;
  titulo: string;
  url: string | null;
  medio: string | null;
  nota: string;
  destino: Destino;
  estado: string;
  borrador: string | null;
  enlace: string | null;
  creado: string;
  actualizado: string;
};

const publica = (f: Fila) => ({
  id: f.id,
  origen: { tipo: f.origen_tipo, id: f.origen_id },
  titulo: f.titulo,
  url: f.url,
  medio: f.medio,
  nota: f.nota,
  destino: f.destino,
  estado: f.estado,
  borrador: f.borrador,
  enlace: f.enlace,
  creado: f.creado,
  actualizado: f.actualizado,
});

async function listar(env: Env) {
  const { results } = await env.DB.prepare('SELECT * FROM idea ORDER BY actualizado DESC LIMIT 300').all<Fila>();
  return results.map(publica);
}

function enlaceSeguro(v: unknown): string | null {
  if (typeof v !== 'string' || !v.trim()) return null;
  try {
    const u = new URL(v.trim().slice(0, 1000));
    return u.protocol === 'https:' && !u.username && !u.password ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Cifras de un texto (sin separadores), para comprobar que el borrador no inventa números. */
export function cifras(texto: string): string[] {
  return (String(texto ?? '').match(/\d[\d.,]*\d|\d/g) ?? []).map((n) => n.replace(/[.,]/g, '').replace(/0+$/, '') || '0');
}

/** Limpia la huella de IA más visible y comprueba que cada cifra esté en la fuente o en el comentario. */
export function revisarBorrador(texto: string, permitido: string): { ok: boolean; texto: string; inventadas: string[] } {
  const limpio = texto
    .replace(/^```\w*|```$/g, '')
    .replace(/\s*—\s*/g, ', ')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/[​-‍﻿]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_BORRADOR);
  const base = new Set(cifras(permitido));
  const inventadas = [...new Set(cifras(limpio))].filter((n) => !base.has(n));
  return { ok: limpio.length >= 200 && inventadas.length === 0, texto: limpio, inventadas };
}

async function fuenteDeIdea(env: Env, f: Fila): Promise<string> {
  if (f.origen_tipo === 'articulo' && f.origen_id) {
    const a = await env.DB.prepare(`SELECT ${COLUMNAS} FROM articulo a WHERE a.id = ?`).bind(f.origen_id).first<FilaArticulo>();
    if (a) return bloqueNota(a, 1);
  }
  if (f.origen_tipo === 'caso' && f.origen_id) {
    const c = await env.DB.prepare('SELECT titulo, medio, publicado, resultado, empresa FROM caso WHERE id = ?')
      .bind(f.origen_id)
      .first<{ titulo: string; medio: string; publicado: string | null; resultado: string; empresa: string | null }>();
    if (c)
      return `[1] ${c.titulo} — ${c.medio}${c.publicado ? `, ${c.publicado.slice(0, 10)}` : ''}\nResultado reportado: ${c.resultado}${c.empresa ? `\nOrganización: ${c.empresa}` : ''}`;
  }
  return f.url ? `[1] ${f.titulo} — ${f.medio ?? ''}` : '';
}

export function instruccionesBorrador(fuente: string, nota: string, recordatorio = ''): string {
  return `Escribe un post de LinkedIn en español (Perú), en primera persona, para un profesional que se especializa en inteligencia artificial aplicada a los negocios y la transformación empresarial.
Objetivo: aportar criterio propio, no resumir la noticia.
Reglas:
- Entre 120 y 220 palabras, párrafos cortos.
- La primera línea es un gancho concreto (un dato, una tensión o una pregunta), sin «En el mundo actual» ni frases de relleno.
- Usa SOLO los hechos y cifras de la FUENTE y del COMENTARIO. No inventes números, nombres ni fechas. Menciona el medio al citar un dato.
- El COMENTARIO es la opinión del autor: constrúyelo alrededor de ella.
- Cierra con una pregunta abierta para la conversación. Máximo 3 hashtags al final. Sin emojis, sin rayas largas, sin negritas.
- Devuelve solo el texto del post.${recordatorio}

FUENTE:
${fuente || '(sin nota de origen)'}

COMENTARIO DEL AUTOR:
${nota || '(sin comentario: propone un ángulo útil para líderes empresariales)'}`;
}

async function redactar(env: Env, f: Fila): Promise<Response> {
  if (f.destino !== 'linkedin') return error(400, 'destino', 'private', 'JARVIS redacta borradores para ideas con destino LinkedIn.');
  const fuente = await fuenteDeIdea(env, f);
  if (!fuente && !f.nota.trim()) return error(400, 'vacia', 'private', 'Escribe primero tu comentario: es el corazón del post.');
  if ((await usoDelDia(env)) >= LIMITE_DIARIO) return error(429, 'limite', 'private', 'JARVIS llegó a su límite de hoy. Usa «Continuar en Claude» o «en ChatGPT».');
  const permitido = `${fuente}\n${f.nota}`;
  let revision: ReturnType<typeof revisarBorrador> | null = null;
  for (const recordatorio of ['', '\nIMPORTANTE: en el intento anterior aparecieron cifras que no están en la fuente. No escribas ningún número que no esté arriba.']) {
    const r = await gemini(env, instruccionesBorrador(fuente, f.nota, recordatorio), { max: 900 });
    await sumarUso(env);
    if (!r.ok) {
      const msg = r.motivo === 'sin_clave' ? 'JARVIS no tiene conexión con Gemini.' : r.motivo === 'cuota' ? 'Gemini agotó su cuota por ahora.' : 'Gemini no respondió.';
      return error(503, r.motivo, 'private', `${msg} Usa «Continuar en Claude» o «en ChatGPT».`);
    }
    revision = revisarBorrador(r.respuesta, permitido);
    if (revision.ok) break;
  }
  if (!revision?.ok) {
    return error(
      422,
      'cifra_no_verificada',
      'private',
      revision?.inventadas.length
        ? `El borrador incluía cifras que no están en la nota (${revision.inventadas.slice(0, 3).join(', ')}): no se guardó. Inténtalo de nuevo o continúa en Claude.`
        : 'El borrador salió incompleto: no se guardó. Inténtalo de nuevo.',
    );
  }
  const ahora = new Date().toISOString();
  await env.DB.prepare("UPDATE idea SET borrador = ?1, estado = CASE WHEN estado = 'idea' THEN 'borrador' ELSE estado END, actualizado = ?2 WHERE id = ?3")
    .bind(revision.texto, ahora, f.id)
    .run();
  return json({ ok: true, ideas: await listar(env) }, { surface: 'private' });
}

export async function rutasIdeas(request: Request, env: Env, path: string): Promise<Response | null> {
  if (!path.startsWith('/api/private/ideas')) return null;
  const metodo = request.method;
  if (metodo !== 'GET' && !sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');

  if (path === '/api/private/ideas' && metodo === 'GET') return json({ ok: true, ideas: await listar(env) }, { surface: 'private' });

  if (path === '/api/private/ideas' && metodo === 'POST') {
    let d: { origen?: { tipo?: unknown; id?: unknown }; titulo?: unknown; nota?: unknown; destino?: unknown };
    try {
      d = await request.json();
    } catch {
      return error(400, 'json', 'private', 'Solicitud inválida.');
    }
    const destino = (DESTINOS as readonly unknown[]).includes(d.destino) ? (d.destino as Destino) : 'linkedin';
    const nota = typeof d.nota === 'string' ? d.nota.trim().slice(0, MAX_NOTA) : '';
    const tipo = d.origen?.tipo;
    const oid = typeof d.origen?.id === 'string' && /^[a-f0-9]{8,32}$/.test(d.origen.id) ? d.origen.id : null;
    let titulo: string | null = null;
    let url: string | null = null;
    let medio: string | null = null;
    if (tipo === 'articulo' && oid) {
      const a = await env.DB.prepare('SELECT titulo, url, medio FROM articulo WHERE id = ?').bind(oid).first<{ titulo: string; url: string; medio: string }>();
      if (!a) return error(404, 'origen', 'private', 'Esa nota ya no está en el archivo.');
      ({ titulo, url, medio } = a);
    } else if (tipo === 'caso' && oid) {
      const c = await env.DB.prepare('SELECT titulo, url, medio FROM caso WHERE id = ?').bind(oid).first<{ titulo: string; url: string; medio: string }>();
      if (!c) return error(404, 'origen', 'private', 'Ese caso ya no está en el radar.');
      ({ titulo, url, medio } = c);
    } else if (tipo === 'libre' || tipo == null) {
      titulo = typeof d.titulo === 'string' ? d.titulo.replace(/\s+/g, ' ').trim().slice(0, 200) : null;
      if (!titulo) return error(400, 'titulo', 'private', 'Ponle un título a tu idea.');
    } else return error(400, 'origen', 'private', 'Origen inválido.');
    const origenTipo = tipo === 'articulo' || tipo === 'caso' ? tipo : 'libre';
    const total = await env.DB.prepare('SELECT COUNT(*) AS n FROM idea').first<{ n: number }>();
    if ((total?.n ?? 0) >= MAX_IDEAS) return error(400, 'limite', 'private', `Tu banco admite ${MAX_IDEAS} ideas: archiva o borra algunas.`);
    const ahora = new Date().toISOString();
    const r = await env.DB.prepare(
      `INSERT INTO idea (origen_tipo, origen_id, titulo, url, medio, nota, destino, creado, actualizado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)
       ON CONFLICT DO NOTHING RETURNING id`,
    )
      .bind(origenTipo, origenTipo === 'libre' ? null : oid, titulo, url, medio, nota, destino, ahora)
      .first<{ id: number }>();
    return json({ ok: true, creada: Boolean(r), ideas: await listar(env) }, { status: r ? 201 : 200, surface: 'private' });
  }

  const m = path.match(/^\/api\/private\/ideas\/(\d{1,9})(\/borrador)?$/);
  if (!m) return error(404, 'not_found', 'private', 'Ruta no encontrada.');
  const fila = await env.DB.prepare('SELECT * FROM idea WHERE id = ?').bind(Number(m[1])).first<Fila>();
  if (!fila) return error(404, 'idea', 'private', 'Esa idea ya no existe.');

  if (m[2] && metodo === 'POST') return redactar(env, fila);

  if (!m[2] && metodo === 'PATCH') {
    let d: { nota?: unknown; destino?: unknown; estado?: unknown; borrador?: unknown; enlace?: unknown };
    try {
      d = await request.json();
    } catch {
      return error(400, 'json', 'private', 'Solicitud inválida.');
    }
    const nota = typeof d.nota === 'string' ? d.nota.trim().slice(0, MAX_NOTA) : fila.nota;
    const destino = (DESTINOS as readonly unknown[]).includes(d.destino) ? (d.destino as Destino) : fila.destino;
    const estado = (ESTADOS as readonly unknown[]).includes(d.estado) ? (d.estado as string) : fila.estado;
    const borrador = typeof d.borrador === 'string' ? d.borrador.trim().slice(0, MAX_BORRADOR) || null : fila.borrador;
    const enlace = 'enlace' in d ? enlaceSeguro(d.enlace) : fila.enlace;
    if ('enlace' in d && d.enlace && !enlace) return error(400, 'enlace', 'private', 'El enlace debe empezar con https://');
    try {
      await env.DB.prepare('UPDATE idea SET nota = ?1, destino = ?2, estado = ?3, borrador = ?4, enlace = ?5, actualizado = ?6 WHERE id = ?7')
        .bind(nota, destino, estado, borrador, enlace, new Date().toISOString(), fila.id)
        .run();
    } catch {
      return error(409, 'duplicada', 'private', 'Ya tienes esa nota como idea con ese destino.');
    }
    return json({ ok: true, ideas: await listar(env) }, { surface: 'private' });
  }

  if (!m[2] && metodo === 'DELETE') {
    await env.DB.prepare('DELETE FROM idea WHERE id = ?').bind(fila.id).run();
    return json({ ok: true, ideas: await listar(env) }, { surface: 'private' });
  }
  return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
}
