-- ARGOS 0.35 · ARGOS Mail, seguimiento por responsable y bot de ARGOS.

-- ARGOS Mail: correos empresariales que trae el lector de la laptop (solo lectura en SiteGround, sin marcar leídos).
-- Solo se guarda lo empresarial: encabezados, un extracto corto y los adjuntos relevantes (por huella en ar_archivo).
CREATE TABLE ar_correo (
  id TEXT PRIMARY KEY,            -- buzon|carpeta|uid
  buzon TEXT NOT NULL,
  responsable TEXT,               -- dueño del buzón (nombre corto del socio)
  carpeta TEXT NOT NULL,
  uid INTEGER NOT NULL,
  message_id TEXT,
  in_reply_to TEXT,
  hilo TEXT NOT NULL,             -- asunto normalizado + dominio externo
  direccion TEXT NOT NULL,        -- entrante | saliente
  fecha TEXT NOT NULL,            -- ISO
  de_nombre TEXT,
  de_correo TEXT,
  para TEXT,                      -- JSON
  dominio TEXT,                   -- dominio externo principal
  grupo TEXT,                     -- organización enlazada (si se reconoce)
  asunto TEXT,
  extracto TEXT,
  etiquetas TEXT,                 -- JSON: oc, hes, contrato, factura, pago…
  masivo INTEGER NOT NULL DEFAULT 0,
  creado TEXT NOT NULL
);
CREATE UNIQUE INDEX ar_correo_msg ON ar_correo (buzon, message_id);
CREATE INDEX ar_correo_hilo ON ar_correo (hilo, fecha);
CREATE INDEX ar_correo_grupo ON ar_correo (grupo, fecha);
CREATE TABLE ar_correo_adjunto (
  correo_id TEXT NOT NULL,
  sha TEXT NOT NULL,
  nombre TEXT NOT NULL,
  mime TEXT,
  bytes INTEGER,
  PRIMARY KEY (correo_id, sha)
);
-- Dominio de correo → organización (se aprende de los contactos y se puede corregir).
CREATE TABLE ar_dominio (
  dominio TEXT PRIMARY KEY,
  grupo TEXT NOT NULL,
  fuente TEXT NOT NULL
);
-- Cada corrida del lector: lo que revisó y si todo quedó sin cambios de lectura.
CREATE TABLE ar_mail_corrida (
  id TEXT PRIMARY KEY,
  inicio TEXT NOT NULL,
  fin TEXT,
  estado TEXT NOT NULL,           -- en_curso | ok | sesion_vencida | error | alerta_lectura
  detalle TEXT
);
-- Responsable de CAENE de cada compromiso (para saber quién está atrasado).
ALTER TABLE ar_obligacion ADD COLUMN responsable TEXT;
-- Avisos ya enviados por el bot de ARGOS (para no repetir el resumen del día ni un aviso escalonado).
CREATE TABLE ar_bot_envio (
  clave TEXT PRIMARY KEY,
  momento TEXT NOT NULL
);
