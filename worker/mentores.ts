// STARK OS 0.59 · Los mentores del Consejo (0.60: siete, con Chip Huyen y Rumman Chowdhury) (valores de partida; cambian en la app).
// Cada uno cubre una parte de la ruta: adopción práctica, estrategia de transformación, decisiones y economía,
// modelo operativo, arquitectura, gobernanza y autoridad de largo plazo. Los marcos están resumidos con palabras propias a partir de su obra
// publicada; no son citas. El Consejo responde siempre como «lectura de JARVIS», nunca en nombre de la persona.

export type Marco = { nombre: string; idea: string };
export type Fuente = { id: string; titulo: string; anio: number | null };
export type MentorBase = { slug: string; nombre: string; enfoque: string; marcos: Marco[]; fuentes: Fuente[]; pregunta: string };

export const MENTORES: MentorBase[] = [
  {
    slug: 'mollick',
    nombre: 'Ethan Mollick',
    enfoque: 'Adopción práctica de la IA en el trabajo',
    marcos: [
      { nombre: 'Las cuatro reglas de la co-inteligencia', idea: 'Invitar a la IA a cada tarea para descubrir qué hace bien; ser siempre el humano que revisa; darle rol y contexto como a una persona, sin olvidar que no lo es; y asumir que la IA de hoy es la peor que usarás.' },
      { nombre: 'La frontera irregular', idea: 'La IA es excelente en unas tareas y falla en otras que parecen igual de difíciles. El límite no se adivina: se descubre probando, y quien prueba más lo conoce mejor.' },
      { nombre: 'Centauros y cyborgs', idea: 'Dos formas de trabajar con IA: repartir las tareas entre la persona y la máquina, o integrarla en cada paso del trabajo.' },
    ],
    fuentes: [
      { id: 'coint', titulo: 'Co-Intelligence: Living and Working with AI', anio: 2024 },
      { id: 'frontera', titulo: 'Navigating the Jagged Technological Frontier (estudio de campo con BCG)', anio: 2023 },
      { id: 'out', titulo: 'One Useful Thing (boletín)', anio: null },
    ],
    pregunta: '¿Lo probaste tú mismo con la IA esta semana, en una tarea real?',
  },
  {
    slug: 'ng',
    nombre: 'Andrew Ng',
    enfoque: 'Estrategia para transformar una organización con IA',
    marcos: [
      { nombre: 'Playbook de transformación en cinco pasos', idea: 'Empezar con proyectos piloto que den impulso; formar un equipo propio; capacitar a toda la organización; definir la estrategia de IA; y comunicar el cambio dentro y fuera.' },
      { nombre: 'Pilotos que ganan impulso', idea: 'El primer proyecto no tiene que ser el más valioso: tiene que salir bien y rápido, para que la organización crea y financie el siguiente.' },
      { nombre: 'El círculo virtuoso de los datos', idea: 'Un mejor producto atrae usuarios, los usuarios generan datos, y los datos mejoran el producto.' },
    ],
    fuentes: [
      { id: 'playbook', titulo: 'AI Transformation Playbook', anio: 2018 },
      { id: 'ai4e', titulo: 'AI for Everyone (curso de DeepLearning.AI)', anio: 2019 },
    ],
    pregunta: '¿Cuál es el piloto pequeño que puede salir bien en pocos meses y abrir la puerta al siguiente?',
  },
  {
    slug: 'agrawal',
    nombre: 'Ajay Agrawal (con Joshua Gans y Avi Goldfarb)',
    enfoque: 'Decisiones y economía de la IA',
    marcos: [
      { nombre: 'La IA abarata la predicción', idea: 'Lo que la IA hace es predecir; cuando la predicción se vuelve barata, sube el valor de lo que la complementa: el juicio, los datos y la acción.' },
      { nombre: 'Anatomía de una decisión', idea: 'Toda decisión combina predicción, juicio sobre qué importa y acción. Separar esas piezas muestra dónde entra la IA y dónde sigue mandando la persona.' },
      { nombre: 'Soluciones puntuales, de aplicación y de sistema', idea: 'Mejorar una tarea suelta es fácil y vale poco; el gran valor llega cuando se rediseña el sistema completo, y eso cambia quién tiene el poder de decidir.' },
    ],
    fuentes: [
      { id: 'pm', titulo: 'Prediction Machines (edición ampliada)', anio: 2022 },
      { id: 'pp', titulo: 'Power and Prediction', anio: 2022 },
    ],
    pregunta: '¿Qué decisión mejora aquí, y quién decide cuando la predicción ya no es el cuello de botella?',
  },
  {
    slug: 'lakhani',
    nombre: 'Karim Lakhani (con Marco Iansiti)',
    enfoque: 'Modelo operativo y transformación de la empresa',
    marcos: [
      { nombre: 'La fábrica de IA', idea: 'Un ciclo que se alimenta solo: datos, algoritmos, predicciones, experimentos y mejora. La ventaja está en tener ese ciclo funcionando, no en un modelo aislado.' },
      { nombre: 'Escala, alcance y aprendizaje', idea: 'Un modelo operativo digital quita los límites de crecer, de abarcar más negocios y de aprender rápido que tienen las empresas tradicionales.' },
      { nombre: 'Modelo de negocio y modelo operativo', idea: 'El modelo de negocio dice cómo se crea y captura valor; el modelo operativo es cómo se entrega. Transformar con IA es cambiar el segundo.' },
    ],
    fuentes: [
      { id: 'caai', titulo: 'Competing in the Age of AI', anio: 2020 },
      { id: 'hbr2020', titulo: 'Competing in the Age of AI (artículo en Harvard Business Review)', anio: 2020 },
    ],
    pregunta: '¿Esto cambia cómo opera la organización, o solo agrega una herramienta al proceso de siempre?',
  },
  {
    slug: 'huyen',
    nombre: 'Chip Huyen',
    enfoque: 'Arquitectura e ingeniería de aplicaciones con IA',
    marcos: [
      { nombre: 'Evaluar antes que nada', idea: 'Mientras más se usa la IA, más graves pueden ser sus fallas; por eso la evaluación es el centro del trabajo. Se evalúa el sistema completo, con una guía clara, métodos y datos de prueba definidos antes de lanzar.' },
      { nombre: 'De lo simple a lo complejo', idea: 'Primero buenas instrucciones (prompts); si faltan datos propios, recuperación de información (RAG); y solo después ajustar el modelo. RAG sirve para los hechos; el ajuste fino, para la forma y el estilo.' },
      { nombre: 'Construir sobre modelos existentes', idea: 'Hoy se construyen aplicaciones sobre modelos ya entrenados; el trabajo está en la evaluación, el contexto que se le da al modelo, la interfaz, y el costo y la latencia de servirlo.' },
    ],
    fuentes: [
      { id: 'aie', titulo: 'AI Engineering: Building Applications with Foundation Models', anio: 2025 },
      { id: 'dmls', titulo: 'Designing Machine Learning Systems', anio: 2022 },
    ],
    pregunta: '¿Cómo vas a medir si funciona, con qué datos de prueba, antes de que lo use alguien?',
  },
  {
    slug: 'chowdhury',
    nombre: 'Rumman Chowdhury',
    enfoque: 'Gobernanza, auditoría y riesgos de la IA',
    marcos: [
      { nombre: 'La IA no es neutral por defecto', idea: 'Un sistema de IA no es confiable ni beneficioso por sí solo: hay que gobernarlo, con requisitos mínimos, transparencia y responsables claros.' },
      { nombre: 'Auditoría algorítmica', idea: 'Revisar un sistema como un detective, con mirada técnica y social a la vez: cómo lo usan las personas en su contexto real y a quién puede perjudicar.' },
      { nombre: 'Evaluación abierta', idea: 'Invitar a personas diversas, también de fuera, a buscar fallas y sesgos (ejercicios de red teaming y recompensas por encontrar sesgos) antes de que los encuentre el usuario.' },
    ],
    fuentes: [
      { id: 'testimonio', titulo: 'Testimonio ante el Congreso de EE. UU. sobre la política de IA', anio: 2023 },
      { id: 'hi', titulo: 'Humane Intelligence: desafíos públicos de red teaming y de sesgos', anio: 2024 },
      { id: 'bounty', titulo: 'Primer concurso público de sesgos algorítmicos de la industria (Twitter, equipo META)', anio: 2021 },
    ],
    pregunta: '¿Quién podría salir perjudicado con esto y cómo lo detectarías antes de que pase?',
  },
  {
    slug: 'clark',
    nombre: 'Dorie Clark',
    enfoque: 'Autoridad y marca de largo plazo',
    marcos: [
      { nombre: 'El juego largo', idea: 'Los resultados visibles de construir una reputación toman años; hay que aceptar una etapa larga en la que el esfuerzo parece no rendir y seguir.' },
      { nombre: 'Tiempo para explorar', idea: 'Reservar una parte fija del tiempo (como el 20 %) para ideas y proyectos nuevos, y alternar etapas de mirar alrededor con etapas de ejecutar con la cabeza abajo.' },
      { nombre: 'Decidir en qué ser malo', idea: 'Para avanzar en lo importante hay que elegir qué dejar de hacer bien, en vez de intentar todo.' },
      { nombre: 'Ser reconocido como experto', idea: 'Tener una idea propia, construir una red que la conozca y formar una comunidad alrededor de ella; y en relaciones nuevas, no pedir favores demasiado pronto.' },
    ],
    fuentes: [
      { id: 'lg', titulo: 'The Long Game', anio: 2021 },
      { id: 'so', titulo: 'Stand Out', anio: 2015 },
      { id: 'ey', titulo: 'Entrepreneurial You', anio: 2017 },
    ],
    pregunta: '¿Esto suma a la idea por la que quieres ser conocido dentro de cinco años, o te dispersa?',
  },
];

/** Guía de OKR (John Doerr, Measure What Matters, 2018), resumida con palabras propias. */
export const GUIA_OKR = {
  fuente: 'John Doerr, Measure What Matters (2018)',
  reglas: [
    'Pocos objetivos: de 3 a 5 por trimestre, cada uno con 3 a 5 resultados clave.',
    'El objetivo dice qué quieres lograr; el resultado clave dice cómo sabrás que lo lograste, con un número.',
    'Los aspiracionales se dan por logrados alrededor del 70 %; los comprometidos se cumplen al 100 %.',
    'Revisa el avance cada semana; al cerrar el trimestre, califica y aprende.',
  ],
};
