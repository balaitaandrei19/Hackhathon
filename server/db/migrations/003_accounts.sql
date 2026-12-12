-- Conturi cu parolă și sesiuni persistente (cookie).
--  * participanții își fac cont cu nume + parolă;
--  * partenerii (organizer / sponsor) au conturi separate: le cer și adminul le aprobă,
--    sau adminul le creează direct, cu parolă generată pe care partenerul o schimbă la primul login;
--  * sesiunea e un cookie httpOnly; în baza de date se păstrează doar hash-ul lui.

ALTER TABLE users
  ADD COLUMN password_hash        TEXT,          -- scrypt; NULL = cont vechi, fără parolă încă
  ADD COLUMN status               TEXT NOT NULL DEFAULT 'active'
                                  CHECK (status IN ('active', 'pending', 'rejected', 'disabled')),
  ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN contact              TEXT,          -- email/telefon lăsat de partener la cerere
  ADD COLUMN request_note         TEXT,          -- mesajul partenerului către admin
  ADD COLUMN review_note          TEXT,          -- nota adminului la aprobare/respingere
  ADD COLUMN reviewed_at          TIMESTAMPTZ,
  ADD COLUMN last_login_at        TIMESTAMPTZ;

-- Vechiul sistem „un participant cere rolul de organizator” e înlocuit de conturile de partener.
-- Istoricul cererilor rămâne în audit_log.
ALTER TABLE users
  DROP COLUMN requested_role,
  DROP COLUMN role_status,
  DROP COLUMN role_note,
  DROP COLUMN role_requested_at;

CREATE INDEX idx_users_name_lower ON users (lower(name));
CREATE INDEX idx_users_pending    ON users (created_at) WHERE status = 'pending';

CREATE TABLE sessions (
  token_hash   TEXT PRIMARY KEY,                 -- sha256(token); token-ul în clar e doar în cookie
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at   TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_agent   TEXT,
  ip           TEXT
);

CREATE INDEX idx_sessions_user    ON sessions (user_id);
CREATE INDEX idx_sessions_expires ON sessions (expires_at);
