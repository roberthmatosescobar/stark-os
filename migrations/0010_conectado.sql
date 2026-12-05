-- 0.7 Connected. Todo PRIVADO del propietario; nada de esto va a Gemini, avisos ni repositorio.

-- Enlaces que el propietario comparte a STARK OS desde Safari u otras apps (Atajo de iPhone).
CREATE TABLE compartido (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  url TEXT NOT NULL UNIQUE,
  titulo TEXT,
  descripcion TEXT,
  medio TEXT,
  nota TEXT,
  relacionadas TEXT NOT NULL DEFAULT '[]',  -- ids de notas del archivo
  creado TEXT NOT NULL
);

-- Señales de interés para ordenar Inicio. Una por nota, tipo y día.
CREATE TABLE senal (
  articulo_id TEXT NOT NULL,
  tipo TEXT NOT NULL,                       -- ampliar | guardar | escuchar | fuente | jarvis
  dia TEXT NOT NULL,
  creado TEXT NOT NULL,
  PRIMARY KEY (articulo_id, tipo, dia)
);
CREATE INDEX senal_creado ON senal(creado);
