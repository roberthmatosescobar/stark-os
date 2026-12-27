export interface Env {
  DB: D1Database;
  /** Almacenes de PDF de ARGOS (bases D1 aparte de 500 MB cada una). */
  ARCHIVOS_1?: D1Database;
  ARCHIVOS_2?: D1Database;
  ARCHIVOS_3?: D1Database;
  ARCHIVOS_4?: D1Database;
  ASSETS: Fetcher;
  APP_VERSION: string;
  RP_NAME: string;
  /** Instantánea pública de la última edición (raw de GitHub). */
  EDICION_URL: string;
  BIBLIOTECA_URL?: string;
  /** owner/repo donde vive el workflow de ediciones. */
  GITHUB_REPO: string;
  /** Token de GitHub con permiso solo de Actions sobre stark-os. Secreto del Worker; nunca en el repositorio. */
  GH_DISPATCH_TOKEN?: string;
  /** Solo para pruebas locales; en producción es https://api.github.com. */
  GITHUB_API?: string;
  /** Dirección pública de la app (enlaces de los avisos). */
  APP_URL: string;
  /** Tema privado de ntfy. Secreto del Worker; el aviso nunca lleva datos privados. */
  NTFY_TOPIC?: string;
  /** Clave del nivel gratuito de Gemini para JARVIS (solo contenido público). Secreto del Worker. */
  GEMINI_API_KEY?: string;
  /** Solo para pruebas locales. */
  GEMINI_API?: string;
  /** Solo para pruebas locales; en producción es https://ntfy.sh. */
  NTFY_URL?: string;
  /** Solo pruebas: 'off' desactiva el presupuesto de avisos (el silencio depende de la hora real). */
  AVISOS_PRESUPUESTO?: string;
  /** Token del bot de Telegram de ARC. Secreto del Worker; nunca en el repositorio. */
  TELEGRAM_BOT_TOKEN?: string;
  /** Número del chat privado del propietario con el bot. Secreto del Worker. */
  TELEGRAM_CHAT_ID?: string;
  /** ARGOS Mail (lector de la laptop): token largo, solo en secretos. */
  ARGOS_MAIL_TOKEN?: string;
  /** Bot de Telegram de ARGOS (separado del de ARC) y el chat del dueño. */
  ARGOS_TELEGRAM_TOKEN?: string;
  /** Bot de Telegram propio de REACTOR (pagos con foto), separado del de ARC. */
  REACTOR_TELEGRAM_TOKEN?: string;
  /** Bot de Telegram propio de EXPO (marca personal), separado de ARC y de REACTOR. */
  EXPO_TELEGRAM_TOKEN?: string;
  ARGOS_TELEGRAM_CHAT?: string;
  /** Solo para pruebas locales; en producción es https://api.telegram.org. */
  TELEGRAM_API?: string;
  /** Token de GitHub de solo lectura sobre el repositorio privado de clases. Secreto del Worker; nunca en el repositorio. */
  GH_PRIVADO_TOKEN?: string;
  /** owner/repo privado donde viven las clases de la Executive Academy (carpeta academia/clases). */
  CLASES_REPO?: string;
  /** Código de alta de un solo uso. Secreto del Worker; nunca en el repositorio. */
  ENROLL_CODE?: string;
  /** Workers AI (Whisper) para el laboratorio de voz. Ausente en las pruebas locales. */
  AI?: Ai;
  /** Solo para pruebas locales: Whisper simulado. */
  WHISPER_API?: string;
  /** Diccionario gratuito (Free Dictionary API, datos de Wiktionary). En pruebas, un servidor simulado. */
  DICCIONARIO_API?: string;
  /** Datos de libros por ISBN (Open Library, gratis y sin clave). En pruebas, un servidor simulado. */
  OPENLIBRARY_API?: string;
  OPENLIBRARY_COVERS?: string;
  /** Ficha de consulta del lector: Wikcionario (API de MediaWiki) y Wikipedia (REST). Se cambian en las pruebas. */
  WIKCIONARIO_API?: string;
  WIKIPEDIA_API?: string;
  /** Solo para pruebas locales: desfase del reloj del Worker, en ms (ver lib/reloj.ts). */
  DESFASE_RELOJ_MS?: string;
}
