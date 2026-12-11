// ARC: intérprete de lo que escribes (fechas, horas, avisos previos, etiquetas y atajo rápido).
// Funciones puras, sin red ni base de datos. Todo en hora de Lima (UTC−5, sin horario de verano).
// Las etiquetas se entienden sin importar mayúsculas, minúsculas ni tildes.

export const LIMA_MS = -5 * 3_600_000;
const MIN = 60_000;
const DIA = 86_400_000;

export const TEMAS = {
  personal: { icono: '💎', nombre: 'Personal', color: '#7FC8A9', etiqueta: '#Personal' },
  estudios: { icono: '📘', nombre: 'Estudios', color: '#8FB4F0', etiqueta: '#Estudios' },
  corpcaene: { icono: '🏛️', nombre: 'Corporación CAENE S.A.C.', color: '#D9A37A', etiqueta: '#CorpCAENE' },
  caeneeducacion: { icono: '🎓', nombre: 'CAENE Educación Ejecutiva', color: '#B9A2F0', etiqueta: '#CaeneEducacion' },
  ele: { icono: '🤝', nombre: 'Encuentro de Líderes Empresariales', color: '#E3C98A', etiqueta: '#ELE' },
} as const;
export type Tema = keyof typeof TEMAS;
export const TEMAS_TRABAJO: Tema[] = ['corpcaene', 'caeneeducacion', 'ele'];
export const esTema = (t: unknown): t is Tema => typeof t === 'string' && t in TEMAS;

/** Prioridad al estilo Focus To-Do: 0 sin prioridad, 1 baja, 2 media, 3 alta. */
export type Prioridad = 0 | 1 | 2 | 3;
export const PRIORIDADES: Record<Exclude<Prioridad, 0>, { nombre: string; icono: string; atajo: string }> = {
  3: { nombre: 'Prioridad alta', icono: '🔴', atajo: '!alta' },
  2: { nombre: 'Prioridad media', icono: '🟡', atajo: '!media' },
  1: { nombre: 'Prioridad baja', icono: '🟢', atajo: '!baja' },
};
export const esPrioridad = (p: unknown): p is Prioridad => p === 0 || p === 1 || p === 2 || p === 3;
const ATAJO_PRIORIDAD: Record<string, Prioridad> = { alta: 3, media: 2, baja: 1 };

export interface Fecha {
  y: number;
  m: number; // 1-12
  d: number;
}
export interface Hora {
  h: number;
  min: number;
}

/** Minúsculas y sin tildes: «Mañana» → «manana». */
export const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

/** Etiqueta (#CorpCAENE, #corpcaene, #CORPCAENE…) → tema; «trabajo» si falta elegir la empresa. */
export function etiquetaATema(etiqueta: string): Tema | 'trabajo' | null {
  const n = normalizar(etiqueta).replace(/^#/, '');
  if (n === 'trabajo') return 'trabajo';
  return esTema(n) ? n : null;
}

/** Fecha de hoy en Lima. */
export function hoyLima(ahora: number): Fecha {
  const l = new Date(ahora + LIMA_MS);
  return { y: l.getUTCFullYear(), m: l.getUTCMonth() + 1, d: l.getUTCDate() };
}
export function sumarDias(f: Fecha, dias: number): Fecha {
  const t = new Date(Date.UTC(f.y, f.m - 1, f.d + dias));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}
const valida = (f: Fecha) => {
  const t = new Date(Date.UTC(f.y, f.m - 1, f.d));
  return t.getUTCFullYear() === f.y && t.getUTCMonth() === f.m - 1 && t.getUTCDate() === f.d;
};
const comparar = (a: Fecha, b: Fecha) => Date.UTC(a.y, a.m - 1, a.d) - Date.UTC(b.y, b.m - 1, b.d);

const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

/** «hoy», «mañana», «pasado mañana», «lunes», «20/12», «20-12-2027». null si no se entiende o es inválida. */
export function parseFecha(texto: string, ahora: number): Fecha | null {
  const t = normalizar(texto);
  const hoy = hoyLima(ahora);
  if (t === 'hoy') return hoy;
  if (t === 'manana') return sumarDias(hoy, 1);
  if (t === 'pasado manana' || t === 'pasado') return sumarDias(hoy, 2);
  const dia = DIAS_SEMANA.indexOf(t.replace(/^el /, ''));
  if (dia >= 0) {
    const actual = new Date(Date.UTC(hoy.y, hoy.m - 1, hoy.d)).getUTCDay();
    return sumarDias(hoy, ((dia - actual + 7) % 7) || 7);
  }
  const m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(t);
  if (!m) return null;
  const d = Number(m[1]);
  const mes = Number(m[2]);
  let y = m[3] ? Number(m[3]) : hoy.y;
  if (m[3] && m[3].length === 2) y += 2000;
  let f = { y, m: mes, d };
  if (!valida(f)) return null;
  // Sin año y ya pasó este año: es el próximo.
  if (!m[3] && comparar(f, hoy) < 0) f = { y: y + 1, m: mes, d };
  return valida(f) ? f : null;
}

/** «16:45», «4:45 pm», «4pm», «9», «9h», «09.30», «9 am». null si no se entiende. */
export function parseHora(texto: string): Hora | null {
  const t = normalizar(texto).replace(/\s+/g, ' ').replace(/\b([ap])\.? ?m\.?/, '$1m');
  const m = /^(\d{1,2})(?:[:.](\d{2}))? ?(am|pm|h|hrs|horas)?$/.exec(t);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (m[3] === 'pm' && h < 12) h += 12;
  if (m[3] === 'am' && h === 12) h = 0;
  if ((m[3] === 'am' || m[3] === 'pm') && (Number(m[1]) < 1 || Number(m[1]) > 12)) return null;
  if (h > 23 || min > 59) return null;
  return { h, min };
}

/** «45 min», «2 h», «3 días», «1 día y 15 min», «1d 15m». Hasta 3 avisos de hasta 30 días. Minutos, de mayor a menor. */
export function parsePrevios(texto: string): number[] | null {
  const t = normalizar(texto);
  const re = /(\d+)\s*(minutos?|mins?|m|horas?|hrs?|h|dias?|d|semanas?|sem)\b/g;
  const valores: number[] = [];
  let m: RegExpExecArray | null;
  let usado = '';
  while ((m = re.exec(t))) {
    const n = Number(m[1]);
    const u = m[2];
    const factor = u.startsWith('sem') ? 7 * 1440 : u.startsWith('d') ? 1440 : u.startsWith('h') ? 60 : 1;
    valores.push(n * factor);
    usado += m[0];
  }
  // Todo lo escrito debe ser cantidades, separadores o la palabra «antes».
  const resto = t.replace(re, '').replace(/\b(y|antes|,|e)\b/g, '').replace(/[,\s]/g, '');
  if (!valores.length || resto) return null;
  const unicos = [...new Set(valores)].filter((v) => v > 0 && v <= 30 * 1440);
  if (!unicos.length || unicos.length !== valores.length || unicos.length > 3) return null;
  return unicos.sort((a, b) => b - a);
}

/** «1 día y 15 min antes». */
export function textoPrevios(previos: number[]): string {
  if (!previos.length) return 'solo a la hora';
  const uno = (m: number) =>
    m % 1440 === 0 ? `${m / 1440} ${m === 1440 ? 'día' : 'días'}` : m % 60 === 0 ? `${m / 60} h` : m > 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
  const partes = previos.map(uno);
  return `${partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}` : partes[0]} antes`;
}

/** Fecha y hora de Lima → instante UTC. */
export const limaAMs = (f: Fecha, h: Hora) => Date.UTC(f.y, f.m - 1, f.d, h.h, h.min) - LIMA_MS;

export interface Linea {
  titulo: string;
  tema?: Tema;
  trabajo?: boolean;
  fecha?: Fecha;
  hora?: Hora;
  observacion?: string;
  prioridad?: Prioridad;
}

/**
 * Atajo rápido: «20/12 16:45 Factura auspiciador X #CorpCAENE | preguntar por la orden».
 * La fecha (dd/mm) y la hora (hh:mm, 4 pm) pueden ir en cualquier lugar; hoy, mañana o un día de la semana, al inicio.
 * Lo que va después de « | » son observaciones.
 */
export function parseLinea(texto: string, ahora: number): Linea {
  let [principal, ...obs] = texto.split(/\s+\|\s+|\s*\|\s*$/);
  const linea: Linea = { titulo: '' };
  if (obs.length && obs.join(' | ').trim()) linea.observacion = obs.join(' | ').trim();

  // Etiquetas
  principal = principal.replace(/#([\p{L}\p{N}]+)/gu, (todo) => {
    const t = etiquetaATema(todo);
    if (t === 'trabajo') linea.trabajo = true;
    else if (t) linea.tema = t;
    else return todo; // una etiqueta desconocida queda en el título
    return ' ';
  });
  if (linea.tema) delete linea.trabajo;

  // Prioridad: !alta, !media, !baja (sin importar mayúsculas ni tildes)
  principal = principal.replace(/(^|\s)!([\p{L}]+)(?=\s|$)/u, (todo, pre, p) => {
    const n = ATAJO_PRIORIDAD[normalizar(p)];
    if (!n) return todo;
    linea.prioridad = n;
    return pre;
  });

  // Día escrito al inicio
  const inicio = /^\s*(pasado mañana|pasado manana|hoy|mañana|manana|el\s+\S+|lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo)\b/i.exec(principal);
  if (inicio) {
    const f = parseFecha(inicio[1], ahora);
    if (f) {
      linea.fecha = f;
      principal = principal.slice(inicio[0].length);
    }
  }
  // Fecha dd/mm en cualquier lugar
  if (!linea.fecha) {
    principal = principal.replace(/(^|\s)(\d{1,2}[/-]\d{1,2}(?:[/-](?:\d{4}|\d{2}))?)(?=\s|$)/, (todo, pre, f) => {
      const fecha = parseFecha(f, ahora);
      if (!fecha) return todo;
      linea.fecha = fecha;
      return pre;
    });
  }
  // Hora: 16:45, 4:45 pm, 4 pm, 4pm
  // «a las 9:00», «a la 1 pm», «las 16:45»: la preposición se va con la hora.
  principal = principal.replace(/(^|\s)(?:a\s+las?\s+|las\s+)?(\d{1,2}[:.]\d{2}(?:\s?[ap]\.?\s?m\.?)?|\d{1,2}\s?[ap]\.?\s?m\.?)(?=\s|$)/i, (todo, pre, h) => {
    const hora = parseHora(h);
    if (!hora) return todo;
    linea.hora = hora;
    return pre;
  });
  linea.titulo = principal.replace(/\s+/g, ' ').trim().replace(/^[-–:,]\s*/, '');
  return linea;
}

/** Instantes (ms) de las entregas de una ocurrencia: avisos previos y la hora del evento, en orden. */
export function horarios(evento: number, previos: number[]): number[] {
  return [...new Set([...previos.map((p) => evento - p * MIN), evento])].sort((a, b) => a - b);
}

/** Etiqueta de cuánto falta: «15 min», «1 h», «2 h 30 min», «1 día». */
export function falta(desde: number, hasta: number): string {
  const m = Math.max(0, Math.round((hasta - desde) / MIN));
  if (m >= 1440 && m % 1440 === 0) return `${m / 1440} ${m === 1440 ? 'día' : 'días'}`;
  if (m >= 1440) return `${Math.round(m / 1440)} días`;
  if (m >= 60) return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
  return `${m} min`;
}

export const DIA_MS = DIA;
