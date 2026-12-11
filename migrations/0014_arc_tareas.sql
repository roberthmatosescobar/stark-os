-- 0.11 ARC al estilo Focus To-Do: prioridad, pendientes sin fecha («Algún día»), fecha de completado y subtareas. PRIVADO.
-- SQLite no permite quitar NOT NULL de una columna: la tabla aviso se reconstruye conservando todas sus filas.

CREATE TABLE aviso_nueva (
  id TEXT PRIMARY KEY,
  origen TEXT NOT NULL CHECK (origen IN ('arc', 'academia', 'sistema')),
  canal TEXT NOT NULL CHECK (canal IN ('telegram', 'ntfy')),
  tema TEXT CHECK (tema IN ('personal', 'estudios', 'corpcaene', 'caeneeducacion', 'ele')),
  titulo TEXT NOT NULL,
  detalle TEXT,                         -- nota u observaciones
  evento TEXT,                          -- hora del compromiso; NULL = sin fecha («Algún día»)
  previos TEXT NOT NULL DEFAULT '[]',
  programado TEXT,                      -- próxima entrega; NULL = no hay nada que enviar
  estado TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente', 'enviando', 'enviado', 'confirmado', 'cancelado', 'fallido')),
  intentos INTEGER NOT NULL DEFAULT 0,
  ultimo_error TEXT,
  confirmar INTEGER NOT NULL DEFAULT 0,
  repetir TEXT,
  bloqueado_hasta TEXT,
  enviado TEXT,
  ultimo_tipo TEXT,
  respondido TEXT,
  respaldo TEXT,
  telegram_msg INTEGER,
  prioridad INTEGER NOT NULL DEFAULT 0 CHECK (prioridad BETWEEN 0 AND 3), -- 0 sin, 1 baja, 2 media, 3 alta
  completado TEXT,                      -- cuándo lo marcaste como hecho (vista «Completados»)
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL,
  CHECK (evento IS NOT NULL OR repetir IS NULL)
);

INSERT INTO aviso_nueva (id, origen, canal, tema, titulo, detalle, evento, previos, programado, estado, intentos, ultimo_error, confirmar,
  repetir, bloqueado_hasta, enviado, ultimo_tipo, respondido, respaldo, telegram_msg, prioridad, completado, creado, actualizado)
SELECT id, origen, canal, tema, titulo, detalle, evento, previos, programado, estado, intentos, ultimo_error, confirmar,
  repetir, bloqueado_hasta, enviado, ultimo_tipo, respondido, respaldo, telegram_msg, 0,
  CASE WHEN estado = 'confirmado' THEN COALESCE(respondido, actualizado) END, creado, actualizado
FROM aviso;

DROP TABLE aviso;
ALTER TABLE aviso_nueva RENAME TO aviso;
CREATE INDEX aviso_cola ON aviso(estado, programado);
CREATE INDEX aviso_completado ON aviso(origen, completado);

-- Subtareas: una lista para marcar dentro de cada pendiente.
CREATE TABLE aviso_subtarea (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  aviso_id TEXT NOT NULL,
  texto TEXT NOT NULL,
  hecho INTEGER NOT NULL DEFAULT 0,
  orden INTEGER NOT NULL DEFAULT 0,
  creado TEXT NOT NULL
);
CREATE INDEX aviso_subtarea_aviso ON aviso_subtarea(aviso_id, orden);
