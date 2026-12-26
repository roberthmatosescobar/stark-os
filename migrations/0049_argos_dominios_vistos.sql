-- Dominios de correo que ya aparecieron en ARGOS (para reconocer empresas en la búsqueda sin recorrer todos los
-- correos en cada consulta: ahorra lecturas de D1).
CREATE TABLE IF NOT EXISTS ar_dominio_visto (dominio TEXT PRIMARY KEY);
INSERT OR IGNORE INTO ar_dominio_visto (dominio) SELECT DISTINCT dominio FROM ar_correo WHERE dominio IS NOT NULL;
