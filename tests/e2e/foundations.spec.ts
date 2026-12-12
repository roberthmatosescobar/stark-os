import { expect, test, type Page } from '@playwright/test';
// @ts-expect-error módulo JS de pruebas
import { TEST_ENROLL_CODE } from '../server.mjs';

const shots = process.env.SHOTS_DIR;

async function withVirtualAuthenticator(page: Page) {
  // Autenticador de plataforma con verificación de usuario: equivale a Face ID en pruebas automáticas.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

test.describe.configure({ mode: 'serial' });

test('identidad: logo centrado, eslogan y barra inferior en el orden aprobado', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hoy', level: 1 })).toBeVisible();
  await expect(page.getByText('Tu sistema personal de inteligencia')).toBeVisible();

  const logo = await page
    .getByRole('link', {
      name: /STARK OS Tu sistema personal de inteligencia/,
    })
    .boundingBox();
  const viewport = page.viewportSize()!;
  expect(Math.abs(logo!.x + logo!.width / 2 - viewport.width / 2)).toBeLessThan(4);

  const nav = page.getByRole('navigation', { name: 'Navegación principal' });
  const labels = await nav.getByRole('link').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? e.textContent?.trim()));
  expect(labels).toEqual(['Hoy', 'Inteligencia', 'JARVIS, Mi asistente IA', 'CAENE', 'Mi espacio']);

  const jarvis = await nav.getByRole('link', { name: 'JARVIS, Mi asistente IA' }).boundingBox();
  expect(Math.abs(jarvis!.x + jarvis!.width / 2 - viewport.width / 2)).toBeLessThan(4);

  await expect(page.getByRole('heading', { name: 'Pendientes de hoy' })).toBeVisible();
  await expect(page.getByText('Tus pendientes son privados.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver la edición' })).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/inicio.png` });
  await page.getByRole('link', { name: 'Ver la edición' }).click();
  await expect(page.getByRole('heading', { name: 'Panorama estratégico' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Edición del día' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Inteligencia' })).toHaveAttribute('aria-current', 'page');
});

test('CAENE público: áreas, oportunidades y privado bajo passkey', async ({ page }) => {
  await page.goto('/caene');
  const areas = page.getByRole('group', { name: 'Áreas de CAENE' });
  for (const area of ['Legal', 'Administrativo', 'Financiero', 'Tecnológico', 'Oportunidades']) await expect(areas.getByRole('button', { name: area, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Noticias · Legal' })).toBeVisible();
  await expect(page.locator('article').first()).toBeVisible();
  await expect(page.getByText('La vigilancia y los informes semanales son privados')).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/caene.png` });
  await areas.getByRole('button', { name: 'Oportunidades' }).click();
  await expect(page).toHaveURL(/area=oportunidades/);
  await expect(page.getByText(/ProInnóvate abre convocatoria/).first()).toBeVisible();
  await areas.getByRole('button', { name: 'Normativa IA' }).click();
  await expect(page.getByRole('heading', { name: 'Cómo va el Perú en normativa de IA' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Fases de la normativa de IA' })).toContainText('Ley N.° 31814');
  await expect(page.getByText('Aprueban lineamientos de prueba sobre inteligencia artificial')).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/caene-normativa.png`, fullPage: true });
});

test('privado sin sesión: datos restringidos', async ({ page }) => {
  await page.goto('/privado');
  await expect(page.getByText('Datos restringidos.')).toBeVisible();
  await expect(page.getByTestId('private-note')).toHaveCount(0);
});

test('alta con passkey, datos privados, cierre e inicio de sesión', async ({ page }) => {
  await withVirtualAuthenticator(page);
  await page.goto('/perfil');
  await page.getByLabel('Código de alta').fill(TEST_ENROLL_CODE);
  await page.getByRole('button', { name: 'Crear passkey' }).click();
  await expect(page.getByText('Guarda estos códigos de recuperación ahora.')).toBeVisible();
  await expect(page.locator('li.font-mono, ul.font-mono li')).toHaveCount(8);
  if (shots) await page.screenshot({ path: `${shots}/perfil-codigos.png` });
  await page.getByRole('button', { name: 'Ya los guardé' }).click();

  await page.getByRole('link', { name: /Ver datos privados/ }).click();
  await expect(page.getByTestId('private-note')).toContainText('FIXTURE-PRIVADO-0.1');
  if (shots) await page.screenshot({ path: `${shots}/privado-con-sesion.png` });

  await page.goto('/perfil');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('button', { name: 'Entrar con passkey' })).toBeVisible();
  await page.goto('/privado');
  await expect(page.getByText('Datos restringidos.')).toBeVisible();

  await page.goto('/perfil');
  await page.getByRole('button', { name: 'Entrar con passkey' }).click();
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
  await page.goto('/privado');
  await expect(page.getByTestId('private-note')).toContainText('FIXTURE-PRIVADO-0.1');

  // Seguimientos (0.3): privados, desde la campana de la cabecera.
  await page.goto('/inteligencia');
  await page.getByRole('link', { name: /^Seguimientos/ }).click();
  await page.getByRole('button', { name: '+ OpenAI' }).click();
  await expect(page.getByText('Ahora sigues «OpenAI».')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Temas que sigues' })).toContainText('OpenAI');
  await expect(page.getByText(/^(Nueva)?Por: OpenAI/).first()).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/03-seguimientos.png` });
  await page.getByRole('button', { name: 'Dejar de seguir OpenAI' }).click();
  await expect(page.getByText('Dejaste de seguir «OpenAI».')).toBeVisible();

  // Academia (0.4): progreso y notas privados.
  await page.goto('/explorar/academia?semana=1');
  await page.getByRole('checkbox', { name: 'Lo estudié' }).first().check();
  await expect(page.getByText('Marcado como hecho.')).toBeVisible();
  await page.getByLabel('Mis notas y resultado (privado)').fill('Token: unidad mínima de texto.');
  await page.getByRole('button', { name: 'Guardar nota' }).click();
  await expect(page.getByText('Nota guardada.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Mis notas y resultado (privado)')).toHaveValue('Token: unidad mínima de texto.');
  await expect(page.getByRole('checkbox', { name: 'Lo estudié' }).first()).toBeChecked();
  if (shots) await page.screenshot({ path: `${shots}/04-academia-semana.png` });
  await page.goto('/explorar');
  await expect(page.getByText('Laboratorio: 1 de 43 actividades completadas')).toBeVisible();
  // Diagnóstico privado: se guarda y se conserva al recargar.
  await page.goto('/explorar/academia');
  await page.getByLabel('Fundamentos de IA').fill('7');
  await expect(page.getByRole('list', { name: 'Puntaje por competencia' })).toContainText('7/10');
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.getByRole('list', { name: 'Puntaje por competencia' })).toContainText('7/10');
  await expect(page.getByRole('heading', { name: 'Portafolio de proyectos' })).toBeVisible();
  await page.goto('/explorar');
  await expect(page.getByRole('link', { name: 'Mi espacio' })).toHaveAttribute('aria-current', 'page');

  // JARVIS (0.5): pregunta con fuentes, desde la tarjeta, y traspaso.
  await page.goto('/inteligencia');
  const tarjeta = page.locator('article').first();
  await tarjeta.getByRole('button', { name: /^Ampliar/ }).click();
  await tarjeta.getByRole('link', { name: /^Profundizar con JARVIS/ }).click();
  await expect(page.getByRole('heading', { name: 'JARVIS', level: 1 })).toBeVisible();
  await expect(page.getByText('Profundizando en')).toBeVisible();
  await page.getByRole('button', { name: '¿Qué significa esto para mi trabajo?' }).click();
  await expect(page.getByRole('region', { name: 'Respuesta de JARVIS' })).toContainText('Respuesta de prueba basada en la nota');
  await expect(page.getByRole('link', { name: /^Fuente 1:/ })).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/07-jarvis.png`, fullPage: true });
  await page.getByRole('button', { name: 'Guardar en memoria' }).click();
  await expect(page.getByText('Guardado en tu memoria privada.')).toBeVisible();

  // CAENE (0.6): vigilancia privada e informe semanal por área.
  await page.goto('/caene?area=financiero');
  await page.getByLabel('Organización a vigilar').fill('Indecopi');
  await page.getByLabel('Tipo de relación').selectOption('regulador');
  await page.getByRole('button', { name: 'Vigilar' }).click();
  await expect(page.getByText('Ahora vigilas «Indecopi».')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Organizaciones vigiladas' })).toContainText('Regulador');
  await page.getByRole('button', { name: 'Generar informe' }).click();
  await expect(page.getByRole('heading', { name: 'Informe semanal · Financiero' })).toBeVisible();
  await expect(page.getByText(/Motor esencial|Analizado por Gemini/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Profundizar en Claude' })).toBeVisible();
  if (shots)
    await page.screenshot({
      path: `${shots}/08-caene-privado.png`,
      fullPage: true,
    });

  // 0.7: compartir a STARK OS, intereses y guardados sin conexión.
  await page.goto('/compartir?url=https%3A%2F%2Fejemplo.invalid%2Findecopi-multas&title=Indecopi%20cambia%20sus%20multas');
  await expect(page.getByText('Guardado en tu bandeja.')).toBeVisible();
  await expect(page).toHaveURL(/\/compartir$/);
  await expect(page.getByRole('link', { name: 'Indecopi cambia sus multas' })).toBeVisible();
  await expect(page.getByText(/Notas relacionadas en STARK OS/)).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/09-compartir.png`, fullPage: true });

  await page.goto('/perfil');
  await expect(page.getByRole('heading', { name: 'Tus intereses' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Copiar mis guardados a este iPhone' }).check();
  if (shots) await page.screenshot({ path: `${shots}/10-perfil-conectado.png`, fullPage: true });
  await page.goto('/inteligencia');
  const primera = page.locator('article').first();
  await primera.getByRole('button', { name: /^Ampliar/ }).click();
  await primera.getByRole('button', { name: 'Guardar' }).click();
  await expect(primera.getByText('Guardada. Está en Inteligencia › Guardados.')).toBeVisible();
  await page.getByRole('link', { name: /^Guardados/ }).click();
  await expect(page.getByRole('heading', { name: 'Mis guardados' })).toBeVisible();
  await expect(page.locator('article')).toHaveCount(1);
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Inteligencia' }).click();
  await page.context().setOffline(true);
  await page.getByRole('link', { name: /^Guardados/ }).click();
  await expect(page.getByText('Sin conexión: ves lo último que se guardó en tu iPhone.')).toBeVisible();
  await expect(page.getByText(/Sin conexión: tu copia en este iPhone/)).toBeVisible();
  await expect(page.locator('article')).toHaveCount(1);
  if (shots) await page.screenshot({ path: `${shots}/11-sin-conexion.png` });
  await page.context().setOffline(false);

  // Banco de ideas: desde el reverso de una nota y desde un caso real, con comentario y evidencia de publicación.
  await page.goto('/inteligencia');
  const conIdea = page.locator('article').first();
  const tituloIdea = (await conIdea.locator('h3').first().textContent())!.trim();
  await conIdea.getByRole('button', { name: /^Ampliar/ }).click();
  await conIdea.getByRole('button', { name: /^Llevar a Mis ideas/ }).click();
  await expect(conIdea.getByText('Guardada en Mi espacio › Mis ideas.')).toBeVisible();
  await page.goto('/explorar/casos');
  await page.locator('article').first().getByRole('button', { name: 'Guardar como idea' }).click();
  await expect(page.getByText('Guardada en Mi espacio › Mis ideas.')).toBeVisible();
  await page.goto('/explorar');
  await page.getByRole('link', { name: /Mis ideas/ }).click();
  await expect(page.getByRole('heading', { name: 'Mis ideas', level: 1 })).toBeVisible();
  await expect(page.locator('article')).toHaveCount(2);
  const idea = page.locator('article', { hasText: tituloIdea });
  await idea.getByLabel(/Tu comentario/).fill('La clave es medir antes de automatizar.');
  await idea.getByRole('button', { name: 'Guardar comentario' }).click();
  await expect(idea.getByText('Comentario guardado.')).toBeVisible();
  await expect(idea.getByRole('button', { name: 'Redactar borrador con JARVIS' })).toBeVisible();
  await idea.getByLabel(/Enlace del post publicado/).fill('https://www.linkedin.com/posts/ejemplo');
  await idea.getByRole('button', { name: 'Marcar publicada' }).click();
  await expect(idea.getByText('¡Publicada!')).toBeVisible();
  await expect(page.getByText('2 ideas · 1 post publicado')).toBeVisible();
  await page.getByLabel('Nueva idea desde cero').fill('Por qué los pilotos de IA no escalan');
  await page.locator('#destino-nueva').selectOption('conferencia');
  await page.getByRole('button', { name: 'Crear' }).click();
  await page.getByRole('group', { name: 'Destino' }).getByRole('button', { name: /Conferencia/ }).click();
  await expect(page.locator('article')).toHaveCount(1);
  await expect(page.locator('article').getByRole('button', { name: /Redactar/ })).toHaveCount(0);
  if (shots) await page.screenshot({ path: `${shots}/12-ideas.png`, fullPage: true });
});

test('el código de alta ya usado no reabre el alta', async ({ request }) => {
  const state = await (await request.get('/api/auth/state')).json();
  expect(state.enrollmentOpen).toBe(false);
  const res = await request.post('/api/auth/enroll/options', {
    data: { code: TEST_ENROLL_CODE },
    headers: { Origin: 'http://localhost:8792' },
  });
  expect(res.status()).toBe(403);
});

test('diagnóstico sin entradas privadas en caché', async ({ page }) => {
  await page.goto('/diagnostico');
  await expect(page.getByTestId('diag-private-cache')).toHaveText('Ninguna entrada privada ni de autenticación en caché.');
  if (shots) await page.screenshot({ path: `${shots}/diagnostico.png` });
});
