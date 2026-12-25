// REACTOR · Finanzas personales (0.20, fase 1). PRIVADO.
// Cuentas y saldos, categorías con sobre, compromisos con sus cuotas, movimientos manuales, Disponible, «¿Me alcanza?»
// y respaldo completo. Montos en céntimos; los cálculos viven en reactor-calculo.ts para que todo cuadre igual.
import type { Env } from './env';
import { error, json } from './http/headers';
import { sameOrigin } from './auth/guards';
import {
  alcanza,
  calendarioMes,
  diasDe,
  esDeuda,
  esFecha,
  hoyLima,
  ocurrencias,
  resumen,
  sumarDias,
  type Categoria,
  type Compromiso,
  type Cuenta,
  type Etiqueta,
  type Movimiento,
} from './reactor-calculo';

const TIPOS_CUENTA = ['banco', 'efectivo', 'ahorro', 'credito', 'persona'] as const;
const TIPOS_MOV = ['gasto', 'ingreso', 'transferencia'] as const;
const MEDIOS = ['yape', 'plin', 'efectivo', 'transferencia', 'debito', 'credito', 'otro'] as const;
const ORIGENES = ['manual', 'atajo', 'sin_senal'] as const;
const MAX_ATAJOS = 8;
const MAX_MONTO = 10_000_000; // S/ 100,000.00 en céntimos
export const ESQUEMA_RESPALDO = 'stark-reactor';
const VERSION_RESPALDO = 1;

const iso = () => new Date().toISOString();
const texto = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const centimos = (v: unknown, { cero = false, negativo = false } = {}) =>
  typeof v === 'number' && Number.isInteger(v) && Math.abs(v) <= MAX_MONTO && (v > 0 || (cero && v === 0) || (negativo && v < 0)) ? v : null;
const uno = (v: unknown) => (v ? 1 : 0);
const de = <T extends readonly string[]>(lista: T, v: unknown): T[number] | null =>
  typeof v === 'string' && (lista as readonly string[]).includes(v) ? (v as T[number]) : null;
const ID = '[0-9a-f-]{36}';

interface Datos {
  cuentas: Cuenta[];
  categorias: Categoria[];
  compromisos: Compromiso[];
  movimientos: (Movimiento & Record<string, unknown>)[];
  porCobrar: PorCobrar[];
  etiquetas: Etiqueta[];
  config: Record<string, string>;
}

interface PorCobrar {
  id: string;
  creado: string;
  concepto: string;
  monto: number;
  fecha_esperada: string | null;
  estado: string;
  cobrado_total: number;
  actualizado: string;
}

async function cargar(env: Env): Promise<Datos> {
  const [cu, ca, co, mo, cf, pc, et] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM reactor_cuenta ORDER BY archivada, orden, creado'),
    env.DB.prepare('SELECT * FROM reactor_categoria ORDER BY archivada, orden, creado'),
    env.DB.prepare('SELECT * FROM reactor_compromiso ORDER BY activo DESC, creado'),
    env.DB.prepare('SELECT * FROM reactor_movimiento ORDER BY fecha DESC, creado DESC'),
    env.DB.prepare('SELECT clave, valor FROM reactor_config'),
    env.DB.prepare('SELECT * FROM reactor_por_cobrar ORDER BY creado'),
    env.DB.prepare('SELECT * FROM reactor_etiqueta ORDER BY archivada, creado'),
  ]);
  return {
    cuentas: cu.results as unknown as Cuenta[],
    categorias: ca.results as unknown as Categoria[],
    compromisos: co.results as unknown as Compromiso[],
    movimientos: mo.results as unknown as Datos['movimientos'],
    porCobrar: pc.results as unknown as PorCobrar[],
    etiquetas: et.results as unknown as (Etiqueta & { creado: string })[],
    config: Object.fromEntries((cf.results as { clave: string; valor: string }[]).map((r) => [r.clave, r.valor])),
  };
}

function leerAtajos(v: string | undefined): { nombre: string; categoria_id: string }[] {
  try {
    const a = JSON.parse(v ?? '[]');
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}

const calcular = (d: Datos) =>
  resumen({
    cuentas: d.cuentas,
    categorias: d.categorias,
    compromisos: d.compromisos,
    movimientos: d.movimientos,
    etiquetas: d.etiquetas,
    hoy: hoyLima(),
    corteManual: d.config.corte ?? null,
  });

/** Lo que ve la app: compromisos con su próxima cuota pendiente y la última pagada. */
function vistaCompromisos(d: Datos, r: ReturnType<typeof calcular>) {
  return d.compromisos.map((c) => {
    const pagos = d.movimientos.filter((m) => m.compromiso_id === c.id);
    const pend = r.pendientes.filter((p) => p.compromiso_id === c.id);
    // Si no queda nada pendiente hasta el corte, la próxima cuota es la primera después de él.
    const siguiente = pend[0]?.fecha ?? ocurrencias(c, sumarDias(r.corte, 1), sumarDias(r.corte, 400))[0] ?? null;
    return { ...c, dias: diasDe(c), proxima: siguiente, pendientes: pend.length, pagadas: pagos.length, ultimo_pago: pagos[0] ?? null };
  });
}

export async function rutasReactor(request: Request, env: Env, path: string): Promise<Response | null> {
  if (path !== '/api/private/reactor' && !path.startsWith('/api/private/reactor/')) return null;
  if (request.method !== 'GET' && !sameOrigin(request)) return error(403, 'forbidden_origin', 'private', 'Origen no permitido.');
  const invalido = (m: string) => error(400, 'invalid', 'private', m);
  const ok = (data: Record<string, unknown>, status = 200) => json({ ok: true, ...data }, { status, surface: 'private' });
  const cuerpo = async () => ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const sub = path.slice('/api/private/reactor'.length) || '/';
  const metodo = request.method;

  // ── Estado completo ─────────────────────────────────────────────────────────────
  if (sub === '/' && metodo === 'GET') {
    const d = await cargar(env);
    const r = calcular(d);
    return ok({
      configurado: d.cuentas.length > 0,
      cuentas: d.cuentas.map((c) => ({ ...c, saldo: r.saldos[c.id] ?? c.saldo_inicial })),
      categorias: d.categorias,
      compromisos: vistaCompromisos(d, r),
      atajos: leerAtajos(d.config.atajos),
      etiquetas: d.etiquetas,
      // Modo salida: mientras está activo, todo lo que registras lleva esta etiqueta.
      // Termina sola al acabar el día: si te olvidas de apagarlo, mañana no etiqueta nada por error.
      salida: d.config.salida_fecha === hoyLima() && d.etiquetas.some((t) => t.id === d.config.salida && !t.archivada) ? d.config.salida : null,
      // Lo que esperas cobrar: se muestra aparte y no suma al Disponible hasta que lo cobras.
      por_cobrar: d.porCobrar
        .filter((p) => p.estado === 'pendiente')
        .sort((a, b) => (a.fecha_esperada ?? '9999').localeCompare(b.fecha_esperada ?? '9999')),
      resumen: { ...r, saldos: undefined, por_cobrar: d.porCobrar.filter((p) => p.estado === 'pendiente').reduce((a, p) => a + p.monto, 0) },
      recientes: d.movimientos.slice(0, 12),
    });
  }

  // ── Configuración guiada (solo la primera vez) ──────────────────────────────────
  if (sub === '/configurar' && metodo === 'POST') {
    const ya = await env.DB.prepare('SELECT COUNT(*) AS n FROM reactor_cuenta').first<{ n: number }>();
    if (ya && ya.n > 0) return error(409, 'ya_configurado', 'private', 'REACTOR ya está configurado: edita tus cuentas desde Ajustes.');
    const b = await cuerpo();
    const cuentas = Array.isArray(b.cuentas) ? b.cuentas : [];
    const categorias = Array.isArray(b.categorias) ? b.categorias : [];
    if (!cuentas.length) return invalido('Agrega al menos una cuenta con su saldo actual.');
    if (cuentas.length > 20 || categorias.length > 40) return invalido('Demasiados elementos.');
    const ahora = iso();
    const st: D1PreparedStatement[] = [];
    const porNombre = new Map<string, string>();
    const idCat = (nombre: string) => {
      const id = crypto.randomUUID();
      porNombre.set(nombre.toLocaleLowerCase('es'), id);
      return id;
    };
    for (const [i, c] of (cuentas as Record<string, unknown>[]).entries()) {
      const v = validarCuenta(c);
      if (typeof v === 'string') return invalido(v);
      st.push(
        env.DB.prepare('INSERT INTO reactor_cuenta (id, nombre, tipo, saldo_inicial, en_disponible, orden, archivada, creado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7)').bind(
          crypto.randomUUID(), v.nombre, v.tipo, v.saldo_inicial, v.en_disponible, i, ahora,
        ),
      );
    }
    for (const [i, c] of (categorias as Record<string, unknown>[]).entries()) {
      const v = validarCategoria(c);
      if (typeof v === 'string') return invalido(v);
      st.push(
        env.DB.prepare('INSERT INTO reactor_categoria (id, nombre, limite_mes, orden, archivada, creado) VALUES (?1, ?2, ?3, ?4, 0, ?5)').bind(
          idCat(v.nombre), v.nombre, v.limite_mes, i, ahora,
        ),
      );
    }
    // Atajos de gasto hormiga: cada uno apunta a una categoría por su nombre.
    const atajos = (Array.isArray(b.atajos) ? b.atajos : [])
      .slice(0, MAX_ATAJOS)
      .map((a: Record<string, unknown>) => ({ nombre: texto(a.nombre, 24), categoria_id: porNombre.get(String(a.categoria ?? '').toLocaleLowerCase('es')) }))
      .filter((a: { nombre: string | null; categoria_id?: string }) => a.nombre && a.categoria_id);
    if (atajos.length) st.push(env.DB.prepare("INSERT INTO reactor_config (clave, valor) VALUES ('atajos', ?1)").bind(JSON.stringify(atajos)));
    await env.DB.batch(st);
    return ok({}, 201);
  }

  // ── Cuentas ─────────────────────────────────────────────────────────────────────
  if (sub === '/cuentas' && metodo === 'POST') {
    const v = validarCuenta(await cuerpo());
    if (typeof v === 'string') return invalido(v);
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO reactor_cuenta (id, nombre, tipo, saldo_inicial, en_disponible, orden, archivada, creado, fecha_meta, fecha_inicio) VALUES (?1, ?2, ?3, ?4, ?5, 99, 0, ?6, ?7, ?8)')
      .bind(id, v.nombre, v.tipo, v.saldo_inicial, v.en_disponible, iso(), v.fecha_meta, v.fecha_inicio)
      .run();
    return ok({ id }, 201);
  }
  let m = new RegExp(`^/cuentas/(${ID})$`).exec(sub);
  if (m && metodo === 'PATCH') {
    const fila = await env.DB.prepare('SELECT * FROM reactor_cuenta WHERE id = ?1').bind(m[1]).first<Cuenta>();
    if (!fila) return error(404, 'not_found', 'private', 'La cuenta no existe.');
    const b = await cuerpo();
    const n = { ...fila };
    if ('nombre' in b) n.nombre = texto(b.nombre, 60) ?? fila.nombre;
    if ('en_disponible' in b) n.en_disponible = uno(b.en_disponible);
    if ('archivada' in b) n.archivada = uno(b.archivada);
    if ('saldo_inicial' in b) {
      const s = centimos(b.saldo_inicial, { cero: true, negativo: !esDeuda(fila.tipo) });
      if (s === null) return invalido('El saldo no es válido.');
      n.saldo_inicial = s;
    }
    if ('fecha_meta' in b) {
      if (b.fecha_meta === null || b.fecha_meta === '') n.fecha_meta = null;
      else if (esFecha(b.fecha_meta)) n.fecha_meta = b.fecha_meta;
      else return invalido('La fecha meta no es válida.');
    }
    if ('fecha_inicio' in b) {
      if (b.fecha_inicio === null || b.fecha_inicio === '') n.fecha_inicio = null;
      else if (esFecha(b.fecha_inicio) && b.fecha_inicio <= hoyLima()) n.fecha_inicio = b.fecha_inicio;
      else return invalido('La fecha de la deuda no es válida.');
    }
    await env.DB.prepare('UPDATE reactor_cuenta SET nombre = ?2, en_disponible = ?3, archivada = ?4, saldo_inicial = ?5, fecha_meta = ?6, fecha_inicio = ?7 WHERE id = ?1')
      .bind(n.id, n.nombre, n.en_disponible, n.archivada, n.saldo_inicial, n.fecha_meta ?? null, n.fecha_inicio ?? null)
      .run();
    return ok({});
  }

  // ── Categorías ──────────────────────────────────────────────────────────────────
  if (sub === '/categorias' && metodo === 'POST') {
    const v = validarCategoria(await cuerpo());
    if (typeof v === 'string') return invalido(v);
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO reactor_categoria (id, nombre, limite_mes, orden, archivada, creado) VALUES (?1, ?2, ?3, 99, 0, ?4)')
      .bind(id, v.nombre, v.limite_mes, iso())
      .run();
    return ok({ id }, 201);
  }
  m = new RegExp(`^/categorias/(${ID})$`).exec(sub);
  if (m && metodo === 'PATCH') {
    const fila = await env.DB.prepare('SELECT * FROM reactor_categoria WHERE id = ?1').bind(m[1]).first<Categoria>();
    if (!fila) return error(404, 'not_found', 'private', 'La categoría no existe.');
    const b = await cuerpo();
    const n = { ...fila };
    if ('nombre' in b) n.nombre = texto(b.nombre, 40) ?? fila.nombre;
    if ('archivada' in b) n.archivada = uno(b.archivada);
    if ('limite_mes' in b) {
      if (b.limite_mes === null) n.limite_mes = null;
      else {
        const l = centimos(b.limite_mes);
        if (l === null) return invalido('El límite del sobre no es válido.');
        n.limite_mes = l;
      }
    }
    await env.DB.prepare('UPDATE reactor_categoria SET nombre = ?2, archivada = ?3, limite_mes = ?4 WHERE id = ?1')
      .bind(n.id, n.nombre, n.archivada, n.limite_mes)
      .run();
    return ok({});
  }

  // ── Compromisos (juntas, Gym, Benji…) ───────────────────────────────────────────
  if (sub === '/compromisos' && metodo === 'POST') {
    const v = await validarCompromiso(env, await cuerpo());
    if (typeof v === 'string') return invalido(v);
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO reactor_compromiso (id, nombre, monto, dias, desde, hasta, categoria_id, activo, creado, etiqueta_id, flexible) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1, ?8, ?9, ?10)')
      .bind(id, v.nombre, v.monto, v.dias, v.desde, v.hasta, v.categoria_id, iso(), v.etiqueta_id, v.flexible)
      .run();
    return ok({ id }, 201);
  }
  m = new RegExp(`^/compromisos/(${ID})$`).exec(sub);
  if (m && metodo === 'PATCH') {
    const fila = await env.DB.prepare('SELECT * FROM reactor_compromiso WHERE id = ?1').bind(m[1]).first<Compromiso>();
    if (!fila) return error(404, 'not_found', 'private', 'El compromiso no existe.');
    const b = await cuerpo();
    const base = { nombre: fila.nombre, monto: fila.monto, dias: diasDe(fila), desde: fila.desde, hasta: fila.hasta, categoria_id: fila.categoria_id, etiqueta_id: fila.etiqueta_id ?? null, flexible: fila.flexible ?? 0 };
    const v = await validarCompromiso(env, { ...base, ...b });
    if (typeof v === 'string') return invalido(v);
    const activo = 'activo' in b ? uno(b.activo) : fila.activo;
    const st = [
      env.DB.prepare('UPDATE reactor_compromiso SET nombre = ?2, monto = ?3, dias = ?4, desde = ?5, hasta = ?6, categoria_id = ?7, activo = ?8, etiqueta_id = ?9, flexible = ?10 WHERE id = ?1').bind(
        fila.id, v.nombre, v.monto, v.dias, v.desde, v.hasta, v.categoria_id, activo, v.etiqueta_id, v.flexible,
      ),
    ];
    // Cambiar la etiqueta de un pago fijo también etiqueta sus pagos anteriores: el total de Benji queda completo.
    if ((fila.etiqueta_id ?? null) !== v.etiqueta_id) st.push(env.DB.prepare('UPDATE reactor_movimiento SET etiqueta_id = ?2 WHERE compromiso_id = ?1').bind(fila.id, v.etiqueta_id));
    await env.DB.batch(st);
    return ok({});
  }
  m = new RegExp(`^/compromisos/(${ID})/pagar$`).exec(sub);
  if (m && metodo === 'POST') {
    const c = await env.DB.prepare('SELECT * FROM reactor_compromiso WHERE id = ?1').bind(m[1]).first<Compromiso>();
    if (!c) return error(404, 'not_found', 'private', 'El compromiso no existe.');
    const b = await cuerpo();
    const periodo = esFecha(b.periodo) ? b.periodo : null;
    if (!periodo || !ocurrencias(c, periodo, periodo).length) return invalido('Esa cuota no corresponde a este compromiso.');
    const monto = centimos(b.monto) ?? c.monto;
    if (!monto) return invalido('Escribe cuánto pagaste: este compromiso no tiene monto fijo.');
    const r = await registrar(env, {
      cliente_id: b.cliente_id,
      fecha: esFecha(b.fecha) ? b.fecha : hoyLima(),
      tipo: 'gasto',
      monto,
      cuenta_id: b.cuenta_id,
      categoria_id: c.categoria_id,
      concepto: texto(b.concepto, 80) ?? c.nombre,
      medio: b.medio,
      origen: 'compromiso',
      compromiso_id: c.id,
      periodo,
      etiqueta_id: c.etiqueta_id ?? null,
    });
    if (typeof r === 'string') return invalido(r);
    return ok({ movimiento: r.fila, repetido: r.repetido }, r.repetido ? 200 : 201);
  }

  // ── Etiquetas «para quién» ──────────────────────────────────────────────────────
  if (sub === '/etiquetas' && metodo === 'POST') {
    const nombre = texto((await cuerpo()).nombre, 30);
    if (!nombre) return invalido('Ponle nombre a la etiqueta.');
    const ya = await env.DB.prepare('SELECT id FROM reactor_etiqueta WHERE lower(nombre) = lower(?1) AND archivada = 0').bind(nombre).first<{ id: string }>();
    if (ya) return ok({ id: ya.id, existente: true });
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO reactor_etiqueta (id, nombre, archivada, creado) VALUES (?1, ?2, 0, ?3)').bind(id, nombre, iso()).run();
    return ok({ id }, 201);
  }
  m = new RegExp(`^/etiquetas/(${ID})$`).exec(sub);
  if (m && metodo === 'PATCH') {
    const fila = await env.DB.prepare('SELECT * FROM reactor_etiqueta WHERE id = ?1').bind(m[1]).first<Etiqueta>();
    if (!fila) return error(404, 'not_found', 'private', 'La etiqueta no existe.');
    const b = await cuerpo();
    const nombre = 'nombre' in b ? (texto(b.nombre, 30) ?? fila.nombre) : fila.nombre;
    const archivada = 'archivada' in b ? uno(b.archivada) : fila.archivada;
    await env.DB.prepare('UPDATE reactor_etiqueta SET nombre = ?2, archivada = ?3 WHERE id = ?1').bind(fila.id, nombre, archivada).run();
    return ok({});
  }

  // ── Por cobrar ──────────────────────────────────────────────────────────────────
  if (sub === '/por-cobrar' && metodo === 'POST') {
    const b = await cuerpo();
    const concepto = texto(b.concepto, 80);
    if (!concepto) return invalido('Escribe de quién o por qué esperas el dinero.');
    const monto = centimos(b.monto);
    if (monto === null) return invalido('Escribe cuánto esperas cobrar.');
    const fecha = b.fecha_esperada ? (esFecha(b.fecha_esperada) ? b.fecha_esperada : undefined) : null;
    if (fecha === undefined) return invalido('La fecha esperada no es válida.');
    const id = crypto.randomUUID();
    const ahora = iso();
    await env.DB.prepare("INSERT INTO reactor_por_cobrar (id, creado, concepto, monto, fecha_esperada, estado, cobrado_total, actualizado) VALUES (?1, ?2, ?3, ?4, ?5, 'pendiente', 0, ?2)")
      .bind(id, ahora, concepto, monto, fecha)
      .run();
    return ok({ id }, 201);
  }
  m = new RegExp(`^/por-cobrar/(${ID})(/cobrar)?$`).exec(sub);
  if (m) {
    const p = await env.DB.prepare('SELECT * FROM reactor_por_cobrar WHERE id = ?1').bind(m[1]).first<PorCobrar>();
    if (!p) return error(404, 'not_found', 'private', 'No existe ese monto por cobrar.');
    const b = await cuerpo();
    if (!m[2] && metodo === 'PATCH') {
      const n = { ...p };
      if ('concepto' in b) n.concepto = texto(b.concepto, 80) ?? p.concepto;
      if ('monto' in b) {
        const v = centimos(b.monto);
        if (v === null) return invalido('El monto no es válido.');
        n.monto = v;
      }
      if ('fecha_esperada' in b) {
        if (b.fecha_esperada === null || b.fecha_esperada === '') n.fecha_esperada = null;
        else if (esFecha(b.fecha_esperada)) n.fecha_esperada = b.fecha_esperada;
        else return invalido('La fecha esperada no es válida.');
      }
      if (b.anular === true) n.estado = 'anulado';
      if (b.anular === false && p.estado === 'anulado') n.estado = 'pendiente';
      await env.DB.prepare('UPDATE reactor_por_cobrar SET concepto = ?2, monto = ?3, fecha_esperada = ?4, estado = ?5, actualizado = ?6 WHERE id = ?1')
        .bind(p.id, n.concepto, n.monto, n.fecha_esperada, n.estado, iso())
        .run();
      return ok({});
    }
    if (m[2] && metodo === 'POST') {
      // Un reenvío del mismo cobro (sin señal, doble toque) devuelve el registro original.
      const previo = typeof b.cliente_id === 'string' ? await env.DB.prepare('SELECT * FROM reactor_movimiento WHERE cliente_id = ?1').bind(b.cliente_id).first() : null;
      if (previo) return ok({ movimiento: previo, repetido: true });
      if (p.estado !== 'pendiente') return invalido('Ese monto ya no está pendiente.');
      const monto = centimos(b.monto) ?? p.monto;
      if (monto > p.monto) return invalido(`Solo quedan ${(p.monto / 100).toFixed(2)} soles por cobrar de este monto.`);
      const r = await registrar(env, {
        cliente_id: b.cliente_id,
        fecha: esFecha(b.fecha) ? b.fecha : hoyLima(),
        tipo: 'ingreso',
        monto,
        cuenta_id: b.cuenta_id,
        categoria_id: null,
        concepto: p.concepto,
        medio: b.medio,
        origen: 'por_cobrar',
        compromiso_id: null,
        periodo: null,
        por_cobrar_id: p.id,
      });
      if (typeof r === 'string') return invalido(r);
      // Un reenvío del mismo cobro no descuenta otra vez lo pendiente.
      if (!r.repetido) {
        const queda = p.monto - monto;
        await env.DB.prepare('UPDATE reactor_por_cobrar SET monto = ?2, estado = ?3, cobrado_total = cobrado_total + ?4, actualizado = ?5 WHERE id = ?1')
          .bind(p.id, queda > 0 ? queda : p.monto, queda > 0 ? 'pendiente' : 'cobrado', monto, iso())
          .run();
      }
      return ok({ movimiento: r.fila, repetido: r.repetido }, r.repetido ? 200 : 201);
    }
    return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
  }

  // ── Pagos fijos de un mes (0.22): todas las cuotas, pagadas o no, de este mes y de los que vienen ────────────────
  if (sub === '/calendario' && metodo === 'GET') {
    const hoy = hoyLima();
    const mes = new URL(request.url).searchParams.get('mes') ?? hoy.slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return invalido('El mes no es válido.');
    // Desde un año atrás hasta un año adelante: suficiente para revisar y programarte.
    const lejos = (a: string, b: string) => Math.abs((Number(a.slice(0, 4)) - Number(b.slice(0, 4))) * 12 + Number(a.slice(5, 7)) - Number(b.slice(5, 7))) > 12;
    if (lejos(mes, hoy.slice(0, 7))) return invalido('Elige un mes dentro de un año desde hoy.');
    const d = await cargar(env);
    return ok({ calendario: calendarioMes(d.compromisos, d.movimientos, mes, hoy) });
  }

  // ── Movimientos ─────────────────────────────────────────────────────────────────
  if (sub === '/movimientos' && metodo === 'GET') {
    const q = new URL(request.url).searchParams;
    const desde = esFecha(q.get('desde')) ? q.get('desde') : '0000-01-01';
    const hasta = esFecha(q.get('hasta')) ? q.get('hasta') : '9999-12-31';
    const extra: string[] = [];
    const args: unknown[] = [desde, hasta];
    for (const campo of ['categoria_id', 'compromiso_id', 'cuenta_id', 'etiqueta_id'] as const) {
      const v = q.get(campo);
      if (v && new RegExp(`^${ID}$`).test(v)) {
        args.push(v);
        extra.push(campo === 'cuenta_id' ? `(cuenta_id = ?${args.length} OR destino_id = ?${args.length})` : `${campo} = ?${args.length}`);
      }
    }
    const { results } = await env.DB.prepare(
      `SELECT * FROM reactor_movimiento WHERE fecha >= ?1 AND fecha <= ?2 ${extra.map((e) => `AND ${e}`).join(' ')} ORDER BY fecha DESC, creado DESC LIMIT 2000`,
    )
      .bind(...args)
      .all();
    return ok({ movimientos: results });
  }
  if (sub === '/movimientos' && metodo === 'POST') {
    const b = await cuerpo();
    const r = await registrar(env, { ...b, origen: de(ORIGENES, b.origen) ?? 'manual', compromiso_id: null, periodo: null });
    if (typeof r === 'string') return invalido(r);
    return ok({ movimiento: r.fila, repetido: r.repetido }, r.repetido ? 200 : 201);
  }
  // Enlazar un gasto ya registrado a la cuota de un pago fijo (lo anotaste como gasto suelto y era la cuota del mes).
  m = new RegExp(`^/movimientos/(${ID})/enlazar$`).exec(sub);
  if (m && metodo === 'POST') {
    const fila = await env.DB.prepare('SELECT * FROM reactor_movimiento WHERE id = ?1').bind(m[1]).first<Movimiento>();
    if (!fila) return error(404, 'not_found', 'private', 'El movimiento no existe.');
    if (fila.tipo !== 'gasto') return invalido('Solo un gasto puede ser la cuota de un pago fijo.');
    if (fila.compromiso_id) return invalido('Este gasto ya está enlazado a un pago fijo.');
    const b = await cuerpo();
    const c = typeof b.compromiso_id === 'string' ? await env.DB.prepare('SELECT * FROM reactor_compromiso WHERE id = ?1').bind(b.compromiso_id).first<Compromiso>() : null;
    if (!c) return invalido('Elige el pago fijo.');
    const periodo = esFecha(b.periodo) ? b.periodo : null;
    if (!periodo || !ocurrencias(c, periodo, periodo).length) return invalido('Esa cuota no corresponde a este pago fijo.');
    if (await env.DB.prepare('SELECT id FROM reactor_movimiento WHERE compromiso_id = ?1 AND periodo = ?2').bind(c.id, periodo).first())
      return invalido('Esa cuota ya está registrada como pagada.');
    // Si el gasto no tenía etiqueta, toma la del pago fijo (Benji): el total de «Para quién» queda completo.
    await env.DB.prepare('UPDATE reactor_movimiento SET compromiso_id = ?2, periodo = ?3, etiqueta_id = COALESCE(etiqueta_id, ?4), actualizado = ?5 WHERE id = ?1')
      .bind(fila.id, c.id, periodo, c.etiqueta_id ?? null, iso())
      .run();
    return ok({ movimiento: await env.DB.prepare('SELECT * FROM reactor_movimiento WHERE id = ?1').bind(fila.id).first() });
  }
  m = new RegExp(`^/movimientos/(${ID})$`).exec(sub);
  if (m && (metodo === 'PATCH' || metodo === 'DELETE')) {
    const fila = await env.DB.prepare('SELECT * FROM reactor_movimiento WHERE id = ?1').bind(m[1]).first<Movimiento & { cliente_id: string; origen: string; por_cobrar_id: string | null }>();
    if (!fila) return error(404, 'not_found', 'private', 'El movimiento no existe.');
    if (metodo === 'DELETE') {
      const st = [env.DB.prepare('DELETE FROM reactor_movimiento WHERE id = ?1').bind(fila.id)];
      // Borrar un cobro devuelve ese monto a «Por cobrar».
      if (fila.por_cobrar_id)
        st.push(
          env.DB.prepare(
            "UPDATE reactor_por_cobrar SET monto = CASE WHEN estado = 'pendiente' THEN monto + ?2 ELSE ?2 END, estado = 'pendiente', cobrado_total = MAX(0, cobrado_total - ?2), actualizado = ?3 WHERE id = ?1",
          ).bind(fila.por_cobrar_id, fila.monto, iso()),
        );
      await env.DB.batch(st);
      return ok({ eliminado: fila });
    }
    const b = await cuerpo();
    if (fila.por_cobrar_id && 'monto' in b && b.monto !== fila.monto) return invalido('Para corregir el monto de un cobro, bórralo y regístralo de nuevo con «Ya me pagaron».');
    const v = await validarMovimiento(env, { ...fila, ...b, tipo: fila.tipo, compromiso_id: fila.compromiso_id, periodo: fila.periodo });
    if (typeof v === 'string') return invalido(v);
    await env.DB.prepare(
      'UPDATE reactor_movimiento SET fecha = ?2, monto = ?3, cuenta_id = ?4, destino_id = ?5, categoria_id = ?6, concepto = ?7, medio = ?8, actualizado = ?9, etiqueta_id = ?10 WHERE id = ?1',
    )
      .bind(fila.id, v.fecha, v.monto, v.cuenta_id, v.destino_id, v.categoria_id, v.concepto, v.medio, iso(), v.etiqueta_id)
      .run();
    return ok({ movimiento: await env.DB.prepare('SELECT * FROM reactor_movimiento WHERE id = ?1').bind(fila.id).first() });
  }

  // ── ¿Me alcanza? y fecha de corte ───────────────────────────────────────────────
  if (sub === '/alcanza' && metodo === 'POST') {
    const b = await cuerpo();
    const monto = centimos(b.monto);
    if (monto === null) return invalido('Escribe un monto mayor que cero.');
    const r = calcular(await cargar(env));
    return ok({ resultado: alcanza(r, monto, typeof b.categoria_id === 'string' ? b.categoria_id : null) });
  }
  if (sub === '/config' && metodo === 'PATCH') {
    const b = await cuerpo();
    if ('corte' in b) {
      if (b.corte === null) await env.DB.prepare("DELETE FROM reactor_config WHERE clave = 'corte'").run();
      else if (esFecha(b.corte) && b.corte >= hoyLima())
        await env.DB.prepare("INSERT INTO reactor_config (clave, valor) VALUES ('corte', ?1) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(b.corte).run();
      else return invalido('La fecha de corte debe ser hoy o un día futuro.');
    }
    if ('salida' in b) {
      if (b.salida === null) await env.DB.prepare("DELETE FROM reactor_config WHERE clave IN ('salida', 'salida_fecha')").run();
      else if (typeof b.salida === 'string' && (await env.DB.prepare('SELECT id FROM reactor_etiqueta WHERE id = ?1 AND archivada = 0').bind(b.salida).first()))
        await env.DB.batch([
          env.DB.prepare("INSERT INTO reactor_config (clave, valor) VALUES ('salida', ?1) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(b.salida),
          env.DB.prepare("INSERT INTO reactor_config (clave, valor) VALUES ('salida_fecha', ?1) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(hoyLima()),
        ]);
      else return invalido('La etiqueta no existe.');
    }
    if ('atajos' in b) {
      if (!Array.isArray(b.atajos) || b.atajos.length > MAX_ATAJOS) return invalido(`Hasta ${MAX_ATAJOS} atajos.`);
      const cats = new Set((await env.DB.prepare('SELECT id FROM reactor_categoria WHERE archivada = 0').all<{ id: string }>()).results.map((c) => c.id));
      const atajos = (b.atajos as Record<string, unknown>[]).map((a) => ({ nombre: texto(a.nombre, 24), categoria_id: a.categoria_id }));
      if (atajos.some((a) => !a.nombre || typeof a.categoria_id !== 'string' || !cats.has(a.categoria_id))) return invalido('Cada atajo necesita nombre y una categoría.');
      await env.DB.prepare("INSERT INTO reactor_config (clave, valor) VALUES ('atajos', ?1) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(JSON.stringify(atajos)).run();
    }
    return ok({});
  }

  // ── Respaldo y restauración ─────────────────────────────────────────────────────
  if (sub === '/respaldo' && metodo === 'GET') {
    const d = await cargar(env);
    return ok({ respaldo: armarRespaldo(d) });
  }
  if (sub === '/respaldo/copia' && metodo === 'GET') {
    const fila = await env.DB.prepare('SELECT id, creado, motivo, datos FROM reactor_copia ORDER BY creado DESC LIMIT 1').first<{ creado: string; motivo: string; datos: string }>();
    if (!fila) return error(404, 'not_found', 'private', 'Todavía no hay copias anteriores.');
    return ok({ creado: fila.creado, motivo: fila.motivo, respaldo: JSON.parse(fila.datos) });
  }
  if (sub === '/respaldo/restaurar' && metodo === 'POST') {
    const b = await cuerpo();
    const v = validarRespaldo(b.respaldo);
    if (typeof v === 'string') return invalido(v);
    const vista = { cuentas: v.cuentas.length, categorias: v.categorias.length, compromisos: v.compromisos.length, movimientos: v.movimientos.length, por_cobrar: v.por_cobrar.length, etiquetas: v.etiquetas.length, exportado: v.exportado };
    if (b.confirmar !== true) return ok({ vista });
    const actual = armarRespaldo(await cargar(env));
    const st: D1PreparedStatement[] = [
      env.DB.prepare('INSERT INTO reactor_copia (id, creado, motivo, datos) VALUES (?1, ?2, ?3, ?4)').bind(crypto.randomUUID(), iso(), 'antes de restaurar', JSON.stringify(actual)),
      env.DB.prepare('DELETE FROM reactor_copia WHERE id NOT IN (SELECT id FROM reactor_copia ORDER BY creado DESC LIMIT 3)'),
      env.DB.prepare('DELETE FROM reactor_movimiento'),
      env.DB.prepare('DELETE FROM reactor_foto'),
      env.DB.prepare('DELETE FROM reactor_por_cobrar'),
      env.DB.prepare('DELETE FROM reactor_etiqueta'),
      env.DB.prepare('DELETE FROM reactor_compromiso'),
      env.DB.prepare('DELETE FROM reactor_categoria'),
      env.DB.prepare('DELETE FROM reactor_cuenta'),
      env.DB.prepare('DELETE FROM reactor_config'),
    ];
    for (const c of v.cuentas)
      st.push(env.DB.prepare('INSERT INTO reactor_cuenta (id, nombre, tipo, saldo_inicial, en_disponible, orden, archivada, creado, fecha_meta, fecha_inicio) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)').bind(c.id, c.nombre, c.tipo, c.saldo_inicial, c.en_disponible, c.orden, c.archivada, c.creado, c.fecha_meta ?? null, c.fecha_inicio ?? null));
    for (const c of v.categorias)
      st.push(env.DB.prepare('INSERT INTO reactor_categoria (id, nombre, limite_mes, orden, archivada, creado) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(c.id, c.nombre, c.limite_mes, c.orden, c.archivada, c.creado));
    for (const c of v.compromisos)
      st.push(env.DB.prepare('INSERT INTO reactor_compromiso (id, nombre, monto, dias, desde, hasta, categoria_id, activo, creado, etiqueta_id, flexible) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)').bind(c.id, c.nombre, c.monto, c.dias, c.desde, c.hasta, c.categoria_id, c.activo, c.creado, c.etiqueta_id ?? null, c.flexible ? 1 : 0));
    for (const x of v.movimientos)
      st.push(
        env.DB.prepare(
          'INSERT INTO reactor_movimiento (id, cliente_id, creado, actualizado, fecha, tipo, monto, cuenta_id, destino_id, categoria_id, concepto, medio, origen, compromiso_id, periodo, por_cobrar_id, etiqueta_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)',
        ).bind(x.id, x.cliente_id, x.creado, x.actualizado, x.fecha, x.tipo, x.monto, x.cuenta_id, x.destino_id, x.categoria_id, x.concepto, x.medio, x.origen, x.compromiso_id, x.periodo, x.por_cobrar_id ?? null, x.etiqueta_id ?? null),
      );
    for (const t of v.etiquetas)
      st.push(env.DB.prepare('INSERT INTO reactor_etiqueta (id, nombre, archivada, creado) VALUES (?1, ?2, ?3, ?4)').bind(t.id, t.nombre, t.archivada, t.creado));
    for (const p of v.por_cobrar)
      st.push(
        env.DB.prepare('INSERT INTO reactor_por_cobrar (id, creado, concepto, monto, fecha_esperada, estado, cobrado_total, actualizado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)').bind(
          p.id, p.creado, p.concepto, p.monto, p.fecha_esperada, p.estado, p.cobrado_total, p.actualizado,
        ),
      );
    for (const [clave, valor] of Object.entries(v.config)) st.push(env.DB.prepare('INSERT INTO reactor_config (clave, valor) VALUES (?1, ?2)').bind(clave, valor));
    await env.DB.batch(st); // atómico: o se restaura todo o nada
    return ok({ vista, restaurado: true });
  }

  return error(404, 'not_found', 'private', 'Ruta no encontrada.');
}

// ── Validaciones ──────────────────────────────────────────────────────────────────

function validarCuenta(b: Record<string, unknown>) {
  const nombre = texto(b.nombre, 60);
  if (!nombre) return 'Ponle nombre a la cuenta.';
  const tipo = de(TIPOS_CUENTA, b.tipo);
  if (!tipo) return 'El tipo de cuenta no es válido.';
  const saldo = centimos(b.saldo_inicial ?? 0, { cero: true, negativo: !esDeuda(tipo) });
  if (saldo === null) return 'El saldo no es válido.';
  // Por defecto: banco y efectivo cuentan para gastar; el ahorro no; la tarjeta reserva lo que debes. Una deuda con una
  // persona que pagas por partes no se reserva entera, salvo que lo pidas.
  const en = 'en_disponible' in b ? uno(b.en_disponible) : tipo === 'ahorro' || tipo === 'persona' ? 0 : 1;
  const meta = b.fecha_meta === undefined || b.fecha_meta === null || b.fecha_meta === '' ? null : esFecha(b.fecha_meta) ? b.fecha_meta : undefined;
  if (meta === undefined) return 'La fecha meta no es válida.';
  // La fecha en que empezó la deuda (el préstamo): por defecto, hoy.
  const inicio = b.fecha_inicio === undefined || b.fecha_inicio === null || b.fecha_inicio === '' ? hoyLima() : esFecha(b.fecha_inicio) && b.fecha_inicio <= hoyLima() ? b.fecha_inicio : undefined;
  if (inicio === undefined) return 'La fecha de la deuda no es válida.';
  return { nombre, tipo, saldo_inicial: saldo, en_disponible: tipo === 'ahorro' ? 0 : en, fecha_meta: tipo === 'persona' ? meta : null, fecha_inicio: tipo === 'persona' ? inicio : null };
}

function validarCategoria(b: Record<string, unknown>) {
  const nombre = texto(b.nombre, 40);
  if (!nombre) return 'Ponle nombre a la categoría.';
  let limite: number | null = null;
  if (b.limite_mes !== undefined && b.limite_mes !== null) {
    limite = centimos(b.limite_mes);
    if (limite === null) return `El límite de ${nombre} no es válido.`;
  }
  return { nombre, limite_mes: limite };
}

async function validarCompromiso(env: Env, b: Record<string, unknown>) {
  const nombre = texto(b.nombre, 60);
  if (!nombre) return 'Ponle nombre al compromiso.';
  let monto: number | null = null;
  if (b.monto !== null && b.monto !== undefined) {
    monto = centimos(b.monto);
    if (monto === null) return 'El monto no es válido.';
  }
  const dias = Array.isArray(b.dias) ? [...new Set(b.dias)].filter((n): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 31) : [];
  if (!dias.length || dias.length > 2 || dias.length !== (b.dias as unknown[]).length) return 'Elige uno o dos días de pago al mes (del 1 al 31).';
  if (!esFecha(b.desde)) return 'Indica desde cuándo pagas.';
  const hasta = b.hasta === null || b.hasta === undefined || b.hasta === '' ? null : esFecha(b.hasta) ? b.hasta : undefined;
  if (hasta === undefined) return 'La fecha de cierre no es válida.';
  if (hasta && hasta < b.desde) return 'El cierre no puede ser antes del inicio.';
  let categoria: string | null = null;
  if (typeof b.categoria_id === 'string' && b.categoria_id) {
    const c = await env.DB.prepare('SELECT id FROM reactor_categoria WHERE id = ?1').bind(b.categoria_id).first();
    if (!c) return 'La categoría no existe.';
    categoria = b.categoria_id;
  }
  let etiqueta: string | null = null;
  if (typeof b.etiqueta_id === 'string' && b.etiqueta_id) {
    const t = await env.DB.prepare('SELECT id FROM reactor_etiqueta WHERE id = ?1').bind(b.etiqueta_id).first();
    if (!t) return 'La etiqueta no existe.';
    etiqueta = b.etiqueta_id;
  }
  return { nombre, monto, dias: JSON.stringify(dias.sort((a, z) => a - z)), desde: b.desde, hasta, categoria_id: categoria, etiqueta_id: etiqueta, flexible: uno(b.flexible) };
}

async function validarMovimiento(env: Env, b: Record<string, unknown>) {
  const tipo = de(TIPOS_MOV, b.tipo);
  if (!tipo) return 'El tipo de movimiento no es válido.';
  const monto = centimos(b.monto);
  if (monto === null) return 'Escribe un monto mayor que cero (hasta S/ 100,000).';
  const fecha = esFecha(b.fecha) ? b.fecha : null;
  if (!fecha) return 'La fecha no es válida.';
  const cuentas = (await env.DB.prepare('SELECT id, tipo, archivada FROM reactor_cuenta').all<{ id: string; tipo: string; archivada: number }>()).results;
  const cuenta = cuentas.find((c) => c.id === b.cuenta_id);
  if (!cuenta) return 'Elige la cuenta.';
  let destino: string | null = null;
  if (tipo === 'transferencia') {
    const d = cuentas.find((c) => c.id === b.destino_id);
    if (!d || d.id === cuenta.id) return 'Elige una cuenta de destino distinta.';
    destino = d.id;
  }
  if (tipo === 'ingreso' && esDeuda(cuenta.tipo)) return 'Un ingreso entra a una cuenta, no a una tarjeta ni a una deuda.';
  let categoria: string | null = null;
  if (typeof b.categoria_id === 'string' && b.categoria_id) {
    const c = await env.DB.prepare('SELECT id FROM reactor_categoria WHERE id = ?1').bind(b.categoria_id).first();
    if (!c) return 'La categoría no existe.';
    categoria = b.categoria_id;
  }
  if (tipo === 'gasto' && !categoria && !b.compromiso_id) return 'Elige en qué gastaste (la categoría).';
  if (tipo !== 'gasto') categoria = tipo === 'ingreso' ? categoria : null;
  const concepto = texto(b.concepto, 80) ?? (tipo === 'transferencia' ? 'Transferencia entre cuentas' : tipo === 'ingreso' ? 'Ingreso' : 'Gasto');
  const medio = cuenta.tipo === 'credito' ? 'credito' : cuenta.tipo === 'persona' ? null : de(MEDIOS, b.medio);
  let etiqueta: string | null = null;
  if (typeof b.etiqueta_id === 'string' && b.etiqueta_id && tipo === 'gasto') {
    const t = await env.DB.prepare('SELECT id FROM reactor_etiqueta WHERE id = ?1').bind(b.etiqueta_id).first();
    if (!t) return 'La etiqueta no existe.';
    etiqueta = b.etiqueta_id;
  }
  return { tipo, monto, fecha, cuenta_id: cuenta.id, destino_id: destino, categoria_id: categoria, concepto, medio, etiqueta_id: etiqueta };
}

/** Guarda un movimiento. El `cliente_id` lo genera el iPhone: si el mismo registro llega dos veces, se devuelve el primero. */
async function registrar(env: Env, b: Record<string, unknown>) {
  const cliente = typeof b.cliente_id === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(b.cliente_id) ? b.cliente_id : null;
  if (!cliente) return 'Falta el identificador del registro.';
  const previo = await env.DB.prepare('SELECT * FROM reactor_movimiento WHERE cliente_id = ?1').bind(cliente).first();
  if (previo) return { fila: previo, repetido: true };
  const v = await validarMovimiento(env, b);
  if (typeof v === 'string') return v;
  if (b.compromiso_id) {
    const pagada = await env.DB.prepare('SELECT id FROM reactor_movimiento WHERE compromiso_id = ?1 AND periodo = ?2').bind(b.compromiso_id, b.periodo).first();
    if (pagada) return 'Esa cuota ya está registrada como pagada.';
  }
  const id = crypto.randomUUID();
  const ahora = iso();
  await env.DB.prepare(
    `INSERT INTO reactor_movimiento (id, cliente_id, creado, actualizado, fecha, tipo, monto, cuenta_id, destino_id, categoria_id, concepto, medio, origen, compromiso_id, periodo, por_cobrar_id, etiqueta_id)
     VALUES (?1, ?2, ?3, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16) ON CONFLICT (cliente_id) DO NOTHING`,
  )
    .bind(id, cliente, ahora, v.fecha, v.tipo, v.monto, v.cuenta_id, v.destino_id, v.categoria_id, v.concepto, v.medio, b.origen ?? 'manual', b.compromiso_id ?? null, b.periodo ?? null, b.por_cobrar_id ?? null, v.etiqueta_id)
    .run();
  const fila = await env.DB.prepare('SELECT * FROM reactor_movimiento WHERE cliente_id = ?1').bind(cliente).first();
  return { fila, repetido: (fila as { id: string }).id !== id };
}

/** Para el bot de Telegram (pagos desde una foto): mismas validaciones y la misma protección contra duplicados. */
export const registrarMovimiento = (env: Env, b: Record<string, unknown>) => registrar(env, b);

function armarRespaldo(d: Datos) {
  return {
    esquema: ESQUEMA_RESPALDO,
    version: VERSION_RESPALDO,
    exportado: iso(),
    moneda: 'PEN',
    unidad: 'céntimos',
    cuentas: d.cuentas,
    categorias: d.categorias,
    compromisos: d.compromisos,
    movimientos: d.movimientos,
    por_cobrar: d.porCobrar,
    etiquetas: d.etiquetas,
    config: d.config,
  };
}

interface Respaldo {
  exportado: string;
  cuentas: (Cuenta & { creado: string })[];
  categorias: (Categoria & { creado: string })[];
  compromisos: (Compromiso & { creado: string })[];
  movimientos: (Movimiento & { cliente_id: string; creado: string; actualizado: string; origen: string; por_cobrar_id?: string | null })[];
  por_cobrar: PorCobrar[];
  etiquetas: (Etiqueta & { creado: string })[];
  config: Record<string, string>;
}

/** Revisa versión, esquema y cada fila antes de tocar nada. */
export function validarRespaldo(r: unknown): Respaldo | string {
  if (!r || typeof r !== 'object') return 'El archivo no es un respaldo de REACTOR.';
  const x = r as Record<string, unknown>;
  if (x.esquema !== ESQUEMA_RESPALDO) return 'El archivo no es un respaldo de REACTOR.';
  if (x.version !== VERSION_RESPALDO) return `Versión de respaldo no compatible (${String(x.version)}).`;
  for (const k of ['cuentas', 'categorias', 'compromisos', 'movimientos'] as const) if (!Array.isArray(x[k])) return `Al respaldo le falta «${k}».`;
  const str = (v: unknown) => typeof v === 'string';
  const int = (v: unknown) => Number.isInteger(v);
  const intN = (v: unknown) => v === null || Number.isInteger(v);
  const strN = (v: unknown) => v === null || typeof v === 'string';
  const cuentas = x.cuentas as Respaldo['cuentas'];
  if (!cuentas.every((c) => str(c.id) && str(c.nombre) && de(TIPOS_CUENTA, c.tipo) && int(c.saldo_inicial) && int(c.en_disponible) && int(c.orden) && int(c.archivada) && str(c.creado)))
    return 'Hay una cuenta con datos incompletos.';
  const categorias = x.categorias as Respaldo['categorias'];
  if (!categorias.every((c) => str(c.id) && str(c.nombre) && intN(c.limite_mes) && int(c.orden) && int(c.archivada) && str(c.creado)))
    return 'Hay una categoría con datos incompletos.';
  const compromisos = x.compromisos as Respaldo['compromisos'];
  if (!compromisos.every((c) => str(c.id) && str(c.nombre) && intN(c.monto) && str(c.dias) && esFecha(c.desde) && strN(c.hasta) && strN(c.categoria_id) && int(c.activo) && str(c.creado)))
    return 'Hay un compromiso con datos incompletos.';
  const movimientos = x.movimientos as Respaldo['movimientos'];
  const ids = new Set(cuentas.map((c) => c.id));
  if (
    !movimientos.every(
      (m) =>
        str(m.id) && str(m.cliente_id) && str(m.creado) && str(m.actualizado) && esFecha(m.fecha) && de(TIPOS_MOV, m.tipo) && int(m.monto) && m.monto > 0 &&
        ids.has(m.cuenta_id) && strN(m.destino_id) && strN(m.categoria_id) && str(m.concepto) && strN(m.medio) && str(m.origen) && strN(m.compromiso_id) && strN(m.periodo),
    )
  )
    return 'Hay un movimiento con datos incompletos o de una cuenta que no está en el respaldo.';
  // «por_cobrar» llegó en 0.20.1: los respaldos anteriores no lo traen y se restauran igual.
  const porCobrar = (Array.isArray(x.por_cobrar) ? x.por_cobrar : []) as PorCobrar[];
  if (!porCobrar.every((p) => str(p.id) && str(p.creado) && str(p.concepto) && int(p.monto) && p.monto > 0 && strN(p.fecha_esperada) && ['pendiente', 'cobrado', 'anulado'].includes(p.estado) && int(p.cobrado_total) && str(p.actualizado)))
    return 'Hay un monto por cobrar con datos incompletos.';
  if (!movimientos.every((m) => (m.por_cobrar_id === undefined || strN(m.por_cobrar_id)) && (m.etiqueta_id === undefined || strN(m.etiqueta_id))))
    return 'Hay un movimiento con datos incompletos.';
  // «etiquetas» llegó en 0.20.2.
  const etiquetas = (Array.isArray(x.etiquetas) ? x.etiquetas : []) as Respaldo['etiquetas'];
  if (!etiquetas.every((t) => str(t.id) && str(t.nombre) && int(t.archivada) && str(t.creado))) return 'Hay una etiqueta con datos incompletos.';
  const config = x.config && typeof x.config === 'object' ? Object.fromEntries(Object.entries(x.config as Record<string, unknown>).filter(([, v]) => typeof v === 'string')) as Record<string, string> : {};
  return { exportado: str(x.exportado) ? (x.exportado as string) : '', cuentas, categorias, compromisos, movimientos, por_cobrar: porCobrar, etiquetas, config };
}
