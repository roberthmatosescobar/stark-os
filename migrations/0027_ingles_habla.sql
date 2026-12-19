-- 0.26 English Academy · entrega 2 (laboratorio y habla). Solo texto y cifras: el audio sigue en el iPhone.

-- Tomas comparadas con lo que debías decir (shadowing, lectura en voz alta, sonidos difíciles).
ALTER TABLE in_toma ADD COLUMN esperado TEXT;
ALTER TABLE in_toma ADD COLUMN reconocido INTEGER;      -- % de palabras esperadas que el transcriptor reconoció
ALTER TABLE in_toma ADD COLUMN muletillas INTEGER;
ALTER TABLE in_toma ADD COLUMN tipo TEXT;               -- 'clase' | 'shadowing' | 'lectura' | 'sonidos' | 'libre'

-- Conversaciones con JARVIS (texto de los turnos y la devolución final).
CREATE TABLE in_conversacion (
  id TEXT PRIMARY KEY,
  escenario TEXT NOT NULL,
  nivel TEXT NOT NULL,
  mensajes TEXT NOT NULL DEFAULT '[]',   -- JSON [{rol: 'jarvis'|'yo', texto, creado}]
  cierre TEXT,                           -- JSON de la devolución
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);

-- Diccionario: cada palabra se consulta una sola vez (Free Dictionary API + traducción breve) y queda guardada.
CREATE TABLE in_diccionario (
  palabra TEXT PRIMARY KEY,
  datos TEXT NOT NULL,
  creado TEXT NOT NULL
);
