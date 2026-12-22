// Chronos · API privada: registro, duplicados, avance, notas, paquetes del repositorio, migración v1.5, respaldo y restauración.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { estadoV15, paqueteMinimo } from './chronos.test';

let server: any;
let cookie = '';
const llamar = (path: string, init: RequestInit = {}) =>
  fetch(server.url + path, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie, ...(init.headers ?? {}) } }).then(
    async (r) => ({ status: r.status, body: (await r.json().catch(() => null)) as any }),
  );
const post = (path: string, body: unknown) => llamar(path, { method: 'POST', body: JSON.stringify(body) });
const uid = () => crypto.randomUUID();
const PORTADA = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(400);

beforeAll(async () => {
  server = await startServer(8833);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('Chronos', () => {
  let libroId = '';

  it('sin sesión no hay acceso', async () => {
    const r = await fetch(server.url + '/api/private/chronos');
    expect(r.status).toBe(401);
  });

  it('registra un libro, detecta duplicados y guarda la portada', async () => {
    const vacio = await post('/api/private/chronos/libro', { cliente_id: uid(), titulo: '', autor: 'x' });
    expect(vacio.status).toBe(400);
    const malTotal = await post('/api/private/chronos/libro', { cliente_id: uid(), titulo: 'T', autor: 'A', paginas_total: 12.5 });
    expect(malTotal.status).toBe(400);
    const id = uid();
    const r = await post('/api/private/chronos/libro', { cliente_id: id, titulo: 'Estrategia esencial', autor: 'Elena Vidal', paginas_total: 200, area: 'corpcaene', isbn: '978-0-00-000000-2', portada: PORTADA });
    expect(r.body.libro).toMatchObject({ id: `L-${id}`, estado: 'pendiente', paginas_total: 200, isbn: '9780000000002', tiene_portada: true });
    libroId = r.body.libro.id;
    // Doble toque: mismo id no crea otro.
    expect((await post('/api/private/chronos/libro', { cliente_id: id, titulo: 'Estrategia esencial', autor: 'Elena Vidal' })).body.repetido).toBe(true);
    const dup = await post('/api/private/chronos/libro', { cliente_id: uid(), titulo: 'ESTRATEGIA esencial', autor: 'elena vidal' });
    expect(dup.status).toBe(409);
    expect(dup.body.existente.id).toBe(libroId);
    const forzado = await post('/api/private/chronos/libro', { cliente_id: uid(), titulo: 'Estrategia esencial', autor: 'Elena Vidal', edicion: 'Segunda', confirmar_duplicado: true });
    expect(forzado.body.libro.id).not.toBe(libroId);
    const img = await fetch(`${server.url}/api/private/chronos/portada/${libroId}`, { headers: { Cookie: cookie } });
    expect(img.headers.get('content-type')).toBe('image/jpeg');
    expect(img.headers.get('cache-control')).toMatch(/private/);
  });

  it('avance: 84 → 100 de 200, corrección sin duplicar, final y relectura', async () => {
    const av = (b: object) => post(`/api/private/chronos/libro/${libroId}/avance`, { cliente_id: uid(), ...b });
    expect((await av({ pagina: 201 })).status).toBe(400);
    expect((await av({ pagina: -1 })).status).toBe(400);
    expect((await av({ pagina: 1.5 })).status).toBe(400);
    expect((await av({ pagina: 84 })).body).toMatchObject({ pagina: 84, estado: 'leyendo' });
    const sid = uid();
    await post(`/api/private/chronos/libro/${libroId}/avance`, { cliente_id: sid, pagina: 120 });
    expect((await post(`/api/private/chronos/libro/${libroId}/avance`, { cliente_id: sid, pagina: 120 })).body.repetido).toBe(true);
    await av({ pagina: 100 }); // corrección
    let f = (await llamar(`/api/private/chronos/libro/${libroId}`)).body;
    expect(f.libro).toMatchObject({ pagina_actual: 100, estado: 'leyendo' });
    expect(f.paginas_leidas).toBe(120);
    expect(f.sesiones).toHaveLength(3);
    expect((await av({ pagina: 200 })).body.estado).toBe('terminado');
    expect((await av({ releer: true })).body).toMatchObject({ pagina: 0, ronda: 2, estado: 'leyendo' });
    await av({ pagina: 30 });
    f = (await llamar(`/api/private/chronos/libro/${libroId}`)).body;
    expect(f.paginas_leidas).toBe(230);
    const pausa = await post(`/api/private/chronos/libro/${libroId}`, { estado: 'pausa' });
    expect(pausa.body.libro.estado).toBe('pausa');
    expect((await av({ pagina: 31 })).body.estado).toBe('leyendo');
    expect((await post(`/api/private/chronos/libro/${libroId}`, { paginas_total: 10 })).status).toBe(400);
  });

  it('notas: el HTML se guarda como texto, la cita exige página, borrar se deshace', async () => {
    const n = (b: object) => post(`/api/private/chronos/libro/${libroId}/nota`, { cliente_id: uid(), ...b });
    expect((await n({ tipo: 'cita', texto: 'Una cita' })).status).toBe(400);
    expect((await n({ tipo: 'otro', texto: 'x' })).status).toBe(400);
    const r = await n({ tipo: 'idea', texto: '<b>Preguntar qué resultado espera el aliado</b>' });
    await n({ tipo: 'cita', texto: 'Cita breve.', pagina: '84' });
    let f = (await llamar(`/api/private/chronos/libro/${libroId}`)).body;
    expect(f.notas.map((x: any) => x.texto)).toContain('<b>Preguntar qué resultado espera el aliado</b>');
    await post(`/api/private/chronos/nota/${r.body.id}`, { borrar: true });
    f = (await llamar(`/api/private/chronos/libro/${libroId}`)).body;
    expect(f.notas).toHaveLength(1);
    expect((await llamar('/api/private/chronos/papelera')).body.notas).toHaveLength(1);
    await post(`/api/private/chronos/nota/${r.body.id}`, { borrar: false });
    expect((await llamar(`/api/private/chronos/libro/${libroId}`)).body.notas).toHaveLength(2);
    const est = (await llamar('/api/private/chronos')).body;
    expect(est.libros.find((l: any) => l.id === libroId).idea).toBe('<b>Preguntar qué resultado espera el aliado</b>');
  });

  it('colecciones y archivar sin perder notas', async () => {
    const c = (await post('/api/private/chronos/coleccion', { nombre: 'Patrocinios' })).body;
    await post(`/api/private/chronos/libro/${libroId}`, { colecciones: [c.id, 'C-noexiste'], archivar: true });
    const est = (await llamar('/api/private/chronos')).body;
    const l = est.libros.find((x: any) => x.id === libroId);
    expect(l.colecciones).toEqual([c.id]);
    expect(l.archivado).toBeTruthy();
    expect(l.n_notas).toBe(2);
    await post(`/api/private/chronos/libro/${libroId}`, { archivar: false });
  });

  it('ISBN por Open Library: sugiere datos y portada sin guardar nada', async () => {
    const antes = (await llamar('/api/private/chronos')).body.libros.length;
    const r = await llamar('/api/private/chronos/isbn?isbn=978-0-00-000000-2');
    expect(r.body.sugerencia).toMatchObject({ titulo: 'Libro de prueba', autor: 'Autora de Prueba', paginas_total: 240 });
    expect(r.body.sugerencia.portada).toMatch(/^data:image\/jpeg;base64,/);
    expect((await llamar('/api/private/chronos/isbn?isbn=9781111111111')).status).toBe(404);
    expect((await llamar('/api/private/chronos/isbn?isbn=12')).status).toBe(400);
    expect((await llamar('/api/private/chronos')).body.libros.length).toBe(antes);
  });

  it('los paquetes llegan solos del repositorio privado, se enlazan al libro manual por ISBN y no se recargan si no cambian', async () => {
    const paquete = paqueteMinimo({
      libro: { titulo: 'Estrategia esencial', autor: 'Elena Vidal', isbn: '9780000000002', paginas: 999 },
      portada: PORTADA,
      tesis: 'Tesis del libro.',
      ideas: [{ id: 'i1', titulo: 'Beneficio del aliado', materialidad: 'nucleo', que_dice: 'Qué busca cada parte.', paginas: '84-86' }],
      citas: [{ texto: 'Cita corta.', pagina: '85' }],
    });
    server.ediciones.chronos.push({ path: 'chronos/libros/CH-PRUEBA.json', sha: 'sha-1', contenido: JSON.stringify(paquete) });
    server.ediciones.chronos.push({ path: 'chronos/libros/roto.json', sha: 'sha-2', contenido: '{no es json' });
    const s = (await post('/api/private/chronos/sincronizar', {})).body.resultado;
    expect(s.cargados).toEqual(['CH-PRUEBA v1.0']);
    expect(s.errores).toEqual([{ archivo: 'roto.json', motivo: 'El archivo no es JSON válido.' }]);
    const f = (await llamar(`/api/private/chronos/libro/${libroId}`)).body;
    expect(f.libro.paquete_id).toBe('CH-PRUEBA');
    expect(f.libro.paginas_total).toBe(200); // lo tuyo se respeta
    expect(f.paquete.datos.ideas[0].titulo).toBe('Beneficio del aliado');
    expect(f.paquete.datos.portada).toBeUndefined();
    const est = (await llamar('/api/private/chronos')).body;
    expect(est.libros.filter((l: any) => l.titulo === 'Estrategia esencial' && !l.edicion)).toHaveLength(1);
    const s2 = (await post('/api/private/chronos/sincronizar', {})).body.resultado;
    expect(s2.cargados).toEqual([]);
  });

  it('repaso: cola de hoy, respuestas idempotentes, medición y plan enviado a ARC sin duplicar', async () => {
    const paquete = paqueteMinimo({
      id: 'CH-REPASO',
      libro: { titulo: 'Hábitos de prueba', autor: 'Autora Sintética', area: 'estudios' },
      tarjetas: [
        { id: 't1', pregunta: '¿Pregunta uno?', respuesta: 'Respuesta uno.' },
        { id: 't2', pregunta: '¿Pregunta dos?', respuesta: 'Respuesta dos.' },
      ],
      plan: { pasos: [{ id: 'p1', dia: 1, titulo: 'Registrar una semana', detalle: 'Anota cada hora.' }, { id: 'p2', dia: 8, titulo: 'Elegir un hábito' }] },
    });
    server.ediciones.chronos.push({ path: 'chronos/libros/CH-REPASO.json', sha: 'sha-r1', contenido: JSON.stringify(paquete) });
    expect((await post('/api/private/chronos/sincronizar', {})).body.resultado.cargados).toContain('CH-REPASO v1.0');
    let cola = (await llamar('/api/private/chronos/repaso?libro=CH-REPASO')).body;
    expect(cola.cola.map((t: any) => t.tarjeta_id)).toEqual(['t1', 't2']);
    expect(cola.cola[0]).toMatchObject({ paquete_id: 'CH-REPASO', libro_titulo: 'Hábitos de prueba', nueva: true });
    expect(cola.medicion.dias7).toEqual({ aciertos: 0, intentos: 0, porcentaje: null });
    expect((await post('/api/private/chronos/repaso', { cliente_id: uid(), paquete_id: 'CH-REPASO', tarjeta_id: 't1', resultado: 'quizas' })).status).toBe(400);
    expect((await post('/api/private/chronos/repaso', { cliente_id: uid(), paquete_id: 'CH-REPASO', tarjeta_id: 'nada', resultado: 'fallo' })).status).toBe(404);
    const cid = uid();
    const r1 = (await post('/api/private/chronos/repaso', { cliente_id: cid, paquete_id: 'CH-REPASO', tarjeta_id: 't1', resultado: 'sin_ayuda' })).body;
    expect(r1.intervalo).toBe(1);
    expect((await post('/api/private/chronos/repaso', { cliente_id: cid, paquete_id: 'CH-REPASO', tarjeta_id: 't1', resultado: 'sin_ayuda' })).body.repetido).toBe(true);
    await post('/api/private/chronos/repaso', { cliente_id: uid(), paquete_id: 'CH-REPASO', tarjeta_id: 't2', resultado: 'fallo' });
    cola = (await llamar('/api/private/chronos/repaso?libro=CH-REPASO')).body;
    expect(cola.cola).toHaveLength(0); // ambas vuelven mañana
    expect(cola.en_repaso).toBe(2);
    expect(cola.medicion.dias7).toEqual({ aciertos: 1, intentos: 2, porcentaje: 50 });
    const est = (await llamar('/api/private/chronos')).body;
    expect(est.repaso.medicion.dias7.intentos).toBe(2);
    // Si la tarjeta vence hoy, vuelve a la cola.
    server.sql("UPDATE ch_repaso SET vence = '2000-01-01' WHERE id = 'CH-REPASO|t2'");
    expect((await llamar('/api/private/chronos/repaso?libro=CH-REPASO')).body.cola.map((t: any) => t.tarjeta_id)).toEqual(['t2']);
    const ficha = (await llamar('/api/private/chronos/libro/CH-REPASO')).body;
    expect(ficha.repaso).toMatchObject({ pendientes: 1, en_repaso: 2, total: 2 });

    // Plan → ARC
    const manana = new Date(Date.now() - 5 * 3_600_000 + 86_400_000).toISOString().slice(0, 10);
    expect((await post('/api/private/chronos/libro/CH-REPASO/plan', { inicio: '2000-01-01', hora: '08:00', pasos: ['p1'] })).status).toBe(400);
    expect((await post('/api/private/chronos/libro/CH-REPASO/plan', { inicio: manana, hora: '25:00', pasos: ['p1'] })).status).toBe(400);
    expect((await post('/api/private/chronos/libro/CH-REPASO/plan', { inicio: manana, hora: '08:00', pasos: ['zzz'] })).status).toBe(400);
    const env1 = (await post('/api/private/chronos/libro/CH-REPASO/plan', { inicio: manana, hora: '08:00', pasos: ['p1', 'p2'] })).body;
    expect(env1).toMatchObject({ creados: 2, ya_enviados: 0 });
    const p2 = env1.enviados.find((x: any) => x.paso_id === 'p2');
    expect(Date.parse(p2.evento)).toBe(Date.parse(`${manana}T08:00:00-05:00`) + 7 * 86_400_000); // día 8 = inicio + 7 días
    const otra = (await post('/api/private/chronos/libro/CH-REPASO/plan', { inicio: manana, hora: '09:00', pasos: ['p1', 'p2'] })).body;
    expect(otra).toMatchObject({ creados: 0, ya_enviados: 2 });
    const arc = (await llamar('/api/private/avisos?origen=arc')).body.avisos.filter((a: any) => a.titulo === 'Registrar una semana');
    expect(arc).toHaveLength(1);
    expect(arc[0]).toMatchObject({ tema: 'estudios' });
    expect(arc[0].detalle).toContain('Chronos · Hábitos de prueba · día 1 del plan');
    expect((await llamar('/api/private/chronos/libro/CH-REPASO')).body.plan_enviado).toHaveLength(2);
  });

  it('entrega 2: repaso por tema, ideas parecidas, JARVIS con contexto, Kindle, aplicación verificada y ritmo', async () => {
    const pa = paqueteMinimo({
      id: 'CH-SIM-A',
      libro: { titulo: 'Negociar con calma', autor: 'Autora A', etiquetas: ['Negociación'] },
      ideas: [{ id: 'a1', titulo: 'Escucha táctica', materialidad: 'nucleo', que_dice: 'Escuchar con atención para que la otra parte se sienta comprendida en la negociación.' }],
      tarjetas: [{ id: 'ta', pregunta: '¿Qué es la escucha táctica?', respuesta: 'Escuchar para que el otro se sienta comprendido.' }],
    });
    const pb = paqueteMinimo({
      id: 'CH-SIM-B',
      libro: { titulo: 'Hablar menos', autor: 'Autor B', etiquetas: ['comunicación'] },
      ideas: [{ id: 'b1', titulo: 'Escuchar antes de hablar', materialidad: 'palanca', que_dice: 'En una negociación, escuchar y comprender a la otra parte abre la conversación.' }],
      tarjetas: [{ id: 'tb', pregunta: '¿Por qué escuchar primero?', respuesta: 'Abre la conversación.' }],
    });
    server.ediciones.chronos.push({ path: 'chronos/libros/CH-SIM-A.json', sha: 'sha-a', contenido: JSON.stringify(pa) });
    server.ediciones.chronos.push({ path: 'chronos/libros/CH-SIM-B.json', sha: 'sha-b', contenido: JSON.stringify(pb) });
    await post('/api/private/chronos/sincronizar', {});
    // Repaso por tema (sin importar mayúsculas ni tildes).
    const tema = (await llamar('/api/private/chronos/repaso?tema=negociacion')).body;
    expect(tema.cola.map((t: any) => t.tarjeta_id)).toEqual(['ta']);
    expect(tema.temas).toEqual(expect.arrayContaining([{ nombre: 'negociación', total: 1 }, { nombre: 'comunicación', total: 1 }]));
    // Ideas parecidas en otro libro.
    const fa = (await llamar('/api/private/chronos/libro/CH-SIM-A')).body;
    expect(fa.parecidas.a1[0]).toMatchObject({ libro_id: 'CH-SIM-B', idea_id: 'b1', titulo: 'Escuchar antes de hablar' });
    // JARVIS con contexto del libro: envía solo fragmentos de la ficha y responde citando.
    server.ediciones.llmModo = 'ok';
    const antes = server.ediciones.llm.length;
    const j = (await post('/api/private/chronos/jarvis', { pregunta: '¿Qué es la escucha táctica?', libro: 'CH-SIM-A' })).body;
    expect(j).toMatchObject({ motor: 'workers-ai', aviso: null });
    expect(j.fuentes.map((f: any) => f.libro)).toContain('Negociar con calma');
    const enviado = server.ediciones.llm[antes];
    expect(enviado.messages[1].content).toContain('Escucha táctica');
    expect(enviado.messages[1].content).not.toContain('Escuchar antes de hablar'); // otro libro: no entra
    server.ediciones.llmModo = 'cuota';
    const sinCuota = (await post('/api/private/chronos/jarvis', { pregunta: 'escuchar en la negociación' })).body;
    expect(sinCuota.motor).toBe('esencial');
    expect(sinCuota.aviso).toMatch(/cuota/);
    expect(sinCuota.fuentes.length).toBeGreaterThan(0);
    server.ediciones.llmModo = 'ok';
    expect((await post('/api/private/chronos/jarvis', { pregunta: 'x' })).status).toBe(400);
    // Kindle: lote idempotente; una cita sin ubicación queda marcada.
    const lote = [
      { cliente_id: 'k0000000001', tipo: 'cita', texto: 'Subrayado uno.', pagina: 'p. 12' },
      { cliente_id: 'k0000000002', tipo: 'cita', texto: 'Subrayado dos.' },
      { cliente_id: 'k0000000003', tipo: 'nota', texto: 'Mi nota de Kindle.', pagina: 'Pos. 40' },
    ];
    expect((await post('/api/private/chronos/libro/CH-SIM-A/notas-lote', { origen: 'kindle', notas: lote })).body).toMatchObject({ nuevas: 3, repetidas: 0 });
    expect((await post('/api/private/chronos/libro/CH-SIM-A/notas-lote', { origen: 'kindle', notas: lote })).body).toMatchObject({ nuevas: 0, repetidas: 3 });
    expect((await post('/api/private/chronos/libro/CH-SIM-A/notas-lote', { notas: [{ cliente_id: 'k0000000009', tipo: 'idea', texto: 'x' }] })).status).toBe(400);
    let notas = (await llamar('/api/private/chronos/libro/CH-SIM-A')).body.notas;
    expect(notas.find((n: any) => n.id === 'k0000000002')).toMatchObject({ pagina: 'Sin ubicación', origen: 'kindle' });
    // Aplicación: verificada solo con resultado y evidencia.
    const ap = (await post('/api/private/chronos/libro/CH-SIM-A/nota', { cliente_id: uid(), tipo: 'aplicacion', texto: 'Escuchar al aliado antes de proponer.' })).body.id;
    expect((await post(`/api/private/chronos/nota/${ap}`, { verificar: { resultado: 'Aceptó la reunión.' } })).status).toBe(400);
    expect((await post('/api/private/chronos/nota/k0000000001', { verificar: { resultado: 'a', evidencia: 'b' } })).status).toBe(400);
    let est = (await llamar('/api/private/chronos')).body;
    expect(est.aplicacion).toMatchObject({ verificadas: 0, en_prueba: 1 });
    await post(`/api/private/chronos/nota/${ap}`, { verificar: { resultado: 'Aceptó la reunión.', evidencia: 'Correo del 5 de enero.' } });
    est = (await llamar('/api/private/chronos')).body;
    expect(est.aplicacion).toMatchObject({ verificadas: 1, verificadas_30: 1, en_prueba: 0 });
    expect(est.aplicacion.pasos_enviados).toBe(2);
    notas = (await llamar('/api/private/chronos/libro/CH-SIM-A')).body.notas;
    expect(notas.find((n: any) => n.id === ap)).toMatchObject({ resultado: 'Aceptó la reunión.', evidencia: 'Correo del 5 de enero.' });
    // Ritmo del libro que estás leyendo.
    expect(est.ritmo[libroId]).toMatchObject({ dias_sin_leer: 0, alerta: false });
    expect(est.ritmo[libroId].paginas_dia).toBeGreaterThan(0);
  });

  it('entrega 3: minutos, metas, resumen semanal, mapa y laboratorio de casos con ARC', async () => {
    // Minutos por sesión y metas.
    expect((await post(`/api/private/chronos/libro/${libroId}/avance`, { cliente_id: uid(), pagina: 40, minutos: 0 })).status).toBe(400);
    expect((await post(`/api/private/chronos/libro/${libroId}/avance`, { cliente_id: uid(), pagina: 40, minutos: 45 })).status).toBe(200);
    expect((await post('/api/private/chronos/metas', { horas_semana: 5.3 })).status).toBe(400);
    expect((await post('/api/private/chronos/metas', { horas_semana: 5, libros_anio: 24 })).body.metas).toEqual({ horas_semana: 5, libros_anio: 24 });
    const est = (await llamar('/api/private/chronos')).body;
    expect(est.metas).toEqual({ horas_semana: 5, libros_anio: 24 });
    expect(est.semana.minutos).toBeGreaterThanOrEqual(45);
    const rs = (await llamar('/api/private/chronos/resumen-semanal')).body;
    expect(rs.resumen).toMatchObject({ meta_minutos: 300 });
    expect(rs.resumen.minutos).toBeGreaterThanOrEqual(45);
    expect(rs.texto).toMatch(/de 5 h de meta/);
    // Mapa: la conexión declarada entre libros con ficha y los pares parecidos.
    const conexion = paqueteMinimo({
      id: 'CH-SIM-C', libro: { titulo: 'Tercer libro', autor: 'Autora C' },
      ideas: [{ id: 'c1', titulo: 'Otra cosa', materialidad: 'soporte', que_dice: 'Nada en común.' }],
      conexiones: [{ hacia: 'Negociar con calma', hacia_libro: 'CH-SIM-A', relacion: 'complementa', porque: 'Se apoyan.' }],
    });
    server.ediciones.chronos.push({ path: 'chronos/libros/CH-SIM-C.json', sha: 'sha-c', contenido: JSON.stringify(conexion) });
    await post('/api/private/chronos/sincronizar', {});
    const mapa = (await llamar('/api/private/chronos/mapa')).body;
    expect(mapa.libros.map((l: any) => l.id)).toEqual(expect.arrayContaining(['CH-SIM-A', 'CH-SIM-B', 'CH-SIM-C']));
    expect(mapa.conexiones).toContainEqual({ desde: 'CH-SIM-C', hacia: 'CH-SIM-A', relacion: 'complementa', porque: 'Se apoyan.' });
    expect(mapa.parecidos.find((p: any) => p.desde === 'CH-SIM-A' && p.hacia === 'CH-SIM-B')).toBeTruthy();
    // Laboratorio: crear (idempotente), reglas de estado, entrevistas y pendiente en ARC.
    const cid = uid();
    expect((await post('/api/private/chronos/casos', { cliente_id: uid(), libro_id: 'CH-SIM-A', titulo: 'x', ambito: 'otro' })).status).toBe(400);
    const c = (await post('/api/private/chronos/casos', { cliente_id: cid, libro_id: 'CH-SIM-A', titulo: 'Cobranza con escucha', ambito: 'caene', idea_id: 'a1', hipotesis: 'Si etiqueto, pagan antes.' })).body.caso;
    expect(c).toMatchObject({ estado: 'propuesta', ambito: 'caene', entrevistas: [] });
    expect((await post('/api/private/chronos/casos', { cliente_id: cid, libro_id: 'CH-SIM-A', titulo: 'otro', ambito: 'caene' })).body.repetido).toBe(true);
    expect((await post(`/api/private/chronos/caso/${c.id}`, { estado: 'prueba' })).status).toBe(400);
    expect((await post(`/api/private/chronos/caso/${c.id}`, { accion: 'Llamar con etiquetas', indicador: 'Días hasta el pago', estado: 'prueba' })).body.caso.estado).toBe('prueba');
    expect((await post(`/api/private/chronos/caso/${c.id}`, { estado: 'verificada', resultado: 'Pagó en 5 días' })).status).toBe(400);
    const e = (await post(`/api/private/chronos/caso/${c.id}`, { entrevistas: [{ id: 'e1', quien: 'Contadora del auspiciador', fecha: '2027-01-10', hecha: true }] })).body.caso;
    expect(e.entrevistas[0]).toMatchObject({ quien: 'Contadora del auspiciador', hecha: true });
    const v = (await post(`/api/private/chronos/caso/${c.id}`, { estado: 'verificada', resultado: 'Pagó en 5 días', evidencia: 'Voucher del 12 de enero' })).body.caso;
    expect(v.estado).toBe('verificada');
    expect(v.verificada).toBeTruthy();
    const manana = new Date(Date.now() - 5 * 3_600_000 + 86_400_000).toISOString().slice(0, 10);
    expect((await post(`/api/private/chronos/caso/${c.id}/arc`, { fecha: '2000-01-01', hora: '09:00' })).status).toBe(400);
    const arc = (await post(`/api/private/chronos/caso/${c.id}/arc`, { fecha: manana, hora: '09:00' })).body;
    expect(arc.aviso_id).toBeTruthy();
    const aviso = (await llamar('/api/private/avisos?origen=arc')).body.avisos.find((a: any) => a.id === arc.aviso_id);
    expect(aviso).toMatchObject({ titulo: 'Caso: Cobranza con escucha', tema: 'corpcaene' });
    expect((await llamar('/api/private/chronos/libro/CH-SIM-A')).body.casos[0]).toMatchObject({ id: c.id, aviso_id: arc.aviso_id });
    expect((await llamar('/api/private/chronos/casos')).body.casos[0]).toMatchObject({ libro_titulo: 'Negociar con calma' });
    const ap = (await llamar('/api/private/chronos')).body.aplicacion;
    expect(ap.verificadas).toBe(2); // la nota verificada de antes + este caso
  });

  it('un respaldo de 0.28 (sin tablas de repaso ni plan) todavía se puede restaurar', async () => {
    const r = (await llamar('/api/private/chronos/respaldo')).body.respaldo;
    expect(r.conteos.ch_repaso).toBeGreaterThan(0);
    const viejo = structuredClone(r);
    for (const t of ['ch_repaso', 'ch_intento', 'ch_plan', 'ch_caso']) delete viejo.datos[t];
    const { createHash } = await import('node:crypto');
    viejo.sha256 = createHash('sha256').update(JSON.stringify(viejo.datos)).digest('hex');
    const vista = await post('/api/private/chronos/restaurar', { respaldo: viejo });
    expect(vista.status).toBe(200);
    expect(vista.body.nuevos.ch_repaso).toBe(0);
  });

  it('migración v1.5: vista previa, confirmación, repetir no duplica y un archivo dañado no cambia nada', async () => {
    const antes = (await llamar('/api/private/chronos')).body.libros.length;
    expect((await post('/api/private/chronos/importar-v15', { estado: { nada: 1 }, confirmar: true })).status).toBe(400);
    expect((await llamar('/api/private/chronos')).body.libros.length).toBe(antes);
    const vista = (await post('/api/private/chronos/importar-v15', { estado: { schema: 'chronos.backup.v1', state: estadoV15() } })).body;
    expect(vista).toMatchObject({ aplicado: false, nuevos: 2, ya_importados: 0 });
    expect(vista.conteos).toMatchObject({ libros: 2, ideas: 3, relaciones_huerfanas: 1 });
    expect((await llamar('/api/private/chronos')).body.libros.length).toBe(antes);
    const hecho = (await post('/api/private/chronos/importar-v15', { estado: estadoV15(), confirmar: true })).body;
    expect(hecho.aplicado).toBe(true);
    const despues = (await llamar('/api/private/chronos')).body.libros;
    expect(despues.length).toBe(antes + 2);
    expect(despues.find((l: any) => l.id === 'CH-UNO')).toMatchObject({ paginas_total: 120, tiene_portada: true });
    const otra = (await post('/api/private/chronos/importar-v15', { estado: estadoV15(), confirmar: true })).body;
    expect(otra).toMatchObject({ nuevos: 0, ya_importados: 2 });
    expect((await llamar('/api/private/chronos')).body.libros.length).toBe(antes + 2);
    expect(server.sql('SELECT COUNT(*) AS n FROM ch_legado')[0].n).toBe(1);
  });

  it('importar v1.5 otra vez no pisa una ficha nueva del repositorio', async () => {
    const nueva = paqueteMinimo({ id: 'CH-DOS', libro: { titulo: 'Libro Dos', autor: 'Autor Dos' }, tesis: 'Ficha nueva procesada.' });
    server.ediciones.chronos.push({ path: 'chronos/libros/CH-DOS.json', sha: 'sha-dos', contenido: JSON.stringify(nueva) });
    await post('/api/private/chronos/sincronizar', {});
    const vista = (await post('/api/private/chronos/importar-v15', { estado: estadoV15(), confirmar: true })).body;
    expect(vista.libros.find((l: any) => l.id === 'CH-DOS').ficha_nueva).toBe(true);
    expect(vista.avisos.join(' ')).toMatch(/ficha nueva/);
    expect((await llamar('/api/private/chronos/libro/CH-DOS')).body.paquete.datos.tesis).toBe('Ficha nueva procesada.');
  });

  it('respaldo: exporta, restaura en una base vacía igual a la original y rechaza un respaldo alterado', async () => {
    const r = (await llamar('/api/private/chronos/respaldo')).body.respaldo;
    expect(r.formato).toBe('stark-chronos-respaldo/1');
    const alterado = structuredClone(r);
    alterado.datos.ch_nota[0].texto = 'cambiado';
    expect((await post('/api/private/chronos/restaurar', { respaldo: alterado, confirmar: true })).status).toBe(400);
    const igual = (await post('/api/private/chronos/restaurar', { respaldo: r })).body;
    expect(Object.values(igual.nuevos).every((n) => n === 0)).toBe(true);
    server.sql(['ch_libro', 'ch_sesion', 'ch_nota', 'ch_coleccion', 'ch_coleccion_libro', 'ch_paquete', 'ch_portada', 'ch_legado', 'ch_repaso', 'ch_intento', 'ch_plan', 'ch_caso'].map((t) => `DELETE FROM ${t};`).join(' '));
    expect((await llamar('/api/private/chronos')).body.libros).toHaveLength(0);
    const vista = (await post('/api/private/chronos/restaurar', { respaldo: r })).body;
    expect(vista.nuevos.ch_libro).toBe(r.conteos.ch_libro);
    expect((await llamar('/api/private/chronos')).body.libros).toHaveLength(0);
    await post('/api/private/chronos/restaurar', { respaldo: r, confirmar: true });
    const de_nuevo = (await llamar('/api/private/chronos/respaldo')).body.respaldo;
    expect(de_nuevo.conteos).toEqual(r.conteos);
    expect(de_nuevo.sha256).toBe(r.sha256);
    const img = await fetch(`${server.url}/api/private/chronos/portada/${libroId}`, { headers: { Cookie: cookie } });
    expect(img.status).toBe(200);
  });
});
