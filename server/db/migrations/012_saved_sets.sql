-- „My lineup”: seturile salvate de un fan. Le văd doar el și membrii echipei lui de la acel festival.
CREATE TABLE saved_sets (
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sub_event_id  INTEGER NOT NULL REFERENCES sub_events(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, sub_event_id)
);
CREATE INDEX idx_saved_sets_set ON saved_sets (sub_event_id);
