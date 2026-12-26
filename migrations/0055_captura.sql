-- 0.55 Captura rápida, cierre del día y bitácora de logros. Todo es privado y nada se guarda en su destino sin confirmación.
CREATE TABLE cp_entrada (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  texto TEXT NOT NULL,
  origen TEXT NOT NULL,
  tipo TEXT NOT NULL,
  titulo TEXT NOT NULL,
  frente TEXT,
  cuando TEXT,
  estado TEXT NOT NULL DEFAULT 'pendiente',
  destino TEXT,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE INDEX cp_entrada_estado ON cp_entrada (estado, creado);
CREATE TABLE bt_logro (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fecha TEXT NOT NULL,
  titulo TEXT NOT NULL,
  detalle TEXT,
  frente TEXT NOT NULL,
  prueba TEXT,
  origen TEXT NOT NULL,
  creado TEXT NOT NULL
);
CREATE INDEX bt_logro_fecha ON bt_logro (fecha);
