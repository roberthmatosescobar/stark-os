-- ARGOS · Propuestas comerciales de CAENE (las que enviamos) guardadas en versión liviana.
-- sha_original: huella del PDF tal como salió en el correo; bytes_original: su peso.
-- optimizado: 1 = se guarda la versión liviana; 0 = se revisó y no valía la pena (ya era liviano). NULL = no aplica / sin revisar.
ALTER TABLE ar_archivo ADD COLUMN sha_original TEXT;
ALTER TABLE ar_archivo ADD COLUMN bytes_original INTEGER;
ALTER TABLE ar_archivo ADD COLUMN optimizado INTEGER;
