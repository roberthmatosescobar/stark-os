-- Novedades normativas sobre IA en Perú detectadas en las ediciones (PÚBLICO: titulares de fuentes públicas).
-- Son candidatas a revisar; el diagrama de fases solo cambia tras verificar la norma en su fuente oficial.
CREATE TABLE normativa_novedad (
  url TEXT PRIMARY KEY,
  titulo TEXT NOT NULL,
  medio TEXT NOT NULL,
  publicado TEXT,
  fuente TEXT NOT NULL,
  detectado TEXT NOT NULL
);
CREATE INDEX normativa_novedad_detectado ON normativa_novedad(detectado DESC);
