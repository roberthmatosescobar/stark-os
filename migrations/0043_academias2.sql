-- Academias 2.0 (0.40): repaso unificado de las clases SEA/SAI y archivo del progreso anterior.

-- Tarjetas de las clases 2.0 de la Executive Academy (SEA) y la STARK Academy de IA (SAI).
-- Entran al repaso cuando tú las añades desde la clase; los intervalos son los mismos del inglés (1, 3, 7, 14, 30, 60, 90 días).
CREATE TABLE ac_tarjeta (
  id TEXT PRIMARY KEY,                       -- clase|tarjeta
  clase_id TEXT NOT NULL,
  frente TEXT NOT NULL,
  reverso TEXT NOT NULL,
  paso INTEGER NOT NULL DEFAULT 0,
  vence TEXT NOT NULL,                       -- AAAA-MM-DD en Lima
  introducida TEXT NOT NULL,
  ultima TEXT,
  aciertos INTEGER NOT NULL DEFAULT 0,
  fallos INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX ac_tarjeta_vence ON ac_tarjeta (vence);

-- Archivo del progreso: copia fiel de las filas antes de empezar de cero. Nada se borra sin quedar aquí.
CREATE TABLE ac_archivo (
  id TEXT PRIMARY KEY,
  lote TEXT NOT NULL,                        -- un lote por cada «empezar de cero»
  creado TEXT NOT NULL,
  tabla TEXT NOT NULL,
  parte INTEGER NOT NULL,
  filas INTEGER NOT NULL,
  datos TEXT NOT NULL                        -- JSON con las filas de esa parte
);
CREATE INDEX ac_archivo_lote ON ac_archivo (lote);
