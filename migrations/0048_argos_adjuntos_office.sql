-- ARGOS guarda también los Word, Excel y PowerPoint de los correos (antes solo los PDF).
-- office = 1: los adjuntos de Office de ese correo ya se revisaron (los correos antiguos se completan de a pocos).
ALTER TABLE ar_correo_texto ADD COLUMN office INTEGER;
