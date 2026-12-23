// Chronos 0.33.2 · PDF → capítulos (reglas puras) y ritmo en % para estimar cuándo terminas un EPUB o PDF. Sintético.
import { describe, expect, it } from 'vitest';
import { bloquesDePaginas, capitulosDePdf, lineasDePagina, type PaginaPdf } from '../../src/lib/pdf';
import { calcularRitmo } from '../../worker/chronos-calculo';

const linea = (s: string, y: number, alto = 10, x = 72): PaginaPdf => [{ s, x, y, alto, ancho: s.length * alto * 0.5 }];
const pagina = (n: number, cuerpo: string[], titulo?: string): PaginaPdf => [
  ...linea('Libro sintético', 780, 9), // encabezado repetido
  ...(titulo ? linea(titulo, 720, 18) : []),
  ...cuerpo.flatMap((t, i) => linea(t, 690 - i * 12)),
  ...linea(String(n), 40, 9), // número de página
];

describe('PDF a capítulos', () => {
  it('une los trozos de una línea con espacios solo donde hay hueco', () => {
    const l = lineasDePagina([
      { s: 'Hola', x: 10, y: 100, alto: 10, ancho: 20 },
      { s: 'mundo', x: 34, y: 100.5, alto: 10, ancho: 25 },
      { s: '.', x: 59, y: 100, alto: 10, ancho: 2 },
      { s: 'Abajo', x: 10, y: 88, alto: 10, ancho: 25 },
    ]);
    expect(l.map((x) => x.texto)).toEqual(['Hola mundo.', 'Abajo']);
  });
  it('quita encabezados y números de página, detecta títulos y arma párrafos (con guiones de corte)', () => {
    const ps = [
      pagina(1, ['Primera línea del párrafo que se cor-', 'ta aquí y sigue.', '', 'Otro párrafo.'].filter(Boolean), 'Capítulo uno'),
      pagina(2, ['Un texto de la segunda página que no', 'termina con punto en esta línea']),
      pagina(3, ['y continúa en la tercera página.']),
    ];
    const b = bloquesDePaginas(ps).map((p) => p.bloques);
    expect(b[0][0]).toEqual({ k: 'h', x: 'Capítulo uno' });
    expect(b[0][1].x).toBe('Primera línea del párrafo que se corta aquí y sigue. Otro párrafo.');
    expect(JSON.stringify(b)).not.toMatch(/Libro sintético|"1"|"2"/);
    const caps = capitulosDePdf(ps, []);
    expect(caps).toHaveLength(1);
    expect(caps[0].titulo).toBe('Págs. 1–3');
    // El párrafo que sigue en la página siguiente se une.
    expect(caps[0].bloques.map((x) => x.x)).toContain('Un texto de la segunda página que no termina con punto en esta línea y continúa en la tercera página.');
  });
  it('usa el índice del PDF como capítulos cuando lo tiene', () => {
    const ps = Array.from({ length: 4 }, (_, i) => pagina(i + 1, [`Texto de la página ${i + 1}.`]));
    const caps = capitulosDePdf(ps, [
      { titulo: 'Parte A', pagina: 1 },
      { titulo: 'Parte B', pagina: 3 },
    ]);
    expect(caps.map((c) => [c.titulo, c.bloques.length])).toEqual([
      ['Inicio', 1],
      ['Parte A', 2],
      ['Parte B', 1],
    ]);
  });
});

describe('Ritmo en % (EPUB o PDF sin total de páginas)', () => {
  const l = { pagina_actual: 0, paginas_total: null, ultima_lectura: '2027-01-10T15:00:00Z', creado: '2027-01-01T15:00:00Z', porcentaje: 30 };
  it('estima la fecha con el % que avanzaste en las últimas dos semanas', () => {
    const r = calcularRitmo(l, [{ ronda: 1, desde: 0, hasta: 0, pct_desde: 2, pct_hasta: 16 }, { ronda: 1, desde: 0, hasta: 0, pct_desde: 16, pct_hasta: 30 }], '2027-01-11');
    expect(r.pct_dia).toBe(2); // 28 % en 14 días
    expect(r.fecha_estimada).toBe('2027-02-15'); // faltan 70 % a 2 % por día = 35 días
  });
  it('sin avance medido en % no inventa fecha', () => {
    const r = calcularRitmo(l, [{ ronda: 1, desde: 0, hasta: 0, pct_desde: null, pct_hasta: null }], '2027-01-11');
    expect(r).toMatchObject({ pct_dia: null, fecha_estimada: null });
  });
  it('con total de páginas sigue usando páginas', () => {
    const r = calcularRitmo({ ...l, paginas_total: 300, pagina_actual: 100 }, [{ ronda: 1, desde: 0, hasta: 70 }], '2027-01-11');
    expect(r).toMatchObject({ paginas_dia: 5, pct_dia: null, fecha_estimada: '2027-02-20' });
  });
});
