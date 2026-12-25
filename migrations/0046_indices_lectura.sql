-- 0.44.0 · Índices para no agotar el límite gratuito diario de lecturas de D1.
-- El 25/12 se superaron los 5 M de filas leídas: estas consultas recorrían tablas completas cada minuto.
-- ARGOS Mail: «¿qué uid de esta carpeta ya tengo?» (antes leía todos los correos).
CREATE INDEX IF NOT EXISTS ar_correo_carpeta ON ar_correo (buzon, carpeta, uid);
-- Correos por fecha (seguimiento y resúmenes).
CREATE INDEX IF NOT EXISTS ar_correo_fecha ON ar_correo (fecha);
-- Adjuntos por archivo.
CREATE INDEX IF NOT EXISTS ar_correo_adjunto_sha ON ar_correo_adjunto (sha);
-- Traslado de PDF a los almacenes (corre cada minuto): solo los que faltan mover.
CREATE INDEX IF NOT EXISTS ar_archivo_por_mover ON ar_archivo (sha) WHERE almacen IS NULL AND completo = 1;
