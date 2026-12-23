import { expect, test, type Page } from '@playwright/test';

// Chronos 0.33.2: subir un PDF (con pdf.js en el navegador), con su índice como capítulos y su número real de páginas,
// y el resaltado que aparece al instante. PDF generado aquí, sintético.
test.use({ serviceWorkers: 'block' });
const ahora = '2027-01-11T15:00:00.000Z';

/** PDF mínimo con texto en Helvetica, varias páginas y un índice (outline). */
function pdfSintetico(paginas: string[][], indice: { titulo: string; pagina: number }[]): Buffer {
  const objs: string[] = [];
  const n = paginas.length;
  // 1 catálogo, 2 páginas, 3 fuente, 4 outlines, luego por página: página + contenido, luego entradas del índice.
  const idPag = (i: number) => 5 + i * 2;
  const idOut = (k: number) => 5 + n * 2 + k;
  objs[1] = `<< /Type /Catalog /Pages 2 0 R /Outlines 4 0 R /PageMode /UseOutlines >>`;
  objs[2] = `<< /Type /Pages /Kids [${paginas.map((_, i) => `${idPag(i)} 0 R`).join(' ')}] /Count ${n} >>`;
  objs[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`;
  objs[4] = `<< /Type /Outlines /First ${idOut(0)} 0 R /Last ${idOut(indice.length - 1)} 0 R /Count ${indice.length} >>`;
  paginas.forEach((lineas, i) => {
    const flujo = `BT /F1 18 Tf 72 740 Td (${lineas[0]}) Tj ET\n` + lineas.slice(1).map((l, k) => `BT /F1 11 Tf 72 ${700 - k * 14} Td (${l}) Tj ET`).join('\n');
    objs[idPag(i)] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${idPag(i) + 1} 0 R >>`;
    objs[idPag(i) + 1] = `<< /Length ${flujo.length} >>\nstream\n${flujo}\nendstream`;
  });
  indice.forEach((e, k) => {
    objs[idOut(k)] = `<< /Title (${e.titulo}) /Parent 4 0 R /Dest [${idPag(e.pagina)} 0 R /Fit]${k > 0 ? ` /Prev ${idOut(k - 1)} 0 R` : ''}${k < indice.length - 1 ? ` /Next ${idOut(k + 1)} 0 R` : ''} >>`;
  });
  let out = '%PDF-1.4\n';
  const offs: number[] = [];
  for (let i = 1; i < objs.length; i++) {
    offs[i] = out.length;
    out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n` + offs.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R /Info << /Title (Libro PDF sintetico) /Author (Autora Sintetica) >> >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

const libro = {
  id: 'CH-P', titulo: 'Libro PDF sintético', autor: 'Autora Sintética', subtitulo: null, edicion: null, isbn: null, idioma: null, etiquetas: [], formato: 'pdf', ronda: 1, tiene_portada: false,
  archivado: null, borrado: null, creado: ahora, actualizado: ahora, colecciones: [], idea: null, n_notas: 0, n_ideas: 0, paginas_total: null, pagina_actual: 0, estado: 'pendiente',
  ultima_lectura: null, area: 'personal', paquete_id: null, porcentaje: null,
};

async function preparar(page: Page) {
  const env: { subidos: any[]; editar: any[] } = { subidos: [], editar: [] };
  await page.route('**/api/private/chronos', (r) => r.fulfill({ json: { ok: true, libros: [libro], colecciones: [], semana: { desde: '2027-01-05', paginas: 0, sesiones: 0, dias: 0 }, notas: 0, sync: null, sync_configurado: true } }));
  await page.route(/\/api\/private\/chronos\/libro\/CH-P$/, (r) => {
    if (r.request().method() === 'POST') {
      env.editar.push(r.request().postDataJSON());
      return r.fulfill({ json: { ok: true, libro: { ...libro, ...r.request().postDataJSON() } } });
    }
    return r.fulfill({ json: { ok: true, libro, notas: [], sesiones: [], paginas_leidas: 0, plan_enviado: [], casos: [], parecidas: {}, ritmo: null, paquete: null, lector: { disponible: false, capitulos: 0, origen: null, incompleto: false, porcentaje: null, resaltados: 0 } } });
  });
  await page.route(/\/api\/private\/chronos\/libro\/CH-P\/menciones$/, (r) => r.fulfill({ json: { ok: true, menciones: [], busqueda: null } }));
  await page.route(/\/api\/private\/chronos\/libro\/CH-P\/texto$/, (r) => {
    const b = r.request().postDataJSON();
    env.subidos.push(b);
    return r.fulfill({ json: { ok: true, recibidos: b.n + 1, completo: b.n + 1 === b.total } });
  });
  return env;
}

test('sube un PDF: su índice se vuelve capítulos, quita números de página y guarda el total real de páginas', async ({ page }) => {
  const env = await preparar(page);
  await page.goto('/explorar/chronos?libro=CH-P');
  await expect(page.getByText('Agrega el EPUB o el PDF para leerlo aquí')).toBeVisible();
  const relleno = 'Texto de prueba con suficientes palabras para que el PDF tenga contenido real y legible.';
  const pdf = pdfSintetico(
    [
      ['Prologo', relleno, relleno, '1'],
      ['Capitulo uno', relleno, 'Un parrafo que sigue en la otra', '2'],
      ['Capitulo dos', relleno, relleno, '3'],
    ],
    [
      { titulo: 'Prologo', pagina: 0 },
      { titulo: 'Capitulo uno', pagina: 1 },
      { titulo: 'Capitulo dos', pagina: 2 },
    ],
  );
  await page.locator('#avance input[type=file]').setInputFiles({ name: 'libro.pdf', mimeType: 'application/pdf', buffer: pdf });
  await expect(page.getByText(/Listo: 3 secciones cargadas/)).toBeVisible({ timeout: 20_000 });
  expect(env.subidos.map((s) => [s.n, s.total, s.titulo])).toEqual([
    [0, 3, 'Prologo'],
    [1, 3, 'Capitulo uno'],
    [2, 3, 'Capitulo dos'],
  ]);
  expect(env.subidos[0].bloques[0]).toEqual({ k: 'h', x: 'Prologo' });
  expect(JSON.stringify(env.subidos.map((s) => s.bloques))).not.toMatch(/"x":"[123]"/); // sin números de página
  expect(env.editar).toEqual([{ paginas_total: 3 }]); // el total real de páginas del PDF
});
