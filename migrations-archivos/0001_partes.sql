-- Almacén de PDF de ARGOS (una de varias bases D1 gratuitas de 500 MB): solo los trozos de cada archivo.
-- Los datos del archivo (nombre, tamaño, en qué almacén está) siguen en la base principal (ar_archivo).
CREATE TABLE ar_archivo_parte (
  sha TEXT NOT NULL,
  n INTEGER NOT NULL,
  datos BLOB NOT NULL,
  PRIMARY KEY (sha, n)
);
