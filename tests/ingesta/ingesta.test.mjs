import { describe, it, expect } from 'vitest';
import { areasDe, esOportunidad, paraCaene, armarCaene } from '../../ingesta/caene.mjs';
import { limpiar, normalizar, urlCanonica, fichas, parecido, enLima, fechaValida } from '../../ingesta/texto.mjs';
import { imagenSegura, parsearFeed, parsearSitemap, reglasRobots, permitido, enlacesDeIndice, metadatosDeNota } from '../../ingesta/leer.mjs';
import { decodificarAntiguo, leerRespuestaBatch, extraerFirma } from '../../ingesta/gnews.mjs';
import { clasificar, regionDe, temasDe } from '../../ingesta/clasificar.mjs';
import { agrupar, seleccionar } from '../../ingesta/agrupar.mjs';
import { validarRespuesta, traducirPendientes, validarTraduccion, enriquecer, numeros, datoVerificado } from '../../ingesta/enriquecer.mjs';
import { extraerTexto } from '../../ingesta/articulo.mjs';
import { generarEdicion, articuloPublico, resolverSlot, fechaDeEdicion, aplicarEnfoque } from '../../ingesta/edicion.mjs';

const AHORA = Date.parse('2026-12-04T20:00:00Z');
const hace = (h) => new Date(AHORA - h * 3_600_000).toISOString();

describe('texto', () => {
  it('limpia HTML, entidades y corta sin partir palabras', () => {
    expect(limpiar('<p>Hola &amp; <b>adiós</b>&nbsp;mundo</p><script>alert(1)</script>')).toBe('Hola & adiós mundo');
    expect(limpiar('uno dos tres cuatro cinco seis', 15)).toBe('uno dos tres…');
  });
  it('canoniza URL y quita parámetros de rastreo', () => {
    expect(urlCanonica('https://WWW.Ejemplo.pe/nota/?utm_source=x&id=3#arriba')).toBe('https://www.ejemplo.pe/nota?id=3');
    expect(urlCanonica('javascript:alert(1)')).toBeNull();
    expect(urlCanonica('https://user:pw@ejemplo.pe/')).toBeNull();
  });
  it('fecha de Lima es UTC−5', () => {
    expect(enLima(new Date('2026-12-05T03:30:00Z'))).toEqual({
      fecha: '2026-12-04',
      hora: '2230',
    });
  });
  it('rechaza fechas futuras', () => {
    expect(fechaValida('2030-01-01T00:00:00Z', AHORA)).toBeNull();
    expect(fechaValida('Fri, 04 Dec 2026 10:00:00 GMT', AHORA)).toBe('2026-12-04T10:00:00.000Z');
  });
  it('detecta titulares parecidos', () => {
    const a = fichas('OpenAI lanza nuevo modelo de razonamiento para empresas');
    const b = fichas('OpenAI lanza un nuevo modelo de razonamiento para las empresas');
    const c = fichas('BCRP mantiene tasa de interés de referencia');
    expect(parecido(a, b)).toBeGreaterThan(0.5);
    expect(parecido(a, c)).toBeLessThan(0.2);
  });
});

const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>X</title>
<item><title><![CDATA[Perú aprueba reglamento de IA]]></title><link>https://ejemplo.pe/nota-1?utm_source=rss</link><pubDate>Fri, 04 Dec 2026 15:00:00 GMT</pubDate><description>&lt;p&gt;El reglamento de la &lt;b&gt;Ley 31814&lt;/b&gt;...&lt;/p&gt;</description></item>
<item><title>Sin enlace</title></item>
</channel></rss>`;

const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Anthropic news</title><link rel="alternate" href="https://ejemplo.com/a"/><updated>2026-12-04T12:00:00Z</updated><summary>Resumen</summary></entry></feed>`;

const GN = `<rss><channel><item><title>Startups peruanas levantan capital - Semana Económica</title><link>https://news.google.com/rss/articles/CBMiAbc?oc=5</link><pubDate>Fri, 04 Dec 2026 14:00:00 GMT</pubDate><description>Startups peruanas levantan capital Semana Económica</description><source url="https://semanaeconomica.com">Semana Económica</source></item></channel></rss>`;

describe('lectura', () => {
  it('lee RSS y descarta notas sin enlace', () => {
    const n = parsearFeed(RSS, { ahora: AHORA });
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({
      titulo: 'Perú aprueba reglamento de IA',
      url: 'https://ejemplo.pe/nota-1',
      publicado: '2026-12-04T15:00:00.000Z',
    });
    expect(n[0].resumen).toBe('El reglamento de la Ley 31814 ...');
  });
  it('lee Atom', () => {
    expect(parsearFeed(ATOM, { ahora: AHORA })[0]).toMatchObject({
      titulo: 'Anthropic news',
      url: 'https://ejemplo.com/a',
    });
  });
  it('lee Google News: quita el medio del titular y guarda el medio real', () => {
    const [n] = parsearFeed(GN, { esGoogleNews: true, ahora: AHORA });
    expect(n.titulo).toBe('Startups peruanas levantan capital');
    expect(n.medio).toBe('Semana Económica');
    expect(n.medioUrl).toBe('https://semanaeconomica.com/');
    expect(n.resumen).toBe('');
  });
  it('rechaza lo que no es feed', () => {
    expect(() => parsearFeed('<html></html>')).toThrow();
  });
  it('lee sitemap de noticias con hora de Lima', () => {
    const s = `<urlset xmlns:news="x"><url><loc>https://busquedas.elperuano.pe/a</loc><news:news><news:title>Aprueban norma de transformación digital</news:title><news:publication_date>2026-12-04T09:00:00</news:publication_date></news:news></url></urlset>`;
    expect(parsearSitemap(s, { ahora: AHORA })[0].publicado).toBe('2026-12-04T14:00:00.000Z');
  });
  it('respeta robots.txt', () => {
    const reglas = reglasRobots('User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /privado/\nDisallow: /*.pdf$');
    expect(permitido('/news/x', reglas)).toBe(true);
    expect(permitido('/privado/x', reglas)).toBe(false);
    expect(permitido('/doc.pdf', reglas)).toBe(false);
  });
  it('extrae enlaces del índice que coinciden con el patrón, solo del mismo medio', () => {
    const html = '<a href="/news/claude-5">a</a><a href="https://otro.com/news/x">b</a><a href="/careers">c</a><a href="/news/claude-5#top">d</a>';
    expect(enlacesDeIndice(html, 'https://www.anthropic.com/news', '/news/[^/]+/?')).toEqual(['https://www.anthropic.com/news/claude-5']);
  });
  it('lee metadatos de la nota (JSON-LD y Open Graph)', () => {
    const html = `<meta property="og:title" content="T og"><meta property="og:description" content="D og">
      <script type="application/ld+json">{"@type":"NewsArticle","headline":"T ld","datePublished":"2026-12-04T10:00:00-05:00"}</script>`;
    expect(metadatosDeNota(html, { ahora: AHORA })).toEqual({
      titulo: 'T ld',
      publicado: '2026-12-04T15:00:00.000Z',
      resumen: 'D og',
      imagen: null,
    });
  });
});

describe('imágenes del medio', () => {
  it('toma media:content, enclosure o la primera imagen del contenido, solo https', () => {
    const rss = `<rss xmlns:media="m"><channel>
      <item><title>Uno</title><link>https://a.pe/1</link><media:content url="https://a.pe/foto.jpg" medium="image"/></item>
      <item><title>Dos</title><link>https://a.pe/2</link><enclosure url="https://a.pe/f2.webp" type="image/webp"/></item>
      <item><title>Tres</title><link>https://a.pe/3</link><description>&lt;img src="https://a.pe/f3.png"&gt; texto</description></item>
      <item><title>Cuatro</title><link>https://a.pe/4</link><media:thumbnail url="http://a.pe/inseguro.jpg"/></item>
    </channel></rss>`;
    expect(parsearFeed(rss, { ahora: AHORA }).map((n) => n.imagen)).toEqual(['https://a.pe/foto.jpg', 'https://a.pe/f2.webp', 'https://a.pe/f3.png', null]);
  });
  it('descarta logos, píxeles de rastreo y SVG', () => {
    expect(imagenSegura('https://a.pe/logo-medio.png')).toBeNull();
    expect(imagenSegura('https://a.pe/pixel.gif')).toBeNull();
    expect(imagenSegura('https://a.pe/x.svg')).toBeNull();
    expect(imagenSegura('https://a.pe/nota/foto.jpg?w=800')).toBe('https://a.pe/nota/foto.jpg?w=800');
    // Se conserva tal cual (la barra final importa en algunos CDN).
    const cdn = 'https://cdn.mx/dims4/resize/1280x/quality/90/?url=https%3A%2F%2Fcdn.mx%2Fa.jpeg';
    expect(imagenSegura(cdn)).toBe(cdn);
  });
  it('lee og:image de la página de la nota', () => {
    expect(metadatosDeNota('<meta property="og:image" content="https://a.pe/og.jpg">').imagen).toBe('https://a.pe/og.jpg');
  });
  it('Google News no aporta imagen propia', () => {
    expect(parsearFeed(GN, { esGoogleNews: true, ahora: AHORA })[0].imagen).toBeNull();
  });
});

describe('Google News', () => {
  it('decodifica el formato antiguo', () => {
    const bytes = Buffer.concat([Buffer.from([0x08, 0x13, 0x22, 0x20]), Buffer.from('https://gestion.pe/economia/nota-1/'), Buffer.from([0xd2, 0x01, 0x00])]);
    const id = bytes.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(decodificarAntiguo(id)).toBe('https://gestion.pe/economia/nota-1');
  });
  it('lee firma y respuesta del formato nuevo', () => {
    expect(extraerFirma('<c-wiz data-n-a-sg="SIG" data-n-a-ts="1733000000">')).toEqual({ firma: 'SIG', marca: 1733000000 });
    const resp = `)]}'\n\n[["wrb.fr","Fbv4je","[\\"garturlres\\",\\"https://elcomercio.pe/nota/\\",1]",null,null,null,"generic"]]`;
    expect(leerRespuestaBatch(resp)).toBe('https://elcomercio.pe/nota');
  });
});

const fuente = (o = {}) => ({
  id: 'f1',
  name: 'Fuente 1',
  category: 'ia-negocios',
  region: 'INT',
  lang: 'en',
  ...o,
});

describe('clasificación', () => {
  it('detecta temas sin confundir «ia» dentro de otras palabras', () => {
    expect(temasDe('la media de la industria')).not.toContain('ia');
    expect(temasDe('nueva ley de ia en peru')).toEqual(expect.arrayContaining(['ia', 'regulacion']));
  });
  it('asigna región por mención', () => {
    expect(regionDe('startups en colombia crecen', 'INT')).toEqual({
      region: 'LATAM',
      pais: 'CO',
    });
    expect(regionDe('sunat publica', 'INT')).toEqual({
      region: 'PE',
      pais: 'PE',
    });
    expect(regionDe('openai raises', 'INT')).toEqual({
      region: 'INT',
      pais: null,
    });
  });
  it('excluye deportes y notas sin tema en fuentes generalistas', () => {
    expect(clasificar({ titulo: 'Gol de Perú en la Copa Libertadores', publicado: hace(1) }, fuente(), AHORA).fuera).toBe('deportes');
    expect(clasificar({ titulo: 'Clima templado este fin de semana', publicado: hace(1) }, fuente({ category: 'global' }), AHORA).fuera).toBe('sin_tema');
  });
  it('aplica el filtro de IA por fuente y descarta ofertas de empleo y espectáculos', () => {
    expect(clasificar({ titulo: 'Liberan bisontes en un parque', publicado: hace(1) }, fuente({ filtro: 'ia' }), AHORA).fuera).toBe('espectaculos');
    expect(clasificar({ titulo: 'Congreso aprueba presupuesto', publicado: hace(1) }, fuente({ filtro: 'ia' }), AHORA).fuera).toBe('no_es_ia');
    expect(
      clasificar(
        {
          titulo: 'Engineer at OpenAI',
          url: 'https://jobs.a16z.com/jobs/x',
          publicado: hace(1),
        },
        fuente(),
        AHORA,
      ).fuera,
    ).toBe('oferta_laboral');
    expect(clasificar({ titulo: 'Fiscal abre investigación a alcalde', publicado: hace(1) }, fuente({ category: 'peru-negocios' }), AHORA).fuera).toBe('sin_tema');
  });
  it('prioriza Perú y lo reciente', () => {
    const pe = clasificar(
      {
        titulo: 'Empresas peruanas adoptan inteligencia artificial',
        publicado: hace(2),
      },
      fuente(),
      AHORA,
    );
    const viejo = clasificar(
      {
        titulo: 'Empresas adoptan inteligencia artificial',
        publicado: hace(60),
      },
      fuente(),
      AHORA,
    );
    expect(pe.region).toBe('PE');
    expect(pe.puntaje).toBeGreaterThan(viejo.puntaje);
  });
});

function nota(id, titulo, puntaje, o = {}) {
  return {
    titulo,
    url: `https://m${id}.com/n`,
    publicado: hace(2),
    edadH: 2,
    puntaje,
    medio: `M${id}`,
    enlace: 'directo',
    idioma: 'es',
    region: 'PE',
    pais: 'PE',
    temas: ['ia'],
    fuente: { id: `f${id}`, name: `F${id}`, category: o.cat ?? 'ia-negocios' },
    ...o,
  };
}

describe('agrupación y selección', () => {
  it('une la misma noticia de varios medios y prefiere el enlace directo', () => {
    const ev = agrupar([
      nota(1, 'Gobierno aprueba reglamento de inteligencia artificial', 5, {
        url: 'https://news.google.com/rss/articles/x',
        enlace: 'google_news',
      }),
      nota(2, 'Gobierno aprueba el reglamento de inteligencia artificial', 4),
      nota(3, 'BCRP mantiene su tasa de referencia', 3),
      nota(4, 'Duplicado exacto', 2, { url: 'https://m3.com/n' }),
    ]);
    expect(ev).toHaveLength(2);
    expect(ev[0].url).toBe('https://m2.com/n');
    expect(ev[0].relacionadas).toHaveLength(1);
    expect(ev[0].puntaje).toBeCloseTo(5.6);
  });
  it('limita destacadas por fuente y arma portada con categorías distintas', () => {
    const ev = agrupar([
      nota(1, 'Alfa uno dos tres', 9, {
        fuente: { id: 'a', name: 'A', category: 'c1' },
      }),
      nota(2, 'Beta cuatro cinco seis', 8.9, {
        fuente: { id: 'a', name: 'A', category: 'c1' },
      }),
      nota(3, 'Gamma siete ocho nueve', 8.8, {
        fuente: { id: 'a', name: 'A', category: 'c1' },
      }),
      nota(4, 'Delta diez once doce', 8, {
        fuente: { id: 'b', name: 'B', category: 'c2' },
      }),
      nota(5, 'Epsilon trece catorce', 7, {
        fuente: { id: 'c', name: 'C', category: 'c3' },
      }),
    ]);
    const sel = seleccionar(ev);
    expect(sel.filter((a) => a.portada).map((a) => a.titulo)).toEqual(['Alfa uno dos tres', 'Delta diez once doce', 'Epsilon trece catorce']);
    expect(sel.filter((a) => a.destacada && a.fuente.id === 'a')).toHaveLength(2);
    expect(sel).toHaveLength(5);
  });
});

describe('cupos por región', () => {
  it('Perú no ocupa todas las destacadas aunque puntúe más', () => {
    const ev = Array.from({ length: 40 }, (_, i) => ({
      ...nota(i, `t${i}`, i < 25 ? 20 - i / 10 : 10 - i / 10, {
        region: i < 25 ? 'PE' : 'INT',
        fuente: { id: `f${i}`, name: `F${i}`, category: `c${i}` },
      }),
      id: `id${i}`,
    }));
    const sel = seleccionar(ev);
    const destacadas = sel.filter((a) => a.destacada);
    expect(destacadas.filter((a) => a.region === 'PE')).toHaveLength(20); // 12 de cupo + 8 que completan las 30
    expect(destacadas.filter((a) => a.region === 'INT').length).toBeGreaterThanOrEqual(10);
    expect(new Set(sel.filter((a) => a.portada).map((a) => a.region)).size).toBe(2);
  });
});

describe('enriquecimiento', () => {
  it('sin clave la edición sale sin traducir', async () => {
    expect(await enriquecer([], { clave: '' })).toMatchObject({
      activo: false,
      motivo: 'sin_clave',
    });
  });
  it('valida la respuesta del modelo y descarta índices inválidos', () => {
    const lote = [
      { titulo: 'A', resumen: '' },
      { titulo: 'B', resumen: '' },
    ];
    const r = validarRespuesta('[{"i":0,"titulo":"Hola mundo","resumen":"R"},{"i":5,"titulo":"x","resumen":""},{"i":1}]', lote);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ i: 0, titulo: 'Hola mundo', resumen: 'R' });
    expect(validarRespuesta('no json', lote)).toEqual([]);
  });
  it('traduce solo notas en otro idioma, guarda el original y arma el reverso verificado', async () => {
    const notas = [
      {
        titulo: 'OpenAI raises $40 billion',
        resumen: 'x',
        idioma: 'en',
        destacada: true,
        textoCompleto: true,
        textoFuente: 'OpenAI raised $40 billion led by SoftBank in March 2026. ChatGPT Plus users get the feature first.',
      },
    ];
    const respuesta = [
      {
        i: 0,
        titulo: 'OpenAI recauda 40.000 millones',
        resumen: 'Resumen.',
        ampliado: 'Texto ampliado.',
        datos: ['Recaudó 40.000 millones de dólares', 'La ronda la lideró SoftBank', 'Cerró en marzo de 2026', 'Vale 999 mil millones'],
        porque: 'Importa.',
        saber: [{ concepto: 'Ronda de inversión', explicacion: 'Explicación.' }],
        planes: { chatgpt_plus: 'si', claude_pro: 'si' },
      },
    ];
    const fetchImpl = async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(respuesta) }] } }],
        }),
      );
    const r = await enriquecer(notas, {
      clave: 'prueba',
      fetchImpl,
      pausaMs: 0,
    });
    expect(r).toMatchObject({
      activo: true,
      traducidas: 1,
      reversos: 1,
      datosDescartados: 1,
    });
    expect(notas[0]).toMatchObject({
      titulo: 'OpenAI recauda 40.000 millones',
      tituloOriginal: 'OpenAI raises $40 billion',
      traducida: true,
      resumen: 'Resumen.',
    });
    expect(notas[0].profundo.datos).toEqual(['Recaudó 40.000 millones de dólares', 'La ronda la lideró SoftBank', 'Cerró en marzo de 2026']);
    // El texto dice Plus de ChatGPT; no dice nada del plan Pro de Claude.
    expect(notas[0].profundo.planes).toEqual({
      chatgpt_plus: 'si',
      claude_pro: 'no_indica',
    });
    expect(notas[0].profundo.base).toBe('articulo');
  });
  it('un lote fallido se reintenta una vez', async () => {
    let llamadas = 0;
    const fetchImpl = async () => {
      llamadas++;
      if (llamadas === 1) return new Response('error', { status: 500 });
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: '[{"i":0,"titulo":"Titular traducido","resumen":"R","porque":"Importa."}]',
                  },
                ],
              },
            },
          ],
        }),
      );
    };
    const notas = [
      {
        titulo: 'Original headline',
        resumen: '',
        idioma: 'en',
        destacada: true,
      },
    ];
    const r = await enriquecer(notas, { clave: 'x', fetchImpl, pausaMs: 0 });
    expect(llamadas).toBe(2);
    expect(r).toMatchObject({ traducidas: 1, errores: 0 });
  });
  it('sin el artículo completo, un resumen ampliado largo se descarta como relleno', () => {
    const lote = [{ titulo: 'T', resumen: 'e', textoCompleto: false }];
    const largo = Array.from({ length: 150 }, () => 'palabra').join(' ');
    const [r] = validarRespuesta(JSON.stringify([{ i: 0, titulo: 'Titular', resumen: 'R', ampliado: largo, datos: [] }]), lote);
    expect(r.profundo.ampliado).toBe('');
  });
  it('números verificables', () => {
    const fuente = new Set(numeros('Precio de US$ 20 al mes; 1,5 millones de usuarios; 2026'));
    expect(datoVerificado('Cuesta 20 dólares mensuales', fuente)).toBe(true);
    expect(datoVerificado('Tiene 1.5 millones de usuarios', fuente)).toBe(true);
    expect(datoVerificado('Tiene 3 millones de usuarios', fuente)).toBe(false);
    expect(datoVerificado('Llega en 2026', fuente)).toBe(true);
    expect(datoVerificado('Sin cifras, solo un hecho', fuente)).toBe(true);
  });
});

describe('lectura del artículo', () => {
  it('prefiere articleBody y detecta muro de pago', () => {
    const cuerpo = 'Párrafo largo del artículo. '.repeat(60);
    const html = `<script type="application/ld+json">{"@type":"NewsArticle","articleBody":"${cuerpo}","isAccessibleForFree":false}</script>`;
    const r = extraerTexto(html);
    expect(r.texto.length).toBeGreaterThan(900);
    expect(r).toMatchObject({ pago: true, completo: false });
  });
  it('si no hay articleBody, toma los párrafos del cuerpo sin ruido', () => {
    const p = (t) => `<p>${t}</p>`;
    const html = `<nav><p>${'Menú '.repeat(20)}</p></nav><article>${p('Suscríbete a nuestro newsletter para recibir más noticias cada día.')}${Array.from({ length: 12 }, (_, i) => p(`Este es el párrafo número ${i} con información relevante de la nota y bastante detalle.`)).join('')}</article>`;
    const r = extraerTexto(html);
    expect(r.texto).not.toMatch(/Suscríbete/);
    expect(r.texto).toMatch(/párrafo número 11/);
    expect(r.completo).toBe(true);
  });
});

describe('edición completa sin red', () => {
  it('genera la edición, registra la fuente caída y solo publica campos públicos', async () => {
    const fuentes = [
      {
        id: 'pe',
        name: 'Medio PE',
        kind: 'rss',
        feed: 'https://pe.test/feed',
        region: 'PE',
        lang: 'es',
        category: 'peru-negocios',
      },
      {
        id: 'caida',
        name: 'Medio caído',
        kind: 'rss',
        feed: 'https://caida.test/feed',
        region: 'INT',
        lang: 'en',
        category: 'global',
      },
    ];
    const items = Array.from(
      { length: 12 },
      (_, i) =>
        `<item><title>Empresa peruana ${['alfa', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda', 'mu'][i]} invierte en inteligencia artificial</title><link>https://pe.test/n${i}</link><pubDate>${new Date(AHORA - i * 3_600_000).toUTCString()}</pubDate></item>`,
    ).join('');
    const fetchImpl = async (url) => (String(url).startsWith('https://pe.test') ? new Response(`<rss><channel>${items}</channel></rss>`) : new Response('caído', { status: 503 }));
    const ed = await generarEdicion({
      fuentes,
      ahora: new Date(AHORA),
      fetchImpl,
      resolver: false,
    });
    expect(ed.id).toBe('2026-12-04-1500');
    expect(ed.fuentes).toMatchObject({ total: 2, ok: 1 });
    expect(ed.fuentes.fallidas[0]).toMatchObject({
      id: 'caida',
      motivo: 'HTTP 503',
    });
    expect(ed.articulos.length).toBeGreaterThan(0);
    expect(Object.keys(ed.articulos[0]).sort()).toEqual(Object.keys(articuloPublico(ed.articulos[0])).sort());
    expect(ed.articulos[0].region).toBe('PE');
    expect(ed.caene.indice.tecnologico.length).toBeGreaterThan(0);
    expect(ed.articulos.some((a) => a.areas.includes('tecnologico'))).toBe(true);
  });
});

describe('seis ediciones', () => {
  const lima = (fechaHora) => new Date(`${fechaHora}-05:00`);
  it('identifica la edición por la hora de Lima, también si sale antes o tarde', () => {
    expect(resolverSlot('auto', lima('2026-12-05T04:52'))?.codigo).toBe('0500');
    expect(resolverSlot('auto', lima('2026-12-05T08:22'))?.codigo).toBe('0830');
    expect(resolverSlot('auto', lima('2026-12-05T11:52'))?.codigo).toBe('1200');
    expect(resolverSlot('auto', lima('2026-12-05T15:22'))?.codigo).toBe('1530');
    expect(resolverSlot('auto', lima('2026-12-05T19:40'))?.codigo).toBe('1900'); // tarde
    expect(resolverSlot('auto', lima('2026-12-05T23:22'))?.codigo).toBe('2330');
    expect(resolverSlot('auto', lima('2026-12-06T00:40'))?.codigo).toBe('2330'); // tarde, tras medianoche
    expect(resolverSlot('auto', lima('2026-12-05T03:30'))).toBeNull();
    expect(resolverSlot('12:00')?.nombre).toBe('Radar tecnológico');
  });
  it('la de las 23:30 publicada de madrugada pertenece al día anterior', () => {
    const t = resolverSlot('2330');
    expect(fechaDeEdicion(t, lima('2026-12-06T00:40'))).toBe('2026-12-05');
    expect(fechaDeEdicion(t, lima('2026-12-05T23:22'))).toBe('2026-12-05');
  });
  it('el enfoque reordena sin excluir', () => {
    const n = { temas: ['ia'], region: 'INT', puntaje: 5 };
    expect(aplicarEnfoque(n, resolverSlot('1200').enfoque).puntaje).toBe(6);
    expect(aplicarEnfoque(n, resolverSlot('1900').enfoque).puntaje).toBe(6);
    expect(aplicarEnfoque(n, undefined).puntaje).toBe(5);
  });
});

describe('CAENE (0.6)', () => {
  const pe = {
    id: 'pe',
    name: 'Medio PE',
    region: 'PE',
    category: 'peru-negocios',
  };
  const normas = {
    id: 'elperuano-normas',
    name: 'El Peruano · Normas legales',
    region: 'PE',
    category: 'peru-oficial',
  };
  const int = { id: 'int', name: 'Global', region: 'INT', category: 'global' };
  const nota = (titulo, extra = {}) => ({
    titulo,
    resumen: '',
    url: `https://x.test/${encodeURIComponent(titulo)}`,
    publicado: hace(5),
    ...extra,
  });

  it('asigna áreas por tema', () => {
    expect(areasDe(normalizar('SUNAT publica el nuevo reglamento del IGV'))).toEqual(expect.arrayContaining(['legal', 'financiero']));
    expect(areasDe(normalizar('Empresas adoptan inteligencia artificial en sus procesos'))).toEqual(expect.arrayContaining(['administrativo', 'tecnologico']));
    expect(esOportunidad(normalizar('ProInnóvate abre convocatoria con fondos no reembolsables'))).toBe(true);
  });
  it('filtra normas de rutina y deja las que tocan a la empresa', () => {
    expect(paraCaene(nota('Designan director de la oficina de administración'), normas, AHORA)).toBeNull();
    expect(paraCaene(nota('Decreto supremo que modifica el reglamento de la ley de teletrabajo'), normas, AHORA)?.areas).toContain('legal');
  });
  it('fuera de Perú solo entra IA aplicada a negocios u oportunidades', () => {
    expect(paraCaene(nota('Bank raises interest rates in Europe'), int, AHORA)).toBeNull();
    expect(paraCaene(nota('Companies deploy generative AI agents to cut costs'), int, AHORA)?.areas).toEqual(['tecnologico']);
    expect(
      paraCaene(
        nota('Vieja noticia de SUNAT sobre impuestos', {
          publicado: hace(200),
        }),
        pe,
        AHORA,
      ),
    ).toBeNull();
  });
  it('arma la sección con topes por área y sin duplicar notas', async () => {
    const pozo = Array.from({ length: 30 }, (_, i) =>
      paraCaene(
        nota(`SUNAT anuncia cambio tributario número ${i} para empresas ${'abcdefghijklmnopqrstuvwxyz0123'[i]}xq${i * 7}`, {
          url: `https://f${i % 6}.test/n${i}`,
          medio: `M${i % 6}`,
          fuente: { id: `f${i % 6}`, name: 'F', category: 'peru-negocios' },
        }),
        { ...pe, id: `f${i % 6}` },
        AHORA,
      ),
    );
    const { indice, articulos } = await armarCaene(pozo, { resolver: false });
    expect(indice.financiero.length).toBeLessThanOrEqual(10);
    expect(indice.financiero.length).toBeGreaterThan(0);
    expect(new Set(articulos.map((a) => a.id)).size).toBe(articulos.length);
    for (const a of Object.keys(indice)) for (const id of indice[a]) expect(articulos.some((x) => x.id === id)).toBe(true);
  });
});

describe('Inicio solo IA y todo en español', () => {
  it('las destacadas (Inicio) son solo de inteligencia artificial', () => {
    const ev = (id, temas, puntaje) => ({ id, url: `https://x.test/${id}`, titulo: id, temas, puntaje, region: 'PE', edadH: 2, fuente: { id: `f${id}`, category: `c${id}` } });
    const r = seleccionar([ev('a', ['negocios'], 9), ev('b', ['ia', 'negocios'], 5), ev('c', ['economia'], 8)]);
    expect(r.filter((x) => x.destacada).map((x) => x.id)).toEqual(['b']);
    expect(r.filter((x) => x.portada).map((x) => x.id)).toEqual(['b']);
    expect(r.map((x) => x.id).sort()).toEqual(['a', 'b', 'c']); // el resto sigue en Radar
  });
  it('traduce todo lo pendiente y valida la respuesta', async () => {
    const notas = [
      { titulo: 'AI is coming for jobs', resumen: 'Economists worry.', idioma: 'en' },
      { titulo: 'Ya en español', idioma: 'es' },
    ];
    const fetchImpl = async () =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify([{ i: 0, titulo: 'La IA va por los empleos', resumen: 'Los economistas se preocupan.' }, { i: 7, titulo: 'x' }]) }] } }] }));
    const r = await traducirPendientes(notas, { clave: 'k', fetchImpl, pausaMs: 0 });
    expect(r).toMatchObject({ pendientes: 1, traducidas: 1 });
    expect(notas[0]).toMatchObject({ titulo: 'La IA va por los empleos', tituloOriginal: 'AI is coming for jobs', traducida: true });
    expect(validarTraduccion('[{"i":0,"titulo":"AI is coming for jobs"}]', [{ titulo: 'AI is coming for jobs' }])).toEqual([]);
  });
  it('sin traducción, la nota en otro idioma no se publica', async () => {
    const fuentes = [{ id: 'en', name: 'EN', kind: 'rss', feed: 'https://en.test/feed', region: 'INT', lang: 'en', category: 'ia-negocios' }];
    const items = Array.from({ length: 3 }, (_, i) => `<item><title>Company ${'xyz'[i]} launches artificial intelligence agents</title><link>https://en.test/n${i}</link><pubDate>${new Date(AHORA - i * 3_600_000).toUTCString()}</pubDate></item>`).join('');
    const fetchImpl = async () => new Response(`<rss><channel>${items}</channel></rss>`);
    const previa = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const ed = await generarEdicion({ fuentes, ahora: new Date(AHORA), fetchImpl, resolver: false });
    if (previa) process.env.GEMINI_API_KEY = previa;
    expect(ed.articulos).toEqual([]);
    expect(ed.enriquecimiento.sinTraducirOcultas).toBeGreaterThan(0);
  });
});

describe('idioma: nada a medio traducir', () => {
  it('detecta portugués, inglés y mezclas', async () => {
    const { pareceEspanol } = await import('../../ingesta/idioma.mjs');
    expect(pareceEspanol('Google y Mozilla vão trocar escudo que protege senhas na internet')).toBe(false);
    expect(pareceEspanol('Closing the AI value gap')).toBe(false);
    expect(pareceEspanol('Cómo la inteligencia artificial está redefinindo el escenario de la cibersegurança')).toBe(false);
    expect(pareceEspanol('Bill Gates propone siete medidas al Congreso de EE.UU. para regular la IA')).toBe(true);
    expect(pareceEspanol('Dólar cierra la semana en S/ 3.479')).toBe(true);
  });
  it('una traducción a medias se rechaza y la nota se vuelve a traducir', async () => {
    const notas = [{ titulo: 'Google y Mozilla vão trocar escudo', resumen: '', idioma: 'pt', traducida: true }];
    const fetchImpl = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '[{"i":0,"titulo":"Google y Mozilla cambiarán el escudo que protege las contraseñas"}]' }] } }] }));
    const r = await traducirPendientes(notas, { clave: 'k', fetchImpl, pausaMs: 0 });
    expect(r.traducidas).toBe(1);
    expect(notas[0].titulo).toBe('Google y Mozilla cambiarán el escudo que protege las contraseñas');
  });
});

describe('novedades normativas de IA', () => {
  it('detecta normas nuevas y omite las ya registradas', async () => {
    const { esNovedadNormativa, conocidasDe } = await import('../../ingesta/caene.mjs');
    const { readFileSync } = await import('node:fs');
    const conocidas = conocidasDe(JSON.parse(readFileSync('src/data/normativa-ia.json', 'utf8')));
    const pe = { id: 'elperuano-normas', region: 'PE' };
    const prensa = { id: 'gestion', region: 'PE' };
    expect(esNovedadNormativa({ titulo: 'Aprueban lineamientos para el uso de inteligencia artificial en el sector salud' }, pe, conocidas)).toBe(true);
    expect(esNovedadNormativa({ titulo: 'Decreto Supremo 115-2025-PCM: qué dice el reglamento de IA' }, prensa, conocidas)).toBe(false);
    expect(esNovedadNormativa({ titulo: 'Congreso aprueba dictamen de ley sobre inteligencia artificial en escuelas' }, prensa, conocidas)).toBe(true);
    expect(esNovedadNormativa({ titulo: 'La IA cambia el trabajo de los abogados' }, prensa, conocidas)).toBe(false);
  });
});

describe('radar de casos', async () => {
  const { candidatoCaso, armarCasos, validarConfirmacion, resultadoDe } = await import('../../ingesta/casos.mjs');
  const ahora = Date.parse('2026-12-05T15:00:00Z');
  const nota = (titulo, resumen, extra = {}) => ({ titulo, resumen, url: `https://gestion.pe/${titulo.length}`, medio: 'Gestión', publicado: '2026-12-04T12:00:00Z', idioma: 'es', ...extra });

  it('detecta un resultado medible con IA y conserva la cifra tal cual', () => {
    const c = candidatoCaso(nota('BCP redujo en 40% el tiempo de atención con inteligencia artificial', 'El banco usa un asistente virtual.'), 'PE', ahora);
    expect(c).toMatchObject({ cifra: '40%', region: 'PE', sector: 'finanzas', uso: 'atencion', empresa: null });
    expect(c.resultado).toContain(c.cifra);
    const r = resultadoDe('Lanzan app', 'La minera implementó IA. Con ello redujo sus costos de mantenimiento en US$ 2 millones al año.');
    expect(r).toEqual({ cifra: 'US$ 2 millones', resultado: 'Con ello redujo sus costos de mantenimiento en US$ 2 millones al año.' });
  });

  it('descarta pronósticos, inversiones, notas sin cifra, sin IA, viejas o en otro idioma', () => {
    const fuera = [
      nota('El mercado de IA en Perú crecerá 30% para 2030', 'Un informe estima el crecimiento de la inteligencia artificial.'),
      nota('Empresa invierte US$ 5 millones en inteligencia artificial y aumenta capacidad', ''),
      nota('Banco lanza chatbot con inteligencia artificial', 'Mejora la atención.'),
      nota('Minera redujo 20% sus costos con nuevos camiones', 'Sin tecnología de datos.'),
      nota('BCP redujo en 40% el tiempo de atención con inteligencia artificial', '', { publicado: '2026-10-01T00:00:00Z' }),
      nota('Bank cut service time by 40% with artificial intelligence', 'The bank uses AI.', { idioma: 'en' }),
    ];
    for (const n of fuera) expect(candidatoCaso(n, 'PE', ahora)).toBeNull();
  });

  it('una cifra que solo aparece en la traducción o en un resumen generado no cuenta', () => {
    const traducida = nota('Banco redujo 40% el tiempo de atención con IA', 'Resumen generado.', { tituloOriginal: 'Bank cuts service time with AI', traducida: true, idioma: 'en' });
    expect(candidatoCaso(traducida, 'INT', ahora)).toBeNull();
    const ok = nota('Banco redujo 40% el tiempo de atención con IA', 'Resumen.', { tituloOriginal: 'Bank cuts service time by 40% with AI', traducida: true, idioma: 'en', region: 'INT' });
    expect(candidatoCaso(ok, 'INT', ahora)).toMatchObject({ cifra: '40%', region: 'INT' });
    const generado = nota('Una empresa adoptó IA', 'La empresa redujo 35% sus costos con inteligencia artificial.', { resumenGenerado: true, resumenOriginal: 'La empresa adoptó IA.' });
    expect(candidatoCaso(generado, 'PE', ahora)).toBeNull();
  });

  it('la confirmación con Gemini solo acepta empresas escritas en la nota', () => {
    const lote = [{ titulo: 'Alicorp ahorró US$ 3 millones con IA', resumen: '' }, { titulo: 'Otro', resumen: '' }];
    const v = validarConfirmacion('[{"i":0,"es_caso":true,"empresa":"Alicorp"},{"i":1,"es_caso":true,"empresa":"Inventada SA"},{"i":7,"es_caso":true}]', lote);
    expect(v.get(0)).toEqual({ esCaso: true, empresa: 'Alicorp' });
    expect(v.get(1)).toEqual({ esCaso: true, empresa: null });
    expect(v.has(7)).toBe(false);
    expect(validarConfirmacion('no es json', lote)).toBeNull();
  });

  it('ordena Perú primero, quita duplicados y descarta lo que Gemini dice que no es caso', async () => {
    const a = candidatoCaso(nota('Alicorp ahorró US$ 3 millones al automatizar su cadena de suministro con IA', ''), 'PE', ahora);
    const b = candidatoCaso(nota('Banco chileno redujo 30% el fraude con inteligencia artificial', '', { url: 'https://df.cl/x', publicado: '2026-12-05T10:00:00Z' }), 'LATAM', ahora);
    const c = candidatoCaso(nota('Una app redujo 50% el tiempo de compra con inteligencia artificial', '', { url: 'https://x.com/y' }), 'INT', ahora);
    const sinClave = await armarCasos([c, b, a, { ...a }], { resolver: false, clave: '' });
    expect(sinClave.casos.map((x) => x.region)).toEqual(['PE', 'LATAM', 'INT']);
    const fetchImpl = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: '[{"i":0,"es_caso":true,"empresa":"Alicorp"},{"i":1,"es_caso":true,"empresa":null},{"i":2,"es_caso":false}]' }] } }] }),
    });
    const conClave = await armarCasos([c, b, a], { resolver: false, clave: 'x', fetchImpl });
    expect(conClave.confirmacion).toBe('ok');
    expect(conClave.casos.map((x) => x.empresa)).toEqual(['Alicorp', null]);
  });
});
