// STARK OS 0.59 · OKR y Consejo de mentores. Datos sintéticos; Gemini simulado por prefijo (STARK-CONSEJO).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { lecturaNota, progreso, trimestreDe, validarRespuesta, type Mentor } from '../../worker/consejo';
import { MENTORES } from '../../worker/mentores';

describe('OKR y consejo (pura)', () => {
  it('trimestre, avance y lectura de la nota', () => {
    expect(trimestreDe('2027-01-15')).toBe('2027-T1');
    expect(trimestreDe('2027-06-30')).toBe('2027-T2');
    expect(trimestreDe('2027-12-01')).toBe('2027-T4');
    expect(progreso(0, 10, 7)).toBe(0.7);
    expect(progreso(0, 10, 15)).toBe(1);
    expect(progreso(0, 10, -3)).toBe(0);
    expect(progreso(90, 60, 75)).toBe(0.5); // meta que baja: de 90 a 60 minutos
    expect(progreso(5, 5, 5)).toBe(1);
    expect(lecturaNota(0.7, 'aspiracional')).toBe('logrado');
    expect(lecturaNota(0.5, 'aspiracional')).toBe('avanza');
    expect(lecturaNota(0.2, 'aspiracional')).toBe('rezagado');
    expect(lecturaNota(0.9, 'comprometido')).toBe('avanza');
    expect(lecturaNota(1, 'comprometido')).toBe('logrado');
  });
  it('cada lectura debe usar un mentor, un marco y una fuente reales', () => {
    const ms: Mentor[] = MENTORES.map((m) => ({ ...m, activo: true, propio: false }));
    const r = validarRespuesta(
      {
        lecturas: [
          { mentor: 'mollick', marco: 'La frontera irregular', lectura: 'Una lectura válida con más de veinte caracteres.', pregunta: '¿Probaste?', fuente: 'coint' },
          { mentor: 'mollick', marco: 'La frontera irregular', lectura: 'Repetida del mismo mentor: se descarta.', pregunta: '', fuente: 'coint' },
          { mentor: 'ng', marco: 'Inventado', lectura: 'Marco inventado: se descarta siempre.', pregunta: '', fuente: 'playbook' },
          { mentor: 'ng', marco: 'Pilotos que ganan impulso', lectura: 'Fuente de otro mentor: se descarta.', pregunta: '', fuente: 'coint' },
          { mentor: 'nadie', marco: 'x', lectura: 'Mentor que no existe en el consejo.', pregunta: '', fuente: 'x' },
        ],
        coinciden: 'a',
      },
      ms,
    );
    expect(r!.lecturas.map((l) => l.mentor)).toEqual(['mollick']);
    expect(validarRespuesta({ lecturas: [] }, ms)).toBeNull();
    expect(validarRespuesta('texto', ms)).toBeNull();
  });
});

describe('API de OKR y consejo', () => {
  let server: any;
  let cookie = '';
  const llamar = (ruta: string, metodo = 'GET', cuerpo?: unknown) =>
    fetch(server.url + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) }).then(async (r) => ({
      status: r.status,
      body: (await r.json().catch(() => ({}))) as any,
    }));
  beforeAll(async () => {
    server = await startServer(8911);
    cookie = server.crearSesion();
  }, 120_000);
  afterAll(() => server?.stop());

  it('sin sesión no se ve nada', async () => {
    const r = await fetch(server.url + '/api/private/okr');
    expect(r.status).toBe(401);
    expect((await fetch(server.url + '/api/private/consejo')).status).toBe(401);
  });

  it('crea objetivos y resultados clave, registra avances y calcula la nota', async () => {
    let r = await llamar('/api/private/okr');
    expect(r.status).toBe(200);
    expect(r.body.objetivos).toEqual([]);
    expect(r.body.guia.reglas.length).toBeGreaterThan(2);
    const t = r.body.trimestre;
    expect(t).toMatch(/^\d{4}-T[1-4]$/);
    expect((await llamar('/api/private/okr', 'POST', { titulo: 'x' })).status).toBe(400);
    r = await llamar('/api/private/okr', 'POST', { titulo: 'Ser referente de prueba en IA aplicada', por_que: 'Motivo sintético', frente: 'presencia' });
    expect(r.status).toBe(201);
    const o = r.body.objetivos[0];
    expect(o.tipo).toBe('aspiracional');
    expect((await llamar(`/api/private/okr/${o.id}/kr`, 'POST', { texto: 'Piezas publicadas', inicio: 'a', meta: 10 })).status).toBe(400);
    r = await llamar(`/api/private/okr/${o.id}/kr`, 'POST', { texto: 'Piezas publicadas', inicio: 0, meta: 10, unidad: 'piezas' });
    r = await llamar(`/api/private/okr/${o.id}/kr`, 'POST', { texto: 'Minutos por informe', inicio: 90, meta: 60, unidad: 'min' });
    expect(r.body.objetivos[0].krs).toHaveLength(2);
    const [k1, k2] = r.body.objetivos[0].krs;
    expect((await llamar(`/api/private/okr/kr/${k1.id}/avance`, 'POST', { valor: 7, confianza: 11 })).status).toBe(400);
    await llamar(`/api/private/okr/kr/${k1.id}/avance`, 'POST', { valor: 7, confianza: 8, nota: 'Avance sintético' });
    r = await llamar(`/api/private/okr/kr/${k2.id}/avance`, 'POST', { valor: 75 });
    expect(r.status).toBe(201);
    const obj = r.body.objetivos[0];
    expect(obj.krs[0].progreso).toBe(0.7);
    expect(obj.krs[1].progreso).toBe(0.5);
    expect(obj.nota).toBe(0.6);
    expect(obj.lectura).toBe('avanza');
    expect(obj.krs[0].avances[0].confianza).toBe(8);
    r = await llamar(`/api/private/okr/${o.id}`, 'PATCH', { tipo: 'comprometido', estado: 'cerrado', nota_cierre: 'Aprendizaje sintético' });
    expect(r.body.objetivos[0].estado).toBe('cerrado');
    expect(r.body.trimestres).toContain(t);
    // límite de objetivos activos
    for (let i = 0; i < 5; i++) await llamar('/api/private/okr', 'POST', { titulo: `Objetivo sintético ${i + 1}` });
    expect((await llamar('/api/private/okr', 'POST', { titulo: 'Uno de más' })).status).toBe(400);
    r = await llamar(`/api/private/okr/kr/${k2.id}`, 'DELETE');
    expect(r.body.objetivos.find((x: any) => x.id === o.id).krs).toHaveLength(1);
  });

  it('el consejo trae siete mentores y descarta lecturas sin marco o fuente reales', async () => {
    let r = await llamar('/api/private/consejo');
    expect(r.body.mentores.map((m: any) => m.slug)).toEqual(['mollick', 'ng', 'agrawal', 'lakhani', 'huyen', 'chowdhury', 'clark']);
    expect((await llamar('/api/private/consejo/pregunta', 'POST', { pregunta: 'corta' })).status).toBe(400);
    r = await llamar('/api/private/consejo/pregunta', 'POST', { pregunta: '¿Por dónde empiezo a usar IA en la organización de prueba?' });
    expect(r.status).toBe(201);
    expect(r.body.respuesta.lecturas.map((l: any) => l.mentor)).toEqual(['mollick', 'ng']);
    expect(r.body.sesiones[0].tipo).toBe('pregunta');
    const prompt = server.ediciones.gemini.at(-1).cuerpo.contents[0].parts[0].text as string;
    expect(prompt).toContain('No eres esas personas');
    expect(prompt).toContain('Objetivo sintético');
    r = await llamar('/api/private/consejo/trimestral', 'POST', {});
    expect(r.status).toBe(201);
    expect(r.body.sesiones[0].tipo).toBe('trimestral');
  });

  it('activar, desactivar y agregar un mentor propio', async () => {
    let r = await llamar('/api/private/consejo/mentor/lakhani', 'PATCH', { activo: false });
    expect(r.body.mentores.find((m: any) => m.slug === 'lakhani').activo).toBe(false);
    expect((await llamar('/api/private/consejo/mentor', 'POST', { nombre: 'Mentora Sintética', enfoque: 'Prueba', marcos: [{ nombre: 'Marco', idea: 'corta' }], fuentes: [{ titulo: 'Libro' }] })).status).toBe(400);
    r = await llamar('/api/private/consejo/mentor', 'POST', {
      nombre: 'Mentora Sintética',
      enfoque: 'Liderazgo de prueba',
      marcos: [{ nombre: 'Marco sintético', idea: 'Una idea resumida con palabras propias para la prueba.' }],
      fuentes: [{ titulo: 'Libro sintético', anio: 2030 }],
    });
    expect(r.status).toBe(201);
    const nueva = r.body.mentores.find((m: any) => m.propio);
    expect(nueva.slug).toBe('mentora-sintetica');
    expect(nueva.fuentes[0].id).toBe('f1');
  });
});
