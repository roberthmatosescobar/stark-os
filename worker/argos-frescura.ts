// ARGOS 0.70 · ¿Qué tan al día están los datos? Última factura en ARGOS, última lectura del correo y facturas emitidas
// por CAENE que llegaron al correo (PDF o XML de SUNAT o de tu propio envío) pero no están en ARGOS.
// Solo números de comprobante y fechas: nunca asuntos ni textos de correos (esto también lo ve la web de socios).
import type { Env } from './env';
import { EMISORES, type Emisor } from './argos-calculo';
import { hoyLima } from './argos';
import { avisarArgos } from './argos-bot';

const EMISOR_DE_RUC = new Map(Object.entries(EMISORES).map(([k, v]) => [v.ruc, k as Emisor]));

/** «PDF-DOC-E001-32420607075272.pdf» o «FACTURAE001-3520609081229.xml» → CC-E001-324. Solo emisores de CAENE. */
export function comprobanteDeAdjunto(nombre: string): string | null {
  const m = /([EFB][A-Z0-9]\d{2})-(\d{1,8}?)(\d{11})\.(pdf|xml|zip)$/i.exec(nombre.trim());
  if (!m) return null;
  const emisor = EMISOR_DE_RUC.get(m[3]);
  return emisor ? `${emisor}-${m[1].toUpperCase()}-${Number(m[2])}` : null;
}

export interface Frescura {
  ultima: { id: string; fecha: string } | null;
  correo: { fecha: string; estado: string } | null;
  dias_sin_correo: number | null;
  sin_importar: { id: string; fecha: string }[];
}

export async function frescura(env: Env, hoy = hoyLima()): Promise<Frescura> {
  const desde = new Date(Date.parse(hoy + 'T12:00:00Z') - 60 * 864e5).toISOString();
  const rucs = [...EMISOR_DE_RUC.keys()];
  const [ultima, corrida, adj] = await Promise.all([
    env.DB.prepare("SELECT id, fecha FROM ar_comprobante WHERE tipo = 'FE' ORDER BY fecha DESC, id DESC LIMIT 1").first<{ id: string; fecha: string }>(),
    env.DB.prepare("SELECT COALESCE(fin, inicio) AS fecha, estado FROM ar_mail_corrida ORDER BY inicio DESC LIMIT 1").first<{ fecha: string; estado: string }>(),
    env.DB.prepare(
      `SELECT DISTINCT a.nombre, substr(c.fecha, 1, 10) AS fecha FROM ar_correo_adjunto a JOIN ar_correo c ON c.id = a.correo_id
        WHERE c.fecha >= ? AND (${rucs.map(() => 'a.nombre LIKE ?').join(' OR ')})`,
    )
      .bind(desde, ...rucs.map((r) => `%${r}.%`))
      .all<{ nombre: string; fecha: string }>(),
  ]);
  const vistos = new Map<string, string>();
  for (const a of adj.results) {
    const id = comprobanteDeAdjunto(a.nombre);
    if (id && (!vistos.has(id) || a.fecha < vistos.get(id)!)) vistos.set(id, a.fecha);
  }
  const ids = [...vistos.keys()];
  const hay = new Set<string>();
  for (let i = 0; i < ids.length; i += 50) {
    const parte = ids.slice(i, i + 50);
    const r = await env.DB.prepare(`SELECT id FROM ar_comprobante WHERE id IN (${parte.map(() => '?').join(',')})`).bind(...parte).all<{ id: string }>();
    for (const x of r.results) hay.add(x.id);
  }
  const dia = corrida?.fecha ? hoyLima(Date.parse(corrida.fecha)) : null;
  return {
    ultima: ultima ?? null,
    correo: corrida ? { fecha: corrida.fecha, estado: corrida.estado } : null,
    dias_sin_correo: dia ? Math.round((Date.parse(hoy) - Date.parse(dia)) / 864e5) : null,
    sin_importar: ids
      .filter((id) => !hay.has(id))
      .map((id) => ({ id, fecha: vistos.get(id)! }))
      .sort((a, b) => a.fecha.localeCompare(b.fecha)),
  };
}

/** Cron: avisa una sola vez por cada factura sin importar, y si el correo lleva 2 días o más sin leerse (una vez al día). */
export async function avisoFrescura(env: Env, ahoraMs = Date.now()): Promise<void> {
  const hoy = hoyLima(ahoraMs);
  const f = await frescura(env, hoy);
  const ya = await env.DB.prepare("SELECT valor FROM sistema_estado WHERE clave = 'argos_frescura'").first<{ valor: string }>();
  const estado = (() => {
    try {
      return JSON.parse(ya?.valor ?? '{}') as { avisadas?: string[]; correo?: string };
    } catch {
      return {};
    }
  })();
  const avisadas = new Set(estado.avisadas ?? []);
  const nuevas = f.sin_importar.filter((x) => !avisadas.has(x.id));
  const avisos: string[] = [];
  if (nuevas.length)
    avisos.push(
      `${nuevas.length === 1 ? 'Llegó al correo una factura de CAENE que no está en ARGOS' : `Llegaron al correo ${nuevas.length} facturas de CAENE que no están en ARGOS`}: ${nuevas.map((x) => `${x.id} (${x.fecha.slice(8, 10)}/${x.fecha.slice(5, 7)})`).join(', ')}. Impórtala desde ARGOS › Importar o revisa por qué no se leyó su XML.`,
    );
  let correo = estado.correo;
  if (f.dias_sin_correo != null && f.dias_sin_correo >= 2 && estado.correo !== hoy) {
    avisos.push(`ARGOS Mail no lee los correos desde hace ${f.dias_sin_correo} días: los datos de ARGOS pueden estar desactualizados. Enciende tu laptop o revisa ARGOS Mail.`);
    correo = hoy;
  }
  for (const a of avisos) await avisarArgos(env, a);
  if (avisos.length)
    await env.DB.prepare(
      "INSERT INTO sistema_estado (clave, valor, actualizado) VALUES ('argos_frescura', ?1, ?2) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado",
    )
      .bind(JSON.stringify({ avisadas: [...avisadas, ...nuevas.map((x) => x.id)].slice(-200), correo }), new Date(ahoraMs).toISOString())
      .run();
}
