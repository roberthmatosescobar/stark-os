// Inteligencia para CAENE (0.6): notas públicas por área y oportunidades.
// Solo usa contenido público de las fuentes aprobadas. Nada interno de CAENE pasa por aquí.
import { normalizar, urlCanonica } from './texto.mjs';
import { agrupar } from './agrupar.mjs';
import { resolverLote } from './gnews.mjs';
import { temasDe, regionDe, OFERTA_LABORAL } from './clasificar.mjs';

export const AREAS = ['legal', 'administrativo', 'financiero', 'tecnologico'];

const PATRONES = {
  legal:
    /\b(ley|leyes|decreto (legislativo|supremo|de urgencia)|reglamento|resolucion (de superintendencia|ministerial|directoral)|proyecto de ley|congreso aprueba|normativa|norma legal|regulacion\w*|indecopi|sunafil|sunarp|sunedu|datos personales|proteccion de datos|propiedad intelectual|derechos? de autor|marcas?|patentes?|proteccion al consumidor|libro de reclamaciones|contratos?|compliance|cumplimiento normativo|sancion\w*|multas?|tribunal constitucional|poder judicial|ai act|ley de (ia|inteligencia artificial)|laboral|trabajadores)\b/,
  administrativo:
    /\b(gestion|management|liderazgo|lideres|recursos humanos|talento|capacitacion|formacion ejecutiva|educacion ejecutiva|productividad|procesos|operaciones|cultura organizacional|teletrabajo|trabajo remoto|planillas?|clima laboral|estrategia empresarial|gerencia|gerentes?|directorio|gobierno corporativo|formalizacion|mypes?|pymes?|emprendimiento|emprendedor\w*|universidad\w*|eventos?|ferias?|alianzas? estrategicas?|reclutamiento|habilidades|empleabilidad)\b/,
  financiero:
    /\b(tributar\w*|impuestos?|igv|impuesto a la renta|sunat|detracciones|percepciones|uit|tipo de cambio|dolar|tasa de (interes|referencia)|bcrp|sbs|smv|creditos?|financiamiento|prestamos?|banca|bancos?|fintech|inversion\w*|presupuesto|costos?|rentabilidad|flujo de caja|bolsa de valores|bonos?|cofide|inflacion|pbi|recaudacion|utilidades|ingresos|ventas|morosidad|factoring|capital|exportacion\w*|importacion\w*|comercio exterior|aranceles?)\b/,
  tecnologico:
    /\b(inteligencia artificial|ia generativa|ia|chatgpt|claude|gemini|copilot|agentes?|software|ciberseguridad|nube|cloud|transformacion digital|gobierno digital|automatizacion|datos|analitica|firma digital|facturacion electronica|plataformas? digitales?|digitalizacion|tecnologia\w*|startups?|innovacion)\b/,
};

const OPORTUNIDAD =
  /\b(convocatorias?|concursos?|fondos? (concursables?|no reembolsables?)|becas?|postula\w*|inscripciones? abiertas?|premios?|licitacion\w*|call for (papers|proposals|applications)|grants?|cofinancia\w*|proinnovate|concytec|prociencia|startup peru|aceleradoras?|capital semilla|hackathon\w*|programas? de (aceleracion|incubacion)|financiamiento no reembolsable)\b/;

// Normas de El Peruano: solo las que pueden tocar a una empresa educativa y de eventos.
const NORMA_EMPRESARIAL =
  /\b(trabaj\w*|laboral|sunafil|tributar\w*|sunat|impuesto\w*|igv|renta|empresas?|mypes?|consumidor\w*|indecopi|datos personales|educacion superior|universidad\w*|sunedu|propiedad intelectual|digital\w*|inteligencia artificial|firma|facturacion|comercio|exportacion\w*|sociedades|sunarp|registros publicos|cooperativ\w*|teletrabajo|remuneracion\w*|uit)\b/;
const NORMA_RUTINA =
  /\b(designan|designacion|encargan|encargatura|aceptan renuncia|dan por concluid\w*|autorizan viaje|ordenanza|municipalidad|gobierno regional|nombran|nombramiento|delegan facultades|rectifican|fe de erratas|conforman comision)\b/;

const DEPORTES_O_FARANDULA = /\b(futbol|liga 1|goles?|tenis|nba|horoscopo|farandula|reality|telenovela|chismes?|famosos?|peliculas?|estreno)\b/;

/** Áreas de CAENE a las que toca una nota (texto ya normalizado). */
export function areasDe(t) {
  return AREAS.filter((a) => PATRONES[a].test(t));
}

export function esOportunidad(t) {
  return OPORTUNIDAD.test(t);
}

/** Evalúa una nota para el módulo CAENE. Devuelve la nota con áreas y puntaje, o null. */
export function paraCaene(nota, fuente, ahora = Date.now()) {
  const t = normalizar(`${nota.titulo} ${nota.resumen || ''}`);
  if (DEPORTES_O_FARANDULA.test(t) || OFERTA_LABORAL.test(nota.url || '')) return null;
  const edadH = nota.publicado ? Math.max(0, (ahora - Date.parse(nota.publicado)) / 3_600_000) : null;
  if (edadH == null || edadH > 168) return null;
  if (fuente.id === 'elperuano-normas' && (!NORMA_EMPRESARIAL.test(t) || NORMA_RUTINA.test(t))) return null;
  const temas = temasDe(t);
  if (fuente.filtro === 'ia' && !temas.includes('ia')) return null;
  const { region, pais } = regionDe(t, fuente.region);
  let areas = areasDe(t);
  // Fuera de Perú solo interesa lo tecnológico (IA aplicada a negocios) y las oportunidades abiertas.
  if (region === 'LATAM') areas = areas.filter((a) => a !== 'legal');
  if (region === 'INT') areas = temas.includes('ia') && temas.includes('negocios') ? ['tecnologico'] : [];
  const oportunidad = esOportunidad(t);
  if (!areas.length && !oportunidad) return null;
  let puntaje = region === 'PE' ? 3 : region === 'LATAM' ? 1.5 : 1;
  if (fuente.category === 'peru-oficial' || fuente.category === 'regulacion') puntaje += 1;
  puntaje += Math.min(1.5, areas.length * 0.5) + (oportunidad ? 1 : 0);
  puntaje += Math.max(0, 3 - edadH / 24);
  return {
    ...nota,
    temas,
    region,
    pais,
    areas,
    oportunidad,
    puntaje: Math.round(puntaje * 100) / 100,
    edadH,
  };
}

/**
 * Arma la sección CAENE de la edición: hasta `porArea` notas por área y `oportunidades` convocatorias.
 * Devuelve { indice, articulos } donde articulos son las notas elegidas (con su id) y el índice lista ids.
 */
export async function armarCaene(pozo, { porArea = 10, oportunidades = 8, porFuente = 3, fetchImpl = fetch, resolver = true, yaResueltas = new Map() } = {}) {
  const inicial = [...pozo].sort((a, b) => b.puntaje - a.puntaje).slice(0, 90);
  // Los enlaces de Google News que la edición ya resolvió no se vuelven a pedir.
  for (const n of inicial) {
    const original = yaResueltas.get(n.url);
    if (original)
      Object.assign(n, {
        urlGoogleNews: n.url,
        url: original,
        enlace: 'resuelto',
      });
  }
  const enlaces = resolver ? await resolverLote(inicial, { fetchImpl }) : { intentadas: 0, resueltas: 0 };
  for (const n of inicial) n.url = urlCanonica(n.url) ?? n.url;
  const eventos = agrupar(inicial.filter((n) => !OFERTA_LABORAL.test(n.url)));
  const indice = {
    ...Object.fromEntries(AREAS.map((a) => [a, []])),
    oportunidades: [],
  };
  const elegidas = new Map();
  const usoFuente = new Map();
  const tomar = (lista, n) => {
    lista.push(n.id);
    elegidas.set(n.id, n);
  };
  for (const n of eventos.sort((a, b) => b.puntaje - a.puntaje)) {
    const usadas = usoFuente.get(n.fuente.id) ?? 0;
    if (usadas >= porFuente * 2) continue;
    let tomo = false;
    if (n.oportunidad && indice.oportunidades.length < oportunidades) {
      tomar(indice.oportunidades, n);
      tomo = true;
    }
    for (const a of n.areas) {
      const lista = indice[a];
      const deEstaFuente = lista.filter((id) => elegidas.get(id)?.fuente.id === n.fuente.id).length;
      if (lista.length < porArea && deEstaFuente < porFuente) {
        tomar(lista, n);
        tomo = true;
      }
    }
    if (tomo) usoFuente.set(n.fuente.id, usadas + 1);
  }
  return { indice, articulos: [...elegidas.values()], enlaces };
}

// ---------- Novedades normativas sobre IA en Perú ----------
// Detecta posibles normas nuevas (o proyectos) sobre IA para revisarlas y, si se confirman en la fuente
// oficial, sumarlas al diagrama de fases (src/data/normativa-ia.json). Las ya conocidas se ignoran.
const TEMA_IA = /\b(inteligencia artificial|ia)\b/;
const TIPO_NORMA = /\b(ley|leyes|decreto (supremo|legislativo|de urgencia)|resolucion (ministerial|de secretaria|suprema|directoral|jefatural)|directiva|lineamientos?|reglamento|proyecto de ley|dictamen|ordenanza|norma tecnica|guia)\b/;
const ACCION = /\b(aprueba\w*|publica\w*|promulga\w*|oficializa\w*|establece\w*|modifica\w*|dictamen|presenta\w*|proponen?|propuesta)\b/;
const FUENTES_NORMATIVAS = new Set(['elperuano-normas', 'elperuano-ia', 'gobpe-ia', 'sgtd-pcm', 'gobpe-economia', 'indecopi']);

export function conocidasDe(datos) {
  const numeros = new Set();
  for (const f of datos?.fases ?? []) for (const it of f.items ?? []) for (const m of String(it.norma).matchAll(/\d[\d-]*\d(?:\/\d{4})?/g)) numeros.add(m[0]);
  return numeros;
}

export function esNovedadNormativa(nota, fuente, conocidas = new Set()) {
  if (fuente.region !== 'PE' && !FUENTES_NORMATIVAS.has(fuente.id)) return false;
  const t = normalizar(`${nota.titulo} ${nota.resumen || ''}`);
  if (!TEMA_IA.test(t) || !TIPO_NORMA.test(t)) return false;
  if (!FUENTES_NORMATIVAS.has(fuente.id) && !ACCION.test(t)) return false;
  const numeros = [...`${nota.titulo} ${nota.resumen || ''}`.matchAll(/\d[\d-]*\d(?:\/\d{4})?/g)].map((m) => m[0]).filter((n) => n.length >= 4);
  // Si solo menciona normas ya registradas, no es novedad.
  if (numeros.length && numeros.every((n) => [...conocidas].some((k) => k.includes(n) || n.includes(k)))) return false;
  return true;
}
