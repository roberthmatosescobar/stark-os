-- ARGOS 0.34 · Memoria comercial, contractual y documental de CAENE. PRIVADO (solo el dueño, con passkey).
-- Los datos reales nunca están en el repositorio: llegan por el importador de la app desde el paquete del dueño.

-- Comprobantes electrónicos (facturas y notas de crédito). Clave única: emisor + serie + número (en el id).
CREATE TABLE ar_comprobante (
  id TEXT PRIMARY KEY,            -- CC-E001-324 · CC-NC-E001-12
  emisor TEXT NOT NULL,           -- HIST | CC | CEE
  tipo TEXT NOT NULL,             -- FE | NC
  fecha TEXT NOT NULL,            -- emisión AAAA-MM-DD
  ruc TEXT NOT NULL,
  cliente TEXT NOT NULL,
  grupo TEXT NOT NULL,            -- grupo comercial (puede reunir varios RUC)
  clase TEXT NOT NULL,            -- organizacion | persona
  moneda TEXT NOT NULL,           -- PEN | USD
  total_c INTEGER NOT NULL,       -- céntimos, moneda de origen
  igv_c INTEGER NOT NULL,
  referencia TEXT,                -- factura que modifica una NC
  archivo_sha TEXT,               -- PDF original
  fuente TEXT NOT NULL,           -- paquete | sire | manual
  importacion_id TEXT,
  creado TEXT NOT NULL
);
CREATE INDEX ar_comp_grupo ON ar_comprobante (grupo, fecha);
CREATE INDEX ar_comp_fecha ON ar_comprobante (fecha);
CREATE INDEX ar_comp_ref ON ar_comprobante (referencia);

-- Archivos originales por huella. El contenido va por partes (D1 limita el tamaño de cada fila).
CREATE TABLE ar_archivo (
  sha TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  partes INTEGER NOT NULL,
  completo INTEGER NOT NULL DEFAULT 0,
  origen TEXT NOT NULL,           -- paquete | correo | manual
  creado TEXT NOT NULL
);
CREATE TABLE ar_archivo_parte (
  sha TEXT NOT NULL,
  n INTEGER NOT NULL,
  datos BLOB NOT NULL,
  PRIMARY KEY (sha, n)
);

-- Organizaciones (ficha): datos que no vienen de SUNAT. La clave es el grupo comercial.
CREATE TABLE ar_org (
  grupo TEXT PRIMARY KEY,
  nombre_comercial TEXT,
  sector TEXT,
  categoria TEXT,                 -- Platino | Oro | Plata (como en tu Notion)
  tipo TEXT,                      -- empresa | universidad | gremio | institucion | persona
  notas TEXT,
  actualizado TEXT NOT NULL
);

-- Documentos del expediente: contratos, propuestas, actas, OC, HES, convenios, adendas, comunicaciones.
CREATE TABLE ar_documento (
  id TEXT PRIMARY KEY,
  grupo TEXT NOT NULL,
  tipo TEXT NOT NULL,             -- contrato | propuesta | adenda | convenio | oc | os | hes | acta | cotizacion | comunicacion | otro
  titulo TEXT NOT NULL,
  estado TEXT NOT NULL,           -- propuesto | negociado | firmado | observado | pendiente | citado
  fecha TEXT,
  vigencia_desde TEXT,
  vigencia_hasta TEXT,
  renovacion_automatica INTEGER,
  monto_c INTEGER,
  moneda TEXT,
  numero TEXT,                    -- n.° de OC, HES, contrato
  comprobante_id TEXT,            -- factura que lo cita
  archivo_sha TEXT,
  fuente TEXT NOT NULL,           -- de dónde sale (correo, factura, paquete…)
  notas TEXT,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE INDEX ar_doc_grupo ON ar_documento (grupo, fecha);

-- Compromisos de ambas partes (cobros, entregables, preavisos, beneficios no monetarios).
CREATE TABLE ar_obligacion (
  id TEXT PRIMARY KEY,
  grupo TEXT NOT NULL,
  documento_id TEXT,
  parte TEXT NOT NULL,            -- caene | contraparte
  tipo TEXT NOT NULL,             -- cobro | entregable | beneficio | preaviso | renovacion | documento | seguimiento
  descripcion TEXT NOT NULL,
  fecha TEXT,
  monto_c INTEGER,
  moneda TEXT,
  estado TEXT NOT NULL,           -- pendiente | cumplido | sin_verificar | anulado
  evidencia TEXT,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE INDEX ar_obl_fecha ON ar_obligacion (estado, fecha);

-- Contactos con su fuente (nunca inventados).
CREATE TABLE ar_contacto (
  id TEXT PRIMARY KEY,
  grupo TEXT NOT NULL,
  nombre TEXT NOT NULL,
  cargo TEXT,
  correo TEXT,
  telefono TEXT,
  fuente TEXT NOT NULL,
  notas TEXT,
  creado TEXT NOT NULL
);
CREATE INDEX ar_contacto_grupo ON ar_contacto (grupo);

-- Cada importación, con lo que trajo; y lo que quedó por revisar.
CREATE TABLE ar_importacion (
  id TEXT PRIMARY KEY,
  momento TEXT NOT NULL,
  fuente TEXT NOT NULL,
  corte TEXT,
  filas INTEGER NOT NULL,
  nuevos INTEGER NOT NULL,
  repetidos INTEGER NOT NULL,
  conflictos INTEGER NOT NULL,
  detalle TEXT
);
CREATE TABLE ar_revision (
  id TEXT PRIMARY KEY,
  momento TEXT NOT NULL,
  documento TEXT NOT NULL,
  motivo TEXT NOT NULL,
  resuelto INTEGER NOT NULL DEFAULT 0
);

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
