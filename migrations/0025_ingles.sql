-- 0.24 Stark English Academy. PRIVADO.
-- El contenido de las lecciones vive solo en D1 y en el repositorio privado (academia/ingles/*.json), nunca aquí.
-- El audio de las grabaciones se queda en el iPhone: aquí solo van el texto transcrito y las mediciones.

CREATE TABLE in_leccion (
  id TEXT NOT NULL,                      -- ENG-A1-001
  version TEXT NOT NULL,
  titulo TEXT NOT NULL,
  nivel TEXT NOT NULL,
  semana INTEGER NOT NULL,
  dia INTEGER NOT NULL,
  minutos INTEGER NOT NULL,
  contenido TEXT NOT NULL,               -- JSON íntegro, ya validado
  vigente INTEGER NOT NULL DEFAULT 1,
  importado TEXT NOT NULL,
  PRIMARY KEY (id, version)
);

CREATE TABLE in_fuente (
  archivo TEXT PRIMARY KEY,
  sha TEXT NOT NULL,
  leccion_id TEXT,
  version TEXT,
  resultado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);

-- Estado de cada actividad: dónde quedaste (ítem), tu borrador y si la terminaste.
CREATE TABLE in_progreso (
  leccion_id TEXT NOT NULL,
  actividad_id TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'en_curso',  -- 'en_curso' | 'hecha'
  item INTEGER NOT NULL DEFAULT 0,
  borrador TEXT,
  datos TEXT,                               -- JSON pequeño de la actividad (p. ej. frases de shadowing hechas)
  actualizado TEXT NOT NULL,
  PRIMARY KEY (leccion_id, actividad_id)
);

-- Cada respuesta. modo: primero (primera vez, sin ayuda) · asistido (con pista o solución) · posterior (ya lo habías intentado).
CREATE TABLE in_intento (
  id TEXT PRIMARY KEY,
  cliente_id TEXT NOT NULL UNIQUE,
  leccion_id TEXT NOT NULL,
  actividad_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  respuesta TEXT NOT NULL,
  correcto INTEGER,                          -- NULL = sin corrección automática
  modo TEXT NOT NULL,
  origen TEXT NOT NULL DEFAULT 'clase',      -- 'clase' | 'error' | 'tarjeta'
  fecha TEXT NOT NULL,                       -- día de Lima
  creado TEXT NOT NULL
);
CREATE INDEX in_intento_item ON in_intento(leccion_id, actividad_id, item_id);

-- Banco de errores: se cierra tras 2 aciertos autónomos en días distintos y se reabre si reincides.
CREATE TABLE in_error (
  id TEXT PRIMARY KEY,
  clave TEXT NOT NULL UNIQUE,                -- leccion|actividad|item
  leccion_id TEXT NOT NULL,
  actividad_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  habilidad TEXT NOT NULL,
  enunciado TEXT NOT NULL,
  esperado TEXT NOT NULL,
  ultima_respuesta TEXT NOT NULL,
  aciertos TEXT NOT NULL DEFAULT '[]',
  cerrado INTEGER NOT NULL DEFAULT 0,
  recurrencia INTEGER NOT NULL DEFAULT 1,
  siguiente TEXT NOT NULL,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);

-- Tarjetas de repaso espaciado (del español al inglés, escribiendo la respuesta).
CREATE TABLE in_tarjeta (
  id TEXT PRIMARY KEY,                       -- leccion|tarjeta
  leccion_id TEXT NOT NULL,
  es TEXT NOT NULL,
  en TEXT NOT NULL,                          -- JSON: respuestas aceptadas
  paso INTEGER NOT NULL DEFAULT 0,
  vence TEXT NOT NULL,
  introducida TEXT NOT NULL,
  ultima TEXT,
  aciertos INTEGER NOT NULL DEFAULT 0,
  fallos INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX in_tarjeta_vence ON in_tarjeta(vence);

-- Tiempo real: intervalos con la app abierta y en primer plano en una actividad. Se suman sin contar solapes.
CREATE TABLE in_sesion (
  id TEXT PRIMARY KEY,                       -- id del cliente (idempotente: el latido actualiza el fin)
  leccion_id TEXT NOT NULL,
  bloque_id TEXT NOT NULL,
  actividad_id TEXT NOT NULL,
  practica TEXT NOT NULL,
  habilidad TEXT NOT NULL,
  inicio TEXT NOT NULL,
  fin TEXT NOT NULL,
  fecha TEXT NOT NULL
);
CREATE INDEX in_sesion_fecha ON in_sesion(fecha);

-- Grabaciones: solo mediciones y texto. El audio queda en el iPhone.
CREATE TABLE in_toma (
  id TEXT PRIMARY KEY,
  cliente_id TEXT NOT NULL UNIQUE,
  leccion_id TEXT NOT NULL,
  actividad_id TEXT NOT NULL,
  item_id TEXT,
  ronda INTEGER,
  duracion_ms INTEGER NOT NULL,
  habla_ms INTEGER NOT NULL,
  pausas INTEGER NOT NULL,
  texto TEXT,
  palabras INTEGER,
  faltan TEXT,                               -- JSON: palabras clave que no aparecieron en la transcripción
  correccion TEXT,                           -- JSON de JARVIS, si la pediste
  creado TEXT NOT NULL
);

-- Inmersión (7 h por semana): registro manual de lo que escuchaste o leíste fuera de clase.
CREATE TABLE in_inmersion (
  id TEXT PRIMARY KEY,
  cliente_id TEXT NOT NULL UNIQUE,
  fecha TEXT NOT NULL,
  minutos INTEGER NOT NULL,
  tipo TEXT NOT NULL,                        -- escuchar | leer | ver | conversar
  detalle TEXT,
  creado TEXT NOT NULL
);
CREATE INDEX in_inmersion_fecha ON in_inmersion(fecha);

-- Dónde quedaste (para «Clase de hoy» y para volver exactamente al mismo punto).
CREATE TABLE in_cursor (
  clave TEXT PRIMARY KEY,                    -- 'actual'
  leccion_id TEXT NOT NULL,
  actividad_id TEXT NOT NULL,
  item INTEGER NOT NULL DEFAULT 0,
  actualizado TEXT NOT NULL
);
