-- REACTOR · pagos desde una foto por Telegram (0.44).
-- La foto NO se guarda: solo lo que se leyó de ella y lo que el usuario eligió, mientras confirma.
CREATE TABLE reactor_foto (
  id TEXT PRIMARY KEY,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL,
  estado TEXT NOT NULL,          -- 'borrador' | 'guardado' | 'descartado'
  datos TEXT NOT NULL,           -- JSON: lectura, elecciones, opciones de los botones, mensaje de la ficha
  esperando TEXT,                -- 'monto' | 'fecha' | 'concepto' cuando se pidió un dato por texto
  movimiento_id TEXT
);
CREATE INDEX reactor_foto_estado ON reactor_foto (estado, actualizado);
