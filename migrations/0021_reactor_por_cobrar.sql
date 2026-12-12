-- 0.20.1 REACTOR · Por cobrar. PRIVADO.
-- Dinero que te deben o que esperas cobrar (una parte del sueldo, un extra). No suma a tu Disponible hasta que lo
-- cobras: «Ya me pagaron» lo convierte en un ingreso. Se admite cobrar por partes.

CREATE TABLE reactor_por_cobrar (
  id TEXT PRIMARY KEY,
  creado TEXT NOT NULL,
  concepto TEXT NOT NULL,                -- de quién o por qué: «CAENE · resto del sueldo»
  monto INTEGER NOT NULL CHECK (monto > 0), -- céntimos que faltan cobrar
  fecha_esperada TEXT,                   -- YYYY-MM-DD si la sabes
  estado TEXT NOT NULL,                  -- 'pendiente' | 'cobrado' | 'anulado'
  cobrado_total INTEGER NOT NULL DEFAULT 0, -- céntimos ya cobrados (si fue por partes)
  actualizado TEXT NOT NULL
);

ALTER TABLE reactor_movimiento ADD COLUMN por_cobrar_id TEXT;
