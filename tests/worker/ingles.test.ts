// Stark English Academy: reglas puras (repaso, errores, nota, tiempo, plan, comparación de respuestas).
import { describe, expect, it } from 'vitest';
import {
  actualizarError, balanceTipos, dominioDeNivel, faltantes, mismaRespuesta, notaInterna, nuevasPermitidas,
  planDelDia, progreso432, resumenPlan, rubrica, semanasHasta, siguienteRepaso, tiempoEfectivo,
} from '../../worker/ingles-calculo';

const completa = { listening: 100, speaking: 100, grammar: 100, writing: 100, reading: 100, vocabulary: 100, pronunciation: 100, public_speaking: 100 };

describe('Repaso espaciado', () => {
  it('sube 1 → 3 → 7 → 14 → 30 → 60 → 90 con aciertos autónomos el día que vence', () => {
    let e = siguienteRepaso(null, '2026-12-21', 'autonomo');
    const vistos = [e.vence];
    for (let i = 0; i < 7; i++) {
      e = siguienteRepaso(e, e.vence, 'autonomo');
      vistos.push(e.vence);
    }
    expect(vistos).toEqual(['2026-12-22', '2026-12-25', '2027-01-01', '2027-01-15', '2027-02-14', '2027-04-15', '2027-07-14', '2027-10-12']);
  });
  it('un fallo o una pista vuelven a +1 y piden otra vuelta hoy', () => {
    const e = { paso: 4, vence: '2027-01-10' };
    expect(siguienteRepaso(e, '2027-01-10', 'fallo')).toEqual({ paso: 0, vence: '2027-01-11', otraVezHoy: true });
    expect(siguienteRepaso(e, '2027-01-10', 'ayuda').vence).toBe('2027-01-11');
  });
  it('adelantar un repaso no salta intervalos', () => {
    expect(siguienteRepaso({ paso: 2, vence: '2027-01-10' }, '2027-01-05', 'autonomo')).toEqual({ paso: 2, vence: '2027-01-12', otraVezHoy: false });
  });
  it('limita las expresiones nuevas cuando se acumulan repasos', () => {
    expect(nuevasPermitidas(0)).toBe(15);
    expect(nuevasPermitidas(25)).toBe(5);
    expect(nuevasPermitidas(45)).toBe(0);
  });
});

describe('Banco de errores', () => {
  const nuevo = { aciertos: [], cerrado: false, recurrencia: 1, siguiente: '2026-12-22' };
  it('cierra tras dos aciertos autónomos en días distintos, no el mismo día', () => {
    let e = actualizarError(nuevo, '2026-12-22', 'autonomo');
    e = actualizarError(e, '2026-12-22', 'autonomo');
    expect(e.cerrado).toBe(false);
    e = actualizarError(e, '2026-12-23', 'autonomo');
    expect(e.cerrado).toBe(true);
  });
  it('reincidir lo reabre y cuenta la recurrencia', () => {
    const e = actualizarError({ aciertos: ['2026-12-22', '2026-12-23'], cerrado: true, recurrencia: 1, siguiente: 'x' }, '2027-01-02', 'fallo');
    expect(e).toMatchObject({ cerrado: false, aciertos: [], recurrencia: 2, siguiente: '2027-01-03' });
  });
  it('un acierto con ayuda no cuenta para cerrar', () => {
    expect(actualizarError(nuevo, '2026-12-22', 'ayuda').aciertos).toEqual([]);
  });
});

describe('Nota interna', () => {
  it('pondera las ocho competencias y nunca redondea hacia arriba', () => {
    expect(notaInterna(completa)).toEqual({ porcentaje: 100, sobre20: 20, pendientes: [] });
    const n = notaInterna({ ...completa, listening: 89.99 });
    expect(n.porcentaje).toBe(97.95); // (89,99·0,20 + 78) / 0,98 = 97,957…
    expect(n.sobre20).toBe(19.59);
  });
  it('sin una competencia no hay nota: queda pendiente', () => {
    expect(notaInterna({ ...completa, speaking: null })).toEqual({ porcentaje: null, sobre20: null, pendientes: ['speaking'] });
  });
  it('dominio: 90 total pero una habilidad en 84 no alcanza', () => {
    const p = { ...completa, grammar: 84 };
    const r = dominioDeNivel({ pruebas: [p, completa], proyectoAprobado: true, erroresCriticosAbiertos: 0, retencion: 'satisfactoria' });
    expect(r.estado).toBe('no_alcanzado');
    expect(r.motivos[0]).toMatch(/grammar en 84/);
  });
  it('dominio: sin retención verificada es provisional; sin pruebas, sin evaluar', () => {
    expect(dominioDeNivel({ pruebas: [completa, completa], proyectoAprobado: true, erroresCriticosAbiertos: 0, retencion: null }).estado).toBe('provisional');
    expect(dominioDeNivel({ pruebas: [], proyectoAprobado: null, erroresCriticosAbiertos: 0, retencion: null }).estado).toBe('sin_evaluar');
  });
  it('rúbrica 0–4 normalizada a 100', () => {
    expect(rubrica([4, 4, 3, 3])).toBe(87.5);
    expect(rubrica([4, null])).toBeNull();
    expect(() => rubrica([5])).toThrow();
  });
});

describe('Tiempo y plan', () => {
  it('no cuenta dos veces el tiempo que se solapa', () => {
    expect(tiempoEfectivo([{ inicio: 0, fin: 10 }, { inicio: 5, fin: 15 }, { inicio: 20, fin: 25 }, { inicio: 30, fin: 30 }])).toBe(20);
  });
  it('lunes a viernes 90+30+60, sábado 120+60+60, domingo 60+30+60 (simulacro) = 21.5 h por semana', () => {
    expect(planDelDia('2026-12-28')).toEqual([90, 30, 60]);
    expect(planDelDia('2027-01-02')).toEqual([120, 60, 60]);
    expect(planDelDia('2027-01-03')).toEqual([60, 30, 60]);
    let m = 0;
    for (let i = 0; i < 7; i++) m += planDelDia(`2026-12-${21 + i}`).reduce((a, b) => a + b, 0);
    expect(m / 60).toBe(21.5);
  });
  it('del 28 dic. al 13 jun.: 24 semanas, 516 h guiadas y 168 h de inmersión', () => {
    expect(resumenPlan()).toEqual({ dias: 168, semanas: 24, horas: 516, inmersion: 168 });
  });
  it('semanas hasta el rango de un nivel según horas ya hechas', () => {
    expect(semanasHasta('B2', 0)).toEqual({ desde: 24, hasta: 28 });
    expect(semanasHasta('A1', 500)).toEqual({ desde: 0, hasta: 0 });
  });
});

describe('Práctica', () => {
  it('reparte el tiempo en los cuatro tipos y avisa del que va por debajo del 20 %', () => {
    expect(balanceTipos({}).partes).toBeNull();
    const b = balanceTipos({ input: 40, output: 30, lengua: 25, fluidez: 5 });
    expect(b.partes).toEqual({ input: 40, output: 30, lengua: 25, fluidez: 5 });
    expect(b.falta).toBe('fluidez');
  });
  it('4-3-2: palabras por minuto de cada ronda', () => {
    expect(progreso432([{ palabras: 200, habla_ms: 120_000 }, { palabras: null, habla_ms: 90_000 }, { palabras: 130, habla_ms: 60_000 }])).toEqual({ ppm: [100, null, 130], cambio: 30 });
  });
  it('compara respuestas sin castigar tildes, mayúsculas ni contracciones', () => {
    expect(mismaRespuesta("I'm Roberth.", 'i am roberth')).toBe(true);
    expect(mismaRespuesta('Nice to meet you!', 'nice to meet you')).toBe(true);
    expect(mismaRespuesta('Nice meet you', 'nice to meet you')).toBe(false);
    expect(faltantes('Hello, my name is Ana', ['hello', 'name', 'from'])).toEqual(['from']);
  });
});

describe('0.25: inglés británico y diálogos', () => {
  it('acepta la ortografía de EE. UU. y la británica como la misma respuesta', () => {
    expect(mismaRespuesta('My favorite color is blue', 'My favourite colour is blue')).toBe(true);
    expect(mismaRespuesta("She's from Lima", 'she is from lima')).toBe(true);
    expect(mismaRespuesta("They aren't here", 'they are not here')).toBe(true);
    expect(mismaRespuesta('size', 'sise')).toBe(false);
  });
});

import { analizarLeccion, turnos } from '../../worker/ingles-leccion';
describe('0.25: turnos de diálogo y campos nuevos de la lección', () => {
  it('separa un diálogo por personaje o por guion largo', () => {
    expect(turnos('**Ana:** Hi!\n\n**Tom:** Hello.')).toEqual([{ hablante: 'Ana', texto: 'Hi!' }, { hablante: 'Tom', texto: 'Hello.' }]);
    expect(turnos("What's your name? — It's Daniel.")).toEqual([{ hablante: 'A', texto: "What's your name?" }, { hablante: 'B', texto: "It's Daniel." }]);
    expect(turnos('Good morning.')).toEqual([{ hablante: null, texto: 'Good morning.' }]);
  });
  it('la inmersión solo admite enlaces https de sitios permitidos', () => {
    const ej = { en: 'Hi.', es: 'Hola.' };
    const act = { id: 'a1', tipo: 'shadowing', practica: 'fluidez', habilidad: 'pronunciation', titulo: 't', minutos: 90, objetivo: 'o', ensenanza: 'e', ejemplo: ej, pista: 'p', solucion: 's', ejemplo2: ej, evidencia: 'v', frases: ['Hi.'] };
    const base = (inmersion: object[]) =>
      JSON.stringify({
        formato: 'stark-english/1', id: 'ENG-A1-901', version: '1.0', nivel: 'A1', curso: 'c', unidad: 'u', semana: 1, dia: 7, titulo: 't', meta: 'm', estado: 'e', fuente: 'f', variante: 'en-GB',
        bloques: [{ id: 'academico', nombre: 'A', minutos: 90, actividades: [act] }, { id: 'escucha', nombre: 'E', minutos: 0, actividades: [] }, { id: 'comunicacion', nombre: 'C', minutos: 60, actividades: [{ ...act, id: 'c1', minutos: 60 }] }],
        tarjetas: [{ id: 't1', es: 'Piso', en: ['flat'], us: 'apartment' }],
        kit: { verbos: [{ verbo: 'be', formas: ["I'm"], ejemplo: "I'm Ana.", es: 'ser/estar' }], consejo: 'c', usalo_hoy: 'u' },
        inmersion,
      });
    const bien = { tipo: 'video', titulo: 'Meeting new people', fuente: 'British Council', url: 'https://learnenglish.britishcouncil.org/free-resources/speaking/a1/meeting-new-people', minutos: 10, tarea: 't' };
    expect(typeof analizarLeccion(base([bien]))).toBe('object');
    expect(analizarLeccion(base([{ ...bien, url: 'https://example.com/x' }]))).toMatch(/sitios permitidos/);
    expect(analizarLeccion(base([{ ...bien, url: 'http://learnenglish.britishcouncil.org/x' }]))).toMatch(/sitios permitidos/);
  });
});
