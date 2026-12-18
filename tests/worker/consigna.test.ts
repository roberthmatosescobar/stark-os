// La consigna de un ejercicio del laboratorio sale del propio texto de la clase.
import { describe, expect, it } from 'vitest';
import { consignaDe } from '../../src/lib/consigna';

const md = `# UNIDAD 6. Práctica

## 6.1. Otra cosa — 3 minutos

Texto ajeno.

## 6.2. Grupos respiratorios — 5 minutos

1. Copia el párrafo.
2. Marca **las pausas**.

> Un párrafo para leer en voz alta.

| Indicador | Valor |
|---|---|
| Pausas | |

**Grabar:** 6.2 Grupos respiratorios

## Caso 002 — El escéptico
**Práctica guiada · 7 minutos**

Responde en 90 segundos.
*Sin inventar datos.*

**Practicar:** Caso 002 El escéptico

## Línea base

Habla dos minutos.

**Grabar:** Línea base
`;

describe('Consigna del laboratorio', () => {
  it('toma la sección de la clase hasta el botón, con título, duración y bloques', () => {
    expect(consignaDe(md, 'Grabar', '6.2 Grupos respiratorios')).toEqual({
      titulo: '6.2. Grupos respiratorios',
      duracion: '5 minutos',
      bloques: [
        { tipo: 'numerada', items: ['Copia el párrafo.', 'Marca **las pausas**.'] },
        { tipo: 'cita', texto: 'Un párrafo para leer en voz alta.' },
        { tipo: 'tabla', filas: [['Indicador', 'Valor'], ['Pausas', '']] },
      ],
    });
  });
  it('lee la duración de la franja en negrita y no se traba con líneas que empiezan con *', () => {
    expect(consignaDe(md, 'Practicar', 'Caso 002 El escéptico')).toEqual({
      titulo: 'Caso 002 — El escéptico',
      duracion: 'Práctica guiada · 7 minutos',
      bloques: [{ tipo: 'parrafo', texto: 'Responde en 90 segundos. *Sin inventar datos.*' }],
    });
  });
  it('la línea base se busca por su clave y un ejercicio inexistente no devuelve nada', () => {
    expect(consignaDe(md, 'Grabar', 'linea_base')?.titulo).toBe('Línea base');
    expect(consignaDe(md, 'Practicar', '6.2 Grupos respiratorios')).toBeNull();
    expect(consignaDe(md, 'Grabar', 'nada')).toBeNull();
  });
});
