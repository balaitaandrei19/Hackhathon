-- Harta 3D opțională a unui festival.
-- `scene` conține doar date (obiecte pe coordonate reale, zone de teren, unghiul camerei), vezi src/map3d.js.
-- Adminul publică direct; propunerea unui organizator rămâne „pending” până o aprobă adminul,
-- iar între timp festivalul păstrează harta 3D dinainte (dacă avea una).
CREATE TABLE event_maps (
  id           SERIAL PRIMARY KEY,
  event_id     INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  scene        JSONB NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'replaced')),
  created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  review_note  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at  TIMESTAMPTZ
);

-- Cel mult o hartă publicată și o propunere în așteptare pentru fiecare festival.
CREATE UNIQUE INDEX event_maps_live_key    ON event_maps (event_id) WHERE status = 'approved';
CREATE UNIQUE INDEX event_maps_pending_key ON event_maps (event_id) WHERE status = 'pending';
CREATE INDEX idx_event_maps_event ON event_maps (event_id, id DESC);
