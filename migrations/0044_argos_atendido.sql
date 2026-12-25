-- ARGOS · Seguimientos atendidos fuera del correo (WhatsApp, teléfono, en persona).
-- desde: fecha del último correo de la empresa cuando se marcó. Si llega uno más nuevo, el hilo vuelve a evaluarse.
CREATE TABLE IF NOT EXISTS ar_atendido (
  hilo TEXT PRIMARY KEY,
  desde TEXT NOT NULL,
  nota TEXT NOT NULL,
  asunto TEXT,
  grupo TEXT,
  creado TEXT NOT NULL
);
