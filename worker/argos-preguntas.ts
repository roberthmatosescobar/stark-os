// ARGOS 0.71 · Preguntas libres (entrega 1: facturación). Gemini solo entiende la pregunta (elige consultas) y redacta
// con lo que ARGOS calculó; las cifras siempre salen de los comprobantes. Antes de mostrar la respuesta se comprueba
// que cada número del texto esté en los resultados: si no, se muestra la respuesta armada por ARGOS sin Gemini.
import type { Env } from './env';
import { gemini } from './jarvis';
import { alMismoCorte, equivalente, esEmpresa, soles, UMBRAL_CARTERA_C, type Comprobante } from './argos-calculo';
import { hoyLima, seguimiento } from './argos';
import { buscarCorreos, resumenCorto, type CorreoHallado } from './argos-busqueda';
import { cobrosTodos, type CobroFactura } from './argos-cobranza-db';
import { comprobanteDeAdjunto } from './argos-frescura';

type Fila = Comprobante & { archivo_sha: string | null };
export const TOPE_DIA = 100;
const HERRAMIENTAS = ['facturas', 'ranking', 'empresa', 'cartera', 'totales', 'pagos', 'correos', 'documentos', 'pendientes'] as const;
/** Consultas que leen correos y seguimiento en la base (las demás trabajan sobre las facturas ya cargadas). */
const DE_CORREO = ['correos', 'documentos', 'pendientes'];
type Herramienta = (typeof HERRAMIENTAS)[number];
export interface Consulta {
  h: Herramienta;
  a: Record<string, unknown>;
}
export interface FacturaCitada {
  id: string;
  fecha: string;
  empresa: string;
  soles: number;
  /** Si se facturó en dólares: el monto en US$ sin IGV (soles es su equivalente al tipo de cambio del informe). */
  dolares?: number;
  sha: string | null;
}
/** Un correo que sostiene la respuesta (se abre en STARK OS o en el bot). */
export interface CorreoCitado {
  rid: number;
  fecha: string;
  de: string;
  asunto: string | null;
  responsables: string[];
  adjuntos: { nombre: string; sha: string | null }[];
}
/** Un documento (adjunto de un correo) que se puede ver, descargar o compartir. */
export interface DocumentoCitado {
  rid: number;
  nombre: string;
  sha: string;
  fecha: string;
  asunto: string | null;
  de: string;
}
export interface Respuesta {
  texto: string;
  facturas: FacturaCitada[];
  correos?: CorreoCitado[];
  documentos?: DocumentoCitado[];
  fuente: 'gemini' | 'argos';
  datos_desde: string | null;
  fuera?: string | null;
}

export const norm = (s: string | null | undefined) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9& ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const S = (n: number) => Math.round(n * 100) / 100;
const anioDe = (f: string) => Number(f.slice(0, 4));

/** Una factura con su base sin IGV en soles (las notas de crédito restan a su factura). */
interface Linea {
  id: string;
  fecha: string;
  grupo: string;
  nombre: string;
  soles: number;
  moneda: string;
  original: number;
  sha: string | null;
  emisor: string;
  ruc: string;
}
export interface Base {
  lineas: Linea[];
  nombres: Map<string, string>;
  alias: Map<string, string[]>;
  filas: Fila[];
  desde: string | null;
  hasta: string | null;
  /** Grupo empresarial de cada organización (si factura por una marca con varias razones sociales). */
  corp: Map<string, string>;
  corps: Map<string, string[]>;
  /** Estado de cobro y pagos con evidencia por factura (se carga solo si la pregunta es sobre pagos). */
  cobros?: Map<string, CobroFactura>;
}

export function armarBase(filas: Fila[], org: { grupo: string; nombre_comercial: string | null }[] = [], corporaciones: { nombre: string; grupo: string }[] = []): Base {
  const fe = new Map(filas.filter((f) => f.tipo === 'FE').map((f) => [f.id, f]));
  const notas = new Map<string, number>();
  for (const n of filas.filter((f) => f.tipo === 'NC' && f.referencia && fe.has(f.referencia)))
    notas.set(n.referencia!, (notas.get(n.referencia!) ?? 0) + (n.total_c - n.igv_c));
  const nombres = new Map<string, string>();
  const alias = new Map<string, string[]>();
  const lineas: Linea[] = [];
  for (const f of [...fe.values()].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    const base = f.total_c - f.igv_c - (notas.get(f.id) ?? 0);
    if (!nombres.has(f.grupo)) nombres.set(f.grupo, f.cliente);
    if (base <= 0) continue; // anulada por completo con nota de crédito: no se cuenta ni se lista
    const al = alias.get(f.grupo) ?? [];
    if (!al.includes(f.cliente)) al.push(f.cliente);
    if (!al.includes(f.ruc)) al.push(f.ruc);
    alias.set(f.grupo, al);
    lineas.push({ id: f.id, fecha: f.fecha, grupo: f.grupo, nombre: f.cliente, soles: soles(equivalente(base, f.moneda)), moneda: f.moneda, original: base / 100, sha: f.archivo_sha, emisor: f.emisor, ruc: f.ruc });
  }
  for (const o of org) if (o.nombre_comercial && alias.has(o.grupo)) {
    alias.get(o.grupo)!.push(o.nombre_comercial);
    nombres.set(o.grupo, o.nombre_comercial);
  }
  const corp = new Map<string, string>();
  const corps = new Map<string, string[]>();
  for (const c of corporaciones) {
    corp.set(c.grupo, c.nombre);
    corps.set(c.nombre, [...(corps.get(c.nombre) ?? []), c.grupo]);
  }
  return { lineas, nombres, alias, filas, desde: lineas[0]?.fecha ?? null, hasta: lineas.at(-1)?.fecha ?? null, corp, corps };
}

const VACIAS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', '&', 's', 'a', 'c', 'l', 'r', 'sac', 'saa', 'srl', 'eirl', 'sa']);
/** Sigla de un nombre: «Banco de Crédito del Perú» → bcp; «Ernst & Young Consultores» → eyc. */
const sigla = (n: string) =>
  n
    .split(' ')
    .filter((p) => p && !VACIAS.has(p))
    .map((p) => p[0])
    .join('');
/** Empresas que coinciden con lo escrito (nombre, razón social, nombre comercial o RUC). Las siglas cortas van por palabra. */
export function resolver(b: Base, texto: unknown): string[] {
  const q = norm(String(texto ?? ''));
  if (q.length < 2) return [];
  const corta = q.length <= 4 && !/\d/.test(q);
  const re = new RegExp(`(^| )${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( |$)`);
  const out: string[] = [];
  for (const [g, al] of b.alias) {
    const ok = al.some((a) => {
      const n = norm(a);
      return corta ? re.test(n) || sigla(n).startsWith(q) : n.includes(q);
    });
    if (ok || norm(g) === q) out.push(g);
  }
  // Un grupo empresarial (p. ej. «EY», «Breca») trae todas sus razones sociales. Si se nombra una razón social del grupo
  // («Minsur»), se responde solo por ella.
  for (const [nombre, gs] of b.corps) if (norm(nombre) === q) return [...gs];
  return out;
}
/** Grupos empresariales: lista y alta/baja desde el bot («/grupo Breca = Centria, Minsur»). */
export async function grupos(env: Env, texto: string): Promise<string> {
  const lista = async () => {
    const r = await env.DB.prepare('SELECT nombre, grupo FROM ar_corporacion ORDER BY nombre').all<{ nombre: string; grupo: string }>();
    if (!r.results.length) return 'Aún no hay grupos empresariales. Ejemplo: /grupo Breca = Centria, Minsur, Corporación Breca';
    const b = await cargarBase(env);
    const por = new Map<string, string[]>();
    for (const x of r.results) por.set(x.nombre, [...(por.get(x.nombre) ?? []), b.nombres.get(x.grupo) ?? x.grupo]);
    return ['Grupos empresariales (sus facturas se suman al preguntar por el grupo):', ...[...por].map(([n, gs]) => `• ${n}: ${gs.join('; ')}`)].join('\n');
  };
  const t = texto.trim();
  if (!t) return lista();
  const quitar = t.match(/^quitar\s+(.+?)\s*:\s*(.+)$/i);
  const alta = t.match(/^(.+?)\s*=\s*(.+)$/);
  if (!quitar && !alta) return 'Formato: «/grupo Breca = Centria, Minsur» para agregar, «/grupo quitar Breca: Minsur» para quitar, «/grupo» para ver la lista.';
  const [nombre, miembros] = quitar ? [quitar[1].trim(), quitar[2]] : [alta![1].trim(), alta![2]];
  if (nombre.length < 2 || nombre.length > 60) return 'El nombre del grupo debe tener entre 2 y 60 caracteres.';
  const b = await cargarBase(env);
  const hechos: string[] = [],
    dudas: string[] = [];
  for (const m of miembros.split(/[,;]| y /).map((x) => x.trim()).filter(Boolean)) {
    const gs = resolver({ ...b, corps: new Map() }, m);
    if (gs.length !== 1) {
      dudas.push(gs.length ? `«${m}» coincide con ${gs.length}: ${gs.slice(0, 4).map((g) => b.nombres.get(g)).join('; ')}` : `«${m}» no está en ARGOS`);
      continue;
    }
    if (quitar) await env.DB.prepare('DELETE FROM ar_corporacion WHERE nombre = ? AND grupo = ?').bind(nombre, gs[0]).run();
    else await env.DB.prepare('INSERT OR IGNORE INTO ar_corporacion (nombre, grupo, fuente, creado) VALUES (?,?,?,?)').bind(nombre, gs[0], 'bot de ARGOS', new Date().toISOString()).run();
    hechos.push(b.nombres.get(gs[0]) ?? gs[0]);
  }
  return [hechos.length ? `${quitar ? 'Quité de' : 'Agregué a'} ${nombre}: ${hechos.join('; ')}.` : '', dudas.length ? `Sin cambios: ${dudas.join('. ')}. Escribe una parte más precisa del nombre o el RUC.` : ''].filter(Boolean).join('\n');
}

/** Nombre con el que se reporta una organización: su grupo empresarial si lo tiene. */
const marca = (b: Base, g: string) => b.corp.get(g) ?? b.nombres.get(g) ?? g;

/** Criterio de CAENE para contar a un cliente en un año: empresa (RUC 20) con más de S/ 3,000 sin IGV facturados ese año. */
const UMBRAL = UMBRAL_CARTERA_C / 100;
const CRITERIO = 'Solo empresas con RUC 20 y más de S/ 3,000.00 sin IGV facturados en el año (grupos empresariales sumados).';
const unidadDe = (b: Base, g: string) => (b.corp.has(g) ? `corp:${b.corp.get(g)}` : g);
/** Por año, las organizaciones (o grupos empresariales) que cumplen el criterio. */
function cuentanPorAnio(b: Base): Map<number, Set<string>> {
  const suma = new Map<string, number>();
  for (const x of b.lineas) if (esEmpresa(x.ruc)) suma.set(`${anioDe(x.fecha)}|${unidadDe(b, x.grupo)}`, (suma.get(`${anioDe(x.fecha)}|${unidadDe(b, x.grupo)}`) ?? 0) + x.soles);
  const out = new Map<number, Set<string>>();
  for (const [k, v] of suma)
    if (v > UMBRAL) {
      const [y, g] = [Number(k.split('|')[0]), k.slice(k.indexOf('|') + 1)];
      (out.get(y) ?? out.set(y, new Set()).get(y)!).add(g);
    }
  return out;
}

function filtrar(b: Base, a: Record<string, unknown>) {
  let l = b.lineas;
  const grupos = a.empresa ? resolver(b, a.empresa) : null;
  if (grupos) l = l.filter((x) => grupos.includes(x.grupo));
  const anio = Number(a.anio) || null;
  if (anio) l = l.filter((x) => anioDe(x.fecha) === anio);
  const desdeA = Number(a.desde_anio) || null,
    hastaA = Number(a.hasta_anio) || null;
  if (desdeA) l = l.filter((x) => anioDe(x.fecha) >= desdeA);
  if (hastaA) l = l.filter((x) => anioDe(x.fecha) <= hastaA);
  const mes = Number(a.mes) || null;
  if (mes) l = l.filter((x) => Number(x.fecha.slice(5, 7)) === mes);
  if (typeof a.desde === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.desde)) l = l.filter((x) => x.fecha >= (a.desde as string));
  if (typeof a.hasta === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.hasta)) l = l.filter((x) => x.fecha <= (a.hasta as string));
  if (a.emisor && ['HIST', 'CC', 'CEE'].includes(String(a.emisor))) l = l.filter((x) => x.emisor === a.emisor);
  return { l, grupos };
}
const porAnio = (l: Linea[]) => {
  const m: Record<string, number> = {};
  for (const x of l) m[x.fecha.slice(0, 4)] = S((m[x.fecha.slice(0, 4)] ?? 0) + x.soles);
  return m;
};
/** Lo facturado en dólares (US$ sin IGV), por año; vacío si todo fue en soles. */
const dolaresPorAnio = (l: Linea[]) => {
  const m: Record<string, number> = {};
  for (const x of l.filter((y) => y.moneda === 'USD')) m[x.fecha.slice(0, 4)] = S((m[x.fecha.slice(0, 4)] ?? 0) + x.original);
  return Object.keys(m).length ? m : undefined;
};
const dolares = (l: Linea[]) => {
  const u = l.filter((y) => y.moneda === 'USD');
  return u.length ? S(u.reduce((s2, x) => s2 + x.original, 0)) : undefined;
};
const seguidos = (anios: number[]) => {
  let mejor = 0,
    act = 0,
    prev = -9;
  let rango: [number, number] = [0, 0],
    ini = 0;
  for (const y of anios) {
    if (y === prev + 1) act++;
    else {
      act = 1;
      ini = y;
    }
    if (act > mejor) {
      mejor = act;
      rango = [ini, y];
    }
    prev = y;
  }
  return { anios: mejor, desde: rango[0], hasta: rango[1] };
};
const cita = (x: Linea): FacturaCitada => ({ id: x.id, fecha: x.fecha, empresa: x.nombre, soles: x.soles, ...(x.moneda === 'USD' ? { dolares: S(x.original) } : {}), sha: x.sha });

/** Ejecuta una consulta. Devuelve datos (para redactar) y las facturas que la sostienen (para adjuntar). */
export function ejecutar(b: Base, c: Consulta, hoy: string): { datos: Record<string, unknown>; facturas: FacturaCitada[] } {
  const a = c.a ?? {};
  const lim = Math.min(10, Math.max(1, Number(a.limite) || 5));
  if (c.h === 'facturas') {
    const { l, grupos } = filtrar(b, a);
    if (grupos && !grupos.length) return { datos: { error: `No encontré la empresa «${a.empresa}» en ARGOS.` }, facturas: [] };
    const orden = a.orden === 'mayor' ? [...l].sort((x, y) => y.soles - x.soles) : a.orden === 'antigua' ? l : [...l].reverse();
    const items = orden.slice(0, lim);
    // Sin facturas en el periodo pedido: se da el contexto de la empresa (su última factura y los años con facturas).
    const contexto =
      !l.length && grupos?.length
        ? grupos.map((g) => {
            const ls = b.lineas.filter((x) => x.grupo === g);
            const u = ls.at(-1);
            return { empresa: b.nombres.get(g), ultima_factura: u ? { id: u.id, fecha: u.fecha, soles_sin_igv: u.soles } : null, anios_con_facturas: porAnio(ls) };
          })
        : undefined;
    return {
      datos: {
        consulta: 'facturas',
        empresas: grupos?.map((g) => b.nombres.get(g)),
        grupo_empresarial: grupos?.length ? [...new Set(grupos.map((g) => b.corp.get(g)).filter(Boolean))] : undefined,
        por_razon_social: grupos && grupos.length > 1 ? Object.fromEntries(grupos.map((g) => [b.nombres.get(g), S(l.filter((x) => x.grupo === g).reduce((s2, x) => s2 + x.soles, 0))])) : undefined,
        ...(contexto ? { sin_facturas_en_el_periodo: true, contexto } : {}),
        facturas: l.length,
        total_soles_sin_igv: S(l.reduce((s, x) => s + x.soles, 0)),
        total_dolares_sin_igv: dolares(l),
        por_anio: porAnio(l),
        dolares_por_anio: dolaresPorAnio(l),
        mostradas: items.map((x) => ({ id: x.id, fecha: x.fecha, empresa: x.nombre, soles_sin_igv: x.soles, ...(x.moneda === 'USD' ? { dolares_sin_igv: x.original } : {}) })),
      },
      facturas: items.slice(0, 5).map(cita),
    };
  }
  if (c.h === 'ranking') {
    const metrica = ['facturado', 'anios', 'anios_seguidos', 'facturas'].includes(String(a.metrica)) ? String(a.metrica) : 'facturado';
    const { l } = filtrar(b, { ...a, empresa: undefined });
    const g = new Map<string, Linea[]>();
    const cuentan = cuentanPorAnio(b);
    // Los grupos empresariales cuentan como una sola organización (todas sus razones sociales juntas). Solo empresas (RUC 20).
    for (const x of l.filter((y) => esEmpresa(y.ruc))) {
      const k = unidadDe(b, x.grupo);
      (g.get(k) ?? g.set(k, []).get(k)!).push(x);
    }
    const filas = [...g.entries()].map(([grupo, ls]) => {
      // Un año cuenta si ese año pasó el umbral de S/ 3,000 sin IGV.
      const anios = [...new Set(ls.map((x) => anioDe(x.fecha)))].filter((y) => cuentan.get(y)?.has(grupo)).sort();
      const sg = seguidos(anios);
      return {
        grupo,
        empresa: grupo.startsWith('corp:') ? grupo.slice(5) : b.nombres.get(grupo),
        ...(grupo.startsWith('corp:') ? { razones_sociales: [...new Set(ls.map((x) => b.nombres.get(x.grupo)))] } : {}),
        total_soles_sin_igv: S(ls.reduce((s, x) => s + x.soles, 0)),
        facturas: ls.length,
        anios_con_facturas: anios.length,
        anios,
        anios_seguidos: sg.anios,
        racha: sg.anios ? `${sg.desde}-${sg.hasta}` : null,
        ultima: ls.at(-1)!.fecha,
      };
    }).filter((f) => f.anios_con_facturas > 0);
    const clave = { facturado: 'total_soles_sin_igv', anios: 'anios_con_facturas', anios_seguidos: 'anios_seguidos', facturas: 'facturas' }[metrica] as 'facturas';
    filas.sort((x, y) => (y[clave] as number) - (x[clave] as number) || y.total_soles_sin_igv - x.total_soles_sin_igv);
    // Empates en el primer lugar: se nombran todos (el orden por monto no es un desempate que deba ocultarse).
    const empatados = filas.filter((f) => f[clave] === filas[0]?.[clave]).map((f) => f.empresa);
    return {
      datos: { consulta: 'ranking', metrica, criterio: CRITERIO, empresas: filas.length, ...(empatados.length > 1 ? { empatados_en_primer_lugar: empatados } : {}), top: filas.slice(0, lim).map(({ grupo, ...r }) => r) },
      facturas: [],
    };
  }
  if (c.h === 'empresa') {
    const grupos = resolver(b, a.empresa);
    if (!grupos.length) return { datos: { error: `No encontré la empresa «${a.empresa}» en ARGOS.` }, facturas: [] };
    if (grupos.length > 4) return { datos: { error: `«${a.empresa}» coincide con ${grupos.length} empresas; sé más específico.`, opciones: grupos.slice(0, 8).map((g) => b.nombres.get(g)) }, facturas: [] };
    // Si todas son de un mismo grupo empresarial, se da una sola ficha (con el detalle por razón social).
    const unidad = new Map<string, string[]>();
    for (const g of grupos) {
      const k = marca(b, g);
      unidad.set(k, [...(unidad.get(k) ?? []), g]);
    }
    const fichas = [...unidad.entries()].map(([nombre, gs]) => {
      const ls = b.lineas.filter((x) => gs.includes(x.grupo));
      const anios = [...new Set(ls.map((x) => anioDe(x.fecha)))].sort();
      const sg = seguidos(anios);
      return {
        empresa: nombre,
        ...(gs.length > 1 ? { por_razon_social: Object.fromEntries(gs.map((g) => [b.nombres.get(g), S(ls.filter((x) => x.grupo === g).reduce((s2, x) => s2 + x.soles, 0))])) } : {}),
        primera_factura: ls[0]?.fecha ?? null,
        ultima_factura: ls.at(-1) ? { id: ls.at(-1)!.id, fecha: ls.at(-1)!.fecha, soles_sin_igv: ls.at(-1)!.soles } : null,
        facturas: ls.length,
        total_soles_sin_igv: S(ls.reduce((s, x) => s + x.soles, 0)),
        total_dolares_sin_igv: dolares(ls),
        por_anio: porAnio(ls),
        dolares_por_anio: dolaresPorAnio(ls),
        anios_seguidos: sg.anios,
        racha: sg.anios ? `${sg.desde}-${sg.hasta}` : null,
        factura_este_anio: anios.includes(anioDe(hoy)),
      };
    });
    const ultimas = b.lineas.filter((x) => grupos.includes(x.grupo)).slice(-3).reverse();
    return { datos: { consulta: 'empresa', fichas }, facturas: ultimas.map(cita) };
  }
  if (c.h === 'cartera') {
    const y = Number(a.anio) || anioDe(hoy);
    const cuentan = cuentanPorAnio(b);
    const de = (anio: number) => cuentan.get(anio) ?? new Set<string>();
    const este = de(y),
      antes = de(y - 1),
      previos = new Set([...cuentan.entries()].filter(([an]) => an < y - 1).flatMap(([, gs]) => [...gs]));
    const nom = (gs: string[]) => [...new Set(gs.map((g) => (g.startsWith('corp:') ? g.slice(5) : marca(b, g))))].sort();
    const dejaron = [...antes].filter((g) => !este.has(g));
    const nuevas = [...este].filter((g) => !antes.has(g) && !previos.has(g));
    const regresan = [...este].filter((g) => !antes.has(g) && previos.has(g));
    return {
      datos: {
        consulta: 'cartera',
        anio: y,
        con_facturas: este.size,
        siguen_del_anio_anterior: [...este].filter((g) => antes.has(g)).length,
        nuevas: nom(nuevas),
        regresan: nom(regresan),
        dejaron_de_facturar: nom(dejaron),
        criterio: CRITERIO,
        nota: y === anioDe(hoy) ? `El año ${y} va en curso: «dejaron de facturar» puede cambiar.` : undefined,
      },
      facturas: [],
    };
  }
  if (c.h === 'pagos') {
    const { l, grupos } = filtrar(b, { ...a, anio: a.anio_factura ?? undefined });
    if (grupos && !grupos.length) return { datos: { error: `No encontré la empresa «${a.empresa}» en ARGOS.` }, facturas: [] };
    if (!b.cobros) return { datos: { error: 'No pude leer la cobranza ahora.' }, facturas: [] };
    const anioP = Number(a.anio_pago) || null,
      mesP = Number(a.mes_pago) || null;
    const m2 = (n: number) => S(n / 100);
    const pagos: { factura: string; empresa: string; fecha_pago: string | null; tipo: string; monto: number | null; moneda: string | null }[] = [];
    const porEstado: Record<string, number> = {};
    const porMes: Record<string, Record<string, number>> = {};
    const sinEvidencia: { id: string; fecha: string; empresa: string; monto_con_igv: number; moneda: string }[] = [];
    let conEvidencia = 0;
    for (const x of l) {
      const cf = b.cobros.get(x.id);
      if (!cf) continue;
      porEstado[cf.estado] = (porEstado[cf.estado] ?? 0) + 1;
      if (cf.pagos.some((y) => y.seguro)) conEvidencia++;
      if (cf.estado === 'sin_evidencia' || cf.estado === 'vencida' || cf.estado === 'por_vencer') sinEvidencia.push({ id: x.id, fecha: x.fecha, empresa: marca(b, x.grupo), monto_con_igv: m2(cf.esperado_c), moneda: cf.moneda });
      for (const p of cf.pagos.filter((y) => y.seguro)) {
        if (anioP && Number((p.fecha ?? '').slice(0, 4)) !== anioP) continue;
        if (mesP && Number((p.fecha ?? '').slice(5, 7)) !== mesP) continue;
        pagos.push({ factura: x.id, empresa: marca(b, x.grupo), fecha_pago: p.fecha, tipo: p.tipo === 'detraccion' ? 'detracción (Banco de la Nación)' : 'pago', monto: p.monto_c == null ? null : m2(p.monto_c), moneda: p.moneda });
        if (p.fecha && p.monto_c != null) {
          const k = p.fecha.slice(0, 7);
          porMes[k] ??= {};
          porMes[k][p.moneda ?? 'PEN'] = S((porMes[k][p.moneda ?? 'PEN'] ?? 0) + p.monto_c / 100);
        }
      }
    }
    pagos.sort((x, y) => String(y.fecha_pago).localeCompare(String(x.fecha_pago)));
    return {
      datos: {
        consulta: 'pagos',
        empresas: grupos?.map((g) => b.nombres.get(g)),
        grupo_empresarial: grupos?.length ? [...new Set(grupos.map((g) => b.corp.get(g)).filter(Boolean))] : undefined,
        facturas_revisadas: l.length,
        facturas_por_estado_de_cobro: porEstado,
        pagos_con_evidencia: pagos.slice(0, 15),
        total_pagos_con_evidencia: pagos.length,
        pagado_por_mes: porMes,
        facturas_sin_evidencia_de_pago: sinEvidencia.slice(-5).reverse(),
        total_facturas_sin_evidencia_de_pago: sinEvidencia.length,
        cobertura: {
          ...(grupos ? { facturas_de_esta_empresa: l.length, con_evidencia_de_pago: conEvidencia } : {}),
          facturas_con_evidencia_de_pago_en_todo_argos: [...b.cobros.values()].filter((x) => x.pagos.some((y) => y.seguro)).length,
          facturas_en_todo_argos: b.cobros.size,
        },
        nota: 'Los pagos son montos con IGV tal como entraron (el pago del cliente y la detracción van por separado). «Sin evidencia» no significa que no se pagó: ARGOS solo cuenta constancias y avisos de pago leídos de los correos.',
      },
      facturas: (pagos.length ? l.filter((x) => pagos.some((p) => p.factura === x.id)) : l.filter((x) => sinEvidencia.some((y) => y.id === x.id))).slice(-5).reverse().map(cita),
    };
  }
  // totales
  const { l } = filtrar(b, a);
  const anios = porAnio(l);
  const conteo: Record<string, number> = {};
  for (const x of l) conteo[x.fecha.slice(0, 4)] = (conteo[x.fecha.slice(0, 4)] ?? 0) + 1;
  const mismo = a.mismo_corte && b.hasta ? alMismoCorte(b.filas, b.hasta).map((x) => ({ anio: x.anio, hasta: x.corte, soles_sin_igv: soles(x.eq_mc) })) : undefined;
  return { datos: { consulta: 'totales', total_soles_sin_igv: S(l.reduce((s, x) => s + x.soles, 0)), facturas: l.length, por_anio: anios, facturas_por_anio: conteo, mismo_corte: mismo }, facturas: [] };
}

/** Cifras permitidas en la respuesta: todas las que salen en los resultados (y sus formas redondeadas). */
export function numerosDe(v: unknown, out = new Set<string>()): Set<string> {
  if (typeof v === 'number') {
    for (const x of [v, Math.round(v), Math.round(v * 10) / 10, Math.round(v / 1000), Math.round(v / 100) / 10, Math.round(v / 1e5) / 10]) out.add(String(x));
  } else if (typeof v === 'string') for (const m of v.match(/\d+(?:\.\d+)?/g) ?? []) out.add(String(Number(m)));
  else if (Array.isArray(v)) v.forEach((x) => numerosDe(x, out));
  else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => (numerosDe(k, out), numerosDe(x, out)));
  return out;
}
/** Números del texto: «S/ 1,234.50» → 1234.5; «12 %» → 12; fechas 10/12/2026 → 10, 12, 2026. */
export function numerosDelTexto(t: string): string[] {
  return (t.replace(/(\d),(\d{3})/g, '$1$2').match(/\d+(?:\.\d+)?/g) ?? []).map((m) => String(Number(m)));
}
export function cifrasOk(texto: string, datos: unknown, pregunta: string): boolean {
  const ok = numerosDe(datos);
  numerosDe(pregunta, ok);
  for (const n of ['1', '2', '3', '4', '5', '10', '100', '1000', '0', '3.471']) ok.add(n); // 3.471: tipo de cambio del informe
  return numerosDelTexto(texto).every((n) => ok.has(n));
}

const sol = (n: number) => `S/ ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const usd = (n: number) => `US$ ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** «US$ 20,000.00 (S/ 69,420.00)» si fue en dólares; «S/ 69,420.00» si fue en soles. */
const monto = (soles: number, dolares?: number) => (dolares ? `${usd(dolares)} (${sol(soles)})` : sol(soles));
const fec = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`;
/** Montos de Gemini al formato de ARGOS: «S/ 118000.00» → «S/ 118,000.00»; «35,400.00 PEN» → «S/ 35,400.00». */
export function formatoMontos(t: string): string {
  const miles = (n: string) => Number(n.replace(/,/g, '')).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return t
    .replace(/(\d[\d,]*(?:\.\d+)?)\s?(PEN|soles)\b/g, (_, n) => `S/ ${miles(n)}`)
    .replace(/(\d[\d,]*(?:\.\d+)?)\s?(USD|d[oó]lares)\b/g, (_, n) => `US$ ${miles(n)}`)
    .replace(/(S\/|US\$)\s?(\d[\d,]*(?:\.\d+)?)/g, (_, m, n) => `${m} ${miles(n)}`);
}
/** Respuesta armada solo por ARGOS (sin Gemini): se usa si Gemini no está o si su texto trae una cifra que no sale de los datos. */
export function textoArgos(resultados: Record<string, unknown>[]): string {
  const out: string[] = [];
  for (const r of resultados as any[]) {
    if (r.error) out.push(r.error);
    else if (r.consulta === 'ranking')
      out.push(
        ...(r.empatados_en_primer_lugar ? [`Empatados en el primer lugar: ${r.empatados_en_primer_lugar.join(' y ')}.`] : []),
        `Ranking por ${({ facturado: 'monto facturado', anios: 'años con facturas', anios_seguidos: 'años seguidos', facturas: 'número de facturas' } as any)[r.metrica]}:`,
        ...r.top.map((t: any, i: number) => `${i + 1}. ${t.empresa}: ${r.metrica === 'facturado' ? sol(t.total_soles_sin_igv) : r.metrica === 'facturas' ? `${t.facturas} facturas` : r.metrica === 'anios_seguidos' ? `${t.anios_seguidos} años seguidos (${t.racha})` : `${t.anios_con_facturas} años (${t.anios.join(', ')})`}`),
      );
    else if (r.consulta === 'facturas' && r.sin_facturas_en_el_periodo)
      out.push(
        ...r.contexto.map((c: any) => `${c.empresa}: sin facturas en ese periodo.${c.ultima_factura ? ` Su última factura fue la ${c.ultima_factura.id} del ${fec(c.ultima_factura.fecha)} por ${sol(c.ultima_factura.soles_sin_igv)}.` : ''} Años con facturas: ${Object.keys(c.anios_con_facturas).join(', ') || 'ninguno'}.`),
      );
    else if (r.consulta === 'facturas')
      out.push(
        `${r.facturas} facturas por ${sol(r.total_soles_sin_igv)} sin IGV${r.total_dolares_sin_igv ? ` (de ello, ${usd(r.total_dolares_sin_igv)} facturados en dólares al tipo de cambio del informe)` : ''}.`,
        ...r.mostradas.map((m: any) => `• ${m.id} del ${fec(m.fecha)} · ${m.empresa} · ${monto(m.soles_sin_igv, m.dolares_sin_igv)}`),
      );
    else if (r.consulta === 'empresa')
      for (const f of r.fichas)
        out.push(`${f.empresa}: ${f.facturas} facturas por ${sol(f.total_soles_sin_igv)} sin IGV, del ${f.primera_factura ? fec(f.primera_factura) : '—'} al ${f.ultima_factura ? fec(f.ultima_factura.fecha) : '—'}${f.racha ? `; ${f.anios_seguidos} años seguidos (${f.racha})` : ''}.`);
    else if (r.consulta === 'cartera')
      out.push(
        `${r.anio}: ${r.con_facturas} empresas en cartera. Nuevas: ${r.nuevas.join(', ') || 'ninguna'}. Regresan: ${r.regresan.join(', ') || 'ninguna'}. Dejaron de facturar: ${r.dejaron_de_facturar.join(', ') || 'ninguna'}.`,
        r.criterio,
      );
    else if (r.consulta === 'correos')
      out.push(
        ...(r.ninguno_desde ? [`Desde el ${fec(r.ninguno_desde)} no hay correos; estos son los más recientes:`] : []),
        ...(r.ninguno_desde && r.correos.length ? [] : [r.correos.length ? `${r.total} correos${r.organizaciones?.length ? ` con ${r.organizaciones.join(', ')}` : ''}; los más relevantes:` : 'No encontré correos con esa búsqueda.']),
        ...r.correos.map((x: any) => `• ${fec(x.fecha)} · ${x.de} · «${x.asunto ?? 'sin asunto'}»${x.resumen ? `: ${x.resumen.length > 140 ? `${x.resumen.slice(0, 140).trimEnd()}…` : x.resumen}` : ''}`),
      );
    else if (r.consulta === 'documentos')
      out.push(
        r.documentos.length ? `Documentos encontrados (${r.total_documentos}); el más reciente primero:` : 'No encontré documentos adjuntos con esa búsqueda.',
        ...r.documentos.map((d: any) => `• ${d.archivo} · ${fec(d.fecha)} · enviado por ${d.enviado_por} («${d.correo ?? 'sin asunto'}»)`),
      );
    else if (r.consulta === 'pendientes')
      for (const p of r.socios)
        out.push(
          p.sin_respuesta || p.criticos || p.atrasados || p.por_vencer
            ? `${p.socio}: ${p.sin_respuesta} correos sin responder, ${p.criticos + p.atrasados} compromisos vencidos y ${p.por_vencer} por vencer.${p.sin_responder.length ? ` Lo más urgente: ${p.sin_responder.slice(0, 3).map((x: any) => `«${x.asunto ?? 'sin asunto'}» de ${x.empresa ?? '—'} (desde el ${fec(x.desde)})`).join('; ')}.` : ''}`
            : `${p.socio}: al día.${p.correos_ultimos_30_dias ? ` ${p.correos_ultimos_30_dias.recibidos} correos recibidos y ${p.correos_ultimos_30_dias.enviados} enviados en 30 días.` : ''}`,
        );
    else if (r.consulta === 'pagos') {
      const est = Object.entries(r.facturas_por_estado_de_cobro).map(([k, v]) => `${v} ${({ cobrada: 'cobradas', parcial: 'con pago parcial', por_confirmar: 'por confirmar', programada: 'con pago programado', vencida: 'vencidas sin evidencia de pago', por_vencer: 'por vencer', sin_evidencia: 'sin evidencia de pago', anulada: 'anuladas' } as any)[k] ?? k}`);
      out.push(
        r.cobertura.facturas_de_esta_empresa != null
          ? `Evidencia de pago en ARGOS: ${r.cobertura.con_evidencia_de_pago} de sus ${r.cobertura.facturas_de_esta_empresa} facturas.`
          : `Evidencia de pago disponible en ARGOS: ${r.cobertura.facturas_con_evidencia_de_pago_en_todo_argos} de ${r.cobertura.facturas_en_todo_argos} facturas.`, `${r.facturas_revisadas} facturas consultadas: ${est.join(', ')}.`);
      if (r.pagos_con_evidencia.length)
        out.push('Pagos con evidencia:', ...r.pagos_con_evidencia.map((p: any) => `• ${p.fecha_pago ? fec(p.fecha_pago) : 'sin fecha'} · ${p.factura} · ${p.tipo} · ${p.monto == null ? 'monto no indicado' : p.moneda === 'USD' ? usd(p.monto) : sol(p.monto)}`));
      else out.push('No hay pagos con evidencia en ese periodo.');
      if (r.facturas_sin_evidencia_de_pago.length) out.push(`Sin evidencia de pago: ${r.facturas_sin_evidencia_de_pago.map((f: any) => f.id).join(', ')} (no significa que no se pagó).`);
    } else if (r.consulta === 'totales') out.push(`Total: ${sol(r.total_soles_sin_igv)} sin IGV en ${r.facturas} facturas.`, ...Object.entries(r.por_anio).map(([y, v]) => `• ${y}: ${sol(v as number)}`));
  }
  return out.join('\n');
}

const FUERA: Record<string, string> = {};

const diasAtras = (f: string, n: number) => new Date(Date.parse(`${f}T12:00:00Z`) - n * 864e5).toISOString().slice(0, 10);
export function promptPlan(pregunta: string, hoy: string, desde: string | null, socios: string[] = []) {
  return [
    'STARK-ARGOS-PREGUNTA-PLAN',
    `Eres el analista de ARGOS, la memoria de CAENE (Perú): facturas, pagos, correos de todos los socios y sus documentos. Hoy es ${hoy}. Hay facturas desde ${desde ?? '—'}.`,
    `Fechas para desde: «esta semana» = ${diasAtras(hoy, (new Date(`${hoy}T12:00:00Z`).getUTCDay() + 6) % 7)}; «últimos 7 días» o «la última semana» = ${diasAtras(hoy, 7)}; «este mes» = ${hoy.slice(0, 8)}01; «hoy» = ${hoy}.`,
    'Convierte la pregunta en 1 a 3 consultas de esta lista (no calcules nada tú):',
    '- facturas {empresa?, anio?, mes?, desde?, hasta?, emisor?, orden?: "reciente"|"mayor"|"antigua", limite?}: lista y suma facturas.',
    '- ranking {metrica: "facturado"|"anios"|"anios_seguidos"|"facturas", anio?, desde_anio?, hasta_anio?, limite?}: qué empresas encabezan.',
    '- empresa {empresa}: ficha de una empresa (primera y última factura, total, por año, años seguidos).',
    'Una marca puede facturar con varias razones sociales (grupo empresarial): ARGOS ya las junta; pasa el nombre tal como lo escribe el usuario.',
    '- cartera {anio}: empresas nuevas, que regresan y que dejaron de facturar ese año.',
    '- totales {anio?, desde_anio?, hasta_anio?, emisor?, mismo_corte?}: totales por año; mismo_corte compara cada año hasta la misma fecha.',
    '- pagos {empresa?, anio_factura?, anio_pago?, mes_pago?}: cuándo y cuánto pagaron (constancias y avisos de pago leídos de los correos), qué facturas están cobradas y cuáles no tienen evidencia de pago. Úsala para «cuánto pagó», «en qué mes pagó», «nos pagó», «qué nos deben».',
    'emisor: HIST (Centro de Altos Estudios), CC (Corporación CAENE), CEE (CAENE Educación Ejecutiva). «Auspicio» o «nos pagó/facturó» se responde con facturas.',
    '«Auspició», «facturó» o «cuánto nos da» se responde con facturas; «pagó», «abonó», «depositó» o «nos debe» con pagos.',
    '- correos {consulta?, persona?, desde?}: busca en los correos de todos los buzones de CAENE (consulta: empresa y palabras clave, p. ej. "Hunt factura 2026"; desde: AAAA-MM-DD para «hoy», «esta semana», «este mes»).',
    '- documentos {consulta, persona?, desde?}: contratos, OC, HES, propuestas, convenios, cotizaciones y otros archivos adjuntos (consulta: tipo de documento y empresa, p. ej. "contrato EY").',
    `persona es SOLO un socio de CAENE dueño de un buzón (${socios.join(', ') || 'los socios'}); una empresa nunca va en persona, va en consulta.`,
    '- pendientes {persona?}: correos de empresas sin responder y compromisos por vencer o vencidos, por socio responsable.',
    'Usa correos para «qué escribió», «qué le respondimos», «hablamos con»; documentos para «pásame/muéstrame el contrato, la OC, la propuesta»; pendientes para «qué tiene pendiente X», «quién está atrasado».',
    'Responde SOLO JSON: {"consultas":[{"h":"...","a":{...}}]}',
    `Pregunta: ${pregunta}`,
  ].join('\n');
}
export function promptRedactar(pregunta: string, resultados: unknown, desde: string | null) {
  return [
    'STARK-ARGOS-PREGUNTA-RESPUESTA',
    'Responde en español, breve y directo (máximo 8 líneas), la pregunta usando SOLO estos resultados de ARGOS.',
    'Reglas: no inventes ni calcules cifras nuevas; copia los montos tal cual (sin IGV) y las fechas como DD/MM/AAAA. Si los resultados no alcanzan para responder, dilo.',
    'Montos en dólares: si hay dolares_sin_igv, total_dolares_sin_igv o dolares_por_anio, da primero el monto en US$ y luego su equivalente en soles entre paréntesis, p. ej. «US$ 20,000.00 (S/ 69,420.00 al tipo de cambio del informe, 3.471)». Escribe S/ y US$ con dos decimales.',
    'En pagos: empieza diciendo la cobertura (si es de una empresa, de cuántas de SUS facturas hay evidencia de pago; nunca digas que la cifra de todo ARGOS es de la empresa) si es baja; los montos de facturas_sin_evidencia_de_pago son CON IGV: dilo; di la fecha y el monto de cada pago (con IGV, en su moneda), separa la detracción del pago del cliente, y si hay facturas sin evidencia de pago dilo tal cual, con la nota de que eso no significa que no se pagó.',
    'En cartera y ranking, di el criterio en una línea al final (empresas con RUC 20 y más de S/ 3,000.00 sin IGV en el año).',
    'En correos y documentos: di de qué fecha es cada uno, quién lo envió y de qué trata (resumen), sin copiar el correo; si piden «el último», da el más reciente. Si no hay resultados, dilo.',
    'En documentos: si solo_en_copia, aclara que esos archivos vienen de correos donde la empresa solo estaba en copia; si piden un tipo (tipo_pedido) y ningún archivo lo dice en su nombre, dilo.',
    'En pendientes: por cada socio, cuántos correos sin responder y compromisos tiene, con los más urgentes (empresa, asunto y desde cuándo); si un socio no tiene pendientes, di que está al día.',
    'Los correos_ultimos_30_dias son de 30 días, no de la semana: dilo así. Si hay ninguno_desde, di que desde esa fecha no hay correos y luego da los más recientes con su fecha. Si la pregunta pide un periodo y desde_aplicado está vacío, da los correos más recientes con su fecha.',
    'Di «los archivos se muestran debajo» solo si hay documentos o facturas.',
    'En documentos: si no hay archivos del tipo pedido pero hay correos_relacionados, dilo y nombra esos correos (fecha, quién y asunto).',
    'En ranking, si hay empatados_en_primer_lugar, di que están empatados y nómbralos a todos; no elijas uno.',
    'Si hay grupo_empresarial o razones_sociales, explica por qué razón social facturó (p. ej. «EY, a través de su estudio X»).',
    'Nombra siempre la empresa de la que hablas. Si no hay facturas en el periodo pedido (sin_facturas_en_el_periodo), dilo así y da su contexto: la última factura y los años en que sí facturó.',
    `Los datos de ARGOS empiezan el ${desde ?? '—'}. Sin saludos ni despedidas. Texto plano, sin markdown.`,
    `Pregunta: ${pregunta}`,
    `Resultados: ${JSON.stringify(resultados)}`,
  ].join('\n');
}

/** Nombre de una persona: «Juanma» → «Juan Martín», «Ami» → «Amira» (por el comienzo del nombre, sin lista fija). */
export function persona(nombres: string[], texto: unknown): string[] {
  const q = norm(String(texto ?? ''));
  if (q.length < 2) return [];
  const exactos = nombres.filter((n) => norm(n) === q || norm(n).startsWith(q));
  if (exactos.length) return exactos;
  return nombres.filter((n) => {
    const primero = norm(n).split(' ')[0];
    return q.startsWith(primero) || (q.length >= 3 && primero.startsWith(q));
  });
}

/** Tipo de documento pedido → qué archivos lo son (por su nombre o el asunto del correo). */
const TIPOS_DOC: [RegExp, RegExp, string][] = [
  [/contrat|adenda/, /contrat|adenda/, 'contrato'],
  [/\b(oc|orden(es)? de compra|purchase order|po)\b/, /\b(oc|po)\b|orden de compra|purchase order|\boc\d/, 'orden de compra'],
  [/\b(os|orden(es)? de servicio)\b/, /\bos\b|orden de servicio/, 'orden de servicio'],
  [/\bhes\b|conformidad/, /\bhes\b|conformidad/, 'HES'],
  [/propuesta|brochure/, /propuesta|brochure|deck/, 'propuesta'],
  [/convenio/, /convenio/, 'convenio'],
  [/cotiz/, /cotiz/, 'cotización'],
  [/\bacta/, /\bacta/, 'acta'],
  [/carta/, /carta/, 'carta'],
];
const deCorreo = (c: CorreoHallado) => c.de_nombre || c.de_correo || '—';
/** Resumen de un correo sin enlaces, claves de reuniones ni firmas de teléfono. */
const resumenLimpio = (t: string, largo: number) =>
  resumenCorto(
    t
      .replace(/https?:\/\/\S+|<https?:[^>]+>/g, '')
      .replace(/\b(passcode|contrase[nñ]a|password|clave|meeting id|id de reuni[oó]n|c[oó]digo de acceso)\s*:?\s*\S+(\s\d{3})*/gi, '')
      .replace(/\[cid:[^\]]+\]|_{5,}|-{3,}/g, ' '),
    largo,
  );

/** Consultas sobre correos, documentos y pendientes: leen la base (no las facturas cargadas). */
export async function ejecutarCorreo(
  env: Env,
  c: Consulta,
  hoy: string,
  buzones: { buzon: string; responsable: string }[],
): Promise<{ datos: Record<string, unknown>; correos: CorreoCitado[]; documentos: DocumentoCitado[] }> {
  const a = c.a ?? {};
  const socios = [...new Set(buzones.map((b) => b.responsable))];
  const quien = a.persona ? persona(socios, a.persona) : [];
  // Si «persona» no es un socio (p. ej. el modelo puso una empresa), se busca como parte del texto.
  if (a.persona && !quien.length) {
    if (c.h === 'pendientes') return { datos: { error: `No encontré a «${a.persona}» entre los socios cuyos buzones lee ARGOS (${socios.join(', ')}).` }, correos: [], documentos: [] };
    a.consulta = `${a.persona} ${a.consulta ?? ''}`.trim();
  }
  const responsablesDe = (bz: string[]) => [...new Set(bz.map((b) => buzones.find((x) => x.buzon === b)?.responsable).filter((x): x is string => !!x))];
  if (c.h === 'pendientes') {
    const s = await seguimiento(env, hoy);
    const carga = (n: string) => (s.por_responsable[n]?.sin_respuesta ?? 0) + (s.por_responsable[n]?.criticos ?? 0) + (s.por_responsable[n]?.atrasados ?? 0);
    const nombres = (quien.length ? quien : [...new Set([...Object.keys(s.por_responsable), ...Object.keys(s.buzones)])]).sort((x, y) => carga(y) - carga(x) || x.localeCompare(y, 'es'));
    return {
      datos: {
        consulta: 'pendientes',
        correo_leido_hasta: s.corrida?.inicio ?? null,
        socios: nombres.map((n) => ({
          socio: n,
          ...(s.por_responsable[n] ?? { atrasados: 0, criticos: 0, por_vencer: 0, sin_respuesta: 0 }),
          correos_ultimos_30_dias: s.buzones[n] ? { recibidos: s.buzones[n].recibidos_30d, enviados: s.buzones[n].enviados_30d, ultimo: s.buzones[n].ultimo.slice(0, 10) } : null,
          sin_responder: s.sin_respuesta
            .filter((p) => p.responsables.includes(n))
            .slice(0, 6)
            .map((p) => ({ empresa: p.nombre, asunto: p.asunto, desde: p.desde.slice(0, 10), dias_habiles: p.dias_habiles, nivel: p.nivel })),
          compromisos: s.compromisos
            .filter((o) => o.responsable === n)
            .slice(0, 6)
            .map((o) => ({ empresa: o.nombre, descripcion: o.descripcion, fecha: o.fecha, nivel: o.nivel })),
        })),
      },
      correos: [],
      documentos: [],
    };
  }
  const consulta = String(a.consulta ?? '').slice(0, 200);
  const bz = quien.length ? buzones.filter((b) => quien.includes(b.responsable)).map((b) => b.buzon) : [];
  const desde = typeof a.desde === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.desde) && a.desde <= hoy ? a.desde : undefined;
  let r = await buscarCorreos(env, consulta, c.h === 'documentos' ? 15 : 6, { buzones: bz, desde });
  // Nada desde esa fecha: se dice así y se muestran los más recientes (para no responder «no hay datos»).
  let sinDesde = false;
  if (desde && r && !r.correos.length) {
    r = await buscarCorreos(env, consulta, c.h === 'documentos' ? 15 : 6, { buzones: bz });
    sinDesde = true;
  }
  if (!r) return { datos: { consulta: c.h, error: 'Dime de qué empresa o tema: por ejemplo «contrato EY» o «Hunt factura».' }, correos: [], documentos: [] };
  const correos: CorreoCitado[] = r.correos.map((x) => ({
    rid: x.rid,
    fecha: x.fecha,
    de: deCorreo(x),
    asunto: x.asunto,
    responsables: responsablesDe(x.buzones),
    adjuntos: x.adjuntos.map((j) => ({ nombre: j.nombre, sha: j.sha ?? null })),
  }));
  if (c.h === 'documentos') {
    // Tipo pedido («contrato», «OC»…): solo archivos de ese tipo (por su nombre o el asunto de su correo).
    const q = norm(consulta);
    const tipo = TIPOS_DOC.find(([re]) => re.test(q))?.[1] ?? null;
    // Empresa pedida: primero los correos con ella (su organización o su dominio), no los que solo la tienen en copia.
    const deEmpresa = (x: CorreoHallado) => !r.grupos?.length || (!!x.grupo && r.grupos.includes(x.grupo)) || (!!x.dominio && !!r.dominios?.includes(x.dominio));
    const propios = r.correos.filter(deEmpresa);
    const fuente = propios.length ? propios : r.correos;
    const documentos: DocumentoCitado[] = [];
    for (const x of fuente)
      for (const j of x.adjuntos)
        if (j.sha && !/\.(png|jpe?g|gif|ics|xml|zip)$/i.test(j.nombre) && !comprobanteDeAdjunto(j.nombre) && (!tipo || tipo.test(norm(j.nombre)) || tipo.test(norm(x.asunto ?? ''))) && !documentos.some((d) => d.sha === j.sha))
          documentos.push({ rid: x.rid, nombre: j.nombre, sha: j.sha, fecha: x.fecha, asunto: x.asunto, de: deCorreo(x) });
    // Con un tipo pedido, primero los archivos que lo dicen en su nombre.
    documentos.sort((d1, d2) => (tipo ? Number(tipo.test(norm(d2.nombre))) - Number(tipo.test(norm(d1.nombre))) : 0) || d2.fecha.localeCompare(d1.fecha));
    return {
      datos: {
        consulta: 'documentos',
        busqueda: consulta,
        organizaciones: r.organizaciones,
        tipo_pedido: tipo ? TIPOS_DOC.find(([, t]) => t === tipo)![2] : null,
        solo_en_copia: !propios.length && !!r.grupos?.length,
        ...(sinDesde ? { ninguno_desde: desde } : {}),
        // Sin archivo del tipo pedido: los correos donde se habló de él (p. ej. «Fwd: OC…» sin la OC adjunta).
        correos_relacionados: documentos.length ? undefined : fuente.slice(0, 4).map((x) => ({ fecha: x.fecha.slice(0, 10), de: deCorreo(x), asunto: x.asunto })),
        documentos: documentos.slice(0, 6).map((d) => ({ archivo: d.nombre, fecha: d.fecha.slice(0, 10), correo: d.asunto, enviado_por: d.de })),
        total_documentos: documentos.length,
        aproximado: r.parcial,
      },
      correos: documentos.length ? [] : fuente.slice(0, 4).map((x) => ({ rid: x.rid, fecha: x.fecha, de: deCorreo(x), asunto: x.asunto, responsables: responsablesDe(x.buzones), adjuntos: x.adjuntos.map((j) => ({ nombre: j.nombre, sha: j.sha ?? null })) })),
      documentos: documentos.slice(0, 6),
    };
  }
  return {
    datos: {
      consulta: 'correos',
      busqueda: consulta,
      organizaciones: r.organizaciones,
      socios: quien.length ? quien : undefined,
      desde_aplicado: sinDesde ? null : (desde ?? null),
      ...(sinDesde ? { ninguno_desde: desde } : {}),
      total: r.total,
      aproximado: r.parcial,
      correos: r.correos.map((x) => ({
        fecha: x.fecha.slice(0, 10),
        de: deCorreo(x),
        direccion: x.direccion === 'saliente' ? 'enviado por CAENE' : 'recibido',
        buzon_de: responsablesDe(x.buzones),
        asunto: x.asunto,
        resumen: resumenLimpio(x.texto, 300),
        adjuntos: x.adjuntos.map((j) => j.nombre),
      })),
      leido_hasta: r.leido_hasta,
    },
    correos,
    documentos: [],
  };
}

async function cargarBase(env: Env): Promise<Base> {
  const [f, o, c] = await Promise.all([
    env.DB.prepare('SELECT id, emisor, tipo, fecha, ruc, cliente, grupo, clase, moneda, total_c, igv_c, referencia, archivo_sha FROM ar_comprobante ORDER BY fecha, id').all<Fila>(),
    env.DB.prepare('SELECT grupo, nombre_comercial FROM ar_org').all<{ grupo: string; nombre_comercial: string | null }>(),
    env.DB.prepare('SELECT nombre, grupo FROM ar_corporacion').all<{ nombre: string; grupo: string }>(),
  ]);
  return armarBase(f.results, o.results, c.results);
}

/** ¿Parece una pregunta (y no el nombre de una empresa)? */
export const esPregunta = (t: string) => /[¿?]/.test(t) || /^(jarvis[, ]+)?(qu[eé]|cu[aá]l|cu[aá]nt|qui[eé]n|c[oó]mo|cu[aá]ndo|d[oó]nde|dame|d[ií]me|p[aá]same|mu[eé]strame|lista|compara|ranking|top)\b/i.test(t.trim()) || t.trim().split(/\s+/).length >= 5;

export async function responder(env: Env, preguntaCruda: string, ahoraMs = Date.now()): Promise<Respuesta> {
  const pregunta = preguntaCruda.replace(/^\s*jarvis[,:]?\s*/i, '').trim().slice(0, 500);
  const hoy = hoyLima(ahoraMs);
  const b = await cargarBase(env);
  if (!b.lineas.length) return { texto: 'ARGOS aún no tiene facturas importadas.', facturas: [], fuente: 'argos', datos_desde: null };
  // Tope diario (protege la cuota gratuita de Gemini).
  const est = await env.DB.prepare("SELECT valor FROM sistema_estado WHERE clave = 'argos_preguntas'").first<{ valor: string }>();
  const [dia, n] = (est?.valor ?? '').split('|');
  const usadas = dia === hoy ? Number(n) || 0 : 0;
  if (usadas >= TOPE_DIA) return { texto: `Llegaste al tope de ${TOPE_DIA} preguntas de hoy. Vuelve a intentarlo mañana.`, facturas: [], fuente: 'argos', datos_desde: b.desde };
  await env.DB.prepare("INSERT INTO sistema_estado (clave, valor, actualizado) VALUES ('argos_preguntas', ?1, ?2) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado")
    .bind(`${hoy}|${usadas + 1}`, new Date(ahoraMs).toISOString())
    .run();

  const buzones = (
    await env.DB.prepare('SELECT buzon, responsable FROM ar_correo WHERE rowid IN (SELECT MAX(rowid) FROM ar_correo GROUP BY buzon) AND responsable IS NOT NULL').all<{ buzon: string; responsable: string }>()
  ).results;
  const plan = await gemini(env, promptPlan(pregunta, hoy, b.desde, [...new Set(buzones.map((x) => x.responsable))]), { json: true, max: 500 });
  if (!plan.ok) return { texto: plan.motivo === 'cuota' ? 'Gemini no está disponible en este momento (cuota). Intenta en unos minutos.' : 'No pude entender la pregunta ahora. Intenta de nuevo.', facturas: [], fuente: 'argos', datos_desde: b.desde };
  let consultas: Consulta[] = [];
  let fuera: string | null = null;
  try {
    const j = JSON.parse(plan.respuesta);
    consultas = (Array.isArray(j?.consultas) ? j.consultas : []).filter((c: any) => HERRAMIENTAS.includes(c?.h)).slice(0, 3);
    fuera = typeof j?.fuera === 'string' && FUERA[j.fuera] ? j.fuera : null;
  } catch {
    consultas = [];
  }
  if (!consultas.length)
    return { texto: fuera ? FUERA[fuera] : 'No supe qué consultar en ARGOS para esa pregunta. Prueba nombrando la empresa, el año o lo que quieres comparar.', facturas: [], fuente: 'argos', datos_desde: b.desde, fuera };
  if (consultas.some((c) => c.h === 'pagos')) b.cobros = await cobrosTodos(env, hoy);
  const salidas = await Promise.all(
    consultas.map(async (c) =>
      DE_CORREO.includes(c.h) ? { facturas: [] as FacturaCitada[], ...(await ejecutarCorreo(env, c, hoy, buzones)) } : { ...ejecutar(b, c, hoy), correos: [] as CorreoCitado[], documentos: [] as DocumentoCitado[] },
    ),
  );
  const resultados = salidas.map((s) => s.datos);
  const facturas = salidas.flatMap((s) => s.facturas).slice(0, 5);
  const correos = salidas.flatMap((s) => s.correos).slice(0, 6);
  const documentos = salidas.flatMap((s) => s.documentos).slice(0, 6);
  const conPagos = consultas.some((c) => c.h === 'pagos');
  const soloCorreo = consultas.every((c) => DE_CORREO.includes(c.h));
  const leido = resultados.map((r) => (r.leido_hasta ?? r.correo_leido_hasta) as string | null | undefined).find(Boolean);
  const pie = soloCorreo
    ? `\n\nCorreos de los buzones de CAENE${leido ? ` leídos hasta el ${fec(leido)}` : ''}.`
    : `\n\nDatos de ARGOS desde el ${fec(b.desde!)} hasta el ${fec(b.hasta!)} · facturado sin IGV${conPagos ? '; pagos con IGV tal como entraron' : ''}.${fuera ? `\n${FUERA[fuera]}` : ''}`;
  const extra = { ...(correos.length ? { correos } : {}), ...(documentos.length ? { documentos } : {}) };
  const red = await gemini(env, promptRedactar(pregunta, resultados, b.desde), { max: 700 });
  if (red.ok && cifrasOk(red.respuesta, resultados, pregunta)) return { texto: formatoMontos(red.respuesta.replace(/\*\*/g, '').trim()) + pie, facturas, ...extra, fuente: 'gemini', datos_desde: b.desde, fuera };
  return { texto: textoArgos(resultados) + pie, facturas, ...extra, fuente: 'argos', datos_desde: b.desde, fuera };
}
