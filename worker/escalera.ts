// STARK OS 0.63 · Autodiagnóstico de la Escalera de la IA (Fase C · C4). Privado: solo con tu sesión.
// El contenido del método (peldaños, barandas, preguntas y próximos pasos) vive en tu base privada, no en el
// repositorio. Este módulo solo lo valida y lo entrega. Las respuestas no llegan al servidor: el cálculo ocurre en
// tu navegador y no se guarda nada.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';

export const EJES = ['p1', 'p2', 'p3', 'p4', 'A', 'B'] as const;
export type Eje = (typeof EJES)[number];
export type Contenido = {
  version: string;
  peldanos: { n: number; nombre: string; descripcion: string; paso: string }[];
  barandas: { id: 'A' | 'B'; nombre: string; descripcion: string }[];
  preguntas: { id: string; eje: Eje; texto: string }[];
  pasos: Record<Eje, string[]>;
};

const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Valida el contenido del método (pura): 4 peldaños, 2 barandas, 2 preguntas por eje y pasos por eje. */
export function validarContenido(crudo: unknown): Contenido | null {
  const o = (crudo ?? {}) as Record<string, unknown>;
  const version = txt(o.version, 40);
  if (!version || !Array.isArray(o.peldanos) || !Array.isArray(o.barandas) || !Array.isArray(o.preguntas)) return null;
  const peldanos = o.peldanos.map((p, i) => {
    const x = (p ?? {}) as Record<string, unknown>;
    return { n: i + 1, nombre: txt(x.nombre, 60), descripcion: txt(x.descripcion, 300), paso: txt(x.paso, 300) };
  });
  if (peldanos.length !== 4 || peldanos.some((p) => !p.nombre || !p.descripcion || !p.paso)) return null;
  const barandas = o.barandas.map((b) => {
    const x = (b ?? {}) as Record<string, unknown>;
    return { id: x.id as 'A' | 'B', nombre: txt(x.nombre, 60), descripcion: txt(x.descripcion, 300) };
  });
  if (barandas.length !== 2 || barandas[0].id !== 'A' || barandas[1].id !== 'B' || barandas.some((b) => !b.nombre || !b.descripcion)) return null;
  const ids = new Set<string>();
  const preguntas = o.preguntas.map((q) => {
    const x = (q ?? {}) as Record<string, unknown>;
    return { id: txt(x.id, 20), eje: x.eje as Eje, texto: txt(x.texto, 300) };
  });
  for (const q of preguntas) {
    if (!q.id || ids.has(q.id) || !EJES.includes(q.eje) || !q.texto) return null;
    ids.add(q.id);
  }
  if (preguntas.length !== 12 || EJES.some((e) => preguntas.filter((q) => q.eje === e).length !== 2)) return null;
  const pasosCrudos = (o.pasos ?? {}) as Record<string, unknown>;
  const pasos = {} as Record<Eje, string[]>;
  for (const e of EJES) {
    const lista = Array.isArray(pasosCrudos[e]) ? (pasosCrudos[e] as unknown[]).map((s) => txt(s, 300)).filter(Boolean).slice(0, 5) : [];
    if (!lista.length) return null;
    pasos[e] = lista;
  }
  return { version, peldanos, barandas, preguntas, pasos };
}

export async function leerContenido(env: Env): Promise<Contenido | null> {
  const f = await env.DB.prepare("SELECT valor FROM ex_ajuste WHERE clave = 'escalera'").first<{ valor: string }>().catch(() => null);
  if (!f) return null;
  try {
    return validarContenido(JSON.parse(f.valor));
  } catch {
    return null;
  }
}

export async function rutasEscalera(request: Request, env: Env, path: string): Promise<Response | null> {
  if (path !== '/api/private/escalera') return null;
  if (request.method === 'GET') return json({ ok: true, contenido: await leerContenido(env) }, { surface: 'private' });
  if (request.method !== 'PUT') return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
  if (!sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');
  const c = validarContenido(await request.json().catch(() => null));
  if (!c) return error(400, 'invalido', 'private', 'El contenido necesita 4 peldaños, 2 barandas, 2 preguntas por eje y pasos por eje.');
  await env.DB.prepare(
    "INSERT INTO ex_ajuste (clave, valor, actualizado) VALUES ('escalera', ?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado",
  )
    .bind(JSON.stringify(c), new Date().toISOString())
    .run();
  return json({ ok: true, contenido: c }, { surface: 'private' });
}
