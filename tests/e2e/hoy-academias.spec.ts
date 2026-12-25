import { expect, test } from '@playwright/test';

// Hoy (0.19.2): las dos academias aparecen, cada una con su clase actual, con la API interceptada.
test.use({ serviceWorkers: 'block' });

const clase = (id: string, titulo: string) => ({ id, version: '1.0', titulo, semana: 1, duracion: 180, bytes: 1000, importado: '2026-12-12T00:00:00Z' });

test('Hoy muestra la Executive Academy y la STARK Academy de IA', async ({ page }) => {
  await page.route('**/api/private/executive', (route) =>
    route.fulfill({
      json: {
        ok: true,
        clases: [clase('SEA-001', 'Founder Communication & Strategic Authority'), clase('SAI-001', 'Diagnóstico y línea base de 8 competencias')],
        progreso: { 'SEA-001': { seccion: '2' } },
        estudio: {},
        hoy: 50,
        hoy_por_programa: { SAI: 50 },
        sync: null,
        sync_configurado: true,
      },
    }),
  );
  await page.goto('/');
  const executive = page.getByRole('region', { name: 'Executive Academy' });
  await expect(executive).toContainText('Founder Communication & Strategic Authority');
  await expect(executive).toContainText('En progreso');
  await expect(executive.getByRole('link', { name: 'Abrir la clase' })).toHaveAttribute('href', '/explorar/executive/aula?clase=SEA-001');
  const ia = page.getByRole('region', { name: 'STARK Academy · IA' });
  await expect(ia).toContainText('SAI-001 · hoy llevas 50 min');
  await expect(ia).toContainText('Diagnóstico y línea base de 8 competencias');
  await expect(ia.getByRole('link', { name: 'Abrir la clase' })).toHaveAttribute('href', '/explorar/ia/aula?clase=SAI-001');
});

// 0.42: Hoy reúne lo urgente de CAENE (ARGOS): pagos por hacer, compromisos vencidos y lo que te toca responder.
test('Hoy muestra lo urgente de CAENE desde ARGOS', async ({ page }) => {
  await page.route('**/api/private/argos/seguimiento', (route) =>
    route.fulfill({
      json: {
        ok: true,
        hoy: '2026-12-24',
        compromisos: [{ id: 'o1', grupo: 'G1', nombre: 'Empresa Sintética', descripcion: 'Enviar la HES sintética', fecha: '2026-12-10', monto: null, moneda: null, responsable: 'Roberth', nivel: 'critico' }],
        sin_respuesta: [
          { hilo: 'a', asunto: 'Enlace de pago de pasajes', de: 'agente@agencia.test', nombre: 'agencia.test', grupo: null, responsables: ['Roberth'], desde: '2026-12-24T14:00:00Z', dias_habiles: 0, nivel: 'critico', motivo: 'accion' },
          { hilo: 'b', asunto: 'Solicitud de documentos', de: 'ana@empresa.test', nombre: 'Empresa Sintética', grupo: 'G1', responsables: ['Roberth'], desde: '2026-12-21T10:00:00Z', dias_habiles: 3, nivel: 'atrasado', motivo: 'pedido' },
          { hilo: 'c', asunto: 'Coordinación de evento', de: 'luis@otra.test', nombre: 'otra.test', grupo: null, responsables: ['Socio Dos'], desde: '2026-12-20T10:00:00Z', dias_habiles: 4, nivel: 'atrasado', motivo: 'pedido' },
        ],
        por_responsable: { Roberth: { atrasados: 0, criticos: 1, por_vencer: 0, sin_respuesta: 2 }, 'Socio Dos': { atrasados: 0, criticos: 0, por_vencer: 0, sin_respuesta: 1 } },
        corrida: null,
        atendidos: [],
      },
    }),
  );
  await page.goto('/');
  const caene = page.getByRole('region', { name: 'CAENE · Seguimiento' });
  await expect(caene).toContainText('Por hacer · pago o plazo');
  await expect(caene).toContainText('Enlace de pago de pasajes');
  await expect(caene).toContainText('Enviar la HES sintética');
  await expect(caene).toContainText('Te toca responder · 3 días hábiles · Empresa Sintética');
  await expect(caene).not.toContainText('Coordinación de evento'); // lo del equipo va en una línea
  await expect(caene).toContainText('Equipo: Socio Dos 1');
  await expect(caene.getByRole('link', { name: /Solicitud de documentos/ })).toHaveAttribute('href', '/argos?org=G1');
});
