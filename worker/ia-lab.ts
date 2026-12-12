// Laboratorio de IA (0.19). PRIVADO.
// Guarda tus prácticas con ChatGPT, Claude o Gemini: el prompt, la respuesta que pegas y tu evaluación con rúbrica.
// No se llama a ningún modelo desde aquí: trabajas en tus propias suscripciones y STARK OS guarda el registro.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { CODIGO_CLASE } from './programas';

export const MODELOS = ['chatgpt', 'claude', 'gemini', 'otro'] as const;
/** Rúbrica de 6 criterios, de 1 (insuficiente) a 3 (sólido). Total de 6 a 18, como la evaluación de la Executive. */
export const CRITERIOS = ['exactitud', 'fuentes', 'pertinencia', 'estructura', 'utilidad', 'riesgos'] as const;

const MAX_TEXTO = 40_000;
const iso = () => new Date().toISOString();

interface Fila {
  id: string;
  creado: string;
  actualizado: string;
  clase_id: string | null;
  ejercicio: string;
  modelo: string;
  prompt: string;
  respuesta: string | null;
  rubrica: string | null;
  total: number | null;
  nota: string | null;
}
const publica = (f: Fila) => ({ ...f, rubrica: f.rubrica ? (JSON.parse(f.rubrica) as Record<string, number>) : null });

/** Valida la rúbrica: solo criterios conocidos con 1, 2 o 3. Devuelve el JSON y el total (null si falta algún criterio). */
export function rubricaValida(v: unknown): { json: string | null; total: number | null } | string {
  if (v === null || v === undefined) return { json: null, total: null };
  if (typeof v !== 'object' || Array.isArray(v)) return 'La rúbrica no es válida.';
  const r: Record<string, number> = {};
  for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
    if (!(CRITERIOS as readonly string[]).includes(k)) return `Criterio desconocido: ${k}.`;
    if (n !== 1 && n !== 2 && n !== 3) return 'Cada criterio se califica con 1, 2 o 3.';
    r[k] = n;
  }
  if (!Object.keys(r).length) return { json: null, total: null };
  const completa = CRITERIOS.every((c) => c in r);
  return { json: JSON.stringify(r), total: completa ? Object.values(r).reduce((a, b) => a + b, 0) : null };
}

const texto = (v: unknown, max = MAX_TEXTO) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

export async function rutasIaLab(request: Request, env: Env, path: string): Promise<Response | null> {
  if (path !== '/api/private/ia-lab' && !path.startsWith('/api/private/ia-lab/')) return null;
  if (request.method !== 'GET' && !sameOrigin(request)) return error(403, 'forbidden_origin', 'private', 'Origen no permitido.');
  const invalido = (m: string) => error(400, 'invalid', 'private', m);
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;

  if (path === '/api/private/ia-lab' && request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM ia_practica ORDER BY creado DESC LIMIT 300').all<Fila>();
    return json({ ok: true, practicas: results.map(publica) }, { surface: 'private' });
  }

  if (path === '/api/private/ia-lab' && request.method === 'POST') {
    const b = await cuerpo();
    const prompt = texto(b.prompt);
    if (!prompt) return invalido('Escribe el prompt que usaste.');
    const modelo = typeof b.modelo === 'string' && (MODELOS as readonly string[]).includes(b.modelo) ? b.modelo : null;
    if (!modelo) return invalido('Elige el modelo: ChatGPT, Claude, Gemini u otro.');
    const ejercicio = texto(b.ejercicio, 120) ?? 'libre';
    const clase = typeof b.clase_id === 'string' && CODIGO_CLASE.test(b.clase_id) ? b.clase_id : null;
    const rub = rubricaValida(b.rubrica);
    if (typeof rub === 'string') return invalido(rub);
    const id = crypto.randomUUID();
    const ahora = iso();
    await env.DB.prepare(
      `INSERT INTO ia_practica (id, creado, actualizado, clase_id, ejercicio, modelo, prompt, respuesta, rubrica, total, nota)
       VALUES (?1, ?2, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`,
    )
      .bind(id, ahora, clase, ejercicio, modelo, prompt, texto(b.respuesta), rub.json, rub.total, texto(b.nota, 4000))
      .run();
    const fila = await env.DB.prepare('SELECT * FROM ia_practica WHERE id = ?1').bind(id).first<Fila>();
    return json({ ok: true, practica: publica(fila!) }, { status: 201, surface: 'private' });
  }

  const m = /^\/api\/private\/ia-lab\/([0-9a-f-]{36})$/.exec(path);
  if (!m) return error(404, 'not_found', 'private', 'Ruta no encontrada.');
  const fila = await env.DB.prepare('SELECT * FROM ia_practica WHERE id = ?1').bind(m[1]).first<Fila>();
  if (!fila) return error(404, 'not_found', 'private', 'La práctica no existe.');

  if (request.method === 'PATCH') {
    const b = await cuerpo();
    const cambios: Partial<Fila> = {};
    if ('respuesta' in b) cambios.respuesta = texto(b.respuesta);
    if ('nota' in b) cambios.nota = texto(b.nota, 4000);
    if ('rubrica' in b) {
      const rub = rubricaValida(b.rubrica);
      if (typeof rub === 'string') return invalido(rub);
      cambios.rubrica = rub.json;
      cambios.total = rub.total;
    }
    const n = { ...fila, ...cambios, actualizado: iso() };
    await env.DB.prepare('UPDATE ia_practica SET respuesta = ?2, nota = ?3, rubrica = ?4, total = ?5, actualizado = ?6 WHERE id = ?1')
      .bind(n.id, n.respuesta, n.nota, n.rubrica, n.total, n.actualizado)
      .run();
    return json({ ok: true, practica: publica(n) }, { surface: 'private' });
  }
  if (request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM ia_practica WHERE id = ?1').bind(m[1]).run();
    return json({ ok: true }, { surface: 'private' });
  }
  return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
}
