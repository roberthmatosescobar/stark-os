-- 0.59 · OKR trimestrales y Consejo de mentores virtuales (Fase B · B3).
-- OKR: objetivo cualitativo + resultados clave medibles (inicio, meta, valor actual). La nota sale del avance.
CREATE TABLE IF NOT EXISTS ok_objetivo (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trimestre TEXT NOT NULL,                 -- '2027-T1'
  titulo TEXT NOT NULL,
  por_que TEXT,
  frente TEXT,
  tipo TEXT NOT NULL DEFAULT 'aspiracional' CHECK (tipo IN ('aspiracional', 'comprometido')),
  estado TEXT NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo', 'cerrado')),
  nota_cierre TEXT,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ok_objetivo_trimestre ON ok_objetivo (trimestre);

CREATE TABLE IF NOT EXISTS ok_kr (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  objetivo_id INTEGER NOT NULL REFERENCES ok_objetivo (id) ON DELETE CASCADE,
  texto TEXT NOT NULL,
  inicio REAL NOT NULL,
  meta REAL NOT NULL,
  actual REAL NOT NULL,
  unidad TEXT,
  orden INTEGER NOT NULL DEFAULT 0,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ok_kr_objetivo ON ok_kr (objetivo_id);

CREATE TABLE IF NOT EXISTS ok_avance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kr_id INTEGER NOT NULL REFERENCES ok_kr (id) ON DELETE CASCADE,
  fecha TEXT NOT NULL,                     -- día de Lima
  valor REAL NOT NULL,
  confianza INTEGER CHECK (confianza BETWEEN 1 AND 10),
  nota TEXT,
  creado TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ok_avance_kr ON ok_avance (kr_id, fecha);
CREATE INDEX IF NOT EXISTS ok_avance_creado ON ok_avance (creado);

-- Consejo: los mentores son referentes públicos; sus marcos y fuentes se leen de su obra publicada.
CREATE TABLE IF NOT EXISTS mn_mentor (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  nombre TEXT NOT NULL,
  enfoque TEXT NOT NULL,
  marcos TEXT NOT NULL,                    -- JSON: [{"nombre","idea"}]
  fuentes TEXT NOT NULL,                   -- JSON: [{"id","titulo","anio"}]
  pregunta TEXT,                           -- la pregunta que este mentor suele hacer
  activo INTEGER NOT NULL DEFAULT 1,
  propio INTEGER NOT NULL DEFAULT 0,       -- 1 = lo agregaste tú
  orden INTEGER NOT NULL DEFAULT 0,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mn_sesion (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL CHECK (tipo IN ('pregunta', 'trimestral')),
  pregunta TEXT NOT NULL,
  respuesta TEXT NOT NULL,                 -- JSON validado
  trimestre TEXT NOT NULL,
  creado TEXT NOT NULL
);
