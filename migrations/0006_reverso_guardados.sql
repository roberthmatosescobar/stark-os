-- Reverso ampliado de las tarjetas (público) y notas guardadas por el propietario (PRIVADO).
ALTER TABLE articulo ADD COLUMN profundo TEXT; -- JSON {ampliado, datos[], porque, saber[], planes, base}

CREATE TABLE guardado (
  articulo_id TEXT PRIMARY KEY,
  creado TEXT NOT NULL
);
CREATE INDEX guardado_creado ON guardado(creado DESC);
