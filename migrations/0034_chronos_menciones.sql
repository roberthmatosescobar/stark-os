-- Chronos 0.33: libros que menciona cada libro.
-- origen 'auto': lo encontró la búsqueda en el texto; 'manual': lo marcaste desde el lector o la ficha.
-- Los datos (autor, año, editorial, ISBN, enlace) vienen solo de Open Library; si no hubo coincidencia quedan vacíos.
CREATE TABLE IF NOT EXISTS ch_mencion (
  id TEXT PRIMARY KEY,
  libro_id TEXT NOT NULL,
  clave TEXT NOT NULL,
  titulo TEXT NOT NULL,
  autor TEXT,
  anio INTEGER,
  titulo_ol TEXT,
  editorial TEXT,
  isbn TEXT,
  enlace TEXT,
  olid TEXT,
  n INTEGER,
  b INTEGER,
  donde TEXT,
  fragmento TEXT,
  veces INTEGER NOT NULL DEFAULT 1,
  origen TEXT NOT NULL,
  estado TEXT NOT NULL,
  verificado INTEGER NOT NULL DEFAULT 0,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ch_mencion_clave ON ch_mencion (libro_id, clave);
CREATE TABLE IF NOT EXISTS ch_mencion_busqueda (
  libro_id TEXT PRIMARY KEY,
  fecha TEXT NOT NULL,
  candidatos INTEGER NOT NULL,
  verificados INTEGER NOT NULL
);
