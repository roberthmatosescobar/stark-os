// ARC en Telegram: crear pendientes paso a paso o con el atajo rápido, y comandos.
// Flujo: qué → tema → día → hora → aviso previo → repetición → observaciones → resumen (Guardar · Cambiar · Cancelar).
// El atajo «20/12 16:45 Factura auspiciador X #CorpCAENE | observación» salta directo al resumen.
// Nada se guarda sin tu confirmación. El borrador vive en D1 (una sola fila) y caduca a las 24 horas.
import type { Env } from './env';
import { ETIQUETA_REPETIR, LATIDO_MAX_MIN, REPETICIONES, crearAviso, horaLima, previosDe, ultimoLatido, type Repetir } from './avisos';
import {
  PRIORIDADES,
  TEMAS,
  TEMAS_TRABAJO,
  esTema,
  etiquetaATema,
  horarios,
  hoyLima,
  limaAMs,
  normalizar,
  parseFecha,
  parseHora,
  parseLinea,
  parsePrevios,
  sumarDias,
  textoPrevios,
  type Fecha,
  type Hora,
  type Prioridad,
  type Tema,
} from './arc-texto';
import { llamar } from './telegram';

export interface Borrador {
  titulo?: string;
  tema?: Tema;
  trabajo?: boolean;
  fecha?: Fecha;
  hora?: Hora;
  previos?: number[];
  repetir?: Repetir | null;
  observacion?: string | null;
  sinFecha?: boolean; // va a la bandeja de entrada, sin aviso
  prioridad?: Prioridad;
}
type Paso =
  | 'titulo'
  | 'tema'
  | 'empresa'
  | 'fecha'
  | 'fecha_otra'
  | 'hora'
  | 'hora_otra'
  | 'previo'
  | 'previo_otro'
  | 'repetir'
  | 'obs'
  | 'resumen'
  | 'cambiar'
  | 'prioridad';

const CADUCA_MS = 24 * 3_600_000;
const MARGEN_MS = 60_000;

// ── Borrador en D1 ────────────────────────────────────────────────────────────
async function leer(env: Env, ahora: number): Promise<{ b: Borrador; paso: Paso } | null> {
  const r = await env.DB.prepare('SELECT datos, paso, actualizado FROM arc_borrador WHERE id = 1').first<{ datos: string; paso: Paso; actualizado: string }>();
  if (!r || ahora - Date.parse(r.actualizado) > CADUCA_MS) return null;
  return { b: JSON.parse(r.datos) as Borrador, paso: r.paso };
}
async function guardar(env: Env, b: Borrador, paso: Paso, ahora: number) {
  await env.DB.prepare(
    `INSERT INTO arc_borrador (id, datos, paso, actualizado) VALUES (1, ?1, ?2, ?3)
     ON CONFLICT(id) DO UPDATE SET datos = excluded.datos, paso = excluded.paso, actualizado = excluded.actualizado`,
  )
    .bind(JSON.stringify(b), paso, new Date(ahora).toISOString())
    .run();
}
const borrar = (env: Env) => env.DB.prepare('DELETE FROM arc_borrador WHERE id = 1').run();

// ── Lógica del flujo ──────────────────────────────────────────────────────────
function siguientePaso(b: Borrador): Paso {
  if (!b.titulo) return 'titulo';
  if (!b.tema) return b.trabajo ? 'empresa' : 'tema';
  if (b.sinFecha) return b.observacion === undefined ? 'obs' : 'resumen';
  if (!b.fecha) return 'fecha';
  if (!b.hora) return 'hora';
  if (b.previos === undefined) return 'previo';
  if (b.repetir === undefined) return 'repetir';
  if (b.observacion === undefined) return 'obs';
  return 'resumen';
}

/** Si la fecha y la hora ya pasaron, las borra y devuelve el motivo. */
function validarMomento(b: Borrador, ahora: number): string | null {
  if (!b.fecha) return null;
  const hoy = hoyLima(ahora);
  if (Date.UTC(b.fecha.y, b.fecha.m - 1, b.fecha.d) < Date.UTC(hoy.y, hoy.m - 1, hoy.d)) {
    delete b.fecha;
    return 'Esa fecha ya pasó. Elige otra.';
  }
  if (b.hora && limaAMs(b.fecha, b.hora) <= ahora + MARGEN_MS) {
    delete b.hora;
    return 'Esa hora ya pasó. Elige otra.';
  }
  return null;
}

const nombreDia = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', weekday: 'short', day: 'numeric' });
const etiquetaDia = (f: Fecha) => {
  const t = nombreDia.format(new Date(Date.UTC(f.y, f.m - 1, f.d))).replace('.', '');
  return t[0].toUpperCase() + t.slice(1);
};
const claveFecha = (f: Fecha) => `${f.y}-${String(f.m).padStart(2, '0')}-${String(f.d).padStart(2, '0')}`;
const eventoMs = (b: Borrador) => limaAMs(b.fecha!, b.hora!);
const BANDEJA = '📥 Sin fecha · queda en tu bandeja de entrada';

const boton = (text: string, data: string) => ({ text, callback_data: `w:${data}` });
const temaBoton = (t: Tema) => boton(`${TEMAS[t].icono} ${t === 'ele' ? 'Encuentro de Líderes' : TEMAS[t].nombre.replace(' S.A.C.', '')}`, `tema:${t}`);

function resumen(b: Borrador): string {
  const t = TEMAS[b.tema!];
  const lineas = ['📋 Revisa tu pendiente', '', `${t.icono} ${t.nombre}`, b.titulo!];
  if (b.prioridad) lineas.push(`${PRIORIDADES[b.prioridad].icono} ${PRIORIDADES[b.prioridad].nombre}`);
  if (b.sinFecha) lineas.push(BANDEJA);
  else {
    lineas.push(`🗓 ${horaLima(new Date(eventoMs(b)).toISOString())}`);
    lineas.push(`⏳ Aviso: ${b.previos!.length ? `${textoPrevios(b.previos!)} y a la hora` : 'a la hora'}`);
  }
  if (b.repetir) lineas.push(`↻ ${ETIQUETA_REPETIR[b.repetir][0].toUpperCase()}${ETIQUETA_REPETIR[b.repetir].slice(1)}, hasta que lo cierres`);
  if (b.observacion) lineas.push(`📝 ${b.observacion}`);
  return lineas.join('\n');
}

function pantalla(b: Borrador, paso: Paso, ahora: number): { text: string; reply_markup?: unknown } {
  switch (paso) {
    case 'titulo':
      return { text: '¿Qué quieres que te recuerde?' };
    case 'tema':
      return {
        text: `${b.titulo}\n\n¿De qué tema es?`,
        reply_markup: { inline_keyboard: [[temaBoton('personal'), temaBoton('estudios')], [temaBoton('corpcaene')], [temaBoton('caeneeducacion')], [temaBoton('ele')]] },
      };
    case 'empresa':
      return { text: `${b.titulo}\n\n¿De qué empresa?`, reply_markup: { inline_keyboard: TEMAS_TRABAJO.map((t) => [temaBoton(t)]) } };
    case 'fecha': {
      const hoy = hoyLima(ahora);
      const dias = [2, 3, 4, 5, 6].map((n) => sumarDias(hoy, n));
      return {
        text: `${b.titulo}\n\n¿Qué día?`,
        reply_markup: {
          inline_keyboard: [
            [boton('Hoy', `fecha:${claveFecha(hoy)}`), boton('Mañana', `fecha:${claveFecha(sumarDias(hoy, 1))}`)],
            dias.slice(0, 3).map((f) => boton(etiquetaDia(f), `fecha:${claveFecha(f)}`)),
            [...dias.slice(3).map((f) => boton(etiquetaDia(f), `fecha:${claveFecha(f)}`)), boton('Otra fecha', 'fecha:otra')],
            [boton('📥 Sin fecha (bandeja)', 'fecha:sin')],
          ],
        },
      };
    }
    case 'fecha_otra':
      return { text: 'Escribe la fecha, por ejemplo 20/12 o 20/12/2027.' };
    case 'hora': {
      const horas = ['08:00', '09:00', '10:00', '12:00', '15:00', '17:00', '19:00'].filter(
        (h) => limaAMs(b.fecha!, parseHora(h)!) > ahora + MARGEN_MS,
      );
      const filas: { text: string; callback_data: string }[][] = [];
      for (let i = 0; i < horas.length; i += 4) filas.push(horas.slice(i, i + 4).map((h) => boton(h, `hora:${h.replace(':', '')}`)));
      filas.push([boton('Otra hora', 'hora:otra')]);
      return { text: `${b.titulo}\n\n¿A qué hora?`, reply_markup: { inline_keyboard: filas } };
    }
    case 'hora_otra':
      return { text: 'Escribe la hora, por ejemplo 16:45 o 4:45 pm.' };
    case 'previo':
      return {
        text: '¿Te aviso antes?',
        reply_markup: {
          inline_keyboard: [
            [boton('Solo a la hora', 'prev:0'), boton('15 min antes', 'prev:15')],
            [boton('1 h antes', 'prev:60'), boton('1 día antes', 'prev:1440')],
            [boton('Otro', 'prev:otro')],
          ],
        },
      };
    case 'previo_otro':
      return { text: 'Escribe cuánto antes: por ejemplo «45 min», «2 h», «3 días» o «1 día y 15 min» (hasta 3 avisos).' };
    case 'repetir':
      return {
        text: '¿Se repite?',
        reply_markup: {
          inline_keyboard: [
            [boton('No se repite', 'rep:no')],
            [boton('Cada día', 'rep:diario'), boton('Cada semana', 'rep:semanal'), boton('Días hábiles', 'rep:habiles')],
          ],
        },
      };
    case 'obs':
      return { text: '¿Alguna observación? Escríbela, o elige:', reply_markup: { inline_keyboard: [[boton('Sin observaciones', 'obs:no')]] } };
    case 'resumen':
      return {
        text: resumen(b),
        reply_markup: { inline_keyboard: [[boton('✓ Guardar', 'ok')], [boton('✏️ Cambiar', 'cambiar'), boton('✕ Cancelar', 'cancel')]] },
      };
    case 'cambiar':
      return {
        text: `${resumen(b)}\n\n¿Qué quieres cambiar?`,
        reply_markup: {
          inline_keyboard: [
            [boton('Qué', 'edit:titulo'), boton('Tema', 'edit:tema')],
            [boton('Día', 'edit:fecha'), boton('Hora', 'edit:hora')],
            [boton('Aviso previo', 'edit:prev'), boton('Repetición', 'edit:rep')],
            [boton('Observaciones', 'edit:obs'), boton('Prioridad', 'edit:pri')],
            [boton('← Volver', 'volver')],
          ],
        },
      };
    case 'prioridad':
      return {
        text: `${b.titulo}\n\n¿Qué prioridad tiene?`,
        reply_markup: {
          inline_keyboard: [
            [boton('🔴 Alta', 'pri:3'), boton('🟡 Media', 'pri:2')],
            [boton('🟢 Baja', 'pri:1'), boton('Sin prioridad', 'pri:0')],
          ],
        },
      };
  }
}

/** Guarda el borrador, decide el paso siguiente y muestra la pantalla (editando el mensaje si viene de un botón). */
async function avanzar(env: Env, chatId: number, b: Borrador, ahora: number, aviso: string | null, mensajeId?: number, paso?: Paso) {
  const motivo = validarMomento(b, ahora);
  const p = paso ?? siguientePaso(b);
  await guardar(env, b, p, ahora);
  const vista = pantalla(b, p, ahora);
  const nota = aviso ?? motivo;
  const text = nota ? `${nota}\n\n${vista.text}` : vista.text;
  if (mensajeId) {
    const ok = await llamar(env, 'editMessageText', { chat_id: chatId, message_id: mensajeId, text, reply_markup: vista.reply_markup });
    if (ok) return;
  }
  await llamar(env, 'sendMessage', { chat_id: chatId, text, reply_markup: vista.reply_markup });
}

async function confirmarGuardado(env: Env, chatId: number, b: Borrador, ahora: number, mensajeId?: number) {
  const evento = b.sinFecha ? null : new Date(eventoMs(b)).toISOString();
  const f = await crearAviso(env, {
    origen: 'arc',
    tema: b.tema!,
    titulo: b.titulo!,
    detalle: b.observacion ?? null,
    evento,
    previos: b.sinFecha ? [] : (b.previos ?? []),
    repetir: b.sinFecha ? null : (b.repetir ?? null),
    prioridad: b.prioridad ?? 0,
  });
  await borrar(env);
  const entregas = evento
    ? horarios(Date.parse(evento), previosDe(f))
        .filter((t) => t >= ahora)
        .map((t) => horaLima(new Date(t).toISOString()))
    : [];
  const cierre = evento ? `Te avisaré: ${entregas.join(' · ')}` : 'Sin aviso. Ponle fecha cuando quieras desde STARK OS.';
  const text = `${resumen(b).replace('📋 Revisa tu pendiente', '✓ Guardado')}\n\n${cierre}`;
  if (mensajeId && (await llamar(env, 'editMessageText', { chat_id: chatId, message_id: mensajeId, text }))) return;
  await llamar(env, 'sendMessage', { chat_id: chatId, text });
}

// ── Botones del borrador (w:…) ────────────────────────────────────────────────
export async function atenderCallbackBorrador(env: Env, cq: any, ahora = Date.now()): Promise<void> {
  const chatId = cq.message.chat.id;
  const mensajeId = cq.message.message_id;
  const actual = await leer(env, ahora);
  if (!actual) {
    await llamar(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'Este borrador ya no está activo.' });
    return;
  }
  await llamar(env, 'answerCallbackQuery', { callback_query_id: cq.id });
  const { b } = actual;
  const [, campo, valor] = String(cq.data).split(':');

  switch (campo) {
    case 'tema':
      if (esTema(valor)) {
        b.tema = valor;
        delete b.trabajo;
      }
      return avanzar(env, chatId, b, ahora, null, mensajeId);
    case 'fecha': {
      if (valor === 'otra') return avanzar(env, chatId, b, ahora, null, mensajeId, 'fecha_otra');
      if (valor === 'sin') {
        b.sinFecha = true;
        delete b.fecha;
        delete b.hora;
        b.previos = [];
        b.repetir = null;
        return avanzar(env, chatId, b, ahora, null, mensajeId);
      }
      const [y, m, d] = valor.split('-').map(Number);
      b.fecha = { y, m, d };
      return avanzar(env, chatId, b, ahora, null, mensajeId);
    }
    case 'hora':
      if (valor === 'otra') return avanzar(env, chatId, b, ahora, null, mensajeId, 'hora_otra');
      b.hora = { h: Number(valor.slice(0, 2)), min: Number(valor.slice(2)) };
      return avanzar(env, chatId, b, ahora, null, mensajeId);
    case 'prev':
      if (valor === 'otro') return avanzar(env, chatId, b, ahora, null, mensajeId, 'previo_otro');
      return aplicarPrevios(env, chatId, b, Number(valor) ? [Number(valor)] : [], ahora, mensajeId);
    case 'rep':
      b.repetir = REPETICIONES.includes(valor as Repetir) ? (valor as Repetir) : null;
      return avanzar(env, chatId, b, ahora, null, mensajeId);
    case 'obs':
      b.observacion = null;
      return avanzar(env, chatId, b, ahora, null, mensajeId);
    case 'pri': {
      const n = Number(valor);
      b.prioridad = (n >= 0 && n <= 3 ? n : 0) as Prioridad;
      return avanzar(env, chatId, b, ahora, null, mensajeId);
    }
    case 'ok': {
      const motivo = validarMomento(b, ahora);
      if (motivo || siguientePaso(b) !== 'resumen') return avanzar(env, chatId, b, ahora, motivo, mensajeId);
      return confirmarGuardado(env, chatId, b, ahora, mensajeId);
    }
    case 'cambiar':
      return avanzar(env, chatId, b, ahora, null, mensajeId, 'cambiar');
    case 'volver':
      return avanzar(env, chatId, b, ahora, null, mensajeId);
    case 'edit': {
      const campos: Record<string, keyof Borrador> = { titulo: 'titulo', tema: 'tema', fecha: 'fecha', hora: 'hora', prev: 'previos', rep: 'repetir', obs: 'observacion' };
      if (valor === 'pri') return avanzar(env, chatId, b, ahora, null, mensajeId, 'prioridad');
      const c = campos[valor];
      if (c) delete b[c];
      if (c === 'fecha') {
        // al cambiar el día, la hora, el aviso previo y la repetición se vuelven a elegir
        delete b.hora;
        delete b.sinFecha;
        delete b.previos;
        delete b.repetir;
      }
      return avanzar(env, chatId, b, ahora, null, mensajeId);
    }
    case 'cancel':
      await borrar(env);
      await llamar(env, 'editMessageText', { chat_id: chatId, message_id: mensajeId, text: `${cq.message.text ?? ''}\n\n✕ Cancelado` });
      return;
  }
}

async function aplicarPrevios(env: Env, chatId: number, b: Borrador, previos: number[], ahora: number, mensajeId?: number) {
  const ev = b.fecha && b.hora ? eventoMs(b) : null;
  const futuros = ev ? previos.filter((p) => ev - p * 60_000 > ahora) : previos;
  b.previos = futuros;
  const aviso = futuros.length < previos.length ? 'Omití los avisos previos que ya habrían pasado.' : null;
  return avanzar(env, chatId, b, ahora, aviso, mensajeId);
}

// ── Mensajes de texto ─────────────────────────────────────────────────────────
const AYUDA = `Escríbeme qué quieres recordar y te guío paso a paso: tema, día, hora, aviso previo, repetición y observaciones. Nada se guarda sin tu confirmación.

Atajo rápido, en una línea:
20/12 16:45 Factura auspiciador X #CorpCAENE
mañana 9:00 Reunión de socios #ELE | llevar el presupuesto

Etiquetas: #Personal · #Estudios · #CorpCAENE · #CaeneEducacion · #ELE · #Trabajo (te pregunto la empresa). Da igual si van en mayúsculas o minúsculas.
Prioridad: !alta · !media · !baja

¿Sin fecha todavía? Elige «Sin fecha» y queda en tu bandeja de entrada de STARK OS.

Comandos:
/nuevo · crear un pendiente
/pendientes · tus próximos recordatorios
/cancelar · descartar el pendiente a medio crear
/prueba · aviso de prueba en 1 minuto
/estado · cómo está el motor de avisos`;

const SIN = new Set(['no', 'ninguna', 'ninguno', 'sin observaciones', 'sin observacion', 'nada', '-']);

export async function atenderMensaje(env: Env, chatId: number, texto: string, ahora = Date.now()): Promise<void> {
  const enviar = (text: string) => llamar(env, 'sendMessage', { chat_id: chatId, text });
  const comando = normalizar(texto.split(/\s/)[0] ?? '');

  if (comando.startsWith('/')) {
    if (comando === '/start') return void (await enviar(`Hola, soy ARC, tu Asistente de Recordatorios y Compromisos en STARK OS.\n\n${AYUDA}`));
    if (comando === '/ayuda' || comando === '/help') return void (await enviar(AYUDA));
    if (comando === '/cancelar') {
      await borrar(env);
      return void (await enviar('Listo, descarté el pendiente a medio crear.'));
    }
    if (comando === '/nuevo') return avanzar(env, chatId, {}, ahora, null);
    if (comando === '/prueba') {
      const f = await crearAviso(env, {
        origen: 'arc',
        tema: 'personal',
        titulo: 'Prueba de ARC',
        detalle: 'Si ves este mensaje, el motor de avisos funciona.',
        evento: new Date(ahora + 60_000).toISOString(),
      });
      return void (await enviar(`Listo. Te envío un aviso de prueba a las ${horaLima(f.programado!)}. Responde con los botones para probarlos.`));
    }
    if (comando === '/estado') {
      const ultimo = await ultimoLatido(env);
      const fila = await env.DB.prepare("SELECT COUNT(*) AS n, MIN(programado) AS proximo FROM aviso WHERE estado IN ('pendiente', 'enviando')").first<{
        n: number;
        proximo: string | null;
      }>();
      const atrasado = !ultimo || ahora - Date.parse(ultimo) > LATIDO_MAX_MIN * 60_000;
      return void (await enviar(
        [
          atrasado ? '⚠️ El motor de avisos no ha corrido en los últimos minutos.' : '✓ El motor de avisos está funcionando.',
          ultimo ? `Última vuelta: ${horaLima(ultimo)}` : 'Aún no ha corrido.',
          `Avisos programados: ${fila?.n ?? 0}`,
          fila?.proximo ? `Próximo: ${horaLima(fila.proximo)}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      ));
    }
    if (comando === '/pendientes') {
      type Fila = { titulo: string; evento: string | null; tema: Tema | null; repetir: Repetir | null; prioridad: Prioridad };
      const abiertos = "origen = 'arc' AND estado IN ('pendiente', 'enviando', 'enviado', 'fallido')";
      const proximos = await env.DB.prepare(
        `SELECT titulo, evento, tema, repetir, prioridad FROM aviso WHERE ${abiertos} AND evento IS NOT NULL ORDER BY evento LIMIT 15`,
      ).all<Fila>();
      const bandeja = await env.DB.prepare(
        `SELECT titulo, evento, tema, repetir, prioridad FROM aviso WHERE ${abiertos} AND evento IS NULL ORDER BY prioridad DESC, creado DESC LIMIT 10`,
      ).all<Fila>();
      const linea = (r: Fila) =>
        `${r.tema ? TEMAS[r.tema].icono : '•'} ${r.evento ? `${Date.parse(r.evento) < ahora ? '⚠️ ' : ''}${horaLima(r.evento)} · ` : ''}${r.titulo}${
          r.prioridad ? ` ${PRIORIDADES[r.prioridad].icono}` : ''
        }${r.repetir ? ' ↻' : ''}`;
      const partes: string[] = [];
      if (proximos.results.length) partes.push(`Tus próximos pendientes:\n\n${proximos.results.map(linea).join('\n')}`);
      if (bandeja.results.length) partes.push(`📥 Bandeja de entrada (sin fecha):\n\n${bandeja.results.map(linea).join('\n')}`);
      return void (await enviar(partes.length ? partes.join('\n\n') : 'No tienes pendientes abiertos.'));
    }
    return void (await enviar(AYUDA));
  }

  const actual = await leer(env, ahora);
  if (!actual) {
    // Nuevo pendiente desde texto libre o atajo rápido.
    const l = parseLinea(texto, ahora);
    const b: Borrador = { titulo: l.titulo || undefined, tema: l.tema, trabajo: l.trabajo, fecha: l.fecha, hora: l.hora, prioridad: l.prioridad };
    if (l.observacion) b.observacion = l.observacion;
    if (b.titulo && b.tema && b.fecha && b.hora) {
      // Atajo completo: solo falta confirmar (aviso a la hora, sin repetir; todo se puede cambiar).
      b.previos = [];
      b.repetir = null;
      if (b.observacion === undefined) b.observacion = null;
    }
    if (b.titulo && b.titulo.length > 200) b.titulo = b.titulo.slice(0, 200);
    return avanzar(env, chatId, b, ahora, null);
  }

  const { b, paso } = actual;
  const t = normalizar(texto);
  switch (paso) {
    case 'titulo': {
      const l = parseLinea(texto, ahora);
      if (!l.titulo) return avanzar(env, chatId, b, ahora, 'Escribe qué quieres recordar.');
      Object.assign(b, { titulo: l.titulo.slice(0, 200) }, l.tema && { tema: l.tema }, l.trabajo && { trabajo: true }, l.fecha && { fecha: l.fecha }, l.hora && { hora: l.hora }, l.prioridad && { prioridad: l.prioridad });
      if (l.observacion) b.observacion = l.observacion;
      return avanzar(env, chatId, b, ahora, null);
    }
    case 'tema':
    case 'empresa': {
      const tema = etiquetaATema(t.startsWith('#') ? t : `#${t.replace(/\s+/g, '')}`);
      if (tema && tema !== 'trabajo') {
        b.tema = tema;
        delete b.trabajo;
        return avanzar(env, chatId, b, ahora, null);
      }
      if (tema === 'trabajo') b.trabajo = true;
      return avanzar(env, chatId, b, ahora, tema === 'trabajo' ? null : 'Elige el tema con los botones.');
    }
    case 'fecha':
    case 'fecha_otra': {
      const f = parseFecha(texto, ahora);
      if (!f) return avanzar(env, chatId, b, ahora, 'No entendí la fecha. Escríbela como 20/12 o 20/12/2027.', undefined, 'fecha_otra');
      b.fecha = f;
      return avanzar(env, chatId, b, ahora, null);
    }
    case 'hora':
    case 'hora_otra': {
      const h = parseHora(texto);
      if (!h) return avanzar(env, chatId, b, ahora, 'No entendí la hora. Escríbela como 16:45 o 4:45 pm.', undefined, 'hora_otra');
      b.hora = h;
      return avanzar(env, chatId, b, ahora, null);
    }
    case 'previo':
    case 'previo_otro': {
      if (['a la hora', 'solo a la hora', 'no', 'ninguno', '0'].includes(t)) return aplicarPrevios(env, chatId, b, [], ahora);
      const p = parsePrevios(texto);
      if (!p) return avanzar(env, chatId, b, ahora, 'No entendí. Escribe por ejemplo «45 min», «2 h» o «1 día y 15 min» (hasta 3).', undefined, 'previo_otro');
      return aplicarPrevios(env, chatId, b, p, ahora);
    }
    case 'repetir': {
      const mapa: Record<string, Repetir | null> = {
        no: null,
        'no se repite': null,
        diario: 'diario',
        'cada dia': 'diario',
        semanal: 'semanal',
        'cada semana': 'semanal',
        habiles: 'habiles',
        'dias habiles': 'habiles',
      };
      if (!(t in mapa)) return avanzar(env, chatId, b, ahora, 'Elige con los botones si se repite.');
      b.repetir = mapa[t];
      return avanzar(env, chatId, b, ahora, null);
    }
    case 'obs':
      b.observacion = SIN.has(t) ? null : texto.trim().slice(0, 1000);
      return avanzar(env, chatId, b, ahora, null);
    case 'prioridad': {
      const n = ({ alta: 3, media: 2, baja: 1, sin: 0, ninguna: 0 } as Record<string, Prioridad>)[t.replace(/^!/, '')];
      if (n === undefined) return avanzar(env, chatId, b, ahora, 'Elige la prioridad con los botones.', undefined, 'prioridad');
      b.prioridad = n;
      return avanzar(env, chatId, b, ahora, null);
    }
    case 'resumen':
    case 'cambiar':
      return avanzar(env, chatId, b, ahora, 'Tienes este pendiente por confirmar. Guárdalo, cámbialo o cancélalo (o escribe /cancelar para empezar otro).', undefined, paso);
  }
}
