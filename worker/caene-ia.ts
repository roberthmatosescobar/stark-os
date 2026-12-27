// STARK OS 0.60 · Inventario y portafolio de IA de CAENE (Fase B · B4).
// Inventario: cada uso de IA con su herramienta, los datos que toca, su responsable y sus controles. La clasificación
// sigue las tres categorías del Reglamento de la Ley 31814 (D.S. 115-2025-PCM): uso indebido (prohibido), riesgo alto
// (con controles) y riesgo aceptable. Es una guía para ordenar el trabajo, no una opinión legal.
// Portafolio: iniciativas por valor y esfuerzo (1 a 5), enlazadas a su uso y a su caso medido del Laboratorio.
// Todo vive en la base privada; en el código no hay ningún dato de CAENE.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { hoyLima } from './expo-util';

const iso = () => new Date().toISOString();
const limpio = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const leer = <T>(s: string, d: T): T => {
  try {
    return JSON.parse(s) as T;
  } catch {
    return d;
  }
};

export const DATOS = ['publicos', 'internos', 'personales', 'sensibles', 'clientes'] as const;
export type Dato = (typeof DATOS)[number];
/** Preguntas del cuestionario. Las tres primeras corresponden a usos indebidos; las dos siguientes, a riesgo alto. */
export const PREGUNTAS = ['manipula', 'vigila', 'biometria', 'personal', 'estudiantes', 'decide_solo'] as const;
export type Pregunta = (typeof PREGUNTAS)[number];
export const CONTROLES = ['responsable', 'revision_humana', 'base_legal', 'minimiza', 'proveedor', 'supervision', 'transparencia', 'registro'] as const;
export type Control = (typeof CONTROLES)[number];

export type Clasificacion = { reglamento: 'indebido' | 'alto' | 'aceptable'; nivel: 'alto' | 'medio' | 'bajo'; requeridos: Control[]; pendientes: Control[]; motivos: string[] };

/** Clasifica un uso (pura). Los controles requeridos crecen con el riesgo y con los datos que toca. */
export function clasificar(datos: Dato[], preguntas: Partial<Record<Pregunta, boolean>>, hechos: Control[]): Clasificacion {
  const motivos: string[] = [];
  let reglamento: Clasificacion['reglamento'] = 'aceptable';
  if (preguntas.manipula || preguntas.vigila || preguntas.biometria) {
    reglamento = 'indebido';
    if (preguntas.manipula) motivos.push('Manipula emociones o decisiones de las personas.');
    if (preguntas.vigila) motivos.push('Implica vigilancia desproporcionada.');
    if (preguntas.biometria) motivos.push('Infiere datos biométricos sensibles.');
  } else if (preguntas.personal || preguntas.estudiantes) {
    reglamento = 'alto';
    if (preguntas.personal) motivos.push('Interviene en selección, evaluación, contratación o cese de personal.');
    if (preguntas.estudiantes) motivos.push('Interviene en la evaluación o admisión de estudiantes.');
  }
  const personales = datos.includes('personales') || datos.includes('sensibles');
  const nivel: Clasificacion['nivel'] = reglamento !== 'aceptable' || datos.includes('sensibles') || (personales && preguntas.decide_solo) ? 'alto' : personales || datos.includes('clientes') ? 'medio' : 'bajo';
  if (datos.includes('sensibles')) motivos.push('Toca datos sensibles.');
  if (preguntas.decide_solo) motivos.push('Decide sin que una persona revise antes.');
  const req = new Set<Control>(['responsable', 'revision_humana']);
  if (personales) ['base_legal', 'minimiza', 'proveedor'].forEach((c) => req.add(c as Control));
  if (datos.includes('clientes')) req.add('proveedor');
  if (nivel === 'alto') ['supervision', 'transparencia', 'registro'].forEach((c) => req.add(c as Control));
  const requeridos = CONTROLES.filter((c) => req.has(c));
  return { reglamento, nivel, requeridos, pendientes: requeridos.filter((c) => !hechos.includes(c)), motivos };
}

/** Cuadrante del portafolio (pura): valor alto es 4 o 5; esfuerzo bajo es 1 o 2. */
export function cuadrante(valor: number, esfuerzo: number): 'rapida' | 'apuesta' | 'menor' | 'evitar' | 'evaluar' {
  const v = valor >= 4 ? 'alto' : valor <= 2 ? 'bajo' : 'medio';
  const e = esfuerzo <= 2 ? 'bajo' : esfuerzo >= 4 ? 'alto' : 'medio';
  if (v === 'alto' && e !== 'alto') return 'rapida';
  if (v === 'alto') return 'apuesta';
  if (v === 'bajo' && e === 'alto') return 'evitar';
  if (v === 'bajo') return 'menor';
  return 'evaluar';
}

type FilaUso = { id: number; nombre: string; herramienta: string; area: string | null; proposito: string | null; responsable: string | null; estado: string; datos: string; preguntas: string; controles: string; revisado: string | null; creado: string; actualizado: string };
type FilaIni = { id: number; nombre: string; problema: string | null; area: string | null; valor: number; esfuerzo: number; estado: string; metrica: string | null; responsable: string | null; uso_id: number | null; caso_id: number | null; creado: string; actualizado: string };

async function estado(env: Env) {
  const [usos, inis, casos] = await Promise.all([
    env.DB.prepare('SELECT * FROM ci_uso ORDER BY estado = \'retirado\', id').all<FilaUso>(),
    env.DB.prepare('SELECT * FROM ci_iniciativa ORDER BY estado = \'descartado\', valor DESC, esfuerzo, id').all<FilaIni>(),
    env.DB.prepare('SELECT id, nombre, estado FROM cs_caso ORDER BY id').all<{ id: number; nombre: string; estado: string }>().catch(() => ({ results: [] as { id: number; nombre: string; estado: string }[] })),
  ]);
  const hoy = hoyLima();
  const inventario = usos.results.map((u) => {
    const datos = leer<Dato[]>(u.datos, []);
    const preguntas = leer<Partial<Record<Pregunta, boolean>>>(u.preguntas, {});
    const controles = leer<Control[]>(u.controles, []);
    const vence = u.revisado ? new Date(Date.parse(u.revisado) + (clasificar(datos, preguntas, controles).nivel === 'alto' ? 90 : 180) * 86_400_000).toISOString().slice(0, 10) : null;
    return { ...u, datos, preguntas, controles, clasificacion: clasificar(datos, preguntas, controles), proxima_revision: vence, revision_vencida: !u.revisado || (vence !== null && vence < hoy) };
  });
  const portafolio = inis.results.map((i) => ({ ...i, cuadrante: cuadrante(i.valor, i.esfuerzo) }));
  const activos = inventario.filter((u) => u.estado !== 'retirado');
  const resumen = {
    usos: activos.length,
    alto: activos.filter((u) => u.clasificacion.nivel === 'alto').length,
    indebido: activos.filter((u) => u.clasificacion.reglamento === 'indebido').length,
    controles_pendientes: activos.reduce((s, u) => s + u.clasificacion.pendientes.length, 0),
    revisiones_vencidas: activos.filter((u) => u.revision_vencida).length,
    iniciativas: portafolio.filter((i) => i.estado !== 'descartado').length,
    con_caso: portafolio.filter((i) => i.caso_id && i.estado !== 'descartado').length,
  };
  return { inventario, portafolio, casos: casos.results, resumen };
}

const NOMBRE_CONTROL: Record<Control, string> = {
  responsable: 'Responsable asignado',
  revision_humana: 'Una persona revisa lo que produce antes de usarlo',
  base_legal: 'Base legal o consentimiento para los datos personales (Ley 29733)',
  minimiza: 'Solo usa los datos personales necesarios',
  proveedor: 'Condiciones del proveedor revisadas (no entrena con nuestros datos)',
  supervision: 'Supervisión humana capaz de detener o corregir decisiones',
  transparencia: 'Se informa antes a las personas para qué se usa y qué decide',
  registro: 'Registro actualizado de funcionamiento, fuentes de datos y lógica',
};

/** Informe en Markdown para compartir con los socios (pura). */
export function informe(d: Awaited<ReturnType<typeof estado>>, fecha: string): string {
  const R = { indebido: 'Uso indebido', alto: 'Riesgo alto', aceptable: 'Riesgo aceptable' };
  const Q = { rapida: 'Ganancia rápida', apuesta: 'Apuesta grande', menor: 'Menor', evitar: 'Evitar', evaluar: 'Por evaluar' };
  const l = [`# Inventario y portafolio de IA de CAENE`, '', `Corte: ${fecha}. Clasificación según las categorías del Reglamento de la Ley 31814; es una guía interna, no una opinión legal.`, ''];
  l.push(`**Resumen:** ${d.resumen.usos} usos activos · ${d.resumen.alto} de nivel alto · ${d.resumen.controles_pendientes} controles pendientes · ${d.resumen.iniciativas} iniciativas (${d.resumen.con_caso} con caso medido).`, '');
  l.push('## Inventario', '');
  for (const u of d.inventario.filter((x) => x.estado !== 'retirado')) {
    l.push(`### ${u.nombre}`, `- Herramienta: ${u.herramienta}${u.area ? ` · Área: ${u.area}` : ''}${u.responsable ? ` · Responsable: ${u.responsable}` : ''}`);
    l.push(`- Clasificación: ${R[u.clasificacion.reglamento]} · nivel ${u.clasificacion.nivel}`);
    if (u.clasificacion.motivos.length) l.push(`- Motivos: ${u.clasificacion.motivos.join(' ')}`);
    l.push(`- Controles pendientes: ${u.clasificacion.pendientes.length ? u.clasificacion.pendientes.map((c) => NOMBRE_CONTROL[c]).join('; ') : 'ninguno'}`, '');
  }
  l.push('## Portafolio', '', '| Iniciativa | Valor | Esfuerzo | Cuadrante | Estado |', '|---|---|---|---|---|');
  for (const i of d.portafolio.filter((x) => x.estado !== 'descartado')) l.push(`| ${i.nombre.replace(/\|/g, '/')} | ${i.valor} | ${i.esfuerzo} | ${Q[i.cuadrante]} | ${i.estado} |`);
  return l.join('\n');
}

export async function rutasCaeneIa(request: Request, env: Env, path: string): Promise<Response | null> {
  if (path !== '/api/private/inventario-ia' && !path.startsWith('/api/private/inventario-ia/')) return null;
  const m = request.method;
  if (m !== 'GET' && !sameOrigin(request)) return error(403, 'origin', 'private', 'Origen no permitido.');
  const mal = (msg: string) => error(400, 'invalido', 'private', msg);
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const ok = async (status = 200) => json({ ok: true, ...(await estado(env)) }, { surface: 'private', status });
  const ahora = iso();
  const datosDe = (v: unknown) => (Array.isArray(v) ? DATOS.filter((d) => v.includes(d)) : []);
  const controlesDe = (v: unknown) => (Array.isArray(v) ? CONTROLES.filter((c) => v.includes(c)) : []);
  const preguntasDe = (v: unknown) => {
    const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    return Object.fromEntries(PREGUNTAS.map((p) => [p, o[p] === true]));
  };
  const entero = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5 ? v : null);
  const existe = async (tabla: 'ci_uso' | 'cs_caso', id: unknown) =>
    typeof id === 'number' && Number.isInteger(id) ? !!(await env.DB.prepare(`SELECT 1 AS x FROM ${tabla} WHERE id = ?`).bind(id).first().catch(() => null)) : false;

  if (path === '/api/private/inventario-ia' && m === 'GET') return ok();
  if (path === '/api/private/inventario-ia/informe' && m === 'GET') {
    const d = await estado(env);
    return json({ ok: true, markdown: informe(d, hoyLima()) }, { surface: 'private' });
  }

  // Inventario
  if (path === '/api/private/inventario-ia/uso' && m === 'POST') {
    const b = await cuerpo();
    const nombre = limpio(b.nombre, 120);
    const herramienta = limpio(b.herramienta, 80);
    if (nombre.length < 3 || herramienta.length < 2) return mal('Escribe qué uso es y qué herramienta usa.');
    const est = ['propuesto', 'piloto', 'en_uso', 'retirado'].includes(b.estado as string) ? (b.estado as string) : 'en_uso';
    await env.DB.prepare('INSERT INTO ci_uso (nombre, herramienta, area, proposito, responsable, estado, datos, preguntas, controles, revisado, creado, actualizado) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(nombre, herramienta, limpio(b.area, 60) || null, limpio(b.proposito, 500) || null, limpio(b.responsable, 80) || null, est, JSON.stringify(datosDe(b.datos)), JSON.stringify(preguntasDe(b.preguntas)), JSON.stringify(controlesDe(b.controles)), hoyLima(), ahora, ahora)
      .run();
    return ok(201);
  }
  const mu = path.match(/^\/api\/private\/inventario-ia\/uso\/(\d{1,9})$/);
  if (mu && (m === 'PATCH' || m === 'DELETE')) {
    const id = Number(mu[1]);
    if (!(await existe('ci_uso', id))) return error(404, 'no_existe', 'private', 'Ese uso no existe.');
    if (m === 'DELETE') {
      await env.DB.batch([env.DB.prepare('UPDATE ci_iniciativa SET uso_id = NULL WHERE uso_id = ?').bind(id), env.DB.prepare('DELETE FROM ci_uso WHERE id = ?').bind(id)]);
      return ok();
    }
    const b = await cuerpo();
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, max] of [['nombre', 120], ['herramienta', 80], ['area', 60], ['proposito', 500], ['responsable', 80]] as const)
      if (k in b) {
        const v = limpio(b[k], max);
        if ((k === 'nombre' || k === 'herramienta') && v.length < 2) return mal('El nombre y la herramienta no pueden quedar vacíos.');
        sets.push(`${k} = ?`), vals.push(v || null);
      }
    if ('estado' in b) {
      if (!['propuesto', 'piloto', 'en_uso', 'retirado'].includes(b.estado as string)) return mal('Estado no válido.');
      sets.push('estado = ?'), vals.push(b.estado);
    }
    if ('datos' in b) sets.push('datos = ?'), vals.push(JSON.stringify(datosDe(b.datos)));
    if ('preguntas' in b) sets.push('preguntas = ?'), vals.push(JSON.stringify(preguntasDe(b.preguntas)));
    if ('controles' in b) sets.push('controles = ?'), vals.push(JSON.stringify(controlesDe(b.controles)));
    if (b.revisado === true || 'controles' in b || 'preguntas' in b) sets.push('revisado = ?'), vals.push(hoyLima());
    if (!sets.length) return mal('Nada que cambiar.');
    await env.DB.prepare(`UPDATE ci_uso SET ${sets.join(', ')}, actualizado = ? WHERE id = ?`).bind(...vals, ahora, id).run();
    return ok();
  }

  // Portafolio
  const leerIni = async (b: Record<string, unknown>, parcial: boolean) => {
    const out: Record<string, unknown> = {};
    if (!parcial || 'nombre' in b) {
      const v = limpio(b.nombre, 120);
      if (v.length < 3) return 'Escribe el nombre de la iniciativa.';
      out.nombre = v;
    }
    for (const [k, max] of [['problema', 500], ['area', 60], ['metrica', 200], ['responsable', 80]] as const) if (k in b) out[k] = limpio(b[k], max) || null;
    for (const k of ['valor', 'esfuerzo'] as const)
      if (!parcial || k in b) {
        const v = entero(b[k]);
        if (v === null) return `${k === 'valor' ? 'El valor' : 'El esfuerzo'} va de 1 a 5.`;
        out[k] = v;
      }
    if ('estado' in b) {
      if (!['idea', 'evaluando', 'piloto', 'escalado', 'descartado'].includes(b.estado as string)) return 'Estado no válido.';
      out.estado = b.estado;
    }
    if ('uso_id' in b) {
      if (b.uso_id !== null && !(await existe('ci_uso', b.uso_id))) return 'Ese uso del inventario no existe.';
      out.uso_id = b.uso_id;
    }
    if ('caso_id' in b) {
      if (b.caso_id !== null && !(await existe('cs_caso', b.caso_id))) return 'Ese caso del Laboratorio no existe.';
      out.caso_id = b.caso_id;
    }
    return out;
  };
  if (path === '/api/private/inventario-ia/iniciativa' && m === 'POST') {
    const r = await leerIni(await cuerpo(), false);
    if (typeof r === 'string') return mal(r);
    const ks = Object.keys(r);
    await env.DB.prepare(`INSERT INTO ci_iniciativa (${ks.join(', ')}, creado, actualizado) VALUES (${ks.map(() => '?').join(', ')}, ?, ?)`).bind(...ks.map((k) => r[k]), ahora, ahora).run();
    return ok(201);
  }
  const mi = path.match(/^\/api\/private\/inventario-ia\/iniciativa\/(\d{1,9})$/);
  if (mi && (m === 'PATCH' || m === 'DELETE')) {
    const id = Number(mi[1]);
    const f = await env.DB.prepare('SELECT id FROM ci_iniciativa WHERE id = ?').bind(id).first();
    if (!f) return error(404, 'no_existe', 'private', 'Esa iniciativa no existe.');
    if (m === 'DELETE') {
      await env.DB.prepare('DELETE FROM ci_iniciativa WHERE id = ?').bind(id).run();
      return ok();
    }
    const r = await leerIni(await cuerpo(), true);
    if (typeof r === 'string') return mal(r);
    const ks = Object.keys(r);
    if (!ks.length) return mal('Nada que cambiar.');
    await env.DB.prepare(`UPDATE ci_iniciativa SET ${ks.map((k) => `${k} = ?`).join(', ')}, actualizado = ? WHERE id = ?`).bind(...ks.map((k) => r[k]), ahora, id).run();
    return ok();
  }
  return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
}
