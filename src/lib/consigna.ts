// Consigna de un ejercicio del laboratorio: el texto de la clase que va desde el título de la sección
// hasta la línea «**Grabar:** …» o «**Practicar:** …» que abre el laboratorio. Así el laboratorio explica
// en qué consiste y qué hay que hacer con las mismas palabras de la clase, sin copiarlas en el código.

/** La línea base de SEA-001 es un ejercicio común a todas las clases; el resto se guarda con su nombre. */
export const ejercicioDe = (nombre: string) => (/^l[ií]nea base$/i.test(nombre.trim()) ? 'linea_base' : nombre.trim());

export interface Consigna {
  titulo: string;
  /** «Práctica guiada · 7 minutos», «5 minutos»… si la clase lo indica. */
  duracion: string | null;
  /** Bloques del texto: párrafo, lista numerada, lista, cita o tabla (filas de celdas). */
  bloques: (
    | { tipo: 'parrafo'; texto: string }
    | { tipo: 'cita'; texto: string }
    | { tipo: 'numerada'; items: string[] }
    | { tipo: 'lista'; items: string[] }
    | { tipo: 'tabla'; filas: string[][] }
  )[];
}

export function consignaDe(markdown: string, marcador: 'Grabar' | 'Practicar', ejercicio: string): Consigna | null {
  const lineas = markdown.replace(/\r\n?/g, '\n').split('\n');
  const patron = new RegExp(`^\\*\\*${marcador}:\\*\\*\\s*(.{2,120})$`);
  const fin = lineas.findIndex((l) => {
    const m = patron.exec(l.trim());
    return m !== null && ejercicioDe(m[1]) === ejercicio;
  });
  if (fin < 0) return null;
  let inicio = fin - 1;
  while (inicio >= 0 && !/^#{1,4}\s/.test(lineas[inicio])) inicio--;
  if (inicio < 0) return null;
  let titulo = lineas[inicio].replace(/^#{1,4}\s+/, '').trim();
  let duracion: string | null = null;
  const enTitulo = /\s+[—–-]\s+(\d+\s*minutos?)$/i.exec(titulo);
  if (enTitulo) ((duracion = enTitulo[1]), (titulo = titulo.slice(0, enTitulo.index).trim()));
  const cuerpo = lineas.slice(inicio + 1, fin);
  const bloques: Consigna['bloques'] = [];
  let i = 0;
  while (i < cuerpo.length) {
    const l = cuerpo[i].trim();
    if (!l || /^-{3,}$/.test(l)) {
      i++;
      continue;
    }
    const franja = /^\*\*([^*]*\d+\s*minutos?[^*]*)\*\*$/i.exec(l);
    if (franja && !duracion && !bloques.length) {
      duracion = franja[1];
      i++;
      continue;
    }
    if (/^\d+\.\s/.test(l)) {
      const items: string[] = [];
      while (i < cuerpo.length && /^\d+\.\s/.test(cuerpo[i].trim())) items.push(cuerpo[i++].trim().replace(/^\d+\.\s+/, ''));
      bloques.push({ tipo: 'numerada', items });
    } else if (/^[-*]\s/.test(l)) {
      const items: string[] = [];
      while (i < cuerpo.length && /^[-*]\s/.test(cuerpo[i].trim())) items.push(cuerpo[i++].trim().replace(/^[-*]\s+(\[[ x]\]\s+)?/i, ''));
      bloques.push({ tipo: 'lista', items });
    } else if (l.startsWith('>')) {
      const partes: string[] = [];
      while (i < cuerpo.length && cuerpo[i].trim().startsWith('>')) partes.push(cuerpo[i++].trim().replace(/^>\s?/, ''));
      bloques.push({ tipo: 'cita', texto: partes.join(' ').trim() });
    } else if (l.startsWith('|')) {
      const filas: string[][] = [];
      while (i < cuerpo.length && cuerpo[i].trim().startsWith('|')) {
        const celdas = cuerpo[i++].trim().split('|').slice(1, -1).map((c) => c.trim());
        if (!celdas.every((c) => /^:?-+:?$/.test(c))) filas.push(celdas);
      }
      bloques.push({ tipo: 'tabla', filas });
    } else {
      const partes: string[] = [];
      while (i < cuerpo.length && cuerpo[i].trim() && !/^(\d+\.\s|[-*]\s|>|\|)/.test(cuerpo[i].trim())) partes.push(cuerpo[i++].trim());
      if (!partes.length) partes.push(cuerpo[i++].trim()); // nunca se queda en la misma línea
      bloques.push({ tipo: 'parrafo', texto: partes.join(' ') });
    }
  }
  return bloques.length ? { titulo, duracion, bloques } : null;
}
