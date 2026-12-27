-- 0.62 · Mapa de autoridad (Fase C · C2). Siete dimensiones de la estrategia, medidas con datos de STARK OS.
-- Escenario: la evaluación de la audiencia de cada charla dictada y si fue la piloto.
ALTER TABLE ex_evento ADD COLUMN eval_n INTEGER;          -- personas que evaluaron
ALTER TABLE ex_evento ADD COLUMN eval_promedio REAL;      -- promedio de 1 a 5
ALTER TABLE ex_evento ADD COLUMN es_piloto INTEGER NOT NULL DEFAULT 0;

-- Validación externa: invitaciones por tu expertise, citas y menciones de terceros.
CREATE TABLE IF NOT EXISTS mp_mencion (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL CHECK (tipo IN ('mencion', 'cita', 'invitacion')),
  fuente TEXT NOT NULL,
  enlace TEXT,
  fecha TEXT NOT NULL,
  sobre_indice INTEGER NOT NULL DEFAULT 0,
  nota TEXT,
  creado TEXT NOT NULL
);

-- Foto semanal del mapa para ver la tendencia (una por semana, la primera vez que se abre).
CREATE TABLE IF NOT EXISTS mp_foto (
  semana TEXT PRIMARY KEY,                 -- lunes de la semana (día de Lima)
  datos TEXT NOT NULL,                     -- JSON: progreso por dimensión
  creado TEXT NOT NULL
);
