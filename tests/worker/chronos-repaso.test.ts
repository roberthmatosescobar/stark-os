// Chronos 0.29 · reglas puras del repaso espaciado, capas nuevas del paquete y lector en voz alta (datos sintéticos).
import { describe, expect, it } from 'vitest';
import { INTERVALO_MAX, medirRecuerdo, siguienteRepaso, sumarDiasFecha } from '../../worker/chronos-calculo';
import { validarPaquete } from '../../worker/chronos-paquete';
import { trozos } from '../../src/components/Escuchar';
import { paqueteMinimo } from './chronos.test';

describe('Repaso espaciado', () => {
  it('una tarjeta nueva acertada vuelve mañana, luego a los 3 días y después crece con la facilidad', () => {
    let e = siguienteRepaso(null, 'sin_ayuda');
    expect(e).toMatchObject({ intervalo: 1, repeticiones: 1, lapsos: 0 });
    e = siguienteRepaso(e, 'sin_ayuda');
    expect(e.intervalo).toBe(3);
    e = siguienteRepaso(e, 'sin_ayuda');
    expect(e.intervalo).toBe(Math.round(3 * 2.6));
  });
  it('fallar reinicia a 1 día, cuenta el lapso y baja la facilidad sin pasar de 1,3', () => {
    let e = { intervalo: 30, facilidad: 1.4, repeticiones: 5, lapsos: 0 };
    e = siguienteRepaso(e, 'fallo');
    expect(e).toEqual({ intervalo: 1, facilidad: 1.3, repeticiones: 0, lapsos: 1 });
  });
  it('dudar avanza menos que acertar y nunca deja el intervalo igual', () => {
    const base = { intervalo: 10, facilidad: 2.5, repeticiones: 3, lapsos: 0 };
    const duda = siguienteRepaso(base, 'con_duda');
    const bien = siguienteRepaso(base, 'sin_ayuda');
    expect(duda.intervalo).toBe(12);
    expect(duda.intervalo).toBeLessThan(bien.intervalo);
    expect(siguienteRepaso({ intervalo: 2, facilidad: 2.5, repeticiones: 2, lapsos: 0 }, 'con_duda').intervalo).toBe(3);
  });
  it('el intervalo tiene tope', () => {
    expect(siguienteRepaso({ intervalo: 150, facilidad: 3, repeticiones: 9, lapsos: 0 }, 'sin_ayuda').intervalo).toBe(INTERVALO_MAX);
  });
  it('medición: aciertos sin ayuda sobre intentos, y sin intentos no hay porcentaje', () => {
    expect(medirRecuerdo([])).toEqual({ aciertos: 0, intentos: 0, porcentaje: null });
    expect(medirRecuerdo([{ resultado: 'sin_ayuda' }, { resultado: 'con_duda' }, { resultado: 'fallo' }])).toEqual({ aciertos: 1, intentos: 3, porcentaje: 33 });
  });
  it('suma días cruzando meses y años', () => {
    expect(sumarDiasFecha('2026-12-30', 3)).toBe('2027-01-02');
    expect(sumarDiasFecha('2027-02-28', 1)).toBe('2027-03-01');
  });
});

describe('Capas nuevas del paquete', () => {
  it('acepta resumen extenso, plan y guía para enseñar bien formados', () => {
    const p = validarPaquete(
      paqueteMinimo({
        resumen_extenso: [{ n: '1', titulo: 'Capítulo uno', texto: 'Texto largo.', te_llevas: 'Algo útil.' }],
        plan: { pasos: [{ id: 'p1', dia: 1, titulo: 'Primer paso', detalle: 'Detalle.' }, { id: 'p2', dia: 30, titulo: 'Cierre' }] },
        ensenar: { objetivo: 'Que lo apliquen.', duracion_min: 45, puntos_clave: ['Uno'], dinamica: [{ min: 10, paso: 'Abrir' }], preguntas: ['¿Por qué?'] },
      }),
    );
    expect(typeof p).toBe('object');
  });
  it('rechaza pasos repetidos, días fuera de rango y guías sin objetivo', () => {
    expect(validarPaquete(paqueteMinimo({ plan: { pasos: [] } }))).toMatch(/entre 1 y 40/);
    expect(validarPaquete(paqueteMinimo({ plan: { pasos: [{ id: 'a', dia: 1, titulo: 'x' }, { id: 'a', dia: 2, titulo: 'y' }] } }))).toMatch(/único/);
    expect(validarPaquete(paqueteMinimo({ plan: { pasos: [{ id: 'a', dia: 61, titulo: 'x' }] } }))).toMatch(/1 a 60/);
    expect(validarPaquete(paqueteMinimo({ plan: { pasos: [{ id: 'a', dia: 1.5, titulo: 'x' }] } }))).toMatch(/1 a 60/);
    expect(validarPaquete(paqueteMinimo({ resumen_extenso: [{ n: '1', titulo: 'T' }] }))).toMatch(/resumen extenso/);
    expect(validarPaquete(paqueteMinimo({ ensenar: { duracion_min: 30 } }))).toMatch(/objetivo/);
    expect(validarPaquete(paqueteMinimo({ ensenar: { objetivo: 'x', dinamica: [{ min: 0, paso: 'y' }] } }))).toMatch(/minutos/);
  });
});

describe('Escuchar', () => {
  it('parte un texto largo en trozos cortos por oraciones, sin perder palabras', () => {
    const texto = Array.from({ length: 12 }, (_, i) => `Esta es la oración número ${i + 1}, con algo de contenido para leer.`).join(' ');
    const t = trozos(texto, 120);
    expect(t.length).toBeGreaterThan(3);
    expect(t.every((x) => x.length <= 121)).toBe(true);
    expect(t.join(' ').replace(/\s+/g, ' ')).toBe(texto);
    expect(t[0].endsWith('.')).toBe(true);
  });
  it('un texto sin puntos también se corta', () => {
    const t = trozos('palabra '.repeat(100), 50);
    expect(t.every((x) => x.length <= 51)).toBe(true);
  });
});
