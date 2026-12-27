// STARK OS 0.56 · Brújula: en qué frentes se fue tu semana. Suma minutos de enfoque (Pomodoro) e inglés, y acciones
// (pendientes completados, logros, piezas publicadas, charlas y mediciones de casos) por cada uno de los 7 frentes. Avisa si un frente clave
// queda en cero o si el inglés va por debajo de lo planificado. Todo sale de tus datos, sin IA.
import type { Env } from './env';
import { FRENTES, esFrente, type Frente } from './frentes';
import { MINUTOS_SQL } from './pomodoro';
import { datosSemana } from './ingles-extra';

export const FRENTES_CLAVE: Frente[] = ['competencia', 'prueba', 'presencia'];
type Rango = { desde: string; hasta: string; ini: string; fin: string };

/** Frente de un bloque de enfoque: el del pendiente; si no, una clase de academia es competencia; los temas de CAENE, trayectoria. */
export function frenteDeBloque(b: { frente: string | null; clase_id: string | null; tema: string | null }): Frente | null {
  if (esFrente(b.frente)) return b.frente;
  if (b.clase_id) return 'competencia';
  if (b.tema === 'estudios') return 'competencia';
  if (b.tema === 'corpcaene' || b.tema === 'caeneeducacion' || b.tema === 'ele') return 'trayectoria';
  return null;
}

export type Brujula = {
  frentes: { id: Frente; minutos: number; acciones: number }[];
  sin_frente_min: number;
  ingles: { minutos: number; plan: number };
  alertas: string[];
};

/** Arma la Brújula (pura) con los datos de la semana. */
export function armarBrujula(d: {
  bloques: { frente: string | null; clase_id: string | null; tema: string | null; m: number }[];
  acciones: { frente: string | null; n: number }[];
  ingles: { minutos: number; plan: number };
}): Brujula {
  const min = Object.fromEntries(FRENTES.map((f) => [f, 0])) as Record<Frente, number>;
  const acc = Object.fromEntries(FRENTES.map((f) => [f, 0])) as Record<Frente, number>;
  let sinFrente = 0;
  for (const b of d.bloques) {
    const f = frenteDeBloque(b);
    if (f) min[f] += b.m;
    else sinFrente += b.m;
  }
  min.competencia += d.ingles.minutos;
  for (const a of d.acciones) if (esFrente(a.frente)) acc[a.frente] += a.n;
  const nombre: Record<Frente, string> = { competencia: 'Competencia', prueba: 'Prueba', pensamiento: 'Pensamiento propio', presencia: 'Presencia', escenario: 'Escenario y docencia', red: 'Red y validación', trayectoria: 'Trayectoria ejecutiva' };
  const alertas = FRENTES_CLAVE.filter((f) => Math.round(min[f]) === 0 && acc[f] === 0).map((f) => `${nombre[f]} quedó en cero esta semana.`);
  if (d.ingles.plan > 0 && d.ingles.minutos < d.ingles.plan * 0.8) alertas.unshift(`Inglés por debajo del plan: ${Math.round(d.ingles.minutos)} de ${d.ingles.plan} min.`);
  return {
    frentes: FRENTES.map((f) => ({ id: f, minutos: Math.round(min[f]), acciones: acc[f] })),
    sin_frente_min: Math.round(sinFrente),
    ingles: { minutos: Math.round(d.ingles.minutos), plan: d.ingles.plan },
    alertas,
  };
}

export async function brujula(env: Env, r: Rango): Promise<Brujula> {
  const [bloques, pendientes, logros, piezas, charlas, ingles, mediciones, avancesOkr] = await Promise.all([
    env.DB.prepare(
      `SELECT a.frente AS frente, p.clase_id AS clase_id, p.tema AS tema, COALESCE(SUM(${MINUTOS_SQL.replace(/\b(fin|inicio|pausa_ms)\b/g, 'p.$1')}), 0) AS m
       FROM pomodoro p LEFT JOIN aviso a ON a.id = p.aviso_id
       WHERE p.tipo = 'enfoque' AND p.estado = 'completado' AND p.inicio >= ?1 AND p.inicio < ?2
       GROUP BY a.frente, p.clase_id, p.tema`,
    )
      .bind(r.ini, r.fin)
      .all<{ frente: string | null; clase_id: string | null; tema: string | null; m: number }>(),
    env.DB.prepare("SELECT frente, COUNT(*) AS n FROM aviso WHERE origen = 'arc' AND frente IS NOT NULL AND completado >= ?1 AND completado < ?2 GROUP BY frente").bind(r.ini, r.fin).all<{ frente: string; n: number }>(),
    env.DB.prepare('SELECT frente, COUNT(*) AS n FROM bt_logro WHERE fecha >= ?1 AND fecha <= ?2 GROUP BY frente').bind(r.desde, r.hasta).all<{ frente: string; n: number }>(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM ex_pieza WHERE estado = 'publicado' AND fecha >= ?1 AND fecha <= ?2").bind(r.desde, r.hasta).first<{ n: number }>(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM ex_dictado WHERE fecha >= ?1 AND fecha <= ?2').bind(r.desde, r.hasta).first<{ n: number }>(),
    datosSemana(env, r.desde).catch(() => null),
    env.DB.prepare('SELECT COUNT(*) AS n FROM cs_medicion WHERE fecha >= ?1 AND fecha < ?2').bind(r.ini, r.fin).first<{ n: number }>().catch(() => null),
    // 0.59: cada avance registrado en un resultado clave cuenta como acción del frente de su objetivo.
    env.DB.prepare('SELECT o.frente AS frente, COUNT(*) AS n FROM ok_avance a JOIN ok_kr k ON k.id = a.kr_id JOIN ok_objetivo o ON o.id = k.objetivo_id WHERE o.frente IS NOT NULL AND a.creado >= ?1 AND a.creado < ?2 GROUP BY o.frente')
      .bind(r.ini, r.fin)
      .all<{ frente: string; n: number }>()
      .catch(() => ({ results: [] as { frente: string; n: number }[] })),
  ]);
  return armarBrujula({
    bloques: bloques.results,
    acciones: [...pendientes.results, ...logros.results, { frente: 'presencia', n: piezas?.n ?? 0 }, { frente: 'escenario', n: charlas?.n ?? 0 }, { frente: 'prueba', n: mediciones?.n ?? 0 }, ...avancesOkr.results],
    ingles: { minutos: ingles?.estudio_min ?? 0, plan: ingles?.plan_min ?? 0 },
  });
}
