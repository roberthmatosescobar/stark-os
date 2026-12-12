/**
 * Fichas de cada cifra del laboratorio de voz (0.16.1): qué es, tu dato, valores publicados para comparar
 * y qué practicar. Solo cifras de estudios publicados; cuando no existe una referencia válida, se dice.
 * Verificado el 11 de diciembre de 2026.
 */
import { velocidad } from './voz-analisis';

export interface DatosFicha {
  duracion_ms: number;
  habla_ms: number;
  pausas: number;
  pausas_largas: number;
  pausa_media_ms: number | null;
  volumen_db: number | null;
  palabras: number | null;
  muletillas: Record<string, number> | null;
  ejercicio: string;
}

export interface Referencia {
  contexto: string;
  valor: string;
  fuente: string;
  url: string;
}

export interface Ficha {
  titulo: string;
  queEs: string;
  tuDato: string[];
  lectura?: string;
  referencias: Referencia[];
  sinReferencia?: string;
  practica: string[];
  cuidado?: string;
}

const SCHWAB = { fuente: 'Schwab (2015), Revista de Filología y Lingüística de la U. de Costa Rica, tabla de estudios', url: 'https://www.redalyc.org/pdf/332/33267121002.pdf' };
const BORTFELD = { fuente: 'Bortfeld y col. (2001), Language and Speech; citado en un estudio sobre pausas llenas (PubMed Central)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9014665' };
const FOX_TREE = { fuente: 'Fox Tree (1995); citado en un estudio sobre disfluencias (PubMed Central)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3097182' };
const GUYER = { fuente: 'Guyer y col. (2025), Journal of Nonverbal Behavior', url: 'https://link.springer.com/article/10.1007/s10919-024-00477-6' };

const n1 = (n: number) => n.toFixed(1).replace('.', ',');
const s1 = (ms: number) => `${n1(ms / 1000)} s`;
const minutos = (d: DatosFicha) => d.duracion_ms / 60_000;
const totalMuletillas = (m: Record<string, number> | null) => (m ? Object.values(m).reduce((a, n) => a + n, 0) : null);

/** Ubica tu dato frente a un rango publicado, sin calificarlo. */
function ubicar(valor: number, min: number, max: number, unidad: string, rango: string) {
  if (valor < min) return `Tu dato (${valor} ${unidad}) está por debajo del rango de ${rango} (${min} a ${max} ${unidad}).`;
  if (valor > max) return `Tu dato (${valor} ${unidad}) está por encima del rango de ${rango} (${min} a ${max} ${unidad}).`;
  return `Tu dato (${valor} ${unidad}) está dentro del rango de ${rango} (${min} a ${max} ${unidad}).`;
}

export const OBJETIVO_MS: Record<string, number> = { linea_base: 120_000 };

export function ficha(etiqueta: string, d: DatosFicha): Ficha | null {
  const v = velocidad(d.palabras, d);
  switch (etiqueta) {
    case 'Duración': {
      const objetivo = OBJETIVO_MS[d.ejercicio];
      return {
        titulo: 'Duración',
        queEs: 'El tiempo desde la primera hasta la última palabra, sin contar el silencio del comienzo ni el del final.',
        tuDato: [
          `${s1(d.duracion_ms)} de voz.`,
          ...(objetivo ? [`Objetivo del ejercicio: ${objetivo / 60_000} minutos (SEA-001). Diferencia: ${d.duracion_ms >= objetivo ? '+' : '−'}${s1(Math.abs(d.duracion_ms - objetivo))}.`] : []),
        ],
        referencias: [],
        sinReferencia: 'No hay una duración «correcta» en general: depende del ejercicio. Lo importante es cumplir el tiempo pedido para que la comparación con tu línea base sea justa.',
        practica: ['Repite tu línea base con el mismo tiempo cada vez.', 'Si te sobra tiempo, cierra con una propuesta en lugar de alargar el contexto.'],
      };
    }
    case 'Tiempo hablando': {
      const pct = Math.round((d.habla_ms / d.duracion_ms) * 100);
      return {
        titulo: 'Tiempo hablando',
        queEs: 'El porcentaje de la duración en que hay voz; el resto son pausas de 0,25 s o más. Los fonetistas lo obtienen dividiendo la velocidad de elocución (con pausas) entre la de articulación (sin pausas).',
        tuDato: [`${pct} % hablando y ${100 - pct} % en pausas.`],
        lectura: ubicar(pct, 70, 87, '%', 'los estudios de habla espontánea en español'),
        referencias: [
          { contexto: 'Narración espontánea, México (De Johnson y col., 1979)', valor: '70 %', ...SCHWAB },
          { contexto: 'Entrevista a especialistas, México (Madrid, 2008)', valor: '87 %', ...SCHWAB },
          { contexto: 'Lectura en voz alta, Costa Rica (Schwab, 2015)', valor: '82 %', ...SCHWAB },
          { contexto: 'Lectura en voz alta, España (Schwab, 2015)', valor: '85 %', ...SCHWAB },
        ],
        cuidado:
          'Estos porcentajes salen de dividir las velocidades publicadas (sílabas por segundo con y sin pausas). Cada estudio usó su propio umbral de pausa, distinto del de 0,25 s de la app: úsalos como orientación, y tu línea base como comparación principal.',
        practica: ['Un porcentaje muy alto puede indicar que hablas de corrido, sin dejar respirar las ideas.', 'Un porcentaje bajo puede indicar muchas pausas de búsqueda: escucha dónde caen.'],
      };
    }
    case 'Pausas':
    case 'Pausas largas':
    case 'Pausa media': {
      const porMin = d.pausas / minutos(d);
      return {
        titulo: 'Pausas',
        queEs: 'Silencios de 0,25 s o más entre dos tramos de voz. Las largas duran 1 s o más.',
        tuDato: [
          `${d.pausas} pausas en ${s1(d.duracion_ms)}: ${n1(porMin)} por minuto.`,
          `${d.pausas_largas} de 1 s o más.`,
          d.pausa_media_ms !== null ? `Duración media: ${s1(d.pausa_media_ms)}.` : 'No hubo pausas.',
        ],
        referencias: [
          { contexto: 'Pausa media en lectura en voz alta, Costa Rica', valor: '0,48 s', ...SCHWAB, fuente: 'Schwab (2015)' },
          { contexto: 'Pausa media en lectura en voz alta, España', valor: '0,39 s', ...SCHWAB, fuente: 'Schwab (2015)' },
        ],
        cuidado:
          'Las referencias son de lectura, donde el texto ya está escrito; al improvisar se piensa mientras se habla. No encontré cifras publicadas de pausas por minuto en habla espontánea en español con un umbral comparable, por eso no te doy una.',
        practica: [
          'Toca las pausas largas de la lista para escuchar qué pasó justo antes.',
          'Pausa útil: antes de una cifra o de tu propuesta. Pausa de búsqueda: a mitad de una frase.',
          'En SEA-004 viste las pausas de estructura y de énfasis de 1 a 2 segundos.',
        ],
      };
    }
    case 'Volumen al hablar':
      return {
        titulo: 'Volumen al hablar',
        queEs: 'El nivel medio de tu voz en la grabación, en dBFS: 0 dB es lo máximo que el micrófono puede registrar y los valores más negativos son más bajos.',
        tuDato: d.volumen_db !== null ? [`${n1(d.volumen_db)} dBFS.`] : ['Sin dato.'],
        referencias: [],
        sinReferencia:
          'No existe un valor «correcto» en dBFS: depende del micrófono, de la distancia, de la funda y del procesamiento del iPhone, y no se puede convertir a decibeles de sonido real sin calibrar el micrófono. Por eso esta cifra sirve solo para compararte contigo, grabando con el mismo teléfono y a la misma distancia (unos 30 cm).',
        practica: ['Una diferencia de 6 dB equivale al doble de amplitud de la señal.', 'Si tu volumen baja hacia el final, revisa la respiración (SEA-002) y la proyección (SEA-003).'],
      };
    case 'Velocidad':
    case 'Sin contar pausas':
      if (!v) return { titulo: 'Velocidad', queEs: 'Palabras por minuto.', tuDato: ['Sin transcripción no hay velocidad.'], referencias: [], practica: [] };
      return {
        titulo: 'Velocidad',
        queEs:
          'Palabras transcritas por minuto. «Velocidad» incluye las pausas (velocidad de elocución); «sin contar pausas» solo el tiempo con voz (velocidad de articulación).',
        tuDato: [`${v.total} palabras por minuto con pausas.`, ...(v.articulacion ? [`${v.articulacion} palabras por minuto sin pausas.`] : [])],
        lectura: ubicar(v.total, 150, 174, 'pal/min', 'los estudios de habla espontánea y entrevistas en español'),
        referencias: [
          { contexto: 'Narración espontánea, México (De Johnson y col., 1979)', valor: '150 pal/min · 212 sin pausas', ...SCHWAB },
          { contexto: 'Entrevista, España (García-Amaya, 2009)', valor: '166,5 pal/min', ...SCHWAB },
          { contexto: 'Entrevista a especialistas, México (Madrid, 2008)', valor: '173,5 pal/min · 180 sin pausas', ...SCHWAB },
          { contexto: 'Lectura, Costa Rica y España (Schwab, 2015)', valor: '153 y 168 pal/min · 188 y 198 sin pausas', ...SCHWAB },
          { contexto: 'Presentadores de noticias en TV, España (Rodero, 2012)', valor: '207 pal/min', ...SCHWAB },
          { contexto: 'Velocidad y persuasión: 6 estudios, 3.958 participantes', valor: 'relación curva, sin cifra ideal', ...GUYER },
        ],
        cuidado: 'No hay una velocidad ideal. Hablar más rápido aumenta la confianza percibida solo hasta un punto; después la ganancia se aplana o se revierte (Guyer y col., 2025). Lo que entrena SEA-004 es variar: más lento en cifras, propuesta y cierre.',
        practica: ['Escucha si desaceleraste en tus cifras y en tu propuesta.', 'Compara con tu línea base: lo útil es el cambio que tú decidiste.'],
      };
    case 'Muletillas': {
      const total = totalMuletillas(d.muletillas);
      const por100 = total !== null && d.palabras ? (total / d.palabras) * 100 : null;
      return {
        titulo: 'Muletillas',
        queEs: 'Palabras de relleno que Whisper escribió y que la app reconoce con reglas para no contar de más (por ejemplo, «este» cuenta en «este, …» pero no en «este proyecto»).',
        tuDato:
          total === null
            ? ['Sin transcripción no hay conteo.']
            : [
                `${total} en ${d.palabras} palabras${por100 !== null ? `: ${n1(por100)} por cada 100 palabras` : ''}.`,
                `${n1(total / minutos(d))} por minuto.`,
              ],
        referencias: [
          { contexto: 'Pausas llenas («uh», «um») en conversación espontánea en inglés', valor: '2 a 6 por cada 100 palabras', ...BORTFELD },
          { contexto: 'Todas las disfluencias en habla espontánea (promedio de estudios)', valor: 'unas 6 por cada 100 palabras', ...FOX_TREE },
        ],
        cuidado:
          'Tu cifra es un mínimo: Whisper suele omitir los «eh» y «mmm», que son justamente las pausas llenas de la referencia. Además, las referencias son del inglés. Para contarlas todas, usa la revisión con Gemini.',
        practica: ['Mira en la transcripción dónde aparece cada una: suelen agruparse al inicio de las ideas.', 'Reemplázalas por un silencio de un segundo (SEA-004).'],
      };
    }
    default:
      return null;
  }
}

