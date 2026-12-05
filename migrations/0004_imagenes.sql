-- 0.2: imagen de portada que publica el propio medio. La app nunca la pide al medio: la sirve el Worker.
ALTER TABLE articulo ADD COLUMN imagen TEXT;
