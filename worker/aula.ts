// Aula 2.0 (0.40). PRIVADO.
// - Repaso diario unificado: tarjetas de las clases SEA/SAI 2.0, del inglés y de CHRONOS, en una sola cola.
// - Las tarjetas de SEA/SAI entran al repaso cuando tú las añades desde la clase (no antes).
// - «Empezar de cero»: copia fiel del progreso en ac_archivo y luego lo limpia. Nada se pierde y nada se inventa.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import { fechaLima, siguienteRepaso, sumarDias } from './ingles-calculo';
import { PATRON_CLASE } from './programas';
import { tarjetasDeClase } from './clase2';

const iso = () => new Date().toISOString();
const FILAS_POR_PARTE = 200;

/** Qué se archiva por academia. Se conservan: el contenido de las clases, los Pomodoros, las grabaciones del
 *  laboratorio de voz y las prácticas del laboratorio de IA (son tu historial real), y el cuaderno de inglés. */
export const ARCHIVABLE: Record<'SEA' | 'SAI' | 'ENG', { tabla: string; donde: string }[]> = {
  SEA: [
    { tabla: 'ea_progreso', donde: "clase_id LIKE 'SEA-%'" },
    { tabla: 'ea_nota', donde: "clase_id LIKE 'SEA-%'" },
    { tabla: 'ac_tarjeta', donde: "clase_id LIKE 'SEA-%'" },
  ],
  SAI: [
    { tabla: 'ea_progreso', donde: "clase_id LIKE 'SAI-%'" },
    { tabla: 'ea_nota', donde: "clase_id LIKE 'SAI-%'" },
    { tabla: 'ac_tarjeta', donde: "clase_id LIKE 'SAI-%'" },
  ],
  ENG: [
    { tabla: 'in_progreso', donde: '1 = 1' },
    { tabla: 'in_intento', donde: '1 = 1' },
    { tabla: 'in_error', donde: '1 = 1' },
    { tabla: 'in_tarjeta', donde: "leccion_id != 'CUADERNO'" },
    { tabla: 'in_sesion', donde: '1 = 1' },
    { tabla: 'in_toma', donde: '1 = 1' },
    { tabla: 'in_cursor', donde: '1 = 1' },
    { tabla: 'in_inmersion', donde: '1 = 1' },
    { tabla: 'in_lectura_hecha', donde: '1 = 1' },
    { tabla: 'in_resumen_semanal', donde: '1 = 1' },
  ],
};

/** Fecha desde la que cuentan los Pomodoros de cada academia (tras «empezar de cero»). */
export async function reinicioDe(env: Env, programa: 'SEA' | 'SAI' | 'ENG'): Promise<string | null> {
  const f = await env.DB.prepare("SELECT valor FROM sistema_estado WHERE clave = 'aula_reinicio'").first<{ valor: string }>();
  if (!f) return null;
  return (JSON.parse(f.valor) as Record<string, string>)[programa] ?? null;
}

export async function archivarAcademias(env: Env, academias: ('SEA' | 'SAI' | 'ENG')[], ahora = iso()) {
  const lote = crypto.randomUUID();
  const resumen: Record<string, number> = {};
  for (const a of academias)
    for (const { tabla, donde } of ARCHIVABLE[a]) {
      const filas = (await env.DB.prepare(`SELECT * FROM ${tabla} WHERE ${donde}`).all<Record<string, unknown>>()).results;
      const clave = `${a}:${tabla}`;
      resumen[clave] = filas.length;
      if (!filas.length) continue;
      const ops = [];
      for (let i = 0, parte = 0; i < filas.length; i += FILAS_POR_PARTE, parte++) {
        const trozo = filas.slice(i, i + FILAS_POR_PARTE);
        ops.push(
          env.DB.prepare('INSERT INTO ac_archivo (id, lote, creado, tabla, parte, filas, datos) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)').bind(
            crypto.randomUUID(),
            lote,
            ahora,
            clave,
            parte,
            trozo.length,
            JSON.stringify(trozo),
          ),
        );
      }
      // Copia y limpieza en el mismo lote: si algo falla, no se borra nada.
      ops.push(env.DB.prepare(`DELETE FROM ${tabla} WHERE ${donde}`));
      await env.DB.batch(ops);
    }
  const previo = await env.DB.prepare("SELECT valor FROM sistema_estado WHERE clave = 'aula_reinicio'").first<{ valor: string }>();
  const reinicio = { ...(previo ? (JSON.parse(previo.valor) as Record<string, string>) : {}), ...Object.fromEntries(academias.map((a) => [a, ahora])) };
  await env.DB.prepare(
    `INSERT INTO sistema_estado (clave, valor, actualizado) VALUES ('aula_reinicio', ?1, ?2)
     ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado`,
  )
    .bind(JSON.stringify(reinicio), ahora)
    .run();
  return { lote, creado: ahora, resumen };
}

export async function rutasAula(request: Request, env: Env, path: string): Promise<Response | null> {
  if (!path.startsWith('/api/private/aula/')) return null;
  if (request.method !== 'GET' && !sameOrigin(request)) return error(403, 'forbidden_origin', 'private', 'Origen no permitido.');
  const ok = (d: Record<string, unknown>, status = 200) => json({ ok: true, ...d }, { status, surface: 'private' });
  const invalido = (m: string) => error(400, 'invalid', 'private', m);
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const hoy = fechaLima();

  // Repaso de hoy: tarjetas vencidas de SEA/SAI (se responden aquí) y cuántas del inglés y de CHRONOS esperan en su propia pantalla.
  if (path === '/api/private/aula/repaso' && request.method === 'GET') {
    const ac = await env.DB.prepare('SELECT id, clase_id, frente, reverso, paso, vence FROM ac_tarjeta WHERE vence <= ?1 ORDER BY vence, id LIMIT 100').bind(hoy).all();
    const prox = await env.DB.prepare('SELECT MIN(vence) AS proxima, COUNT(*) AS n FROM ac_tarjeta WHERE vence > ?1').bind(hoy).first<{ proxima: string | null; n: number }>();
    const ing = await env.DB.prepare('SELECT COUNT(*) AS n FROM in_tarjeta WHERE vence <= ?1').bind(hoy).first<{ n: number }>();
    const chr = await env.DB.prepare('SELECT COUNT(*) AS n FROM ch_repaso WHERE vence <= ?1').bind(hoy).first<{ n: number }>();
    return ok({
      hoy,
      tarjetas: ac.results,
      por_academia: {
        SEA: ac.results.filter((t: any) => String(t.clase_id).startsWith('SEA')).length,
        SAI: ac.results.filter((t: any) => String(t.clase_id).startsWith('SAI')).length,
        ENG: ing?.n ?? 0,
        CHRONOS: chr?.n ?? 0,
      },
      proxima: prox?.proxima ?? null,
      programadas: prox?.n ?? 0,
    });
  }

  // Responder una tarjeta SEA/SAI. Tú volteas y calificas: «autonomo» (la sabía), «ayuda» (dudé) o «fallo».
  const mResp = /^\/api\/private\/aula\/tarjeta\/(.+)$/.exec(path);
  if (mResp && request.method === 'POST') {
    const t = await env.DB.prepare('SELECT * FROM ac_tarjeta WHERE id = ?1').bind(decodeURIComponent(mResp[1])).first<Record<string, any>>();
    if (!t) return error(404, 'not_found', 'private', 'La tarjeta no existe.');
    const b = await cuerpo();
    if (b.resultado !== 'autonomo' && b.resultado !== 'ayuda' && b.resultado !== 'fallo') return invalido('Resultado no válido.');
    const n = siguienteRepaso({ paso: t.paso, vence: t.vence }, hoy, b.resultado);
    const acierto = b.resultado === 'autonomo' ? 1 : 0;
    await env.DB.prepare('UPDATE ac_tarjeta SET paso = ?1, vence = ?2, ultima = ?3, aciertos = aciertos + ?4, fallos = fallos + ?5 WHERE id = ?6')
      .bind(n.paso, n.vence, hoy, acierto, b.resultado === 'fallo' ? 1 : 0, t.id)
      .run();
    return ok({ vence: n.vence, otra_vez_hoy: n.otraVezHoy });
  }

  // Añadir al repaso las tarjetas de una clase 2.0 (todas o solo las indicadas). Actualiza el texto si la clase cambió.
  const mAct = new RegExp(`^/api/private/aula/clase/(${PATRON_CLASE})/tarjetas$`).exec(path);
  if (mAct && request.method === 'POST') {
    const clase = await env.DB.prepare('SELECT markdown FROM ea_clase WHERE id = ?1 AND vigente = 1').bind(mAct[1]).first<{ markdown: string }>();
    if (!clase) return error(404, 'not_found', 'private', 'La clase no existe.');
    const b = await cuerpo();
    const solo = Array.isArray(b.ids) ? new Set(b.ids.filter((x): x is string => typeof x === 'string')) : null;
    const tarjetas = tarjetasDeClase(clase.markdown).filter((t) => !solo || solo.has(t.id));
    if (!tarjetas.length) return invalido('Esta clase no tiene tarjetas del formato 2.0.');
    await env.DB.batch(
      tarjetas.map((t) =>
        env.DB.prepare(
          `INSERT INTO ac_tarjeta (id, clase_id, frente, reverso, paso, vence, introducida) VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6)
           ON CONFLICT(id) DO UPDATE SET frente = excluded.frente, reverso = excluded.reverso`,
        ).bind(`${mAct[1]}|${t.id}`, mAct[1], t.frente, t.reverso, sumarDias(hoy, 1), hoy),
      ),
    );
    return ok({ añadidas: tarjetas.length, primer_repaso: sumarDias(hoy, 1) });
  }
  if (mAct && request.method === 'GET') {
    const r = await env.DB.prepare('SELECT id, vence FROM ac_tarjeta WHERE clase_id = ?1').bind(mAct[1]).all<{ id: string; vence: string }>();
    return ok({ activas: r.results.map((x) => ({ id: x.id.split('|')[1], vence: x.vence })) });
  }

  // Empezar de cero: archiva y limpia el progreso de las academias elegidas.
  if (path === '/api/private/aula/archivar' && request.method === 'POST') {
    const b = await cuerpo();
    const academias = Array.isArray(b.academias) ? [...new Set(b.academias)].filter((a): a is 'SEA' | 'SAI' | 'ENG' => a === 'SEA' || a === 'SAI' || a === 'ENG') : [];
    if (!academias.length) return invalido('Elige al menos una academia: SEA, SAI o ENG.');
    if (b.confirmar !== true) {
      const vista: Record<string, number> = {};
      for (const a of academias)
        for (const { tabla, donde } of ARCHIVABLE[a]) {
          const f = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${tabla} WHERE ${donde}`).first<{ n: number }>();
          vista[`${a}:${tabla}`] = f?.n ?? 0;
        }
      return ok({ vista_previa: vista });
    }
    return ok(await archivarAcademias(env, academias), 201);
  }
  if (path === '/api/private/aula/archivo' && request.method === 'GET') {
    const r = await env.DB.prepare('SELECT lote, MIN(creado) AS creado, tabla, SUM(filas) AS filas FROM ac_archivo GROUP BY lote, tabla ORDER BY creado DESC').all();
    const reinicio = await env.DB.prepare("SELECT valor FROM sistema_estado WHERE clave = 'aula_reinicio'").first<{ valor: string }>();
    return ok({ archivo: r.results, reinicio: reinicio ? JSON.parse(reinicio.valor) : {} });
  }
  return error(404, 'not_found', 'private', 'Ruta no encontrada.');
}
