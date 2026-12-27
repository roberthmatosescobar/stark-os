-- 0.57 Laboratorio de casos (Fase B · B1). Un caso fija su pregunta y criterios antes de medir, mide tareas en línea base
-- y con asistencia, y registra hallazgos adversos. Datos privados del dueño: en el repositorio solo hay código.
CREATE TABLE cs_caso (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL,
  pregunta TEXT NOT NULL,
  hipotesis TEXT NOT NULL DEFAULT '',
  tarea TEXT NOT NULL DEFAULT '',
  criterio TEXT NOT NULL DEFAULT '',
  muestra_min INTEGER NOT NULL DEFAULT 10,
  permiso TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'diseno',
  limitaciones TEXT NOT NULL DEFAULT '',
  conclusion TEXT NOT NULL DEFAULT '',
  fijado TEXT,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE TABLE cs_medicion (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  caso_id INTEGER NOT NULL,
  fase TEXT NOT NULL,
  tarea TEXT NOT NULL,
  segundos INTEGER NOT NULL,
  correcto INTEGER NOT NULL,
  nota TEXT,
  fecha TEXT NOT NULL
);
CREATE INDEX cs_medicion_caso ON cs_medicion (caso_id, fase);
CREATE TABLE cs_hallazgo (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  caso_id INTEGER NOT NULL,
  tipo TEXT NOT NULL,
  texto TEXT NOT NULL,
  fecha TEXT NOT NULL
);
