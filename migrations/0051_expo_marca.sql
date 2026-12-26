-- EXPO 0.50 · marca personal con método: pilares y tesis, cadencia lunes/jueves, newsletter mensual, red de personas
-- (referentes, aliados, periodistas, organizadores), comentarios hechos, banco de historias, Índice de Adopción de IA
-- Empresarial (encuesta propia), convocatorias, medios, perfil de LinkedIn, carruseles, resultados de negocio y escalera
-- de speaker (versiones de la charla, dictados con testimonios). Solo tablas: los datos del dueño van a su base privada.

CREATE TABLE ex_pilar (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  tesis TEXT NOT NULL DEFAULT '',     -- su postura en una frase
  orden INTEGER NOT NULL DEFAULT 0,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);

ALTER TABLE ex_pieza ADD COLUMN pilar TEXT;
ALTER TABLE ex_pieza ADD COLUMN carrusel TEXT;           -- JSON: diapositivas
ALTER TABLE ex_pieza ADD COLUMN publicado_ts TEXT;       -- momento exacto (hora dorada)
ALTER TABLE ex_pieza ADD COLUMN aviso_dorada TEXT;
ALTER TABLE ex_pieza ADD COLUMN aviso_resultado TEXT;
DROP INDEX ex_pieza_recurrente;
CREATE UNIQUE INDEX ex_pieza_recurrente ON ex_pieza (tipo, fecha) WHERE tipo IN ('semana_ia', 'libro_mes', 'criterio', 'newsletter');

ALTER TABLE ex_resultado ADD COLUMN guardados INTEGER;
ALTER TABLE ex_resultado ADD COLUMN envios INTEGER;
ALTER TABLE ex_resultado ADD COLUMN visitas_perfil INTEGER;

CREATE TABLE ex_oportunidad (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL,                 -- conversacion | invitacion_charla | cliente | medio | otro
  descripcion TEXT NOT NULL,
  pieza_id INTEGER,
  fecha TEXT NOT NULL,
  creado TEXT NOT NULL
);

CREATE TABLE ex_persona (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL,
  rol TEXT NOT NULL DEFAULT '',       -- cargo y organización
  tipo TEXT NOT NULL DEFAULT 'referente', -- referente | aliado | periodista | organizador
  enlace TEXT,
  nota TEXT NOT NULL DEFAULT '',
  ultimo_contacto TEXT,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);

CREATE TABLE ex_comentario (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  persona_id INTEGER,
  nota TEXT NOT NULL DEFAULT '',
  fecha TEXT NOT NULL,
  creado TEXT NOT NULL
);
CREATE INDEX ex_comentario_fecha ON ex_comentario (fecha);

CREATE TABLE ex_historia (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  titulo TEXT NOT NULL,
  que_paso TEXT NOT NULL DEFAULT '',
  aprendizaje TEXT NOT NULL DEFAULT '',
  pilar TEXT,
  fecha TEXT,
  usada INTEGER NOT NULL DEFAULT 0,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);

CREATE TABLE ex_convocatoria (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL,
  organizador TEXT NOT NULL DEFAULT '',
  fecha_limite TEXT,
  fecha_evento TEXT,
  enlace TEXT,
  estado TEXT NOT NULL DEFAULT 'abierta', -- abierta | postulada | aceptada | rechazada | vencida
  nota TEXT NOT NULL DEFAULT '',
  aviso7 TEXT,
  aviso1 TEXT,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);

CREATE TABLE ex_medio (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  medio TEXT NOT NULL,
  contacto TEXT NOT NULL DEFAULT '',
  seccion TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'por_contactar', -- por_contactar | propuesta_enviada | aceptado | publicado | descartado
  tema TEXT NOT NULL DEFAULT '',
  propuesta TEXT,
  fecha TEXT,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);

ALTER TABLE ex_charla ADD COLUMN versiones TEXT;         -- JSON {"15": "...", "45": "..."}

CREATE TABLE ex_dictado (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  charla_id TEXT NOT NULL,
  fecha TEXT NOT NULL,
  lugar TEXT NOT NULL,
  asistentes INTEGER,
  testimonio TEXT NOT NULL DEFAULT '',
  testimonio_autor TEXT NOT NULL DEFAULT '',
  grabacion TEXT,
  nota TEXT NOT NULL DEFAULT '',
  creado TEXT NOT NULL
);

CREATE TABLE ex_encuesta (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'diseno', -- diseno | recoleccion | analisis | publicado
  preguntas TEXT NOT NULL DEFAULT '[]',  -- JSON [{texto, tipo: escala|opcion|texto, dimension, opciones}]
  formulario TEXT,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE TABLE ex_respuesta (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  encuesta_id TEXT NOT NULL,
  datos TEXT NOT NULL,                   -- JSON: respuestas en el orden de las preguntas
  creado TEXT NOT NULL
);
CREATE INDEX ex_respuesta_encuesta ON ex_respuesta (encuesta_id);

CREATE TABLE ex_ajuste (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
