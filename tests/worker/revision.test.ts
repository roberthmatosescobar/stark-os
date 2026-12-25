// 0.43 Revisión semanal: semana por defecto y cifras medidas de la semana (datos sintéticos).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { semanaPorDefecto } from '../../worker/revision';

let server: any;
let cookie = '';
const priv = (ruta: string) => fetch(server.url + ruta, { headers: { Cookie: cookie } }).then(async (r) => ({ status: r.status, body: (await r.json()) as any }));

describe('Revisión semanal (puro)', () => {
  it('el domingo revisa la semana que termina; los demás días, la anterior', () => {
    expect(semanaPorDefecto(Date.parse('2027-01-10T21:00:00-05:00'))).toBe('2027-01-04'); // domingo
    expect(semanaPorDefecto(Date.parse('2027-01-11T08:00:00-05:00'))).toBe('2027-01-04'); // lunes
    expect(semanaPorDefecto(Date.parse('2027-01-13T08:00:00-05:00'))).toBe('2027-01-04'); // miércoles
  });
});

describe('Revisión semanal (API)', () => {
  beforeAll(async () => {
    server = await startServer(8891);
    cookie = server.crearSesion();
    const ahora = '2027-01-05T00:00:00Z';
    server.sql(`INSERT INTO reactor_categoria (id, nombre, orden, archivada, creado) VALUES ('cat-pasajes', 'Pasajes', 1, 0, '${ahora}')`);
    const mov = (id: string, fecha: string, tipo: string, monto: number, cat: string | null) =>
      `INSERT INTO reactor_movimiento (id, cliente_id, creado, actualizado, fecha, tipo, monto, cuenta_id, categoria_id, concepto, origen) VALUES ('${id}', '${id}', '${ahora}', '${ahora}', '${fecha}', '${tipo}', ${monto}, 'cta', ${cat ? `'${cat}'` : 'NULL'}, 'x', 'manual')`;
    server.sql(mov('m1', '2027-01-05', 'gasto', 1500, 'cat-pasajes'));
    server.sql(mov('m2', '2027-01-06', 'gasto', 2500, 'cat-pasajes'));
    server.sql(mov('m3', '2027-01-07', 'ingreso', 100000, null));
    server.sql(mov('m4', '2026-12-30', 'gasto', 8000, 'cat-pasajes')); // semana anterior
    server.sql(mov('m5', '2027-01-12', 'gasto', 9900, 'cat-pasajes')); // semana siguiente: no cuenta
    server.sql(
      `INSERT INTO ar_cobro (id, comprobante_id, tipo, monto_c, moneda, fecha, confianza, estado, fuente, creado, actualizado) VALUES ('c1', 'CC-E001-1', 'pago', 500000, 'PEN', '2027-01-08', 'alta', 'detectado', 'prueba', '${ahora}', '${ahora}'), ('c2', 'CC-E001-2', 'pago', 300000, 'PEN', '2027-01-08', 'media', 'detectado', 'prueba', '${ahora}', '${ahora}')`,
    );
  }, 120_000);
  afterAll(() => server?.stop());

  it('suma solo la semana pedida, compara con la anterior y cuenta como cobrado solo la evidencia que vale', async () => {
    const r = await priv('/api/private/revision?semana=2027-01-07'); // cualquier día lleva a su lunes
    expect(r.status).toBe(200);
    expect(r.body.semana).toEqual({ desde: '2027-01-04', hasta: '2027-01-10' });
    expect(r.body.finanzas).toMatchObject({ gastos: 40, ingresos: 1000, gastos_anterior: 80, categorias: [{ nombre: 'Pasajes', monto: 40 }] });
    expect(r.body.caene.cobrado).toEqual([{ moneda: 'PEN', monto: 5000, evidencias: 1 }]);
    expect(r.body.caene.cobros_por_confirmar).toBe(1);
    expect(r.body.estudio).toMatchObject({ executive: 0, ia: 0, ingles: 0 });
    expect((await fetch(server.url + '/api/private/revision')).status).toBe(401); // sin sesión, nada
  });
});
