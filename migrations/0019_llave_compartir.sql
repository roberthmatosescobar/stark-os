-- 0.18 Llave del Atajo «STARK OS»: guarda enlaces en la bandeja sin abrir Safari ni pedir la passkey.
-- Solo se guarda el hash; la llave en claro se muestra una sola vez al crearla. Sirve ÚNICAMENTE para añadir
-- enlaces a la bandeja (no lee nada). Se cambia o se desactiva desde la bandeja, con la sesión de passkey.
CREATE TABLE llave_compartir (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  hash TEXT NOT NULL,
  creada TEXT NOT NULL,
  usada TEXT
);
