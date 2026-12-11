// Intérprete de ARC: fechas, horas, avisos previos, etiquetas y atajo rápido (funciones puras, sin servidor).
import { describe, expect, it } from 'vitest';
import { etiquetaATema, falta, horarios, limaAMs, parseFecha, parseHora, parseLinea, parsePrevios, textoPrevios } from '../../worker/arc-texto';

// Viernes 11 de diciembre de 2026, 10:00 en Lima (15:00 UTC).
const AHORA = Date.UTC(2026, 11, 11, 15, 0);

describe('fechas', () => {
  it('entiende dd/mm, con y sin año, y pasa al año siguiente si ya pasó', () => {
    expect(parseFecha('20/12', AHORA)).toEqual({ y: 2026, m: 12, d: 20 });
    expect(parseFecha('10/12', AHORA)).toEqual({ y: 2027, m: 12, d: 10 });
    expect(parseFecha('20-12-27', AHORA)).toEqual({ y: 2027, m: 12, d: 20 });
    expect(parseFecha('05/01/2027', AHORA)).toEqual({ y: 2027, m: 1, d: 5 });
  });
  it('rechaza fechas que no existen', () => {
    expect(parseFecha('31/02', AHORA)).toBeNull();
    expect(parseFecha('32/12', AHORA)).toBeNull();
    expect(parseFecha('ayer no', AHORA)).toBeNull();
  });
  it('entiende hoy, mañana y días de la semana, sin importar mayúsculas ni tildes', () => {
    expect(parseFecha('HOY', AHORA)).toEqual({ y: 2026, m: 12, d: 11 });
    expect(parseFecha('Mañana', AHORA)).toEqual({ y: 2026, m: 12, d: 12 });
    expect(parseFecha('manana', AHORA)).toEqual({ y: 2026, m: 12, d: 12 });
    expect(parseFecha('Lunes', AHORA)).toEqual({ y: 2026, m: 12, d: 14 });
    expect(parseFecha('MIÉRCOLES', AHORA)).toEqual({ y: 2026, m: 12, d: 16 });
    expect(parseFecha('viernes', AHORA)).toEqual({ y: 2026, m: 12, d: 18 }); // el próximo, no hoy
  });
});

describe('horas', () => {
  it('entiende 24 h, am/pm y horas solas', () => {
    expect(parseHora('16:45')).toEqual({ h: 16, min: 45 });
    expect(parseHora('4:45 pm')).toEqual({ h: 16, min: 45 });
    expect(parseHora('4 PM')).toEqual({ h: 16, min: 0 });
    expect(parseHora('4:45 p.m.')).toEqual({ h: 16, min: 45 });
    expect(parseHora('12 am')).toEqual({ h: 0, min: 0 });
    expect(parseHora('9')).toEqual({ h: 9, min: 0 });
    expect(parseHora('9h')).toEqual({ h: 9, min: 0 });
    expect(parseHora('09.30')).toEqual({ h: 9, min: 30 });
  });
  it('rechaza horas imposibles', () => {
    expect(parseHora('25:00')).toBeNull();
    expect(parseHora('13 pm')).toBeNull();
    expect(parseHora('10:75')).toBeNull();
    expect(parseHora('temprano')).toBeNull();
  });
  it('convierte la hora de Lima a UTC (UTC−5)', () => {
    expect(new Date(limaAMs({ y: 2026, m: 12, d: 20 }, { h: 16, min: 45 })).toISOString()).toBe('2026-12-20T21:45:00.000Z');
  });
});

describe('avisos previos', () => {
  it('entiende minutos, horas, días y combinaciones, en cualquier mayúscula', () => {
    expect(parsePrevios('45 min')).toEqual([45]);
    expect(parsePrevios('2 h')).toEqual([120]);
    expect(parsePrevios('3 días')).toEqual([4320]);
    expect(parsePrevios('1 DÍA y 15 MIN')).toEqual([1440, 15]);
    expect(parsePrevios('15m 1d')).toEqual([1440, 15]);
    expect(parsePrevios('2 horas antes')).toEqual([120]);
  });
  it('rechaza lo que no entiende, más de 3 avisos o más de 30 días', () => {
    expect(parsePrevios('mañana')).toBeNull();
    expect(parsePrevios('1 h, 2 h, 3 h y 4 h')).toBeNull();
    expect(parsePrevios('31 días')).toBeNull();
    expect(parsePrevios('15 min y algo')).toBeNull();
  });
  it('se describen en palabras', () => {
    expect(textoPrevios([1440, 15])).toBe('1 día y 15 min antes');
    expect(textoPrevios([120])).toBe('2 h antes');
    expect(textoPrevios([])).toBe('solo a la hora');
    expect(falta(0, 15 * 60_000)).toBe('15 min');
    expect(falta(0, 86_400_000)).toBe('1 día');
  });
  it('ordena las entregas: previos y luego la hora del evento', () => {
    const ev = Date.UTC(2026, 11, 20, 21, 45);
    expect(horarios(ev, [15, 1440])).toEqual([ev - 1440 * 60_000, ev - 15 * 60_000, ev]);
  });
});

describe('etiquetas', () => {
  it('entiende las etiquetas sin importar mayúsculas ni tildes', () => {
    expect(etiquetaATema('#Personal')).toBe('personal');
    expect(etiquetaATema('#ESTUDIOS')).toBe('estudios');
    expect(etiquetaATema('#corpcaene')).toBe('corpcaene');
    expect(etiquetaATema('#CorpCAENE')).toBe('corpcaene');
    expect(etiquetaATema('#CaeneEducación')).toBe('caeneeducacion');
    expect(etiquetaATema('#caeneeducacion')).toBe('caeneeducacion');
    expect(etiquetaATema('#ele')).toBe('ele');
    expect(etiquetaATema('#Trabajo')).toBe('trabajo');
    expect(etiquetaATema('#otra')).toBeNull();
  });
});

describe('atajo rápido', () => {
  it('extrae fecha, hora, tema, título y observaciones', () => {
    expect(parseLinea('20/12 16:45 Factura auspiciador X #CorpCAENE | preguntar por la orden', AHORA)).toEqual({
      titulo: 'Factura auspiciador X',
      tema: 'corpcaene',
      fecha: { y: 2026, m: 12, d: 20 },
      hora: { h: 16, min: 45 },
      observacion: 'preguntar por la orden',
    });
  });
  it('acepta hoy, mañana o un día de la semana al inicio, y la hora en cualquier lugar', () => {
    expect(parseLinea('mañana Reunión de socios a las 9:00 #ele', AHORA)).toMatchObject({
      titulo: 'Reunión de socios',
      tema: 'ele',
      fecha: { y: 2026, m: 12, d: 12 },
      hora: { h: 9, min: 0 },
    });
    expect(parseLinea('Llamar a Juan a las 4:30 pm #Personal', AHORA)).toMatchObject({ titulo: 'Llamar a Juan', hora: { h: 16, min: 30 } });
    expect(parseLinea('Lunes 4 pm entregar trabajo #ESTUDIOS', AHORA)).toMatchObject({
      titulo: 'entregar trabajo',
      tema: 'estudios',
      fecha: { y: 2026, m: 12, d: 14 },
      hora: { h: 16, min: 0 },
    });
  });
  it('#Trabajo deja la empresa por elegir y los números del título no se toman como fecha', () => {
    expect(parseLinea('Revisar contrato #TRABAJO', AHORA)).toEqual({ titulo: 'Revisar contrato', trabajo: true });
    expect(parseLinea('Pagar factura 2024 #personal', AHORA)).toEqual({ titulo: 'Pagar factura 2024', tema: 'personal' });
  });
});

describe('prioridad en el atajo', () => {
  it('entiende !alta, !Media y !BAJA, y deja en el título lo que no es prioridad', () => {
    expect(parseLinea('Llamar a BCP !alta #CorpCAENE', AHORA)).toMatchObject({ titulo: 'Llamar a BCP', prioridad: 3, tema: 'corpcaene' });
    expect(parseLinea('!Media Revisar portal', AHORA)).toMatchObject({ titulo: 'Revisar portal', prioridad: 2 });
    expect(parseLinea('Pagar luz !BAJA', AHORA)).toMatchObject({ titulo: 'Pagar luz', prioridad: 1 });
    expect(parseLinea('Gran noticia !hola', AHORA)).toMatchObject({ titulo: 'Gran noticia !hola' });
    expect(parseLinea('Gran noticia !hola', AHORA).prioridad).toBeUndefined();
  });
});

describe('textos de Telegram', async () => {
  const { cuando, duracion } = await import('../../worker/arc-vista');
  const { textoAviso } = await import('../../worker/telegram');
  it('dice las fechas en palabras y las duraciones completas', () => {
    const ahora = Date.parse('2026-12-11T14:00:00Z'); // vie 11 dic, 09:00 en Lima
    expect(cuando(Date.parse('2026-12-11T20:30:00Z'), ahora)).toBe('hoy a las 15:30');
    expect(cuando(Date.parse('2026-12-12T15:00:00Z'), ahora)).toBe('mañana a las 10:00');
    expect(cuando(Date.parse('2026-12-10T14:00:00Z'), ahora)).toBe('ayer a las 09:00');
    expect(cuando(Date.parse('2026-12-19T20:00:00Z'), ahora)).toBe('el sáb 19 dic a las 15:00');
    expect(duracion(15 * 60_000)).toBe('15 min');
    expect(duracion(264 * 60_000)).toBe('4 h 24 min');
    expect(duracion(3 * 86_400_000)).toBe('3 días');
  });
  it('el aviso trae el detalle completo y una pregunta clara', () => {
    const ahora = Date.parse('2026-12-11T13:45:00Z');
    const t = textoAviso(
      { titulo: 'Ir a la reunión en San Marcos', tema: 'corpcaene', prioridad: 2, detalle: 'Vestimenta casual', evento: '2026-12-11T14:00:00.000Z', repetir: null, subtareas: { hechas: 1, total: 3 } },
      'previo',
      ahora,
    );
    expect(t).toBe(
      [
        '⏳ Recordatorio · faltan 15 min',
        '',
        '📌 Ir a la reunión en San Marcos',
        '🏛️ Corporación CAENE S.A.C. · 🟡 Prioridad media',
        '🕘 Hoy a las 09:00',
        '📝 Vestimenta casual',
        '☑️ Subtareas: 1 de 3 hechas',
        '',
        'Te vuelvo a avisar a la hora exacta.',
      ].join('\n'),
    );
  });
});
