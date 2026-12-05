-- 0.4 Academia: progreso y notas del propietario en la ruta. PRIVADO.
CREATE TABLE academia_progreso (
  item_id TEXT PRIMARY KEY,        -- id de lección o ejercicio de academia/ruta.json
  hecho INTEGER NOT NULL DEFAULT 0,
  nota TEXT,
  actualizado TEXT NOT NULL
);
