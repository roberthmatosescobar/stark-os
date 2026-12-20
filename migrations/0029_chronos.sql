-- 0.28 Chronos · biblioteca y aprendizaje (entrega 1). PRIVADO: solo detrás de la passkey.
-- Nada se borra de verdad desde la app: archivar y borrar marcan una fecha y se pueden deshacer.

CREATE TABLE ch_libro (
  id TEXT PRIMARY KEY,                 -- CH-… (paquete) o L-… (registro manual)
  titulo TEXT NOT NULL,
  subtitulo TEXT,
  autor TEXT NOT NULL,
  edicion TEXT,
  isbn TEXT,
  idioma TEXT,
  area TEXT,
  etiquetas TEXT NOT NULL DEFAULT '[]',
  formato TEXT NOT NULL DEFAULT 'fisico',
  paginas_total INTEGER,
  pagina_actual INTEGER NOT NULL DEFAULT 0,
  ronda INTEGER NOT NULL DEFAULT 1,        -- 1 = primera lectura; cada relectura suma 1
  estado TEXT NOT NULL DEFAULT 'pendiente',
  paquete_id TEXT,                     -- paquete de conocimiento asociado (si existe)
  tiene_portada INTEGER NOT NULL DEFAULT 0,
  ultima_lectura TEXT,                 -- instante UTC de la última sesión
  archivado TEXT,
  borrado TEXT,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE INDEX ch_libro_isbn ON ch_libro (isbn);

CREATE TABLE ch_portada (
  id TEXT PRIMARY KEY,                 -- mismo id del libro
  mime TEXT NOT NULL,
  datos TEXT NOT NULL,                 -- base64 de la imagen
  bytes INTEGER NOT NULL,
  sha TEXT NOT NULL,
  actualizado TEXT NOT NULL
);

-- Diario de lectura: cada avance registrado es una sesión (de qué página a qué página, en qué lectura).
CREATE TABLE ch_sesion (
  id TEXT PRIMARY KEY,                 -- id del cliente: un doble toque no duplica
  libro_id TEXT NOT NULL,
  ronda INTEGER NOT NULL,
  desde INTEGER NOT NULL,
  hasta INTEGER NOT NULL,
  nota TEXT,
  creado TEXT NOT NULL
);
CREATE INDEX ch_sesion_libro ON ch_sesion (libro_id, creado);

CREATE TABLE ch_nota (
  id TEXT PRIMARY KEY,
  libro_id TEXT NOT NULL,
  tipo TEXT NOT NULL,                  -- nota | idea | cita | aplicacion | pregunta
  texto TEXT NOT NULL,
  pagina TEXT,
  borrado TEXT,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE INDEX ch_nota_libro ON ch_nota (libro_id, creado);

CREATE TABLE ch_coleccion (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  creado TEXT NOT NULL
);
CREATE TABLE ch_coleccion_libro (
  coleccion_id TEXT NOT NULL,
  libro_id TEXT NOT NULL,
  PRIMARY KEY (coleccion_id, libro_id)
);

-- Paquetes de conocimiento (repositorio privado o migración v1.5), sin la portada.
CREATE TABLE ch_paquete (
  id TEXT PRIMARY KEY,
  version TEXT NOT NULL,
  origen TEXT NOT NULL,                -- repositorio | v1.5 | respaldo
  datos TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE TABLE ch_fuente (
  archivo TEXT PRIMARY KEY,
  sha TEXT NOT NULL,
  paquete_id TEXT,
  version TEXT,
  resultado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);

-- Lo de v1.5 que Chronos aún no usa (posiciones, decisiones, perfil, revisiones…): se guarda tal cual para no perderlo.
CREATE TABLE ch_legado (
  id TEXT PRIMARY KEY,                 -- huella del archivo importado
  origen TEXT NOT NULL,
  datos TEXT NOT NULL,
  creado TEXT NOT NULL
);
