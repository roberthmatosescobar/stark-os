import { expect, test, type Page } from '@playwright/test';

// Chronos (0.29): resumen extenso con «Escuchar», plan enviado a ARC, guía para enseñar y repaso espaciado.
// Todo sintético y con la API interceptada; la voz del navegador se reemplaza por una falsa que anota lo que leería.
test.use({ serviceWorkers: 'block' });
const shots = process.env.SHOTS_DIR;
const ahora = '2026-12-22T15:00:00.000Z';

const libro = {
  id: 'CH-PRUEBA', titulo: 'Estrategia de prueba', subtitulo: null, autor: 'Elena Prueba', edicion: null, isbn: null, idioma: null, area: 'estudios', etiquetas: [],
  formato: 'otro', paginas_total: null, pagina_actual: 0, ronda: 1, estado: 'pendiente', paquete_id: 'CH-PRUEBA', tiene_portada: false, ultima_lectura: null,
  archivado: null, borrado: null, creado: ahora, actualizado: ahora, colecciones: [], idea: null, n_notas: 0, n_ideas: 1,
};
const paquete = {
  formato: 'stark-chronos-libro/1', id: 'CH-PRUEBA', version: '1.1', libro: { titulo: 'Estrategia de prueba', autor: 'Elena Prueba' },
  tesis: 'Una tesis sintética.',
  resumen: 'Resumen de una página. Tiene dos oraciones.',
  resumen_extenso: [
    { n: '1', titulo: 'El problema', texto: 'Primer párrafo del capítulo uno.\n\nSegundo párrafo del capítulo uno.', te_llevas: 'Mira el sistema antes que la meta.' },
    { n: '2', titulo: 'La solución', texto: 'Texto del capítulo dos.' },
  ],
  plan: {
    nota: 'Un paso por semana.',
    pasos: [
      { id: 'p1', dia: 1, titulo: 'Registrar una semana', detalle: 'Anota cada hora.' },
      { id: 'p2', dia: 8, titulo: 'Elegir un hábito' },
      { id: 'p3', dia: 15, titulo: 'Revisar y ajustar' },
    ],
  },
  ensenar: { objetivo: 'Que salgan con un hábito elegido.', duracion_min: 45, publico: 'Equipo joven', puntos_clave: ['Sistemas antes que metas'], dinamica: [{ min: 10, paso: 'Abrir con una pregunta' }], preguntas: ['¿Qué te funcionó antes?'] },
  tarjetas: [
    { id: 't1', pregunta: '¿Pregunta uno?', respuesta: 'Respuesta uno.' },
    { id: 't2', pregunta: '¿Pregunta dos?', respuesta: 'Respuesta dos.' },
  ],
  citas: [{ texto: 'Una cita breve.', pagina: 'Cap. 5' }, { texto: 'Otra cita breve.', pagina: '41' }],
};

/** Abre una capa de la ficha por su título (el resumen incluye una flecha decorativa). */
const capaDe = (page: Page, titulo: string) => page.locator('details').filter({ has: page.locator('summary', { hasText: new RegExp(`^${titulo}`) }) });
async function abrir(page: Page, titulo: string) {
  await capaDe(page, titulo).locator('summary').click();
  return capaDe(page, titulo);
}

async function preparar(page: Page) {
  await page.addInitScript(() => {
    const dichos: string[] = [];
    (window as any).__dichos = dichos;
    const falso = {
      speaking: false,
      paused: false,
      getVoices: () => [{ lang: 'es-MX', name: 'Prueba', default: true, localService: true, voiceURI: 'x' }],
      speak(u: any) {
        dichos.push(u.text);
        setTimeout(() => u.onend?.({}), 10);
      },
      cancel() {},
      pause() {},
      resume() {},
      addEventListener() {},
      removeEventListener() {},
    };
    Object.defineProperty(window, 'speechSynthesis', { value: falso, configurable: true });
    (window as any).SpeechSynthesisUtterance = class {
      text: string;
      lang = '';
      rate = 1;
      voice: unknown = null;
      onend: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      constructor(t: string) {
        this.text = t;
      }
    };
  });
  const enviados: { plan: any[]; repaso: any[] } = { plan: [], repaso: [] };
  const planEnviado: any[] = [];
  let cola = paquete.tarjetas.map((t) => ({ paquete_id: 'CH-PRUEBA', libro_id: 'CH-PRUEBA', libro_titulo: libro.titulo, tarjeta_id: t.id, pregunta: t.pregunta, respuesta: t.respuesta, idea: null, nueva: true }));
  const medicion = () => {
    const a = enviados.repaso.filter((r) => r.resultado === 'sin_ayuda').length;
    const n = enviados.repaso.length;
    return { aciertos: a, intentos: n, porcentaje: n ? Math.floor((100 * a) / n) : null };
  };
  const resumen = () => ({ pendientes: cola.length, vencidas: 0, nuevas_hoy: cola.length, en_repaso: enviados.repaso.length, total: 2, medicion: { dias7: medicion(), dias30: medicion() } });
  await page.route('**/api/private/chronos', (r) =>
    r.fulfill({ json: { ok: true, libros: [libro], colecciones: [], semana: { desde: '2026-12-16', paginas: 0, sesiones: 0, dias: 0 }, notas: 0, repaso: resumen(), sync: null, sync_configurado: true } }),
  );
  await page.route(/\/api\/private\/chronos\/libro\/[^/]+$/, (r) =>
    r.fulfill({
      json: {
        ok: true, libro, paquete: { version: '1.1', origen: 'paquete', datos: paquete }, notas: [], sesiones: [], paginas_leidas: 0, plan_enviado: planEnviado,
        repaso: { pendientes: cola.length, en_repaso: enviados.repaso.length, total: 2 },
      },
    }),
  );
  await page.route(/\/api\/private\/chronos\/libro\/[^/]+\/plan$/, (r) => {
    const b = r.request().postDataJSON();
    enviados.plan.push(b);
    for (const id of b.pasos) planEnviado.push({ paso_id: id, aviso_id: `a-${id}`, evento: `${b.inicio}T13:00:00.000Z` });
    r.fulfill({ json: { ok: true, creados: b.pasos.length, ya_enviados: 0, enviados: planEnviado } });
  });
  await page.route(/\/api\/private\/chronos\/repaso(\?.*)?$/, (r) => {
    if (r.request().method() === 'POST') {
      const b = r.request().postDataJSON();
      enviados.repaso.push(b);
      cola = cola.filter((t) => t.tarjeta_id !== b.tarjeta_id);
      return r.fulfill({ json: { ok: true, vence: '2026-12-23', intervalo: 1 } });
    }
    r.fulfill({ json: { ok: true, ...resumen(), cola, nuevas_sin_empezar: cola.length } });
  });
  return enviados;
}

test('resumen extenso por capítulo con «Escuchar», guía para enseñar y citas sin «p.» cuando no hay página', async ({ page }) => {
  await preparar(page);
  await page.goto('/explorar/chronos?libro=CH-PRUEBA');
  const capa = await abrir(page, 'Resumen extenso');
  await expect(capa.getByRole('heading', { name: /El problema/ })).toBeVisible();
  await expect(capa.getByText('Segundo párrafo del capítulo uno.')).toBeVisible();
  await expect(capa.getByText('Mira el sistema antes que la meta.')).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/34-chronos-resumen-extenso.png`, fullPage: true });

  await capa.getByRole('button', { name: '▶ Escuchar todo' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__dichos.join(' '))).toContain('Qué te llevas: Mira el sistema antes que la meta.');
  await expect.poll(() => page.evaluate(() => (window as any).__dichos.join(' '))).toContain('La solución. Texto del capítulo dos.');

  await abrir(page, 'Para enseñarlo');
  await expect(page.getByText('Que salgan con un hábito elegido.')).toBeVisible();
  await expect(page.getByText('45 minutos · Equipo joven')).toBeVisible();
  await expect(page.getByText('Abrir con una pregunta')).toBeVisible();

  await abrir(page, 'Citas');
  await expect(page.getByText('Cap. 5', { exact: true })).toBeVisible();
  await expect(page.getByText('p. 41', { exact: true })).toBeVisible();
  await expect(page.getByText('p. Cap. 5')).toHaveCount(0);
});

test('el plan se envía a ARC con los pasos elegidos, la fecha y la hora, y luego aparece como enviado', async ({ page }) => {
  const enviados = await preparar(page);
  await page.goto('/explorar/chronos?libro=CH-PRUEBA');
  await abrir(page, 'Plan de 15 días');
  await expect(page.getByText('Registrar una semana')).toBeVisible();
  await page.getByRole('checkbox', { name: /Revisar y ajustar/ }).uncheck();
  await page.getByLabel('Empiezo el').fill('2027-01-04');
  await page.getByLabel('Aviso a las').fill('07:30');
  if (shots) await page.screenshot({ path: `${shots}/35-chronos-plan.png`, fullPage: true });
  await page.getByRole('button', { name: 'Enviar 2 pasos a ARC' }).click();
  await expect(page.getByText('Listo: 2 pasos quedaron en ARC.')).toBeVisible();
  expect(enviados.plan[0]).toEqual({ inicio: '2027-01-04', hora: '07:30', pasos: ['p1', 'p2'] });
  await expect(page.getByText(/✓ En ARC/)).toHaveCount(2);
  await expect(page.getByRole('checkbox', { name: /Registrar una semana/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Enviar 0 pasos a ARC' })).toBeDisabled();
  await page.getByRole('checkbox', { name: /Revisar y ajustar/ }).check();
  await expect(page.getByRole('button', { name: 'Enviar 1 paso a ARC' })).toBeEnabled();
});

test('repaso desde Inicio: muestra la pregunta, revela la respuesta, registra cómo te fue y cierra con el resultado', async ({ page }) => {
  const enviados = await preparar(page);
  await page.goto('/explorar/chronos');
  const repaso = page.getByRole('region', { name: 'Repaso de hoy' });
  await expect(repaso.getByText('2 tarjetas (0 para repasar, 2 nuevas)')).toBeVisible();
  await expect(repaso.getByText('Recuerdo en 7 días: Sin datos todavía')).toBeVisible();
  await repaso.getByRole('link', { name: 'Repasar' }).click();

  await expect(page.getByText('Tarjeta 1 de 2 · nueva')).toBeVisible();
  await expect(page.getByRole('heading', { name: '¿Pregunta uno?' })).toBeVisible();
  await expect(page.getByText('Respuesta uno.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ver respuesta' }).click();
  await expect(page.getByText('Respuesta uno.')).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/36-chronos-repaso.png`, fullPage: true });
  await page.getByRole('button', { name: 'Lo sabía sin ayuda' }).click();

  await expect(page.getByRole('heading', { name: '¿Pregunta dos?' })).toBeVisible();
  await page.getByRole('button', { name: 'Ver respuesta' }).click();
  await page.getByRole('button', { name: 'No lo sabía' }).click();

  await expect(page.getByRole('heading', { name: 'Repaso terminado' })).toBeVisible();
  await expect(page.getByText('Hoy: 1 de 2 sin ayuda. Las que fallaste vuelven mañana.')).toBeVisible();
  expect(enviados.repaso.map((r) => [r.tarjeta_id, r.resultado])).toEqual([
    ['t1', 'sin_ayuda'],
    ['t2', 'fallo'],
  ]);
  expect(new Set(enviados.repaso.map((r) => r.cliente_id)).size).toBe(2);

  await page.getByRole('button', { name: 'Progreso' }).click();
  await expect(page.getByText(/1 de 2 sin ayuda \(50 %\)/).first()).toBeVisible();
});
