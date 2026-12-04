-- Datos de prueba (fixtures) de la versión 0.1. No son noticias reales.

CREATE TABLE IF NOT EXISTS fixture_public (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  category TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fixture_private (
  id TEXT PRIMARY KEY,
  note TEXT NOT NULL
);

INSERT OR IGNORE INTO fixture_public (id, title, summary, category) VALUES
  ('fx-pub-1', 'Fixture de prueba · Edición del día', 'Este recurso público demuestra que la API pública responde sin sesión. Las noticias reales llegan en la versión 0.2.', 'Tecnología · IA');

INSERT OR IGNORE INTO fixture_private (id, note) VALUES
  ('fx-priv-1', 'FIXTURE-PRIVADO-0.1 · Si ves este texto, tu passkey te dio acceso a datos protegidos.');
