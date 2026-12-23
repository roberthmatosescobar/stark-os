-- Chronos 0.33.2: el ritmo también se mide en porcentaje (EPUB y PDF sin total de páginas) para estimar cuándo terminas.
ALTER TABLE ch_sesion ADD COLUMN pct_desde REAL;
ALTER TABLE ch_sesion ADD COLUMN pct_hasta REAL;
