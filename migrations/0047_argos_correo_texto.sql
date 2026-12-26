-- ARGOS «el que todo lo ve»: el texto propio de cada correo empresarial (sin la cita de los anteriores) y la lista de
-- TODOS sus adjuntos (nombre y tamaño; los archivos siguen en el correo, solo los PDF útiles se guardan aparte).
CREATE TABLE IF NOT EXISTS ar_correo_texto (
  correo_id TEXT PRIMARY KEY,     -- ar_correo.id (buzon|carpeta|uid)
  texto TEXT,
  adjuntos TEXT                   -- JSON: [{ "nombre": "...", "bytes": 123 }]
);
