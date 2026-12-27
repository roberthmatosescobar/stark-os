// ARGOS · Compromisos automáticos (0.69, Entrega A).
// Gemini lee los correos recientes de empresas que esperan algo y PROPONE compromisos. Nada cuenta hasta que el dueño
// lo confirma (bot de ARGOS o STARK OS). Reglas de seguridad:
// - Solo correos entrantes de organizaciones de ARGOS, no masivos, de los últimos 7 días; máximo 40 al día.
// - Cada propuesta trae una cita textual del correo: si la cita no está en el correo, se descarta.
// - La fecha solo se acepta si la cita la menciona (un día, «hoy», «el viernes»…); si no, queda sin fecha. Nunca se inventa.
import type { Env } from "./env";
import { gemini } from "./jarvis";
import { hoyLima } from "./argos";
import { esAccion, esperaRespuesta, textoPropio } from "./argos-seguimiento";
import { avisarArgos, enviarArgos } from "./argos-bot";

export const MAX_DIA = 40;
const POR_LLAMADA = 8;
const LLAMADAS_POR_CORRIDA = 2;
const TIPOS = [
  "cobro",
  "entregable",
  "beneficio",
  "preaviso",
  "renovacion",
  "documento",
  "seguimiento",
] as const;

export interface CorreoCandidato {
  id: string;
  rid: number;
  fecha: string;
  grupo: string;
  organizacion: string;
  responsable: string | null;
  asunto: string | null;
  texto: string;
}
export interface Propuesta {
  n: number;
  parte: "caene" | "contraparte";
  tipo: (typeof TIPOS)[number];
  descripcion: string;
  fecha: string | null;
  cita: string;
}

/** Minúsculas, sin tildes ni comillas, espacios simples: para comparar la cita con el correo. */
export const normalizar = (s: string | null | undefined) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[«»"“”'‘’]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const MENCIONA_FECHA =
  /\d|\bhoy\b|manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo|semana|\bmes\b|fin de|enero|febrero|marzo|abril|mayo|junio|julio|agosto|setiembre|septiembre|octubre|noviembre|diciembre/;

/** Valida lo que respondió Gemini contra el correo real. Devuelve null si no se puede sostener con el texto. */
export function validarPropuesta(
  x: unknown,
  correo: Pick<CorreoCandidato, "fecha" | "asunto" | "texto">,
): Omit<Propuesta, "n"> | null {
  const p = (x ?? {}) as Record<string, unknown>;
  const cita = String(p.cita ?? "")
    .trim()
    .slice(0, 240);
  const descripcion = String(p.descripcion ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
  if (cita.length < 8 || descripcion.length < 5) return null;
  const nc = normalizar(cita);
  if (!normalizar(`${correo.asunto ?? ""} ${correo.texto}`).includes(nc))
    return null; // cita inventada
  const parte =
    p.parte === "contraparte"
      ? "contraparte"
      : p.parte === "caene"
        ? "caene"
        : null;
  if (!parte) return null;
  const tipo = (TIPOS as readonly string[]).includes(String(p.tipo))
    ? (p.tipo as Propuesta["tipo"])
    : "seguimiento";
  let fecha: string | null = null;
  const f = String(p.fecha ?? "");
  if (
    /^\d{4}-\d{2}-\d{2}$/.test(f) &&
    !Number.isNaN(Date.parse(f + "T12:00:00Z")) &&
    MENCIONA_FECHA.test(nc)
  ) {
    const desde = Date.parse(correo.fecha.slice(0, 10) + "T12:00:00Z");
    const d = Date.parse(f + "T12:00:00Z");
    if (d >= desde - 864e5 && d <= desde + 400 * 864e5) fecha = f;
  }
  return { parte, tipo, descripcion, fecha, cita };
}

export function promptCompromisos(
  correos: CorreoCandidato[],
  hoy: string,
): string {
  const bloques = correos.map(
    (c, i) =>
      `### CORREO ${i + 1}\nOrganización: ${c.organizacion}\nRecibido: ${c.fecha.slice(0, 10)}\nAsunto: ${c.asunto ?? "(sin asunto)"}\nTexto:\n${c.texto}`,
  );
  return [
    "STARK-ARGOS-COMPROMISOS",
    "Eres el analista de seguimiento de CAENE, organización peruana de educación ejecutiva y eventos empresariales.",
    `Hoy es ${hoy} (hora de Lima). Lee cada correo que una empresa le escribió a CAENE y anota SOLO los compromisos concretos:`,
    '- algo que CAENE debe hacer o entregar (parte "caene"): enviar una propuesta, cotización, factura, documento o informe; firmar; responder una solicitud formal; pagar.',
    '- algo que la empresa se comprometió a hacer o entregar a CAENE (parte "contraparte"): enviar la OC, la HES, un pago, una respuesta, un documento.',
    "NO anotes saludos, agradecimientos, publicidad, invitaciones genéricas, avisos automáticos ni temas personales.",
    "Reglas estrictas:",
    '- "cita": copia EXACTA de 8 a 200 caracteres del texto del correo que pruebe el compromiso. No la resumas ni la corrijas.',
    '- "fecha": AAAA-MM-DD solo si el correo dice el plazo (una fecha, «hoy», «mañana», «el viernes», «esta semana»…); calcúlala desde la fecha en que se recibió. Si no hay plazo, null. Nunca inventes una fecha.',
    `- "tipo": uno de ${TIPOS.join(", ")}.`,
    '- "descripcion": una línea en español, empezando con un verbo («Enviar la cotización del taller», «Recibir la OC firmada»), sin datos que no estén en el correo.',
    "- Máximo 3 compromisos por correo. Si un correo no tiene ninguno, no lo incluyas.",
    'Responde SOLO JSON: {"compromisos":[{"n":<número de correo>,"parte":"caene|contraparte","tipo":"...","descripcion":"...","fecha":"AAAA-MM-DD|null","cita":"..."}]}',
    "",
    ...bloques,
  ].join("\n");
}

/** Correos recientes de empresas que esperan algo de CAENE y todavía no se revisaron. */
export async function candidatos(
  env: Env,
  ahoraMs = Date.now(),
  limite = MAX_DIA,
): Promise<CorreoCandidato[]> {
  const desde = new Date(ahoraMs - 7 * 864e5).toISOString();
  const r = await env.DB.prepare(
    `SELECT c.rowid AS rid, c.id, c.fecha, c.grupo, c.responsable, c.asunto, c.extracto, c.etiquetas, c.masivo, t.texto,
            COALESCE(o.nombre_comercial, c.grupo) AS organizacion
       FROM ar_correo c
       LEFT JOIN ar_correo_texto t ON t.correo_id = c.id
       LEFT JOIN ar_org o ON o.grupo = c.grupo
       LEFT JOIN ar_correo_analizado a ON a.correo_id = c.id
      WHERE c.direccion = 'entrante' AND c.masivo = 0 AND c.grupo IS NOT NULL AND c.fecha >= ? AND a.correo_id IS NULL
      ORDER BY c.fecha DESC LIMIT 200`,
  )
    .bind(desde)
    .all<Record<string, any>>();
  const vistos = new Set<string>();
  const out: CorreoCandidato[] = [];
  for (const c of r.results) {
    // El mismo correo llega a varios buzones: se analiza una sola copia (las demás se marcan con ella).
    const clave = `${c.fecha.slice(0, 16)}|${normalizar(c.asunto)}`;
    if (vistos.has(clave)) continue;
    if (!esperaRespuesta(c as any) && !esAccion(c as any)) continue;
    vistos.add(clave);
    const texto = textoPropio(c.texto ?? c.extracto).slice(0, 1500);
    if (!texto) continue;
    out.push({
      id: c.id,
      rid: c.rid,
      fecha: c.fecha,
      grupo: c.grupo,
      organizacion: c.organizacion,
      responsable: c.responsable,
      asunto: c.asunto,
      texto,
    });
    if (out.length >= limite) break;
  }
  return out;
}

async function idPropuesta(correoId: string, i: number) {
  const h = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${correoId}|${i}`),
  );
  return (
    "pc-" +
    [...new Uint8Array(h)]
      .slice(0, 7)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  );
}

const fCorta = (f: string | null) =>
  f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : "sin fecha";
const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!,
  );

export function textoPropuestaBot(p: {
  organizacion: string;
  descripcion: string;
  fecha: string | null;
  parte: string;
  responsable: string | null;
  asunto: string | null;
  recibido: string;
  cita: string;
}) {
  return [
    "<b>ARGOS · ¿Es un compromiso?</b>",
    `<b>${esc(p.organizacion)}</b>: ${esc(p.descripcion)}`,
    `Plazo: ${p.fecha ? fCorta(p.fecha) : "el correo no dice"} · ${p.parte === "caene" ? `le toca a CAENE${p.responsable ? ` (${esc(p.responsable)})` : ""}` : "le toca a la empresa"}`,
    `Del correo «${esc((p.asunto ?? "(sin asunto)").slice(0, 80))}» del ${fCorta(p.recibido.slice(0, 10))}: «${esc(p.cita)}»`,
  ].join("\n");
}
export const botonesPropuesta = (id: string, rid: number) => [
  [
    { text: "✅ Confirmar", callback_data: `cp:si:${id}` },
    { text: "✖ Descartar", callback_data: `cp:no:${id}` },
  ],
  [{ text: "Ver el correo", callback_data: `co:${rid}` }],
];

/** Corre en el cron de cada 30 min: revisa hasta 16 correos por vez y 40 al día. */
export async function analizarCompromisos(
  env: Env,
  ahoraMs = Date.now(),
): Promise<{ revisados: number; propuestas: number; motivo?: string }> {
  if (!env.GEMINI_API_KEY)
    return { revisados: 0, propuestas: 0, motivo: "sin_clave" };
  const hoy = hoyLima(ahoraMs);
  const hechos =
    (
      await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM ar_correo_analizado WHERE fecha = ?",
      )
        .bind(hoy)
        .first<{ n: number }>()
    )?.n ?? 0;
  const cupo = Math.min(MAX_DIA - hechos, POR_LLAMADA * LLAMADAS_POR_CORRIDA);
  if (cupo <= 0) return { revisados: 0, propuestas: 0, motivo: "tope_diario" };
  const lista = await candidatos(env, ahoraMs, cupo);
  let revisados = 0,
    total = 0;
  for (let i = 0; i < lista.length; i += POR_LLAMADA) {
    const lote = lista.slice(i, i + POR_LLAMADA);
    const r = await gemini(env, promptCompromisos(lote, hoy), {
      json: true,
      max: 1800,
    });
    if (!r.ok) return { revisados, propuestas: total, motivo: r.motivo }; // se reintenta en la próxima corrida
    let items: unknown[] = [];
    try {
      const j = JSON.parse(r.respuesta);
      items = Array.isArray(j?.compromisos) ? j.compromisos : [];
    } catch {
      items = [];
    }
    const porCorreo = new Map<number, Omit<Propuesta, "n">[]>();
    for (const x of items) {
      const n = Number((x as any)?.n);
      const c = lote[n - 1];
      if (!Number.isInteger(n) || !c) continue;
      const v = validarPropuesta(x, c);
      const ya = porCorreo.get(n) ?? [];
      if (
        v &&
        ya.length < 3 &&
        !ya.some((y) => normalizar(y.descripcion) === normalizar(v.descripcion))
      )
        porCorreo.set(n, [...ya, v]);
    }
    const ahora = new Date(ahoraMs).toISOString();
    const stmts: D1PreparedStatement[] = [];
    const avisos: {
      id: string;
      c: CorreoCandidato;
      p: Omit<Propuesta, "n">;
    }[] = [];
    for (let k = 0; k < lote.length; k++) {
      const c = lote[k];
      const ps = porCorreo.get(k + 1) ?? [];
      stmts.push(
        env.DB.prepare(
          "INSERT OR IGNORE INTO ar_correo_analizado (correo_id, fecha, propuestas) VALUES (?,?,?)",
        ).bind(c.id, hoy, ps.length),
      );
      for (let j = 0; j < ps.length; j++) {
        const p = ps[j];
        const id = await idPropuesta(c.id, j);
        stmts.push(
          env.DB.prepare(
            `INSERT OR IGNORE INTO ar_obligacion (id, grupo, documento_id, parte, tipo, descripcion, fecha, monto_c, moneda, estado, evidencia, responsable, origen, correo_id, creado, actualizado)
             VALUES (?,?,NULL,?,?,?,?,NULL,NULL,'propuesto',?,?,'correo',?,?,?)`,
          ).bind(
            id,
            c.grupo,
            p.parte,
            p.tipo,
            p.descripcion,
            p.fecha,
            `«${p.cita}»`,
            p.parte === "caene" ? c.responsable : null,
            c.id,
            ahora,
            ahora,
          ),
        );
        avisos.push({ id, c, p });
      }
    }
    // Las otras copias del mismo correo (otros buzones) quedan revisadas con la primera.
    for (const c of lote)
      stmts.push(
        env.DB.prepare(
          `INSERT OR IGNORE INTO ar_correo_analizado (correo_id, fecha, propuestas)
           SELECT id, ?, 0 FROM ar_correo WHERE direccion = 'entrante' AND substr(fecha, 1, 16) = ? AND COALESCE(asunto, '') = COALESCE(?, '')`,
        ).bind(hoy, c.fecha.slice(0, 16), c.asunto),
      );
    await env.DB.batch(stmts);
    revisados += lote.length;
    total += avisos.length;
    for (const a of avisos) {
      const texto = textoPropuestaBot({
        organizacion: a.c.organizacion,
        descripcion: a.p.descripcion,
        fecha: a.p.fecha,
        parte: a.p.parte,
        responsable: a.c.responsable,
        asunto: a.c.asunto,
        recibido: a.c.fecha,
        cita: a.p.cita,
      });
      const ok = await enviarArgos(env, texto, botonesPropuesta(a.id, a.c.rid));
      if (!ok) {
        await avisarArgos(
          env,
          `${avisos.length} compromiso(s) nuevo(s) por confirmar en ARGOS.`,
        );
        break;
      }
    }
  }
  return { revisados, propuestas: total };
}

export interface PropuestaFila {
  id: string;
  grupo: string;
  organizacion: string;
  parte: string;
  tipo: string;
  descripcion: string;
  fecha: string | null;
  evidencia: string | null;
  responsable: string | null;
  asunto: string | null;
  recibido: string | null;
  creado: string;
}
export async function propuestos(env: Env): Promise<PropuestaFila[]> {
  const r = await env.DB.prepare(
    `SELECT o.id, o.grupo, COALESCE(g.nombre_comercial, o.grupo) AS organizacion, o.parte, o.tipo, o.descripcion, o.fecha, o.evidencia, o.responsable,
            c.asunto, c.fecha AS recibido, o.creado
       FROM ar_obligacion o LEFT JOIN ar_org g ON g.grupo = o.grupo LEFT JOIN ar_correo c ON c.id = o.correo_id
      WHERE o.estado = 'propuesto' ORDER BY o.creado DESC LIMIT 100`,
  ).all<PropuestaFila>();
  return r.results;
}

/** Confirmar la vuelve un compromiso pendiente (con la fecha corregida si se dio); descartar la saca para siempre. */
export async function decidirPropuesta(
  env: Env,
  b: Record<string, unknown>,
): Promise<{ id: string; estado: string } | { error: string }> {
  const id = String(b.id ?? "");
  if (!/^pc-[0-9a-f]{14}$/.test(id)) return { error: "Propuesta no válida." };
  const accion =
    b.accion === "confirmar"
      ? "confirmar"
      : b.accion === "descartar"
        ? "descartar"
        : null;
  if (!accion) return { error: "Acción no válida." };
  const fecha =
    b.fecha === undefined
      ? undefined
      : b.fecha === null || b.fecha === ""
        ? null
        : String(b.fecha);
  if (
    fecha &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(fecha)))
  )
    return { error: "Fecha no válida." };
  const estado = accion === "confirmar" ? "pendiente" : "descartado";
  const ahora = new Date().toISOString();
  const r =
    accion === "confirmar" && fecha !== undefined
      ? await env.DB.prepare(
          "UPDATE ar_obligacion SET estado = ?, fecha = ?, actualizado = ? WHERE id = ? AND estado = 'propuesto'",
        )
          .bind(estado, fecha, ahora, id)
          .run()
      : await env.DB.prepare(
          "UPDATE ar_obligacion SET estado = ?, actualizado = ? WHERE id = ? AND estado = 'propuesto'",
        )
          .bind(estado, ahora, id)
          .run();
  if (!r.meta.changes) return { error: "Esa propuesta ya se decidió." };
  return { id, estado };
}
