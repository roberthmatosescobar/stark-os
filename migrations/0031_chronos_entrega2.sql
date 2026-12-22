-- 0.30 Chronos · entrega 2: aplicación verificada (resultado y evidencia) y origen de las notas (Kindle). PRIVADO.
ALTER TABLE ch_nota ADD COLUMN verificada TEXT;   -- instante en que marcaste la aplicación como verificada
ALTER TABLE ch_nota ADD COLUMN resultado TEXT;    -- qué pasó al aplicarlo
ALTER TABLE ch_nota ADD COLUMN evidencia TEXT;    -- cómo lo sabes (dato, documento, conversación)
ALTER TABLE ch_nota ADD COLUMN origen TEXT;       -- null = escrita en la app; 'kindle' = importada
