import { describe, expect, it } from 'vitest';
import { geometria, zonaDe } from '../../src/components/PasoDePagina';

// Chronos 0.33.3: paso de página como el Kindle según dónde tomas la hoja.
describe('Paso de página', () => {
  it('el cuarto de arriba y el de abajo son esquinas; el centro enrolla la hoja', () => {
    expect([zonaDe(50, 800), zonaDe(400, 800), zonaDe(750, 800)]).toEqual(['arriba', 'centro', 'abajo']);
  });
  it('a media altura el doblez es vertical y la solapa queda más angosta (rollo)', () => {
    const g = geometria(400, 800, 0.4, 'centro');
    if (g.plana) throw new Error('plana');
    expect(g.u.y).toBeCloseTo(0);
    const xs = [...new Set(g.frente.map((q) => Math.round(q.x)))].sort((a, b) => a - b);
    expect(xs).toEqual([0, Math.round(g.m.x)]); // borde recto de arriba abajo
    const anchoLev = Math.max(...g.levantada.map((q) => q.x)) - g.m.x;
    const anchoSol = g.m.x - Math.min(...g.solapa.map((q) => q.x));
    expect(anchoSol / anchoLev).toBeCloseTo(0.62, 2);
  });
  it('desde la esquina sigue doblándose en diagonal, con la solapa del mismo ancho', () => {
    const g = geometria(400, 800, 0.4, 'abajo');
    if (g.plana) throw new Error('plana');
    expect(Math.abs(g.u.y)).toBeGreaterThan(0.05);
    expect(g.solapa.length).toBe(g.levantada.length);
  });
  it('al final la hoja sale entera de la pantalla en los tres casos', () => {
    for (const z of ['arriba', 'centro', 'abajo'] as const) {
      const g = geometria(400, 800, 1, z);
      if (g.plana) throw new Error('plana');
      expect(g.frente.length).toBe(0);
      expect(Math.max(...g.solapa.map((q) => q.x))).toBeLessThanOrEqual(1);
    }
  });
});
