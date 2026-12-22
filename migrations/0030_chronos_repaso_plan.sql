-- 0.29 Chronos · repaso espaciado de tarjetas y plan de 30 días enviado a ARC. PRIVADO.

-- Estado de cada tarjeta en el repaso. La clave es el paquete (no el libro) para que sobreviva a enlaces y migraciones.
CREATE TABLE ch_repaso (
  id TEXT PRIMARY KEY,                 -- paquete_id|tarjeta_id
  paquete_id TEXT NOT NULL,
  tarjeta_id TEXT NOT NULL,
  intervalo INTEGER NOT NULL,          -- días hasta el próximo repaso
  facilidad REAL NOT NULL,
  repeticiones INTEGER NOT NULL,       -- aciertos seguidos desde el último fallo
  lapsos INTEGER NOT NULL,             -- veces que la olvidaste
  vence TEXT NOT NULL,                 -- AAAA-MM-DD en Lima
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE INDEX ch_repaso_vence ON ch_repaso (vence);

-- Cada respuesta queda registrada: la medición de recuerdo se calcula de aquí (sin ayuda / intentos).
CREATE TABLE ch_intento (
  id TEXT PRIMARY KEY,                 -- id del cliente: un doble toque no duplica
  paquete_id TEXT NOT NULL,
  tarjeta_id TEXT NOT NULL,
  resultado TEXT NOT NULL,             -- sin_ayuda | con_duda | fallo
  creado TEXT NOT NULL
);
CREATE INDEX ch_intento_creado ON ch_intento (creado);

-- Pasos del plan de un libro ya enviados a ARC (repetir el envío no duplica pendientes).
CREATE TABLE ch_plan (
  id TEXT PRIMARY KEY,                 -- paquete_id|paso_id
  paquete_id TEXT NOT NULL,
  paso_id TEXT NOT NULL,
  aviso_id TEXT NOT NULL,
  evento TEXT,
  creado TEXT NOT NULL
);
