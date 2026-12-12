// Laboratorio de voz (0.16): conteo de muletillas y mediciones del audio, con señales sintéticas.
import { describe, expect, it } from 'vitest';
import { contarMuletillas, contarPalabras } from '../../worker/voz-texto';
import { medir, velocidad } from '../../src/lib/voz-analisis';

describe('muletillas y palabras', () => {
  it('cuenta las muletillas reales y no las palabras con el mismo sonido', () => {
    const t = 'Bueno, este, o sea, mi propuesta es aprobar este proyecto. Es un buen plan y es bueno, ¿no? La verdad es que digamos que funciona. Dijo la verdad.';
    expect(contarMuletillas(t)).toEqual({ bueno: 1, este: 1, 'o sea': 1, '¿no?': 1, 'la verdad': 1, digamos: 1 });
  });

  it('«este» repetido cuenta, «pues» y «bueno» solo al empezar la frase', () => {
    expect(contarMuletillas('Este este plan. Pues vamos. Lo hizo pues bien.')).toEqual({ este: 1, pues: 1 });
    expect(contarMuletillas('Eh, mmm, básicamente sí.')).toEqual({ eh: 1, mmm: 1, básicamente: 1 });
  });

  it('cuenta palabras con tildes, números y contracciones', () => {
    expect(contarPalabras('Crecimos 15 % en tres años, ¿sí?')).toBe(6);
    expect(contarPalabras('')).toBe(0);
  });
});

/** Señal de prueba: tramos de tono (voz) y de ruido muy bajo (silencio), en ms, a 16 kHz. */
function senal(tramos: [('voz' | 'silencio'), number][]): Float32Array {
  const f = 16_000;
  const total = tramos.reduce((a, [, ms]) => a + (ms * f) / 1000, 0);
  const s = new Float32Array(total);
  let i = 0;
  let semilla = 1;
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (const [tipo, ms] of tramos) {
    const n = (ms * f) / 1000;
    for (let k = 0; k < n; k++, i++) s[i] = tipo === 'voz' ? 0.3 * Math.sin((2 * Math.PI * 220 * i) / f) : 0.001 * azar();
  }
  return s;
}

describe('mediciones del audio', () => {
  it('detecta pausas, pausas largas y tiempo hablando, sin contar el silencio de los extremos', () => {
    const m = medir(
      senal([
        ['silencio', 600],
        ['voz', 2000],
        ['silencio', 400],
        ['voz', 1500],
        ['silencio', 1200],
        ['voz', 1000],
        ['silencio', 100],
        ['voz', 500],
        ['silencio', 800],
      ]),
      16_000,
    )!;
    expect(m.inicio_ms).toBe(600);
    expect(m.duracion_ms).toBe(2000 + 400 + 1500 + 1200 + 1000 + 100 + 500);
    // La de 100 ms no llega a 250 ms: no es pausa.
    expect(m.pausas).toBe(2);
    expect(m.pausas_largas).toBe(1);
    expect(m.pausa_media_ms).toBe(800);
    expect(m.habla_ms).toBe(m.duracion_ms - 1600);
    // Un seno de amplitud 0,3 tiene un RMS de 0,212: −13,5 dBFS.
    expect(m.volumen_db).toBeCloseTo(-13.5, 0);
  });

  it('sin voz no hay mediciones', () => {
    expect(medir(senal([['silencio', 2000]]), 16_000)).toBeNull();
  });

  it('velocidad: palabras por minuto, total y sin contar pausas', () => {
    expect(velocidad(120, { duracion_ms: 60_000, habla_ms: 48_000 })).toEqual({ total: 120, articulacion: 150 });
    expect(velocidad(null, { duracion_ms: 60_000, habla_ms: 48_000 })).toBeNull();
  });
});

describe('posición de cada muletilla (para resaltarla en el texto)', () => {
  it('devuelve el tramo exacto de cada una, en orden', async () => {
    const { buscarMuletillas } = await import('../../worker/voz-texto');
    const t = 'Bueno, este, la idea es simple, ¿no?';
    const h = buscarMuletillas(t);
    expect(h.map((x) => [x.muletilla, t.slice(x.inicio, x.fin)])).toEqual([
      ['bueno', 'Bueno'],
      ['este', 'este'],
      ['¿no?', '¿no?'],
    ]);
  });
});
