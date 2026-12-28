// MARK 0.70.1 · La piel de la mano cerrada que usa el motor cuando el ejercicio lleva mancuerna o barra.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const D = JSON.parse(readFileSync(new URL('../../src/mark/datos/mark-malla.json', import.meta.url), 'utf8'));
const motor = readFileSync(new URL('../../src/mark/motor.ts', import.meta.url), 'utf8');
const i16 = (s: string) => new Int16Array(Uint8Array.from(Buffer.from(s, 'base64')).buffer);

describe('Manos que agarran', () => {
  it('trae las dos manos, del mismo tamaño, y los dedos se mueven respecto de la mano abierta', () => {
    const gi = new Uint16Array(Uint8Array.from(Buffer.from(D.gi, 'base64')).buffer);
    const gs = i16(D.gs);
    const piel = i16(D.s);
    expect(gi.length).toBe(D.gn * 2);
    expect(gs.length).toBe(gi.length * 3);
    let movidos = 0;
    for (let j = 0; j < gi.length; j++) {
      const d = Math.hypot(gs[j * 3] - piel[gi[j] * 3], gs[j * 3 + 1] - piel[gi[j] * 3 + 1], gs[j * 3 + 2] - piel[gi[j] * 3 + 2]) / 10000;
      if (d > 0.01) movidos++;
      expect(d).toBeLessThan(0.15); // nada sale disparado lejos de la mano
    }
    expect(movidos).toBeGreaterThan(gi.length * 0.3); // dedos y pulgar cerrados
  });
  it('el motor usa la mano cerrada y el centro del mango calculado', () => {
    expect(motor).toContain('[10, [0.5103, 0.1526, 0.2963]');
    expect(motor).toContain('[18, [-0.5103, 0.1526, 0.2963]');
    expect(motor).toMatch(/SKIN = piel\(/);
  });
});
