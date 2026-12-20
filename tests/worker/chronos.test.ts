// Chronos · reglas puras: avance, páginas leídas, búsqueda, duplicados, paquetes y migración v1.5 (datos sintéticos).
import { describe, expect, it } from 'vitest';
import {
  clavesDuplicado, coincideBusqueda, estadoPorPagina, limpiarIsbn, normalizar, paginasAvanzadas, paginasLeidas, porcentaje, validarPagina, validarTotal,
} from '../../worker/chronos-calculo';
import { convertirV15, idDesdeV15, leerEstadoV15, validarPaquete } from '../../worker/chronos-paquete';

export function paqueteMinimo(extra: Record<string, unknown> = {}) {
  return { formato: 'stark-chronos-libro/1', id: 'CH-PRUEBA', version: '1.0', libro: { titulo: 'Libro de prueba', autor: 'Autora de Prueba', paginas: 200 }, ...extra };
}
export function estadoV15() {
  return {
    schemaVersion: '1.5',
    personal: { profile: { name: 'Prueba' }, positions: [{ id: 'P1', text: 'posición' }] },
    experience: { lastBook: 'BOOK-UNO' },
    organizations: [],
    core: {
      books: [
        { id: 'BOOK-UNO', title: 'Libro Uno', author: 'Autor Uno', thesis: 'Tesis uno.', scan: ['Idea rápida 1', 'Idea rápida 2', 'Idea rápida 3'], risk: 'Riesgo.', bibliography: { pdfPages: 120, isbn: '978-0-00-000000-2', edition: 'Primera' }, cover: { imageUrl: 'data:image/jpeg;base64,/9j/AAAA' }, extra: 'campo desconocido' },
        { id: 'BOOK-DOS', title: 'Libro Dos', author: 'Autor Dos', cover: {} },
      ],
      knowledge: [
        { id: 'K1', bookId: 'BOOK-UNO', title: 'Concepto 1', materiality: 'core', definition: 'Define 1', mechanism: 'Mecanismo', review: { nextReview: '2026-12-01', streak: 2 } },
        { id: 'K2', bookId: 'BOOK-UNO', title: 'Concepto 2', materiality: 'lever', definition: 'Define 2' },
        { id: 'K3', bookId: 'BOOK-DOS', title: 'Concepto 3', materiality: 'support', definition: 'Define 3' },
        { id: 'K9', bookId: 'BOOK-NADA', title: 'Huérfano', materiality: 'core', definition: 'x' },
      ],
      relations: [
        { from: 'K1', to: 'K3', type: 'complements', label: 'Se apoyan.' },
        { from: 'K1', to: 'K404', type: 'tension', label: 'Rota.' },
      ],
      evidence: [{ knowledgeId: 'K1', claim: 'Afirmación', locator: { chapter: '2', section: 'S' }, verificationStatus: 'audited' }],
    },
  };
}

describe('Avance de lectura', () => {
  it('porcentaje con piso y sin total no hay porcentaje', () => {
    expect(porcentaje(84, 200)).toBe(42);
    expect(porcentaje(100, 200)).toBe(50);
    expect(porcentaje(200, 200)).toBe(100);
    expect(porcentaje(1, 3)).toBe(33);
    expect(porcentaje(50, null)).toBeNull();
  });
  it('rechaza páginas negativas, mayores que el total y decimales', () => {
    expect(validarPagina(-1, 200)).toBeNull();
    expect(validarPagina(201, 200)).toBeNull();
    expect(validarPagina(84.5, 200)).toBeNull();
    expect(validarPagina('84', 200)).toBe(84);
    expect(validarPagina(0, 200)).toBe(0);
    expect(validarPagina(900, null)).toBe(900);
    expect(validarTotal('0')).toBe('invalido');
    expect(validarTotal('')).toBeNull();
  });
  it('estado: cero pendiente, intermedio leyendo, final terminado; pausa se respeta', () => {
    expect(estadoPorPagina(0, 200, 'pendiente')).toBe('pendiente');
    expect(estadoPorPagina(84, 200, 'pendiente')).toBe('leyendo');
    expect(estadoPorPagina(200, 200, 'leyendo')).toBe('terminado');
    expect(estadoPorPagina(50, 200, 'pausa')).toBe('pausa');
  });
  it('corregir una página no duplica páginas leídas; la relectura suma aparte', () => {
    const s = [
      { ronda: 1, desde: 0, hasta: 50 },
      { ronda: 1, desde: 50, hasta: 120 },
      { ronda: 1, desde: 120, hasta: 100 }, // corrección
      { ronda: 1, desde: 100, hasta: 130 },
    ];
    expect(paginasLeidas(s)).toBe(130);
    expect(paginasAvanzadas(s)).toBe(130);
    expect(paginasLeidas([...s, { ronda: 2, desde: 0, hasta: 40 }])).toBe(170);
  });
});

describe('Búsqueda y duplicados', () => {
  it('sin tildes ni mayúsculas, por ISBN y etiquetas', () => {
    expect(normalizar('  La VOZ en   Público ')).toBe('la voz en publico');
    const l = { titulo: 'La voz en público', autor: 'Martín Luna', isbn: '9780000000002', etiquetas: ['oratoria'] };
    expect(coincideBusqueda('publico', l)).toBe(true);
    expect(coincideBusqueda('martin voz', l)).toBe(true);
    expect(coincideBusqueda('978-0-00-000000-2', l)).toBe(true);
    expect(coincideBusqueda('ORATORIA', l)).toBe(true);
    expect(coincideBusqueda('finanzas', l)).toBe(false);
  });
  it('ISBN limpio y claves de duplicado por ISBN o título + autor + edición', () => {
    expect(limpiarIsbn('978-612-319-531-1')).toBe('9786123195311');
    expect(limpiarIsbn('123')).toBeNull();
    expect(clavesDuplicado({ titulo: 'Título', autor: 'Autor', isbn: '978-0-00-000000-2' })).toContain('i:9780000000002');
    expect(clavesDuplicado({ titulo: 'Título ', autor: 'AUTOR', edicion: null })).toEqual(clavesDuplicado({ titulo: 'titulo', autor: 'autor' }));
  });
});

describe('Paquetes', () => {
  it('acepta el mínimo y rechaza lo mal formado', () => {
    expect(typeof validarPaquete(paqueteMinimo())).toBe('object');
    expect(validarPaquete('{no es json')).toMatch(/JSON/);
    expect(validarPaquete(paqueteMinimo({ id: 'libro-uno' }))).toMatch(/CH-/);
    expect(validarPaquete(paqueteMinimo({ ideas: [{ id: 'i1', titulo: 'x', que_dice: 'y', materialidad: 'clave' }] }))).toMatch(/nucleo/);
    expect(validarPaquete(paqueteMinimo({ citas: [{ texto: 'Cita', pagina: '' }] }))).toMatch(/página/);
    expect(validarPaquete(paqueteMinimo({ citas: [{ texto: 'x'.repeat(301), pagina: '4' }] }))).toMatch(/cortas/);
    expect(validarPaquete(paqueteMinimo({ curaduria: [{ tipo: 'libro', titulo: 'x', url: 'http://inseguro' }] }))).toMatch(/https/);
    expect(validarPaquete(paqueteMinimo({ portada: 'data:image/gif;base64,AAAA' }))).toMatch(/portada/);
    expect(validarPaquete(paqueteMinimo({ veredicto: { nota: 11, criterios: [], lectura: 'ficha', porque: 'x' } }))).toMatch(/0 a 10/);
  });
});

describe('Migración desde v1.5', () => {
  it('lee respaldo, estado crudo y rechaza versiones sin migración', () => {
    expect(typeof leerEstadoV15(estadoV15())).toBe('object');
    expect(typeof leerEstadoV15({ schema: 'chronos.backup.v1', state: estadoV15() })).toBe('object');
    expect(leerEstadoV15({ ...estadoV15(), schemaVersion: '2.0' })).toMatch(/migración segura/);
    expect(leerEstadoV15({ hola: 1 })).toMatch(/versión/);
  });
  it('convierte sin inventar, cuenta huérfanos y conserva lo desconocido', () => {
    const m = convertirV15(leerEstadoV15(estadoV15()) as any);
    expect(m.conteos).toMatchObject({ libros: 2, ideas: 3, evidencias: 1, relaciones: 1, relaciones_huerfanas: 1, ideas_sin_libro: 1, portadas: 1 });
    const uno = m.paquetes.find((p) => p.id === idDesdeV15('BOOK-UNO'))!;
    expect(uno.id).toBe('CH-UNO');
    expect(uno.libro).toMatchObject({ titulo: 'Libro Uno', isbn: '9780000000002', paginas: 120 });
    expect(uno.ideas!.map((i) => i.materialidad)).toEqual(['nucleo', 'palanca']);
    expect(uno.ideas![0].evidencias![0].ubicacion).toBe('Cap. 2 · S');
    expect(uno.ideas![0].legado).toMatchObject({ review: { streak: 2 } });
    expect(uno.conexiones).toEqual([{ desde: 'K1', hacia: 'Concepto 3', hacia_libro: 'CH-DOS', relacion: 'complementa', porque: 'Se apoyan.' }]);
    expect(uno.legado).toMatchObject({ libro: { extra: 'campo desconocido' } });
    const dos = m.paquetes.find((p) => p.id === 'CH-DOS')!;
    expect(dos.libro.paginas).toBeUndefined();
    expect(dos.portada).toBeUndefined();
    for (const p of m.paquetes) expect(typeof validarPaquete(p as any)).toBe('object');
  });
});
