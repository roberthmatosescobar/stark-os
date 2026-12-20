import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const shots = process.env.SHOTS_DIR;
const fixture = JSON.parse(readFileSync(new URL('../fixtures/edicion.json', import.meta.url), 'utf8'));
// Inicio muestra solo notas de IA y en español.
const enInicio = (a: any) => a.temas.includes('ia') && (a.idioma === 'es' || a.traducida);
const portada = fixture.articulos.filter((a: any) => a.portada && enInicio(a));

test.describe.configure({ mode: 'serial' });

test('Inicio: edición real con portada, estado y fuentes caídas', async ({ page }) => {
  await page.goto('/inteligencia');
  await expect(page.getByRole('heading', { name: portada[0].titulo })).toBeVisible();
  await expect(page.getByText(/actualizada hace/)).toBeVisible();
  await expect(page.getByText('Edición extraordinaria').or(page.getByText(/Panorama|Inteligencia|Radar tecnológico|Cierre/)).first()).toBeVisible();
  await expect(page.getByText('1 fuente no respondió; la edición se armó con las demás.')).toBeVisible();
  await expect(page.locator('article')).toHaveCount(fixture.articulos.filter((a: any) => (a.portada || a.destacada) && enInicio(a)).length);
  const enlace = page.getByRole('link', { name: new RegExp(`^Abrir en ${portada[0].medio.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).first();
  await expect(enlace).toHaveAttribute('href', portada[0].url);
  await expect(enlace).toHaveAttribute('rel', 'noopener noreferrer');
  if (shots) await page.screenshot({ path: `${shots}/02-inicio.png` });
});

test('imágenes: se cargan desde STARK OS y la rota se oculta', async ({ page }) => {
  const externas: string[] = [];
  page.on('request', (r) => {
    if (r.resourceType() === 'image' && !r.url().startsWith('http://localhost:8792/')) externas.push(r.url());
  });
  await page.goto('/inteligencia');
  const portadaImg = page.locator('article').first().locator('img');
  await expect(portadaImg).toHaveAttribute('src', `/api/public/imagen/${fixture.articulos[0].id}`);
  await expect.poll(() => portadaImg.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByText(`Imagen: ${fixture.articulos[0].medio}`)).toBeVisible();
  // La del artículo 1 apunta a algo que no es imagen: la tarjeta queda sin imagen.
  await expect(page.locator('article').nth(1).locator('img')).toHaveCount(0);
  expect(externas).toEqual([]);
});

test('reverso: resumen ampliado, datos clave, qué debo saber y acciones; solo la cara activa es navegable', async ({ page }) => {
  await page.goto('/inteligencia');
  const tarjeta = page.locator('article').first();
  const p = fixture.articulos[0].profundo;
  await expect(tarjeta.getByRole('button', { name: 'Volver' })).toHaveCount(0); // reverso inert: fuera del árbol accesible
  await tarjeta.getByRole('button', { name: /^Ampliar/ }).click();
  await expect(page.locator(':focus')).toHaveText(portada[0].titulo);
  await expect(tarjeta.getByRole('heading', { name: 'Resumen ampliado' })).toBeVisible();
  await expect(tarjeta.getByText(p.ampliado)).toBeVisible();
  await expect(tarjeta.getByRole('region', { name: 'Datos clave' }).getByRole('listitem')).toHaveCount(p.datos.length);
  await expect(tarjeta.getByRole('heading', { name: /¿Qué debo saber\?/ })).toBeVisible();
  await expect(tarjeta.getByText('Explicación general', { exact: true })).toBeVisible();
  if (!p.porque) await expect(tarjeta.getByRole('heading', { name: '¿Por qué importa?' })).toHaveCount(0); // apartado vacío: se omite
  await expect(tarjeta.getByRole('link', { name: /^Fuente original/ })).toHaveAttribute('href', portada[0].url);
  await expect(tarjeta.getByRole('link', { name: /^Profundizar con JARVIS/ })).toHaveAttribute('href', `/jarvis?articulo=${portada[0].id}`);
  await tarjeta.getByRole('button', { name: 'Guardar' }).click();
  await expect(tarjeta.getByText('Entra con tu passkey (en Perfil) para guardar notas.')).toBeVisible();
  await expect(tarjeta.getByRole('button', { name: /^Ampliar/ })).toHaveCount(0);
  if (shots) await page.screenshot({ path: `${shots}/02-reverso.png`, fullPage: true });
  await tarjeta.getByRole('button', { name: 'Volver' }).press('Enter'); // con teclado
  await expect(tarjeta.getByRole('button', { name: /^Ampliar/ })).toBeVisible();
});

test('nota sin análisis ampliado: lo dice y ofrece la fuente', async ({ page }) => {
  await page.goto('/inteligencia');
  const tarjeta = page.locator('article').nth(1);
  await tarjeta.getByRole('button', { name: /^Ampliar/ }).click();
  await expect(tarjeta.getByText(/Esta nota no tiene análisis ampliado/)).toBeVisible();
});

test('con «Reducir movimiento» la tarjeta cambia de cara sin animación', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 428, height: 926 }, baseURL: 'http://localhost:8792' });
  const page = await ctx.newPage();
  await page.goto('/inteligencia');
  const giro = page.locator('article').first().locator('> div');
  expect(await giro.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s');
  await ctx.close();
});

test('Radar: filtra por región y tema, y conserva el filtro en la dirección', async ({ page }) => {
  await page.goto('/radar');
  const visibles = fixture.articulos.filter((a: any) => a.idioma === 'es' || a.traducida);
  const n = (r: string) => visibles.filter((a: any) => a.region === r).length;
  await expect(page.getByRole('button', { name: `Todo · ${visibles.length}` })).toBeVisible();
  await page.getByRole('button', { name: `Perú · ${n('PE')}` }).click();
  await expect(page.getByRole('status').filter({ hasText: 'notas con estos filtros' })).toHaveText(`${n('PE')} notas con estos filtros`);
  await expect(page).toHaveURL(/region=PE/);
  await page.getByRole('button', { name: 'IA', exact: true }).click();
  const conIa = visibles.filter((a: any) => a.region === 'PE' && a.temas.includes('ia')).length;
  await expect(page.locator('article')).toHaveCount(conIa);
  await page.reload();
  await expect(page.getByRole('button', { name: 'IA', exact: true })).toHaveAttribute('aria-pressed', 'true');
  if (shots) await page.screenshot({ path: `${shots}/02-radar.png` });
  await page.goto('/radar?tema=negocios');
  await expect(page.getByRole('button', { name: 'Negocios', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('Buscar: desde la cabecera, sin tildes', async ({ page }) => {
  await page.goto('/inteligencia');
  await page.getByRole('link', { name: 'Buscar noticias' }).click();
  await page.getByRole('searchbox', { name: 'Texto a buscar' }).fill('recaudacion');
  await expect(page.getByRole('heading', { name: /recaudación tributaria/i })).toBeVisible();
  await expect(page).toHaveURL(/\/buscar\?q=recaudacion/);
  await page.getByRole('searchbox', { name: 'Texto a buscar' }).fill('zzzzqqq');
  await expect(page.getByText('Sin resultados.')).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/02-buscar.png` });
});

test('el enlace del aviso (/?edicion=ID) abre Inteligencia con esa edición y limpia la dirección', async ({ page }) => {
  await page.goto(`/?edicion=${fixture.id}`);
  await expect(page.getByRole('heading', { name: portada[0].titulo })).toBeVisible();
  await expect(page).toHaveURL(/\/inteligencia$/);
});

test('Seguimientos sin sesión pide entrar con passkey', async ({ page }) => {
  await page.goto('/seguimientos');
  await expect(page.getByText('Tus seguimientos son privados: entra con tu passkey para verlos.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ir a Perfil' })).toBeVisible();
});

test('Academia sin sesión: se recorre la ruta y se invita a entrar para guardar', async ({ page }) => {
  await page.goto('/explorar');
  await page.getByRole('link', { name: /STARK Academy · Programa 2027/ }).click();
  await expect(page).toHaveURL(/\/explorar\/ia$/);
  await expect(page.getByRole('heading', { name: 'STARK Academy', level: 1 })).toBeVisible();
  await expect(page.getByText('La STARK Academy es privada')).toBeVisible();
  await page.getByRole('link', { name: /Ver la ruta anterior/ }).click();
  await expect(page.getByRole('heading', { name: 'STARK Academy', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Diagnóstico e inducción' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Diagnóstico de tus 8 competencias' })).toBeVisible();
  // Cursos gratuitos de la semana: la tarjeta se voltea con un toque y muestra por qué te sirve.
  const curso = page.getByRole('region', { name: 'Cursos gratuitos de la semana' }).locator('article').first();
  await curso.getByRole('heading').first().click();
  await expect(curso.getByText('Por qué te sirve')).toBeVisible();
  await expect(curso.getByRole('link', { name: 'Ir al curso' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Malla del programa' })).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/04-academia-programa.png`, fullPage: true });
  await page.getByRole('link', { name: /Semana 2/ }).click();
  await expect(page.getByRole('heading', { name: 'Prompting profesional' })).toBeVisible();
  await expect(page.getByText(/Enlace verificado el/).first()).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await page.getByRole('link', { name: 'Semana 3 →' }).click();
  await expect(page.getByRole('heading', { name: /Proyectos y GPTs/ })).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/04-academia-sin-sesion.png` });
});

test('Catálogo verificado: filtros, fuentes oficiales y lo que ya tienes', async ({ page }) => {
  await page.goto('/explorar');
  await page.getByRole('link', { name: /Catálogo verificado/ }).click();
  await expect(page.getByRole('heading', { name: 'Catálogo verificado' })).toBeVisible();
  await page.getByRole('button', { name: 'Lo que ya tienes' }).click();
  await expect(page.getByRole('heading', { name: 'ChatGPT Plus' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Claude Pro' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'API de Claude' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Planes y precios de Claude' }).first()).toHaveAttribute('href', 'https://claude.com/pricing');
  if (shots) await page.screenshot({ path: `${shots}/05-catalogo.png` });
});

test('Biblioteca: 7 libros + especial que se voltean, podcasts y canales por región, y prompts', async ({ page, context }) => {
  const bib = JSON.parse(readFileSync(new URL('../fixtures/biblioteca.json', import.meta.url), 'utf8'));
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/explorar/chronos');
  await page.getByRole('link', { name: /Biblioteca semanal/ }).click();
  await expect(page.getByRole('region', { name: 'Libros de la semana' }).locator('article')).toHaveCount(7);
  const libro = page.getByRole('region', { name: 'Libros de la semana' }).locator('article').first();
  await libro.getByRole('heading').first().click();
  await expect(libro.getByText('Por qué te importa')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'El octavo: recomendación especial' })).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/06-biblioteca.png`, fullPage: true });
  await page.getByRole('button', { name: 'Podcasts' }).click();
  for (const r of ['Perú', 'Latinoamérica', 'Resto del mundo']) await expect(page.getByRole('heading', { name: r })).toBeVisible();
  await expect(page.getByRole('link', { name: bib.podcasts.INT[0].nombre })).toBeVisible();
  await page.getByRole('button', { name: 'Canales' }).click();
  await expect(page.getByRole('link', { name: bib.canales.INT[0].nombre })).toBeVisible();
  await page.getByRole('button', { name: /^Prompts/ }).click();
  await page.getByRole('button', { name: 'Copiar prompt' }).first().click();
  await expect(page.getByText('Copiado. Pégalo en Claude o ChatGPT.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Actúa como analista de estrategia');
});

test('tocar la tarjeta la voltea; tocar un enlace no', async ({ page }) => {
  await page.goto('/inteligencia');
  const t = page.locator('article').nth(1);
  await t.getByRole('heading').first().click();
  await expect(t.getByRole('button', { name: 'Volver' })).toBeVisible();
  await t.getByText(/Esta nota no tiene análisis ampliado|Resumen ampliado/).first().click();
  await expect(t.getByRole('button', { name: /^Ampliar/ })).toBeVisible();
});

test('radar de casos: Perú primero, filtros y cifra tal como la publicó el medio', async ({ page }) => {
  await page.goto('/inteligencia');
  await page.getByRole('link', { name: /^Casos reales/ }).click();
  await expect(page.getByRole('heading', { name: 'Casos reales de IA', level: 1 })).toBeVisible();
  const casos = page.locator('article');
  await expect(casos).toHaveCount(3);
  await expect(casos.first()).toContainText('40%');
  await expect(casos.first()).toContainText('Banca y finanzas · Atención al cliente');
  await expect(casos.nth(1).getByText('«La empresa ahorró US$ 3 millones', { exact: false })).toBeVisible();
  await expect(page.getByText('Caso inválido')).toHaveCount(0);
  await page.getByRole('group', { name: 'Región' }).getByRole('button', { name: /Latinoamérica/ }).click();
  await expect(casos).toHaveCount(1);
  await expect(casos.first()).toContainText('Cadena chilena');
  await page.getByRole('group', { name: 'Región' }).getByRole('button', { name: 'Todos' }).click();
  await page.getByLabel('Sector').selectOption('finanzas');
  await expect(casos).toHaveCount(2);
  await expect(casos.first().getByRole('link', { name: /^Fuente/ })).toHaveAttribute('href', 'https://ejemplo.invalid/caso-banco');
  await casos.first().getByRole('button', { name: 'Guardar como idea' }).click();
  await expect(casos.first().getByText('Entra con tu passkey para guardar ideas.')).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/casos.png`, fullPage: true });
  await page.goto('/explorar/ideas');
  await expect(page.getByText('Tus ideas son privadas: entra con tu passkey para verlas.')).toBeVisible();
});

test('JARVIS sin sesión pide entrar con passkey', async ({ page }) => {
  await page.goto('/jarvis');
  await expect(page.getByText('JARVIS es privado: entra con tu passkey para usarlo.')).toBeVisible();
});

test('Executive Academy sin sesión pide entrar con passkey', async ({ page }) => {
  await page.goto('/explorar/executive');
  await expect(page.getByRole('heading', { name: 'Founder Communication' })).toBeVisible();
  await expect(page.getByText('La Executive Academy es privada')).toBeVisible();
});

test('ARC sin sesión pide entrar con passkey', async ({ page }) => {
  await page.goto('/arc');
  await expect(page.getByRole('heading', { name: 'ARC' })).toBeVisible();
  await expect(page.getByText('Tus pendientes son privados: entra con tu passkey para verlos.')).toBeVisible();
});

test('ninguna página se ensancha ni se corta a los lados (iPhone)', async ({ page }) => {
  for (const ruta of ['/', '/radar', '/radar?tema=empleo', '/caene', '/caene?area=oportunidades', '/caene?area=normativa', '/explorar', '/explorar/catalogo', '/explorar/biblioteca', '/explorar/academia', '/explorar/biblioteca?ver=podcasts', '/explorar/casos', '/explorar/ideas', '/explorar/chronos', '/jarvis', '/arc', '/explorar/executive', '/explorar/executive/aula', '/explorar/ia', '/explorar/ia/laboratorio', '/seguimientos', '/compartir', '/guardados', '/perfil', '/buscar']) {
    await page.goto(ruta);
    await page.waitForLoadState('networkidle');
    const { ancho, vista } = await page.evaluate(() => ({ ancho: document.documentElement.scrollWidth, vista: window.innerWidth }));
    expect(ancho, `${ruta} se ensancha a ${ancho}px`).toBeLessThanOrEqual(vista);
    // Las filas de filtros se desplazan dentro de sí mismas.
    const filas = page.locator('[role="group"]');
    for (let i = 0; i < (await filas.count()); i++) {
      const caja = await filas.nth(i).boundingBox();
      if (caja) expect(caja.x + caja.width, `${ruta}: fila ${i} se sale`).toBeLessThanOrEqual(vista + 1);
    }
  }
});
