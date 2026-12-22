-- Chronos 0.32: lector del libro completo con resaltados de cinco colores (como el Kindle).
-- El texto se guarda por capítulos, como bloques de texto plano (título, párrafo o cita); nunca HTML.
-- origen 'epub': lo subiste desde la app. origen 'repo': viene de chronos/textos/<ID>/ del repositorio privado y cada
-- capítulo se trae de GitHub la primera vez que lo abres (bloques NULL hasta entonces).
CREATE TABLE IF NOT EXISTS ch_texto (
  libro_id TEXT NOT NULL,
  n INTEGER NOT NULL,
  titulo TEXT NOT NULL,
  bloques TEXT,
  caracteres INTEGER NOT NULL,
  fuente TEXT,
  sha TEXT,
  PRIMARY KEY (libro_id, n)
);
CREATE TABLE IF NOT EXISTS ch_texto_info (
  libro_id TEXT PRIMARY KEY,
  origen TEXT NOT NULL,
  carga TEXT NOT NULL,
  capitulos INTEGER NOT NULL,
  recibidos INTEGER NOT NULL DEFAULT 0,
  caracteres INTEGER NOT NULL DEFAULT 0,
  archivo TEXT,
  completo TEXT,
  creado TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ch_lectura (
  libro_id TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  b INTEGER NOT NULL,
  porcentaje REAL NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ch_resaltado (
  id TEXT PRIMARY KEY,
  libro_id TEXT NOT NULL,
  n INTEGER NOT NULL,
  b INTEGER NOT NULL,
  ini INTEGER NOT NULL,
  b2 INTEGER NOT NULL,
  fin INTEGER NOT NULL,
  texto TEXT NOT NULL,
  color TEXT NOT NULL,
  nota TEXT,
  borrado TEXT,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ch_resaltado_libro ON ch_resaltado (libro_id, n, b);
