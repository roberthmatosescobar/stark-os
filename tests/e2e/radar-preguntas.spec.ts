import { expect, test } from '@playwright/test';

// 0.58 Radar de preguntas: anotar, sumar una repetición y llevarla al banco de ideas. API interceptada, datos sintéticos.
test.use({ serviceWorkers: 'block' });

type P = { id: number; texto: string; fuente: string; tema: string | null; veces: number; estado: string; idea_id: number | null; frente: string | null; creado: string };

test('anotar, repetir y llevar al banco de ideas', async ({ page }) => {
  const lista: P[] = [];
  let vetados: string[] = [];
  const radar = () => {
    const abiertas = lista.filter((p) => p.estado === 'abierta');
    const temas = [...new Set(abiertas.map((p) => p.tema || 'Sin tema'))];
    return {
      ok: true,
      total: abiertas.length,
      vetados,
      usadas: lista.filter((p) => p.estado !== 'abierta'),
      grupos: temas.map((t) => {
        const ps = abiertas.filter((p) => (p.tema || 'Sin tema') === t);
        return { tema: t, veces: ps.reduce((a, p) => a + p.veces, 0), preguntas: ps };
      }),
    };
  };
  await page.route('**/api/private/radar**', async (route) => {
    const r = route.request();
    const ruta = new URL(r.url()).pathname;
    if (ruta === '/api/private/radar' && r.method() === 'POST') {
      const b = r.postDataJSON();
      lista.push({ id: lista.length + 1, texto: b.texto, fuente: 'manual', tema: b.tema || null, veces: 1, estado: 'abierta', idea_id: null, frente: null, creado: '2027-01-04' });
    }
    const m = ruta.match(/\/radar\/(\d+)\/(repetir|idea)$/);
    if (m) {
      const p = lista.find((x) => x.id === Number(m[1]))!;
      if (m[2] === 'repetir') p.veces++;
      else (p.estado = 'en_idea'), (p.idea_id = 7);
    }
    if (ruta.endsWith('/vetados')) vetados = r.postDataJSON().vetados;
    return route.fulfill({ json: radar() });
  });

  await page.goto('/mostrar/radar');
  await expect(page.getByRole('heading', { name: 'Radar de preguntas' })).toBeVisible();
  await page.getByLabel('Pregunta', { exact: true }).fill('¿Cómo mido si la IA ahorra tiempo en mi equipo?');
  await page.getByLabel('Tema (opcional)').fill('Medición');
  await page.getByRole('button', { name: 'Agregar al radar' }).click();
  const grupo = page.getByRole('region', { name: 'Medición' });
  await expect(grupo.getByText('¿Cómo mido si la IA ahorra tiempo en mi equipo?')).toBeVisible();

  await grupo.getByRole('button', { name: '+1 me la volvieron a hacer' }).click();
  await expect(grupo.getByText('Te la hicieron 2 veces')).toBeVisible();

  await grupo.getByRole('button', { name: 'Llevar al banco de ideas' }).click();
  await expect(page.getByRole('status')).toContainText('banco de ideas');
  await expect(page.getByText('Ya usadas o respondidas (1)')).toBeVisible();

  await page.getByRole('textbox', { name: 'Nombres que no mencionas' }).fill('Nombre Uno, Nombre Dos');
  await page.getByRole('button', { name: 'Guardar lista' }).click();
  await expect.poll(() => vetados).toEqual(['Nombre Uno', 'Nombre Dos']);
});
