// Clasificación por temas y región, filtro editorial y puntaje de relevancia.
import { normalizar } from './texto.mjs';

// Palabras clave sin tildes. Las cortas van con límites de palabra para no confundir «ia» con «media».
const TEMAS = {
  ia: [/\b(ia|ai|ias|genai|llms?|gpt-?\d*|chatgpt|openai|anthropic|claude|gemini|copilot|deepseek|mistral|llama)\b/, /inteligencia artificial|artificial intelligence|machine learning|aprendizaje automatico|modelos? de lenguaje|language models?|ia generativa|generative ai|agentes? de ia|ai agents?|agentic|redes neuronales|deep learning|inteligencia artificial/],
  negocios: [/\b(empresas?|negocios?|companias?|corporativ\w*|startups?|ceo|ventas|ingresos|utilidades|rentabilidad|reestructuracion|directorio|gerente|inversionistas|adquisicion\w*|fusion\w*|exportacion\w*|retail|business|company|companies|revenue|earnings|acquisition|merger|profit|enterprise|empresarial\w*|emprendimiento|emprendedor\w*|pymes?|mypes?)\b/],
  economia: [/\b(economia|economic\w*|economy|pbi|pib|gdp|inflacion|inflation|tasas? de interes|interest rates?|tipo de cambio|dolar|banco central|bcrp|mef|deficit fiscal|politica fiscal|recaudacion|recesion|recession|crecimiento economico|aranceles?|tariffs?|comercio exterior|trade war|exportaciones|importaciones|wall street|nasdaq|bolsa de valores|bolsa de lima|acciones|stocks?|mercados financieros|inversion\w*|investment|investors?)\b/],
  regulacion: [/\b(ley|leyes|regulacion\w*|reglamento|decreto supremo|sunat|indecopi|regulation|regulatory|legislation|ai act|compliance|cumplimiento|datos personales|privacidad|privacy|gobernanza|governance|supervision|sancion\w*)\b/],
  startups: [/\b(startups?|ronda de inversion|venture|capital de riesgo|seed|serie [abc]|series [abc]|unicornio|unicorn|funding|raises|levanta|recauda|aceleradora|incubadora|fintech|healthtech|edtech)\b/],
  empleo: [/\b(empleo|empleos|trabajo|trabajadores|laboral|despidos|talento|jobs|workforce|workers|layoffs|hiring|skills|habilidades|reskilling|capacitacion|salarios?)\b/],
  tecnologia: [/\b(tecnologia\w*|technology|software|nube|cloud|chips?|semiconductor\w*|ciberseguridad|cybersecurity|digital\w*|datos|data|robots?|robotica|robotics|automatizacion|automation|internet|5g|ciberataque|transformacion digital|plataforma|app|apps)\b/],
};

const DEPORTES = /\b(futbol|football|soccer|liga 1|champions|copa libertadores|mundial de futbol|goles?|tenis|nba|nfl|formula 1|olimpiad\w*|selecci[oó]n peruana)\b/;
const ESPECTACULOS = /\b(horoscopo|farandula|reality|telenovela|chismes?|celebridad\w*|famosos?|peliculas?|estreno|marvel|avengers|netflix|eclipse|temblor|sismo|frases de navidad|recetas?|en vivo|bisontes?|loterias?|sorteos?|sorteado|mega-sena|dia de sorte|lotofacil|quina|tinka|kabala)\b/;
export const OFERTA_LABORAL = /\/\/(jobs|careers|empleos)\.|\/(jobs|careers|empleos|trabaja-con-nosotros)\//;

const LATAM = {
  MX: /\b(mexico|mexicano|mexicana)\b/,
  CO: /\b(colombia|colombiano|colombiana|bogota|medellin)\b/,
  CL: /\b(chile|chileno|chilena|santiago de chile)\b/,
  AR: /\b(argentina|argentino|buenos aires)\b/,
  BR: /\b(brasil|brazil|brasileno|brasileira|brasileiro|sao paulo)\b/,
  EC: /\b(ecuador|ecuatoriano|quito|guayaquil)\b/,
  BO: /\b(bolivia|boliviano)\b/,
  UY: /\b(uruguay|uruguayo|montevideo)\b/,
};
const PERU = /\b(peru|peruano|peruana|peruanos|peruanas|lima|arequipa|cusco|trujillo|piura|bcrp|sunat|indecopi|mef|mincetur|el peruano)\b/;
const REGION_LATAM = /\b(latinoamerica\w*|latam|america latina|latin america|sudamerica|south america|iberoamerica\w*|centroamerica|alianza del pacifico|caf)\b/;

export function temasDe(textoNormalizado) {
  return Object.entries(TEMAS)
    .filter(([, patrones]) => patrones.some((p) => p.test(textoNormalizado)))
    .map(([tema]) => tema);
}

export function regionDe(textoNormalizado, regionFuente) {
  if (regionFuente === 'PE' || PERU.test(textoNormalizado)) return { region: 'PE', pais: 'PE' };
  for (const [pais, patron] of Object.entries(LATAM)) if (patron.test(textoNormalizado)) return { region: 'LATAM', pais };
  if (regionFuente === 'LATAM' || REGION_LATAM.test(textoNormalizado)) return { region: 'LATAM', pais: null };
  return { region: 'INT', pais: null };
}

// Peso editorial por categoría de fuente (prioridades del PRD: Perú, negocios, IA y regulación primero).
const PESO_CATEGORIA = {
  'peru-oficial': 3,
  'peru-negocios': 2.8,
  'ia-negocios': 2.5,
  regulacion: 2.4,
  'latam-negocios': 2.3,
  empleo: 1.8,
  global: 1.8,
  capital: 1.8,
  multilaterales: 1.8,
  herramientas: 1.6,
  investigacion: 1.5,
  newsletters: 1.5,
  robotica: 1.4,
};

// Categorías generalistas: solo entran notas con algún tema del sistema.
const NUCLEO = new Set(['ia', 'negocios', 'economia', 'startups']);
const GENERALISTAS = new Set(['global', 'peru-negocios', 'latam-negocios', 'multilaterales', 'peru-oficial']);

/** Devuelve la nota clasificada o null si queda fuera del foco editorial (con el motivo). */
export function clasificar(nota, fuente, ahora = Date.now()) {
  const t = normalizar(`${nota.titulo} ${nota.resumen || ''}`);
  if (DEPORTES.test(t)) return { fuera: 'deportes' };
  if (ESPECTACULOS.test(t)) return { fuera: 'espectaculos' };
  if (OFERTA_LABORAL.test(nota.url || '')) return { fuera: 'oferta_laboral' };
  const temas = temasDe(t);
  if (fuente.filtro === 'ia' && !temas.includes('ia')) return { fuera: 'no_es_ia' };
  if (fuente.id === 'elperuano-normas' && !temas.some((x) => x === 'ia' || x === 'tecnologia' || x === 'startups')) return { fuera: 'norma_fuera_de_foco' };
  // Las fuentes generalistas solo aportan notas de los temas centrales del sistema.
  if (GENERALISTAS.has(fuente.category) && !temas.some((x) => NUCLEO.has(x))) return { fuera: 'sin_tema' };
  const { region, pais } = regionDe(t, fuente.region);
  const edadH = nota.publicado ? Math.max(0, (ahora - Date.parse(nota.publicado)) / 3_600_000) : null;
  let puntaje = PESO_CATEGORIA[fuente.category] ?? 1.5;
  puntaje += region === 'PE' ? 1.5 : region === 'LATAM' ? 0.8 : 0;
  const bonoTemas = { ia: 1, negocios: 0.8, regulacion: 0.7, economia: 0.5, startups: 0.5, empleo: 0.4, tecnologia: 0.3 };
  puntaje += Math.min(2.5, temas.reduce((s, x) => s + (bonoTemas[x] ?? 0), 0));
  puntaje += edadH == null ? -1 : Math.max(0, 3 - edadH / 12);
  return { ...nota, temas, region, pais, puntaje: Math.round(puntaje * 100) / 100, edadH };
}
