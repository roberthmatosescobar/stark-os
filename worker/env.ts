export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_VERSION: string;
  RP_NAME: string;
  /** Instantánea pública de la última edición (raw de GitHub). */
  EDICION_URL: string;
  /** owner/repo donde vive el workflow de ediciones. */
  GITHUB_REPO: string;
  /** Token de GitHub con permiso solo de Actions sobre stark-os. Secreto del Worker; nunca en el repositorio. */
  GH_DISPATCH_TOKEN?: string;
  /** Solo para pruebas locales; en producción es https://api.github.com. */
  GITHUB_API?: string;
  /** Código de alta de un solo uso. Secreto del Worker; nunca en el repositorio. */
  ENROLL_CODE?: string;
}
