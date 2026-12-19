// Guía de etapas A1–C2 (0.27). Qué significa cada nivel, qué gramática se espera y con qué practicar gratis.
// - «Puede…»: paráfrasis de la escala global del MCER (Consejo de Europa, Tabla 1, 3.3).
// - Gramática: British Council – EAQUALS Core Inventory for General English (North, Ortega y Sheehan, 2010), que cubre A1–C1.
// - «En qué enfocarte»: recomendación de JARVIS (no es parte de esas fuentes).
// - Recursos: solo gratuitos y de fuentes oficiales (British Council, BBC Learning English).
import type { Nivel } from '../../worker/ingles-calculo';

export interface Etapa {
  nivel: Nivel;
  nombre: string;
  puede: string[];
  gramatica: string[] | null;
  enfoque: string[];
  recursos: { titulo: string; url: string; nota: string }[];
}

const LE = 'https://learnenglish.britishcouncil.org';
const BBC = 'https://www.bbc.co.uk/learningenglish';

export const ETAPAS: Etapa[] = [
  {
    nivel: 'A1', nombre: 'Usuario básico · Acceso',
    puede: [
      'Entender y usar expresiones cotidianas y frases muy básicas para necesidades concretas.',
      'Presentarse, presentar a otros y dar o pedir datos personales: dónde vive, a quién conoce, qué tiene.',
      'Interactuar de forma simple si el otro habla despacio, con claridad y está dispuesto a ayudar.',
    ],
    gramatica: ['to be (afirmación, pregunta y negación)', 'present simple y present continuous', 'there is / there are', "can / can't", 'adjetivos posesivos y posesivo \'s', 'pronombres personales', 'preposiciones de lugar y de tiempo (in, on, at)', 'imperativos', "I'd like", 'like / love / hate + -ing', 'how much / how many', 'past simple de be', 'going to (básico)'],
    enfoque: ['Frases completas como bloques: «Nice to meet you», «Could you spell that?».', 'Escucha diaria con texto (shadowing de 5 frases).', 'Los sonidos que el español no tiene: i corta/larga, b/v, -teen/-ty.'],
    recursos: [
      { titulo: 'LearnEnglish · Escucha A1', url: `${LE}/free-resources/listening/a1`, nota: 'Diálogos cortos con transcripción y ejercicios.' },
      { titulo: 'LearnEnglish · Lectura A1', url: `${LE}/free-resources/reading/a1`, nota: 'Tarjetas, avisos, mensajes.' },
      { titulo: 'LearnEnglish · Gramática A1–A2', url: `${LE}/free-resources/grammar/a1-a2`, nota: 'Explicación y práctica por tema.' },
    ],
  },
  {
    nivel: 'A2', nombre: 'Usuario básico · Plataforma',
    puede: [
      'Entender frases y expresiones frecuentes de temas cercanos: familia, compras, el barrio, el trabajo.',
      'Comunicarse en tareas simples y rutinarias que piden un intercambio directo de información.',
      'Describir con palabras simples su pasado, su entorno y sus necesidades inmediatas.',
    ],
    gramatica: ['past simple y past continuous', 'present perfect (introducción)', 'will y going to para el futuro', 'present continuous para planes', 'comparativos (than) y superlativos (the)', 'have to, should, can / could', 'artículos con contables e incontables', 'verbo + -ing / infinitivo (want, would like)', 'phrasal verbs comunes', 'zero y first conditional', 'preguntas wh- en pasado'],
    enfoque: ['Contar historias cortas en pasado (qué hiciste ayer, el fin de semana).', 'Conversaciones con JARVIS de 6 a 8 turnos sin leer.', 'Lecturas graduadas: 1 por día, de 100 a 200 palabras.'],
    recursos: [
      { titulo: 'LearnEnglish · Escucha A2', url: `${LE}/free-resources/listening/a2`, nota: 'Conversaciones reales con ejercicios.' },
      { titulo: 'LearnEnglish · Lectura A2', url: `${LE}/free-resources/reading/a2`, nota: 'Correos, artículos cortos, anuncios.' },
      { titulo: 'LearnEnglish · Story zone', url: `${LE}/free-resources/general/story-zone`, nota: 'Cuentos graduados A2/B1 y B2/C1.' },
    ],
  },
  {
    nivel: 'B1', nombre: 'Usuario independiente · Umbral',
    puede: [
      'Entender las ideas principales de información clara y estándar sobre trabajo, estudios u ocio.',
      'Resolver la mayoría de situaciones de un viaje donde se habla el idioma.',
      'Escribir textos sencillos y coherentes sobre temas conocidos y explicar brevemente opiniones y planes.',
    ],
    gramatica: ['present perfect continuous', 'present perfect vs past simple', 'past perfect', 'second y third conditional', 'future continuous', 'modales de deducción (must, can\'t) y de posibilidad (might, may)', 'should have / might have', 'reported speech', 'pasiva simple', 'question tags', 'phrasal verbs ampliados'],
    enfoque: ['Explicar tu trabajo y defender una idea durante 2 minutos (tomas largas).', 'Podcasts para estudiantes de nivel intermedio, con transcripción.', 'Cuaderno de frases: colocaciones de tu área (business, management).'],
    recursos: [
      { titulo: 'BBC Learning English', url: BBC, nota: 'Cursos gratuitos por nivel (en «Courses»).' },
      { titulo: 'BBC · 6 Minute English', url: BBC, nota: 'Podcast semanal con transcripción completa (búscalo en la web o en tu app de podcasts).' },
      { titulo: 'LearnEnglish · Escucha B1', url: `${LE}/free-resources/listening/b1`, nota: 'Reuniones, entrevistas, presentaciones.' },
    ],
  },
  {
    nivel: 'B2', nombre: 'Usuario independiente · Avanzado',
    puede: [
      'Entender las ideas principales de textos complejos, también discusiones técnicas de su especialidad.',
      'Interactuar con fluidez y naturalidad con hablantes nativos, sin esfuerzo para ninguno de los dos.',
      'Escribir textos claros y detallados y defender un punto de vista con ventajas y desventajas.',
    ],
    gramatica: ['narrative tenses y past perfect continuous', 'future perfect y future perfect continuous', 'mixed conditionals', 'modales de especulación en pasado (can\'t have, needn\'t have)', 'wish', 'would para hábitos del pasado', 'oraciones de relativo', 'pasivas', 'reported speech completo'],
    enfoque: ['Reuniones y negociación: role-plays de tu trabajo, con objeciones.', 'Series y noticias sin subtítulos en español (con subtítulos en inglés).', 'Precisión: cerrar tus errores recurrentes del banco de errores.'],
    recursos: [
      { titulo: 'BBC Learning English · Upper-intermediate', url: BBC, nota: 'Cursos gratuitos por nivel (en «Courses»).' },
      { titulo: 'LearnEnglish · Escucha B2', url: `${LE}/free-resources/listening/b2`, nota: 'Charlas, debates y entrevistas.' },
      { titulo: 'LearnEnglish · Gramática B1–B2', url: `${LE}/free-resources/grammar/b1-b2`, nota: 'Explicación y práctica por tema.' },
    ],
  },
  {
    nivel: 'C1', nombre: 'Usuario competente · Dominio operativo eficaz',
    puede: [
      'Entender una amplia variedad de textos largos y exigentes y reconocer sentidos implícitos.',
      'Expresarse con fluidez y espontaneidad, sin buscar las palabras de forma evidente.',
      'Usar el idioma con flexibilidad en lo social, académico y profesional, con textos bien estructurados.',
    ],
    gramatica: ['inversión con adverbios negativos (Never have I…)', 'condicionales mixtos en pasado, presente y futuro', 'modales en pasado', 'todas las formas pasivas', 'wish / if only para lamentos', 'phrasal verbs separables', 'repaso de formas de futuro'],
    enfoque: ['Conferencias y clases magistrales completas en inglés.', 'Escritura profesional: correos, propuestas e informes revisados por JARVIS.', 'Matices: registro formal e informal, ironía, sentidos implícitos.'],
    recursos: [
      { titulo: 'BBC Learning English · Towards Advanced', url: BBC, nota: 'Programas y noticias para nivel avanzado.' },
      { titulo: 'LearnEnglish · Escucha C1', url: `${LE}/free-resources/listening/c1`, nota: 'Audios largos y exigentes.' },
      { titulo: 'LearnEnglish · Nivel C1', url: `${LE}/level/understand-your-level/c1-advanced`, nota: 'Qué se espera en C1 y materiales.' },
    ],
  },
  {
    nivel: 'C2', nombre: 'Usuario competente · Maestría',
    puede: [
      'Entender con facilidad prácticamente todo lo que oye o lee.',
      'Resumir información de distintas fuentes orales y escritas, reconstruyendo argumentos de forma coherente.',
      'Expresarse con espontaneidad, fluidez y precisión, distinguiendo matices finos incluso en situaciones complejas.',
    ],
    gramatica: null,
    enfoque: ['Material auténtico sin adaptar: libros, podcasts, conferencias y prensa británica.', 'Precisión léxica y colocaciones avanzadas en tu área.', 'Hablar en público en inglés ante audiencias internacionales.'],
    recursos: [
      { titulo: 'LearnEnglish · Prueba de nivel gratuita', url: `${LE}/english-levels/online-english-level-test`, nota: 'Para orientarte (no es una certificación).' },
      { titulo: 'LearnEnglish · Nivel C2', url: `${LE}/level/understand-your-level/c2-proficiency`, nota: 'Qué se espera en C2.' },
      { titulo: 'BBC Learning English', url: BBC, nota: 'Noticias y programas para mantener el nivel.' },
    ],
  },
];

export const FUENTES_ETAPAS = [
  { titulo: 'Consejo de Europa · MCER, escala global (Tabla 1)', url: 'https://www.coe.int/en/web/common-european-framework-reference-languages/table-1-cefr-3.3-common-reference-levels-global-scale' },
  { titulo: 'British Council – EAQUALS Core Inventory for General English (North, Ortega y Sheehan, 2010)', url: 'https://www.eaquals.org/resources/the-core-inventory-for-general-english/' },
  { titulo: 'Cambridge English · Guided learning hours (horas orientativas por nivel)', url: 'https://support.cambridgeenglish.org/hc/en-gb/articles/202838506-Guided-learning-hours' },
];
