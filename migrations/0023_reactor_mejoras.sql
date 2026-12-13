-- 0.21 REACTOR · Mejoras de la semana de prueba. PRIVADO.
-- «Le debo a»: una deuda con una persona es una cuenta de tipo 'persona' (su saldo es lo que debes, como una tarjeta),
-- con una fecha meta opcional para terminar de pagarla.
ALTER TABLE reactor_cuenta ADD COLUMN fecha_meta TEXT;            -- YYYY-MM-DD; NULL: sin fecha meta

-- Pagos fijos con fecha que se mueve unos días (una junta que se paga el domingo más cercano a la quincena):
-- la cuota no se marca vencida hasta 7 días después de la fecha de referencia.
ALTER TABLE reactor_compromiso ADD COLUMN flexible INTEGER NOT NULL DEFAULT 0;
