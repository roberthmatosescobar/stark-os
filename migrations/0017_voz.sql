-- 0.16 Laboratorio de voz: mediciones de cada grabación. PRIVADO.
-- El audio nunca se guarda en el servidor: queda solo en el iPhone. Aquí van las cifras, el texto transcrito y tu nota.

CREATE TABLE voz_grabacion (
  id TEXT PRIMARY KEY,
  creado TEXT NOT NULL,
  ejercicio TEXT NOT NULL,               -- 'linea_base' | 'libre' | texto corto del ejercicio de una clase
  clase_id TEXT,                         -- SEA-004 si se grabó desde una clase
  duracion_ms INTEGER NOT NULL,          -- de la primera a la última voz detectada
  habla_ms INTEGER NOT NULL,             -- duración menos las pausas
  pausas INTEGER NOT NULL,               -- silencios de 250 ms o más entre voces
  pausas_largas INTEGER NOT NULL,        -- silencios de 1 s o más
  pausa_media_ms INTEGER,                -- NULL si no hubo pausas
  volumen_db REAL,                       -- nivel medio al hablar, dBFS del micrófono del teléfono
  texto TEXT,                            -- transcripción de Whisper; NULL si no se transcribió
  palabras INTEGER,                      -- NULL si no hay texto
  muletillas TEXT,                       -- JSON {"o sea": 2, ...}; NULL si no hay texto
  nota TEXT,
  es_base INTEGER NOT NULL DEFAULT 0     -- grabación de referencia para comparar
);

CREATE INDEX voz_grabacion_creado ON voz_grabacion (creado DESC);
