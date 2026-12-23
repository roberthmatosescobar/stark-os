// Chronos 0.30 (entrega 2) · reglas puras: ideas parecidas, búsqueda, ritmo e importación de Kindle (datos sintéticos).
import { describe, expect, it } from 'vitest';
import { calcularRitmo } from '../../worker/chronos-calculo';
import { leerClippings, leerCuadernoKindle, leerKindle, librosDe, mismoLibro, ubicacionKindle } from '../../worker/chronos-kindle';
import { buscar, ideasParecidas, raiz, terminos } from '../../worker/chronos-similar';

describe('Ideas parecidas y búsqueda', () => {
  it('agrupa singulares, plurales y derivados frecuentes', () => {
    expect(raiz('habitos')).toBe(raiz('habito'));
    expect(raiz('negociacion')).toBe(raiz('negociar'));
    expect(terminos('Los HÁBITOS de la negociación')).toEqual(['habit', 'negoci']);
  });
  it('encuentra la idea pariente en otro libro y no la del mismo libro', () => {
    const ideas = [
      { libro_id: 'A', libro_titulo: 'Libro A', idea_id: 'a1', titulo: 'Escucha táctica', texto: 'Escuchar con atención para que la otra parte se sienta comprendida en la negociación' },
      { libro_id: 'A', libro_titulo: 'Libro A', idea_id: 'a2', titulo: 'Precio ancla', texto: 'La primera cifra fija el marco de la oferta' },
      { libro_id: 'B', libro_titulo: 'Libro B', idea_id: 'b1', titulo: 'Escuchar antes de hablar', texto: 'En una negociación, escuchar y comprender a la otra parte abre la conversación' },
      { libro_id: 'B', libro_titulo: 'Libro B', idea_id: 'b2', titulo: 'Dormir bien', texto: 'El descanso mejora la memoria' },
    ];
    const r = ideasParecidas(ideas, 'A');
    expect(r.a1[0]).toMatchObject({ libro_id: 'B', idea_id: 'b1' });
    expect(r.a1.some((x) => x.libro_id === 'A')).toBe(false);
    expect(r.a2).toBeUndefined();
  });
  it('la búsqueda devuelve primero lo más relacionado con la pregunta', () => {
    const docs = [
      { clave: '1', texto: 'Cómo cobrar facturas a auspiciadores con seguimiento semanal' },
      { clave: '2', texto: 'Rutina de sueño y descanso' },
      { clave: '3', texto: 'Seguimiento de cobranza y facturas pendientes' },
    ];
    expect(buscar(docs, '¿cómo hago seguimiento de facturas?').map((x) => x.clave)).toEqual(['3', '1']);
  });
});

describe('Ritmo de lectura', () => {
  const libro = { pagina_actual: 100, paginas_total: 300, ultima_lectura: '2027-01-10T15:00:00.000Z', creado: '2027-01-01T15:00:00.000Z' };
  it('estima la fecha con las páginas de las últimas dos semanas', () => {
    const r = calcularRitmo(libro, [{ ronda: 1, desde: 30, hasta: 100 }], '2027-01-11');
    expect(r).toEqual({ paginas_dia: 5, pct_dia: null, dias_sin_leer: 1, fecha_estimada: '2027-02-20', alerta: false });
  });
  it('avisa cuando lleva 7 días quieto y no inventa fecha sin avance ni total', () => {
    const r = calcularRitmo(libro, [], '2027-01-17');
    expect(r).toMatchObject({ dias_sin_leer: 7, alerta: true, fecha_estimada: null, paginas_dia: 0 });
    expect(calcularRitmo({ ...libro, paginas_total: null }, [{ ronda: 1, desde: 0, hasta: 70 }], '2027-01-11').fecha_estimada).toBeNull();
  });
  it('una corrección hacia atrás no infla el ritmo', () => {
    const r = calcularRitmo(libro, [{ ronda: 1, desde: 50, hasta: 120 }, { ronda: 1, desde: 120, hasta: 100 }], '2027-01-11');
    expect(r.paginas_dia).toBe(5);
  });
});

describe('Kindle', () => {
  it('lee el cuaderno exportado de la app (HTML mal cerrado, en español)', () => {
    const html = `<html><body><div class="bodyContainer">
<div class="notebookFor">Cuaderno de</div><div class='bookTitle'>Libro de Prueba: Un subtítulo
</div><div class='authors'>Autora Sintética
</div><div class='sectionHeading'>Capítulo 1</div>
<div class='noteHeading'>Subrayado (<span class='highlight_yellow'>amarillo</span>) - Página 23 · Posición 345
</div><div class='noteText'>Primera frase subrayada &amp; con entidad.
</h3>
<div class='noteHeading'>Nota - Posición 346
</div><div class='noteText'>Mi comentario.
</div><div class='noteHeading'>Marcador - Posición 400</div><div class='noteText'></div>
</div></body></html>`;
    const s = leerCuadernoKindle(html);
    expect(s).toEqual([
      { libro: 'Libro de Prueba: Un subtítulo', autor: 'Autora Sintética', tipo: 'cita', texto: 'Primera frase subrayada & con entidad.', pagina: 'p. 23' },
      { libro: 'Libro de Prueba: Un subtítulo', autor: 'Autora Sintética', tipo: 'nota', texto: 'Mi comentario.', pagina: 'Pos. 346' },
    ]);
    expect(leerKindle(html)).toHaveLength(2);
  });
  it('lee My Clippings.txt con varios libros, en español e inglés, y salta marcadores', () => {
    const txt = `\uFEFFLibro de Prueba (Autora Sintética)
- Tu subrayado en la página 12 | posición 180-182 | Añadido el lunes, 3 de enero de 2027 10:00:00

Una idea subrayada.
==========
Libro de Prueba (Autora Sintética)
- Tu nota en la posición 183 | Añadido el lunes, 3 de enero de 2027 10:01:00

Nota propia.
==========
Otro libro (Autor Dos)
- Your Highlight on Location 50-51 | Added on Monday, January 3, 2027

An English highlight.
==========
Otro libro (Autor Dos)
- Tu marcador en la posición 60 | Añadido el lunes

==========
`;
    const s = leerClippings(txt);
    expect(s.map((x) => [x.libro, x.tipo, x.pagina])).toEqual([
      ['Libro de Prueba', 'cita', 'p. 12'],
      ['Libro de Prueba', 'nota', 'Pos. 183'],
      ['Otro libro', 'cita', 'Pos. 50'],
    ]);
    expect(librosDe(s)).toEqual([
      { libro: 'Libro de Prueba', autor: 'Autora Sintética', n: 2 },
      { libro: 'Otro libro', autor: 'Autor Dos', n: 1 },
    ]);
  });
  it('reconoce el mismo libro aunque Kindle agregue el subtítulo', () => {
    expect(mismoLibro('Libro de Prueba: Un subtítulo', 'Libro de prueba')).toBe(true);
    expect(mismoLibro('Otro libro', 'Libro de prueba')).toBe(false);
    expect(ubicacionKindle('Highlight (yellow) - Page xii · Location 20')).toBe('p. xii');
  });
});
