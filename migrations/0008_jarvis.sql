-- 0.5 JARVIS. Todo PRIVADO del propietario. Nada de estas tablas se envía a Gemini:
-- solo la pregunta del momento y el contenido público de las ediciones.

CREATE TABLE jarvis_conversacion (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creado TEXT NOT NULL,
  tipo TEXT NOT NULL,              -- pregunta | linkedin
  pregunta TEXT NOT NULL,
  respuesta TEXT NOT NULL,
  motor TEXT NOT NULL,             -- gemini | esencial
  fuentes TEXT NOT NULL,           -- JSON [{n, id, titulo, medio, url}]
  articulo_id TEXT
);
CREATE INDEX jarvis_conversacion_creado ON jarvis_conversacion(creado DESC);

-- Memoria: lo que el propietario decide guardar. Solo viaja a Claude o ChatGPT si él lo pide.
CREATE TABLE jarvis_memoria (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creado TEXT NOT NULL,
  texto TEXT NOT NULL
);

-- Ajustes privados (perfil profesional para LinkedIn) y contador diario de uso.
CREATE TABLE jarvis_ajuste (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
