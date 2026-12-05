export interface Env {
  DB: D1Database;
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
  /** Código de alta de un solo uso. Secreto del Worker; nunca en el repositorio. */
  ENROLL_CODE?: string;
}
