-- 0.10 Motor de avisos compartido: pendientes de ARC (Telegram) y avisos de la Academia (ntfy). PRIVADO.
-- Las horas se guardan en UTC (ISO 8601) y se muestran en hora de Lima.

CREATE TABLE aviso (
  id TEXT PRIMARY KEY,
  origen TEXT NOT NULL CHECK (origen IN ('arc', 'academia', 'sistema')),
  canal TEXT NOT NULL CHECK (canal IN ('telegram', 'ntfy')),
  tema TEXT CHECK (tema IN ('personal', 'estudios', 'corpcaene', 'caeneeducacion', 'ele')),
  titulo TEXT NOT NULL,
  detalle TEXT,                         -- observaciones
  evento TEXT NOT NULL,                 -- hora del compromiso (de la ocurrencia actual, si se repite)
  previos TEXT NOT NULL DEFAULT '[]',   -- avisos previos en minutos, p. ej. [1440, 15]
  programado TEXT NOT NULL,             -- próxima entrega (previa o a la hora)
  estado TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente', 'enviando', 'enviado', 'confirmado', 'cancelado', 'fallido')),
  intentos INTEGER NOT NULL DEFAULT 0,
  ultimo_error TEXT,
  confirmar INTEGER NOT NULL DEFAULT 0, -- 1: espera tu respuesta («hecho», «pospón»)
  repetir TEXT,                         -- NULL | diario | semanal | habiles: vuelve hasta que lo cierras
  bloqueado_hasta TEXT,                 -- reserva del motor: evita envíos dobles
  enviado TEXT,                         -- última entrega
  ultimo_tipo TEXT,                     -- previo | evento: qué fue la última entrega
  respondido TEXT,                      -- última respuesta tuya
  respaldo TEXT,                        -- último aviso de respaldo por ntfy
  telegram_msg INTEGER,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE INDEX aviso_cola ON aviso(estado, programado);

-- Registro de cada intento de entrega: permite comprobar que un aviso salió.
CREATE TABLE aviso_entrega (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  aviso_id TEXT NOT NULL,
  momento TEXT NOT NULL,
  canal TEXT NOT NULL,
  resultado TEXT NOT NULL,              -- ok | error | respaldo
  detalle TEXT
);
CREATE INDEX aviso_entrega_aviso ON aviso_entrega(aviso_id, momento DESC);

-- Pendiente a medio crear en Telegram (un solo propietario: una sola fila).
CREATE TABLE arc_borrador (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  datos TEXT NOT NULL,
  paso TEXT NOT NULL,
  actualizado TEXT NOT NULL
);

-- Estado del sistema (latido del motor). Sin datos personales.
CREATE TABLE sistema_estado (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
