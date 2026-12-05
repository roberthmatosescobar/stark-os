// Traducción y resumen al español con el nivel gratuito de Gemini, solo con contenido público.
// Sin GEMINI_API_KEY la edición sale igual, con titulares y extractos en su idioma original.
// En el nivel gratuito Google puede usar entradas y respuestas para mejorar sus productos:
// aquí solo se envían titulares y extractos públicos de los medios, nunca datos personales ni de CAENE.

const MODELO_POR_DEFECTO = 'gemini-flash-lite-latest';
const LOTE = 10;

function instrucciones(lote) {
  const entrada = lote.map((n, i) => ({ i, idioma: n.idioma, titular: n.titulo, extracto: n.resumen || '' }));
  return [
    'Eres editor de un servicio de noticias en español de Perú. Para cada nota:',
    '1. "titulo": el titular en español neutro, fiel al original. Si ya está en español, devuélvelo igual.',
    '2. "resumen": una o dos frases en español (máximo 45 palabras) que expliquen la noticia usando SOLO el titular y el extracto.',
    'No inventes cifras, nombres, fechas ni consecuencias que no estén en el texto. Si el extracto está vacío, resume solo el titular en una frase.',
    'Responde solo con un arreglo JSON de objetos {"i": número, "titulo": texto, "resumen": texto}.',
    '',
    JSON.stringify(entrada),
  ].join('\n');
}

export function validarRespuesta(texto, lote) {
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch {
    return [];
  }
  if (!Array.isArray(datos)) return [];
  return datos
    .filter((d) => d && Number.isInteger(d.i) && d.i >= 0 && d.i < lote.length && typeof d.titulo === 'string' && typeof d.resumen === 'string')
    .map((d) => ({ i: d.i, titulo: d.titulo.trim().slice(0, 300), resumen: d.resumen.trim().slice(0, 400) }))
    .filter((d) => d.titulo.length > 3);
}

export async function enriquecer(notas, { clave = process.env.GEMINI_API_KEY, modelo = process.env.GEMINI_MODEL || MODELO_POR_DEFECTO, maximo = 40, fetchImpl = fetch } = {}) {
  if (!clave) return { activo: false, motivo: 'sin_clave', modelo: null, traducidas: 0 };
  const objetivo = notas.filter((n) => n.destacada || n.portada).slice(0, maximo);
  let traducidas = 0;
  let errores = 0;
  for (let i = 0; i < objetivo.length; i += LOTE) {
    const lote = objetivo.slice(i, i + LOTE);
    try {
      const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': clave },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: instrucciones(lote) }] }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
        }),
        signal: AbortSignal.timeout(60_000),
      });
      if (res.status === 429) {
        errores++;
        break; // cuota agotada: se conserva lo que ya se tradujo y la edición sale igual
      }
      if (!res.ok) {
        errores++;
        continue;
      }
      const cuerpo = await res.json();
      const texto = cuerpo?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') ?? '';
      for (const r of validarRespuesta(texto, lote)) {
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
        traducidas++;
      }
    } catch {
      errores++;
    }
  }
  return { activo: true, motivo: errores ? 'parcial' : 'ok', modelo, traducidas, errores };
}
