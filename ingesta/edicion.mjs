// Genera una edición pública de STARK OS a partir de las fuentes aprobadas.
// Uso: node ingesta/edicion.mjs [--slot manual] [--fuentes fuentes/fuentes.json] [--salida ediciones]
import { readFileSync, writeFileSync, mkdirSync, existsSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { leerFuente, completarImagenes } from './leer.mjs';
import { clasificar, OFERTA_LABORAL } from './clasificar.mjs';
import { agrupar, seleccionar } from './agrupar.mjs';
import { resolverLote, esGoogleNews } from './gnews.mjs';
import { enriquecer } from './enriquecer.mjs';
import { enLima, urlCanonica } from './texto.mjs';

export const VERSION_FORMATO = 1;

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
    medio: n.medio,
    fuente: { id: n.fuente.id, nombre: n.fuente.name, categoria: n.fuente.category },
    publicado: n.publicado,
    region: n.region,
    pais: n.pais,
    temas: n.temas,
    puntaje: n.puntaje,
    portada: Boolean(n.portada),
    destacada: Boolean(n.destacada),
    relacionadas: (n.relacionadas || []).map((r) => ({ titulo: r.titulo, url: r.url, medio: r.medio, enlace: r.enlace, idioma: r.idioma })),
  };
}

export async function generarEdicion({ fuentes, slot = 'manual', ahora = new Date(), fetchImpl = fetch, resolver = true }) {
  const t = ahora.getTime();
  const lecturas = await enParalelo(fuentes, 8, async (f) => ({ f, ...(await leerFuente(f, { fetchImpl, ahora: t })) }));
  const salud = [];
  const exclusiones = {};
  const candidatas = [];
  for (const { f, notas, error } of lecturas) {
    let vigentes = 0;
    const propias = [];
    for (const n of notas) {
      const base = {
        ...n,
        idioma: f.lang,
        medio: n.medio || f.name,
        enlace: esGoogleNews(n.url) ? 'google_news' : 'directo',
        fuente: { id: f.id, name: f.name, category: f.category, region: f.region },
      };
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
      propias.push(c);
    }
    propias.sort((a, b) => b.puntaje - a.puntaje);
    candidatas.push(...propias.slice(0, 12));
    salud.push({ id: f.id, nombre: f.name, ok: !error, notas: notas.length, vigentes, error: error ?? null });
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
  const seleccion = seleccionar(agrupar(pozo));
  const imagenes = resolver ? await completarImagenes(seleccion, { fetchImpl }) : { buscadas: 0, halladas: 0 };
  const enriquecimiento = await enriquecer(seleccion, { fetchImpl });
  const lima = enLima(ahora);
  const fallidas = salud.filter((s) => !s.ok);
  return {
    formato: VERSION_FORMATO,
    id: `${lima.fecha}-${lima.hora}`,
    fechaLima: lima.fecha,
    slot,
    generado: ahora.toISOString(),
    fuentes: {
      total: fuentes.length,
      ok: salud.length - fallidas.length,
      fallidas: fallidas.map((s) => ({ id: s.id, nombre: s.nombre, motivo: s.error })),
    },
    enlaces,
    imagenes: { ...imagenes, con: seleccion.filter((a) => a.imagen).length },
    enriquecimiento,
    exclusiones,
    conteo: {
      articulos: seleccion.length,
      destacadas: seleccion.filter((a) => a.destacada).length,
      porRegion: Object.fromEntries(['PE', 'LATAM', 'INT'].map((r) => [r, seleccion.filter((a) => a.region === r).length])),
    },
    articulos: seleccion.map(articuloPublico),
    _salud: salud,
  };
}

async function principal() {
  const archivoFuentes = argumento('fuentes', 'fuentes/fuentes.json');
  const salida = argumento('salida', 'ediciones');
  const slot = argumento('slot', 'manual');
  const { fuentes } = JSON.parse(readFileSync(archivoFuentes, 'utf8'));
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
  const rutaIndice = join(salida, 'indice.json');
  const indice = existsSync(rutaIndice) ? JSON.parse(readFileSync(rutaIndice, 'utf8')) : { ediciones: [] };
  indice.ediciones = [
    { id: publica.id, fechaLima: publica.fechaLima, slot, generado: publica.generado, articulos: publica.articulos.length, ruta: `${anio}/${mes}/${dia}/${publica.id.slice(11)}.json` },
    ...indice.ediciones.filter((e) => e.id !== publica.id),
  ].slice(0, 400);
  writeFileSync(rutaIndice, JSON.stringify(indice, null, 1) + '\n');
  writeFileSync(join(salida, 'salud.json'), JSON.stringify({ generado: publica.generado, fuentes: salud }, null, 1) + '\n');

  const r = publica;
  const lineas = [
    `## Edición ${r.id} (${r.slot})`,
    '',
    `- Fuentes que respondieron: ${r.fuentes.ok} de ${r.fuentes.total}`,
    `- Artículos: ${r.conteo.articulos} · destacadas: ${r.conteo.destacadas} · Perú ${r.conteo.porRegion.PE} · Latinoamérica ${r.conteo.porRegion.LATAM} · Internacional ${r.conteo.porRegion.INT}`,
    `- Enlaces de Google News resueltos al original: ${r.enlaces.resueltas} de ${r.enlaces.intentadas}`,
    `- Notas con imagen del medio: ${r.imagenes.con} de ${r.articulos.length} (destacadas completadas desde la página: ${r.imagenes.halladas} de ${r.imagenes.buscadas})`,
    `- Traducción y resumen: ${r.enriquecimiento.activo ? `${r.enriquecimiento.traducidas} notas con ${r.enriquecimiento.modelo} (${r.enriquecimiento.motivo})` : 'desactivados (falta la clave de Gemini)'}`,
    `- Excluidas: ${Object.entries(r.exclusiones).map(([k, v]) => `${k} ${v}`).join(', ') || 'ninguna'}`,
    '',
    '### Portada',
    ...r.articulos.filter((a) => a.portada).map((a) => `- ${a.titulo} · ${a.medio}`),
    '',
    r.fuentes.fallidas.length ? '### Fuentes sin respuesta' : '',
    ...r.fuentes.fallidas.map((f) => `- ${f.nombre}: ${f.motivo}`),
  ];
  console.log(lineas.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lineas.join('\n') + '\n');
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `id=${r.id}\narticulos=${r.articulos.length}\nfallidas=${r.fuentes.fallidas.length}\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await principal();
}
