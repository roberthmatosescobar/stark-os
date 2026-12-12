-- 0.20 REACTOR · Finanzas personales (fase 1). PRIVADO.
-- Montos en céntimos enteros de sol (PEN). Fechas de calendario en hora de Lima (YYYY-MM-DD).
-- Sin datos de ejemplo: todo nace de la configuración guiada y de tus registros.

CREATE TABLE reactor_cuenta (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  tipo TEXT NOT NULL,                    -- 'banco' | 'efectivo' | 'ahorro' | 'credito'
  saldo_inicial INTEGER NOT NULL,        -- céntimos; en 'credito' es la deuda inicial
  en_disponible INTEGER NOT NULL,        -- 1: cuenta para gastar (banco/efectivo) o tarjeta cuyo saldo se reserva
  orden INTEGER NOT NULL DEFAULT 0,
  archivada INTEGER NOT NULL DEFAULT 0,
  creado TEXT NOT NULL
);

CREATE TABLE reactor_categoria (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  limite_mes INTEGER,                    -- céntimos; NULL: sin sobre (solo se registra)
  orden INTEGER NOT NULL DEFAULT 0,
  archivada INTEGER NOT NULL DEFAULT 0,
  creado TEXT NOT NULL
);

CREATE TABLE reactor_compromiso (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  monto INTEGER,                         -- céntimos; NULL: monto por confirmar (cambia cada mes)
  dias TEXT NOT NULL,                    -- JSON: [15] mensual, [15,30] quincenal; 31 = último día del mes
  desde TEXT NOT NULL,                   -- primera cuota que te toca pagar (YYYY-MM-DD)
  hasta TEXT,                            -- última cuota (cierre de una junta); NULL: sin fin
  categoria_id TEXT,
  activo INTEGER NOT NULL DEFAULT 1,
  creado TEXT NOT NULL
);

CREATE TABLE reactor_movimiento (
  id TEXT PRIMARY KEY,
  cliente_id TEXT NOT NULL UNIQUE,       -- generado en el iPhone: un reenvío no duplica el registro
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL,
  fecha TEXT NOT NULL,                   -- YYYY-MM-DD (Lima)
  tipo TEXT NOT NULL,                    -- 'gasto' | 'ingreso' | 'transferencia'
  monto INTEGER NOT NULL CHECK (monto > 0),
  cuenta_id TEXT NOT NULL,               -- de dónde sale (gasto, transferencia) o adónde entra (ingreso)
  destino_id TEXT,                       -- transferencia: cuenta que recibe (un pago de tarjeta es una transferencia)
  categoria_id TEXT,
  concepto TEXT NOT NULL,
  medio TEXT,                            -- 'yape' | 'plin' | 'efectivo' | 'transferencia' | 'debito' | 'credito' | 'otro'
  origen TEXT NOT NULL,                  -- 'manual' | 'atajo' | 'sin_senal' | 'compromiso'
  compromiso_id TEXT,
  periodo TEXT                           -- cuota pagada (fecha de la ocurrencia del compromiso)
);

CREATE INDEX reactor_mov_fecha ON reactor_movimiento (fecha DESC);
CREATE INDEX reactor_mov_compromiso ON reactor_movimiento (compromiso_id, periodo);

-- Ajustes: 'corte' (fecha manual) y 'atajos' (JSON [{nombre, categoria_id}]: gastos hormiga de un toque).
CREATE TABLE reactor_config (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);

-- Copia automática antes de restaurar un respaldo: se conservan las últimas 3.
CREATE TABLE reactor_copia (
  id TEXT PRIMARY KEY,
  creado TEXT NOT NULL,
  motivo TEXT NOT NULL,
  datos TEXT NOT NULL
);
