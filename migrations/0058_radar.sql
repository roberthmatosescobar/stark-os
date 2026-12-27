-- 0.58 Radar de preguntas y control de calidad (Fase B · B2).
CREATE TABLE rq_pregunta (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  texto TEXT NOT NULL,
  fuente TEXT NOT NULL,
  captura_id INTEGER,
  tema TEXT,
  veces INTEGER NOT NULL DEFAULT 1,
  estado TEXT NOT NULL DEFAULT 'abierta',
  idea_id INTEGER,
  frente TEXT,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE INDEX rq_pregunta_estado ON rq_pregunta (estado, veces);
-- Las preguntas ya confirmadas en la bandeja pasan al radar.
INSERT INTO rq_pregunta (texto, fuente, captura_id, frente, creado, actualizado)
  SELECT titulo, 'captura', id, frente, creado, actualizado FROM cp_entrada WHERE tipo = 'pregunta' AND estado = 'confirmada';
ALTER TABLE ex_pieza ADD COLUMN evaluacion TEXT;
