// ARC en Telegram (0.11.3): textos claros y detallados.
// Fichas de pendientes, listas (/pendientes, /hoy, /semana) con botones ✓ por número, y fechas en palabras.
import type { Env } from './env';
import { ETIQUETA_REPETIR, previosDe, type FilaAviso } from './avisos';
import { PRIORIDADES, TEMAS, horarios } from './arc-texto';

const MIN = 60_000;
const ZONA = 'America/Lima';
const fmtClave = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' });
const fmtHora = new Intl.DateTimeFormat('es-PE', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: false });
const fmtCorto = new Intl.DateTimeFormat('es-PE', { timeZone: ZONA, weekday: 'short', day: 'numeric', month: 'short' });
const fmtLargo = new Intl.DateTimeFormat('es-PE', { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long' });

const clave = (ms: number) => fmtClave.format(new Date(ms));
const hora = (ms: number) => fmtHora.format(new Date(ms));
const sinPunto = (t: string) => t.replace(/[.,]/g, '');
const mayuscula = (t: string) => t[0].toUpperCase() + t.slice(1);
/** «viernes 11 de diciembre» */
export const diaLargo = (ms: number) => fmtLargo.format(new Date(ms)).replace(',', '');
const DIA = 86_400_000;

/** «hoy a las 09:00», «mañana a las 10:00», «ayer a las 18:30», «el sáb 19 dic a las 15:00». */
export function cuando(ms: number, ahora: number): string {
  const d = clave(ms);
  const h = `a las ${hora(ms)}`;
  if (d === clave(ahora)) return `hoy ${h}`;
  if (d === clave(ahora + DIA)) return `mañana ${h}`;
  if (d === clave(ahora - DIA)) return `ayer ${h}`;
  return `el ${sinPunto(fmtCorto.format(new Date(ms)))} ${h}`;
}

/** «15 min», «4 h 24 min», «3 días». */
export function duracion(ms: number): string {
  const m = Math.max(1, Math.round(Math.abs(ms) / MIN));
  if (m < 60) return `${m} min`;
  if (m < 1440) return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
  const d = Math.round(m / 1440);
  return `${d} ${d === 1 ? 'día' : 'días'}`;
}

/** «(en 4 h 24 min)» o «(hace 2 h)». */
export const distancia = (ms: number, ahora: number) => (ms >= ahora ? `en ${duracion(ms - ahora)}` : `hace ${duracion(ahora - ms)}`);

const repeticion = (r: NonNullable<FilaAviso['repetir']>) => `↻ Se repite ${ETIQUETA_REPETIR[r]}, hasta que lo cierres`;

export interface Ficha {
  titulo: string;
  tema: FilaAviso['tema'];
  prioridad?: FilaAviso['prioridad'];
  detalle?: string | null;
  evento: string | null;
  previos?: string;
  repetir?: FilaAviso['repetir'];
  subtareas?: { hechas: number; total: number };
}

/** Líneas de detalle de un pendiente: tema y prioridad, cuándo, avisos, nota, subtareas y repetición. */
export function detalleFicha(f: Ficha, ahora: number, opciones: { avisos?: boolean; sangria?: string; sinFecha?: boolean } = {}): string[] {
  const s = opciones.sangria ?? '';
  const lineas: string[] = [];
  const etiquetas = [f.tema ? `${TEMAS[f.tema].icono} ${TEMAS[f.tema].nombre}` : null, f.prioridad ? `${PRIORIDADES[f.prioridad].icono} ${PRIORIDADES[f.prioridad].nombre}` : null].filter(Boolean);
  if (etiquetas.length) lineas.push(etiquetas.join(' · '));
  if (f.evento) {
    const ev = Date.parse(f.evento);
    lineas.push(ev < ahora ? `🕘 Era para ${cuando(ev, ahora)} (${distancia(ev, ahora)})` : `🕘 ${mayuscula(cuando(ev, ahora))} (${distancia(ev, ahora)})`);
    if (opciones.avisos && ev >= ahora) {
      // Avisos previos que aún no salen (con su día si no es el mismo del compromiso) y el de la hora exacta.
      const previos = horarios(ev, previosDe({ previos: f.previos ?? '[]' } as FilaAviso))
        .filter((t) => t >= ahora && t < ev)
        .map((t) => (clave(t) === clave(ev) ? `a las ${hora(t)}` : cuando(t, ahora)));
      lineas.push(`🔔 Te aviso ${previos.length ? `${previos.join(', ')} y ` : ''}a la hora exacta`);
    }
  } else if (opciones.sinFecha !== false) lineas.push('📥 Sin fecha (aún no tiene día)');
  if (f.detalle) lineas.push(`📝 ${f.detalle}`);
  if (f.subtareas?.total) lineas.push(`☑️ Subtareas: ${f.subtareas.hechas} de ${f.subtareas.total} hechas`);
  if (f.repetir) lineas.push(repeticion(f.repetir));
  return lineas.map((l) => s + l);
}

// ── Listas ────────────────────────────────────────────────────────────────────
export type Modo = 'p' | 'h' | 's'; // /pendientes, /hoy, /semana
const MAX_NUMERADOS = 20;

type FilaLista = FilaAviso & { hechas: number; total: number };

/** Lista de pendientes para Telegram, con un botón ✓ por cada número. */
export async function lista(env: Env, modo: Modo, ahora: number, nota?: string): Promise<{ text: string; reply_markup: unknown }> {
  const { results } = await env.DB.prepare(
    `SELECT a.*, (SELECT COUNT(*) FROM aviso_subtarea s WHERE s.aviso_id = a.id AND s.hecho = 1) AS hechas,
            (SELECT COUNT(*) FROM aviso_subtarea s WHERE s.aviso_id = a.id) AS total
     FROM aviso a WHERE a.origen = 'arc' AND a.estado IN ('pendiente', 'enviando', 'enviado', 'fallido')`,
  ).all<FilaLista>();
  const hoy = clave(ahora);
  const manana = clave(ahora + DIA);
  const finSemana = clave(ahora + 6 * DIA);
  const porHora = (a: FilaLista, b: FilaLista) => a.evento!.localeCompare(b.evento!) || b.prioridad - a.prioridad;
  const conFecha = results.filter((r) => r.evento).sort(porHora);
  const vencidos = conFecha.filter((r) => Date.parse(r.evento!) < ahora);
  const futuros = conFecha.filter((r) => Date.parse(r.evento!) >= ahora);
  const deHoy = futuros.filter((r) => clave(Date.parse(r.evento!)) === hoy);
  const deManana = futuros.filter((r) => clave(Date.parse(r.evento!)) === manana);
  const semana = futuros.filter((r) => {
    const d = clave(Date.parse(r.evento!));
    return d > manana && d <= finSemana;
  });
  const despues = futuros.filter((r) => clave(Date.parse(r.evento!)) > finSemana);
  const sinFecha = results.filter((r) => !r.evento).sort((a, b) => b.prioridad - a.prioridad || b.creado.localeCompare(a.creado));

  const grupos: { titulo: string; nota?: string; filas: FilaLista[] }[] = [];
  if (modo !== 's' && vencidos.length)
    grupos.push({ titulo: `⚠️ VENCIDOS · ${vencidos.length}`, nota: 'Ya pasó su hora y no los marcaste como hechos.', filas: vencidos });
  if (modo !== 's') grupos.push({ titulo: `📅 HOY · ${deHoy.length}`, filas: deHoy });
  if (modo === 'p' || modo === 's') {
    if (modo === 's') {
      // La semana, día por día.
      for (let i = 0; i < 7; i++) {
        const d = clave(ahora + i * DIA);
        const filas = futuros.filter((r) => clave(Date.parse(r.evento!)) === d);
        if (filas.length) grupos.push({ titulo: `📅 ${mayuscula(i === 0 ? 'hoy' : i === 1 ? 'mañana' : diaLargo(ahora + i * DIA)).toUpperCase()} · ${filas.length}`, filas });
      }
    } else {
      if (deManana.length) grupos.push({ titulo: `🌅 MAÑANA · ${deManana.length}`, filas: deManana });
      if (semana.length) grupos.push({ titulo: `🗓 ESTA SEMANA · ${semana.length}`, filas: semana });
      if (despues.length) grupos.push({ titulo: `🔭 MÁS ADELANTE · ${despues.length}`, filas: despues });
      if (sinFecha.length) grupos.push({ titulo: `📥 SIN FECHA · ${sinFecha.length}`, nota: 'Anotados sin día. Ponles fecha en ARC cuando quieras.', filas: sinFecha });
    }
  }

  const titulos: Record<Modo, string> = { p: '📋 Todos tus pendientes', h: '📋 Tus pendientes de hoy', s: '📋 Tu semana' };
  const partes: string[] = [];
  if (nota) partes.push(nota);
  partes.push(`${titulos[modo]}\n${mayuscula(diaLargo(ahora))} · ${hora(ahora)}`);
  if (!grupos.some((g) => g.filas.length)) {
    grupos.length = 0;
    partes.push(
      modo === 's'
        ? 'No tienes nada programado para los próximos 7 días. 🙌'
        : modo === 'h'
          ? 'No tienes nada vencido ni nada para hoy. 🙌\nEscribe /semana para ver lo que viene, o /nuevo para anotar algo.'
          : 'No tienes pendientes abiertos. 🙌\nEscribe /nuevo o cuéntame qué quieres recordar.',
    );
  }
  const numerados: FilaLista[] = [];
  let ocultos = 0;
  for (const g of grupos) {
    const bloque = [g.titulo];
    if (g.nota) bloque.push(g.nota);
    if (!g.filas.length) bloque.push('Nada para hoy. 🙌');
    for (const r of g.filas) {
      if (numerados.length >= MAX_NUMERADOS) {
        ocultos++;
        continue;
      }
      numerados.push(r);
      bloque.push('');
      bloque.push(`${numerados.length}) ${r.titulo}`);
      bloque.push(
        ...detalleFicha({ ...r, subtareas: { hechas: r.hechas, total: r.total } }, ahora, { avisos: true, sangria: '     ', sinFecha: false }),
      );
    }
    partes.push(bloque.join('\n'));
  }
  if (ocultos) partes.push(`… y ${ocultos} más. Míralos todos en ARC.`);
  if (numerados.length) partes.push('👇 Toca ✓ con el número para marcarlo como hecho.');

  const filasBotones: { text: string; callback_data?: string; url?: string }[][] = [];
  for (let i = 0; i < numerados.length; i += 5)
    filasBotones.push(numerados.slice(i, i + 5).map((r, j) => ({ text: `✓ ${i + j + 1}`, callback_data: `l:${modo}:${r.id}` })));
  const otros: Record<Modo, { text: string; callback_data: string }[]> = {
    p: [
      { text: '📅 Solo hoy', callback_data: 'v:h' },
      { text: '🗓 Semana', callback_data: 'v:s' },
    ],
    h: [
      { text: '🗓 Semana', callback_data: 'v:s' },
      { text: '📋 Todos', callback_data: 'v:p' },
    ],
    s: [
      { text: '📅 Solo hoy', callback_data: 'v:h' },
      { text: '📋 Todos', callback_data: 'v:p' },
    ],
  };
  filasBotones.push([...otros[modo], { text: '🔄', callback_data: `v:${modo}` }]);
  if (env.APP_URL?.startsWith('https://')) filasBotones.push([{ text: '📱 Abrir ARC en STARK OS', url: `${env.APP_URL}/arc` }]);
  return { text: partes.join('\n\n').slice(0, 4090), reply_markup: { inline_keyboard: filasBotones } };
}
