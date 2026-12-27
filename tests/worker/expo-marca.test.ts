// EXPO 0.50 · método de marca personal: pilares y tesis, cadencia lunes/jueves y newsletter, red y comentarios, banco de
// historias, Índice de Adopción de IA Empresarial, perfil, carrusel, medios, escalera de speaker y avisos. Datos sintéticos.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer, TEST_ENROLL_CODE, TEST_EXPO_BOT_TOKEN, TEST_TELEGRAM_CHAT } from '../server.mjs';
import { createHash } from 'node:crypto';
import { analizarEncuesta, calidadBorrador, limpiarPreguntas } from '../../worker/expo-marca';
import { ultimosMartes } from '../../worker/expo-util';

let server: any;
let cookie = '';
const llamar = (ruta: string, init: RequestInit = {}) =>
  fetch(server.url + ruta, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, Cookie: cookie, ...(init.headers ?? {}) } }).then(async (r) => ({
    status: r.status,
    body: (await r.json().catch(() => ({}))) as any,
  }));
const enviar = (ruta: string, cuerpo: unknown, metodo = 'POST') => llamar(ruta, { method: metodo, body: JSON.stringify(cuerpo) });
// La fecha y la hora del Worker (cerca de la medianoche de Lima va con el reloj corrido; ver tests/server.mjs).
let hoy = '';
const ultimoPrompt = () => server.ediciones.gemini.at(-1).cuerpo.contents[0].parts[0].text as string;

beforeAll(async () => {
  server = await startServer(8898);
  cookie = server.crearSesion();
  hoy = new Date(server.ahora() - 5 * 3600e3).toISOString().slice(0, 10);
}, 120_000);
afterAll(() => server?.stop());

describe('cálculos', () => {
  it('último martes de cada mes', () => {
    expect(ultimosMartes('2026-12-26', 3)).toEqual(['2026-12-29', '2027-01-26', '2027-02-23']);
    expect(ultimosMartes('2026-12-30', 2)).toEqual(['2027-01-26']);
  });
  it('calidad del borrador: gancho, párrafos, frases de IA', () => {
    expect(calidadBorrador('Gancho corto.\n\nUna idea, bien dicha.')).toEqual([]);
    const malo = `${'Muy largo '.repeat(20)}\n\nUno. Dos. Tres. Cuatro.\n\nSin duda, en el mundo actual todo cambia — rápido.`;
    const avisos = calidadBorrador(malo);
    expect(avisos.join(' ')).toContain('primera línea');
    expect(avisos.join(' ')).toContain('más de 3 oraciones');
    expect(avisos.join(' ')).toContain('sin duda');
    expect(avisos.join(' ')).toContain('rayas largas');
  });
  it('índice: escala 1 a 5 a 0–100, por dimensión, opciones y texto', () => {
    const preguntas = limpiarPreguntas([
      { texto: 'Sector', tipo: 'opcion', dimension: 'Perfil', opciones: ['A', 'B'] },
      { texto: 'Estrategia aprobada', tipo: 'escala', dimension: 'Estrategia' },
      { texto: 'Reglas claras', tipo: 'escala', dimension: 'Gobernanza' },
      { texto: 'Barrera', tipo: 'texto', dimension: 'Barreras' },
    ])!;
    const r = analizarEncuesta(preguntas, [
      ['A', '5', '3', 'Talento'],
      ['B', '3 - De acuerdo', '1', ''],
      ['A', '', '5', 'Datos'],
    ]);
    expect(r.respuestas).toBe(3);
    expect(r.preguntas[1]).toMatchObject({ n: 2, promedio: 4, puntaje: 75 });
    expect(r.preguntas[2]).toMatchObject({ n: 3, promedio: 3, puntaje: 50 });
    expect(r.dimensiones).toEqual([
      { dimension: 'Estrategia', puntaje: 75 },
      { dimension: 'Gobernanza', puntaje: 50 },
    ]);
    expect(r.indice).toBe(63);
    expect((r.preguntas[0] as any).conteo[0]).toEqual(['A', 2]);
    expect((r.preguntas[3] as any).n).toBe(2);
  });
});

describe('EXPO 0.50 en la app', () => {
  it('cadencia: criterio cada jueves y newsletter el último martes', async () => {
    const r = await llamar('/api/private/expo');
    expect(r.status).toBe(200);
    const criterio = r.body.piezas.filter((p: any) => p.tipo === 'criterio');
    expect(criterio.length).toBeGreaterThanOrEqual(7);
    expect(criterio.every((p: any) => new Date(`${p.fecha}T12:00:00Z`).getUTCDay() === 4)).toBe(true);
    expect(r.body.piezas.some((p: any) => p.tipo === 'newsletter')).toBe(true);
    expect(r.body.semana).toMatchObject({ comentarios: 0, meta_comentarios: 10 });
  });
  it('pilares con tesis y banco de historias alimentan el criterio', async () => {
    let r = await enviar('/api/private/expo/pilar', { nombre: 'Gobernanza de IA', tesis: 'Sin reglas claras, la IA escala riesgos y no resultados.' });
    expect(r.body.pilares).toHaveLength(1);
    const pilar = r.body.pilares[0].id;
    expect(pilar).toBe('gobernanza-de-ia');
    r = await enviar('/api/private/expo/historia', { titulo: 'El piloto que nadie usó', que_paso: 'Un equipo compró una herramienta sin dueño del proceso y nadie la adoptó.', aprendizaje: 'Primero el dueño, luego la herramienta.', pilar });
    const historia = r.body.historias[0];
    const criterio = r.body.piezas.find((p: any) => p.tipo === 'criterio');
    r = await enviar(`/api/private/expo/pieza/${criterio.id}`, { origen_tipo: 'historia', origen_id: String(historia.id), pilar }, 'PATCH');
    r = await enviar(`/api/private/expo/pieza/${criterio.id}/borrador`, {});
    expect(r.status).toBe(200);
    const prompt = ultimoPrompt();
    expect(prompt).toContain('El piloto que nadie usó');
    expect(prompt).toContain('Sin reglas claras, la IA escala riesgos');
    expect(prompt).toContain('Toma postura');
    expect(r.body.historias.find((h: any) => h.id === historia.id).usada).toBe(1);
    expect(Array.isArray(r.body.piezas.find((p: any) => p.id === criterio.id).calidad)).toBe(true);
  });
  it('criterio sin historia ni comentario pide la historia', async () => {
    const otro = (await llamar('/api/private/expo')).body.piezas.filter((p: any) => p.tipo === 'criterio' && !p.borrador)[0];
    const r = await enviar(`/api/private/expo/pieza/${otro.id}/borrador`, {});
    expect(r.status).toBe(400);
    expect(r.body.message).toContain('historia');
  });
  it('red: comentarios cuentan para la meta semanal', async () => {
    let r = await enviar('/api/private/expo/persona', { nombre: 'Referente Sintético', rol: 'Gerente General, Empresa Ficticia', tipo: 'referente', enlace: 'https://www.linkedin.com/in/sintetico' });
    const p = r.body.personas[0];
    r = await enviar(`/api/private/expo/persona/${p.id}/comentario`, { nota: 'Comenté su post sobre datos' });
    r = await enviar('/api/private/expo/comentario', { nota: 'Otro comentario' });
    expect(r.body.comentarios_semana).toBe(2);
    expect(r.body.semana.comentarios).toBe(2);
    expect(r.body.personas[0].ultimo_contacto).toBe(hoy);
    expect((await enviar('/api/private/expo/persona', { nombre: 'X', enlace: 'http://no-seguro' })).status).toBe(400);
    r = await enviar('/api/private/expo/ajuste/meta-comentarios', { valor: 15 }, 'PUT');
    expect(r.body.meta_comentarios).toBe(15);
  });
  it('resultados con guardados, envíos y por pilar; oportunidades de negocio', async () => {
    const pieza = (await llamar('/api/private/expo')).body.piezas.find((p: any) => p.tipo === 'criterio' && p.borrador);
    await enviar(`/api/private/expo/pieza/${pieza.id}`, { estado: 'publicado' }, 'PATCH');
    const r = await enviar(`/api/private/expo/pieza/${pieza.id}/resultado`, { impresiones: 1000, reacciones: 20, comentarios: 10, compartidos: 5, guardados: 10, envios: 5, visitas_perfil: 30 }, 'PUT');
    expect(r.body.resultados).toMatchObject({ guardados: 10, envios: 5, visitas_perfil: 30, interaccion: 5 });
    expect(r.body.resultados.por_pilar[0]).toMatchObject({ pilar: 'gobernanza-de-ia', publicaciones: 1 });
    const o = await enviar('/api/private/expo/oportunidad', { tipo: 'invitacion_charla', descripcion: 'Un gremio ficticio me invitó a hablar', pieza_id: pieza.id });
    expect(o.body.oportunidades[0]).toMatchObject({ tipo: 'invitacion_charla', pieza_id: pieza.id });
  });
  it('hora dorada por el bot propio de EXPO', async () => {
    const r = await enviar('/api/private/expo/pieza', { tipo: 'post', titulo: 'Post recién publicado', fecha: hoy, nota: 'x' });
    const p = r.body.piezas.find((x: any) => x.titulo === 'Post recién publicado');
    server.sql(`UPDATE ex_pieza SET estado = 'publicado', publicado = '${hoy}', publicado_ts = '${new Date(server.ahora() - 30 * 60e3).toISOString()}' WHERE id = ${p.id}`);
    const antes = server.ediciones.telegram.length;
    await fetch(`${server.url}/__scheduled?cron=${encodeURIComponent('*/30 * * * *')}`);
    await new Promise((res) => setTimeout(res, 2500));
    const nuevos = server.ediciones.telegram.slice(antes).filter((t: any) => t.url.includes(TEST_EXPO_BOT_TOKEN));
    expect(nuevos.some((t: any) => t.cuerpo.text?.includes('hora dorada') && t.cuerpo.text.includes('Post recién publicado'))).toBe(true);
  });
  it('Índice de Adopción de IA Empresarial: cuestionario, respuestas del formulario e índice', async () => {
    let r = await enviar('/api/private/expo/encuesta', {});
    const e = r.body.encuestas[0];
    expect(e.id).toMatch(/^indice-\d{4}$/);
    expect(e.nombre).toContain('Índice de Adopción de IA Empresarial');
    expect(e.preguntas).toHaveLength(6); // un solo toque: JARVIS ya lo propuso
    expect(ultimoPrompt()).toContain('Gobernanza de IA');
    expect(e.enlace).toContain(`/indice?e=${e.id}`);
    const encabezados = ['Marca temporal', 'Sector', 'Cargo', 'Estrategia', 'Uso', 'Reglas', 'Barrera'];
    expect((await enviar(`/api/private/expo/encuesta/${e.id}/respuestas`, { encabezados: ['Sector', 'Cargo'], filas: [['A', 'B']] })).status).toBe(400);
    r = await enviar(`/api/private/expo/encuesta/${e.id}/respuestas`, {
      encabezados,
      filas: [
        ['2027/03/01', 'Banca', 'Gerencia', '4', '3', '2', 'Talento'],
        ['2027/03/02', 'Minería', 'Dirección', '2', '1', '1', 'Datos'],
      ],
    });
    const res = r.body.encuestas[0];
    expect(res.estado).toBe('analisis');
    expect(res.resultados).toMatchObject({ respuestas: 2 });
    expect(res.resultados.indice).toBe(29); // (50 + 25 + 13) / 3
    expect((await enviar(`/api/private/expo/encuesta/${e.id}`, { preguntas: [] }, 'PATCH')).status).toBe(409); // con respuestas no se cambia
    r = await enviar(`/api/private/expo/encuesta/${e.id}`, { estado: 'publicado' }, 'PATCH');
    expect(r.body.encuestas[0]).toMatchObject({ estado: 'publicado' });
  });
  it('perfil de LinkedIn solo con datos reales', async () => {
    expect((await enviar('/api/private/expo/perfil/proponer', {})).status).toBe(400);
    await enviar('/api/private/expo/perfil', { datos: 'Cofundador de una organización educativa. Lidera la adopción de IA en su equipo.', titular: 'Cofundador' }, 'PUT');
    const r = await enviar('/api/private/expo/perfil/proponer', {});
    expect(r.status).toBe(200);
    expect(r.body.perfil.propuesta.titulares).toHaveLength(3);
    expect(ultimoPrompt()).toContain('DATOS REALES DEL AUTOR');
  });
  it('carrusel desde el borrador y propuesta a un medio', async () => {
    const pieza = (await llamar('/api/private/expo')).body.piezas.find((p: any) => p.borrador);
    let r = await enviar(`/api/private/expo/pieza/${pieza.id}/carrusel`, {});
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body.piezas.find((p: any) => p.id === pieza.id).carrusel)).toHaveLength(4);
    r = await enviar('/api/private/expo/medio', { medio: 'Diario Sintético', seccion: 'Opinión', tema: 'IA en la gerencia' });
    const m = r.body.medios[0];
    r = await enviar(`/api/private/expo/medio/${m.id}/propuesta`, {});
    expect(r.status).toBe(200);
    expect(r.body.medios[0].propuesta).toContain('Asunto:');
  });
  it('escalera de speaker: versión de 15 minutos, dictado con testimonio, piezas y ficha', async () => {
    let r = await enviar('/api/private/expo/charla', { titulo: 'Charla Sintética', duracion: 30 });
    const c = r.body.charlas.find((x: any) => x.titulo === 'Charla Sintética');
    expect((await enviar(`/api/private/expo/charla/${c.id}/estructura`, { duracion: 15 })).status).toBe(400); // sin principal
    await enviar(`/api/private/expo/charla/${c.id}/estructura`, {});
    r = await enviar(`/api/private/expo/charla/${c.id}/estructura`, { duracion: 15 });
    expect(JSON.parse(r.body.charlas.find((x: any) => x.id === c.id).versiones)['15']).toContain('Apertura');
    expect(ultimoPrompt()).toContain('versión de 15 minutos');
    r = await enviar('/api/private/expo/dictado', { charla_id: c.id, lugar: 'Universidad Sintética', asistentes: 80, testimonio: 'Muy claro y aplicable', testimonio_autor: 'Decana Ficticia' });
    const d = r.body.dictados[0];
    expect(r.body.charlas.find((x: any) => x.id === c.id).estado).toBe('dictada');
    r = await enviar(`/api/private/expo/dictado/${d.id}/piezas`, {});
    expect(r.body.piezas.filter((p: any) => p.origen_tipo === 'charla')).toHaveLength(3);
    r = await enviar('/api/private/expo/ficha', {});
    expect(r.status).toBe(200);
    expect(r.body.ficha).toContain('charla insignia');
    expect(ultimoPrompt()).toContain('Muy claro y aplicable');
  });
  it('convocatoria con fecha límite', async () => {
    const r = await enviar('/api/private/expo/convocatoria', { nombre: 'Congreso Sintético', organizador: 'Gremio Ficticio', fecha_limite: hoy });
    expect(r.body.convocatorias[0]).toMatchObject({ nombre: 'Congreso Sintético', estado: 'abierta' });
    expect(r.body.semana.convocatoria).toMatchObject({ nombre: 'Congreso Sintético' });
  });
});

describe('automatización: encuesta pública, señal de la semana y bot', () => {
  const firmar = (id: string, ms: number) => `${ms}.${createHash('sha256').update(`stark-os:indice:${TEST_ENROLL_CODE}:${id}:${ms}`).digest('base64url').slice(0, 22)}`;
  const publico = (ruta: string, init: RequestInit = {}) =>
    fetch(server.url + ruta, { ...init, headers: { 'Content-Type': 'application/json', Origin: server.url, ...(init.headers ?? {}) } }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => ({}))) as any }));

  it('la encuesta pública recibe respuestas anónimas que entran solas al índice', async () => {
    server.sql("INSERT INTO ex_encuesta (id, nombre, estado, preguntas, creado, actualizado) VALUES ('indice-2031', 'Índice Sintético 2031', 'diseno', '[{\"texto\":\"Sector\",\"tipo\":\"opcion\",\"dimension\":\"Perfil\",\"opciones\":[\"Banca\",\"Minería\"]},{\"texto\":\"Estrategia aprobada\",\"tipo\":\"escala\",\"dimension\":\"Estrategia\",\"opciones\":[]},{\"texto\":\"Barrera\",\"tipo\":\"texto\",\"dimension\":\"Barreras\",\"opciones\":[]}]', '2031-01-01', '2031-01-01')");
    expect((await publico('/api/indice/indice-2031')).status).toBe(404); // aún en diseño
    await enviar('/api/private/expo/encuesta/indice-2031', { estado: 'recoleccion' }, 'PATCH');
    const g = await publico('/api/indice/indice-2031');
    expect(g.status).toBe(200);
    expect(g.body.preguntas).toHaveLength(3);
    expect(g.body.preguntas[0]).not.toHaveProperty('dimension');
    const enviarR = (respuestas: string[], boleto: string) => publico('/api/indice/indice-2031/respuesta', { method: 'POST', body: JSON.stringify({ respuestas, boleto }) });
    expect((await enviarR(['Banca', '4', ''], g.body.boleto)).status).toBe(400); // demasiado rápido
    const viejo = firmar('indice-2031', server.ahora() - 60_000);
    expect((await enviarR(['Banca', '9', ''], viejo)).status).toBe(400); // escala inválida
    expect((await enviarR(['Retail', '4', ''], viejo)).status).toBe(400); // opción inexistente
    expect((await enviarR(['Banca', '4', 'Talento'], `${server.ahora() - 60_000}.falso`)).status).toBe(400);
    const antesTg = server.ediciones.telegram.length;
    expect((await enviarR(['Banca', '4', 'Talento'], viejo)).status).toBe(201);
    expect(server.ediciones.telegram.slice(antesTg).some((t: any) => t.url.includes(TEST_EXPO_BOT_TOKEN) && t.cuerpo.text?.includes('primera respuesta'))).toBe(true);
    expect((await enviarR(['Minería', '2', ''], viejo)).status).toBe(201);
    expect((await enviarR(['Minería', '2', ''], viejo)).status).toBe(201);
    expect((await enviarR(['Minería', '2', ''], viejo)).status).toBe(429); // máximo 3 por día desde el mismo lugar
    const priv = await llamar('/api/private/expo');
    const e = priv.body.encuestas.find((x: any) => x.id === 'indice-2031');
    expect(e.resultados.respuestas).toBe(3);
    expect(e.resultados.preguntas[1]).toMatchObject({ n: 3, promedio: 2.67 });
    expect((await publico('/api/indice/indice-2031/respuesta', { method: 'POST', body: JSON.stringify({ respuestas: ['Banca', '4', ''], boleto: viejo }), headers: { Origin: 'https://otro.test' } })).status).toBe(403);
  });

  it('«La señal de la semana»: una sola señal, con radar, acción y pregunta; y otra señal a pedido', async () => {
    const ayer = new Date(server.ahora() - 30 * 3600e3).toISOString();
    server.sql(`INSERT INTO articulo (id, titulo, resumen, idioma, url, enlace, medio, fuente_id, fuente_nombre, categoria, publicado, region, temas, relacionadas, primera_edicion, ultima_edicion)
      VALUES ('a0e0000000000011', 'Señal principal sintética', 'Una empresa reordenó procesos.', 'es', 'https://ejemplo.test/s1', 'directo', 'Medio A', 'f1', 'Fuente', 'ia', '${ayer}', 'PE', '[]', '[]', 'e9', 'e9'),
             ('a0e0000000000012', 'Segunda señal sintética', 'Un regulador publicó una guía.', 'es', 'https://ejemplo.test/s2', 'directo', 'Medio B', 'f1', 'Fuente', 'ia', '${ayer}', 'PE', '[]', '[]', 'e9', 'e9');
      INSERT INTO edicion_articulo (edicion_id, articulo_id, orden, puntaje, portada, destacada) VALUES ('e9', 'a0e0000000000011', 1, 9.9, 1, 1), ('e9', 'a0e0000000000012', 2, 9.0, 0, 0);`);
    const p = (await llamar('/api/private/expo')).body.piezas.find((x: any) => x.tipo === 'semana_ia' && !x.borrador);
    expect(p.titulo).toContain('La señal de la semana');
    let r = await enviar(`/api/private/expo/pieza/${p.id}/borrador`, {});
    expect(r.status).toBe(200);
    let prompt = ultimoPrompt();
    const senal = (t: string) => t.split('LA SEÑAL (FUENTE PRINCIPAL):\n')[1].split('\n')[0];
    const primera = senal(prompt);
    expect(primera).toMatch(/^\[1\] /);
    expect(prompt).toContain('Lo que haría yo esta semana:');
    expect(prompt).toContain('Pregunta para tu comité:');
    expect(prompt).toContain('RADAR');
    const id1 = r.body.piezas.find((x: any) => x.id === p.id).origen_id;
    expect(id1).toBeTruthy();
    r = await enviar(`/api/private/expo/pieza/${p.id}/borrador`, { otra: true });
    prompt = ultimoPrompt();
    expect(senal(prompt)).not.toBe(primera);
    expect(r.body.piezas.find((x: any) => x.id === p.id).origen_id).not.toBe(id1);
    // Sin «otra», rehacer conserva la misma señal.
    const id2 = r.body.piezas.find((x: any) => x.id === p.id).origen_id;
    r = await enviar(`/api/private/expo/pieza/${p.id}/borrador`, {});
    expect(r.body.piezas.find((x: any) => x.id === p.id).origen_id).toBe(id2);
  });

  it('bot de EXPO: solo el chat del dueño, publicar con un botón y resultados respondiendo con números', async () => {
    const clave = createHash('sha256').update(`stark-os:expo-telegram:${TEST_EXPO_BOT_TOKEN}`).digest('base64url');
    const hook = (u: unknown, k = clave) => fetch(`${server.url}/api/expo-telegram`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': k }, body: JSON.stringify(u) });
    expect((await hook({}, 'clave-falsa')).status).toBe(401);
    const r = await enviar('/api/private/expo/pieza', { tipo: 'post', titulo: 'Post para el bot', fecha: hoy, nota: 'x' });
    const p = r.body.piezas.find((x: any) => x.titulo === 'Post para el bot');
    const chat = { id: Number(TEST_TELEGRAM_CHAT), type: 'private' };
    await hook({ callback_query: { id: 'c1', data: `ex:pub:${p.id}`, message: { chat: { id: 999, type: 'private' } } } }); // otro chat: se ignora
    expect((await llamar('/api/private/expo')).body.piezas.find((x: any) => x.id === p.id).estado).not.toBe('publicado');
    await hook({ callback_query: { id: 'c2', data: `ex:pub:${p.id}`, message: { chat } } });
    const pub = (await llamar('/api/private/expo')).body.piezas.find((x: any) => x.id === p.id);
    expect(pub.estado).toBe('publicado');
    expect(pub.publicado_ts).toBeTruthy();
    await hook({ message: { chat, text: '1.200 30 6 2 8 4 25', reply_to_message: { text: `Responde con 7 números. #P${p.id}` } } });
    const res = (await llamar('/api/private/expo')).body.piezas.find((x: any) => x.id === p.id);
    expect(res).toMatchObject({ impresiones: 1200, reacciones: 30, comentarios: 6, compartidos: 2, guardados: 8, envios: 4, visitas_perfil: 25 });
    const antes = (await llamar('/api/private/expo')).body.comentarios_semana;
    await hook({ message: { chat, text: '/comente' } });
    expect((await llamar('/api/private/expo')).body.comentarios_semana).toBe(antes + 1);
    expect((await llamar('/api/private/expo')).body.bot).toBe(true);
  });
});
