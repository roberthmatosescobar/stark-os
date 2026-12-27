-- 0.60 · Inventario y portafolio de IA de CAENE (Fase B · B4). Solo en la base privada y con permiso de los socios.
-- Inventario: cada uso de IA (herramienta, datos que toca, responsable, clasificación de riesgo y controles).
CREATE TABLE IF NOT EXISTS ci_uso (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL,
  herramienta TEXT NOT NULL,
  area TEXT,
  proposito TEXT,
  responsable TEXT,
  estado TEXT NOT NULL DEFAULT 'en_uso' CHECK (estado IN ('propuesto', 'piloto', 'en_uso', 'retirado')),
  datos TEXT NOT NULL DEFAULT '[]',        -- JSON: tipos de datos que toca
  preguntas TEXT NOT NULL DEFAULT '{}',    -- JSON: respuestas del cuestionario de riesgo
  controles TEXT NOT NULL DEFAULT '[]',    -- JSON: controles ya implementados
  revisado TEXT,                           -- última revisión (día de Lima)
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);

-- Portafolio: iniciativas por valor y esfuerzo, enlazadas a su uso del inventario y a su caso del Laboratorio.
CREATE TABLE IF NOT EXISTS ci_iniciativa (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL,
  problema TEXT,
  area TEXT,
  valor INTEGER NOT NULL CHECK (valor BETWEEN 1 AND 5),
  esfuerzo INTEGER NOT NULL CHECK (esfuerzo BETWEEN 1 AND 5),
  estado TEXT NOT NULL DEFAULT 'idea' CHECK (estado IN ('idea', 'evaluando', 'piloto', 'escalado', 'descartado')),
  metrica TEXT,
  responsable TEXT,
  uso_id INTEGER REFERENCES ci_uso (id) ON DELETE SET NULL,
  caso_id INTEGER REFERENCES cs_caso (id) ON DELETE SET NULL,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
