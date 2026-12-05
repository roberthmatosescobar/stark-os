export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_VERSION: string;
  RP_NAME: string;
  /** Instantánea pública de la última edición (raw de GitHub). */
  EDICION_URL: string;
  /** Código de alta de un solo uso. Secreto del Worker; nunca en el repositorio. */
  ENROLL_CODE?: string;
}
