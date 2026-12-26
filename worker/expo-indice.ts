// EXPO · encuesta propia del Índice de Adopción de IA Empresarial (PÚBLICA solo con el enlace, sin iniciar sesión).
// Sustituye a Google Forms + CSV: quien recibe el enlace responde aquí y la respuesta entra sola al índice.
// Anónima: no pide nombre ni correo. Solo guarda una huella diaria (hash del IP con la fecha y la encuesta, imposible de
// revertir) para frenar envíos repetidos. Expone únicamente el nombre, la presentación y las preguntas.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { leerJson, hoyLima, iso } from './expo-util';
import type { Pregunta } from './expo-marca';
import { avisarExpo } from './expo-bot';

const MAX_POR_HUELLA_DIA = 3;
const MIN_SEGUNDOS = 20;
const MAX_RESPUESTAS = 5000;

const b64url = (b: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
async function sha(texto: string) {
  return b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto)));
}
/** Boleto firmado con la hora de apertura: impide respuestas instantáneas de robots sin guardar nada. */
async function boleto(env: Env, id: string, ms: number) {
  const firma = await sha(`stark-os:indice:${env.ENROLL_CODE ?? 'local'}:${id}:${ms}`);
  return `${ms}.${firma.slice(0, 22)}`;
}

type FilaEncuesta = { id: string; nombre: string; estado: string; preguntas: string };

export async function rutasIndicePublico(request: Request, env: Env, path: string): Promise<Response> {
  const m = path.match(/^\/api\/indice\/(indice-\d{4})(\/respuesta)?$/);
  if (!m) return error(404, 'not_found', 'public', 'No encontrado.');
  const e = await env.DB.prepare('SELECT id, nombre, estado, preguntas FROM ex_encuesta WHERE id = ?').bind(m[1]).first<FilaEncuesta>();
  if (!e || e.estado !== 'recoleccion') return error(404, 'cerrada', 'public', 'Esta encuesta no está recibiendo respuestas.');
  const preguntas = leerJson<Pregunta[]>(e.preguntas) ?? [];

  if (!m[2] && request.method === 'GET') {
    const [autor, intro] = await Promise.all([
      env.DB.prepare("SELECT valor FROM ex_ajuste WHERE clave = 'indice_autor'").first<{ valor: string }>(),
      env.DB.prepare("SELECT valor FROM ex_ajuste WHERE clave = 'indice_intro'").first<{ valor: string }>(),
    ]);
    return json(
      {
        ok: true,
        nombre: e.nombre,
        autor: autor?.valor ?? '',
        intro: intro?.valor ?? '',
        preguntas: preguntas.map((p) => ({ texto: p.texto, tipo: p.tipo, opciones: p.opciones })),
        boleto: await boleto(env, e.id, Date.now()),
      },
      { surface: 'public' },
    );
  }

  if (m[2] && request.method === 'POST') {
    if (!sameOrigin(request)) return error(403, 'origin', 'public', 'Origen no permitido.');
    const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    if (typeof b.sitio === 'string' && b.sitio.trim()) return json({ ok: true }, { surface: 'public' }); // trampa para robots
    const [ms, firma] = String(b.boleto ?? '').split('.');
    if (!ms || !firma || (await boleto(env, e.id, Number(ms))) !== `${ms}.${firma}`) return error(400, 'boleto', 'public', 'Vuelve a abrir el enlace de la encuesta.');
    const seg = (Date.now() - Number(ms)) / 1000;
    if (seg < MIN_SEGUNDOS) return error(400, 'rapido', 'public', 'Tómate un momento para leer cada pregunta.');
    if (seg > 6 * 3600) return error(400, 'vencido', 'public', 'El enlace se abrió hace mucho: recárgalo y vuelve a responder.');
    const r = Array.isArray(b.respuestas) ? b.respuestas : [];
    if (r.length !== preguntas.length) return error(400, 'incompleta', 'public', 'Faltan respuestas.');
    const limpias: string[] = [];
    for (let i = 0; i < preguntas.length; i++) {
      const p = preguntas[i];
      const v = String(r[i] ?? '').trim().slice(0, 1000);
      if (p.tipo === 'escala' && !/^[1-5]$/.test(v)) return error(400, 'incompleta', 'public', `Responde la pregunta ${i + 1}.`);
      if (p.tipo === 'opcion' && !p.opciones.includes(v)) return error(400, 'incompleta', 'public', `Elige una opción en la pregunta ${i + 1}.`);
      limpias.push(v);
    }
    const huella = await sha(`${request.headers.get('CF-Connecting-IP') ?? 'local'}:${e.id}:${hoyLima()}`);
    const [ya, total] = await Promise.all([
      env.DB.prepare('SELECT COUNT(*) AS n FROM ex_respuesta WHERE encuesta_id = ?1 AND huella = ?2').bind(e.id, huella).first<{ n: number }>(),
      env.DB.prepare('SELECT COUNT(*) AS n FROM ex_respuesta WHERE encuesta_id = ?').bind(e.id).first<{ n: number }>(),
    ]);
    if ((ya?.n ?? 0) >= MAX_POR_HUELLA_DIA) return error(429, 'repetida', 'public', 'Ya recibimos tus respuestas. ¡Gracias!');
    if ((total?.n ?? 0) >= MAX_RESPUESTAS) return error(409, 'llena', 'public', 'La encuesta ya cerró su recepción.');
    await env.DB.prepare("INSERT INTO ex_respuesta (encuesta_id, datos, creado, origen, huella) VALUES (?, ?, ?, 'formulario', ?)").bind(e.id, JSON.stringify(limpias), iso(), huella).run();
    const n = (total?.n ?? 0) + 1;
    if (n === 1 || n % 10 === 0)
      await avisarExpo(env, { titulo: 'EXPO · Índice', texto: n === 1 ? 'Llegó la primera respuesta de tu Índice de Adopción de IA Empresarial.' : `Tu Índice ya tiene ${n} respuestas.${n === 30 ? ' Con 30 ya puedes mostrar resultados preliminares.' : ''}`, vista: 'indice', tags: ['bar_chart'] }).catch(() => false);
    return json({ ok: true }, { status: 201, surface: 'public' });
  }
  return error(405, 'method_not_allowed', 'public', 'Método no permitido.');
}
