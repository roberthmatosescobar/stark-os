import { expect, test } from '@playwright/test';
// Recorre todas las pantallas con el servidor real y falla si hay errores de página, de consola o respuestas 5xx.
const rutas = ['/', '/arc', '/buscar', '/caene', '/caene/ia', '/compartir', '/diagnostico', '/aprender', '/aprender/consejo', '/explorar', '/explorar/ritmo', '/explorar/mark', '/explorar/bitacora', '/capturar', '/cierre', '/mostrar/laboratorio', '/mostrar/radar', '/mostrar/simulador', '/mostrar/mapa', '/mostrar/escalera', '/explorar/biblioteca', '/explorar/casos', '/explorar/catalogo', '/explorar/chronos', '/explorar/chronos?ver=biblioteca', '/explorar/chronos?ver=progreso', '/explorar/chronos?ver=datos', '/explorar/executive', '/explorar/executive/aula', '/explorar/executive/laboratorio', '/explorar/ia', '/explorar/ia/aula', '/explorar/ia/laboratorio', '/explorar/ideas', '/explorar/ingles', '/explorar/ingles/laboratorio', '/guardados', '/inteligencia', '/jarvis', '/mostrar', '/perfil', '/privado', '/radar', '/reactor', '/seguimientos', '/no-existe'];
for (const r of rutas)
  test(`sin errores: ${r}`, async ({ page }) => {
    const errores: string[] = [];
    page.on('pageerror', (e) => errores.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|status of 50[0-9]|status of 40[0-9]/.test(m.text())) errores.push(`console: ${m.text()}`); });
    page.on('response', (res) => { if (res.status() >= 500 && new URL(res.url()).pathname.startsWith('/api/')) errores.push(`HTTP ${res.status()} ${new URL(res.url()).pathname}`); });
    await page.goto(r);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(300);
    expect(errores, errores.join('\n')).toEqual([]);
  });
