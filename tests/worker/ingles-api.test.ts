// Stark English Academy (0.24): sincronización, corrección en el servidor, errores, repasos, tiempo y JARVIS.
// La lección de prueba es sintética: el contenido real vive solo en el repositorio privado.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
import { analizarLeccion } from '../../worker/ingles-leccion';
import { fechaLima, sumarDias } from '../../worker/ingles-calculo';

let server: any;
let cookie = '';
const llamar = (path: string, init: RequestInit = {}) =>
  fetch(server.url + path, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie, ...(init.headers ?? {}) } }).then(
    async (r) => ({ status: r.status, body: (await r.json().catch(() => null)) as any }),
  );
const post = (path: string, body: unknown) => llamar(path, { method: 'POST', body: JSON.stringify(body) });
const uid = () => crypto.randomUUID();

const ej = { en: 'Hello.', es: 'Hola.', nota: '' };
const base = (id: string, tipo: string, practica: string, habilidad: string, minutos: number, extra: object) => ({
  id, tipo, practica, habilidad, titulo: `Actividad ${id}`, minutos, objetivo: 'o', ensenanza: 'e', ejemplo: ej, pista: 'p', solucion: 's', ejemplo2: ej, evidencia: 'v', ...extra,
});
export function leccionPrueba(version = '1.0') {
  return {
    formato: 'stark-english/1', id: 'ENG-A1-900', version, nivel: 'A1', curso: 'Prueba', unidad: '0', semana: 1, dia: 1,
    titulo: 'Lección de prueba', meta: 'Probar', estado: 'prueba', fuente: 'sintética',
    bloques: [
      {
        id: 'academico', nombre: 'Académico', minutos: 90,
        actividades: [
          base('a1', 'eleccion', 'lengua', 'vocabulary', 45, { guiada: [{ id: '1', enunciado: 'Mañana', opciones: ['Good morning', 'Good night'], correcta: 0 }] }),
          base('a2', 'escribir', 'lengua', 'grammar', 45, { guiada: [{ id: '1', enunciado: 'Soy de Lima.', respuestas: ["I'm from Lima"], explicacion: 'I am + from.' }] }),
        ],
      },
      { id: 'escucha', nombre: 'Escucha', minutos: 30, actividades: [base('b1', 'shadowing', 'fluidez', 'pronunciation', 30, { frases: ['Hello.'] })] },
      {
        id: 'comunicacion', nombre: 'Comunicación', minutos: 60,
        actividades: [base('c1', 'produccion', 'output', 'speaking', 60, { modo: 'oral', consigna: 'Preséntate', claves: ["I'm", 'from'] })],
      },
    ],
    tarjetas: [{ id: 't1', es: 'Mucho gusto.', en: ['Nice to meet you'] }, { id: 't2', es: 'Buenos días.', en: ['Good morning'] }],
  };
}

const hoy = () => fechaLima(server.ahora());

beforeAll(async () => {
  server = await startServer(8811);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('Lecciones', () => {
  it('el validador rechaza bloques que no suman y respuestas correctas fuera de rango', () => {
    expect(typeof analizarLeccion(JSON.stringify(leccionPrueba()))).toBe('object');
    const mal = leccionPrueba();
    mal.bloques[0].minutos = 80;
    expect(analizarLeccion(JSON.stringify(mal))).toMatch(/suman 90 min, no 80/);
    const mal2 = leccionPrueba();
    (mal2.bloques[0].actividades[0] as any).guiada[0].correcta = 5;
    expect(analizarLeccion(JSON.stringify(mal2))).toMatch(/respuesta correcta/);
    expect(analizarLeccion('{nope')).toMatch(/JSON/);
  });
  it('2.0: los tips y datos se aceptan; un dato sin enlace https se rechaza', () => {
    const l: any = leccionPrueba();
    l.datos = [{ texto: 'Dato sintético', fuente: 'Fuente sintética', url: 'https://example.org' }];
    l.tips = [{ texto: 'Tip sin fuente' }];
    expect(typeof analizarLeccion(JSON.stringify(l))).toBe('object');
    l.datos = [{ texto: 'Dato sintético', fuente: 'Fuente sintética', url: 'ftp://example.org' }];
    expect(analizarLeccion(JSON.stringify(l))).toMatch(/fuente verificable/);
  });

  it('sincroniza desde el repositorio privado y solo vuelve a descargar lo que cambió', async () => {
    server.ediciones.ingles.push({ path: 'academia/ingles/ENG-A1-900.json', sha: 'a1', contenido: JSON.stringify(leccionPrueba()) });
    server.ediciones.ingles.push({ path: 'academia/ingles/roto.json', sha: 'b1', contenido: '{"formato":"otro"}' });
    const r = await post('/api/private/ingles/sincronizar', {});
    expect(r.body.sync).toMatchObject({ estado: 'ok', revisados: 2, cargados: ['ENG-A1-900 v1.0'] });
    expect(r.body.sync.errores[0]).toMatchObject({ archivo: 'roto.json' });
    const r2 = await post('/api/private/ingles/sincronizar', {});
    expect(r2.body.sync.cargados).toEqual([]);
    const res = (await llamar('/api/private/ingles')).body;
    expect(res.lecciones).toEqual([expect.objectContaining({ id: 'ENG-A1-900', minutos: 180, actividades: 4, hechas: 0 })]);
    expect(res.plan).toMatchObject({ inicio: '2026-12-21', resumen: { horas: 525 } });
  });
});

describe('Clase', () => {
  it('el servidor corrige: un fallo crea un error y devuelve la solución; el modo distingue primero, asistido y posterior', async () => {
    const f = await post('/api/private/ingles/intento', { cliente_id: uid(), leccion_id: 'ENG-A1-900', actividad_id: 'a2', item_id: '1', respuesta: 'I from Lima' });
    expect(f.body).toMatchObject({ correcto: false, modo: 'primero', solucion: "I'm from Lima", error: { cerrado: false, aciertos: 0 } });
    const a = await post('/api/private/ingles/intento', { cliente_id: uid(), leccion_id: 'ENG-A1-900', actividad_id: 'a2', item_id: '1', respuesta: 'i am from lima', ayuda: true });
    expect(a.body).toMatchObject({ correcto: true, modo: 'asistido', solucion: null });
    const e = await post('/api/private/ingles/intento', { cliente_id: uid(), leccion_id: 'ENG-A1-900', actividad_id: 'a1', item_id: '1', respuesta: '0' });
    expect(e.body).toMatchObject({ correcto: true, modo: 'primero', error: null });
  });

  it('un intento repetido (mismo id) no se cuenta dos veces', async () => {
    const id = uid();
    await post('/api/private/ingles/intento', { cliente_id: id, leccion_id: 'ENG-A1-900', actividad_id: 'a1', item_id: '1', respuesta: '1' });
    const r = await post('/api/private/ingles/intento', { cliente_id: id, leccion_id: 'ENG-A1-900', actividad_id: 'a1', item_id: '1', respuesta: '1' });
    expect(r.body).toMatchObject({ repetido: true, modo: 'posterior' });
  });

  it('el error se cierra con dos aciertos autónomos en días distintos', async () => {
    const p = (await llamar('/api/private/ingles/practica')).body;
    const err = p.errores.find((e: any) => e.actividad_id === 'a2');
    expect(err).toMatchObject({ esperado: "I'm from Lima", cerrado: false, toca_hoy: false });
    // Simula que el acierto anterior fue ayer.
    server.sql(`UPDATE in_error SET aciertos = '["${sumarDias(hoy(), -1)}"]', siguiente = '${hoy()}' WHERE id = '${err.id}'`);
    const r = await post('/api/private/ingles/intento', { cliente_id: uid(), leccion_id: 'ENG-A1-900', actividad_id: 'a2', item_id: '1', respuesta: "I'm from Lima", origen: 'error' });
    expect(r.body.error).toEqual({ cerrado: true, aciertos: 2 });
  });

  it('guarda dónde quedaste y, al terminar todo, las tarjetas entran al repaso para mañana', async () => {
    await post('/api/private/ingles/progreso', { leccion_id: 'ENG-A1-900', actividad_id: 'a2', item: 0, borrador: 'mi borrador' });
    expect((await llamar('/api/private/ingles')).body.cursor).toMatchObject({ leccion_id: 'ENG-A1-900', actividad_id: 'a2' });
    for (const a of ['a1', 'a2', 'b1']) await post('/api/private/ingles/progreso', { leccion_id: 'ENG-A1-900', actividad_id: a, estado: 'hecha' });
    const r = await post('/api/private/ingles/progreso', { leccion_id: 'ENG-A1-900', actividad_id: 'c1', estado: 'hecha' });
    expect(r.body.tarjetas_nuevas).toBe(2);
    const l = (await llamar('/api/private/ingles/leccion/ENG-A1-900')).body;
    expect(l.progreso.a2).toMatchObject({ estado: 'hecha', borrador: 'mi borrador' });
    expect((await llamar('/api/private/ingles/practica')).body.tarjetas).toEqual([]);
  });

  it('tarjeta: acierto sube el intervalo; fallo vuelve a mañana', async () => {
    server.sql(`UPDATE in_tarjeta SET vence = '${hoy()}'`);
    const t = (await llamar('/api/private/ingles/practica')).body.tarjetas;
    expect(t).toHaveLength(2);
    const ok = await post(`/api/private/ingles/tarjeta/${encodeURIComponent('ENG-A1-900|t1')}`, { respuesta: 'nice to meet you!' });
    expect(ok.body).toMatchObject({ correcto: true, vence: sumarDias(hoy(), 3) });
    const mal = await post(`/api/private/ingles/tarjeta/${encodeURIComponent('ENG-A1-900|t2')}`, { respuesta: 'good night' });
    expect(mal.body).toMatchObject({ correcto: false, vence: sumarDias(hoy(), 1), otra_vez_hoy: true, respuestas: ['Good morning'] });
  });
});

describe('Tiempo, voz y JARVIS', () => {
  it('suma el tiempo real sin contar solapes y lo reparte por tipo de práctica', async () => {
    const ahora = server.ahora();
    const s = (id: string, act: string, ini: number, fin: number) =>
      post('/api/private/ingles/sesion', { id, leccion_id: 'ENG-A1-900', actividad_id: act, inicio: new Date(ahora - ini).toISOString(), fin: new Date(ahora - fin).toISOString() });
    expect((await s('sesion-aaaa-1', 'a1', 600_000, 300_000)).status).toBe(200);
    await s('sesion-aaaa-1', 'a1', 600_000, 240_000); // latido: extiende el mismo intervalo
    await s('sesion-bbbb-2', 'c1', 300_000, 0); // se solapa 60 s con el anterior
    expect((await s('sesion-cccc-3', 'a1', 0, -3_600_000)).status).toBe(400); // fin en el futuro
    const p = (await llamar('/api/private/ingles/progreso')).body;
    expect(p.total_ms).toBe(600_000);
    expect(p.por_tipo).toEqual({ lengua: 360_000, output: 300_000 });
    expect(p.evaluacion.listening).toBeNull();
  });

  it('transcribe en inglés y revisa las palabras clave; el audio no se guarda', async () => {
    server.ediciones.whisperTexto = "Hello, I'm Roberth.";
    const wav = new Uint8Array(4000);
    const r = await fetch(server.url + '/api/private/ingles/transcribir', { method: 'POST', body: wav, headers: { 'Content-Type': 'audio/wav', Origin: server.url, Cookie: cookie } });
    expect(await r.json()).toMatchObject({ ok: true, texto: "Hello, I'm Roberth.", palabras: 3 });
    expect(server.ediciones.whisper.at(-1).language).toBe('en');
    const t = await post('/api/private/ingles/toma', { cliente_id: 'toma-aaaa-0001', leccion_id: 'ENG-A1-900', actividad_id: 'c1', duracion_ms: 9000, habla_ms: 7000, pausas: 2, texto: "Hello, I'm Roberth." });
    expect(t.body.faltan).toEqual(['from']);
  });

  it('JARVIS marca primero (pistas sin la respuesta) y luego entrega la corrección', async () => {
    const r = await post('/api/private/ingles/corregir', { leccion_id: 'ENG-A1-900', actividad_id: 'c1', texto: 'Hello I Roberth, I from Lima', oral: true, toma_id: 'toma-aaaa-0001' });
    expect(r.body.correccion.marcas[0]).toMatchObject({ fragmento: 'I from Lima', pista: 'Falta el verbo to be.' });
    const prompt = server.ediciones.gemini.at(-1).cuerpo.contents[0].parts[0].text;
    expect(prompt).toMatch(/No evalúes el acento/);
    const l = (await llamar('/api/private/ingles/leccion/ENG-A1-900')).body;
    expect(l.tomas[0].correccion.corregido).toBe("Hello, I'm Roberth. I'm from Lima.");
  });

  it('inmersión: minutos manuales, sin fechas futuras', async () => {
    expect((await post('/api/private/ingles/inmersion', { cliente_id: uid(), minutos: 45, tipo: 'escuchar', detalle: 'podcast' })).status).toBe(200);
    expect((await post('/api/private/ingles/inmersion', { cliente_id: uid(), minutos: 10, tipo: 'leer', fecha: sumarDias(hoy(), 2) })).status).toBe(400);
    expect((await llamar('/api/private/ingles')).body.semana.inmersion_min).toBe(45);
  });
});

describe('0.24.1: voz, laboratorio y Pomodoro', () => {
  it('genera el audio de una frase una sola vez y luego lo sirve desde D1', async () => {
    const pedir = () => fetch(server.url + '/api/private/ingles/voz', { method: 'POST', body: JSON.stringify({ texto: 'Nice to meet you.' }), headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie } });
    const a = await pedir();
    expect(a.headers.get('content-type')).toBe('audio/mpeg');
    expect((await a.arrayBuffer()).byteLength).toBe(400);
    const antes = server.ediciones.tts.length;
    expect((await (await pedir()).arrayBuffer()).byteLength).toBe(400);
    expect(server.ediciones.tts.length).toBe(antes);
    expect(server.ediciones.tts[0]).toMatchObject({ modelo: '@cf/deepgram/aura-2-en', speaker: 'pandora', prompt: 'Nice to meet you.' });
  });

  it('la práctica libre del laboratorio guarda tomas y JARVIS las corrige con el tema elegido', async () => {
    const t = await post('/api/private/ingles/toma', { cliente_id: 'libre-aaaa-0001', leccion_id: 'LIBRE', actividad_id: 'libre', duracion_ms: 8000, habla_ms: 6000, pausas: 1, texto: 'I from Lima' });
    expect(t.status).toBe(200);
    const c = await post('/api/private/ingles/corregir', { leccion_id: 'LIBRE', actividad_id: 'libre', texto: 'I from Lima and I like', oral: true, tema: 'my city', toma_id: 'libre-aaaa-0001' });
    expect(c.body.correccion.marcas).toHaveLength(1);
    expect(server.ediciones.gemini.at(-1).cuerpo.contents[0].parts[0].text).toMatch(/Hablar sobre: my city/);
    const lab = (await llamar('/api/private/ingles/laboratorio')).body;
    expect(lab.tomas[0]).toMatchObject({ leccion_id: 'LIBRE', texto: 'I from Lima' });
    expect(lab.tomas[0].correccion.corregido).toBeTruthy();
  });

  it('el Pomodoro acepta una lección de inglés y su tiempo aparece en el resumen', async () => {
    const r = await post('/api/private/pomodoro/iniciar', { tipo: 'enfoque', clase_id: 'ENG-A1-900', minutos: 25 });
    expect(r.status).toBe(200);
    expect(r.body.activo).toMatchObject({ clase_id: 'ENG-A1-900' });
    expect(r.body.activo.titulo).toContain('Lección de prueba');
    expect((await post('/api/private/pomodoro/iniciar', { tipo: 'enfoque', clase_id: 'ENG-XX-1' })).status).toBe(400);
    expect((await llamar('/api/private/ingles')).body.pomodoro_hoy).toMatchObject({ minutos: expect.any(Number) });
  });
});

describe('0.25: voces británicas, tope gratuito y pregeneración', () => {
  const voz = (texto: string, v?: string) =>
    fetch(server.url + '/api/private/ingles/voz', { method: 'POST', body: JSON.stringify({ texto, voz: v }), headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie } });

  it('cada voz es un audio distinto: Draco (británico) y Apollo (EE. UU.)', async () => {
    await voz('Good evening.', 'gb-m');
    await voz('Good evening.', 'us-m');
    const ult = server.ediciones.tts.slice(-2).map((x: any) => x.speaker);
    expect(ult).toEqual(['draco', 'apollo']);
  });

  it('pasado el tope diario de Aura-2 usa MeloTTS, y luego vuelve a la voz británica cuando hay cupo', async () => {
    server.sql(`INSERT INTO in_audio (clave, texto, modelo, mp3, bytes, creado) VALUES ('relleno', '${'x'.repeat(3000)}', '@cf/deepgram/aura-2-en', 'AAAA', 3, '${new Date().toISOString()}')`);
    await voz('Where are you from?', 'gb-f');
    expect(server.ediciones.tts.at(-1).modelo).toBe('@cf/myshell-ai/melotts');
    server.sql("DELETE FROM in_audio WHERE clave = 'relleno'");
    await voz('Where are you from?', 'gb-f');
    expect(server.ediciones.tts.at(-1)).toMatchObject({ modelo: '@cf/deepgram/aura-2-en', speaker: 'pandora' });
  });

  it('el cron deja listo el audio británico de la clase pendiente, sin usar el respaldo', async () => {
    server.sql("DELETE FROM in_progreso WHERE leccion_id = 'ENG-A1-900'");
    const antes = server.ediciones.tts.length;
    await fetch(`${server.url}/__scheduled?cron=${encodeURIComponent('*/30 * * * *')}`);
    await expect.poll(() => server.ediciones.tts.length, { timeout: 15_000 }).toBeGreaterThan(antes);
    expect(server.ediciones.tts.slice(antes).every((x: any) => x.modelo === '@cf/deepgram/aura-2-en')).toBe(true);
    // Los textos de la lección (tarjeta «Nice to meet you») quedan guardados con la voz británica.
    await expect
      .poll(() => server.sql("SELECT texto FROM in_audio WHERE modelo LIKE '%aura%'").map((r: any) => r.texto), { timeout: 20_000 })
      .toContain('Hello.');
  });
});

describe('0.25.1: diagnóstico de la voz', () => {
  it('prueba cada modelo y devuelve el resultado y el tope del día', async () => {
    const r = await post('/api/private/ingles/voz/probar', {});
    expect(r.status).toBe(200);
    expect(r.body.resultados.map((x: any) => x.modelo)).toEqual(['@cf/deepgram/aura-2-en', '@cf/deepgram/aura-1', '@cf/myshell-ai/melotts']);
    expect(r.body.resultados.every((x: any) => x.ok)).toBe(true);
    expect(r.body).toMatchObject({ tope_aura: 3000, ai_configurado: false });
  });
});

describe('0.26: habla, conversación y diccionario', () => {
  it('transcribir devuelve ritmo si Whisper trae tiempos por palabra, y muletillas', async () => {
    server.ediciones.whisperTexto = 'Um, hello. I am from Lima.';
    server.ediciones.whisperSegmentos = [
      { start: 0, end: 4, words: [
        { word: 'Um,', start: 0, end: 0.3 }, { word: 'hello.', start: 0.9, end: 1.3 }, { word: 'I', start: 2.0, end: 2.1 },
        { word: 'am', start: 2.2, end: 2.4 }, { word: 'from', start: 3.1, end: 3.3 }, { word: 'Lima.', start: 3.4, end: 3.9 },
      ] },
    ];
    const r = await fetch(server.url + '/api/private/ingles/transcribir', { method: 'POST', body: new Uint8Array(4000), headers: { 'Content-Type': 'audio/wav', Origin: server.url, Cookie: cookie } });
    const d = await r.json();
    expect(d.ritmo).toMatchObject({ entreIdeas: 2, aMitad: 1, palabrasPorMinuto: 92 });
    expect(d.muletillas.total).toBe(1);
    server.ediciones.whisperSegmentos = null;
    const sin = await (await fetch(server.url + '/api/private/ingles/transcribir', { method: 'POST', body: new Uint8Array(4000), headers: { 'Content-Type': 'audio/wav', Origin: server.url, Cookie: cookie } })).json();
    expect(sin.ritmo).toBeNull();
  });

  it('una toma con texto esperado guarda el % reconocido y el tipo', async () => {
    const t = await post('/api/private/ingles/toma', { cliente_id: 'sombra-aaaa-0001', leccion_id: 'LIBRE', actividad_id: 'shadowing', duracion_ms: 4000, habla_ms: 3000, pausas: 0, texto: 'I leave in Lima', esperado: 'I live in Lima.', tipo: 'shadowing' });
    expect(t.body.reconocido).toBe(75);
    const lab = (await llamar('/api/private/ingles/laboratorio')).body;
    expect(lab.tomas.find((x: any) => x.cliente_id === 'sombra-aaaa-0001')).toMatchObject({ reconocido: 75, tipo: 'shadowing', esperado: 'I live in Lima.' });
  });

  it('conversación con JARVIS: apertura, turno y devolución final', async () => {
    const lista = (await llamar('/api/private/ingles/conversaciones')).body;
    expect(lista.escenarios.map((e: any) => e.id)).toContain('networking');
    const ini = await post('/api/private/ingles/conversar', { escenario: 'networking', nivel: 'A1' });
    expect(ini.body.mensajes[0]).toMatchObject({ rol: 'jarvis' });
    const sinTexto = await post('/api/private/ingles/conversar/cierre', { id: ini.body.id });
    expect(sinTexto.status).toBe(400);
    const t = await post('/api/private/ingles/conversar', { id: ini.body.id, escenario: 'networking', nivel: 'A1', texto: "I'm Roberth, I from Lima" });
    expect(t.body.mensajes.map((m: any) => m.rol)).toEqual(['jarvis', 'yo', 'jarvis']);
    expect(t.body.mensajes[2].texto).toMatch(/Where are you from/);
    const prompt = server.ediciones.gemini.at(-1).cuerpo.contents[0].parts[0].text;
    expect(prompt).toMatch(/level A1/);
    expect(prompt).toMatch(/STUDENT: I'm Roberth, I from Lima/);
    const c = await post('/api/private/ingles/conversar/cierre', { id: ini.body.id });
    expect(c.body.cierre).toMatchObject({ objetivo_cumplido: true, errores: [{ mejor: "I'm from Lima." }] });
    const otra = await post('/api/private/ingles/conversar', { id: ini.body.id, escenario: 'networking', texto: 'Hi' });
    expect(otra.status).toBe(400);
    const hist = (await llamar('/api/private/ingles/conversaciones')).body;
    expect(hist.conversaciones[0].cierre.bien).toBeTruthy();
  });

  it('diccionario: consulta una vez, guarda y cita la fuente', async () => {
    const antes = server.ediciones.diccionario.length;
    const r = await llamar('/api/private/ingles/diccionario?p=Wallet');
    expect(r.body.entrada).toMatchObject({ palabra: 'wallet', fonetica: '/ˈwɔː.lɪt/', es: 'billetera, cartera' });
    expect(r.body.entrada.fuente).toMatch(/Wiktionary/);
    expect(r.body.entrada.significados[0]).toMatchObject({ tipo: 'noun', ejemplo: 'My wallet is in my bag.' });
    await llamar('/api/private/ingles/diccionario?p=wallet');
    expect(server.ediciones.diccionario.length).toBe(antes + 1);
    expect((await llamar('/api/private/ingles/diccionario?p=zzzz')).status).toBe(404);
    expect((await llamar('/api/private/ingles/diccionario?p=12%3B')).status).toBe(400);
  });
});

export function lecturaPrueba(version = '1.0') {
  return {
    formato: 'stark-english-lectura/1', id: 'LEC-A1-900', version, nivel: 'A1', titulo: 'A new job', tema: 'Trabajo',
    texto: 'Anna is from Manchester. She is a nurse at a big hospital in the city centre. Her husband, Tom, is a teacher. They have got two children. Every morning Anna gets up at six o’clock and takes the bus to work. She likes her job because she helps people every day.',
    glosario: [{ en: 'nurse', es: 'enfermera' }],
    preguntas: [
      { id: 'p1', enunciado: 'Where is Anna from?', opciones: ['London', 'Manchester'], correcta: 1, explicacion: 'Anna is from Manchester.' },
      { id: 'p2', enunciado: 'What is Tom’s job?', opciones: ['A teacher', 'A nurse', 'A driver'], correcta: 0, explicacion: 'Tom is a teacher.' },
    ],
    fuente: 'Texto original de prueba.',
  };
}

describe('0.27: cuaderno, lecturas, muestras, resumen semanal y recordatorios', () => {
  it('cuaderno: guarda sin duplicar y crea la tarjeta de repaso solo si hay español', async () => {
    const a = await post('/api/private/ingles/cuaderno', { cliente_id: uid(), en: 'on business', origen: 'diccionario', repasar: true });
    expect(a.body.repasar).toBe(false);
    const dup = await post('/api/private/ingles/cuaderno', { cliente_id: uid(), en: 'On business' });
    expect(dup.body).toMatchObject({ id: a.body.id, repetido: true });
    expect((await post(`/api/private/ingles/cuaderno/${a.body.id}`, { repasar: true })).status).toBe(400);
    expect((await post(`/api/private/ingles/cuaderno/${a.body.id}`, { es: 'por trabajo', repasar: true })).status).toBe(200);
    const lista = (await llamar('/api/private/ingles/cuaderno')).body.frases;
    expect(lista.find((f: any) => f.id === a.body.id)).toMatchObject({ es: 'por trabajo', repasar: true, origen: 'diccionario' });
    // La tarjeta entra desde mañana, como las de las clases.
    const p = (await llamar('/api/private/ingles/practica')).body;
    expect(p.tarjetas.find((t: any) => t.id === `CUADERNO|${a.body.id}`)).toBeUndefined();
    await llamar(`/api/private/ingles/cuaderno/${a.body.id}`, { method: 'DELETE' });
    expect((await llamar('/api/private/ingles/cuaderno')).body.frases.find((f: any) => f.id === a.body.id)).toBeUndefined();
  });

  it('lecturas graduadas: se sincronizan, se leen sin las respuestas y se corrigen en el servidor', async () => {
    server.ediciones.ingles.push({ path: 'academia/ingles/LEC-A1-900.json', sha: 'l1', contenido: JSON.stringify(lecturaPrueba()) });
    const mal = { ...lecturaPrueba(), id: 'LEC-A1-901', preguntas: [lecturaPrueba().preguntas[0]] };
    server.ediciones.ingles.push({ path: 'academia/ingles/LEC-A1-901.json', sha: 'l2', contenido: JSON.stringify(mal) });
    const s = await post('/api/private/ingles/sincronizar', {});
    expect(s.body.sync.cargados).toContain('LEC-A1-900 v1.0');
    expect(s.body.sync.errores.find((e: any) => e.archivo === 'LEC-A1-901.json').motivo).toMatch(/2 a 8 preguntas/);
    const lista = (await llamar('/api/private/ingles/lecturas')).body.lecturas;
    expect(lista[0]).toMatchObject({ id: 'LEC-A1-900', nivel: 'A1', veces: 0, mejor: null });
    expect(lista[0].palabras).toBeGreaterThan(40);
    const l = (await llamar('/api/private/ingles/lectura/LEC-A1-900')).body.lectura;
    expect(l.preguntas[0].correcta).toBeUndefined();
    expect((await post('/api/private/ingles/lectura/LEC-A1-900/hecha', { cliente_id: uid(), respuestas: { p1: 1 } })).status).toBe(400);
    const r = await post('/api/private/ingles/lectura/LEC-A1-900/hecha', { cliente_id: uid(), respuestas: { p1: 1, p2: 1 } });
    expect(r.body).toMatchObject({ aciertos: 1, total: 2 });
    expect(r.body.resultado[1]).toMatchObject({ correcta: 0, elegida: 1, explicacion: 'Tom is a teacher.' });
    expect((await llamar('/api/private/ingles/lecturas')).body.lecturas[0]).toMatchObject({ veces: 1, mejor: 50 });
  });

  it('el tiempo del Plan B, el laboratorio y las lecturas cuenta en su bloque', async () => {
    const fin = server.ahora();
    const inicio = new Date(fin - 120_000).toISOString();
    for (const [leccion_id, actividad_id] of [['PLANB', 'shadowing'], ['LAB', 'conversacion'], ['LECTURAS', 'LEC-A1-900']])
      expect((await post('/api/private/ingles/sesion', { id: uid(), leccion_id, actividad_id, inicio, fin: new Date(fin).toISOString() })).status).toBe(200);
    expect((await post('/api/private/ingles/sesion', { id: uid(), leccion_id: 'PLANB', actividad_id: 'otra', inicio, fin: new Date(fin).toISOString() })).status).toBe(400);
    const r = (await llamar('/api/private/ingles')).body;
    expect(r.hoy.por_bloque.escucha).toBeGreaterThanOrEqual(120_000);
    expect(r.semana.por_tipo.input).toBeGreaterThanOrEqual(120_000);
  });

  it('muestras de voz: guardan ritmo y se listan en orden', async () => {
    await post('/api/private/ingles/toma', { cliente_id: uid(), leccion_id: 'LIBRE', actividad_id: 'muestra-lectura', tipo: 'muestra', duracion_ms: 40_000, habla_ms: 36_000, pausas: 6, texto: 'Good morning everyone', esperado: 'Good morning, everyone.', ppm: 110, pausas_mitad: 3 });
    const larga = await post('/api/private/ingles/toma', { cliente_id: uid(), leccion_id: 'LIBRE', actividad_id: 'larga', tipo: 'larga', duracion_ms: 290_000, habla_ms: 250_000, pausas: 30, texto: 'A long take.' });
    expect(larga.status).toBe(200);
    const m = (await llamar('/api/private/ingles/muestras')).body;
    expect(m.cada_dias).toBe(14);
    expect(m.muestras.at(-1)).toMatchObject({ actividad_id: 'muestra-lectura', reconocido: 100, ppm: 110, pausas_mitad: 3 });
  });

  it('resumen semanal: cifras medidas y texto de JARVIS', async () => {
    const r = await post('/api/private/ingles/semanal', {});
    expect(r.body.datos).toMatchObject({ lecturas: 1 });
    expect(r.body.datos.estudio_min).toBeGreaterThanOrEqual(2);
    expect(r.body.texto).toMatch(/Semana medida/);
    const prompt = server.ediciones.gemini.at(-1).cuerpo.contents[0].parts[0].text;
    expect(prompt).toMatch(/Usa SOLO estas cifras/);
    const lista = (await llamar('/api/private/ingles/semanal')).body.resumenes;
    expect(lista[0]).toMatchObject({ semana: r.body.semana, foco: 'Dale más tiempo a escuchar.' });
  });

  it('recordatorios: se guardan, validan la hora y envían una prueba por ntfy', async () => {
    expect((await llamar('/api/private/ingles/avisos')).body.avisos).toEqual({ activo: false, estudio: '19:00', repasos: '21:00' });
    expect((await post('/api/private/ingles/avisos', { estudio: '25:00' })).status).toBe(400);
    expect((await post('/api/private/ingles/avisos', { activo: true, estudio: '18:30' })).body.avisos).toEqual({ activo: true, estudio: '18:30', repasos: '21:00' });
    const antes = server.ediciones.ntfy.length;
    expect((await post('/api/private/ingles/avisos/probar', {})).status).toBe(200);
    expect(server.ediciones.ntfy.length).toBe(antes + 1);
    expect(server.ediciones.ntfy.at(-1).title).toBe('Stark English · prueba');
  });
});
