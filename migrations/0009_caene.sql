-- 0.6 Corporate (CAENE).
-- caene_seccion es PÚBLICA (solo une notas públicas con su área).
-- vigilado, vigilado_coincidencia y caene_informe son PRIVADAS del propietario: nunca salen por rutas
-- públicas, avisos con detalle, el repositorio ni Gemini.

CREATE TABLE caene_seccion (
  edicion_id TEXT NOT NULL,
  seccion TEXT NOT NULL,             -- legal | administrativo | financiero | tecnologico | oportunidades
  articulo_id TEXT NOT NULL,
  orden INTEGER NOT NULL,
  PRIMARY KEY (edicion_id, seccion, articulo_id)
);
CREATE INDEX caene_seccion_articulo ON caene_seccion(articulo_id);

CREATE TABLE vigilado (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL UNIQUE COLLATE NOCASE,
  tipo TEXT NOT NULL,                -- aliado | patrocinador | socio | competidor | regulador | otro
  consulta TEXT NOT NULL,            -- consulta FTS5 construida por el Worker
  creado TEXT NOT NULL
);

CREATE TABLE vigilado_coincidencia (
  vigilado_id INTEGER NOT NULL REFERENCES vigilado(id) ON DELETE CASCADE,
  articulo_id TEXT NOT NULL,
  creado TEXT NOT NULL,
  vista INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (vigilado_id, articulo_id)
);
CREATE INDEX vigilado_coincidencia_creado ON vigilado_coincidencia(creado DESC);

CREATE TABLE caene_informe (
  area TEXT NOT NULL,
  semana TEXT NOT NULL,              -- AAAA-Www (semana ISO, hora de Lima)
  creado TEXT NOT NULL,
  motor TEXT NOT NULL,               -- gemini | esencial
  contenido TEXT NOT NULL,           -- JSON validado
  PRIMARY KEY (area, semana)
);
