-- ARGOS 0.38 · Los PDF salen de la base principal (tope gratuito de 500 MB) a almacenes D1 aparte.
-- almacen: 1..4 = base «stark-os-archivos-N»; NULL = todavía en la base principal (se mueven solos, de a pocos).
-- Sin índice nuevo a propósito: la base principal puede estar llena y este cambio debe ocupar lo mínimo.
ALTER TABLE ar_archivo ADD COLUMN almacen INTEGER;
