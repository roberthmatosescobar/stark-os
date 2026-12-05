-- 0.3: seguimientos del propietario. PRIVADO: nunca sale por rutas públicas, avisos ni repositorio.

CREATE TABLE seguimiento (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  termino TEXT NOT NULL UNIQUE COLLATE NOCASE,
  consulta TEXT NOT NULL,            -- consulta FTS5 construida por el Worker, nunca escrita por el usuario
  creado TEXT NOT NULL
);

CREATE TABLE coincidencia (
  seguimiento_id INTEGER NOT NULL REFERENCES seguimiento(id) ON DELETE CASCADE,
  articulo_id TEXT NOT NULL,
  edicion_id TEXT NOT NULL,
  creado TEXT NOT NULL,
  vista INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (seguimiento_id, articulo_id)
);
CREATE INDEX coincidencia_creado ON coincidencia(creado DESC);
