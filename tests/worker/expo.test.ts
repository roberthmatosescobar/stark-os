// EXPO · marca personal: metas, calendario editorial, borradores en la voz del autor (sin marcas prohibidas ni cifras
// inventadas), camino a speaker y resultados. Datos sintéticos.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { avanceMetas, lunesDe, primerosLunes, resumenResultados, revisarMarca } from '../../worker/expo';

let server: any;
let cookie = '';
const llamar = (ruta: string, init: RequestInit = {}, conSesion = true) =>
  fetch(server.url + ruta, {
    ...init,
    headers: { 'Content-Type': 'application/json', Origin: server.url, ...(conSesion ? { Cookie: cookie } : {}), ...(init.headers ?? {}) },
  }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => ({}))) as any }));
const enviar = (ruta: string, cuerpo: unknown, metodo = 'POST') => llamar(ruta, { method: metodo, body: JSON.stringify(cuerpo) });
let hoy = '';

beforeAll(async () => {
  server = await startServer(8897);
  // Mismo reloj que el Worker (cerca de la medianoche de Lima va corrido).
  hoy = new Date(server.ahora() - 5 * 3600e3).toISOString().slice(0, 10);
  cookie = server.crearSesion();
  const ayer = new Date(Date.now() - 29 * 3600e3).toISOString();
  server.sql(
    `INSERT INTO articulo (id, titulo, resumen, idioma, url, enlace, medio, fuente_id, fuente_nombre, categoria, publicado, region, temas, relacionadas, primera_edicion, ultima_edicion)
     VALUES ('a0e0000000000001', 'Un banco adopta IA en atención', 'Un banco ordenó sus datos antes de automatizar.', 'es', 'https://ejemplo.test/a', 'directo', 'Medio Sintético', 'f1', 'Fuente', 'ia', '${ayer}', 'PE', '[]', '[]', 'e1', 'e1');
     INSERT INTO edicion_articulo (edicion_id, articulo_id, orden, puntaje, portada, destacada) VALUES ('e1', 'a0e0000000000001', 1, 9.5, 1, 1);
     INSERT INTO ch_paquete (id, version, origen, datos, actualizado) VALUES ('CH-SINT', '1', 'repositorio', '{"libro":{"titulo":"Libro Sintético","autor":"Autora Ficticia"},"tesis":"Ordenar antes de automatizar.","ideas":[{"titulo":"Procesos primero","que_dice":"Sin procesos claros la tecnología no rinde."}]}', '2026-12-01');
     INSERT INTO ch_libro (id, titulo, autor, estado, paquete_id, creado, actualizado) VALUES ('CH-SINT', 'Libro Sintético', 'Autora Ficticia', 'leyendo', 'CH-SINT', '2026-12-01', '2026-12-01');`,
  );
}, 120_000);
afterAll(() => server?.stop());

describe('cálculos', () => {
  it('fechas del calendario', () => {
    expect(lunesDe('2026-12-26')).toBe('2026-12-21');
    expect(lunesDe('2026-12-21')).toBe('2026-12-21');
    expect(primerosLunes('2026-12-26', 3)).toEqual(['2027-01-04', '2027-02-01']);
  });
  it('avance de metas con ritmo real', () => {
    const [m] = avanceMetas([{ id: 'x', metrica: 'contactos', objetivo: 1000, fecha: '2027-01-31' }], [
      { metrica: 'contactos', valor: 700, fecha: '2027-01-01' },
      { metrica: 'contactos', valor: 770, fecha: '2027-01-08' },
    ], '2027-01-10');
    expect(m).toMatchObject({ actual: 770, falta: 230, dias: 21, por_semana: 77, ritmo_semanal: 70, estado: 'atrasada' });
    expect(avanceMetas([{ id: 'y', metrica: 'contactos', objetivo: 10, fecha: '2027-01-31' }], [], '2027-01-10')[0].estado).toBe('sin_datos');
  });
  it('marcas prohibidas y CAENE solo si la fuente es de CAENE', () => {
    expect(revisarMarca('Vi lo que hizo CADE esta semana', 'fuente')).toHaveLength(1);
    expect(revisarMarca('En CAENE lo aplicamos', 'nota sin la palabra')).toHaveLength(1);
    expect(revisarMarca('En CAENE lo aplicamos', 'comentario sobre CAENE')).toHaveLength(0);
  });
  it('resumen de resultados', () => {
    const base = { origen_tipo: null, origen_id: null, nota: '', borrador: null, enlace: null, publicado: '2027-01-01', publicado_ts: null, pilar: null, carrusel: null, guardados: null, envios: null, visitas_perfil: null, seguidores: 2, medido: 'x' };
    const r = resumenResultados([
      { ...base, id: 1, tipo: 'semana_ia', titulo: 'A', fecha: '2027-01-01', estado: 'publicado', impresiones: 1000, reacciones: 30, comentarios: 5, compartidos: 5 },
      { ...base, id: 2, tipo: 'libro_mes', titulo: 'B', fecha: '2027-01-02', estado: 'publicado', impresiones: 500, reacciones: 40, comentarios: 8, compartidos: 2 },
    ]);
    expect(r).toMatchObject({ publicaciones: 2, impresiones: 1500, interaccion: 6, seguidores: 4 });
    expect(r.mejores[0].titulo).toBe('B');
  });
});

describe('EXPO en la app', () => {
  it('es privado', async () => {
    expect((await llamar('/api/private/expo', {}, false)).status).toBe(401);
  });
  it('arma solo el calendario fijo (sin duplicar) y registra metas y avances', async () => {
    const a = await llamar('/api/private/expo');
    expect(a.status).toBe(200);
    const semanales = a.body.piezas.filter((p: any) => p.tipo === 'semana_ia');
    expect(semanales).toHaveLength(8);
    expect(semanales[0].fecha).toBe(lunesDe(hoy));
    expect(a.body.piezas.some((p: any) => p.tipo === 'libro_mes')).toBe(true);
    expect((await llamar('/api/private/expo')).body.piezas.filter((p: any) => p.tipo === 'semana_ia')).toHaveLength(8);
    expect(a.body.metas).toEqual([]);
    await enviar('/api/private/expo/meta', { metrica: 'contactos', objetivo: 1200, fecha: '2099-02-28' });
    const r = await enviar('/api/private/expo/registro', { metrica: 'contactos', valor: 850 });
    expect(r.body.metas[0]).toMatchObject({ objetivo: 1200, actual: 850, falta: 350, estado: 'sin_ritmo' });
    expect((await enviar('/api/private/expo/registro', { valor: 'mucho' })).status).toBe(400);
  });
  it('borrador de «IA de la semana» desde el radar, en la voz del autor', async () => {
    const pieza = (await llamar('/api/private/expo')).body.piezas.find((p: any) => p.tipo === 'semana_ia' && p.fecha === lunesDe(hoy));
    const antes = server.ediciones.gemini.length;
    const r = await enviar(`/api/private/expo/pieza/${pieza.id}/borrador`, {});
    expect(r.status).toBe(200);
    const prompt = server.ediciones.gemini[antes].cuerpo.contents[0].parts[0].text as string;
    expect(prompt).toContain('Un banco adopta IA en atención');
    expect(prompt).toContain('más comas y menos puntos');
    expect(prompt).toContain('Nunca menciones a CADE');
    const hecha = r.body.piezas.find((p: any) => p.id === pieza.id);
    expect(hecha.estado).toBe('borrador');
    expect(hecha.borrador).toContain('Lo más importante de IA');
  });
  it('rechaza un borrador que nombra a la competencia', async () => {
    const pieza = (await llamar('/api/private/expo')).body.piezas.find((p: any) => p.tipo === 'semana_ia' && p.fecha > lunesDe(hoy));
    server.ediciones.geminiModo = 'expo_cade';
    const r = await enviar(`/api/private/expo/pieza/${pieza.id}/borrador`, {});
    server.ediciones.geminiModo = 'ok';
    expect(r.status).toBe(422);
    expect(r.body.message).toContain('marca que no quieres nombrar');
  });
  it('«Libro del mes» toma el paquete de Chronos; publicar y anotar resultados', async () => {
    const libro = (await llamar('/api/private/expo')).body.piezas.find((p: any) => p.tipo === 'libro_mes');
    const antes = server.ediciones.gemini.length;
    const r = await enviar(`/api/private/expo/pieza/${libro.id}/borrador`, {});
    expect(r.status).toBe(200);
    expect(server.ediciones.gemini[antes].cuerpo.contents[0].parts[0].text).toContain('Libro: Libro Sintético — Autora Ficticia');
    expect(r.body.piezas.find((p: any) => p.id === libro.id)).toMatchObject({ origen_tipo: 'libro', origen_id: 'CH-SINT' });
    const pub = await enviar(`/api/private/expo/pieza/${libro.id}`, { estado: 'publicado', enlace: 'https://www.linkedin.com/posts/sintetico' }, 'PATCH');
    expect(pub.body.piezas.find((p: any) => p.id === libro.id).estado).toBe('publicado');
    expect((await enviar(`/api/private/expo/pieza/${libro.id}`, { enlace: 'http://inseguro.test' }, 'PATCH')).status).toBe(400);
    const res = await enviar(`/api/private/expo/pieza/${libro.id}/resultado`, { impresiones: 1000, reacciones: 40, comentarios: 6, compartidos: 4, seguidores: 3 }, 'PUT');
    expect(res.body.resultados).toMatchObject({ publicaciones: 1, medidas: 1, impresiones: 1000, interaccion: 5, seguidores: 3 });
  });
  it('pieza propia desde una idea y borrado', async () => {
    const r = await enviar('/api/private/expo/pieza', { tipo: 'post', titulo: 'Gobernanza de IA en directorios', fecha: hoy });
    expect(r.status).toBe(201);
    const p = r.body.piezas.find((x: any) => x.titulo === 'Gobernanza de IA en directorios');
    expect((await enviar(`/api/private/expo/pieza/${p.id}/borrador`, {})).status).toBe(400); // sin comentario ni origen
    expect((await llamar(`/api/private/expo/pieza/${p.id}`, { method: 'DELETE' })).body.piezas.some((x: any) => x.id === p.id)).toBe(false);
  });
  it('camino a speaker: charla, estructura, ensayos y escenarios', async () => {
    let r = await enviar('/api/private/expo/charla', { titulo: 'Charla de Prueba', duracion: 20 });
    const c = r.body.charlas.find((x: any) => x.titulo === 'Charla de Prueba');
    expect(c.id).toBe('charla-de-prueba');
    r = await enviar(`/api/private/expo/charla/${c.id}/estructura`, {});
    expect(r.body.charlas.find((x: any) => x.id === c.id)).toMatchObject({ estado: 'estructura' });
    expect(r.body.charlas.find((x: any) => x.id === c.id).estructura).toContain('Apertura con gancho');
    r = await enviar('/api/private/expo/ensayo', { charla_id: c.id, minutos: 22, nota: 4, aprendizaje: 'Menos muletillas' });
    expect(r.body.ensayos[0]).toMatchObject({ charla_id: c.id, minutos: 22, nota: 4 });
    expect(r.body.charlas.find((x: any) => x.id === c.id).estado).toBe('ensayando');
    expect((await enviar('/api/private/expo/ensayo', { charla_id: 'no-existe', minutos: 5 })).status).toBe(400);
    r = await enviar('/api/private/expo/evento', { organizacion: 'Gremio Sintético', tipo: 'gremio' });
    const ev = r.body.eventos.find((x: any) => x.organizacion === 'Gremio Sintético');
    expect(ev.estado).toBe('por_explorar');
    r = await enviar(`/api/private/expo/evento/${ev.id}`, { estado: 'postulado', fecha: '2027-03-10', contacto: 'Organizadora' }, 'PATCH');
    expect(r.body.eventos.find((x: any) => x.id === ev.id)).toMatchObject({ estado: 'postulado', fecha: '2027-03-10' });
  });
});
