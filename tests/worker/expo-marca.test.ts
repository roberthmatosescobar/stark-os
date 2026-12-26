// EXPO 0.50 · método de marca personal: pilares y tesis, cadencia lunes/jueves y newsletter, red y comentarios, banco de
// historias, Índice de Adopción de IA Empresarial, perfil, carrusel, medios, escalera de speaker y avisos. Datos sintéticos.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS de pruebas
import { startServer } from '../server.mjs';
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
const hoy = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const ultimoPrompt = () => server.ediciones.gemini.at(-1).cuerpo.contents[0].parts[0].text as string;

beforeAll(async () => {
  server = await startServer(8898);
  cookie = server.crearSesion();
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
  it('hora dorada y aviso de resultados por ntfy', async () => {
    const r = await enviar('/api/private/expo/pieza', { tipo: 'post', titulo: 'Post recién publicado', fecha: hoy, nota: 'x' });
    const p = r.body.piezas.find((x: any) => x.titulo === 'Post recién publicado');
    server.sql(`UPDATE ex_pieza SET estado = 'publicado', publicado = '${hoy}', publicado_ts = '${new Date(Date.now() - 30 * 60e3).toISOString()}' WHERE id = ${p.id}`);
    const antes = server.ediciones.ntfy.length;
    await fetch(`${server.url}/__scheduled?cron=${encodeURIComponent('*/30 * * * *')}`);
    await new Promise((res) => setTimeout(res, 2500));
    const nuevos = server.ediciones.ntfy.slice(antes);
    expect(nuevos.some((n: any) => n.title === 'EXPO · hora dorada' && n.message.includes('Post recién publicado'))).toBe(true);
  });
  it('Índice de Adopción de IA Empresarial: cuestionario, respuestas del formulario e índice', async () => {
    let r = await enviar('/api/private/expo/encuesta', {});
    const e = r.body.encuestas[0];
    expect(e.id).toMatch(/^indice-\d{4}$/);
    expect(e.nombre).toContain('Índice de Adopción de IA Empresarial');
    r = await enviar(`/api/private/expo/encuesta/${e.id}/proponer`, {});
    expect(r.body.encuestas[0].preguntas).toHaveLength(6);
    expect(ultimoPrompt()).toContain('Gobernanza de IA');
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
    r = await enviar(`/api/private/expo/encuesta/${e.id}`, { formulario: 'https://forms.example.test/indice', estado: 'publicado' }, 'PATCH');
    expect(r.body.encuestas[0]).toMatchObject({ estado: 'publicado', formulario: 'https://forms.example.test/indice' });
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
