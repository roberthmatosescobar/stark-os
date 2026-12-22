-- Chronos 0.33 (como el Kindle): avance en porcentaje y marcadores.
-- porcentaje: lo que llevas leído (del lector de Chronos, o el que escribes si lees en papel o en la app de Kindle).
ALTER TABLE ch_libro ADD COLUMN porcentaje REAL;
CREATE TABLE IF NOT EXISTS ch_marcador (
  id TEXT PRIMARY KEY,
  libro_id TEXT NOT NULL,
  n INTEGER NOT NULL,
  b INTEGER NOT NULL,
  texto TEXT NOT NULL,
  creado TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ch_marcador_libro ON ch_marcador (libro_id, n, b);
