-- STARK OS · autenticación con passkeys (propietario único).
-- Nunca se guardan secretos en claro: sesiones, códigos de alta y de recuperación se guardan como hash SHA-256.

CREATE TABLE IF NOT EXISTS passkey_credential (
  id TEXT PRIMARY KEY,               -- credential ID (base64url)
  public_key TEXT NOT NULL,          -- clave pública COSE (base64url)
  counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT,                   -- JSON
  device_type TEXT,
  backed_up INTEGER NOT NULL DEFAULT 0,
  rp_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_used_at TEXT
);

CREATE TABLE IF NOT EXISTS session (
  id_hash TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  method TEXT NOT NULL               -- passkey | recovery
);

CREATE TABLE IF NOT EXISTS auth_challenge (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                -- enroll | login | add
  challenge TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS enrollment_code_used (
  code_hash TEXT PRIMARY KEY,
  used_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recovery_code (
  code_hash TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  used_at TEXT
);

CREATE TABLE IF NOT EXISTS auth_attempt (
  bucket TEXT PRIMARY KEY,           -- hash(ip) + ventana de 15 minutos
  failures INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  event TEXT NOT NULL,
  ok INTEGER NOT NULL,
  detail TEXT
);
