import { expect, test, type Page } from '@playwright/test';

// Stark English Academy 0.27 (entrega 3): cuaderno, lecturas graduadas, Plan B, guía de etapas, recordatorios,
// respaldo, muestras de voz con su panel y resumen semanal. API interceptada; contenido sintético.
test.use({ serviceWorkers: 'block' });

const ej = { en: 'Hello.', es: 'Hola.', nota: '' };
const leccion = {
  id: 'ENG-A1-900', version: '1.0', nivel: 'A1', curso: 'English I', unidad: '1A', semana: 1, dia: 1, titulo: 'Lección de prueba', meta: 'Presentarte', fuente: 'Sintética.',
  bloques: [{ id: 'academico', nombre: 'Bloque académico', minutos: 90, actividades: [{ id: 'a1', tipo: 'eleccion', practica: 'lengua', habilidad: 'vocabulary', titulo: 'Actividad a1', minutos: 90, objetivo: 'o', ensenanza: 'e', ejemplo: ej, ejemplo2: ej, pista: 'p', solucion: 's', evidencia: 'v', guiada: [] }] }],
  tarjetas: [{ id: 't1', es: 'Mucho gusto.', en: ['Nice to meet you'] }, { id: 't2', es: 'Buenos días.', en: ['Good morning'] }],
};

async function api(page: Page) {
  const enviados: Record<string, any[]> = { cuaderno: [], avisos: [], sesion: [], hecha: [] };
  let frases: any[] = [];
  await page.route('**/api/private/ingles', (r) =>
    r.fulfill({
      json: {
        ok: true, total_ms: 3_600_000, pomodoro_hoy: { minutos: 0, pomodoros: 0 },
        lecciones: [{ id: 'ENG-A1-900', version: '1.0', titulo: 'Lección de prueba', nivel: 'A1', semana: 1, dia: 1, minutos: 90, actividades: 1, hechas: 0 }],
        cursor: null, hoy: { fecha: '2026-12-21', plan: [90, 30, 60], por_bloque: {} }, semana: { desde: '2026-12-21', por_tipo: {}, total: 0, inmersion_min: 0 },
        plan: { inicio: '2026-12-21', metaEnglishIV: '2027-06-14', horasSemana: 21, inmersionSemana: 7, dia_del_plan: 1, empieza_en: 0, resumen: { dias: 175, semanas: 25, horas: 525, inmersion: 175 } },
        repasos_hoy: 1, errores: { abiertos: 0, hoy: 0 }, sync: null, sync_configurado: true,
      },
    }),
  );
  await page.route('**/api/private/ingles/leccion/ENG-A1-900', (r) => r.fulfill({ json: { ok: true, leccion, progreso: {}, items: [], tomas: [] } }));
  await page.route('**/api/private/ingles/practica', (r) => r.fulfill({ json: { ok: true, hoy: '2026-12-21', tarjetas: [{ id: 'ENG-A1-900|t1', leccion_id: 'ENG-A1-900', es: 'Mucho gusto.', paso: 0, vence: '2026-12-21' }], futuras: { n: 0, proxima: null }, errores: [] } }));
  await page.route('**/api/private/ingles/progreso', (r) =>
    r.fulfill({ json: { ok: true, total_ms: 0, por_dia: {}, por_tipo: {}, balance: { total: 0, partes: null, falta: null }, por_habilidad: {}, primer_intento: [], errores_por_habilidad: [], habla_ms: 0, tomas: 0, inmersion: [], evaluacion: {} } }),
  );
  await page.route('**/api/private/ingles/voz', (r) => r.fulfill({ status: 503, json: { ok: false, error: 'sin_servicio', message: 'Sin voz en pruebas.' } }));
  await page.route('**/api/private/ingles/sesion', async (r) => (enviados.sesion.push(r.request().postDataJSON()), r.fulfill({ json: { ok: true } })));
  await page.route('**/api/private/ingles/cuaderno', async (r) => {
    if (r.request().method() === 'POST') {
      const b = r.request().postDataJSON();
      enviados.cuaderno.push(b);
      frases = [{ id: `f${frases.length + 1}aaaaaaaa`, en: b.en, es: b.es, nota: b.nota ?? null, origen: b.origen, repasar: !!b.es, creado: '2026-12-21T15:00:00Z' }, ...frases];
      return r.fulfill({ json: { ok: true, id: frases[0].id, repasar: !!b.es } });
    }
    return r.fulfill({ json: { ok: true, frases } });
  });
  await page.route('**/api/private/ingles/lecturas', (r) => r.fulfill({ json: { ok: true, lecturas: [{ id: 'LEC-A1-900', nivel: 'A1', titulo: 'A new job', tema: 'Trabajo', palabras: 60, veces: 0, mejor: null }] } }));
  await page.route('**/api/private/ingles/lectura/LEC-A1-900', (r) =>
    r.fulfill({
      json: {
        ok: true,
        lectura: {
          id: 'LEC-A1-900', version: '1', nivel: 'A1', titulo: 'A new job', tema: 'Trabajo', fuente: 'Texto original de prueba.',
          texto: 'Anna is from Manchester. She is a nurse at a big hospital.\n\nHer husband, Tom, is a teacher.', glosario: [{ en: 'nurse', es: 'enfermera' }],
          preguntas: [{ id: 'p1', enunciado: 'Where is Anna from?', opciones: ['London', 'Manchester'] }, { id: 'p2', enunciado: "What is Tom's job?", opciones: ['A teacher', 'A nurse'] }],
        },
      },
    }),
  );
  await page.route('**/api/private/ingles/lectura/LEC-A1-900/hecha', async (r) => {
    enviados.hecha.push(r.request().postDataJSON());
    await r.fulfill({ json: { ok: true, aciertos: 1, total: 2, resultado: [{ id: 'p1', correcta: 1, elegida: 1, explicacion: 'Anna is from Manchester.' }, { id: 'p2', correcta: 0, elegida: 1, explicacion: 'Tom is a teacher.' }] } });
  });
  await page.route('**/api/private/ingles/avisos', async (r) => {
    if (r.request().method() === 'POST') {
      const b = r.request().postDataJSON();
      enviados.avisos.push(b);
      return r.fulfill({ json: { ok: true, avisos: { activo: false, estudio: '19:00', repasos: '21:00', ...b } } });
    }
    return r.fulfill({ json: { ok: true, avisos: { activo: false, estudio: '19:00', repasos: '21:00' }, ntfy: true } });
  });
  await page.route('**/api/private/ingles/muestras', (r) =>
    r.fulfill({
      json: {
        ok: true, cada_dias: 14,
        muestras: [
          { cliente_id: 'm1', actividad_id: 'muestra-lectura', duracion_ms: 40000, habla_ms: 36000, pausas: 8, palabras: 70, reconocido: 82, ppm: 96, pausas_mitad: 6, muletillas: 0, texto: '…', creado: '2026-12-21T15:00:00Z' },
          { cliente_id: 'm2', actividad_id: 'muestra-habla', duracion_ms: 60000, habla_ms: 50000, pausas: 12, palabras: 80, reconocido: null, ppm: 84, pausas_mitad: 7, muletillas: 4, texto: '…', creado: '2026-12-21T15:05:00Z' },
          { cliente_id: 'm3', actividad_id: 'muestra-lectura', duracion_ms: 38000, habla_ms: 35000, pausas: 6, palabras: 70, reconocido: 91, ppm: 104, pausas_mitad: 3, muletillas: 0, texto: '…', creado: '2027-01-04T15:00:00Z' },
        ],
      },
    }),
  );
  await page.route('**/api/private/ingles/semanal', (r) =>
    r.fulfill({
      json: {
        ok: true,
        resumenes: [{
          semana: '2026-12-21', texto: 'Estudiaste 5 de 7 días.', foco: 'Dale más tiempo a escuchar.',
          datos: { semana: '2026-12-21', hasta: '2026-12-27', dias_con_estudio: 5, estudio_min: 820, plan_min: 1260, por_tipo_min: { lengua: 400, output: 300 }, inmersion_min: 120, tomas: 30, habla_min: 25, reconocido_medio: 84, muletillas: 9, primer_intento: { aciertos: 40, total: 52 }, errores_nuevos: 12, errores_cerrados: 5, tarjetas_repasadas: 33, lecturas: 3, conversaciones: 2 },
        }],
      },
    }),
  );
  return enviados;
}

test('Práctica: cuaderno de frases y lectura graduada corregida en el servidor', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  const enviados = await api(page);
  await page.goto('/explorar/ingles?tab=practica');
  const c = page.getByTestId('ingles-cuaderno');
  await c.getByLabel('Frase en inglés').fill("I'm here on business");
  await c.getByLabel('Significado en español').fill('Estoy aquí por trabajo');
  await c.getByRole('button', { name: 'Guardar frase' }).click();
  await expect(c).toContainText("I'm here on business");
  await expect(c).toContainText('✓ en repasos');
  expect(enviados.cuaderno[0]).toMatchObject({ en: "I'm here on business", es: 'Estoy aquí por trabajo', origen: 'manual', repasar: true });
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/ingles-cuaderno.png`, fullPage: true });

  await page.getByTestId('ingles-lecturas').getByRole('link', { name: /A new job/ }).click();
  await expect(page.getByRole('heading', { name: 'A new job' })).toBeVisible();
  const preguntas = page.getByRole('region', { name: 'Preguntas' });
  await preguntas.getByRole('button', { name: 'Manchester', exact: true }).click();
  await preguntas.getByRole('button', { name: 'A nurse', exact: true }).click();
  await page.getByRole('button', { name: 'Comprobar respuestas' }).click();
  await expect(page.getByRole('status')).toContainText('1 de 2 correctas');
  await expect(page.getByText('Tom is a teacher.')).toBeVisible();
  expect(enviados.hecha[0].respuestas).toEqual({ p1: 1, p2: 1 });
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/ingles-lectura.png`, fullPage: true });
  expect(errores).toEqual([]);
});

test('Plan B: tres pasos de 5 minutos desde la clase', async ({ page }) => {
  await api(page);
  await page.goto('/explorar/ingles');
  await page.getByTestId('ingles-planb-entrada').click();
  const pb = page.getByTestId('ingles-planb');
  await expect(pb.getByRole('heading', { name: 'Plan B · 15 min' })).toBeVisible();
  await expect(pb).toContainText('Mucho gusto.');
  await pb.getByRole('button', { name: 'Siguiente paso →' }).click();
  await expect(pb).toContainText('Nice to meet you');
  await pb.getByRole('button', { name: 'Siguiente paso →' }).click();
  await expect(pb.getByRole('button', { name: /Grabar 1 minuto/ })).toBeVisible();
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/ingles-planb.png`, fullPage: true });
});

test('Ruta: guía de etapas, recordatorios y respaldo', async ({ page }) => {
  const enviados = await api(page);
  await page.goto('/explorar/ingles?tab=ruta');
  const g = page.getByTestId('ingles-etapas');
  await expect(g.locator('details[open]')).toContainText('tu etapa');
  await expect(g.locator('details[open]')).toContainText('present simple y present continuous');
  await expect(g).toContainText('Consejo de Europa');
  await page.getByRole('checkbox', { name: 'Activar recordatorios de inglés' }).check();
  await expect.poll(() => enviados.avisos.length).toBe(1);
  expect(enviados.avisos[0]).toEqual({ activo: true });
  await expect(page.getByRole('region', { name: 'Respaldo de grabaciones' })).toContainText('iCloud Drive');
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/ingles-ruta-etapas.png`, fullPage: true });
});

test('Progreso: resumen semanal con cifras medidas y panel de voz', async ({ page }) => {
  await api(page);
  await page.goto('/explorar/ingles?tab=progreso');
  const s = page.getByTestId('ingles-semanal');
  await expect(s).toContainText('Estudiaste 5 de 7 días.');
  await expect(s).toContainText('Clase: 820 de 1260 min');
  const v = page.getByTestId('ingles-panel-voz');
  await expect(v).toContainText('Palabras reconocidas');
  await expect(v).toContainText('(+9 desde la 1.ª)');
  await expect(v.getByRole('img', { name: /Velocidad/ }).first()).toBeVisible();
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/ingles-progreso-voz.png`, fullPage: true });
});

test('Laboratorio: toma larga con estructura y muestra de voz con texto fijo', async ({ page }) => {
  await api(page);
  await page.route('**/api/private/ingles/laboratorio', (r) => r.fulfill({ json: { ok: true, tomas: [] } }));
  await page.goto('/explorar/ingles/laboratorio');
  await page.getByRole('list', { name: 'Ejercicios' }).getByRole('button', { name: /Toma larga/ }).click();
  await expect(page.getByText(/^Estructura sugerida \(/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Grabar (3 a 5 min)' })).toBeVisible();
  await page.goto('/explorar/ingles/laboratorio?ej=muestra');
  await expect(page.getByRole('heading', { name: /Muestra de voz/ })).toBeVisible();
  await expect(page.getByText(/I'd like to tell you about my week/)).toBeVisible();
});
