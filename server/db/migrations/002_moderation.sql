-- Moderare: cont de admin, cereri de organizator, aprobarea festivalurilor,
-- verificarea AI a provocărilor și pozelor (cu coadă pentru admin) și jurnalul de acțiuni.
-- Datele existente rămân vizibile: coloanele noi de status au implicit 'approved'.

-- ---- utilizatori: rolul 'admin' + cereri pentru rolul de organizator/sponsor ----
ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('attendee', 'organizer', 'sponsor', 'admin'));

ALTER TABLE users
  ADD COLUMN requested_role    TEXT CHECK (requested_role IN ('organizer', 'sponsor')),
  ADD COLUMN role_status       TEXT CHECK (role_status IN ('pending', 'approved', 'rejected')),
  ADD COLUMN role_note         TEXT,          -- mesajul adminului la aprobare/respingere
  ADD COLUMN role_requested_at TIMESTAMPTZ;

-- ---- festivaluri: apar în aplicație doar după aprobarea adminului ----
ALTER TABLE events
  ADD COLUMN status      TEXT NOT NULL DEFAULT 'approved'
                         CHECK (status IN ('pending', 'approved', 'rejected')),
  ADD COLUMN review_note TEXT,
  ADD COLUMN reviewed_at TIMESTAMPTZ,
  ADD COLUMN created_at  TIMESTAMPTZ NOT NULL DEFAULT now();

-- ---- provocări: AI-ul le publică, le trimite la admin sau le elimină ----
ALTER TABLE challenges
  ADD COLUMN status      TEXT NOT NULL DEFAULT 'approved'
                         CHECK (status IN ('pending_review', 'approved', 'removed')),
  ADD COLUMN moderation  JSONB,              -- verdictul AI: {decision, category, reason, mock}
  ADD COLUMN review_note TEXT,
  ADD COLUMN reviewed_at TIMESTAMPTZ;

-- ---- poze: cele nesigure așteaptă decizia adminului ----
ALTER TABLE submissions DROP CONSTRAINT submissions_status_check;
ALTER TABLE submissions ADD CONSTRAINT submissions_status_check
  CHECK (status IN ('approved', 'rejected', 'pending_review'));

ALTER TABLE submissions
  ADD COLUMN ai_verdict  JSONB,              -- răspunsul AI (approved, confidence, reason, detected)
  ADD COLUMN review_note TEXT,
  ADD COLUMN reviewed_at TIMESTAMPTZ;

-- ---- jurnalul: cine a făcut ce și când ----
CREATE TABLE audit_log (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_type   TEXT NOT NULL CHECK (actor_type IN ('user', 'admin', 'ai', 'system')),
  actor_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_name   TEXT,                         -- păstrat și dacă utilizatorul e șters
  action       TEXT NOT NULL,                -- ex. 'challenge.ai_flagged', 'event.approved'
  target_type  TEXT,                         -- 'user' | 'event' | 'challenge' | 'submission'
  target_id    INTEGER,
  event_id     INTEGER REFERENCES events(id) ON DELETE SET NULL,
  details      JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX idx_audit_at     ON audit_log (at DESC);
CREATE INDEX idx_audit_action ON audit_log (action);
CREATE INDEX idx_audit_target ON audit_log (target_type, target_id);

CREATE INDEX idx_users_role_pending       ON users (role_requested_at) WHERE role_status = 'pending';
CREATE INDEX idx_events_status            ON events (status);
CREATE INDEX idx_challenges_review        ON challenges (created_at) WHERE status = 'pending_review';
CREATE INDEX idx_submissions_review       ON submissions (created_at) WHERE status = 'pending_review';
