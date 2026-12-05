// Deduplicación (misma URL o misma noticia en varios medios) y selección editorial con diversidad.
import { fichas, parecido, idDeUrl } from './texto.mjs';
import { esGoogleNews } from './gnews.mjs';

const UMBRAL = 0.5;
const VENTANA_MS = 72 * 3_600_000;

export function agrupar(notas) {
  const ordenadas = [...notas].sort((a, b) => b.puntaje - a.puntaje);
  const porUrl = new Map();
  const eventos = [];
  for (const nota of ordenadas) {
    if (porUrl.has(nota.url)) continue;
    porUrl.set(nota.url, true);
    const f = fichas(nota.titulo);
    const t = nota.publicado ? Date.parse(nota.publicado) : null;
    const evento = eventos.find(
      (e) => parecido(f, e.fichas) >= UMBRAL && (t == null || e.t == null || Math.abs(t - e.t) < VENTANA_MS),
    );
    if (evento) evento.miembros.push(nota);
    else eventos.push({ fichas: f, t, miembros: [nota] });
  }
  return eventos.map(({ miembros }) => {
    // Representante: la de mayor puntaje, pero se prefiere un enlace directo a uno de Google News sin resolver.
    let rep = miembros[0];
    if (esGoogleNews(rep.url)) rep = miembros.find((m) => !esGoogleNews(m.url)) ?? rep;
    const resto = miembros.filter((m) => m !== rep);
    const fuentesDistintas = new Set(miembros.map((m) => m.medio || m.fuente.id)).size;
    const puntaje = Math.round((miembros[0].puntaje + Math.min(2, 0.6 * (fuentesDistintas - 1))) * 100) / 100;
    return { ...rep, id: idDeUrl(rep.url), puntaje, relacionadas: resto.slice(0, 5) };
  });
}

/** Elige las notas de la edición, las destacadas y la portada, con topes por fuente y categoría. */
// Cupos por región para que Perú no tape lo internacional (y al revés). Lo que una región no use lo toman las demás.
const CUPO_EDICION = { PE: 60, LATAM: 45, INT: 45 };
const CUPO_DESTACADAS = { PE: 12, LATAM: 8, INT: 10 };

export function seleccionar(eventos, { total = 150, destacadas = 30, porFuente = 8, destacadasPorFuente = 2, destacadasPorCategoria = 7, horasDestacadas = 72 } = {}) {
  const orden = [...eventos].sort((a, b) => b.puntaje - a.puntaje);
  const cuenta = new Map();
  const porRegion = new Map();
  const edicion = [];
  const sobrantes = [];
  for (const e of orden) {
    const n = cuenta.get(e.fuente.id) ?? 0;
    if (n >= porFuente) continue;
    const r = porRegion.get(e.region) ?? 0;
    if (r >= (CUPO_EDICION[e.region] ?? total)) {
      sobrantes.push(e);
      continue;
    }
    cuenta.set(e.fuente.id, n + 1);
    porRegion.set(e.region, r + 1);
    edicion.push(e);
    if (edicion.length >= total) break;
  }
  for (const e of sobrantes) {
    if (edicion.length >= total) break;
    const n = cuenta.get(e.fuente.id) ?? 0;
    if (n >= porFuente) continue;
    cuenta.set(e.fuente.id, n + 1);
    edicion.push(e);
  }
  edicion.sort((a, b) => b.puntaje - a.puntaje);
  const porF = new Map();
  const porC = new Map();
  const porR = new Map();
  const elegidas = [];
  const intentar = (e, conCupoRegional) => {
    if (elegidas.length >= destacadas || elegidas.includes(e)) return;
    if (e.edadH == null || e.edadH > horasDestacadas) return;
    // Inicio es solo inteligencia artificial: el resto vive en Radar y en las áreas de CAENE.
    if (!e.temas?.includes('ia')) return;
    const f = porF.get(e.fuente.id) ?? 0;
    const c = porC.get(e.fuente.category) ?? 0;
    const r = porR.get(e.region) ?? 0;
    if (f >= destacadasPorFuente || c >= destacadasPorCategoria) return;
    if (conCupoRegional && r >= (CUPO_DESTACADAS[e.region] ?? destacadas)) return;
    porF.set(e.fuente.id, f + 1);
    porC.set(e.fuente.category, c + 1);
    porR.set(e.region, r + 1);
    elegidas.push(e);
  };
  for (const e of edicion) intentar(e, true);
  for (const e of edicion) intentar(e, false);
  elegidas.sort((a, b) => b.puntaje - a.puntaje);
  // Portada: tres notas de categorías distintas y, si se puede, de regiones distintas.
  const portada = [];
  for (const distintaRegion of [true, false]) {
    for (const e of elegidas) {
      if (portada.length >= 3 || portada.includes(e)) continue;
      if (portada.some((p) => p.fuente.category === e.fuente.category)) continue;
      if (distintaRegion && portada.some((p) => p.region === e.region)) continue;
      portada.push(e);
    }
  }
  const idsDestacadas = new Set(elegidas.map((e) => e.id));
  const idsPortada = new Set(portada.map((e) => e.id));
  const ordenPortada = portada.map((e) => e.id);
  // Orden final: portada, luego destacadas, luego el resto por puntaje.
  const rango = (e) => (idsPortada.has(e.id) ? 0 : idsDestacadas.has(e.id) ? 1 : 2);
  return edicion
    .map((e) => ({ ...e, destacada: idsDestacadas.has(e.id), portada: idsPortada.has(e.id) }))
    .sort((a, b) => rango(a) - rango(b) || (rango(a) === 0 ? ordenPortada.indexOf(a.id) - ordenPortada.indexOf(b.id) : b.puntaje - a.puntaje));
}
