// Traducción y reverso de las tarjetas con el nivel gratuito de Gemini, solo con contenido público.
// Sin GEMINI_API_KEY la edición sale igual, con titulares y extractos en su idioma original y el reverso básico.
// En el nivel gratuito Google puede usar entradas y respuestas para mejorar sus productos:
// aquí solo se envían titulares y textos públicos de los medios, nunca datos personales ni de CAENE.
import { pareceEspanol } from './idioma.mjs';

const MODELO_POR_DEFECTO = 'gemini-flash-lite-latest';
const LOTE = 3;

function instrucciones(lote) {
  const entrada = lote.map((n, i) => ({
    i,
    idioma: n.idioma,
    titular: n.titulo,
    extracto: n.resumen || '',
    base: n.textoCompleto ? 'articulo' : 'extracto',
    texto: n.textoFuente || '',
  }));
  return `Eres el editor de STARK OS, un servicio de inteligencia en español (Perú) para un ejecutivo que se está especializando en inteligencia artificial.
Para cada nota, usando SOLO el titular, el extracto y el texto del artículo, devuelve un objeto JSON con:
- "titulo": el titular en español neutro, fiel al original (si ya está en español, igual).
- "resumen": una o dos frases en español (máximo 45 palabras) para la cara frontal.
- "ampliado": resumen ampliado en español de 100 a 180 palabras que explique qué pasó, antecedentes, protagonistas y novedades, con información que NO esté ya en "resumen". Si "base" es "extracto" y no hay texto suficiente, escribe solo lo que el texto permita (40 a 80 palabras) o deja "" si no hay nada más que decir. Nunca rellenes.
- "datos": de 3 a 5 hechos concretos y verificables tomados del texto (cifras, fechas, precios, disponibilidad, resultados, cambios). Cada uno en una frase corta. Copia las cifras tal como aparecen en el texto. Si no hay suficientes, devuelve los que haya (puede ser []).
- "porque": por qué importa, en máximo 45 palabras, específico para la IA, los negocios o el trabajo profesional. Sin frases genéricas. "" si el texto no lo permite.
- "saber": 1 o 2 objetos {"concepto", "explicacion"} con conceptos técnicos, estratégicos o empresariales directamente relacionados con la nota, explicados de forma sencilla (máximo 40 palabras cada uno). Es conocimiento general: no añadas datos de la noticia que no estén en el texto.
- "planes": solo si la nota trata de ChatGPT/OpenAI o de Claude/Anthropic; si no, null. Objeto {"chatgpt_plus", "claude_pro"} con "si" únicamente si el texto dice explícitamente que la novedad está disponible en ese plan, "no" si dice explícitamente que no, y "no_indica" en cualquier otro caso.
Reglas: todo en español; no inventes cifras, nombres, fechas ni consecuencias; no repitas el titular; no cites textualmente más de 10 palabras seguidas.
Responde solo con un arreglo JSON de objetos que incluyan además "i".

${JSON.stringify(entrada)}`;
}

// ---------- Verificación ----------

/** Números de un texto, normalizados (sin separadores ni ceros finales) para tolerar «1,5» / «1.5» / «1500». */
export function numeros(texto) {
  return (String(texto ?? '').match(/\d[\d.,]*\d|\d/g) ?? []).map((n) => n.replace(/[.,]/g, '').replace(/0+$/, '') || '0');
}

/** Un dato con cifras solo pasa si todas sus cifras aparecen en el texto del medio. */
export function datoVerificado(dato, cifrasFuente) {
  return numeros(dato).every((n) => cifrasFuente.has(n));
}

export function verificarPlanes(planes, fuente) {
  if (!planes || typeof planes !== 'object') return null;
  const t = fuente.toLowerCase();
  const valor = (v, exige) => (v === 'si' || v === 'no' ? (exige ? v : 'no_indica') : 'no_indica');
  return {
    chatgpt_plus: valor(planes.chatgpt_plus, /\bplus\b/.test(t) && /chatgpt|openai/.test(t)),
    claude_pro: valor(planes.claude_pro, /\bpro\b/.test(t) && /claude|anthropic/.test(t)),
  };
}

const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const palabras = (t) => (t ? t.split(/\s+/).length : 0);

export function validarRespuesta(contenido, lote) {
  let datos;
  try {
    datos = JSON.parse(contenido);
  } catch {
    return [];
  }
  if (!Array.isArray(datos)) return [];
  return datos
    .filter((d) => d && Number.isInteger(d.i) && d.i >= 0 && d.i < lote.length && typeof d.titulo === 'string' && typeof d.resumen === 'string')
    .map((d) => {
      const nota = lote[d.i] ?? {};
      const fuente = `${nota.titulo ?? ''} ${nota.resumen ?? ''} ${nota.textoFuente ?? ''}`;
      const cifras = new Set(numeros(fuente));
      const candidatos = (Array.isArray(d.datos) ? d.datos : []).map((x) => texto(x, 240)).filter(Boolean).slice(0, 5);
      const datosOk = candidatos.filter((x) => datoVerificado(x, cifras));
      let ampliado = texto(d.ampliado, 1600);
      // Sin el artículo, un «ampliado» largo es relleno: se descarta.
      if (!nota.textoCompleto && palabras(ampliado) > 110) ampliado = '';
      return {
        i: d.i,
        titulo: texto(d.titulo, 300),
        resumen: texto(d.resumen, 400),
        profundo: {
          ampliado,
          datos: datosOk,
          datosDescartados: candidatos.length - datosOk.length,
          porque: texto(d.porque, 500),
          saber: (Array.isArray(d.saber) ? d.saber : [])
            .filter((s) => s && typeof s.concepto === 'string' && typeof s.explicacion === 'string')
            .slice(0, 2)
            .map((s) => ({ concepto: texto(s.concepto, 80), explicacion: texto(s.explicacion, 400) })),
          planes: d.planes ? verificarPlanes(d.planes, fuente) : null,
        },
      };
    })
    .filter((d) => d.titulo.length > 3);
}

export async function enriquecer(notas, { clave = process.env.GEMINI_API_KEY, modelo = process.env.GEMINI_MODEL || MODELO_POR_DEFECTO, maximo = 30, fetchImpl = fetch, pausaMs = 4500 } = {}) {
  if (!clave) return { activo: false, motivo: 'sin_clave', modelo: null, traducidas: 0, reversos: 0 };
  const objetivo = notas.filter((n) => n.destacada || n.portada).slice(0, maximo);
  let traducidas = 0;
  let reversos = 0;
  let descartados = 0;
  let errores = 0;
  let cuota = false;
  const lotes = [];
  for (let i = 0; i < objetivo.length; i += LOTE) lotes.push({ lote: objetivo.slice(i, i + LOTE), intento: 1 });
  for (let k = 0; k < lotes.length; k++) {
    const { lote, intento } = lotes[k];
    // Un lote que falla (respuesta cortada o error del servicio) se reintenta una vez al final.
    const reintentar = () => {
      if (intento === 1) lotes.push({ lote, intento: 2 });
      else errores++;
    };
    try {
      const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': clave },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: instrucciones(lote) }] }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
        }),
        signal: AbortSignal.timeout(90_000),
      });
      if (res.status === 429) {
        errores++;
        cuota = true;
        break; // cuota agotada: se conserva lo hecho y la edición sale igual
      }
      if (!res.ok) {
        reintentar();
        continue;
      }
      const cuerpo = await res.json();
      const contenido = cuerpo?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') ?? '';
      const validas = validarRespuesta(contenido, lote);
      if (!validas.length) {
        reintentar();
        continue;
      }
      for (const r of validas) {
        const nota = lote[r.i];
        // Solo cuenta como traducida si el modelo devolvió un titular distinto del original.
        if (nota.idioma !== 'es' && r.titulo.toLowerCase() !== nota.titulo.toLowerCase()) {
          nota.tituloOriginal = nota.titulo;
          nota.titulo = r.titulo;
          nota.traducida = true;
        }
        if (r.resumen) {
          nota.resumenOriginal = nota.resumen || null;
          nota.resumen = r.resumen;
          nota.resumenGenerado = true;
        }
        const p = r.profundo;
        if (p.ampliado || p.datos.length || p.porque || p.saber.length) {
          const { datosDescartados, ...publico } = p;
          nota.profundo = { ...publico, base: nota.textoCompleto ? 'articulo' : nota.pago ? 'pago' : 'extracto' };
          reversos++;
        }
        descartados += p.datosDescartados;
        traducidas++;
      }
    } catch {
      reintentar();
    }
    if (pausaMs && k + 1 < lotes.length) await new Promise((r) => setTimeout(r, pausaMs)); // margen con el límite por minuto
  }
  return { activo: true, motivo: cuota ? 'cuota' : errores ? 'parcial' : 'ok', modelo, traducidas, reversos, datosDescartados: descartados, errores };
}

/** Validación de la traducción de titulares: solo índices conocidos y texto plano con límites. */
/** ¿Lo que mostrará la app (titular y resumen) está realmente en español? */
export const enEspanolReal = (n) => (n.idioma === 'es' || n.traducida) && pareceEspanol(n.titulo) && pareceEspanol(n.resumen);

export function validarTraduccion(contenido, lote) {
  let datos;
  try {
    datos = JSON.parse(contenido);
  } catch {
    return [];
  }
  const lista = Array.isArray(datos) ? datos : Array.isArray(datos?.notas) ? datos.notas : [];
  const vistas = new Set();
  const salida = [];
  for (const r of lista) {
    const i = Number(r?.i);
    if (!Number.isInteger(i) || i < 0 || i >= lote.length || vistas.has(i)) continue;
    const titulo = typeof r.titulo === 'string' ? r.titulo.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
    const resumen = typeof r.resumen === 'string' ? r.resumen.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
    if (!titulo || titulo.toLowerCase() === lote[i].titulo.toLowerCase() || !pareceEspanol(titulo)) continue;
    if (resumen && !pareceEspanol(resumen)) continue;
    vistas.add(i);
    salida.push({ i, titulo, resumen });
  }
  return salida;
}

/**
 * Traduce al español titular y resumen de TODAS las notas en otro idioma que aún no lo estén
 * (no solo las destacadas). La app nunca muestra titulares ni resúmenes en otro idioma.
 */
export async function traducirPendientes(notas, { clave = process.env.GEMINI_API_KEY, modelo = process.env.GEMINI_MODEL || MODELO_POR_DEFECTO, fetchImpl = fetch, pausaMs = 4500, lote: tamano = 20 } = {}) {
  // Incluye las «traducidas» que quedaron a medias (p. ej., en portugués) y notas de fuentes en español escritas en otro idioma.
  const pendientes = notas.filter((n) => !enEspanolReal(n));
  for (const n of pendientes) n.traducida = false;
  if (!clave || !pendientes.length) return { pendientes: pendientes.length, traducidas: 0 };
  let traducidas = 0;
  let esperas = 0;
  let ultimoError = null;
  for (let k = 0; k < pendientes.length; k += tamano) {
    const lote = pendientes.slice(k, k + tamano);
    for (let intento = 1; intento <= 2; intento++) {
      const faltan = lote.filter((n) => !n.traducida);
      if (!faltan.length) break;
      const texto = `Traduce al español neutro (para lectores de Perú) cada titular y su resumen. Fidelidad total: no agregues ni quites información, conserva nombres propios, cifras y monedas. El titular traducido debe estar en español aunque tenga términos técnicos.
Responde solo un arreglo JSON: [{"i": 0, "titulo": "…", "resumen": "…"}]. Si no hay resumen, devuelve "resumen": "".

${faltan.map((n, i) => `[${i}] Titular: ${n.titulo}\nResumen: ${n.resumen || ''}`).join('\n\n')}`;
      try {
        const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': clave },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: texto }] }], generationConfig: { temperature: 0.1, responseMimeType: 'application/json' } }),
          signal: AbortSignal.timeout(60_000),
        });
        if (res.status === 429) {
          // Límite por minuto: se espera y se reintenta; si persiste, se conserva lo traducido.
          esperas++;
          if (esperas > 3) return { pendientes: pendientes.length, traducidas, motivo: 'cuota' };
          await new Promise((r) => setTimeout(r, pausaMs ? 30_000 : 0));
          intento--;
          continue;
        }
        if (!res.ok) ultimoError = `HTTP ${res.status}`;
        if (res.ok) {
          const cuerpo = await res.json();
          const contenido = cuerpo?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') ?? '';
          const validas = validarTraduccion(contenido, faltan);
          if (!validas.length) ultimoError = `respuesta sin traducciones válidas: ${contenido.replace(/\s+/g, " ").slice(0, 700)}`;
          for (const r of validas) {
            const nota = faltan[r.i];
            nota.tituloOriginal = nota.titulo;
            nota.titulo = r.titulo;
            if (r.resumen) {
              nota.resumenOriginal = nota.resumen || null;
              nota.resumen = r.resumen;
            }
            nota.traducida = true;
            traducidas++;
          }
        }
      } catch (e) {
        ultimoError = e.message; /* se reintenta una vez */
      }
      if (pausaMs) await new Promise((r) => setTimeout(r, pausaMs));
    }
  }
  return { pendientes: pendientes.length, traducidas, ...(traducidas < pendientes.length && ultimoError ? { motivo: ultimoError } : {}) };
}
