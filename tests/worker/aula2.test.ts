// Academias 2.0 (0.40): formato 2.0 de las clases, repaso unificado y «empezar de cero». Datos 100 % sintéticos.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { validarFormato2, leerBloque, tarjetasDeClase, esFormato2 } from '../../worker/clase2';
import { analizarClase } from '../../worker/executive';

const cerca = (lang: string, cuerpo: unknown) => ['```' + lang, typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo, null, 1), '```', ''].join('\n');
const comprueba = (id: string) =>
  cerca('comprueba', {
    id,
    preguntas: ['a', 'b', 'c', 'd'].map((p) => ({ id: p, enunciado: `Pregunta ${p}`, opciones: ['Sí', 'No'], correcta: 0, explicacion: 'Porque sí.' })),
  });
const ejercicio = (id: string, lab?: string) =>
  cerca('ejercicio', {
    id,
    titulo: `Ejercicio ${id}`,
    minutos: 25,
    consigna: 'Haz algo.',
    rubrica: [
      { criterio: 'Claridad', niveles: ['Baja', 'Media', 'Alta'] },
      { criterio: 'Estructura', niveles: ['Baja', 'Media', 'Alta'] },
    ],
    pista: 'Empieza por la idea.',
    solucion: 'Modelo.',
    ...(lab ? { lab } : {}),
  });
export function clase2(id = 'SEA-901', extra = '') {
  return [
    `# STARK Executive Academy — ${id} v2.0`,
    '',
    '## Clase 901 — Clase de prueba 2.0',
    '',
    `- Código: ${id}`,
    '- Versión: 2.0',
    '- Formato: 2.0',
    '',
    '# Agenda',
    '',
    '### Agenda académica',
    '',
    '| Unidad | Minutos |',
    '|---|---|',
    '| Teoría 1 | 60 |',
    '| Teoría 2 | 60 |',
    '| Práctica | 50 |',
    '| Cierre | 10 |',
    '',
    '# Teoría',
    '',
    'Texto.',
    '',
    comprueba('u1'),
    comprueba('u2'),
    comprueba('u3'),
    cerca('tip', 'Haz una pausa antes del dato clave.\nFuente: Guía sintética | https://example.org/guia'),
    cerca('tip', 'Termina con una petición concreta.'),
    cerca('dato', { texto: 'Dato sintético.', fuente: 'Fuente sintética', url: 'https://example.org/dato' }),
    cerca('dato', { texto: 'Otro dato sintético.', fuente: 'Fuente sintética', url: 'https://example.org/dato2' }),
    '# Práctica',
    '',
    ejercicio('e1', 'voz'),
    ejercicio('e2'),
    cerca('errores', [{ mal: 'Empezar pidiendo perdón.', bien: 'Empezar con la conclusión.', por_que: 'Resta autoridad.' }]),
    cerca(
      'tarjetas',
      Array.from({ length: 8 }, (_, i) => ({ id: `t${i + 1}`, frente: `Pregunta ${i + 1}`, reverso: `Respuesta ${i + 1}` })),
    ),
    cerca('usalo-hoy', 'Abre tu próxima reunión con la conclusión.'),
    extra,
  ].join('\n');
}

describe('Formato 2.0 (funciones puras)', () => {
  it('acepta una clase completa y cuenta sus bloques', () => {
    const md = clase2();
    expect(esFormato2(md)).toBe(true);
    expect(validarFormato2(md)).toEqual({ comprueba: 3, preguntas: 12, tarjetas: 8, tips: 2, datos: 2, ejercicios: 2, errores: 1, usalo_hoy: 1 });
    const v = analizarClase(md);
    expect(typeof v).toBe('object');
    expect(v).toMatchObject({ formato: '2.0', advertencias: [] });
    expect(tarjetasDeClase(md)).toHaveLength(8);
  });
  it('rechaza un dato sin enlace https y no deja importar la clase', () => {
    expect(leerBloque('dato', JSON.stringify({ texto: 'x', fuente: 'y', url: 'http://inseguro.org' }))).toMatch(/https/);
    const md = clase2('SEA-901', cerca('dato', { texto: 'Sin fuente', fuente: '', url: 'https://example.org' }));
    expect(analizarClase(md)).toMatch(/Dato/);
  });
  it('exige los mínimos de rigor', () => {
    const md = clase2().replace(comprueba('u3'), '');
    expect(validarFormato2(md)).toMatch(/mínimo es 3/);
  });
  it('separa la fuente del tip y valida la rúbrica', () => {
    const t = leerBloque('tip', 'Texto.\nFuente: Libro | https://example.org/x');
    expect(t).toEqual({ tipo: 'tip', datos: { texto: 'Texto.', fuente: 'Libro', url: 'https://example.org/x' } });
    const malo = JSON.parse(ejercicio('e9').split('\n').slice(1, -2).join('\n'));
    malo.rubrica = [{ criterio: 'Solo uno', niveles: ['a', 'b', 'c'] }];
    expect(leerBloque('ejercicio', JSON.stringify(malo))).toMatch(/rúbrica/);
  });
  it('las clases sin «Formato: 2.0» siguen funcionando como antes', () => {
    const md = clase2().replace('- Formato: 2.0\n', '');
    expect(analizarClase(md)).toMatchObject({ formato: '1' });
  });
});

let server: any;
let cookie = '';
const llamar = (path: string, init: RequestInit = {}) =>
  fetch(server.url + path, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie, ...(init.headers ?? {}) } }).then(
    async (r) => ({ status: r.status, body: (await r.json().catch(() => null)) as any }),
  );
const post = (path: string, body: unknown) => llamar(path, { method: 'POST', body: JSON.stringify(body) });

beforeAll(async () => {
  server = await startServer(8886);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('Aula 2.0 (API)', () => {
  it('importa una clase 2.0, añade sus tarjetas y las repasa', async () => {
    const imp = await post('/api/private/executive/importar', { markdown: clase2(), confirmar: true });
    expect(imp.status).toBe(201);
    expect(imp.body.vista.resumen2.tarjetas).toBe(8);

    const malo = await post('/api/private/executive/importar', { markdown: clase2('SEA-902', cerca('dato', { texto: 'x', fuente: 'y', url: 'nada' })), confirmar: true });
    expect(malo.status).toBe(400);

    const act = await post('/api/private/aula/clase/SEA-901/tarjetas', {});
    expect(act.body).toMatchObject({ ok: true, añadidas: 8 });
    const ver = await llamar('/api/private/aula/clase/SEA-901/tarjetas');
    expect(ver.body.activas).toHaveLength(8);

    // Aún no vencen (primer repaso: mañana).
    let r = await llamar('/api/private/aula/repaso');
    expect(r.body.tarjetas).toHaveLength(0);
    expect(r.body.programadas).toBe(8);

    // Simula que ya vencieron.
    server.sql("UPDATE ac_tarjeta SET vence = '2000-01-01'");
    r = await llamar('/api/private/aula/repaso');
    expect(r.body.por_academia.SEA).toBe(8);
    const id = r.body.tarjetas[0].id;
    const f = await post(`/api/private/aula/tarjeta/${encodeURIComponent(id)}`, { resultado: 'fallo' });
    expect(f.body.otra_vez_hoy).toBe(true);
    const a = await post(`/api/private/aula/tarjeta/${encodeURIComponent(id)}`, { resultado: 'autonomo' });
    expect(a.body.otra_vez_hoy).toBe(false);
    expect((await post(`/api/private/aula/tarjeta/${encodeURIComponent(id)}`, { resultado: 'otro' })).status).toBe(400);
  });

  it('empezar de cero: vista previa, archivo fiel y limpieza', async () => {
    await llamar('/api/private/executive/clase/SEA-901/progreso', { method: 'PUT', body: JSON.stringify({ clave: 'cq:u1.a', valor: '0' }) });
    await llamar('/api/private/executive/clase/SEA-901/nota', { method: 'PUT', body: JSON.stringify({ seccion: 'Teoría', texto: 'Apunte sintético' }) });
    expect((await post('/api/private/aula/archivar', { academias: [] })).status).toBe(400);
    const vista = await post('/api/private/aula/archivar', { academias: ['SEA'] });
    expect(vista.body.vista_previa).toMatchObject({ 'SEA:ea_progreso': 1, 'SEA:ea_nota': 1, 'SEA:ac_tarjeta': 8 });
    // La vista previa no borra nada.
    expect((await llamar('/api/private/executive/clase/SEA-901')).body.progreso).toEqual({ 'cq:u1.a': '0' });

    const hecho = await post('/api/private/aula/archivar', { academias: ['SEA'], confirmar: true });
    expect(hecho.status).toBe(201);
    expect(hecho.body.resumen).toMatchObject({ 'SEA:ea_progreso': 1, 'SEA:ea_nota': 1, 'SEA:ac_tarjeta': 8 });
    const c = await llamar('/api/private/executive/clase/SEA-901');
    expect(c.body.progreso).toEqual({});
    expect(c.body.notas).toEqual([]);
    expect((await llamar('/api/private/aula/clase/SEA-901/tarjetas')).body.activas).toHaveLength(0);

    const arch = await llamar('/api/private/aula/archivo');
    expect(arch.body.archivo.find((x: any) => x.tabla === 'SEA:ac_tarjeta').filas).toBe(8);
    expect(arch.body.reinicio.SEA).toBeTruthy();
    // La clase misma sigue ahí.
    expect(c.body.clase.id).toBe('SEA-901');
  });
});
