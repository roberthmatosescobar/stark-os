// STARK OS 0.65 · MARK 100 % en español: cada ejercicio del catálogo tiene nombre y técnica en español.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';

const cat = JSON.parse(readFileSync(new URL('../../src/mark/datos/mark-catalogo.json', import.meta.url), 'utf8'));

describe('MARK en español', () => {
  it('todos los ejercicios tienen técnica en español (2 a 6 pasos)', () => {
    const faltan = cat.cat.map((_: unknown, i: number) => i).filter((i: number) => !Array.isArray(cat.es[i]) || cat.es[i].length < 2 || cat.es[i].length > 6);
    expect(faltan).toEqual([]);
  });
  it('los pasos no quedan en inglés', () => {
    const ingles = /\b(the|your|with|and|this will be|starting position)\b/i;
    const malos = Object.entries(cat.es).filter(([, pasos]) => (pasos as string[]).some((p) => ingles.test(p)));
    expect(malos.map(([id]) => id)).toEqual([]);
  });
  it('nombres en español; el nombre en inglés queda solo para buscar', () => {
    expect(cat.cat[192][0]).toBe('Abdominales cortos');
    expect(cat.cat[752][0]).toBe('Esprints');
    expect(cat.cat[192][1]).toBe('Crunches');
  });
  it('ya no se publica el texto original en inglés', () => {
    expect(existsSync(new URL('../../src/mark/datos/mark-instr.json', import.meta.url))).toBe(false);
  });
});
