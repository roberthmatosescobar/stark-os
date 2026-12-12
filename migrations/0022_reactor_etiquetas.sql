-- 0.20.2 REACTOR · Etiquetas «para quién». PRIVADO.
-- Un gasto conserva su categoría (Pasajes, Gustos…) y además puede llevar una etiqueta (Benji, Pareja…) para saber
-- cuánto cuesta en total cada persona o plan, sin contar nada dos veces.

CREATE TABLE reactor_etiqueta (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  archivada INTEGER NOT NULL DEFAULT 0,
  creado TEXT NOT NULL
);

ALTER TABLE reactor_movimiento ADD COLUMN etiqueta_id TEXT;
ALTER TABLE reactor_compromiso ADD COLUMN etiqueta_id TEXT;   -- sus pagos se etiquetan solos

CREATE INDEX reactor_mov_etiqueta ON reactor_movimiento (etiqueta_id, fecha);
