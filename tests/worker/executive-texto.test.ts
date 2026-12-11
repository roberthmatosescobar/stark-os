// Pruebas puras del Aula: secciones, diagramas, intérprete del simulador y análisis del importador.
import { describe, expect, it } from 'vitest';
import { claveDe, seccionar } from '../../src/lib/executive';
import { analizarFlujo, evaluar } from '../../src/components/ClaseMarkdown';
import { analizarClase } from '../../worker/executive';

describe('Aula de la Executive Academy', () => {
  it('divide por títulos de primer nivel sin perder líneas ni romper bloques de código', () => {
    const md = 'intro\n\n# UNIDAD 1. Uno\n**Minutos 0–25 · Founder Mindset**\n\ntexto\n\n```mermaid\n# no es título\n```\n\n---\n\n# UNIDAD 2. Dos\nmás';
    const s = seccionar(md);
    expect(s.map((x) => x.titulo)).toEqual(['Presentación', 'UNIDAD 1. Uno', 'UNIDAD 2. Dos']);
    expect(s[1].franja).toBe('Minutos 0–25 · Founder Mindset');
    expect(s[1].markdown).toContain('# no es título');
    expect(s[1].markdown.endsWith('```')).toBe(true);
  });

  it('lee diagramas Mermaid simples: nodos, etiquetas y tipos de relación', () => {
    const f = analizarFlujo('flowchart LR\n D[Evidencia] --> T[Tesis]\n R[Respaldo] --> G[Garantía]\n X[Refutación] -.-> T\n F[Fundador] --- T');
    expect(f.nodos.map((n) => n.etiqueta)).toEqual(['Evidencia', 'Tesis', 'Respaldo', 'Garantía', 'Refutación', 'Fundador']);
    expect(f.aristas.map((a) => a.tipo)).toEqual(['flecha', 'flecha', 'punteada', 'linea']);
  });

  it('el simulador solo evalúa aritmética con variables conocidas', () => {
    expect(evaluar('sales - cost', { sales: 200000, cost: 130000 })).toBe(70000);
    expect(evaluar('project - 240000 - 40000', { project: 300000 })).toBe(20000);
    expect(evaluar('(a + b) * 2 / 4', { a: 1, b: 3 })).toBe(2);
    expect(() => evaluar('alert(1)', {})).toThrow();
    expect(() => evaluar('x; fetch()', { x: 1 })).toThrow();
    expect(() => evaluar('y', {})).toThrow('Variable desconocida');
  });

  it('las claves de las casillas son estables', () => {
    expect(claveDe('UNIDAD 3|Apoya ambos pies')).toBe(claveDe('UNIDAD 3|Apoya ambos pies'));
    expect(claveDe('a')).not.toBe(claveDe('b'));
  });

  it('el importador exige el encabezado, coherencia de código y versión, y avisa si la agenda no suma 180', () => {
    expect(analizarClase('hola')).toMatch(/primera línea/);
    expect(analizarClase('# STARK Executive Academy — SEA-002 v1.0\n\n- Código: SEA-003.')).toMatch(/no coincide/);
    const v = analizarClase('# STARK Executive Academy — SEA-002 v1.0\n\n## Agenda académica\n\n| Unidad | Minutos |\n|---|---:|\n| A | 100 |\n| B | 70 |\n| Total | 170 |\n\n# UNIDAD 1. A\n\n# UNIDAD 2. B\n');
    expect(typeof v).toBe('object');
    if (typeof v === 'object') {
      expect(v.semana).toBe(1);
      expect(v.agenda).toHaveLength(2);
      expect(v.advertencias).toContain('La agenda suma 170 min; el estándar de la academia es 180.');
    }
  });
});
