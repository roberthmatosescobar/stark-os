-- 0.2 Intelligence: ediciones públicas, artículos y búsqueda. Todo lo de estas tablas es público.

CREATE TABLE edicion (
  id TEXT PRIMARY KEY,               -- AAAA-MM-DD-HHMM (hora de Lima)
  fecha_lima TEXT NOT NULL,
  slot TEXT NOT NULL,
  generado TEXT NOT NULL,            -- ISO, cuándo se generó en Actions
  sincronizado TEXT NOT NULL,        -- ISO, cuándo llegó a D1
  fuentes_total INTEGER NOT NULL,
  fuentes_ok INTEGER NOT NULL,
  fuentes_fallidas TEXT NOT NULL,    -- JSON [{id,nombre,motivo}]
  enriquecimiento TEXT NOT NULL,     -- JSON
  enlaces TEXT NOT NULL,             -- JSON {intentadas,resueltas}
  articulos INTEGER NOT NULL
);

CREATE TABLE articulo (
  id TEXT PRIMARY KEY,
  titulo TEXT NOT NULL,
  titulo_original TEXT,
  resumen TEXT,
  resumen_generado INTEGER NOT NULL DEFAULT 0,
  idioma TEXT NOT NULL,
  traducida INTEGER NOT NULL DEFAULT 0,
  url TEXT NOT NULL,
  enlace TEXT NOT NULL,              -- directo | resuelto | google_news
  medio TEXT NOT NULL,
  fuente_id TEXT NOT NULL,
  fuente_nombre TEXT NOT NULL,
  categoria TEXT NOT NULL,
  publicado TEXT,
  region TEXT NOT NULL,              -- PE | LATAM | INT
  pais TEXT,
  temas TEXT NOT NULL,               -- JSON
  relacionadas TEXT NOT NULL,        -- JSON
  primera_edicion TEXT NOT NULL,
  ultima_edicion TEXT NOT NULL
);
CREATE INDEX articulo_publicado ON articulo(publicado DESC);

CREATE TABLE edicion_articulo (
  edicion_id TEXT NOT NULL,
  articulo_id TEXT NOT NULL,
  orden INTEGER NOT NULL,
  puntaje REAL NOT NULL,
  portada INTEGER NOT NULL,
  destacada INTEGER NOT NULL,
  PRIMARY KEY (edicion_id, articulo_id)
);
CREATE INDEX edicion_articulo_orden ON edicion_articulo(edicion_id, orden);

-- Búsqueda de texto completo, sin tildes.
CREATE VIRTUAL TABLE articulo_fts USING fts5(id UNINDEXED, titulo, titulo_original, resumen, medio, tokenize = 'unicode61 remove_diacritics 2');

CREATE TABLE sincronizacion (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);
