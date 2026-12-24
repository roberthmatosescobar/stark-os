-- ARGOS 0.36 · Cobranza con evidencia. Una factura emitida NO es una factura cobrada: solo cuenta lo que tiene evidencia.

-- Texto de cada PDF (facturas del paquete y adjuntos de correo), extraído en tu navegador o en la laptop.
-- Se guarda para poder volver a leerlo si mejoran las reglas, sin descargar nada de nuevo.
CREATE TABLE ar_archivo_texto (
  sha TEXT PRIMARY KEY,
  texto TEXT NOT NULL,
  clase TEXT,                     -- factura | detraccion | aviso_pago | otro
  extraido TEXT NOT NULL
);

-- Lo que dice el PDF de la propia factura (dato real del comprobante): forma de pago, vencimiento y detracción.
ALTER TABLE ar_comprobante ADD COLUMN forma_pago TEXT;       -- contado | credito
ALTER TABLE ar_comprobante ADD COLUMN vencimiento TEXT;      -- última cuota, AAAA-MM-DD
ALTER TABLE ar_comprobante ADD COLUMN detraccion_c INTEGER;  -- céntimos en soles (la detracción siempre es en soles)
ALTER TABLE ar_comprobante ADD COLUMN neto_c INTEGER;        -- monto neto pendiente de pago, moneda de la factura

-- Evidencias de cobro. Cada una dice de dónde sale; las dudosas quedan «por confirmar» hasta que tú decidas.
CREATE TABLE ar_cobro (
  id TEXT PRIMARY KEY,
  comprobante_id TEXT NOT NULL,
  tipo TEXT NOT NULL,             -- detraccion | pago | programado | manual
  monto_c INTEGER,                -- céntimos (null si el aviso no trae monto)
  moneda TEXT,
  fecha TEXT,                     -- AAAA-MM-DD del depósito o pago
  referencia TEXT,                -- n.° de constancia u operación
  confianza TEXT NOT NULL,        -- alta | media
  estado TEXT NOT NULL,           -- detectado | confirmado | descartado
  archivo_sha TEXT,
  correo_id TEXT,
  fuente TEXT NOT NULL,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE INDEX ar_cobro_comp ON ar_cobro (comprobante_id);
