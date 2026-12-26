// REACTOR · pagos desde una foto, por el bot de Telegram propio de REACTOR (0.44). PRIVADO.
// Es un bot aparte del de ARC (secreto REACTOR_TELEGRAM_TOKEN) y solo atiende tu chat privado (TELEGRAM_CHAT_ID).
// Envías al bot la foto de un voucher (Yape, Plin, transferencia, tarjeta) y JARVIS la lee con el modelo de visión
// de Workers AI, dentro de la asignación gratuita diaria. Nada se guarda sin tu ✅ Guardar:
// - La foto no se almacena: se lee en memoria y se descarta. Solo queda lo que se leyó y lo que confirmaste.
// - Lo que no se lee con claridad queda vacío y te lo pregunto; no se completa con suposiciones.
// - La cuenta siempre la eliges tú (salvo que REACTOR tenga una sola).
import type { Env } from './env';
import { error, json } from './http/headers';
import { finDeMes, hoyLima, pendientes, sumarDias, type Compromiso, type Movimiento } from './reactor-calculo';
import { registrarMovimiento } from './reactor';
import { MODELO_VISION, MODELO_VISION_PRINCIPAL, promptLectura, fechaISO, interpretarLectura, montoACentimos, type Lectura } from './reactor-foto-lectura';

const MAX_BYTES = 4 * 1024 * 1024;
const CADUCA_MS = 24 * 3_600_000;
// Todas tus cuentas y categorías, como en la app (Telegram admite hasta 100 botones por mensaje).
const MAX_CUENTAS = 12;
const MAX_CATEGORIAS = 40;
const MAX_ATAJOS = 12;

type Esperando = 'monto' | 'fecha' | 'concepto' | null;

interface Borrador {
  lectura: Lectura;
  tipo: 'gasto' | 'ingreso';
  monto: number | null;
  fecha: string | null;
  concepto: string | null;
  medio: Lectura['medio'];
  cuenta_id: string | null;
  categoria_id: string | null;
  /** Índice → id, fijado al dibujar la ficha: un botón viejo no apunta a otra cuenta. */
  cuentas: string[];
  categorias: string[];
  mensaje_id: number | null;
  duplicado: boolean;
  /** Lo que escribiste junto a la foto (p. ej. «colectivo»): concepto y pista de categoría. */
  nota?: string | null;
  /** Etiqueta de REACTOR nombrada en el texto de la foto (p. ej. Benji). */
  etiqueta_id?: string | null;
  /** 'rapida': ficha corta con atajos de un toque (por defecto). 'detalle': todos los controles. */
  modo?: 'rapida' | 'detalle';
  /** Atajos y etiquetas tal como se mostraron (índice → dato), igual que cuentas y categorías. */
  atajos?: { nombre: string; categoria_id: string }[];
  etiquetas?: string[];
  /** Cuota de un pago fijo que este pago salda (como «¿Es la cuota de…?» de la app). */
  cuota?: { compromiso_id: string; periodo: string; nombre: string } | null;
  /** Cuotas ofrecidas en la ficha (índice → cuota). */
  cuotas?: { compromiso_id: string; periodo: string; nombre: string }[];
}

interface Fila {
  id: string;
  creado: string;
  estado: string;
  datos: string;
  esperando: Esperando;
  movimiento_id: string | null;
}

/** Llamada a la API de Telegram con el bot de REACTOR (nunca con el de ARC). */
export async function llamar<T = any>(env: Env, metodo: string, cuerpo: unknown): Promise<T | null> {
  if (!env.REACTOR_TELEGRAM_TOKEN) return null;
  try {
    const r = await fetch(`${env.TELEGRAM_API ?? 'https://api.telegram.org'}/bot${env.REACTOR_TELEGRAM_TOKEN}/${metodo}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    const d = (await r.json().catch(() => null)) as { ok?: boolean; result?: T } | null;
    return r.ok && d?.ok ? (d.result ?? null) : null;
  } catch {
    return null;
  }
}

const iso = () => new Date().toISOString();
const soles = (c: number) => `S/ ${(c / 100).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fechaCorta = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`;
const NOMBRE_MEDIO: Record<string, string> = { yape: 'Yape', plin: 'Plin', efectivo: 'Efectivo', transferencia: 'Transferencia', debito: 'Tarjeta de débito', credito: 'Tarjeta de crédito', otro: 'Otro' };
const enviar = (env: Env, chatId: number, text: string, extra: Record<string, unknown> = {}) =>
  llamar<{ message_id: number }>(env, 'sendMessage', { chat_id: chatId, text, link_preview_options: { is_disabled: true }, ...extra });

/** Concepto propuesto: la contraparte y lo que se pagó, si el comprobante lo dice («Sedapal · Consumo de Agua»). */
export function conceptoDe(l: Lectura, tipo: 'gasto' | 'ingreso'): string | null {
  if (!l.contraparte && !l.detalle) return null;
  const quien = l.contraparte ? (tipo === 'ingreso' ? `De ${l.contraparte}` : l.contraparte) : null;
  return [quien, l.detalle].filter(Boolean).join(' · ').slice(0, 80);
}

const normal = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
const palabras = (t: string) => normal(t).split(' ').filter((w) => w.length >= 3);
/** Misma palabra o una con la otra como raíz («pasaje» ↔ «pasajes», «taxi» ↔ «taxis»). */
const parecidas = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));

/**
 * Categoría a partir de lo que escribiste junto a la foto: primero el nombre de una categoría, luego un atajo de
 * REACTOR (p. ej. «Taxis» → Pasajes). Si no coincide nada, null: no se adivina.
 */
export function categoriaPorNota(nota: string, categorias: { id: string; nombre: string }[], atajos: { nombre: string; categoria_id: string }[]): string | null {
  const ws = palabras(nota);
  const coincide = (nombre: string) => palabras(nombre).some((p) => ws.some((w) => parecidas(w, p)));
  const cat = categorias.find((c) => coincide(c.nombre));
  if (cat) return cat.id;
  const at = atajos.find((a) => coincide(a.nombre) && categorias.some((c) => c.id === a.categoria_id));
  return at?.categoria_id ?? null;
}

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// ── Lectura con el modelo de visión ───────────────────────────────────────────────

type Resultado = { ok: true; texto: string } | { ok: false; motivo: 'cuota' | 'sin_servicio' | 'error' };

async function leerImagen(env: Env, bytes: Uint8Array, mime: string, categorias: string[]): Promise<Resultado> {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const imagen = `data:${mime};base64,${btoa(bin)}`;
  const mensajes = [
    { role: 'system', content: 'Extraes datos de comprobantes de pago. Respondes solo JSON. Nunca inventas datos.' },
    { role: 'user', content: promptLectura(categorias) },
  ];
  try {
    if (env.WHISPER_API) {
      // Pruebas: el servidor simulado responde como el modelo.
      const r = await fetch(`${env.WHISPER_API}/vision`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ modelo: MODELO_VISION, bytes: bytes.length, mime, prompt: promptLectura(categorias) }) });
      if (r.status === 429) return { ok: false, motivo: 'cuota' };
      if (!r.ok) return { ok: false, motivo: 'error' };
      const t = ((await r.json()) as { response?: string }).response;
      return t ? { ok: true, texto: t } : { ok: false, motivo: 'error' };
    }
    if (!env.AI) return { ok: false, motivo: 'sin_servicio' };
    const texto = (r: unknown) => (typeof r === 'string' ? r : typeof (r as { response?: unknown })?.response === 'string' ? (r as { response: string }).response : (r as { response?: unknown })?.response ? JSON.stringify((r as { response: unknown }).response) : '').trim();
    let ultimo: unknown = null;
    // 1) Llama 4 Scout: lee mejor los números pequeños y distingue el monto del celular o del código.
    try {
      const r = await env.AI.run(MODELO_VISION_PRINCIPAL as Parameters<Ai['run']>[0], {
        messages: [mensajes[0], { role: 'user', content: [{ type: 'text', text: mensajes[1].content }, { type: 'image_url', image_url: { url: imagen } }] }],
        max_tokens: 400,
        temperature: 0,
      } as never);
      const t = texto(r);
      if (t) return { ok: true, texto: t };
      ultimo = 'respuesta vacía (principal)';
    } catch (e) {
      ultimo = e;
      if (/4006|limit|quota|neuron/i.test(String(e))) return { ok: false, motivo: 'cuota' };
    }
    // 2) Respaldo: Llama 3.2 Vision. Formatos de imagen que admite el modelo, del más habitual al menos: bytes, base64 y data URL.
    const formatos: unknown[] = [Array.from(bytes), btoa(bin), imagen];
    const correr = (image: unknown) =>
      env.AI!.run(MODELO_VISION as Parameters<Ai['run']>[0], { messages: mensajes, image, max_tokens: 300, temperature: 0 } as never) as Promise<{ response?: unknown } | string>;
    for (const image of formatos) {
      try {
        let r: { response?: unknown } | string;
        try {
          r = await correr(image);
        } catch (e) {
          // La primera vez, el modelo pide aceptar la licencia de Meta: se acepta una sola vez y se reintenta.
          if (!/agree|licen|5016/i.test(String(e))) throw e;
          await env.AI.run(MODELO_VISION as Parameters<Ai['run']>[0], { prompt: 'agree' } as never).catch(() => null);
          r = await correr(image);
        }
        const t = texto(r);
        if (t) {
          if (ultimo) console.error(JSON.stringify({ level: 'info', evento: 'reactor-foto-vision-respaldo', detalle: String((ultimo as Error)?.message ?? ultimo).slice(0, 300) }));
          return { ok: true, texto: t };
        }
        ultimo = 'respuesta vacía';
      } catch (e) {
        ultimo = e;
        if (/4006|limit|quota|neuron/i.test(String(e))) break;
      }
    }
    // Solo el motivo técnico (nunca la imagen ni sus datos) para poder corregirlo desde los registros.
    console.error(JSON.stringify({ level: 'warn', evento: 'reactor-foto-vision', detalle: String((ultimo as Error)?.message ?? ultimo).slice(0, 300) }));
    return { ok: false, motivo: /4006|limit|quota|neuron/i.test(String(ultimo)) ? 'cuota' : 'error' };
  } catch (e) {
    return { ok: false, motivo: /4006|limit|quota|neuron/i.test(String(e)) ? 'cuota' : 'error' };
  }
}

/** La foto más grande que no pase de 4 MB, o una imagen enviada como archivo. */
function elegirArchivo(msg: any): { file_id: string; mime: string } | null {
  if (Array.isArray(msg.photo) && msg.photo.length) {
    const fotos = [...msg.photo].sort((a, b) => (b.file_size ?? 0) - (a.file_size ?? 0));
    const f = fotos.find((p) => !p.file_size || p.file_size <= MAX_BYTES) ?? fotos.at(-1);
    return f?.file_id ? { file_id: String(f.file_id), mime: 'image/jpeg' } : null;
  }
  const d = msg.document;
  if (d?.file_id && /^image\/(jpeg|png|webp)$/.test(String(d.mime_type ?? '')) && (!d.file_size || d.file_size <= MAX_BYTES))
    return { file_id: String(d.file_id), mime: String(d.mime_type) };
  return null;
}

export const esFotoDePago = (msg: any) => Boolean((Array.isArray(msg?.photo) && msg.photo.length) || /^image\//.test(String(msg?.document?.mime_type ?? '')));

async function descargar(env: Env, fileId: string): Promise<Uint8Array | null> {
  const f = await llamar<{ file_path?: string; file_size?: number }>(env, 'getFile', { file_id: fileId });
  if (!f?.file_path || (f.file_size ?? 0) > MAX_BYTES) return null;
  try {
    const r = await fetch(`${env.TELEGRAM_API ?? 'https://api.telegram.org'}/file/bot${env.REACTOR_TELEGRAM_TOKEN}/${f.file_path}`);
    if (!r.ok) return null;
    const b = new Uint8Array(await r.arrayBuffer());
    return b.length && b.length <= MAX_BYTES ? b : null;
  } catch {
    return null;
  }
}

// ── Borradores en D1 ──────────────────────────────────────────────────────────────

async function leer(env: Env, id: string): Promise<(Fila & { b: Borrador }) | null> {
  const f = await env.DB.prepare('SELECT * FROM reactor_foto WHERE id = ?1').bind(id).first<Fila>();
  if (!f) return null;
  return { ...f, b: JSON.parse(f.datos) as Borrador };
}

const guardarBorrador = (env: Env, id: string, b: Borrador, esperando: Esperando, estado = 'borrador', movimiento: string | null = null) =>
  env.DB.prepare('UPDATE reactor_foto SET datos = ?2, esperando = ?3, estado = ?4, movimiento_id = COALESCE(?5, movimiento_id), actualizado = ?6 WHERE id = ?1')
    .bind(id, JSON.stringify(b), esperando, estado, movimiento, iso())
    .run();

async function opciones(env: Env) {
  const cuentas = (await env.DB.prepare('SELECT id, nombre, tipo FROM reactor_cuenta WHERE archivada = 0 ORDER BY orden, creado').all<{ id: string; nombre: string; tipo: string }>()).results;
  const categorias = (await env.DB.prepare('SELECT id, nombre FROM reactor_categoria WHERE archivada = 0 ORDER BY orden, creado').all<{ id: string; nombre: string }>()).results;
  return { cuentas, categorias };
}

// ── Ficha y botones ───────────────────────────────────────────────────────────────

const boton = (text: string, data: string) => ({ text, callback_data: `r:${data}` });

function faltantes(b: Borrador): string[] {
  const f: string[] = [];
  if (!b.monto) f.push('el monto');
  if (!b.fecha) f.push('la fecha');
  if (!b.cuenta_id) f.push('la cuenta');
  if (b.tipo === 'gasto' && !b.categoria_id && !b.cuota) f.push('la categoría');
  return f;
}

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];
const etiquetaCuota = (c: { nombre: string; periodo: string }) => `${c.nombre} · ${Number(c.periodo.slice(8, 10))} ${MESES_CORTOS[Number(c.periodo.slice(5, 7)) - 1]}`;

/**
 * «¿Es la cuota de…?», igual que la app: las cuotas sin pagar (vencidas o de este mes) de los pagos fijos de la
 * categoría elegida o cuyo nombre aparece en el comprobante o en tu texto. Como mucho 3, la más antigua primero.
 */
async function cuotasPosibles(env: Env, b: Borrador) {
  if (b.tipo !== 'gasto') return [];
  const compromisos = (await env.DB.prepare('SELECT * FROM reactor_compromiso WHERE activo = 1').all<Compromiso>()).results;
  if (!compromisos.length) return [];
  const pagos = (await env.DB.prepare('SELECT compromiso_id, periodo FROM reactor_movimiento WHERE compromiso_id IS NOT NULL').all<Movimiento>()).results;
  const hoy = hoyLima();
  const corte = finDeMes(b.fecha && b.fecha > hoy ? b.fecha : hoy);
  const texto = palabras([b.nota, b.lectura.contraparte, b.lectura.detalle, b.concepto].filter(Boolean).join(' '));
  const porNombre = (c: Compromiso) => palabras(c.nombre).some((p) => texto.some((w) => parecidas(w, p)));
  const elegibles = new Map(compromisos.filter((c) => (b.categoria_id && c.categoria_id === b.categoria_id) || porNombre(c)).map((c) => [c.id, c]));
  return pendientes([...elegibles.values()], pagos as Movimiento[], hoy, corte)
    .slice(0, 3)
    .map((p) => ({ compromiso_id: p.compromiso_id, periodo: p.fecha, nombre: p.nombre, monto: p.monto, porNombre: porNombre(elegibles.get(p.compromiso_id)!) }));
}

/** Filas de botones «📌 ¿Es la cuota de…?» y la línea de la ficha. */
async function bloqueCuotas(env: Env, id: string, b: Borrador) {
  const cs = await cuotasPosibles(env, b);
  b.cuotas = cs.map(({ compromiso_id, periodo, nombre }) => ({ compromiso_id, periodo, nombre }));
  if (b.cuota && !cs.some((c) => c.compromiso_id === b.cuota!.compromiso_id && c.periodo === b.cuota!.periodo)) b.cuota = null;
  const sel = (c: { compromiso_id: string; periodo: string }) => b.cuota?.compromiso_id === c.compromiso_id && b.cuota?.periodo === c.periodo;
  const filas = cs.map((c, i) => [boton(`${sel(c) ? '✓ ' : ''}📌 ${etiquetaCuota(c)}`.slice(0, 40), `q:${id}:${i}`)]);
  const linea = b.cuota ? `📌 Paga la cuota de ${etiquetaCuota(b.cuota)}` : cs.length ? '📌 ¿Es la cuota de un pago fijo? Tócala abajo.' : '';
  return { filas, linea };
}

async function fichaDetalle(env: Env, id: string, b: Borrador, nota?: string) {
  const { cuentas, categorias } = await opciones(env);
  const etiquetasNombres = new Map(
    b.etiqueta_id ? (await env.DB.prepare('SELECT id, nombre FROM reactor_etiqueta WHERE id = ?1').bind(b.etiqueta_id).all<{ id: string; nombre: string }>()).results.map((e) => [e.id, e.nombre]) : [],
  );
  const nombre = (lista: { id: string; nombre: string }[], x: string | null) => lista.find((c) => c.id === x)?.nombre ?? null;
  b.cuentas = cuentas.slice(0, MAX_CUENTAS).map((c) => c.id);
  b.categorias = categorias.slice(0, MAX_CATEGORIAS).map((c) => c.id);
  const lineas = [
    '🧾 Comprobante leído · revísalo antes de guardar',
    '',
    `${b.tipo === 'gasto' ? '💸 Gasto' : '💰 Ingreso'} · ${b.monto ? soles(b.monto) : '❔ monto sin leer'}`,
    `📅 ${b.fecha ? fechaCorta(b.fecha) : '❔ fecha sin leer'}`,
    `📝 ${b.concepto ?? '❔ sin concepto'}`,
    b.medio ? `💳 ${NOMBRE_MEDIO[b.medio]}` : '',
    `🏦 Cuenta: ${nombre(cuentas, b.cuenta_id) ?? 'elige abajo'}`,
    b.tipo === 'gasto' ? `🗂 Categoría: ${nombre(categorias, b.categoria_id) ?? 'elige abajo'}` : '',
    b.etiqueta_id ? `🏷 Etiqueta: ${etiquetasNombres.get(b.etiqueta_id) ?? '—'}` : '',
    b.lectura.operacion ? `#️⃣ Operación ${b.lectura.operacion}` : '',
  ].filter((l) => l !== '');
  const cuotasDet = await bloqueCuotas(env, id, b);
  if (cuotasDet.linea) lineas.push(cuotasDet.linea);
  if (b.lectura.montoDudoso && !b.monto) lineas.push('', '🔎 El número que leí como monto parecía ser el celular, el código de seguridad o la operación. Escribe el monto con ✏️ Monto.');
  if (b.lectura.moneda === 'USD') lineas.push('', '💵 El comprobante está en dólares. REACTOR registra en soles: toca ✏️ Monto y escribe el monto en soles que te cobraron.');
  if (!b.lectura.comprobante) lineas.push('', '🤔 No parece un comprobante de pago. Si lo es, completa los datos a mano.');
  if (b.duplicado) lineas.push('', '⚠️ Ya guardaste un comprobante con este mismo número de operación.');
  const falta = faltantes(b);
  lineas.push('', falta.length ? `Falta ${falta.join(', ').replace(/, ([^,]*)$/, ' y $1')}.` : 'Todo listo. Revisa y toca ✅ Guardar.');
  if (nota) lineas.push('', nota);

  const filas: ReturnType<typeof boton>[][] = [];
  filas.push([boton(b.tipo === 'gasto' ? '↔ Es un ingreso' : '↔ Es un gasto', `t:${id}`)]);
  const cBotones = cuentas.slice(0, MAX_CUENTAS).map((c, i) => boton(`${c.id === b.cuenta_id ? '✓ ' : ''}${c.nombre}`.slice(0, 30), `c:${id}:${i}`));
  for (let i = 0; i < cBotones.length; i += 2) filas.push(cBotones.slice(i, i + 2));
  if (b.tipo === 'gasto') {
    const gBotones = categorias.slice(0, MAX_CATEGORIAS).map((c, i) => boton(`${c.id === b.categoria_id ? '✓ ' : ''}${c.nombre}`.slice(0, 30), `g:${id}:${i}`));
    for (let i = 0; i < gBotones.length; i += 3) filas.push(gBotones.slice(i, i + 3));
  }
  filas.push(...cuotasDet.filas);
  filas.push([boton('✏️ Monto', `e:${id}:monto`), boton('📅 Fecha', `e:${id}:fecha`), boton('📝 Concepto', `e:${id}:concepto`)]);
  if (!b.fecha) filas.push([boton('📅 Fue hoy', `h:${id}:0`), boton('📅 Fue ayer', `h:${id}:1`)]);
  filas.push([boton(b.duplicado ? '✅ Guardar de todos modos' : '✅ Guardar', `s:${id}`), boton('🗑 Descartar', `d:${id}`)]);
  return { text: lineas.join('\n'), reply_markup: { inline_keyboard: filas } };
}

async function leerAtajos(env: Env, categorias: { id: string }[]) {
  const f = await env.DB.prepare("SELECT valor FROM reactor_config WHERE clave = 'atajos'").first<{ valor: string }>();
  try {
    const a = f ? (JSON.parse(f.valor) as { nombre: string; categoria_id: string }[]) : [];
    return Array.isArray(a) ? a.filter((x) => x?.nombre && categorias.some((c) => c.id === x.categoria_id)) : [];
  } catch {
    return [];
  }
}

/** Lo que falta y no se puede resolver con un toque: obliga a la ficha completa. */
const necesitaDetalle = (b: Borrador) => !b.monto || !b.fecha || !b.cuenta_id || b.lectura.moneda === 'USD' || !b.lectura.comprobante;

/**
 * Ficha rápida: lo leído en tres líneas y, debajo, tus atajos de REACTOR. Un toque en un atajo pone su categoría y
 * guarda. Si la categoría ya está propuesta, «✅ Guardar» basta. Lo demás, en «✏️ Cambiar algo».
 */
async function fichaRapida(env: Env, id: string, b: Borrador, nota?: string) {
  const { cuentas, categorias } = await opciones(env);
  const atajos = (await leerAtajos(env, categorias)).slice(0, MAX_ATAJOS);
  const etiquetas = (await env.DB.prepare('SELECT id, nombre FROM reactor_etiqueta WHERE archivada = 0 ORDER BY creado').all<{ id: string; nombre: string }>()).results.slice(0, 3);
  const nombre = (lista: { id: string; nombre: string }[], x: string | null | undefined) => lista.find((c) => c.id === x)?.nombre ?? null;
  b.cuentas = cuentas.slice(0, MAX_CUENTAS).map((c) => c.id);
  b.categorias = categorias.slice(0, MAX_CATEGORIAS).map((c) => c.id);
  b.atajos = atajos;
  b.etiquetas = etiquetas.map((e) => e.id);
  const cat = nombre(categorias, b.categoria_id);
  const lineas = [
    `🧾 ${soles(b.monto!)} · ${b.medio ? NOMBRE_MEDIO[b.medio] : 'Pago'} · ${fechaCorta(b.fecha!)}`,
    b.concepto ?? '',
    `🏦 ${nombre(cuentas, b.cuenta_id)}${b.tipo === 'gasto' ? `  ·  🗂 ${cat ?? '¿en qué fue?'}` : '  ·  💰 Ingreso'}${b.etiqueta_id ? `  ·  🏷 ${nombre(etiquetas, b.etiqueta_id) ?? ''}` : ''}`,
  ].filter(Boolean);
  const cuotasRap = await bloqueCuotas(env, id, b);
  if (cuotasRap.linea) lineas.push(cuotasRap.linea);
  if (b.duplicado) lineas.push('', '⚠️ Ya guardaste un comprobante con este mismo número de operación.');
  if (nota) lineas.push('', nota);
  if (b.tipo === 'gasto' && !cat && !b.cuota) lineas.push('', 'Toca en qué fue y queda guardado:');

  const filas: ReturnType<typeof boton>[][] = [];
  if (b.cuota) filas.push([boton(`✅ Guardar como cuota de ${b.cuota.nombre}`.slice(0, 40), `s:${id}`)]);
  else if (b.tipo === 'ingreso' || cat) filas.push([boton(`✅ Guardar${cat ? ` en ${cat}` : ''}`.slice(0, 40), `s:${id}`)]);
  filas.push(...cuotasRap.filas);
  if (b.tipo === 'gasto') {
    // Tus atajos de REACTOR (los mismos de la app); si no tienes, tus categorías.
    const rapidos = atajos.length
      ? atajos.map((a, i) => boton(`⚡ ${a.nombre}`.slice(0, 30), `a:${id}:${i}`))
      : categorias.slice(0, MAX_CATEGORIAS).map((c, i) => boton(`⚡ ${c.nombre}`.slice(0, 30), `g:${id}:${i}:1`));
    for (let i = 0; i < rapidos.length; i += 3) filas.push(rapidos.slice(i, i + 3));
    if (etiquetas.length) filas.push(etiquetas.map((e, i) => boton(`${e.id === b.etiqueta_id ? '✓ ' : ''}🏷 ${e.nombre}`.slice(0, 30), `k:${id}:${i}`)));
  }
  filas.push([boton('✏️ Cambiar algo', `m:${id}`), boton('🗑', `d:${id}`)]);
  return { text: lineas.join('\n'), reply_markup: { inline_keyboard: filas } };
}

function ficha(env: Env, id: string, b: Borrador, nota?: string) {
  return b.modo === 'detalle' || necesitaDetalle(b) ? fichaDetalle(env, id, b, nota) : fichaRapida(env, id, b, nota);
}

async function mostrar(env: Env, chatId: number, id: string, b: Borrador, esperando: Esperando, nota?: string, nuevo = false) {
  const vista = await ficha(env, id, b, nota);
  if (!nuevo && b.mensaje_id) {
    const r = await llamar(env, 'editMessageText', { chat_id: chatId, message_id: b.mensaje_id, ...vista, link_preview_options: { is_disabled: true } });
    if (r) return guardarBorrador(env, id, b, esperando);
  }
  const m = await enviar(env, chatId, vista.text, { reply_markup: vista.reply_markup });
  if (m) b.mensaje_id = m.message_id;
  await guardarBorrador(env, id, b, esperando);
}

// ── Entrada: una foto ─────────────────────────────────────────────────────────────

export async function atenderFoto(env: Env, chatId: number, msg: any): Promise<void> {
  const archivo = elegirArchivo(msg);
  if (!archivo) return void (await enviar(env, chatId, '📷 Envíame la foto como imagen (JPG o PNG, hasta 4 MB).'));
  const { cuentas, categorias } = await opciones(env);
  if (!cuentas.length) return void (await enviar(env, chatId, '⚙️ Primero configura REACTOR en la app (Mi espacio › REACTOR). Después podrás registrar pagos con una foto.'));

  // Limpieza: los borradores que no se guardaron se borran a los 7 días.
  await env.DB.prepare("DELETE FROM reactor_foto WHERE estado != 'guardado' AND actualizado < ?1").bind(new Date(Date.now() - 7 * 24 * 3_600_000).toISOString()).run();
  const aviso = await enviar(env, chatId, '📷 Leyendo el comprobante…');
  const bytes = await descargar(env, archivo.file_id);
  const terminar = async (texto: string) => {
    if (aviso) await llamar(env, 'editMessageText', { chat_id: chatId, message_id: aviso.message_id, text: texto });
    else await enviar(env, chatId, texto);
  };
  if (!bytes) return terminar('No pude descargar la foto. Vuelve a enviarla, por favor.');
  const r = await leerImagen(env, bytes, archivo.mime, categorias.map((c) => c.nombre));
  if (!r.ok)
    return terminar(
      r.motivo === 'cuota'
        ? '⏳ Se agotó la lectura gratuita de fotos de hoy. Registra el pago en la app; mañana vuelve a funcionar.'
        : r.motivo === 'sin_servicio'
          ? 'La lectura de fotos no está disponible en este momento. Registra el pago en la app.'
          : 'No pude leer la foto. Prueba con una captura más nítida o registra el pago en la app.',
    );

  const hoy = hoyLima();
  const lectura = interpretarLectura(r.texto, hoy);
  const duplicado = lectura.operacion
    ? Boolean(await env.DB.prepare("SELECT 1 FROM reactor_foto WHERE estado = 'guardado' AND json_extract(datos, '$.lectura.operacion') = ?1").bind(lectura.operacion).first())
    : false;
  const unaCuenta = cuentas.length === 1 ? cuentas[0].id : null;
  const tipo = lectura.tipo ?? 'gasto';
  // Lo que escribiste junto a la foto manda: es el concepto y la pista para la categoría.
  const nota = typeof msg.caption === 'string' && msg.caption.trim() ? msg.caption.trim().replace(/\s+/g, ' ').slice(0, 60) : null;
  // Con texto tuyo, el concepto es tu texto y a quién pagaste; el detalle del comprobante ya no se repite.
  const quien = lectura.contraparte ? (tipo === 'ingreso' ? `De ${lectura.contraparte}` : lectura.contraparte) : null;
  const concepto = nota ? [mayuscula(nota), quien].filter(Boolean).join(' · ').slice(0, 80) : conceptoDe(lectura, tipo);
  const atajosFila = await env.DB.prepare("SELECT valor FROM reactor_config WHERE clave = 'atajos'").first<{ valor: string }>();
  let atajos: { nombre: string; categoria_id: string }[] = [];
  try {
    atajos = atajosFila ? JSON.parse(atajosFila.valor) : [];
  } catch {
    atajos = [];
  }
  const porNota = nota && tipo === 'gasto' ? categoriaPorNota(nota, categorias, atajos) : null;
  // Lo aprendido: la última vez que escribiste lo mismo junto a una foto.
  const previoNota = nota
    ? await env.DB.prepare(
        `SELECT m.cuenta_id, m.categoria_id FROM reactor_foto f JOIN reactor_movimiento m ON m.id = f.movimiento_id
         WHERE f.estado = 'guardado' AND lower(json_extract(f.datos, '$.nota')) = lower(?1) AND m.tipo = ?2
         ORDER BY f.actualizado DESC LIMIT 1`,
      )
        .bind(nota, tipo)
        .first<{ cuenta_id: string; categoria_id: string | null }>()
    : null;
  // Si ya guardaste un pago a la misma contraparte, se proponen la misma cuenta y categoría (puedes cambiarlas).
  const previo = previoNota ?? (lectura.contraparte
    ? await env.DB.prepare(
        `SELECT m.cuenta_id, m.categoria_id FROM reactor_foto f JOIN reactor_movimiento m ON m.id = f.movimiento_id
         WHERE f.estado = 'guardado' AND lower(json_extract(f.datos, '$.lectura.contraparte')) = lower(?1) AND m.tipo = ?2
         ORDER BY f.actualizado DESC LIMIT 1`,
      )
        .bind(lectura.contraparte, tipo)
        .first<{ cuenta_id: string; categoria_id: string | null }>()
    : null);
  // La categoría que sugiere el modelo solo vale si es exactamente una de las tuyas.
  const sugerida = lectura.categoria ? (categorias.find((c) => normal(c.nombre) === normal(lectura.categoria!))?.id ?? null) : null;
  // Etiqueta (p. ej. Benji) si la nombras en el texto de la foto.
  const etiquetas = (await env.DB.prepare('SELECT id, nombre FROM reactor_etiqueta WHERE archivada = 0').all<{ id: string; nombre: string }>()).results;
  const etiqueta = nota && tipo === 'gasto' ? (etiquetas.find((e) => palabras(e.nombre).some((p) => palabras(nota).some((w) => parecidas(w, p))))?.id ?? null) : null;
  const activa = (id: string | null | undefined) => (id && cuentas.some((c) => c.id === id) ? id : null);
  // Cuenta: la de tu último pago con el mismo medio (Yape → tu cuenta de Yape); si no, como en la app: la de tu
  // último gasto, o la primera cuenta para gastar. Con tarjeta de crédito, tu tarjeta si tienes una sola.
  const porMedio = lectura.medio
    ? await env.DB.prepare("SELECT cuenta_id FROM reactor_movimiento WHERE origen = 'foto' AND medio = ?1 ORDER BY creado DESC LIMIT 1").bind(lectura.medio).first<{ cuenta_id: string }>()
    : null;
  const ultimoGasto = await env.DB.prepare("SELECT cuenta_id FROM reactor_movimiento WHERE tipo = 'gasto' ORDER BY creado DESC LIMIT 1").first<{ cuenta_id: string }>();
  const tarjetas = cuentas.filter((c) => c.tipo === 'credito');
  const cuentaPorDefecto =
    unaCuenta ??
    (lectura.medio === 'credito' && tarjetas.length === 1 ? tarjetas[0].id : null) ??
    activa(porMedio?.cuenta_id) ??
    activa(ultimoGasto?.cuenta_id) ??
    cuentas.find((c) => c.tipo !== 'ahorro' && c.tipo !== 'credito')?.id ??
    null;
  const b: Borrador = {
    lectura,
    tipo,
    monto: lectura.monto,
    fecha: lectura.fecha,
    concepto,
    medio: lectura.medio,
    cuenta_id: activa(previo?.cuenta_id) ?? cuentaPorDefecto,
    // Orden: lo que escribiste > lo aprendido de pagos anteriores > lo que sugiere el comprobante.
    categoria_id: tipo === 'gasto' ? (porNota ?? previo?.categoria_id ?? sugerida ?? null) : null,
    etiqueta_id: etiqueta,
    cuentas: [],
    categorias: [],
    mensaje_id: aviso?.message_id ?? null,
    duplicado,
    nota,
  };
  // Si el comprobante nombra un pago fijo con una sola cuota pendiente y el monto calza, se propone ya marcada.
  const cs = await cuotasPosibles(env, b);
  const directa = cs.filter((c) => c.porNombre && (c.monto == null || c.monto === b.monto));
  if (directa.length === 1) b.cuota = { compromiso_id: directa[0].compromiso_id, periodo: directa[0].periodo, nombre: directa[0].nombre };
  // Si falta algo que no se resuelve con un toque, se abre directo la ficha completa (y se queda así).
  b.modo = necesitaDetalle(b) ? 'detalle' : 'rapida';
  const id = crypto.randomUUID();
  const ahora = iso();
  await env.DB.prepare("INSERT INTO reactor_foto (id, creado, actualizado, estado, datos, esperando, movimiento_id) VALUES (?1, ?2, ?2, 'borrador', ?3, NULL, NULL)").bind(id, ahora, JSON.stringify(b)).run();
  const notas = [
    lectura.tipo ? '' : 'No pude saber si pagaste o cobraste: lo dejé como gasto. Cámbialo si fue un ingreso.',
    porNota ? '🏷 Elegí la categoría por lo que escribiste junto a la foto.' : '',
    previoNota && !porNota ? `↺ Propuse la cuenta y la categoría de la última vez que escribiste «${nota}».` : '',
    sugerida && !porNota && !previo?.categoria_id && tipo === 'gasto' ? '🤖 Categoría sugerida por el comprobante: revísala antes de guardar.' : '',
    previo && !previoNota ? '↺ Propuse la cuenta y la categoría de tu último pago a la misma contraparte.' : '',
    !nota && lectura.contraparte && !lectura.detalle ? '💡 Para la próxima: escribe junto a la foto para qué fue (p. ej. «colectivo» o «pasaje»), y así queda el concepto y la categoría.' : '',
  ].filter(Boolean);
  await mostrar(env, chatId, id, b, null, notas.join('\n') || undefined);
}

// ── Botones (r:…) ─────────────────────────────────────────────────────────────────

async function guardar(env: Env, chatId: number, id: string, b: Borrador, responder: (t?: string) => Promise<unknown>): Promise<void> {
  const falta = faltantes(b);
  if (falta.length) return void (await responder(`Falta ${falta.join(', ').replace(/, ([^,]*)$/, ' y $1')}.`));
  const salida = await env.DB.prepare("SELECT (SELECT valor FROM reactor_config WHERE clave = 'salida') AS salida, (SELECT valor FROM reactor_config WHERE clave = 'salida_fecha') AS fecha").first<{ salida: string | null; fecha: string | null }>();
  // Cuota de un pago fijo: igual que «Pagar» en la app (queda enlazada y la cuota sale como pagada).
  const comp = b.cuota && b.tipo === 'gasto' ? await env.DB.prepare('SELECT * FROM reactor_compromiso WHERE id = ?1 AND activo = 1').bind(b.cuota.compromiso_id).first<Compromiso>() : null;
  if (b.cuota && !comp) return void (await responder('Ese pago fijo ya no está activo.'));
  const r = await registrarMovimiento(env, {
    cliente_id: `foto-${id}`,
    fecha: b.fecha,
    tipo: b.tipo,
    monto: b.monto,
    cuenta_id: b.cuenta_id,
    categoria_id: b.tipo === 'gasto' ? (comp?.categoria_id ?? b.categoria_id) : null,
    compromiso_id: comp?.id ?? null,
    periodo: comp ? b.cuota!.periodo : null,
    concepto: b.concepto ?? (b.tipo === 'gasto' ? 'Pago registrado con foto' : 'Cobro registrado con foto'),
    medio: b.medio === 'otro' ? 'otro' : b.medio,
    origen: 'foto',
    // El modo salida etiqueta lo que registras hoy, igual que en la app.
    etiqueta_id: b.etiqueta_id ?? comp?.etiqueta_id ?? (salida?.salida && salida.fecha === hoyLima() ? salida.salida : null),
  });
  if (typeof r === 'string') return void (await responder(r));
  const movimiento = (r.fila as { id: string }).id;
  await guardarBorrador(env, id, b, null, 'guardado', movimiento);
  await responder('Guardado en REACTOR.');
  const { cuentas, categorias } = await opciones(env);
  const nombre = (lista: { id: string; nombre: string }[], x: string | null | undefined) => lista.find((c) => c.id === x)?.nombre ?? '';
  const texto = [
    '✅ Guardado en REACTOR',
    `${soles(b.monto!)} · ${b.tipo === 'gasto' ? nombre(categorias, comp?.categoria_id ?? b.categoria_id) || 'Pago fijo' : 'Ingreso'} · ${nombre(cuentas, b.cuenta_id)} · ${fechaCorta(b.fecha!)}`,
    b.concepto ?? '',
    comp ? `📌 Cuota de ${etiquetaCuota(b.cuota!)} pagada` : '',
  ].filter(Boolean).join('\n');
  await llamar(env, 'editMessageText', {
    chat_id: chatId,
    message_id: b.mensaje_id,
    text: texto,
    reply_markup: { inline_keyboard: [[boton('↩️ Deshacer', `u:${id}`)]] },
  });
}

/** «↩️ Deshacer» en las 24 h siguientes: borra el movimiento que creó esta foto (solo ese, y solo si vino de una foto). */
async function deshacer(env: Env, chatId: number, f: (Fila & { b: Borrador }) | null, cq: any, responder: (t?: string) => Promise<unknown>): Promise<void> {
  if (!f || f.estado !== 'guardado' || !f.movimiento_id) return void (await responder('No hay nada que deshacer.'));
  if (Date.now() - Date.parse(f.creado) > CADUCA_MS) return void (await responder('Ya pasaron 24 horas: bórralo desde la app, en Movimientos.'));
  await env.DB.batch([
    env.DB.prepare("DELETE FROM reactor_movimiento WHERE id = ?1 AND origen = 'foto' AND cliente_id = ?2").bind(f.movimiento_id, `foto-${f.id}`),
    env.DB.prepare("UPDATE reactor_foto SET estado = 'descartado', actualizado = ?2 WHERE id = ?1").bind(f.id, iso()),
  ]);
  await responder('Deshecho.');
  await llamar(env, 'editMessageText', { chat_id: chatId, message_id: cq.message.message_id, text: '↩️ Deshecho: ese pago ya no está en REACTOR. Puedes volver a enviar la foto.' });
}

const PREGUNTA: Record<Exclude<Esperando, null>, string> = {
  monto: '✏️ Escríbeme el monto en soles, por ejemplo 25.50',
  fecha: '📅 Escríbeme la fecha, por ejemplo 24/12/2026, «hoy» o «ayer»',
  concepto: '📝 Escríbeme el concepto nuevo, o empieza con + para añadir al actual (por ejemplo «+ recibo de noviembre»).',
};

export async function callbackFoto(env: Env, cq: any): Promise<void> {
  const chatId = cq.message.chat.id;
  const responder = (text?: string) => llamar(env, 'answerCallbackQuery', { callback_query_id: cq.id, ...(text ? { text } : {}) });
  const m = /^r:([tcgehsdakmuq]):([0-9a-f-]{36})(?::([a-z0-9]+))?(?::(1))?$/.exec(String(cq.data ?? ''));
  if (!m) return void (await responder());
  const [, accion, id, arg, alToque] = m;
  const f = await leer(env, id);
  if (accion === 'u') return deshacer(env, chatId, f, cq, responder);
  if (!f || f.estado !== 'borrador') return void (await responder(f?.estado === 'guardado' ? 'Este comprobante ya está guardado.' : 'Este comprobante ya no está en curso.'));
  if (Date.now() - Date.parse(f.creado) > CADUCA_MS) {
    await guardarBorrador(env, id, f.b, null, 'descartado');
    return void (await responder('Este borrador caducó. Vuelve a enviar la foto.'));
  }
  const b = f.b;
  b.mensaje_id = cq.message.message_id ?? b.mensaje_id;

  if (accion === 'd') {
    await guardarBorrador(env, id, b, null, 'descartado');
    await responder('Descartado.');
    await llamar(env, 'editMessageText', { chat_id: chatId, message_id: b.mensaje_id, text: '🗑 Comprobante descartado. No se registró nada.' });
    return;
  }
  if (accion === 't') {
    b.tipo = b.tipo === 'gasto' ? 'ingreso' : 'gasto';
    if (b.tipo === 'ingreso') b.categoria_id = null;
    if (b.concepto && b.concepto === conceptoDe(b.lectura, b.tipo === 'gasto' ? 'ingreso' : 'gasto')) b.concepto = conceptoDe(b.lectura, b.tipo);
    if (b.tipo === 'ingreso') b.cuota = null;
  } else if (accion === 'c' || accion === 'g') {
    const lista = accion === 'c' ? b.cuentas : b.categorias;
    const elegido = lista[Number(arg)];
    if (!elegido) return void (await responder('Esa opción ya no está disponible.'));
    if (accion === 'c') b.cuenta_id = elegido;
    else b.categoria_id = elegido;
    if (accion === 'g' && alToque) return guardar(env, chatId, id, b, responder);
  } else if (accion === 'h') {
    b.fecha = sumarDias(hoyLima(), arg === '1' ? -1 : 0);
  } else if (accion === 'e') {
    const campo = arg as Exclude<Esperando, null>;
    if (!(campo in PREGUNTA)) return void (await responder());
    await guardarBorrador(env, id, b, campo);
    await responder();
    const actual = campo === 'concepto' && b.concepto ? `Ahora dice: «${b.concepto}».\n` : '';
    await enviar(env, chatId, actual + PREGUNTA[campo]);
    return;
  } else if (accion === 'k') {
    const e = b.etiquetas?.[Number(arg)];
    if (!e) return void (await responder('Esa etiqueta ya no está disponible.'));
    b.etiqueta_id = b.etiqueta_id === e ? null : e;
  } else if (accion === 'q') {
    const c = b.cuotas?.[Number(arg)];
    if (!c) return void (await responder('Esa cuota ya no está disponible.'));
    b.cuota = b.cuota?.compromiso_id === c.compromiso_id && b.cuota?.periodo === c.periodo ? null : c;
  } else if (accion === 'm') {
    b.modo = 'detalle';
  } else if (accion === 'a') {
    // Atajo: su categoría y, si no escribiste nada junto a la foto, su nombre en el concepto. Y se guarda.
    const a = b.atajos?.[Number(arg)];
    if (!a) return void (await responder('Ese atajo ya no está disponible.'));
    b.categoria_id = a.categoria_id;
    if (!b.nota) b.concepto = [a.nombre, b.lectura.contraparte].filter(Boolean).join(' · ').slice(0, 80);
    return guardar(env, chatId, id, b, responder);
  } else if (accion === 's') {
    return guardar(env, chatId, id, b, responder);
  }
  await responder();
  await mostrar(env, chatId, id, b, null);
}

// ── Respuestas de texto cuando un borrador espera un dato ──────────────────────────

/** true si el texto era la respuesta a una pregunta del borrador (y ya se atendió). */
export async function textoFoto(env: Env, chatId: number, texto: string): Promise<boolean> {
  if (!texto || texto.startsWith('/')) return false;
  const f = await env.DB.prepare("SELECT * FROM reactor_foto WHERE estado = 'borrador' AND esperando IS NOT NULL ORDER BY actualizado DESC LIMIT 1").first<Fila>();
  if (!f || Date.now() - Date.parse(f.creado) > CADUCA_MS) return false;
  const b = JSON.parse(f.datos) as Borrador;
  const hoy = hoyLima();
  if (f.esperando === 'monto') {
    const c = montoACentimos(texto);
    if (!c) {
      await enviar(env, chatId, 'No entendí el monto. Escríbelo así: 25.50');
      return true;
    }
    b.monto = c;
  } else if (f.esperando === 'fecha') {
    const t = texto.trim().toLowerCase();
    const d = t === 'hoy' ? hoy : t === 'ayer' ? sumarDias(hoy, -1) : fechaISO(texto, hoy);
    if (!d) {
      await enviar(env, chatId, 'No entendí la fecha o es una fecha futura. Escríbela así: 24/12/2026');
      return true;
    }
    b.fecha = d;
  } else if (f.esperando === 'concepto') {
    const t = texto.trim().replace(/\s+/g, ' ');
    const añadir = t.startsWith('+');
    const c = (añadir ? [b.concepto, t.slice(1).trim()].filter(Boolean).join(' · ') : t).slice(0, 80);
    if (!c) return true;
    b.concepto = c;
  }
  // La ficha se vuelve a mostrar abajo, donde estás escribiendo.
  await mostrar(env, chatId, f.id, b, null, undefined, true);
  return true;
}

// ── El bot de REACTOR: webhook propio ─────────────────────────────────────────────

const AYUDA_REACTOR = `🧾 Soy el bot de REACTOR, tus finanzas personales en STARK OS.

Registrar un pago toma dos toques:
1️⃣ Envíame la captura del pago (Yape, Plin, transferencia, tarjeta o boleta).
2️⃣ Toca ⚡ en qué fue (tus atajos de REACTOR, como Pasajes o Almuerzos) o ✅ Guardar si ya te propuse la categoría. Listo.

Para que acierte solo:
✍️ Escribe junto a la foto para qué fue: «colectivo», «pasaje», «almuerzo Benji». Si nombras una etiqueta como Benji, también la pongo.
🧠 Lo que eliges se recuerda: la próxima vez, con el mismo texto o la misma empresa, te propongo la misma categoría y cuenta.
🏦 La cuenta sale sola: la de tu último pago con ese medio (Yape, Plin, tarjeta).

↩️ Si te equivocas, toca Deshacer en las 24 horas siguientes. Para cambiar el monto, la fecha, la cuenta o el concepto, toca ✏️ Cambiar algo.
La foto no se guarda: solo los datos que confirmas.`;

export async function claveReactorBot(token: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`stark-os:reactor-telegram:${token}`));
  return btoa(String.fromCharCode(...new Uint8Array(h)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function procesarReactor(env: Env, u: any): Promise<void> {
  const propio = (chat: any) => Boolean(env.TELEGRAM_CHAT_ID && chat?.type === 'private' && String(chat.id) === String(env.TELEGRAM_CHAT_ID));
  const cq = u?.callback_query;
  if (cq) {
    if (!propio(cq.message?.chat)) return;
    if (String(cq.data ?? '').startsWith('r:')) return callbackFoto(env, cq);
    await llamar(env, 'answerCallbackQuery', { callback_query_id: cq.id });
    return;
  }
  const msg = u?.message;
  if (!msg?.chat || msg.chat.type !== 'private') return;
  const texto = String(msg.text ?? '').trim();
  if (!env.TELEGRAM_CHAT_ID) {
    if (texto.startsWith('/start')) await enviar(env, msg.chat.id, `Falta vincular este chat. Guarda este número como secreto TELEGRAM_CHAT_ID en GitHub (entorno produccion):\n\n${msg.chat.id}`);
    return;
  }
  if (!propio(msg.chat)) return; // cualquier otro chat se ignora en silencio
  if (esFotoDePago(msg)) return atenderFoto(env, msg.chat.id, msg);
  if (await textoFoto(env, msg.chat.id, texto)) return;
  await enviar(env, msg.chat.id, AYUDA_REACTOR);
}

/** POST /api/reactor-telegram: webhook del bot de REACTOR, con la clave derivada de su token. */
export async function rutaReactorTelegram(request: Request, env: Env): Promise<Response> {
  if (!env.REACTOR_TELEGRAM_TOKEN || request.method !== 'POST') return error(404, 'not_found', 'public', 'No encontrado.');
  const clave = await claveReactorBot(env.REACTOR_TELEGRAM_TOKEN);
  const llega = request.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? '';
  if (llega.length !== clave.length || [...llega].reduce((d, c, i) => d | (c.charCodeAt(0) ^ clave.charCodeAt(i)), 0) !== 0)
    return error(401, 'unauthorized', 'public', 'No autorizado.');
  const u = await request.json().catch(() => null);
  try {
    if (u) await procesarReactor(env, u);
  } catch (err) {
    console.error(JSON.stringify({ level: 'warn', evento: 'reactor-telegram', detalle: err instanceof Error ? err.message : 'error' }));
  }
  return json({ ok: true }, { surface: 'public' });
}
