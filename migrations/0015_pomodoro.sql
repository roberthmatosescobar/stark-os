-- 0.12 Pomodoro y Reportes de ARC. PRIVADO.

-- Pomodoros estimados por pendiente (como en Focus To-Do).
ALTER TABLE aviso ADD COLUMN pomodoros INTEGER NOT NULL DEFAULT 0;

-- Cada bloque de enfoque o de descanso. Solo puede haber uno en curso.
CREATE TABLE pomodoro (
  id TEXT PRIMARY KEY,
  aviso_id TEXT,                         -- pendiente de ARC (NULL = enfoque libre)
  tema TEXT,                             -- copia del tema, para los reportes aunque el pendiente se borre
  titulo TEXT,                           -- copia del título, por la misma razón
  tipo TEXT NOT NULL CHECK (tipo IN ('enfoque', 'descanso')),
  minutos INTEGER NOT NULL,              -- duración prevista
  inicio TEXT NOT NULL,
  fin_previsto TEXT NOT NULL,
  fin TEXT,                              -- fin real
  estado TEXT NOT NULL DEFAULT 'en_curso' CHECK (estado IN ('en_curso', 'completado', 'cancelado')),
  aviso_fin TEXT,                        -- aviso de Telegram que suena al terminar
  creado TEXT NOT NULL
);
CREATE INDEX pomodoro_estado ON pomodoro(estado, fin_previsto);
CREATE INDEX pomodoro_inicio ON pomodoro(inicio);
CREATE INDEX pomodoro_aviso ON pomodoro(aviso_id);

-- Ajustes: duraciones y meta semanal de enfoque (en minutos; 0 = sin meta).
CREATE TABLE pomodoro_ajustes (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enfoque INTEGER NOT NULL DEFAULT 25,
  descanso_corto INTEGER NOT NULL DEFAULT 5,
  descanso_largo INTEGER NOT NULL DEFAULT 15,
  cada INTEGER NOT NULL DEFAULT 4,
  meta_semanal INTEGER NOT NULL DEFAULT 0,
  actualizado TEXT NOT NULL
);
INSERT INTO pomodoro_ajustes (id, actualizado) VALUES (1, '2026-12-11T00:00:00.000Z');
