-- ARGOS 0.35.1 · Cargo y teléfono de los contactos con su fuente: de la firma del correo más reciente o ingresado a mano.
ALTER TABLE ar_contacto ADD COLUMN cargo_fuente TEXT;
ALTER TABLE ar_contacto ADD COLUMN cargo_fecha TEXT;   -- fecha del correo de donde salió (para quedarse con el más reciente)
ALTER TABLE ar_contacto ADD COLUMN cargo_manual INTEGER NOT NULL DEFAULT 0; -- 1: lo puso el dueño; las firmas ya no lo cambian
CREATE INDEX ar_contacto_correo ON ar_contacto (correo);
