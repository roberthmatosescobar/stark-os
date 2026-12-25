import { describe, expect, it } from 'vitest';
import { alinear, contarMuletillas, pausasDeTiempos, SONIDOS, tiemposDeWhisper } from '../../worker/ingles-voz';

describe('alinear lo dicho con lo esperado', () => {
  it('todo reconocido', () => {
    const r = alinear("Hello, I'm Roberth.", 'hello I am Roberth');
    expect(r.reconocido).toBe(100);
    expect(r.palabras.every((p) => p.estado === 'ok')).toBe(true);
  });
  it('marca palabras cambiadas, omitidas y agregadas', () => {
    const r = alinear('I live in Lima', 'I leave in um Lima');
    expect(r.palabras.map((p) => p.estado)).toEqual(['ok', 'cambiada', 'ok', 'agregada', 'ok']);
    expect(r.reconocido).toBe(75);
    const o = alinear('Nice to meet you', 'nice meet you');
    expect(o.palabras.find((p) => p.estado === 'omitida')?.esperada).toBe('to');
    expect(o.reconocido).toBe(75);
  });
  it('acepta la ortografía estadounidense como británica', () => {
    expect(alinear('My favourite colour', 'my favorite color').reconocido).toBe(100);
  });
  it('sin texto esperado no hay porcentaje', () => {
    expect(alinear('', 'hello').reconocido).toBeNull();
  });
  it('nada dicho: todo omitido', () => {
    const r = alinear('Good morning', '');
    expect(r.reconocido).toBe(0);
    expect(r.palabras.map((p) => p.estado)).toEqual(['omitida', 'omitida']);
  });
});

describe('ritmo y pausas', () => {
  const t = [
    { palabra: 'Hello,', inicio: 0, fin: 0.5 },
    { palabra: "I'm", inicio: 1.2, fin: 1.4 },
    { palabra: 'from', inicio: 1.5, fin: 1.7 },
    { palabra: 'Lima.', inicio: 2.6, fin: 3.0 },
    { palabra: 'Nice', inicio: 3.8, fin: 4.0 },
  ];
  it('separa pausas entre ideas de pausas a mitad de frase', () => {
    const r = pausasDeTiempos(t);
    expect(r.pausas).toHaveLength(3);
    expect(r.entreIdeas).toBe(2);
    expect(r.aMitad).toBe(1);
    expect(r.palabrasPorMinuto).toBe(75);
  });
  it('no calcula velocidad con menos de 3 s de habla', () => {
    expect(pausasDeTiempos(t.slice(0, 2)).palabrasPorMinuto).toBeNull();
  });
  it('lee los tiempos por palabra de Whisper solo si vienen', () => {
    expect(tiemposDeWhisper({ text: 'hi' })).toBeNull();
    expect(tiemposDeWhisper({ segments: [{ start: 0, end: 1, text: 'hi' }] })).toBeNull();
    expect(tiemposDeWhisper({ segments: [{ words: [{ word: ' Hi', start: 0, end: 0.3 }, { word: 'there', start: 0.4, end: 0.8 }] }] })).toEqual([
      { palabra: 'Hi', inicio: 0, fin: 0.3 },
      { palabra: 'there', inicio: 0.4, fin: 0.8 },
    ]);
  });
});

describe('muletillas', () => {
  it('cuenta muletillas y no confunde «I like coffee»', () => {
    expect(contarMuletillas('I like coffee').total).toBe(0);
    const r = contarMuletillas('Um, I work, like, in, you know, marketing. Erm, yes.');
    expect(r.detalle).toMatchObject({ um: 1, like: 1, 'you know': 1, erm: 1 });
    expect(r.total).toBe(4);
  });
});

describe('sonidos difíciles', () => {
  it('cada grupo tiene explicación y al menos 3 pares distintos', () => {
    for (const g of SONIDOS) {
      expect(g.explicacion.length).toBeGreaterThan(20);
      expect(g.pares.length).toBeGreaterThanOrEqual(3);
      for (const p of g.pares) expect(p.a).not.toBe(p.b);
    }
    expect(new Set(SONIDOS.map((g) => g.id)).size).toBe(SONIDOS.length);
  });
});

import { analizarLectura } from '../../worker/ingles-lecturas';
import { actividadVirtual, lunesDe, tocaAviso } from '../../worker/ingles-extra';

describe('0.27: reglas puras', () => {
  it('recordatorios: desde su hora, una vez al día y desde el inicio del plan', () => {
    const a = { activo: true, estudio: '19:00', repasos: '21:00' };
    expect(tocaAviso(a, '18:59', '2026-12-29', {})).toEqual([]);
    expect(tocaAviso(a, '19:00', '2026-12-29', {})).toEqual(['estudio']);
    expect(tocaAviso(a, '21:30', '2026-12-29', { estudio: '2026-12-29' })).toEqual(['repasos']);
    expect(tocaAviso(a, '21:30', '2026-12-27', {})).toEqual([]);
    expect(tocaAviso({ ...a, activo: false }, '21:30', '2026-12-29', {})).toEqual([]);
  });
  it('lunes de la semana y actividades fuera de lección', () => {
    expect(lunesDe('2026-12-27')).toBe('2026-12-21');
    expect(lunesDe('2026-12-21')).toBe('2026-12-21');
    expect(actividadVirtual('PLANB', 'repasos')).toMatchObject({ bloque: 'academico', practica: 'lengua' });
    expect(actividadVirtual('LECTURAS', 'LEC-B1-002')).toMatchObject({ practica: 'input', habilidad: 'reading' });
    expect(actividadVirtual('LAB', 'nada')).toBeNull();
    expect(actividadVirtual('ENG-A1-001', 'a1')).toBeNull();
  });
  it('lecturas: rechaza id, nivel o respuestas fuera de rango', () => {
    const base = {
      formato: 'stark-english-lectura/1', id: 'LEC-A1-001', version: '1', nivel: 'A1', titulo: 't', tema: '', fuente: 'f', glosario: [],
      texto: Array.from({ length: 50 }, () => 'word').join(' '),
      preguntas: [{ id: 'a', enunciado: 'q', opciones: ['x', 'y'], correcta: 0, explicacion: 'e' }, { id: 'b', enunciado: 'q', opciones: ['x', 'y'], correcta: 1, explicacion: 'e' }],
    };
    expect(typeof analizarLectura(JSON.stringify(base))).toBe('object');
    expect(analizarLectura(JSON.stringify({ ...base, nivel: 'A2' }))).toMatch(/nivel/);
    expect(analizarLectura(JSON.stringify({ ...base, texto: 'too short' }))).toMatch(/palabras/);
    expect(analizarLectura(JSON.stringify({ ...base, preguntas: [base.preguntas[0], { ...base.preguntas[1], correcta: 2 }] }))).toMatch(/fuera de rango/);
  });
});
