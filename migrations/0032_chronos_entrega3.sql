-- 0.31 Chronos · entrega 3: minutos de lectura, laboratorio de casos (con su pendiente en ARC). PRIVADO.
ALTER TABLE ch_sesion ADD COLUMN minutos INTEGER;   -- tiempo leído en esa sesión (opcional)

-- Laboratorio de casos: llevar una idea de un libro a un problema real y probarla.
-- Estados: propuesta → prueba → verificada (exige resultado y evidencia) o descartada (exige decisión).
CREATE TABLE ch_caso (
  id TEXT PRIMARY KEY,                 -- id del cliente: un doble toque no duplica
  libro_id TEXT NOT NULL,
  idea_id TEXT,                        -- idea de la ficha que inspira el caso (si hay)
  ambito TEXT NOT NULL,                -- caene | personal | academico
  titulo TEXT NOT NULL,
  problema TEXT, concepto TEXT, alternativas TEXT, hipotesis TEXT, accion TEXT, indicador TEXT, meta TEXT,
  resultado TEXT, evidencia TEXT, decision TEXT,
  estado TEXT NOT NULL DEFAULT 'propuesta',
  entrevistas TEXT NOT NULL DEFAULT '[]', -- [{id, quien, fecha, hecha, nota}]
  aviso_id TEXT,                       -- pendiente creado en ARC
  verificada TEXT,
  borrado TEXT,
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL
);
CREATE INDEX ch_caso_libro ON ch_caso (libro_id);
