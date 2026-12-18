-- 0.24.1 English Academy: audio de las frases de cada lección, generado una sola vez (Workers AI) y guardado aquí.
-- Se reproduce con <audio>, que en el iPhone suena aunque el interruptor de silencio esté activado.
CREATE TABLE in_audio (
  clave TEXT PRIMARY KEY,                    -- sha-256 del texto normalizado
  texto TEXT NOT NULL,
  modelo TEXT NOT NULL,
  mp3 TEXT NOT NULL,                         -- base64
  bytes INTEGER NOT NULL,
  creado TEXT NOT NULL
);
