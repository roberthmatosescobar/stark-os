-- Radar de casos reales (PÚBLICO: titulares de fuentes públicas con una cifra escrita por el propio medio).
CREATE TABLE caso (
  id TEXT PRIMARY KEY,
  titulo TEXT NOT NULL,
  url TEXT NOT NULL UNIQUE,
  medio TEXT NOT NULL,
  publicado TEXT,
  region TEXT NOT NULL,            -- PE | LATAM | INT
  pais TEXT,
  cifra TEXT NOT NULL,             -- copiada tal cual de la nota
  resultado TEXT NOT NULL,         -- oración de la nota que contiene la cifra
  empresa TEXT,                    -- solo si está escrita en la nota
  sector TEXT NOT NULL,
  uso TEXT NOT NULL,
  detectado TEXT NOT NULL
);
CREATE INDEX caso_region_publicado ON caso(region, publicado DESC);

-- Banco de ideas con destino (PRIVADO). Solo el texto de un borrador que el propietario pide redactar
-- se envía a Gemini junto con la nota pública de origen.
CREATE TABLE idea (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  origen_tipo TEXT NOT NULL,       -- articulo | caso | libre
  origen_id TEXT,
  titulo TEXT NOT NULL,
  url TEXT,
  medio TEXT,
  nota TEXT NOT NULL DEFAULT '',   -- observación propia
  destino TEXT NOT NULL,           -- linkedin | conferencia | taller | libro
  estado TEXT NOT NULL DEFAULT 'idea', -- idea | borrador | publicada | usada
  borrador TEXT,
  enlace TEXT,                     -- dónde se publicó o usó (evidencia)
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE INDEX idea_actualizado ON idea(actualizado DESC);
CREATE UNIQUE INDEX idea_origen ON idea(origen_tipo, origen_id, destino) WHERE origen_id IS NOT NULL;
