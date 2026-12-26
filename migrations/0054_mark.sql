-- 0.54 MARK: entrenamiento. Solo datos del dueño, detrás de la passkey. La rutina se carga desde la consola de D1, nunca desde el código.
CREATE TABLE mk_ajuste (clave TEXT PRIMARY KEY, valor TEXT NOT NULL, actualizado TEXT NOT NULL);
CREATE TABLE mk_serie (
  fecha TEXT NOT NULL,
  ejercicio INTEGER NOT NULL,
  series TEXT NOT NULL DEFAULT '[]',
  hechas INTEGER NOT NULL DEFAULT 0,
  actualizado TEXT NOT NULL,
  PRIMARY KEY (fecha, ejercicio)
);
CREATE INDEX mk_serie_ejercicio ON mk_serie (ejercicio, fecha);
CREATE TABLE mk_sesion (fecha TEXT PRIMARY KEY, dia TEXT NOT NULL, lugar TEXT NOT NULL, series INTEGER NOT NULL DEFAULT 0, terminada TEXT NOT NULL);
CREATE TABLE mk_peso (fecha TEXT PRIMARY KEY, kg REAL NOT NULL, actualizado TEXT NOT NULL);
