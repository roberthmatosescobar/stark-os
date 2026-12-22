// Chronos 0.31 (entrega 3) · reglas puras: metas, semana, resumen, ISBN escaneado, rutas de lectura y parecido entre libros (datos sintéticos).
import { describe, expect, it } from 'vitest';
import { lunesDe, textoResumen, validarMetas, type ResumenSemana } from '../../worker/chronos-calculo';
import { validarPaquete } from '../../worker/chronos-paquete';
import { librosParecidos } from '../../worker/chronos-similar';
import { esIsbnLibro } from '../../src/components/EscanerIsbn';
import { paqueteMinimo } from './chronos.test';

describe('Metas', () => {
  it('acepta horas de media en media hora y libros enteros; vacío es sin meta', () => {
    expect(validarMetas({ horas_semana: 5.5, libros_anio: 24 })).toEqual({ horas_semana: 5.5, libros_anio: 24 });
    expect(validarMetas({ horas_semana: '', libros_anio: null })).toEqual({ horas_semana: null, libros_anio: null });
    expect(validarMetas({ horas_semana: 5.3 })).toMatch(/media hora/);
    expect(validarMetas({ horas_semana: 0 })).toMatch(/media hora/);
    expect(validarMetas({ libros_anio: 2.5 })).toMatch(/entero/);
  });
  it('el lunes de la semana, también cruzando meses', () => {
    expect(lunesDe('2027-01-03')).toBe('2026-12-28'); // domingo
    expect(lunesDe('2026-12-28')).toBe('2026-12-28');
    expect(lunesDe('2026-12-31')).toBe('2026-12-28');
  });
});

describe('Resumen semanal', () => {
  const base: ResumenSemana = {
    desde: '2026-12-21', hasta: '2026-12-27', paginas: 120, minutos: 200, meta_minutos: 300, sesiones: 5, dias: 4, terminados: ['Libro de prueba'],
    recuerdo: { aciertos: 8, intentos: 10, porcentaje: 80 }, aplicadas: 1, casos_en_prueba: 2, repasos_hoy: 3,
  };
  it('resume solo lo registrado', () => {
    expect(textoResumen(base)).toBe(
      'Leíste 120 páginas en 4 días (3 h 20 min de 5 h de meta). Terminaste: Libro de prueba. Recuerdo sin ayuda: 8 de 10 (80 %). Aplicaciones verificadas: 1. Casos en prueba: 2. Hoy te tocan 3 tarjetas.',
    );
  });
  it('sin lectura ni repasos lo dice así, sin inventar', () => {
    expect(textoResumen({ ...base, sesiones: 0, paginas: 0, minutos: 0, dias: 0, terminados: [], recuerdo: { aciertos: 0, intentos: 0, porcentaje: null }, aplicadas: 0, casos_en_prueba: 0, repasos_hoy: 0 })).toBe(
      'Esta semana no registraste lectura. Sin repasos esta semana.',
    );
  });
});

describe('ISBN escaneado', () => {
  it('acepta solo ISBN-13 de libro con dígito de control correcto', () => {
    expect(esIsbnLibro('9780000000002')).toBe(true);
    expect(esIsbnLibro('9780000000003')).toBe(false);
    expect(esIsbnLibro('7750000000000')).toBe(false); // código de producto, no libro
    expect(esIsbnLibro('978-0-00-000000-2')).toBe(true);
  });
});

describe('Rutas de lectura y mapa', () => {
  it('valida las rutas de lectura del paquete', () => {
    expect(typeof validarPaquete(paqueteMinimo({ rutas_lectura: [{ minutos: 15, titulo: 'Lo esencial', pasos: ['Lee la tesis'] }] }))).toBe('object');
    expect(validarPaquete(paqueteMinimo({ rutas_lectura: [{ minutos: 15, titulo: 'Sin pasos', pasos: [] }] }))).toMatch(/ruta de lectura/);
    expect(validarPaquete(paqueteMinimo({ rutas_lectura: [{ minutos: 0, titulo: 'x', pasos: ['a'] }] }))).toMatch(/ruta de lectura/);
  });
  it('une libros con ideas parecidas, una sola vez por par', () => {
    const ideas = [
      { libro_id: 'A', libro_titulo: 'A', idea_id: 'a1', titulo: 'Escucha táctica', texto: 'escuchar a la otra parte en la negociación para comprenderla' },
      { libro_id: 'B', libro_titulo: 'B', idea_id: 'b1', titulo: 'Escuchar primero', texto: 'en la negociación escuchar y comprender a la otra parte' },
      { libro_id: 'B', libro_titulo: 'B', idea_id: 'b2', titulo: 'Escucha activa', texto: 'escuchar a la otra parte en una negociación difícil' },
      { libro_id: 'C', libro_titulo: 'C', idea_id: 'c1', titulo: 'Dormir', texto: 'el descanso mejora la memoria' },
      { libro_id: 'C', libro_titulo: 'C', idea_id: 'c2', titulo: 'Ahorro', texto: 'separar una parte del ingreso cada mes' },
      { libro_id: 'D', libro_titulo: 'D', idea_id: 'd1', titulo: 'Oratoria', texto: 'mirar al público dos segundos' },
      { libro_id: 'D', libro_titulo: 'D', idea_id: 'd2', titulo: 'Voz', texto: 'hablar alto y despacio en lo importante' },
    ];
    const r = librosParecidos(ideas);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ a: 'A', b: 'B' });
  });
});
