-- 0.61 · Simulador de preguntas difíciles (Fase C · C1). Datos privados del dueño.
CREATE TABLE IF NOT EXISTS sp_charla (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  titulo TEXT NOT NULL,
  publico TEXT NOT NULL,
  mensaje TEXT NOT NULL,
  activa INTEGER NOT NULL DEFAULT 1,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sp_pregunta (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  charla_id INTEGER NOT NULL REFERENCES sp_charla (id) ON DELETE CASCADE,
  texto TEXT NOT NULL,
  origen TEXT NOT NULL CHECK (origen IN ('radar', 'jarvis', 'propia')),
  tipo TEXT,
  radar_id INTEGER,
  veces INTEGER NOT NULL DEFAULT 0,
  promedio REAL,                           -- promedio de sus respuestas (1 a 4)
  creado TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sp_pregunta_charla ON sp_pregunta (charla_id);

CREATE TABLE IF NOT EXISTS sp_sesion (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  charla_id INTEGER NOT NULL REFERENCES sp_charla (id) ON DELETE CASCADE,
  preguntas TEXT NOT NULL,                 -- JSON: ids en orden
  promedio REAL,
  terminado TEXT,
  creado TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sp_respuesta (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sesion_id INTEGER NOT NULL REFERENCES sp_sesion (id) ON DELETE CASCADE,
  pregunta_id INTEGER NOT NULL,
  texto TEXT NOT NULL,
  modo TEXT NOT NULL CHECK (modo IN ('texto', 'voz')),
  segundos INTEGER,
  puntajes TEXT NOT NULL,                  -- JSON: criterio → 1 a 4
  total REAL NOT NULL,
  comentario TEXT,
  mejor TEXT,
  seguimiento TEXT,
  creado TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sp_respuesta_sesion ON sp_respuesta (sesion_id);
