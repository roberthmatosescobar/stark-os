// Genera una edición pública de STARK OS a partir de las fuentes aprobadas.
// Uso: node ingesta/edicion.mjs [--slot manual] [--fuentes fuentes/fuentes.json] [--salida ediciones]
import { paraCaene, armarCaene, esNovedadNormativa, conocidasDe } from './caene.mjs';
import { candidatoCaso, armarCasos } from './casos.mjs';
import { readFileSync, writeFileSync, mkdirSync, existsSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { leerFuente } from './leer.mjs';
import { leerArticulos } from './articulo.mjs';
import { clasificar, OFERTA_LABORAL } from './clasificar.mjs';
import { agrupar, seleccionar } from './agrupar.mjs';
import { resolverLote, esGoogleNews } from './gnews.mjs';
import { enriquecer, traducirPendientes, enEspanolReal } from './enriquecer.mjs';
import { pareceEspanol } from './idioma.mjs';
import { enLima, urlCanonica, host } from './texto.mjs';

// Medios que bloquean la descarga de imágenes desde Cloudflare Workers (comprobado el 4 de diciembre de 2026).
export const HOSTS_SIN_IMAGEN = ['infobae.com'];

export const VERSION_FORMATO = 1;

// Las seis ediciones del día (hora de Lima) y su enfoque editorial.
export const SLOTS = [
  {
    codigo: '0500',
    minutos: 5 * 60,
    nombre: 'Panorama ejecutivo',
    enfoque: { temas: { negocios: 0.6, economia: 0.6, ia: 0.3 } },
  },
  {
    codigo: '0830',
    minutos: 8 * 60 + 30,
    nombre: 'Inteligencia empresarial',
    enfoque: { temas: { negocios: 1, startups: 0.8, economia: 0.4 } },
  },
  {
    codigo: '1200',
    minutos: 12 * 60,
    nombre: 'Radar tecnológico',
    enfoque: { temas: { ia: 1, tecnologia: 0.8, startups: 0.3 } },
  },
  {
    codigo: '1530',
    minutos: 15 * 60 + 30,
    nombre: 'Inteligencia CAENE',
    enfoque: {
      temas: { negocios: 0.7, empleo: 0.8, regulacion: 0.5 },
      regiones: { PE: 0.8 },
    },
  },
  {
    codigo: '1900',
    minutos: 19 * 60,
    nombre: 'Panorama mundial',
    enfoque: { regiones: { INT: 1, LATAM: 0.6 } },
  },
  {
    codigo: '2330',
    minutos: 23 * 60 + 30,
    nombre: 'Cierre y aprendizaje',
    enfoque: { temas: { ia: 0.4, negocios: 0.4 } },
    horasDestacadas: 24,
  },
];

/** «auto»: la edición cuya hora objetivo está entre 40 minutos después y 3 horas antes de ahora (hora de Lima). */
export function resolverSlot(valor, ahora = new Date()) {
  const directo = SLOTS.find((s) => s.codigo === String(valor).replace(':', ''));
  if (directo) return directo;
  if (valor !== 'auto') return null;
  const { hora } = enLima(ahora);
  const min = Number(hora.slice(0, 2)) * 60 + Number(hora.slice(2));
  // Después de medianoche, la de las 23:30 que salió tarde sigue siendo del día anterior.
  const ajustado = min < 3 * 60 ? min + 24 * 60 : min;
  const candidatas = SLOTS.filter((s) => ajustado >= s.minutos - 40 && ajustado <= s.minutos + 180);
  return candidatas.at(-1) ?? SLOTS.find((s) => min >= s.minutos - 40 && min <= s.minutos + 180) ?? null;
}

/** Fecha de Lima a la que pertenece la edición (la de las 23:30 publicada de madrugada es del día anterior). */
export function fechaDeEdicion(turno, ahora = new Date()) {
  const { fecha, hora } = enLima(ahora);
  if (turno?.codigo === '2330' && Number(hora.slice(0, 2)) < 3) return enLima(new Date(ahora.getTime() - 86_400_000)).fecha;
  return fecha;
}

/** Suma el enfoque de la edición al puntaje (no saca a nadie: solo reordena). */
export function aplicarEnfoque(nota, enfoque) {
  if (!enfoque) return nota;
  let extra = 0;
  for (const t of nota.temas) extra += enfoque.temas?.[t] ?? 0;
  extra += enfoque.regiones?.[nota.region] ?? 0;
  return {
    ...nota,
    puntaje: Math.round((nota.puntaje + Math.min(1.5, extra)) * 100) / 100,
  };
}

function argumento(nombre, porDefecto) {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : porDefecto;
}

async function enParalelo(lista, n, fn) {
  const salida = new Array(lista.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < lista.length) {
        const k = i++;
        salida[k] = await fn(lista[k]);
      }
    }),
  );
  return salida;
}

/** Serializador público explícito: solo estos campos salen al repositorio y a la app. */
export function articuloPublico(n) {
  return {
    id: n.id,
    titulo: n.titulo,
    tituloOriginal: n.tituloOriginal ?? null,
    resumen: n.resumen || null,
    resumenGenerado: Boolean(n.resumenGenerado),
    idioma: n.idioma,
    traducida: Boolean(n.traducida),
    url: n.url,
    enlace: n.enlace,
    imagen: n.imagen ?? null,
    // Reverso de la tarjeta (solo destacadas con Gemini). El texto del medio nunca se publica.
    profundo: n.profundo ?? null,
    medio: n.medio,
    fuente: {
      id: n.fuente.id,
      nombre: n.fuente.name,
      categoria: n.fuente.category,
    },
    publicado: n.publicado,
    region: n.region,
    pais: n.pais,
    temas: n.temas,
    puntaje: n.puntaje,
    portada: Boolean(n.portada),
    destacada: Boolean(n.destacada),
    areas: n.areas ?? [],
    relacionadas: (n.relacionadas || []).map((r) => ({
      titulo: r.titulo,
      url: r.url,
      medio: r.medio,
      enlace: r.enlace,
      idioma: r.idioma,
    })),
  };
}

export async function generarEdicion({ fuentes, slot = 'manual', ahora = new Date(), fetchImpl = fetch, resolver = true }) {
  const turno = resolverSlot(slot, ahora);
  const t = ahora.getTime();
  const lecturas = await enParalelo(fuentes, 8, async (f) => ({
    f,
    ...(await leerFuente(f, { fetchImpl, ahora: t })),
  }));
  const salud = [];
  const exclusiones = {};
  const candidatas = [];
  const pozoCaene = [];
  const pozoCasos = [];
  const normativa = new Map();
  let conocidas = new Set();
  try {
    conocidas = conocidasDe(JSON.parse(readFileSync(new URL('../src/data/normativa-ia.json', import.meta.url), 'utf8')));
  } catch {
    /* sin diagrama: todo lo detectado cuenta como novedad */
  }
  for (const { f, notas, error } of lecturas) {
    let vigentes = 0;
    const propias = [];
    const propiasCaene = [];
    for (const n of notas) {
      const base = {
        ...n,
        idioma: f.lang,
        medio: n.medio || f.name,
        enlace: esGoogleNews(n.url) ? 'google_news' : 'directo',
        fuente: {
          id: f.id,
          name: f.name,
          category: f.category,
          region: f.region,
        },
      };
      if (n.publicado && t - Date.parse(n.publicado) < 14 * 86_400_000 && esNovedadNormativa(base, f, conocidas) && normativa.size < 30) {
        normativa.set(n.url, { titulo: n.titulo, url: n.url, medio: base.medio, publicado: n.publicado, fuente: f.id });
      }
      const caso = candidatoCaso(base, f.region, t);
      if (caso) pozoCasos.push(caso);
      const k = paraCaene(base, f, t);
      if (k) propiasCaene.push(k);
      const c = clasificar(base, f, t);
      if (c.fuera) {
        exclusiones[c.fuera] = (exclusiones[c.fuera] ?? 0) + 1;
        continue;
      }
      if (c.edadH != null && c.edadH > 168) {
        exclusiones.antigua = (exclusiones.antigua ?? 0) + 1;
        continue;
      }
      vigentes++;
      propias.push(aplicarEnfoque(c, turno?.enfoque));
    }
    propias.sort((a, b) => b.puntaje - a.puntaje);
    candidatas.push(...propias.slice(0, 12));
    pozoCaene.push(...propiasCaene.sort((a, b) => b.puntaje - a.puntaje).slice(0, 15));
    salud.push({
      id: f.id,
      nombre: f.name,
      ok: !error,
      notas: notas.length,
      vigentes,
      error: error ?? null,
    });
  }
  const pozoInicial = candidatas.sort((a, b) => b.puntaje - a.puntaje).slice(0, 260);
  const enlaces = resolver ? await resolverLote(pozoInicial, { fetchImpl }) : { intentadas: 0, resueltas: 0 };
  const pozo = [];
  for (const n of pozoInicial) {
    n.url = urlCanonica(n.url) ?? n.url;
    // Con el enlace original ya resuelto se descartan las ofertas de empleo que llegan por Google News.
    if (OFERTA_LABORAL.test(n.url)) exclusiones.oferta_laboral = (exclusiones.oferta_laboral ?? 0) + 1;
    else pozo.push(n);
  }
  const seleccion = seleccionar(agrupar(pozo), {
    horasDestacadas: turno?.horasDestacadas ?? 72,
  });
  const lectura = resolver ? await leerArticulos(seleccion, { fetchImpl }) : { objetivo: 0, leidos: 0, completos: 0, imagenes: 0 };
  // Medios cuyas imágenes no se pueden servir desde Cloudflare: se descartan para no dejar huecos.
  for (const n of seleccion) if (n.imagen && HOSTS_SIN_IMAGEN.some((h) => host(n.imagen).endsWith(h))) n.imagen = null;
  // La primera nota de la portada se muestra en grande: si puede, que sea una con imagen.
  const portada = seleccion.filter((n) => n.portada);
  const conImagen = portada.findIndex((n) => n.imagen);
  if (conImagen > 0) {
    const [elegida] = seleccion.splice(seleccion.indexOf(portada[conImagen]), 1);
    seleccion.splice(seleccion.indexOf(portada[0]), 0, elegida);
  }
  const enriquecimiento = await enriquecer(seleccion, { fetchImpl });
  // Sección CAENE: reutiliza la versión de la edición cuando la nota ya está en ella (con su reverso e imagen).
  const yaResueltas = new Map(pozoInicial.filter((n) => n.urlGoogleNews).map((n) => [n.urlGoogleNews, n.url]));
  const caene = await armarCaene(pozoCaene, {
    fetchImpl,
    resolver,
    yaResueltas,
  });
  const porId = new Map(seleccion.map((n) => [n.id, n]));
  for (const n of caene.articulos) {
    const enEdicion = porId.get(n.id);
    if (enEdicion) enEdicion.areas = n.areas;
  }
  const caeneExtra = caene.articulos.filter((n) => !porId.has(n.id));
  for (const n of caeneExtra) if (n.imagen && HOSTS_SIN_IMAGEN.some((h) => host(n.imagen).endsWith(h))) n.imagen = null;
  // Todo lo que ve el propietario va en español: se traduce lo pendiente y lo que no se pudo traducir no se publica.
  const traduccion = await traducirPendientes([...seleccion, ...caeneExtra], { fetchImpl });
  // Un resumen que no quedó en español se quita; si el titular no lo está, la nota no se publica.
  for (const n of [...seleccion, ...caeneExtra]) if (n.resumen && !pareceEspanol(n.resumen) && pareceEspanol(n.titulo)) n.resumen = null;
  const enEspanol = (n) => enEspanolReal(n);
  const sinTraducir = [...seleccion, ...caeneExtra].filter((n) => !enEspanol(n)).length;
  for (let i = seleccion.length - 1; i >= 0; i--) if (!enEspanol(seleccion[i])) seleccion.splice(i, 1);
  for (let i = caeneExtra.length - 1; i >= 0; i--) if (!enEspanol(caeneExtra[i])) caeneExtra.splice(i, 1);
  const publicables = new Set([...seleccion, ...caeneExtra].map((n) => n.id));
  for (const k of Object.keys(caene.indice)) caene.indice[k] = caene.indice[k].filter((id) => publicables.has(id));
  // Si se cayó alguna nota de la portada, la completan las destacadas siguientes.
  for (const n of seleccion) {
    if (seleccion.filter((x) => x.portada).length >= 3) break;
    if (n.destacada && !n.portada) n.portada = true;
  }
  // Radar de casos: primero las notas ya publicadas (traducidas y con enlace resuelto), luego las del resto de fuentes.
  const publicadas = [...seleccion, ...caeneExtra].map((n) => candidatoCaso(n, n.fuente?.region, t)).filter(Boolean);
  const casos = await armarCasos([...publicadas, ...pozoCasos], { fetchImpl, resolver });
  const lima = enLima(ahora);
  const fallidas = salud.filter((s) => !s.ok);
  return {
    formato: VERSION_FORMATO,
    id: `${turno ? fechaDeEdicion(turno, ahora) : lima.fecha}-${turno ? turno.codigo : lima.hora}`,
    fechaLima: turno ? fechaDeEdicion(turno, ahora) : lima.fecha,
    slot: turno ? turno.codigo : 'manual',
    nombre: turno ? turno.nombre : 'Edición extraordinaria',
    generado: ahora.toISOString(),
    fuentes: {
      total: fuentes.length,
      ok: salud.length - fallidas.length,
      fallidas: fallidas.map((s) => ({
        id: s.id,
        nombre: s.nombre,
        motivo: s.error,
      })),
    },
    enlaces,
    imagenes: {
      con: seleccion.filter((a) => a.imagen).length,
      desdePagina: lectura.imagenes,
    },
    lectura: {
      destacadas: lectura.objetivo,
      leidas: lectura.leidos,
      completas: lectura.completos,
    },
    radarCasos: { candidatas: pozoCasos.length + publicadas.length, publicados: casos.casos.length, confirmacion: casos.confirmacion },
    enriquecimiento: { ...enriquecimiento, traducidas: (enriquecimiento.traducidas ?? 0) + traduccion.traducidas, sinTraducirOcultas: sinTraducir },
    exclusiones,
    conteo: {
      articulos: seleccion.length,
      destacadas: seleccion.filter((a) => a.destacada).length,
      porRegion: Object.fromEntries(['PE', 'LATAM', 'INT'].map((r) => [r, seleccion.filter((a) => a.region === r).length])),
    },
    articulos: seleccion.map(articuloPublico),
    caene: {
      indice: caene.indice,
      enlaces: caene.enlaces,
      articulos: caeneExtra.map(articuloPublico),
      // Posibles normas nuevas sobre IA (titular original del medio, solo para revisión).
      normativa: [...normativa.values()].filter((x) => pareceEspanol(x.titulo)).slice(0, 15),
    },
    casos: casos.casos,
    _salud: salud,
  };
}

async function principal() {
  const archivoFuentes = argumento('fuentes', 'fuentes/fuentes.json');
  const salida = argumento('salida', 'ediciones');
  const slot = argumento('slot', 'manual');
  const { fuentes } = JSON.parse(readFileSync(archivoFuentes, 'utf8'));
  const rutaIndice = join(salida, 'indice.json');
  const indice = existsSync(rutaIndice) ? JSON.parse(readFileSync(rutaIndice, 'utf8')) : { ediciones: [] };
  const turno = resolverSlot(slot);
  if (slot === 'auto' && !turno) {
    console.log('Fuera del horario de las seis ediciones: no se genera nada.');
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'omitida=1\n');
    return;
  }
  if (turno) {
    const id = `${fechaDeEdicion(turno)}-${turno.codigo}`;
    // Unicidad por edición: el reloj de Cloudflare y el de respaldo de GitHub pueden coincidir.
    if (indice.ediciones.some((e) => e.id === id)) {
      console.log(`La edición ${id} (${turno.nombre}) ya está publicada: no se repite.`);
      if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'omitida=1\n');
      return;
    }
  }
  const edicion = await generarEdicion({ fuentes, slot });
  const { _salud: salud, ...publica } = edicion;
  if (publica.articulos.length < 10) {
    console.error(`Edición rechazada: solo ${publica.articulos.length} artículos. Se conserva la edición anterior.`);
    process.exitCode = 2;
    return;
  }
  const [anio, mes, dia] = publica.fechaLima.split('-');
  const carpeta = join(salida, anio, mes, dia);
  mkdirSync(carpeta, { recursive: true });
  const texto = JSON.stringify(publica) + '\n';
  writeFileSync(join(carpeta, `${publica.id.slice(11)}.json`), texto);
  writeFileSync(join(salida, 'ultima.json'), texto);
  indice.ediciones = [
    {
      id: publica.id,
      fechaLima: publica.fechaLima,
      slot: publica.slot,
      nombre: publica.nombre,
      generado: publica.generado,
      articulos: publica.articulos.length,
      ruta: `${anio}/${mes}/${dia}/${publica.id.slice(11)}.json`,
    },
    ...indice.ediciones.filter((e) => e.id !== publica.id),
  ].slice(0, 400);
  writeFileSync(rutaIndice, JSON.stringify(indice, null, 1) + '\n');
  writeFileSync(join(salida, 'salud.json'), JSON.stringify({ generado: publica.generado, fuentes: salud }, null, 1) + '\n');

  const r = publica;
  const lineas = [
    `## ${r.nombre} · ${r.id}`,
    '',
    `- Fuentes que respondieron: ${r.fuentes.ok} de ${r.fuentes.total}`,
    `- Artículos: ${r.conteo.articulos} · destacadas: ${r.conteo.destacadas} · Perú ${r.conteo.porRegion.PE} · Latinoamérica ${r.conteo.porRegion.LATAM} · Internacional ${r.conteo.porRegion.INT}`,
    `- Enlaces de Google News resueltos al original: ${r.enlaces.resueltas} de ${r.enlaces.intentadas}`,
    `- Notas con imagen del medio: ${r.imagenes.con} de ${r.articulos.length} (${r.imagenes.desdePagina} tomadas de la página de la nota)`,
    `- Artículos leídos para el reverso: ${r.lectura.leidas} de ${r.lectura.destacadas} (completos: ${r.lectura.completas})`,
    `- Traducción y reverso: ${r.enriquecimiento.activo ? `${r.enriquecimiento.traducidas} notas traducidas, ${r.enriquecimiento.reversos} reversos completos, ${r.enriquecimiento.datosDescartados} datos descartados por no verificarse (${r.enriquecimiento.modelo}, ${r.enriquecimiento.motivo})` : 'desactivados (falta la clave de Gemini)'}`,
    `- Radar de casos: ${r.radarCasos.publicados} casos con cifra verificada (de ${r.radarCasos.candidatas} candidatas; confirmación: ${r.radarCasos.confirmacion})`,
    `- Excluidas: ${
      Object.entries(r.exclusiones)
        .map(([k, v]) => `${k} ${v}`)
        .join(', ') || 'ninguna'
    }`,
    '',
    '### Portada',
    ...r.articulos.filter((a) => a.portada).map((a) => `- ${a.titulo} · ${a.medio}`),
    '',
    r.fuentes.fallidas.length ? '### Fuentes sin respuesta' : '',
    ...r.fuentes.fallidas.map((f) => `- ${f.nombre}: ${f.motivo}`),
  ];
  console.log(lineas.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lineas.join('\n') + '\n');
  if (process.env.GITHUB_OUTPUT) {
    const portada = r.articulos.find((a) => a.portada);
    const aviso = r.articulos
      .filter((a) => a.portada)
      .map((a) => `• ${a.titulo}`)
      .join('\n')
      .replace(/[\r]/g, '')
      .slice(0, 900);
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `id=${r.id}\nnombre=${r.nombre}\narticulos=${r.articulos.length}\nfallidas=${r.fuentes.fallidas.length}\nomitida=0\nportada=${(portada?.titulo ?? '').replace(/\n/g, ' ')}\naviso<<FIN_AVISO\n${aviso}\nFIN_AVISO\n`,
    );
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await principal();
}
