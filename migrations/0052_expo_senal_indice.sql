-- EXPO 0.51 · «La señal de la semana» (una señal por semana, con otra a elección), encuesta propia del Índice de Adopción
-- de IA Empresarial (respuestas que llegan solas desde un enlace, anónimas) y bot de Telegram propio de EXPO.
ALTER TABLE ex_respuesta ADD COLUMN origen TEXT NOT NULL DEFAULT 'csv';   -- formulario | csv
ALTER TABLE ex_respuesta ADD COLUMN huella TEXT;                          -- hash diario y anónimo, solo para frenar abusos
CREATE INDEX ex_respuesta_huella ON ex_respuesta (encuesta_id, huella, creado);
UPDATE ex_pieza SET titulo = replace(titulo, 'IA de la semana', 'La señal de la semana') WHERE tipo = 'semana_ia' AND estado = 'pendiente';
