-- Nume de utilizator unic (fără diferență între litere mari și mici), profil, prieteni, login social.

-- 1. Un singur cont pentru un nume: „Ana” și „ana” sunt același nume.
--    Până acum regula era verificată doar în cod, deci două cereri simultane puteau trece amândouă.
--    Dacă există deja dubluri, cel mai vechi cont păstrează numele, iar celelalte primesc „_<id>”.
UPDATE users u SET name = left(u.name, 20) || '_' || u.id
WHERE EXISTS (SELECT 1 FROM users o WHERE lower(o.name) = lower(u.name) AND o.id < u.id);

DROP INDEX idx_users_name_lower;
CREATE UNIQUE INDEX users_name_lower_key ON users (lower(name));

-- 2. Profilul. Telefonul e privat: se trimite doar proprietarului (GET /api/me).
ALTER TABLE users
  ADD COLUMN avatar_url TEXT,
  ADD COLUMN full_name  TEXT,
  ADD COLUMN phone      TEXT,
  ADD COLUMN city       TEXT,
  ADD COLUMN bio        TEXT;

-- 3. Prieteni: o singură relație per pereche, indiferent cine a trimis cererea.
CREATE TABLE friendships (
  requester_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  responded_at  TIMESTAMPTZ,
  PRIMARY KEY (requester_id, addressee_id),
  CHECK (requester_id <> addressee_id)
);
CREATE UNIQUE INDEX friendships_pair_key ON friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));
CREATE INDEX idx_friendships_addressee ON friendships (addressee_id);

-- 4. Conturi Facebook / Instagram legate de un cont QuestMap.
CREATE TABLE social_accounts (
  provider          TEXT NOT NULL CHECK (provider IN ('facebook', 'instagram')),
  provider_user_id  TEXT NOT NULL,
  user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  display_name      TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, provider_user_id),
  UNIQUE (user_id, provider)
);
