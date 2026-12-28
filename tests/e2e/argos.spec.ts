import { expect, test } from '@playwright/test';

// ARGOS 0.34 · panel, organizaciones y ficha con expediente. Datos sintéticos (empresas y RUC ficticios).
test.use({ serviceWorkers: 'block' });
const shots = process.env.SHOTS_DIR;

const resumen = {
  ok: true,
  importado: true,
  corte: '2026-12-10',
  hoy: '2026-12-23',
  tc: 3.471,
  total: 1234567.89,
  anios: [2023, 2024, 2025, 2026].map((anio, i) => ({
    anio,
    soles: [300000, 420000, 380000, 134567.89][i],
    pen: 0,
    usd: 0,
    facturas: 10 + i,
    notas: i,
    por_emisor: { HIST: 0, CC: 100000 * (i + 1), CEE: 20000 },
    cartera: 5 + i,
  })),
  mismo_corte: [
    { anio: 2025, corte: '2025-12-10', soles: 350000 },
    { anio: 2026, corte: '2026-12-10', soles: 134567.89 },
  ],
  emisores: [
    { codigo: 'HIST', razon: 'Centro de Altos Estudios de Negocios y Economía S.A.C.', ruc: '20600170288', activa: false, facturas: 3, notas: 0, desde: '2019-01-01', hasta: '2021-01-01' },
    { codigo: 'CC', razon: 'Corporación CAENE S.A.C.', ruc: '20607075272', activa: true, facturas: 30, notas: 4, desde: '2021-09-29', hasta: '2026-12-10' },
    { codigo: 'CEE', razon: 'CAENE Educación Ejecutiva S.A.C.', ruc: '20609081229', activa: true, facturas: 8, notas: 1, desde: '2022-02-01', hasta: '2026-10-01' },
  ],
  certificado: true,
  incidencias: 0,
  cartera: {
    anio: 2026,
    total: 2,
    movimientos: [
      { grupo: '20000000001', nombre: 'Empresa Sintética Uno S.A.', estado: 'continúa' },
      { grupo: '20000000002', nombre: 'Empresa Sintética Dos S.A.C.', estado: 'primera vez en registros' },
      { grupo: '20000000003', nombre: 'Empresa Sintética Tres S.A.', estado: 'fuera del umbral' },
    ],
  },
  concentracion_top5: 61.4,
  ticket_promedio: 9612.5,
  organizaciones: 3,
  top: [{ grupo: '20000000001', nombre: 'Empresa Sintética Uno S.A.', soles: 80000 }],
  proximos: [{ id: 'o1', grupo: '20000000001', nombre: 'Empresa Sintética Uno S.A.', tipo: 'cobro', descripcion: 'Cuota sintética', fecha: '2027-01-09', monto: 1000, moneda: 'PEN', estado: 'sin_verificar', vencido: false }],
  documentos_pendientes: 3,
  revisiones: 0,
  sin_pdf: 0,
  ultima_importacion: null,
};
const ficha = {
  ok: true,
  grupo: '20000000001',
  nombre: 'EMPRESA SINTÉTICA UNO S.A.',
  rucs: ['20000000001'],
  org: { nombre_comercial: 'Sintética Uno', categoria: null, sector: null, tipo: 'empresa', notas: '2026 · Auspicio sintético.' },
  total: 110000,
  pen: 110000,
  usd: 0,
  anios: [
    { anio: 2022, soles: 30000, facturas: 1, notas: 0, cartera: true },
    { anio: 2026, soles: 80000, facturas: 1, notas: 0, cartera: true },
  ],
  primera: '2022-10-03',
  ultima: '2026-12-10',
  comprobantes: [
    { id: 'CC-E001-9', emisor: 'CC', fecha: '2026-12-10', ruc: '20000000001', cliente: 'X', moneda: 'PEN', total: 94400, igv: 14400, base: 80000, pdf: 'a'.repeat(64), notas: [],
      cobro: { estado: 'parcial', esperado: 94400, cobrado: 11328, falta: 83072, dias: 4, vence: '2026-12-20', detraccion: 11328, forma_pago: 'credito',
        evidencias: [{ id: 'e1', tipo: 'detraccion', monto: 11328, moneda: 'PEN', fecha: '2026-12-15', referencia: '900000001', confianza: 'alta', estado: 'detectado', archivo_sha: null, correo_id: null, fuente: 'Constancia de detracción (sintética.pdf, 15/12/2026)' }] } },
  ],
  documentos: [
    {
      id: 'd1',
      tipo: 'propuesta',
      titulo: 'Propuesta sintética 2026',
      estado: 'propuesto',
      fecha: '2026-07-22',
      vigencia_desde: '2026-05-15',
      vigencia_hasta: '2027-05-15',
      renovacion_automatica: 0,
      monto_c: 8000000,
      moneda: 'PEN',
      numero: null,
      comprobante_id: null,
      archivo_sha: 'b'.repeat(64),
      fuente: 'Correo sintético',
      notas: null,
    },
    { id: 'd2', tipo: 'contrato', titulo: 'Contrato firmado', estado: 'pendiente', fecha: null, vigencia_desde: null, vigencia_hasta: null, renovacion_automatica: null, monto_c: null, moneda: null, numero: null, comprobante_id: null, archivo_sha: null, fuente: 'Por ubicar en el correo', notas: null },
  ],
  obligaciones: [{ id: 'o1', parte: 'contraparte', tipo: 'cobro', descripcion: 'Cuota sintética', fecha: '2027-01-09', monto: 1000, moneda: 'PEN', estado: 'sin_verificar', evidencia: null }],
  contactos: [{ id: 'c1', nombre: 'Persona Sintética', cargo: null, correo: 'persona@ejemplo.test', telefono: null, fuente: 'Destinataria de la propuesta', notas: null }],
};

const PDF_MINIMO = (() => {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>'];
  let cuerpo = '%PDF-1.4\n';
  const pos: number[] = [];
  objs.forEach((o, i) => {
    pos.push(cuerpo.length);
    cuerpo += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = cuerpo.length;
  cuerpo += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${pos.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return cuerpo;
})();

test('ARGOS: resumen, organizaciones y ficha con expediente (estados del documento en palabras)', async ({ page }) => {
  await page.route('**/api/private/argos', (r) => r.fulfill({ json: resumen }));
  await page.route('**/api/private/argos/organizaciones*', (r) =>
    r.fulfill({ json: { ok: true, anio: 2026, total: 1, organizaciones: [{ grupo: '20000000001', nombre: 'Empresa Sintética Uno S.A.', rucs: ['20000000001'], clase: 'organizacion', total: 110000, anios: {}, facturas: 2, primera: '2022-10-03', ultima: '2026-12-10', estado: 'continúa', categoria: null }] } }),
  );
  await page.route('**/api/private/argos/org/20000000001', (r) => r.fulfill({ json: ficha }));
  await page.route(`**/api/private/argos/archivo/${'a'.repeat(64)}`, (r) => r.fulfill({ body: PDF_MINIMO, contentType: 'application/pdf' }));
  let editado: any = null;
  await page.route('**/api/private/argos/contacto', (r) => {
    editado = r.request().postDataJSON();
    return r.fulfill({ json: { ok: true, id: 'c1' } });
  });
  await page.route('**/api/private/argos/seguimiento', (r) =>
    r.fulfill({
      json: {
        ok: true,
        hoy: '2026-12-23',
        compromisos: [{ id: 'o1', grupo: '20000000001', nombre: 'Empresa Sintética Uno S.A.', descripcion: 'Pedir la OC sintética', fecha: '2026-12-10', monto: null, moneda: null, responsable: 'Socio Dos', nivel: 'critico' }],
        sin_respuesta: [{ hilo: 'h', asunto: 'Cotización sintética', de: 'ana@empresa.test', nombre: 'Empresa Sintética Uno S.A.', grupo: '20000000001', responsables: ['Socio Dos'], desde: '2026-12-15', dias_habiles: 6, nivel: 'atrasado' }],
        por_responsable: { 'Socio Dos': { atrasados: 0, criticos: 1, por_vencer: 0, sin_respuesta: 1 } },
        corrida: { inicio: '2026-12-23T12:00:00Z', fin: '2026-12-23T12:30:00Z', estado: 'ok' },
      },
    }),
  );
  await page.goto('/caene');
  await page.getByRole('link', { name: 'Abrir ARGOS' }).click();
  await expect(page.getByText('S/ 1,234,567.89')).toBeVisible();
  await expect(page.getByText('Es facturación, no cobranza.', { exact: false })).toBeVisible();
  await expect(page.getByText('Cuadra sin incidencias')).toBeVisible();
  await expect(page.getByText(/Abajo 61\.6 % frente a 2025/)).toBeVisible();
  await expect(page.getByText('1 críticos · 1 sin respuesta')).toBeVisible();
  await page.getByText('Socio Dos', { exact: true }).click();
  await expect(page.getByText(/Crítico: Pedir la OC sintética/)).toBeVisible();
  await expect(page.getByText(/Sin respuesta 6 días hábiles: «Cotización sintética»/)).toBeVisible();
  await page.getByRole('button', { name: /Fuera del umbral/i }).click();
  await expect(page.getByRole('link', { name: 'Empresa Sintética Tres S.A.' })).toBeVisible();
  await page.getByRole('button', { name: 'Ver como tabla' }).first().click();
  await expect(page.getByRole('cell', { name: 'S/ 420,000.00' })).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/argos-resumen.png`, fullPage: true });
  await page.getByRole('group', { name: 'Secciones de ARGOS' }).getByRole('button', { name: 'Organizaciones' }).click();
  await page.getByRole('link', { name: /Empresa Sintética Uno/ }).click();
  await expect(page.getByRole('heading', { name: 'Sintética Uno' })).toBeVisible();
  await expect(page.getByText('Propuesta', { exact: true })).toBeVisible();
  await expect(page.getByText('Pendiente de ubicar')).toBeVisible();
  await expect(page.getByText(/sin renovación automática/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Descargar CC-E001-9' })).toHaveAttribute('href', `/api/private/argos/archivo/${'a'.repeat(64)}?descargar=1`);
  await expect(page.getByText('Fuente: Destinataria de la propuesta')).toBeVisible();
  // El PDF se ve dentro de la app, con «Volver» (en el iPhone no había cómo regresar).
  await page.getByRole('link', { name: 'Ver CC-E001-9' }).click();
  const visor = page.getByRole('dialog', { name: 'CC-E001-9' });
  await expect(visor.getByRole('img', { name: 'Página 1 de 1' })).toBeVisible();
  await visor.getByRole('button', { name: 'Volver' }).click();
  await expect(visor).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Sintética Uno' })).toBeVisible();
  await page.getByRole('link', { name: 'Ver CC-E001-9' }).click();
  await page.goBack();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Sintética Uno' })).toBeVisible();
  await expect(page.getByText('Cobro parcial')).toBeVisible();
  await expect(page.getByText('Detracción depositada: S/ 11,328.00', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Registrar cobro de CC-E001-9' })).toBeVisible();
  await page.getByRole('button', { name: 'Editar cargo de Persona Sintética' }).click();
  await page.getByLabel('Cargo').fill('Jefa de Compras');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText(/^Jefa de Compras/)).toBeVisible();
  await expect(page.getByText(/^Cargo: ingresado por ti el/)).toBeVisible();
  expect(editado).toEqual({ id: 'c1', cargo: 'Jefa de Compras', telefono: null });
  if (shots) await page.screenshot({ path: `${shots}/argos-ficha.png`, fullPage: true });
});

test('ARGOS · Cobranza: lee los documentos pendientes, muestra lo vencido por empresa y deja confirmar un aviso', async ({ page }) => {
  await page.route('**/api/private/argos', (r) => r.fulfill({ json: resumen }));
  let pendientes = 1;
  let textos: any = null;
  let decision: any = null;
  await page.route('**/api/private/argos/textos/pendientes', (r) => r.fulfill({ json: { ok: true, total: pendientes, pendientes: pendientes ? [{ sha: 'c'.repeat(64), nombre: 'constancia.pdf' }] : [] } }));
  await page.route(`**/api/private/argos/archivo/${'c'.repeat(64)}`, (r) => r.fulfill({ body: PDF_MINIMO, contentType: 'application/pdf' }));
  await page.route('**/api/private/argos/textos', (r) => {
    textos = r.request().postDataJSON();
    pendientes = 0;
    return r.fulfill({ json: { ok: true, procesados: 1 } });
  });
  await page.route('**/api/private/argos/cobro', (r) => {
    decision = r.request().postDataJSON();
    return r.fulfill({ json: { ok: true, id: 'e9' } });
  });
  await page.route('**/api/private/argos/cobranza*', (r) =>
    r.fulfill({
      json: {
        ok: true,
        anio: 2026,
        anios: [2025, 2026],
        hoy: '2026-12-24',
        totales: { facturado: 200000, cobrado: 120000, por_confirmar: 11800, vencido: 50000, por_vencer: 18200, sin_fecha: 0, programado: 0 },
        facturas: { cobrada: 3, vencida: 1, por_confirmar: 1, por_vencer: 1 },
        organizaciones: [{ grupo: '20000000001', nombre: 'Empresa Sintética Uno S.A.', vencido: 50000, por_vencer: 0, sin_fecha: 0, por_confirmar: 0, facturas: 1, dias_max: 40 }],
        por_confirmar: [{ id: 'e9', tipo: 'pago', monto: null, moneda: null, fecha: '2026-12-01', referencia: null, confianza: 'media', estado: 'detectado', archivo_sha: null, correo_id: 'x', fuente: 'Aviso de pago del cliente (correo, 01/12/2026)', comprobante_id: 'CC-E001-8', nombre: 'Empresa Sintética Dos S.A.', grupo: '20000000002', total: 11800, moneda_factura: 'PEN' }],
        vencidas: [],
        documentos: { por_leer: pendientes, leidos: { factura: 10 } },
      },
    }),
  );
  await page.goto('/argos?vista=cobranza');
  await expect(page.getByText('Cobrado con evidencia')).toBeVisible();
  await expect(page.getByText('«Sin evidencia» no quiere decir que no se pagó.', { exact: false })).toBeVisible();
  await expect.poll(() => textos?.items?.[0]?.sha).toBe('c'.repeat(64));
  await expect(page.getByRole('link', { name: /Empresa Sintética Uno S\.A\..*S\/ 50,000 vencido/ })).toBeVisible();
  await expect(page.getByText('la más antigua vencida hace 40 días', { exact: false })).toBeVisible();
  await page.getByLabel('Monto cobrado (S/)').fill('11,800');
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect.poll(() => decision).toEqual({ accion: 'confirmar', id: 'e9', monto: 11800 });
  if (shots) await page.screenshot({ path: `${shots}/argos-cobranza.png`, fullPage: true });
});

test('ARGOS sin datos abre el importador', async ({ page }) => {
  await page.route('**/api/private/argos', (r) => r.fulfill({ json: { ok: true, importado: false } }));
  await page.goto('/argos');
  await expect(page.getByRole('heading', { name: 'Importar el paquete de ARGOS' })).toBeVisible();
  await expect(page.getByText('Elegir ZIP')).toBeVisible();
});

test('ARGOS 0.69 · Por confirmar: confirma con el plazo corregido y descarta', async ({ page }) => {
  await page.route('**/api/private/argos', (r) => r.fulfill({ json: resumen }));
  await page.route('**/api/private/argos/seguimiento', (r) =>
    r.fulfill({
      json: {
        ok: true,
        hoy: '2026-12-23',
        por_responsable: {},
        compromisos: [],
        sin_respuesta: [],
        atendidos: [],
      },
    }),
  );
  let lista = [
    {
      id: 'pc-00000000000001',
      grupo: 'G1',
      organizacion: 'Empresa Sintética Uno',
      parte: 'caene',
      tipo: 'entregable',
      descripcion: 'Enviar la cotización sintética',
      fecha: '2026-12-30',
      evidencia: '«envíen la cotización el 30»',
      responsable: 'Socio Dos',
      asunto: 'Taller sintético',
      recibido: '2026-12-22T10:00:00Z',
    },
    {
      id: 'pc-00000000000002',
      grupo: 'G1',
      organizacion: 'Empresa Sintética Uno',
      parte: 'contraparte',
      tipo: 'documento',
      descripcion: 'Recibir la OC sintética',
      fecha: null,
      evidencia: '«les enviaremos la OC»',
      responsable: null,
      asunto: 'Orden sintética',
      recibido: '2026-12-21T10:00:00Z',
    },
  ];
  const decisiones: any[] = [];
  await page.route('**/api/private/argos/propuestos', (r) => r.fulfill({ json: { ok: true, propuestos: lista } }));
  await page.route('**/api/private/argos/propuesto', (r) => {
    const b = r.request().postDataJSON();
    decisiones.push(b);
    lista = lista.filter((p) => p.id !== b.id);
    return r.fulfill({
      json: {
        ok: true,
        id: b.id,
        estado: b.accion === 'confirmar' ? 'pendiente' : 'descartado',
      },
    });
  });
  await page.goto('/argos');
  await expect(page.getByRole('heading', { name: 'Por confirmar (2)' })).toBeVisible();
  await expect(page.getByText('Le toca a CAENE (Socio Dos)')).toBeVisible();
  await page.getByLabel('Plazo de Enviar la cotización sintética').fill('2027-01-05');
  await page.getByRole('button', { name: 'Confirmar' }).first().click();
  await expect(page.getByRole('heading', { name: 'Por confirmar (1)' })).toBeVisible();
  await page.getByRole('button', { name: 'Descartar' }).click();
  await expect(page.getByRole('heading', { name: /Por confirmar/ })).toHaveCount(0);
  expect(decisiones).toEqual([
    { id: 'pc-00000000000001', accion: 'confirmar', fecha: '2027-01-05' },
    { id: 'pc-00000000000002', accion: 'descartar' },
  ]);
});

test('ARGOS 0.69.1 · dominio nuevo: se elige la organización antes de confirmar', async ({ page }) => {
  await page.route('**/api/private/argos', (r) => r.fulfill({ json: resumen }));
  await page.route('**/api/private/argos/seguimiento', (r) => r.fulfill({ json: { ok: true, hoy: '2026-12-23', por_responsable: {}, compromisos: [], sin_respuesta: [], atendidos: [] } }));
  let lista = [
    { id: 'pc-00000000000003', grupo: 'dom:nuevo.test', organizacion: 'nuevo.test', parte: 'caene', tipo: 'documento', descripcion: 'Enviar el contrato sintético', fecha: null, evidencia: '«envíen el contrato»', responsable: 'Socio Dos', asunto: 'Contrato sintético', recibido: '2026-12-22T10:00:00Z' },
  ];
  const decisiones: any[] = [];
  await page.route('**/api/private/argos/propuestos', (r) => r.fulfill({ json: { ok: true, propuestos: lista } }));
  await page.route('**/api/private/argos/organizaciones*', (r) =>
    r.fulfill({ json: { ok: true, organizaciones: [{ grupo: 'G7', nombre: 'Empresa Sintética Siete S.A.' }] } }),
  );
  await page.route('**/api/private/argos/propuesto', (r) => {
    decisiones.push(r.request().postDataJSON());
    lista = [];
    return r.fulfill({ json: { ok: true, id: 'pc-00000000000003', estado: 'pendiente' } });
  });
  await page.goto('/argos');
  await expect(page.getByText('nuevo.test aún no está enlazado')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirmar' })).toBeDisabled();
  await page.getByPlaceholder('Escribe el nombre o el RUC').fill('Siete');
  await page.getByRole('button', { name: 'Empresa Sintética Siete S.A.' }).click();
  await expect(page.getByText('ARGOS enlazará nuevo.test con ella')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('heading', { name: /Por confirmar/ })).toHaveCount(0);
  expect(decisiones).toEqual([{ id: 'pc-00000000000003', accion: 'confirmar', grupo: 'G7' }]);
});

test('ARGOS 0.70 · vigencia: última factura, lectura del correo y facturas que faltan', async ({ page }) => {
  const conVigencia = {
    ...resumen,
    frescura: { ultima: { id: 'CC-E001-9', fecha: '2026-12-10' }, correo: { fecha: '2026-12-20T18:00:00Z', estado: 'ok' }, dias_sin_correo: 3, sin_importar: [{ id: 'CC-E001-10', fecha: '2026-12-18' }] },
  };
  await page.route('**/api/private/argos', (r) => r.fulfill({ json: conVigencia }));
  await page.route('**/api/private/argos/seguimiento', (r) => r.fulfill({ json: { ok: true, hoy: '2026-12-23', por_responsable: {}, compromisos: [], sin_respuesta: [], atendidos: [] } }));
  await page.route('**/api/private/argos/propuestos', (r) => r.fulfill({ json: { ok: true, propuestos: [] } }));
  await page.goto('/argos');
  const v = page.getByLabel('Vigencia de los datos');
  await expect(v).toContainText('Última factura: CC-E001-9 del 10/12/2026');
  await expect(v).toContainText('Correo leído el 20/12/2026');
  await expect(v).toContainText('no lee los correos desde hace 3 días');
  await expect(v).toContainText('Llegaron al correo y faltan en ARGOS: CC-E001-10 (18/12/2026)');
});

test('ARGOS 0.71 · Pregúntale a ARGOS: responde y deja ver, descargar y compartir la factura citada', async ({ page }) => {
  await page.route('**/api/private/argos', (r) => r.fulfill({ json: resumen }));
  await page.route('**/api/private/argos/seguimiento', (r) => r.fulfill({ json: { ok: true, hoy: '2026-12-23', por_responsable: {}, compromisos: [], sin_respuesta: [], atendidos: [] } }));
  await page.route('**/api/private/argos/propuestos', (r) => r.fulfill({ json: { ok: true, propuestos: [] } }));
  let pregunta = '';
  await page.route('**/api/private/argos/pregunta', (r) => {
    pregunta = r.request().postDataJSON().pregunta;
    return r.fulfill({ json: { ok: true, fuente: 'gemini', texto: 'Empresa Sintética Uno lleva 3 años seguidos (2021-2023).\n\nDatos de ARGOS desde el 01/03/2021.', facturas: [{ id: 'CC-E001-3', fecha: '2023-03-01', empresa: 'Empresa Sintética Uno S.A.', soles: 1000, sha: 'a'.repeat(64) }] } });
  });
  await page.goto('/argos');
  await page.getByRole('button', { name: 'Preguntar' }).click();
  await expect(page.locator('#preg-msg')).toHaveText('Escribe tu pregunta.');
  await page.getByLabel('Tu pregunta a ARGOS').fill('¿Quién nos auspicia hace más años?');
  await page.getByRole('button', { name: 'Preguntar' }).click();
  await expect(page.getByText('lleva 3 años seguidos')).toBeVisible();
  expect(pregunta).toBe('¿Quién nos auspicia hace más años?');
  await expect(page.getByRole('link', { name: 'Ver CC-E001-3' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Descargar CC-E001-3' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Compartir CC-E001-3' })).toBeVisible();
});
