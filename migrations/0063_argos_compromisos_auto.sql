-- 0.69 · Compromisos automáticos (Entrega A). Gemini lee los correos de empresas y PROPONE compromisos; ninguno cuenta
-- hasta que el dueño lo confirma. Estado nuevo 'propuesto' (no aparece en seguimiento ni en la web) y 'descartado'.
ALTER TABLE ar_obligacion ADD COLUMN origen TEXT;         -- manual | correo
ALTER TABLE ar_obligacion ADD COLUMN correo_id TEXT;      -- ar_correo.id del que salió la propuesta
CREATE INDEX IF NOT EXISTS ar_obl_correo ON ar_obligacion (correo_id);
-- Correos ya revisados (con o sin compromiso), para no volver a gastar cuota en ellos.
CREATE TABLE IF NOT EXISTS ar_correo_analizado (
  correo_id TEXT PRIMARY KEY,
  fecha TEXT NOT NULL,            -- día de Lima en que se revisó
  propuestas INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ar_correo_analizado_fecha ON ar_correo_analizado (fecha);
