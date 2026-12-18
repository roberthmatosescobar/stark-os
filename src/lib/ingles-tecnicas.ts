// Técnicas de la English Academy: qué es, cómo hacerlo hoy y de dónde sale. Contenido propio, con su fuente.
// «evidencia» distingue lo que respalda la investigación de lo que es un consejo práctico.

export interface Tecnica {
  id: string;
  nombre: string;
  para: string;
  como: string[];
  error: string;
  fuente: string;
  url?: string;
  evidencia: 'investigacion' | 'practica';
}

export const TECNICAS: Tecnica[] = [
  {
    id: 'recuperacion',
    nombre: 'Recordar antes de mirar',
    para: 'Fijar vocabulario y estructuras para que salgan solas al hablar.',
    como: [
      'Lee la frase en español y di o escribe el inglés antes de ver la respuesta.',
      'Si no sale en 5 segundos, mira, cierra y vuelve a intentarlo.',
      'Haz los repasos el día que vencen: ni antes ni días después.',
    ],
    error: 'Releer la lista de palabras: da sensación de saber, pero no entrena el recuerdo.',
    fuente: 'Kim y Webb (2022), meta-análisis de práctica espaciada en segunda lengua, Language Learning.',
    evidencia: 'investigacion',
  },
  {
    id: 'bloques',
    nombre: 'Aprender en bloques (chunks)',
    para: 'Hablar con fluidez y sonar natural.',
    como: [
      'Aprende frases enteras («Nice to meet you», «Where are you from?»), no palabras sueltas.',
      'Cuando escuches algo útil, guárdalo completo con su contexto.',
      'Úsalo hoy mismo en una respuesta grabada.',
    ],
    error: 'Traducir palabra por palabra desde el español.',
    fuente: 'Wang y Christiansen (2024), Chunking in the second language, Language Teaching Research Quarterly.',
    url: 'https://files.eric.ed.gov/fulltext/EJ1457275.pdf',
    evidencia: 'investigacion',
  },
  {
    id: 'shadowing',
    nombre: 'Shadowing',
    para: 'Ritmo, entonación y que te entiendan con facilidad.',
    como: [
      'Escucha la frase una vez.',
      'Repite casi al mismo tiempo que el audio, como un eco.',
      'Tres veces por frase; la tercera, sin leer. Empieza en velocidad lenta.',
    ],
    error: 'Leer en voz alta sin escuchar: copias tu propia pronunciación, no la del modelo.',
    fuente: 'Revisión sistemática «Shadowing for pronunciation», Universidad de Oxford.',
    url: 'https://ora.ox.ac.uk/objects/uuid:3104cae1-3a6b-400a-b173-de44384238d2',
    evidencia: 'investigacion',
  },
  {
    id: 'inteligible',
    nombre: 'Que te entiendan antes que el acento',
    para: 'Priorizar lo que de verdad cambia una conversación.',
    como: [
      'Enfócate en el acento de las palabras (MEET, PRO-ject) y en las pausas entre ideas.',
      'Trabaja primero los sonidos que cambian el significado (ship / sheep, thirteen / thirty).',
      'Grábate y pregúntate: ¿alguien que no me conoce entendería todo a la primera?',
    ],
    error: 'Obsesionarte con «sonar nativo»: un acento no impide que te entiendan.',
    fuente: 'Derwing y Munro (2009), Putting accent in its place, Language Teaching.',
    evidencia: 'investigacion',
  },
  {
    id: 'fluidez',
    nombre: 'Fluidez 4-3-2',
    para: 'Hablar más rápido y con menos pausas sin perder la idea.',
    como: [
      'Cuenta lo mismo tres veces con menos tiempo cada vez.',
      'No agregues ideas nuevas: la meta es la soltura.',
      'Compara las palabras por minuto de la primera y la tercera ronda.',
    ],
    error: 'Detenerte a corregir cada palabra: en esta técnica se sigue hablando.',
    fuente: 'Nation (2007), The Four Strands (desarrollo de fluidez).',
    url: 'https://core.ac.uk/download/357330216.pdf',
    evidencia: 'investigacion',
  },
  {
    id: 'autocorreccion',
    nombre: 'Corregirte tú primero',
    para: 'Que la corrección se quede.',
    como: [
      'Cuando JARVIS marque un error, intenta arreglarlo antes de ver la solución.',
      'Graba otra vez la misma respuesta ya corregida.',
      'El error pasa a Mis errores y vuelve hasta que lo resuelves dos días distintos.',
    ],
    error: 'Leer la corrección y seguir de largo.',
    fuente: 'Lyster y Saito (2010), meta-análisis de corrección oral, Studies in Second Language Acquisition.',
    url: 'https://escholarship.mcgill.ca/downloads/6w924g64b',
    evidencia: 'investigacion',
  },
  {
    id: 'input',
    nombre: 'Inmersión que sí entiendes',
    para: 'Aprender sin estudiar: vocabulario y oído con contenido real.',
    como: [
      'Escoge material en el que entiendas casi todo: si te pierdes a cada frase, baja el nivel.',
      'Lee y escucha a la vez (audiolibro con texto, video con subtítulos en inglés).',
      'Mucho volumen fácil vale más que poco material difícil. Anota tus minutos en Práctica.',
    ],
    error: 'Ver series sin subtítulos demasiado pronto y entender 50 %: cansa y se aprende poco.',
    fuente: 'Hu y Nation (2000); Webb, Pellicer-Sánchez y Wang (2025), Reading in a Foreign Language.',
    url: 'https://nflrc.hawaii.edu/rfl/item-detail/654',
    evidencia: 'investigacion',
  },
  {
    id: 'equilibrio',
    nombre: 'Cuatro tipos de práctica en partes iguales',
    para: 'No quedarte en «entiendo pero no hablo».',
    como: [
      'Cada semana mira en Progreso cuánto tiempo diste a escuchar y leer, hablar y escribir, gramática y vocabulario, y fluidez.',
      'Si uno baja de 20 %, súmale tiempo en la inmersión o en el bloque de comunicación.',
    ],
    error: 'Dedicar casi todo a gramática y apps de vocabulario.',
    fuente: 'Nation (2007), The Four Strands.',
    url: 'https://core.ac.uk/download/357330216.pdf',
    evidencia: 'investigacion',
  },
  {
    id: 'autodialogo',
    nombre: 'Hablar contigo en inglés',
    para: 'Practicar hablar todos los días sin depender de nadie.',
    como: [
      'Describe en voz baja lo que haces: «I\'m making coffee. Then I\'m going to…».',
      'Antes de una reunión, ensaya en inglés tus dos primeras frases.',
      'Cuando no sepas cómo se dice algo, anótalo y búscalo después: así nacen tus tarjetas.',
    ],
    error: 'Esperar a «saber suficiente» para empezar a hablar.',
    fuente: 'Consejo práctico de STARK OS; complementa el output con foco en el significado (Nation, 2007).',
    evidencia: 'practica',
  },
  {
    id: 'conversar',
    nombre: 'Conversar con personas reales',
    para: 'Pasar de practicar a comunicarte.',
    como: [
      'Desde A2, busca una conversación semanal gratuita (intercambio de idiomas o clubes de conversación de tu universidad).',
      'Prepara 3 preguntas y 3 frases tuyas; al terminar, anota lo que no supiste decir.',
      'Lo anotado se convierte en tarjetas y en tema de tu próxima grabación.',
    ],
    error: 'Dejar la conversación para «cuando tenga buen nivel».',
    fuente: 'Consejo práctico de STARK OS (gratuito, S/0). Base: output e interacción con foco en el significado (Nation, 2007).',
    evidencia: 'practica',
  },
];

export const tecnica = (id?: string) => TECNICAS.find((t) => t.id === id);

/** Metas de vocabulario a largo plazo (familias de palabras) para entender textos reales. */
export const METAS_VOCABULARIO = {
  hablado: '6.000–7.000 familias de palabras para cubrir el 98 % de un texto hablado',
  escrito: '8.000–9.000 familias de palabras para cubrir el 98 % de un texto escrito',
  fuente: 'Nation (2006), citado en Reading in a Foreign Language',
};
