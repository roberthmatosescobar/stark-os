-- 0.23 REACTOR · Historial de «Le debo a». PRIVADO.
-- La fecha en que empezó la deuda con una persona (la fecha del préstamo), para ordenar su historial.
-- NULL en deudas anteriores: se muestra la fecha en que la anotaste en REACTOR.
ALTER TABLE reactor_cuenta ADD COLUMN fecha_inicio TEXT;
