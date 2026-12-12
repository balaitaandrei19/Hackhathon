-- Echipe („crews”) la un festival și locația live împărțită cu prietenii.

-- 1. Echipa: un grup de prieteni care adună puncte împreună la un festival.
--    Numele e unic în festival (fără diferență între litere mari și mici).
--    Punctul de întâlnire (meet_*) e văzut doar de membrii echipei.
CREATE TABLE crews (
  id          SERIAL PRIMARY KEY,
  event_id    INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  emoji       TEXT NOT NULL,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  meet_lat    DOUBLE PRECISION,
  meet_lng    DOUBLE PRECISION,
  meet_label  TEXT,
  meet_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  meet_at     TIMESTAMPTZ,
  UNIQUE (id, event_id),
  CHECK ((meet_lat IS NULL) = (meet_lng IS NULL))
);
CREATE UNIQUE INDEX crews_event_name_key ON crews (event_id, lower(name));

-- 2. Membrii și invitațiile. `event_id` e copiat din echipă (cheia străină compusă
--    garantează că e același), ca baza de date să poată impune regula:
--    un om e membru în cel mult o echipă la un festival.
CREATE TABLE crew_members (
  crew_id     INTEGER NOT NULL,
  event_id    INTEGER NOT NULL,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status      TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'member')),
  invited_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  joined_at   TIMESTAMPTZ,
  PRIMARY KEY (crew_id, user_id),
  FOREIGN KEY (crew_id, event_id) REFERENCES crews (id, event_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX crew_members_one_crew_key ON crew_members (event_id, user_id) WHERE status = 'member';
CREATE INDEX idx_crew_members_user ON crew_members (user_id);

-- 3. Locația live. Un rând = „îmi arăt locația prietenilor și echipei la acest festival”.
--    Cel mult un festival odată. lat/lng sunt goale până la primul semnal GPS.
--    Oprirea partajării șterge rândul; serverul șterge singur rândurile fără actualizări de 12 ore.
CREATE TABLE live_locations (
  user_id     INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  event_id    INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  lat         DOUBLE PRECISION,
  lng         DOUBLE PRECISION,
  accuracy_m  REAL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((lat IS NULL) = (lng IS NULL))
);
CREATE INDEX idx_live_locations_event ON live_locations (event_id);
