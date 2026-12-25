import { expect, test, type Page } from '@playwright/test';

// Chronos (0.28): Mi espacio → Chronos → estante de 3 por fila → ficha → avance y nota, con la API interceptada.
// Libros y paquete sintéticos: el contenido real de tus libros vive solo en el repositorio privado.
test.use({ serviceWorkers: 'block' });
const shots = process.env.SHOTS_DIR;

const ahora = '2026-12-20T15:00:00.000Z';
const libro = (n: number, extra: object = {}) => ({
  id: `L-libro-${n}`, titulo: `Libro de prueba ${n}`, subtitulo: null, autor: `Autora ${n}`, edicion: null, isbn: null, idioma: null, area: (['personal', 'corpcaene', 'estudios', 'ele'] as const)[n % 4],
  etiquetas: [], formato: 'fisico', paginas_total: 200, pagina_actual: 0, ronda: 1, estado: 'pendiente', paquete_id: null, tiene_portada: false, ultima_lectura: null,
  archivado: null, borrado: null, creado: ahora, actualizado: ahora, colecciones: [], idea: null, n_notas: 0, n_ideas: 0, ...extra,
});
const paquete = {
  formato: 'stark-chronos-libro/1', id: 'CH-PRUEBA', version: '1.0', libro: { titulo: 'Estrategia de prueba', autor: 'Elena Prueba' },
  tesis: 'Una tesis sintética para probar la ficha.', para_ti: 'Te sirve para negociar patrocinios.', vista_rapida: ['Idea rápida uno', 'Idea rápida dos'],
  veredicto: { nota: 8, criterios: [{ nombre: 'Aplicabilidad', nota: 9, porque: 'Se usa mañana.' }], lectura: 'capitulos', capitulos_clave: ['2', '5'], porque: 'Lee los capítulos 2 y 5.' },
  ideas: [{ id: 'i1', titulo: 'Beneficio del aliado', materialidad: 'nucleo', que_dice: 'Pregunta qué gana la otra parte.', mecanismo: 'Cambia el foco.', ejemplo: 'El caso del capítulo 2.', paginas: '40-42' }],
  red_team: { respaldo: 'Moderado.', limites: 'Muestras pequeñas.' },
  citas: [{ texto: 'Una cita breve de prueba.', pagina: '41' }],
};

async function simularApi(page: Page) {
  const libros = [
    libro(1, { titulo: 'Estrategia de prueba', autor: 'Elena Prueba', estado: 'leyendo', pagina_actual: 84, paquete_id: 'CH-PRUEBA', idea: 'Pregunta qué gana la otra parte.', ultima_lectura: ahora }),
    ...[2, 3, 4, 5, 6, 7].map((n) => libro(n)),
  ];
  const notas: any[] = [];
  const sesiones: any[] = [];
  const enviados: Record<string, any[]> = { avance: [], nota: [] };
  const estado = () => ({ ok: true, libros, colecciones: [], semana: { desde: '2026-12-14', paginas: sesiones.length ? 30 : 0, sesiones: sesiones.length, dias: sesiones.length ? 1 : 0 }, notas: notas.length, sync: null, sync_configurado: true });
  await page.route('**/api/private/chronos', (r) => r.fulfill({ json: estado() }));
  await page.route(/\/api\/private\/chronos\/libro\/[^/]+$/, (r) => {
    const id = decodeURIComponent(r.request().url().split('/').pop()!);
    const l = libros.find((x) => x.id === id)!;
    r.fulfill({ json: { ok: true, libro: l, paquete: l.paquete_id ? { version: '1.0', origen: 'paquete', datos: paquete } : null, notas, sesiones, paginas_leidas: sesiones.length ? 114 : 84 } });
  });
  await page.route(/\/api\/private\/chronos\/libro\/[^/]+\/avance$/, (r) => {
    const b = r.request().postDataJSON();
    enviados.avance.push(b);
    const l = libros[0];
    sesiones.unshift({ id: b.cliente_id, ronda: 1, desde: l.pagina_actual, hasta: Number(b.pagina), nota: b.nota ?? null, creado: ahora });
    l.pagina_actual = Number(b.pagina);
    r.fulfill({ json: { ok: true, pagina: l.pagina_actual, estado: 'leyendo', ronda: 1 } });
  });
  await page.route(/\/api\/private\/chronos\/libro\/[^/]+\/nota$/, (r) => {
    const b = r.request().postDataJSON();
    enviados.nota.push(b);
    notas.unshift({ id: b.cliente_id, tipo: b.tipo, texto: b.texto, pagina: b.pagina ?? null, creado: ahora, actualizado: ahora });
    libros[0].n_notas = notas.length;
    r.fulfill({ json: { ok: true, id: b.cliente_id } });
  });
  return enviados;
}

test('Mi espacio tiene una sola entrada a Chronos, entre Formación y Finanzas, y ya no aparece «Mis libros»', async ({ page }) => {
  await page.goto('/explorar');
  await expect(page.getByRole('heading', { name: 'Mi espacio' })).toBeVisible();
  const grupos = await page.locator('main section h2').allTextContents();
  expect(grupos.map((g) => g.toLowerCase())).toEqual(['productividad', 'formación', 'lecturas', 'tu semana', 'finanzas', 'criterio propio']);
  await expect(page.getByRole('link', { name: /Chronos/ })).toHaveCount(1);
  await expect(page.getByText('Mis libros')).toHaveCount(0);
  // El catálogo de herramientas de IA ahora vive en Formación.
  await expect(page.getByRole('region', { name: 'Formación' }).getByRole('link', { name: /Catálogo verificado/ })).toBeVisible();
});

test('estante de 3 por fila; la portada se voltea, la ficha se abre, se registra la página y una nota que sigue ahí al recargar', async ({ page }) => {
  const enviados = await simularApi(page);
  await page.goto('/explorar');
  await page.getByRole('link', { name: /Chronos/ }).click();
  await expect(page.getByRole('heading', { name: 'Chronos', level: 1 })).toBeVisible();
  await expect(page.getByText('Sigue leyendo')).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/30-chronos-inicio.png`, fullPage: true });

  await page.getByRole('button', { name: 'Biblioteca' }).click();
  const portadas = page.locator('[data-estante] > li');
  await expect(portadas).toHaveCount(7);
  // Exactamente 3 por fila en el iPhone (428 px).
  const ys = await portadas.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(ys.slice(0, 3).every((y) => y === ys[0])).toBe(true);
  expect(ys[3]).toBeGreaterThan(ys[0]);
  expect(ys.slice(3, 6).every((y) => y === ys[3])).toBe(true);
  const ancho = await portadas.first().evaluate((e) => e.getBoundingClientRect().width);
  expect(ancho).toBeGreaterThan(110);
  if (shots) await page.screenshot({ path: `${shots}/31-chronos-estante.png`, fullPage: true });

  // La búsqueda no distingue tildes ni mayúsculas.
  await page.getByLabel('Buscar por título, autor, ISBN o etiqueta').fill('ESTRATEGIA');
  await expect(portadas).toHaveCount(1);
  await page.getByLabel('Buscar por título, autor, ISBN o etiqueta').fill('');

  await page.getByRole('button', { name: 'Voltear Estrategia de prueba' }).click();
  const primero = page.locator('[data-libro="L-libro-1"]');
  await expect(primero.getByText('Pregunta qué gana la otra parte.')).toBeVisible();
  await expect(primero.getByText('Pág. 84/200 · 42 %')).toBeVisible();
  if (shots) {
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${shots}/32-chronos-volteada.png` });
  }
  await primero.getByRole('link', { name: 'Abrir ficha' }).click();

  await expect(page.getByRole('heading', { name: 'Estrategia de prueba', level: 1 })).toBeVisible();
  await expect(page.getByText('Una tesis sintética para probar la ficha.')).toBeVisible();
  await expect(page.getByText(/Veredicto · 8\/10 · Leer solo los capítulos clave/)).toBeVisible();
  await expect(page.getByTestId('avance-texto')).toHaveText('42 % leído · pág. 84 de 200');
  if (shots) await page.screenshot({ path: `${shots}/33-chronos-ficha.png`, fullPage: true });

  await page.getByLabel('Voy en la página').fill('114');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('Avance guardado.')).toBeVisible();
  await expect(page.getByTestId('avance-texto')).toHaveText('57 % leído · pág. 114 de 200');
  expect(enviados.avance[0]).toMatchObject({ pagina: '114' });

  await page.getByRole('radio', { name: 'Idea principal' }).click();
  await page.getByLabel('Texto de la nota').fill('Antes de proponer, preguntar qué resultado espera el aliado.');
  await page.getByRole('button', { name: 'Guardar nota' }).click();
  await expect(page.getByText('Nota guardada.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('list', { name: 'Notas guardadas' }).getByText('Antes de proponer, preguntar qué resultado espera el aliado.')).toBeVisible();
  await expect(page.getByLabel('Texto de la nota')).toHaveValue('');

  await page.getByRole('link', { name: '← Biblioteca' }).click();
  await page.getByRole('link', { name: '← Mi espacio' }).click();
  await expect(page.getByRole('heading', { name: 'Mi espacio' })).toBeVisible();
});

test('una nota a medio escribir no se pierde al salir de la ficha', async ({ page }) => {
  await simularApi(page);
  await page.goto('/explorar/chronos?libro=L-libro-1');
  await page.getByLabel('Texto de la nota').fill('Borrador sin guardar');
  await page.goto('/explorar/chronos?libro=L-libro-1');
  await expect(page.getByLabel('Texto de la nota')).toHaveValue('Borrador sin guardar');
});

test('Chronos sin sesión invita a entrar y deja ver «Por descubrir»', async ({ page }) => {
  await page.goto('/explorar/chronos');
  await expect(page.getByText('Chronos es privado.')).toBeVisible();
  await expect(page.getByRole('link', { name: /Biblioteca semanal/ })).toBeVisible();
});
