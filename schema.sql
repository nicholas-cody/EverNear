CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  recovery_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK(role IN ('customer','admin')),
  disabled INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS users_single_admin ON users(role) WHERE role='admin';
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS auth_attempts (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS auth_attempts_expiry ON auth_attempts(window_start);
CREATE TABLE IF NOT EXISTS displays (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'family', seconds INTEGER NOT NULL DEFAULT 8, fit TEXT NOT NULL DEFAULT 'contain', muted INTEGER NOT NULL DEFAULT 1, code_hash TEXT UNIQUE, code_expires INTEGER, token_hash TEXT UNIQUE, last_seen INTEGER, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS displays_owner ON displays(owner);
CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, object_key TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS media_owner ON media(owner);
CREATE TABLE IF NOT EXISTS playlist (display_id TEXT NOT NULL REFERENCES displays(id) ON DELETE CASCADE, media_id TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE, position INTEGER NOT NULL, PRIMARY KEY(display_id,media_id));
CREATE INDEX IF NOT EXISTS playlist_display_position ON playlist(display_id,position);
