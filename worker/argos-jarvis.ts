// ARGOS en JARVIS. Las preguntas sobre CAENE (empresas, facturación, cobranza, atrasados) se responden con los datos
// de ARGOS directamente, SIN pasar por ninguna IA externa: nada de CAENE sale de tu base privada.
import type { Env } from './env';
import { buscar, cobranzaTexto, fichaTexto, resumenTexto, textoAtrasados } from './argos-bot';
import { buscarCorreos, hiloOrganizacion, lineasHilo, preguntaDeCorreo, preguntaDeHilo, textoBusqueda } from './argos-busqueda';

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

// Palabras que indican que la pregunta es sobre el negocio de CAENE (y no sobre noticias).
const NEGOCIO = /\b(argos|caene|factur\w*|cobr\w*|deb[eio]\w*|deuda\w*|adeud\w*|pag[oóa]\w*|vencid\w*|cartera|client\w*|auspic\w*|patrocin\w*|contrato\w*|convenio\w*|contacto\w*|cargo|atrasad\w*|pendiente\w*|sin respuesta|responsable\w*|detracci\w*|ficha|empresa\w*|organizaci\w*)\b/;
const VACIAS = new Set(
  'que cual cuales cuanto cuantos cuanta como cuando donde quien quienes nos nuestra nuestro los las del una uno con sobre esta este esto hay son fue mas por para dame dime muestra muestrame ver ficha empresa empresas organizacion cliente clientes factura facturas facturado facturacion facturo facturamos cobranza cobrado cobrar debe deben deuda pago pagos pagado vencido vencidas cartera argos caene tiene tienen tenemos auspicio auspicios contrato contratos contacto contactos cargo cargos estado informacion info todo toda año anio ano desde hasta total sus esa ese eso'.split(
    ' ',
  ),
);

const aTexto = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();

type Enlace = { texto: string; url: string };
export type RespuestaArgos = { respuesta: string; enlaces: Enlace[] };

const enlaces = (botones: unknown[][] | undefined, env: Env): Enlace[] =>
  (botones ?? [])
    .flat()
    .map((b) => b as { text?: string; url?: string })
    .filter((b) => b.text && b.url?.startsWith(env.APP_URL ?? 'https://'))
    .map((b) => ({ texto: b.text!, url: b.url!.replace(env.APP_URL ?? '', '') || '/' }));

/** ¿Qué empresa de ARGOS nombra la pregunta? Solo si es una sola, sin adivinar. */
async function empresaDe(env: Env, pregunta: string): Promise<{ grupo: string; nombre: string } | 'varias' | null> {
  const palabras = norm(pregunta)
    .split(/[^a-z0-9ñ]+/)
    .filter((p) => p.length >= 3 && !VACIAS.has(p) && !/^(19|20)\d{2}$/.test(p));
  // Primero la frase completa sin palabras vacías (p. ej. «peru lng»), luego cada palabra larga.
  const intentos = [palabras.join(' '), ...palabras.filter((p) => p.length >= 4 || /^\d{11}$/.test(p))].filter(Boolean);
  let varias = false;
  for (const q of intentos) {
    const r = await buscar(env, q);
    if (r.length === 1) return { grupo: r[0][0], nombre: r[0][1] };
    if (r.length > 1 && r.length <= 8) varias = true;
  }
  return varias ? 'varias' : null;
}

/** Respuesta desde ARGOS, o null si la pregunta no es sobre el negocio de CAENE (entonces sigue el JARVIS de siempre). */
export async function responderArgos(env: Env, pregunta: string): Promise<RespuestaArgos | null> {
  const q = norm(pregunta);
  // El hilo completo con una empresa («mapeo de la comunicación con Primax este año»).
  if (preguntaDeHilo(pregunta)) {
    const h = await hiloOrganizacion(env, pregunta);
    if (h) return { respuesta: lineasHilo(h, env, false).join('\n'), enlaces: [{ texto: 'Abrir ARGOS', url: '/argos' }] };
  }
  // Preguntas sobre correos («¿cuál fue el último correo de EY?»): se responden con los correos que leyó ARGOS.
  if (preguntaDeCorreo(pregunta)) {
    const r = await buscarCorreos(env, pregunta);
    // Sin resultados, solo se responde si la pregunta nombra correos (si no, puede ser una pregunta general para JARVIS).
    if (r && (r.correos.length || /\b(correos?|e-?mails?|mails?)\b/.test(q))) return { respuesta: textoBusqueda(r, env, false), enlaces: [{ texto: 'Abrir ARGOS', url: '/argos' }] };
  }
  if (!NEGOCIO.test(q)) return null;
  const anio = Number(q.match(/\b(20\d{2})\b/)?.[1]) || undefined;
  if (/(atrasad|quien (esta|va) (atrasad|tarde)|sin respuesta|pendientes? de (cada|quien))/.test(q)) {
    const r = await textoAtrasados(env);
    return { respuesta: aTexto(r.texto), enlaces: enlaces(r.botones, env) };
  }
  const empresa = await empresaDe(env, pregunta);
  if (empresa && empresa !== 'varias') {
    const r = await fichaTexto(env, empresa.grupo, anio);
    return { respuesta: aTexto(r.texto), enlaces: enlaces(r.botones, env) };
  }
  if (/(cobr|deb[eio]|deuda|adeud|vencid|por cobrar|pagad|nos pag)/.test(q)) {
    const r = await cobranzaTexto(env);
    return { respuesta: aTexto(r.texto), enlaces: enlaces(r.botones, env) };
  }
  if (empresa === 'varias')
    return { respuesta: 'Encontré varias empresas en ARGOS con ese nombre. Escribe el nombre más completo o el RUC.', enlaces: [{ texto: 'Abrir organizaciones', url: '/argos?vista=organizaciones' }] };
  if (/(factur|cartera|resumen|argos|caene|ventas|ingres)/.test(q)) {
    const t = await resumenTexto(env);
    return { respuesta: aTexto(t), enlaces: [{ texto: 'Abrir ARGOS', url: '/argos' }] };
  }
  return null;
}
