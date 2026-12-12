-- 0.19 Laboratorio de IA: cada práctica guarda el prompt, la respuesta del modelo y tu evaluación con rúbrica. PRIVADO.
-- Las clases del programa de IA (SAI-001 en adelante) usan las mismas tablas del Aula que la Executive Academy.

CREATE TABLE ia_practica (
  id TEXT PRIMARY KEY,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL,
  clase_id TEXT,                         -- SAI-003 si se hizo desde una clase
  ejercicio TEXT NOT NULL,               -- 'libre' o el nombre corto del ejercicio de la clase
  modelo TEXT NOT NULL,                  -- 'chatgpt' | 'claude' | 'gemini' | 'otro'
  prompt TEXT NOT NULL,
  respuesta TEXT,                        -- lo que respondió el modelo, pegado por ti
  rubrica TEXT,                          -- JSON {"exactitud": 1-3, ...}; NULL si aún no la evalúas
  total INTEGER,                         -- suma de la rúbrica (6 a 18); NULL si está incompleta
  nota TEXT                              -- qué cambiarías en el prompt la próxima vez
);

CREATE INDEX ia_practica_creado ON ia_practica (creado DESC);
CREATE INDEX ia_practica_clase ON ia_practica (clase_id);
