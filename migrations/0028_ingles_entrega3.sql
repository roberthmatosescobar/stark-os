-- 0.27 English Academy · entrega 3. PRIVADO. Solo texto y cifras: el audio sigue en el iPhone.

-- Ritmo de cada toma (si Whisper entregó tiempos por palabra), para comparar muestras de voz en el tiempo.
ALTER TABLE in_toma ADD COLUMN ppm INTEGER;            -- palabras por minuto
ALTER TABLE in_toma ADD COLUMN pausas_mitad INTEGER;   -- pausas ≥ 0,5 s a mitad de frase

-- Cuaderno de frases: lo que tú decides guardar (del diccionario, de JARVIS, de una conversación o escrito a mano).
CREATE TABLE in_cuaderno (
  id TEXT PRIMARY KEY,
  cliente_id TEXT NOT NULL UNIQUE,
  en TEXT NOT NULL,
  es TEXT,
  nota TEXT,
  origen TEXT NOT NULL,                  -- 'manual' | 'diccionario' | 'conversacion' | 'correccion' | 'lectura'
  repasar INTEGER NOT NULL DEFAULT 0,    -- 1: tiene tarjeta de repaso (in_tarjeta id 'CUADERNO|<id>')
  creado TEXT NOT NULL
);

-- Lecturas graduadas: contenido original del repositorio privado (academia/ingles/LEC-*.json).
CREATE TABLE in_lectura (
  id TEXT PRIMARY KEY,                   -- LEC-A1-001
  version TEXT NOT NULL,
  nivel TEXT NOT NULL,
  titulo TEXT NOT NULL,
  palabras INTEGER NOT NULL,
  contenido TEXT NOT NULL,
  importado TEXT NOT NULL
);
CREATE TABLE in_lectura_hecha (
  id TEXT PRIMARY KEY,
  cliente_id TEXT NOT NULL UNIQUE,
  lectura_id TEXT NOT NULL,
  aciertos INTEGER NOT NULL,
  total INTEGER NOT NULL,
  fecha TEXT NOT NULL,
  creado TEXT NOT NULL
);

-- Resumen semanal de JARVIS: las cifras medidas de la semana y el texto que las comenta.
CREATE TABLE in_resumen_semanal (
  semana TEXT PRIMARY KEY,               -- lunes (día de Lima) de la semana
  datos TEXT NOT NULL,
  texto TEXT,
  creado TEXT NOT NULL
);
