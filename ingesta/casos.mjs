// Radar de casos reales: notas donde una organización reporta un resultado MEDIBLE obtenido con IA.
// Regla: la cifra del caso tiene que estar escrita en el texto del propio medio (titular o extracto original).
// Nada se estima ni se completa: si la nota no trae cifra, no es un caso. Solo contenido público.
import { normalizar, urlCanonica, idDeUrl } from './texto.mjs';
import { temasDe, regionDe } from './clasificar.mjs';
import { pareceEspanol } from './idioma.mjs';
import { numeros } from './enriquecer.mjs';
import { resolverLote } from './gnews.mjs';

const MODELO_POR_DEFECTO = 'gemini-flash-lite-latest';
const DIAS = 30;

// Cifra con unidad (sobre el texto en minúsculas, con tildes). «30 %», «US$ 2 millones», «4 horas», «el doble» no: solo números.
const CIFRA =
  /(?:(?:us\$|s\/\.?|\$|€|usd)\s?\d[\d.,]*(?:\s?(?:mil millones|millones|millón|mil))?|\d[\d.,]*\s?(?:%|por ciento|puntos porcentuales|mil millones|millones|millón|veces|horas|minutos|segundos|d[ií]as|semanas|meses|soles|d[oó]lares|euros|clientes|usuarios|consultas|transacciones|operaciones|pedidos|llamadas|documentos|casos|procesos))(?![\p{L}\d])/iu;

// Verbos de resultado (texto normalizado, sin tildes).
const RESULTADO =
  /\b(reduj\w*|reduc(e|en|ir|io|ido|iendo|cion)|disminu\w*|ahorr\w*|aument\w*|increment\w*|mejor(o|aron|a|an|ado|ando)|aceler\w*|recort(o|aron|a|an|ado)|duplic\w*|triplic\w*|multiplic\w*|logr\w*|optimiz\w*|automatiz(o|aron|a|an|ado|ando)|elev(o|aron|a|an|ado)|atiende\w*|atendi\w*|resuelve\w*|resolvi\w*)\b/;

// No son casos: pronósticos, encuestas, inversiones, mercado, despidos o política.
const NO_CASO =
  /\b(se espera\w*|esperan|proyecta\w*|proyeccion\w*|pronostic\w*|podria\w*|estima\w*|preve\w*|para (el )?20[3-9]\d|encuesta\w*|sondeo|invertir\w*|invierte\w*|inversion\w*|ronda de|recaud\w*|valoracion|valuacion|capitalizacion|bursatil|acciones de|wall street|nasdaq|mercado global|tamano del mercado|despid\w*|layoffs?|elecciones?|candidat\w*|congresistas?)\b/;

const IA_FUERTE =
  /\b(inteligencia artificial|ia generativa|ia|machine learning|aprendizaje automatico|chatbots?|asistentes? virtual\w*|agentes? de ia|modelos? de lenguaje|genai|llms?|chatgpt|copilot|gemini|claude)\b/;

export const SECTORES = {
  finanzas: { nombre: 'Banca y finanzas', re: /\b(banc\w*|financier\w*|fintech\w*|segur(o|os|adora\w*)|credit\w*|bcp|bbva|interbank|scotiabank|cajas? municipal\w*|pagos?)\b/ },
  retail: { nombre: 'Retail y consumo', re: /\b(retail|tiendas?|supermercad\w*|comercio electronico|e-?commerce|consumo masivo|marketplace|minorista\w*|moda)\b/ },
  mineria: { nombre: 'Minería y energía', re: /\b(miner\w*|minas?|energ\w*|petrol\w*|electric\w*|hidrocarburos?)\b/ },
  salud: { nombre: 'Salud', re: /\b(salud|hospital\w*|clinic\w*|medic\w*|pacientes?|farmac\w*|essalud)\b/ },
  educacion: { nombre: 'Educación', re: /\b(educacion|educativ\w*|universidad\w*|colegios?|estudiantes?|escuelas?|docentes?)\b/ },
  agro: { nombre: 'Agro y pesca', re: /\b(agro\w*|agricol\w*|agricult\w*|cosechas?|cultivos?|pesca\w*|acuicult\w*)\b/ },
  logistica: { nombre: 'Logística y transporte', re: /\b(logistic\w*|transporte|puertos?|aeropuertos?|aerolineas?|envios?|delivery|cadena de suministro|navier\w*)\b/ },
  industria: { nombre: 'Industria', re: /\b(manufactur\w*|fabric(a|as|ante\w*)|plantas? industrial\w*|industria\w*|produccion)\b/ },
  telecom: { nombre: 'Telecomunicaciones', re: /\b(telecomunicacion\w*|telefonica|movistar|claro|entel|bitel|operador\w* movil\w*)\b/ },
  publico: { nombre: 'Sector público', re: /\b(municipalidad\w*|ministerio\w*|sunat|reniec|estado peruano|entidad\w* public\w*|gobierno digital|poder judicial)\b/ },
  servicios: { nombre: 'Servicios profesionales', re: /\b(legal\w*|abogad\w*|consultor\w*|contab\w*|auditor\w*)\b/ },
};

export const USOS = {
  atencion: { nombre: 'Atención al cliente', re: /\b(atencion al cliente|servicio al cliente|chatbots?|asistentes? virtual\w*|call center|contact center|consultas)\b/ },
  ventas: { nombre: 'Ventas y marketing', re: /\b(ventas|marketing|publicidad|campanas?|conversion\w*|personaliz\w*|recomendacion\w*)\b/ },
  riesgo: { nombre: 'Finanzas y riesgo', re: /\b(fraude\w*|riesgos?|cobranza\w*|contabil\w*|factur\w*|conciliacion\w*|credit\w*)\b/ },
  talento: { nombre: 'Talento y RR. HH.', re: /\b(recursos humanos|talento|reclutamiento|seleccion de personal|capacitacion|colaboradores|empleados)\b/ },
  logistica: { nombre: 'Logística e inventario', re: /\b(inventario\w*|logistic\w*|suministro|demanda|almacen\w*|rutas?)\b/ },
  software: { nombre: 'Desarrollo de software', re: /\b(codigo|programacion|programadores|desarrolladores|software)\b/ },
  operaciones: { nombre: 'Operaciones y procesos', re: /\b(operacion\w*|procesos?|automatiz\w*|productividad|eficiencia|tiempos?)\b/ },
};

function clasificarCon(mapa, t) {
  return Object.entries(mapa).find(([, v]) => v.re.test(t))?.[0] ?? 'otros';
}

function oraciones(texto) {
  return String(texto ?? '')
    .split(/(?<=[.!?;])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Primera oración (titular primero) que tiene cifra con unidad y verbo de resultado. */
export function resultadoDe(titulo, resumen) {
  for (const s of [titulo, ...oraciones(resumen)]) {
    const n = normalizar(s);
    if (!RESULTADO.test(n) || NO_CASO.test(n)) continue;
    const m = s.match(CIFRA);
    if (m) return { resultado: s.slice(0, 300), cifra: m[0].trim() };
  }
  return null;
}

/** Texto escrito por el medio (no por Gemini): titular y extracto originales. */
function textoDelMedio(n) {
  return [n.tituloOriginal ?? n.titulo, n.resumenOriginal ?? (n.resumenGenerado ? '' : n.resumen)].filter(Boolean).join(' ');
}

/**
 * Convierte una nota en candidata a caso o devuelve null.
 * `nota` ya está en español (original o traducida). `regionFuente`: PE | LATAM | INT.
 */
export function candidatoCaso(nota, regionFuente, ahora = Date.now()) {
  if (!nota?.titulo || !nota.url) return null;
  if (!nota.publicado || ahora - Date.parse(nota.publicado) > DIAS * 86_400_000) return null;
  if (!pareceEspanol(nota.titulo) || (nota.resumen && !pareceEspanol(nota.resumen))) return null;
  const t = normalizar(`${nota.titulo} ${nota.resumen ?? ''}`);
  if (!IA_FUERTE.test(t) || !temasDe(t).includes('ia')) return null;
  if (NO_CASO.test(normalizar(nota.titulo))) return null;
  const r = resultadoDe(nota.titulo, nota.resumen);
  if (!r) return null;
  // La cifra tiene que estar en el texto del medio (no en una traducción o un resumen generado).
  const delMedio = new Set(numeros(textoDelMedio(nota)));
  if (!numeros(r.cifra).every((x) => delMedio.has(x))) return null;
  const { region, pais } = nota.region ? { region: nota.region, pais: nota.pais ?? null } : regionDe(t, regionFuente);
  const url = urlCanonica(nota.url) ?? nota.url;
  return {
    id: nota.id ?? idDeUrl(url),
    titulo: nota.titulo,
    url,
    medio: nota.medio,
    publicado: nota.publicado,
    region,
    pais: pais ?? null,
    resumen: nota.resumen ?? null,
    cifra: r.cifra,
    resultado: r.resultado,
    empresa: null,
    sector: clasificarCon(SECTORES, t),
    uso: clasificarCon(USOS, t),
  };
}

const ORDEN_REGION = { PE: 0, LATAM: 1, INT: 2 };

function instrucciones(lote) {
  return `Para cada nota, decide si es un CASO REAL: una organización concreta (empresa, banco, universidad, entidad pública) que USÓ inteligencia artificial y reporta un resultado propio.
NO es caso: pronósticos, encuestas, estudios de mercado, inversiones, lanzamientos de productos sin resultado, opiniones.
"empresa": nombre de la organización COPIADO TAL CUAL del texto (si no aparece escrito, null).
Responde SOLO JSON: [{"i":0,"es_caso":true,"empresa":"..."}]

${lote.map((c, i) => `#${i}\nTitular: ${c.titulo}\nExtracto: ${c.resumen ?? ''}`).join('\n\n')}`;
}

export function validarConfirmacion(contenido, lote) {
  let datos;
  try {
    datos = JSON.parse(
      String(contenido)
        .replace(/^```(?:json)?|```$/g, '')
        .trim(),
    );
  } catch {
    return null;
  }
  if (!Array.isArray(datos)) return null;
  const salida = new Map();
  for (const d of datos) {
    const c = lote[d?.i];
    if (!c || typeof d.es_caso !== 'boolean') continue;
    const texto = `${c.titulo} ${c.resumen ?? ''}`;
    // La empresa solo vale si está escrita literalmente en la nota.
    const empresa = typeof d.empresa === 'string' && d.empresa.trim().length >= 2 && texto.includes(d.empresa.trim()) ? d.empresa.trim().slice(0, 80) : null;
    salida.set(d.i, { esCaso: d.es_caso, empresa });
  }
  return salida;
}

/**
 * Ordena (Perú, Latinoamérica, mundo; luego lo más reciente), resuelve enlaces de Google News
 * y, si hay clave de Gemini, confirma que es un caso y toma el nombre de la organización.
 */
export async function armarCasos(
  candidatas,
  { maximo = 20, fetchImpl = fetch, resolver = true, clave = process.env.GEMINI_API_KEY, modelo = process.env.GEMINI_MODEL || MODELO_POR_DEFECTO } = {},
) {
  const vistos = new Set();
  const unicas = [];
  for (const c of candidatas) {
    const k = c.url.replace(/[?#].*$/, '');
    const titular = normalizar(c.titulo).slice(0, 80);
    if (vistos.has(k) || vistos.has(c.id) || vistos.has(titular)) continue;
    vistos.add(k);
    vistos.add(c.id);
    vistos.add(titular);
    unicas.push(c);
  }
  unicas.sort((a, b) => ORDEN_REGION[a.region] - ORDEN_REGION[b.region] || Date.parse(b.publicado) - Date.parse(a.publicado));
  let lista = unicas.slice(0, maximo * 2);
  let confirmacion = 'sin_clave';
  if (clave && lista.length) {
    try {
      const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': clave },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: instrucciones(lista) }] }],
          generationConfig: { temperature: 0, responseMimeType: 'application/json' },
        }),
        signal: AbortSignal.timeout(60_000),
      });
      const cuerpo = res.ok ? await res.json() : null;
      const contenido = cuerpo?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') ?? '';
      const v = cuerpo ? validarConfirmacion(contenido, lista) : null;
      if (v) {
        lista = lista.flatMap((c, i) => {
          const r = v.get(i);
          if (r && !r.esCaso) return [];
          return [{ ...c, empresa: r?.empresa ?? null }];
        });
        confirmacion = 'ok';
      } else confirmacion = res.status === 429 ? 'cuota' : 'error';
    } catch {
      confirmacion = 'error';
    }
  }
  lista = lista.slice(0, maximo);
  if (resolver) await resolverLote(lista, { fetchImpl });
  return {
    confirmacion,
    casos: lista.map((c) => ({
      id: idDeUrl(urlCanonica(c.url) ?? c.url),
      titulo: c.titulo,
      url: urlCanonica(c.url) ?? c.url,
      medio: c.medio,
      publicado: c.publicado,
      region: c.region,
      pais: c.pais,
      cifra: c.cifra,
      resultado: c.resultado,
      empresa: c.empresa,
      sector: c.sector,
      uso: c.uso,
    })),
  };
}
