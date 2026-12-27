-- 0.56 Presupuesto de avisos y Brújula. Los pendientes pueden llevar uno de los 7 frentes; los avisos no urgentes que no
-- caben en el presupuesto o caen en horas de silencio se guardan y llegan juntos en el siguiente briefing.
ALTER TABLE aviso ADD COLUMN frente TEXT;
CREATE TABLE av_envio (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fecha TEXT NOT NULL,
  clase TEXT NOT NULL,
  estado TEXT NOT NULL,
  titulo TEXT NOT NULL,
  mensaje TEXT NOT NULL,
  click TEXT,
  creado TEXT NOT NULL,
  entregado TEXT
);
CREATE INDEX av_envio_fecha ON av_envio (fecha, estado);
