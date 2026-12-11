-- 0.13 STARK Executive Academy: clases importadas, progreso y apuntes. PRIVADO.
-- El contenido de las clases (con datos personales del propietario) vive solo aquí, nunca en el repositorio.

CREATE TABLE ea_clase (
  id TEXT NOT NULL,                      -- código: SEA-001
  version TEXT NOT NULL,                 -- 3.0
  titulo TEXT NOT NULL,
  semana INTEGER,
  duracion INTEGER NOT NULL,             -- minutos de la agenda
  markdown TEXT NOT NULL,                -- texto íntegro de la clase, tal como se importó
  bytes INTEGER NOT NULL,
  vigente INTEGER NOT NULL DEFAULT 1,    -- la versión que se muestra en el Aula
  importado TEXT NOT NULL,
  PRIMARY KEY (id, version)
);

-- Progreso separado del contenido: casillas, bloques de agenda, entregables, última sección y estado de la clase.
CREATE TABLE ea_progreso (
  clase_id TEXT NOT NULL,
  clave TEXT NOT NULL,
  valor TEXT NOT NULL,
  actualizado TEXT NOT NULL,
  PRIMARY KEY (clase_id, clave)
);

-- Apuntes privados por sección.
CREATE TABLE ea_nota (
  clase_id TEXT NOT NULL,
  seccion TEXT NOT NULL,
  texto TEXT NOT NULL,
  actualizado TEXT NOT NULL,
  PRIMARY KEY (clase_id, seccion)
);

-- Los bloques de Pomodoro pueden pertenecer a una clase: así se mide el tiempo real de estudio.
ALTER TABLE pomodoro ADD COLUMN clase_id TEXT;
CREATE INDEX pomodoro_clase ON pomodoro(clase_id);
