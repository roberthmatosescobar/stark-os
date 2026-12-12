-- 0.16.1 Laboratorio de voz: el momento de cada pausa (inicio y fin, en ms desde el comienzo de la grabación),
-- para mostrar dónde ocurrieron y escuchar ese punto. Solo números: el audio sigue sin guardarse en el servidor.
ALTER TABLE voz_grabacion ADD COLUMN pausas_detalle TEXT;
