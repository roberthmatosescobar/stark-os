// STARK OS 0.60 · Inventario y portafolio de IA de CAENE. Datos sintéticos.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { clasificar, cuadrante } from '../../worker/caene-ia';

describe('clasificación y portafolio (pura)', () => {
  it('uso indebido, riesgo alto y aceptable; controles según datos y riesgo', () => {
    expect(clasificar(['internos'], { manipula: true }, []).reglamento).toBe('indebido');
    const alto = clasificar(['personales'], { personal: true }, ['responsable']);
    expect(alto.reglamento).toBe('alto');
    expect(alto.nivel).toBe('alto');
    expect(alto.pendientes).toEqual(['revision_humana', 'base_legal', 'minimiza', 'proveedor', 'supervision', 'transparencia', 'registro']);
    expect(clasificar(['internos'], { estudiantes: true }, []).reglamento).toBe('alto');
    const bajo = clasificar(['publicos'], {}, ['responsable', 'revision_humana']);
    expect(bajo).toMatchObject({ reglamento: 'aceptable', nivel: 'bajo', pendientes: [] });
    expect(clasificar(['clientes'], {}, []).nivel).toBe('medio');
    expect(clasificar(['clientes'], {}, []).requeridos).toContain('proveedor');
    expect(clasificar(['personales'], { decide_solo: true }, []).nivel).toBe('alto');
    expect(clasificar(['sensibles'], {}, []).motivos).toContain('Toca datos sensibles.');
  });
  it('cuadrantes', () => {
    expect(cuadrante(5, 1)).toBe('rapida');
    expect(cuadrante(4, 3)).toBe('rapida');
    expect(cuadrante(5, 5)).toBe('apuesta');
    expect(cuadrante(1, 5)).toBe('evitar');
    expect(cuadrante(2, 1)).toBe('menor');
    expect(cuadrante(3, 3)).toBe('evaluar');
  });
});

describe('API del inventario y portafolio', () => {
  let server: any;
  let cookie = '';
  const llamar = (ruta: string, metodo = 'GET', cuerpo?: unknown) =>
    fetch(server.url + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) }).then(async (r) => ({
      status: r.status,
      body: (await r.json().catch(() => ({}))) as any,
    }));
  beforeAll(async () => {
    server = await startServer(8913);
    cookie = server.crearSesion();
  }, 120_000);
  afterAll(() => server?.stop());

  it('sin sesión no se ve nada', async () => {
    expect((await fetch(server.url + '/api/private/inventario-ia')).status).toBe(401);
  });

  it('registra usos, calcula pendientes, enlaza iniciativas y arma el informe', async () => {
    let r = await llamar('/api/private/inventario-ia');
    expect(r.body.inventario).toEqual([]);
    expect((await llamar('/api/private/inventario-ia/uso', 'POST', { nombre: 'x' })).status).toBe(400);
    r = await llamar('/api/private/inventario-ia/uso', 'POST', {
      nombre: 'Resumen de encuestas de prueba',
      herramienta: 'Asistente sintético',
      area: 'Eventos',
      responsable: 'Persona sintética',
      datos: ['personales', 'inventado'],
      preguntas: { decide_solo: false, otro: true },
      controles: ['responsable', 'x'],
    });
    expect(r.status).toBe(201);
    const u = r.body.inventario[0];
    expect(u.datos).toEqual(['personales']);
    expect(u.controles).toEqual(['responsable']);
    expect(u.clasificacion).toMatchObject({ reglamento: 'aceptable', nivel: 'medio' });
    expect(u.clasificacion.pendientes).toEqual(['revision_humana', 'base_legal', 'minimiza', 'proveedor']);
    expect(u.revision_vencida).toBe(false);
    expect(r.body.resumen).toMatchObject({ usos: 1, controles_pendientes: 4 });
    r = await llamar(`/api/private/inventario-ia/uso/${u.id}`, 'PATCH', { controles: ['responsable', 'revision_humana', 'base_legal', 'minimiza', 'proveedor'] });
    expect(r.body.inventario[0].clasificacion.pendientes).toEqual([]);

    expect((await llamar('/api/private/inventario-ia/iniciativa', 'POST', { nombre: 'Iniciativa', valor: 6, esfuerzo: 2 })).status).toBe(400);
    expect((await llamar('/api/private/inventario-ia/iniciativa', 'POST', { nombre: 'Iniciativa', valor: 4, esfuerzo: 2, caso_id: 999 })).status).toBe(400);
    server.sql("INSERT INTO cs_caso (nombre, pregunta, hipotesis, tarea, criterio, muestra_min, permiso, estado, creado, actualizado) VALUES ('Caso sintético', '¿P?', 'H', 'T', 'C', 10, 'Permiso sintético', 'diseno', '2030-01-01', '2030-01-01')");
    const caso = r.body.casos.length ? r.body.casos[0].id : (await llamar('/api/private/inventario-ia')).body.casos[0].id;
    r = await llamar('/api/private/inventario-ia/iniciativa', 'POST', { nombre: 'Automatizar resúmenes de prueba', valor: 5, esfuerzo: 2, uso_id: u.id, caso_id: caso, metrica: 'Minutos por resumen' });
    expect(r.status).toBe(201);
    expect(r.body.portafolio[0]).toMatchObject({ cuadrante: 'rapida', uso_id: u.id, caso_id: caso });
    expect(r.body.resumen.con_caso).toBe(1);
    r = await llamar(`/api/private/inventario-ia/iniciativa/${r.body.portafolio[0].id}`, 'PATCH', { estado: 'piloto', esfuerzo: 5 });
    expect(r.body.portafolio[0]).toMatchObject({ estado: 'piloto', cuadrante: 'apuesta' });

    const inf = await llamar('/api/private/inventario-ia/informe');
    expect(inf.body.markdown).toContain('# Inventario y portafolio de IA de CAENE');
    expect(inf.body.markdown).toContain('Resumen de encuestas de prueba');
    expect(inf.body.markdown).toContain('| Automatizar resúmenes de prueba | 5 | 5 | Apuesta grande | piloto |');

    r = await llamar(`/api/private/inventario-ia/uso/${u.id}`, 'DELETE');
    expect(r.body.inventario).toEqual([]);
    expect(r.body.portafolio[0].uso_id).toBeNull();
  });
});
