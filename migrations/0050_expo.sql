-- EXPO · marca personal (privado, solo el dueño). Metas de red, calendario editorial, borradores que publica él,
-- camino a speaker (charlas, ensayos, eventos) y resultados de cada publicación (los anota él: LinkedIn no los da gratis).
CREATE TABLE ex_meta (
  id TEXT PRIMARY KEY,
  metrica TEXT NOT NULL,            -- contactos | seguidores | ...
  objetivo INTEGER NOT NULL,
  fecha TEXT NOT NULL,              -- AAAA-MM-DD
  creado TEXT NOT NULL
);
CREATE TABLE ex_registro (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  metrica TEXT NOT NULL,
  valor INTEGER NOT NULL,
  fecha TEXT NOT NULL,              -- AAAA-MM-DD
  creado TEXT NOT NULL
);
CREATE INDEX ex_registro_metrica ON ex_registro (metrica, fecha);
CREATE TABLE ex_pieza (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL,               -- semana_ia | libro_mes | post | articulo | infografia
  titulo TEXT NOT NULL,
  fecha TEXT NOT NULL,              -- fecha planificada AAAA-MM-DD
  estado TEXT NOT NULL DEFAULT 'pendiente', -- pendiente | borrador | listo | publicado | descartado
  origen_tipo TEXT,                 -- libro | idea | articulo | caso
  origen_id TEXT,
  nota TEXT NOT NULL DEFAULT '',
  borrador TEXT,
  enlace TEXT,
  publicado TEXT,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE UNIQUE INDEX ex_pieza_recurrente ON ex_pieza (tipo, fecha) WHERE tipo IN ('semana_ia', 'libro_mes');
CREATE INDEX ex_pieza_fecha ON ex_pieza (fecha);
CREATE TABLE ex_resultado (
  pieza_id INTEGER PRIMARY KEY,
  impresiones INTEGER,
  reacciones INTEGER,
  comentarios INTEGER,
  compartidos INTEGER,
  seguidores INTEGER,
  medido TEXT NOT NULL
);
CREATE TABLE ex_charla (
  id TEXT PRIMARY KEY,
  titulo TEXT NOT NULL,
  objetivo TEXT NOT NULL DEFAULT '',
  publico TEXT NOT NULL DEFAULT '',
  duracion INTEGER NOT NULL DEFAULT 30,   -- minutos
  estado TEXT NOT NULL DEFAULT 'idea',    -- idea | estructura | guion | ensayando | lista | dictada
  estructura TEXT,
  guion TEXT,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE TABLE ex_ensayo (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  charla_id TEXT NOT NULL,
  fecha TEXT NOT NULL,
  minutos INTEGER NOT NULL,
  nota INTEGER,                     -- 1 a 5, cómo te sentiste
  aprendizaje TEXT NOT NULL DEFAULT '',
  creado TEXT NOT NULL
);
CREATE INDEX ex_ensayo_charla ON ex_ensayo (charla_id, fecha);
CREATE TABLE ex_evento (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  organizacion TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'gremio',     -- gremio | universidad | empresa | evento | medio
  estado TEXT NOT NULL DEFAULT 'por_explorar', -- por_explorar | contactado | postulado | aceptado | dictado | descartado
  contacto TEXT NOT NULL DEFAULT '',
  fecha TEXT,                       -- fecha del evento o del próximo paso
  nota TEXT NOT NULL DEFAULT '',
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
