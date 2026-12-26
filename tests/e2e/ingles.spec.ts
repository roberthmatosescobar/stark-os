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
      act('a1', 'eleccion', 'lengua', 'vocabulary', 45, { tecnica: 'bloques', ilustracion: 'mano', instruccion: { en: 'Choose the correct greeting.', es: 'Elige el saludo correcto.' }, guiada: [{ id: '1', enunciado: 'Son las 9 a. m.', opciones: ['Good morning', 'Good night'], correcta: 0, explicacion: 'Morning = mañana.', ilustracion: 'reloj:9' }] }),
      act('a2', 'escribir', 'lengua', 'grammar', 45, { guiada: [{ id: '1', enunciado: 'Soy de Lima.', respuestas: ["I'm from Lima"], pista: 'I am from…' }] }),
    ] },
    { id: 'escucha', nombre: 'Bloque de escucha', minutos: 30, actividades: [act('b1', 'shadowing', 'fluidez', 'pronunciation', 30, { frases: ['Nice to meet you.'] })] },
    { id: 'comunicacion', nombre: 'Bloque de comunicación', minutos: 60, actividades: [act('c1', 'produccion', 'output', 'writing', 60, { modo: 'escribir', consigna: 'Preséntate', claves: ["I'm", 'from'], min_palabras: 4 })] },
  ],
  tarjetas: [{ id: 't1', es: 'Mucho gusto.', en: ['Nice to meet you'] }, { id: 't2', es: 'Código postal', en: ['postcode'], us: 'zip code' }],
  variante: 'en-GB',
  kit: { verbos: [{ verbo: 'be', formas: ["I'm", "you're"], ejemplo: "I'm from Lima.", es: 'ser / estar' }], consejo: 'Aprende cada saludo como un bloque.', usalo_hoy: 'Di «Good evening» al llegar.' },
  errores_tipicos: [{ mal: 'I have 30 years.', bien: "I'm 30.", por_que: 'La edad va con be.' }],
  inmersion: [{ tipo: 'video', titulo: 'Meeting new people', fuente: 'British Council · LearnEnglish', url: 'https://learnenglish.britishcouncil.org/free-resources/speaking/a1/meeting-new-people', minutos: 10, tarea: 'Anota 3 frases.' }],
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
  await page.route('**/api/private/ingles/inmersion', async (route) => {
    enviados.inmersion = [...(enviados.inmersion ?? []), route.request().postDataJSON()];
    await route.fulfill({ json: { ok: true } });
  });
  await page.route('**/api/private/ingles/tarjeta/**', (route) => route.fulfill({ json: { ok: true, correcto: true, respuestas: ['Nice to meet you'], vence: '2026-12-24', otra_vez_hoy: false } }));
  return enviados;
}

test('desde Formación se abre la academia, con su propia barra, y se hace una clase', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  const enviados = await simularApi(page);
  await page.goto('/aprender');
  await page.getByRole('link', { name: /Stark English Academy/ }).click();
  await expect(page.getByRole('heading', { name: 'Lección de prueba' })).toBeVisible();
  // La barra global de STARK OS sigue visible; las secciones de la academia van arriba.
  await expect(page.getByRole('navigation', { name: 'Navegación principal' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Secciones de la academia' });
  await expect(nav.getByRole('link')).toHaveText([/Clase/, /Ruta/, /Práctica/, /Progreso/]);
  await expect(page.getByText('Hoy con Pomodoro: 25 min (1 pomodoro)')).toBeVisible();
  // 0.25: kit de la clase (frases con la forma de EE. UU., verbos, consejo, «úsalo hoy», errores típicos) e inmersión.
  const kit = page.getByTestId('ingles-kit');
  await expect(kit).toContainText('Nice to meet you');
  await expect(kit).toContainText('en EE. UU.: zip code');
  await expect(kit).toContainText("I'm from Lima.");
  await expect(kit).toContainText('Úsalo hoy');
  await expect(kit).toContainText('I have 30 years.');
  const inm = page.getByTestId('ingles-inmersion');
  await expect(inm.getByRole('link', { name: 'Abrir ↗' })).toHaveAttribute('href', 'https://learnenglish.britishcouncil.org/free-resources/speaking/a1/meeting-new-people');
  await inm.getByRole('button', { name: 'Anotar 10 min' }).click();
  await expect(inm.getByRole('button', { name: '✓ Anotado' })).toBeVisible();
  expect(enviados.inmersion.at(-1)).toMatchObject({ minutos: 10, tipo: 'ver', detalle: 'ENG-A1-900 · Meeting new people' });
  await page.getByRole('button', { name: '⏱️ Estudiar con Pomodoro' }).click();
  expect(enviados.pomodoro.at(-1)).toMatchObject({ tipo: 'enfoque', clase_id: 'ENG-A1-900' });
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/ingles-clase.png`, fullPage: true });

  // Elección: el servidor corrige; la técnica se explica en la misma actividad.
  await page.getByRole('link', { name: 'Empezar la clase' }).click();
  await expect(page.getByRole('heading', { name: 'Actividad a1' })).toBeVisible();
  await expect(page.getByTestId('ingles-tecnica')).toContainText('Aprender en bloques');
  // Instrucción en inglés (A1: con el español debajo) e ilustraciones.
  await expect(page.getByTestId('ingles-instruccion')).toContainText('Choose the correct greeting.');
  await expect(page.getByTestId('ingles-instruccion')).toContainText('Elige el saludo correcto.');
  await expect(page.getByRole('img', { name: 'Saludo con la mano' })).toBeVisible();
  await expect(page.getByRole('img', { name: /Reloj: 9:00 a\. m\., de día/ })).toBeVisible();
  // 0.24.2: el audio se descarga al abrir la actividad, antes de tocar «Escuchar» (en el iPhone así suena al primer toque).
  await expect.poll(() => enviados.voz?.length ?? 0).toBeGreaterThan(0);
  // Escuchar pide el audio al servidor (suena aunque el iPhone esté en silencio).
  await page.getByRole('button', { name: 'Escuchar a velocidad normal' }).first().click();
  await expect.poll(() => enviados.voz?.length ?? 0).toBeGreaterThan(0);
  // Voz británica por defecto (USIL enseña con Speakout).
  expect(enviados.voz).toContainEqual({ texto: 'Hello.', voz: 'gb-f' });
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
  // Acento de los audios: británico por defecto; se puede cambiar a EE. UU.
  const acento = page.getByRole('region', { name: 'Acento de los audios' });
  await expect(acento.getByRole('button', { name: 'Británico (USIL)' })).toHaveAttribute('aria-pressed', 'true');
  await acento.getByRole('button', { name: 'Estadounidense' }).click();
  expect(await page.evaluate(() => localStorage.getItem('stark-ingles-acento'))).toBe('us');
  // 0.25.1: «Revisar el audio» muestra qué voz del servidor funciona y por qué falla otra.
  await page.route('**/api/private/ingles/voz/probar', (route) =>
    route.fulfill({
      json: {
        ok: true, ai_configurado: true, aura_usada_hoy: 120, tope_aura: 3000, guardados: [],
        resultados: [
          { modelo: '@cf/deepgram/aura-2-en', ok: false, bytes: 0, ms: 300, error: 'aura-2-en respondió 400: bad request' },
          { modelo: '@cf/deepgram/aura-1', ok: true, bytes: 20480, ms: 400, error: null },
          { modelo: '@cf/myshell-ai/melotts', ok: true, bytes: 10240, ms: 500, error: null },
        ],
        ultimo_fallo: { modelo: '@cf/deepgram/aura-2-en', mensaje: 'respondió 400', momento: '2026-12-19T07:00:00Z' },
      },
    }),
  );
  await acento.getByRole('button', { name: 'Revisar el audio' }).click();
  const prueba = page.getByTestId('ingles-probar-audio');
  await expect(prueba).toContainText('✗ Aura-2 (voz principal, británica)');
  await expect(prueba).toContainText('aura-2-en respondió 400: bad request');
  await expect(prueba).toContainText('✓ Aura-1 (respaldo)');
  await expect(prueba).toContainText(/Voz principal usada hoy: 120 de 3.000 caracteres/);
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

test('el laboratorio de inglés está debajo del curso en Formación: menú de ejercicios con su explicación', async ({ page }) => {
  await simularApi(page);
  await page.goto('/aprender');
  await page.getByRole('link', { name: /Laboratorio de inglés/ }).click();
  await expect(page.getByRole('heading', { name: 'Laboratorio de inglés' })).toBeVisible();
  const menu = page.getByRole('list', { name: 'Ejercicios' });
  await expect(menu.getByRole('button')).toHaveCount(9);
  await expect(page.getByRole('region', { name: 'Subtítulos en vivo' })).toContainText('envía tu audio a Apple');
  await expect(page.getByRole('checkbox', { name: /Subtítulos en vivo/ })).not.toBeChecked();
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/ingles-laboratorio.png`, fullPage: true });
  await menu.getByRole('button', { name: /Speaking libre/ }).click();
  await expect(page.getByTestId('lab-explicacion')).toContainText('Piensa 20 segundos');
  await page.getByRole('button', { name: 'Describe tu día' }).click();
  await expect(page.getByLabel(/Tema/)).toHaveValue('Describe your typical day');
  await expect(page.getByRole('button', { name: /Grabar \(hasta 2 min\)/ })).toBeVisible();
  await page.getByRole('button', { name: '← Laboratorio' }).click();
  await menu.getByRole('button', { name: /Ejercicios orales/ }).click();
  await expect(page.getByRole('region', { name: 'Ejercicios de tus clases' })).toContainText('Actividad b1');
  await page.getByRole('button', { name: '← Laboratorio' }).click();
  await menu.getByRole('button', { name: /Tus tomas/ }).click();
  await expect(page.getByRole('region', { name: 'Historial' })).toContainText("Corregido: I'm from Lima.");
  await expect(page.getByRole('navigation', { name: 'Navegación principal' })).toBeVisible();
});

test('0.24.2: el audio suena con un solo toque, aunque todavía no estuviera descargado', async ({ page }) => {
  await simularApi(page);
  // WAV de silencio de 0,3 s como «audio del servidor», con demora para que el primer toque llegue antes que el audio.
  const wav = (() => {
    const n = 4800;
    const b = Buffer.alloc(44 + n * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
    return b;
  })();
  await page.unroute('**/api/private/ingles/voz');
  await page.route('**/api/private/ingles/voz', async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.fulfill({ status: 200, body: wav, headers: { 'Content-Type': 'audio/mpeg' } });
  });
  await page.addInitScript(() => {
    (window as any).__reproducidos = [];
    const original = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      (window as any).__reproducidos.push(this.src);
      return original.call(this);
    };
  });
  await page.goto('/explorar/ingles?leccion=ENG-A1-900&actividad=a1');
  await page.getByRole('button', { name: 'Escuchar a velocidad normal' }).first().click();
  // Un solo toque: primero el silencio que desbloquea iOS y, al llegar, el audio real.
  await expect.poll(() => page.evaluate(() => new Set((window as any).__reproducidos).size), { timeout: 5000 }).toBe(2);
  // Ya descargado: el siguiente toque reproduce directo, sin silencio previo.
  await expect(page.getByRole('button', { name: 'Escuchar a velocidad normal' }).first()).toHaveText('▶ Escuchar', { timeout: 5000 });
  const antes = await page.evaluate(() => (window as any).__reproducidos.length);
  await page.getByRole('button', { name: 'Escuchar a velocidad normal' }).first().click();
  await expect.poll(() => page.evaluate(() => (window as any).__reproducidos.length)).toBe(antes + 1);
});
