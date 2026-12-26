-- STARK OS 0.53 · Ritmo diario: rutina de mañana guiada, tres metas del día (aprender, probar, mostrar), briefing con
-- carga y disponibilidad, y agenda suscribible en el iPhone. El contenido personal lo carga el dueño desde la app.

-- Un registro por día (fecha de Lima): pasos de la rutina hechos, metas, briefing armado y utilidad de cada tarjeta.
CREATE TABLE rt_dia (
  fecha TEXT PRIMARY KEY,                    -- AAAA-MM-DD en Lima
  rutina TEXT NOT NULL DEFAULT '[]',         -- ids de pasos hechos
  manana_completa INTEGER NOT NULL DEFAULT 0,
  metas TEXT,                                -- [{tipo, texto, enlace, hecha, editada}]
  briefing TEXT,                             -- tarjetas armadas ese día
  util TEXT NOT NULL DEFAULT '{}',           -- {tarjeta: 1 | -1}
  avisado TEXT,                              -- hora en que salió el aviso del briefing
  actualizado TEXT NOT NULL
);

-- Ajustes del ritmo: hora del briefing, disponibilidad, pasos de la rutina y versión del enlace de la agenda.
CREATE TABLE rt_ajuste (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
