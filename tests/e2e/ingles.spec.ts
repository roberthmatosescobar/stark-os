import { expect, test, type Page } from '@playwright/test';

// Stark English Academy (0.24): Formación → clase → actividad → práctica, con la API interceptada.
// La lección es sintética: el contenido real vive solo en el repositorio privado.
test.use({ serviceWorkers: 'block' });

const ej = { en: 'Hello.', es: 'Hola.', nota: '' };
const act = (id: string, tipo: string, practica: string, habilidad: string, minutos: number, extra: object) => ({
  id, tipo, practica, habilidad, titulo: `Actividad ${id}`, minutos, objetivo: `Objetivo ${id}`, ensenanza: 'Usa **I am** para presentarte.', ejemplo: ej, pista: 'Pista general', solucion: 'Solución general', ejemplo2: ej, evidencia: 'Evidencia', ...extra,
});
const leccion = {
  formato: 'stark-english/1', id: 'ENG-A1-900', version: '1.0', nivel: 'A1', curso: 'English I', unidad: '1A', semana: 1, dia: 1,
  titulo: 'Lección de prueba', meta: 'Presentarte', estado: 'prueba', fuente: 'Lección sintética de prueba.',
  bloques: [
    { id: 'academico', nombre: 'Bloque académico', minutos: 90, actividades: [
      act('a1', 'eleccion', 'lengua', 'vocabulary', 45, { tecnica: 'bloques', guiada: [{ id: '1', enunciado: 'Son las 9 a. m.', opciones: ['Good morning', 'Good night'], correcta: 0, explicacion: 'Morning = mañana.' }] }),
      act('a2', 'escribir', 'lengua', 'grammar', 45, { guiada: [{ id: '1', enunciado: 'Soy de Lima.', respuestas: ["I'm from Lima"], pista: 'I am from…' }] }),
    ] },
    { id: 'escucha', nombre: 'Bloque de escucha', minutos: 30, actividades: [act('b1', 'shadowing', 'fluidez', 'pronunciation', 30, { frases: ['Nice to meet you.'] })] },
    { id: 'comunicacion', nombre: 'Bloque de comunicación', minutos: 60, actividades: [act('c1', 'produccion', 'output', 'writing', 60, { modo: 'escribir', consigna: 'Preséntate', claves: ["I'm", 'from'], min_palabras: 4 })] },
  ],
  tarjetas: [{ id: 't1', es: 'Mucho gusto.', en: ['Nice to meet you'] }],
};

async function simularApi(page: Page) {
  const enviados: Record<string, any[]> = { intento: [], progreso: [], sesion: [], corregir: [], pomodoro: [], voz: [] };
  let progreso: Record<string, any> = {};
  await page.route('**/api/private/ingles', (route) =>
    route.fulfill({
      json: {
        ok: true, total_ms: 0, pomodoro_hoy: { minutos: 25, pomodoros: 1 },
        lecciones: [{ id: 'ENG-A1-900', version: '1.0', titulo: 'Lección de prueba', nivel: 'A1', semana: 1, dia: 1, minutos: 180, actividades: 4, hechas: Object.keys(progreso).length }],
        cursor: null,
        hoy: { fecha: '2026-12-21', plan: [90, 30, 60], por_bloque: {} },
        semana: { desde: '2026-12-21', por_tipo: {}, total: 0, inmersion_min: 45 },
        plan: { inicio: '2026-12-21', metaEnglishIV: '2027-06-14', horasSemana: 21, inmersionSemana: 7, dia_del_plan: 1, empieza_en: 0, resumen: { dias: 175, semanas: 25, horas: 525, inmersion: 175 } },
        repasos_hoy: 1, errores: { abiertos: 0, hoy: 0 }, sync: null, sync_configurado: true,
      },
    }),
  );
  await page.route('**/api/private/ingles/leccion/ENG-A1-900', (route) => route.fulfill({ json: { ok: true, leccion, progreso, items: [], tomas: [] } }));
  await page.route('**/api/private/ingles/intento', async (route) => {
    const b = route.request().postDataJSON();
    enviados.intento.push(b);
    const bien = b.respuesta.toLowerCase().includes("i'm from lima") || b.respuesta === '0';
    await route.fulfill({ json: { ok: true, correcto: bien, modo: b.ayuda ? 'asistido' : 'primero', error: bien ? null : { cerrado: false, aciertos: 0 }, solucion: bien ? null : "I'm from Lima", explicacion: null } });
  });
  await page.route('**/api/private/ingles/progreso', async (route) => {
    if (route.request().method() === 'POST') {
      const b = route.request().postDataJSON();
      enviados.progreso.push(b);
      if (b.estado === 'hecha') progreso = { ...progreso, [b.actividad_id]: { actividad_id: b.actividad_id, estado: 'hecha', item: 0, borrador: null, datos: null } };
      return route.fulfill({ json: { ok: true, tarjetas_nuevas: 0 } });
    }
    return route.fulfill({
      json: { ok: true, total_ms: 0, por_dia: {}, por_tipo: {}, balance: { total: 0, partes: null, falta: null }, por_habilidad: {}, primer_intento: [], errores_por_habilidad: [], habla_ms: 0, tomas: 0, inmersion: [], evaluacion: { listening: null, speaking: null } },
    });
  });
  await page.route('**/api/private/ingles/sesion', async (route) => {
    enviados.sesion.push(route.request().postDataJSON());
    await route.fulfill({ json: { ok: true } });
  });
  await page.route('**/api/private/ingles/corregir', async (route) => {
    enviados.corregir.push(route.request().postDataJSON());
    await route.fulfill({ json: { ok: true, correccion: { bien: 'Usaste I am.', marcas: [{ fragmento: 'I from Lima', tipo: 'gramatica', pista: 'Falta el verbo to be.' }], corregido: "I'm from Lima.", explicacion: 'El verbo no se omite.', siguiente: 'Repite.' } } });
  });
  await page.route('**/api/private/ingles/practica', (route) =>
    route.fulfill({ json: { ok: true, hoy: '2026-12-21', tarjetas: [{ id: 'ENG-A1-900|t1', leccion_id: 'ENG-A1-900', es: 'Mucho gusto.', paso: 0, vence: '2026-12-21' }], futuras: { n: 0, proxima: null }, errores: [] } }),
  );
  await page.route('**/api/private/pomodoro', (route) => route.fulfill({ json: { ok: true, ahora: new Date().toISOString(), activo: null, hoy: { pomodoros: 0, minutos: 0 }, ajustes: {} } }));
  await page.route('**/api/private/pomodoro/iniciar', async (route) => {
    enviados.pomodoro = [...(enviados.pomodoro ?? []), route.request().postDataJSON()];
    await route.fulfill({ status: 400, json: { ok: false, error: 'invalid', message: 'Prueba: no se inicia.' } });
  });
  await page.route('**/api/private/ingles/voz', async (route) => {
    enviados.voz = [...(enviados.voz ?? []), route.request().postDataJSON()];
    await route.fulfill({ status: 503, json: { ok: false, error: 'sin_servicio', message: 'Sin voz en pruebas.' } });
  });
  await page.route('**/api/private/ingles/laboratorio', (route) =>
    route.fulfill({ json: { ok: true, tomas: [{ id: 't1', cliente_id: 'c1', leccion_id: 'LIBRE', actividad_id: 'libre', item_id: null, ronda: null, duracion_ms: 9000, habla_ms: 7000, pausas: 2, texto: 'I am from Lima.', palabras: 4, faltan: [], correccion: { corregido: "I'm from Lima." }, creado: '2026-12-18T15:00:00Z' }] } }),
  );
  await page.route('**/api/private/ingles/tarjeta/**', (route) => route.fulfill({ json: { ok: true, correcto: true, respuestas: ['Nice to meet you'], vence: '2026-12-24', otra_vez_hoy: false } }));
  return enviados;
}

test('desde Formación se abre la academia, con su propia barra, y se hace una clase', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  const enviados = await simularApi(page);
  await page.goto('/explorar');
  await page.getByRole('link', { name: /Stark English Academy/ }).click();
  await expect(page.getByRole('heading', { name: 'Lección de prueba' })).toBeVisible();
  // La barra global de STARK OS sigue visible; las secciones de la academia van arriba.
  await expect(page.getByRole('navigation', { name: 'Navegación principal' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Secciones de la academia' });
  await expect(nav.getByRole('link')).toHaveText([/Clase/, /Ruta/, /Práctica/, /Progreso/]);
  await expect(page.getByText('Hoy con Pomodoro: 25 min (1 pomodoro)')).toBeVisible();
  await page.getByRole('button', { name: '⏱️ Estudiar con Pomodoro' }).click();
  expect(enviados.pomodoro.at(-1)).toMatchObject({ tipo: 'enfoque', clase_id: 'ENG-A1-900' });
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/ingles-clase.png`, fullPage: true });

  // Elección: el servidor corrige; la técnica se explica en la misma actividad.
  await page.getByRole('link', { name: 'Empezar la clase' }).click();
  await expect(page.getByRole('heading', { name: 'Actividad a1' })).toBeVisible();
  await expect(page.getByTestId('ingles-tecnica')).toContainText('Aprender en bloques');
  // Escuchar pide el audio al servidor (suena aunque el iPhone esté en silencio).
  await page.getByRole('button', { name: 'Escuchar a velocidad normal' }).first().click();
  await expect.poll(() => enviados.voz?.length ?? 0).toBeGreaterThan(0);
  expect(enviados.voz[0]).toEqual({ texto: 'Hello.' });
  await page.getByRole('button', { name: 'Good morning' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Correcto' })).toContainText('Morning = mañana.');
  await page.getByRole('button', { name: 'Terminar práctica' }).click();
  await page.getByRole('button', { name: 'Marcar como hecha' }).click();
  await expect(page.getByText('✓ Actividad hecha')).toBeVisible();

  // Escritura: un fallo muestra la respuesta esperada; la pista marca el intento como «con ayuda».
  await page.getByRole('link', { name: 'Siguiente actividad →' }).click();
  await expect(page.getByRole('button', { name: 'Marcar como hecha' })).toBeDisabled();
  await page.getByRole('button', { name: 'Pista' }).click();
  await expect(page.getByText('Este intento quedará como «con ayuda».')).toBeVisible();
  await page.getByLabel('Tu respuesta en inglés').fill('I from Lima');
  await page.getByRole('button', { name: 'Comprobar' }).click();
  await expect(page.getByText("Respuesta esperada: I'm from Lima")).toBeVisible();
  expect(enviados.intento.at(-1)).toMatchObject({ actividad_id: 'a2', item_id: '1', respuesta: 'I from Lima', ayuda: true });
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/ingles-actividad.png`, fullPage: true });

  // Producción escrita: JARVIS marca primero y la corrección se ve al pedirla.
  await page.goto('/explorar/ingles?leccion=ENG-A1-900&actividad=c1');
  await page.getByLabel('Tu texto en inglés').fill('Hello I from Lima');
  await expect(page.getByText("falta usar: I'm")).toBeVisible();
  await page.getByRole('button', { name: 'Revisar con JARVIS' }).click();
  const jarvis = page.getByTestId('ingles-jarvis');
  await expect(jarvis).toContainText('Falta el verbo to be.');
  await expect(jarvis).not.toContainText("I'm from Lima.");
  await jarvis.getByRole('button', { name: 'Ver la corrección' }).click();
  await expect(jarvis).toContainText("I'm from Lima.");
  expect(enviados.corregir[0]).toMatchObject({ actividad_id: 'c1', oral: false });
  // El tiempo se mide con la actividad en pantalla.
  expect(enviados.progreso.some((p) => p.actividad_id === 'c1')).toBe(true);
  expect(errores).toEqual([]);
});

test('Ruta, Práctica y Progreso muestran solo datos medidos y las técnicas con su fuente', async ({ page }) => {
  await simularApi(page);
  await page.goto('/explorar/ingles?tab=ruta');
  await expect(page.getByText('Hasta la meta: 25 semanas · 525 h de clase · 175 h de inmersión')).toBeVisible();
  await expect(page.getByText(/Fuente: Cambridge English/)).toBeVisible();
  await page.getByText('Shadowing', { exact: true }).click();
  await expect(page.getByText(/Shadowing for pronunciation/)).toBeVisible();
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/ingles-ruta.png` });

  await page.getByRole('navigation', { name: 'Secciones de la academia' }).getByRole('link', { name: /Práctica/ }).click();
  await expect(page.getByText('Mucho gusto.')).toBeVisible();
  await page.getByLabel('Respuesta en inglés').fill('Nice to meet you');
  await page.getByRole('button', { name: 'Comprobar' }).click();
  await expect(page.getByText('✓ Correcto')).toBeVisible();
  await expect(page.getByText('45 de 420 min')).toBeVisible();

  await page.getByRole('navigation', { name: 'Secciones de la academia' }).getByRole('link', { name: /Progreso/ }).click();
  await expect(page.getByText('Sin tiempo medido todavía.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Habilidades' })).toContainText('Listeningsin evaluar');
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/ingles-progreso.png` });
});

test('el laboratorio de inglés está debajo del curso en Formación y muestra práctica libre e historial', async ({ page }) => {
  await simularApi(page);
  await page.goto('/explorar');
  await page.getByRole('link', { name: /Laboratorio de inglés/ }).click();
  await expect(page.getByRole('heading', { name: 'Laboratorio de inglés' })).toBeVisible();
  await page.getByRole('button', { name: 'Describe tu día' }).click();
  await expect(page.getByLabel(/Tema/)).toHaveValue('Describe your typical day');
  await expect(page.getByRole('button', { name: /Grabar \(hasta 2 min\)/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Ejercicios de tus clases' })).toContainText('Actividad c1'.replace('c1', 'b1'));
  await expect(page.getByRole('region', { name: 'Historial' })).toContainText("Corregido: I'm from Lima.");
  await expect(page.getByRole('navigation', { name: 'Navegación principal' })).toBeVisible();
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/ingles-laboratorio.png`, fullPage: true });
});
