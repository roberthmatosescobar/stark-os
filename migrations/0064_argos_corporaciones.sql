-- 0.71.1 · Grupos empresariales: una marca que factura con varias razones sociales (p. ej. una consultora y su estudio
-- de abogados). Las preguntas libres suman sus facturas como una sola organización. Los datos se cargan en producción.
CREATE TABLE IF NOT EXISTS ar_corporacion (
  nombre TEXT NOT NULL,           -- como la llamas (p. ej. «EY»)
  grupo TEXT NOT NULL,            -- organización de ARGOS que factura por ella
  fuente TEXT NOT NULL,
  creado TEXT NOT NULL,
  PRIMARY KEY (nombre, grupo)
);
