-- Orele festivalurilor și ale seturilor devin momente exacte (TIMESTAMPTZ), ca telefonul să le arate
-- în ora lui locală. Până acum erau „ora de pe ceas” la fața locului, fără fus orar: le citim ca ora României.
ALTER TABLE events
  ALTER COLUMN starts_at TYPE TIMESTAMPTZ USING starts_at AT TIME ZONE 'Europe/Bucharest',
  ALTER COLUMN ends_at   TYPE TIMESTAMPTZ USING ends_at   AT TIME ZONE 'Europe/Bucharest',
  ADD COLUMN demo_lineup BOOLEAN NOT NULL DEFAULT false;   -- programul e inventat: interfața scrie „Demo lineup”

ALTER TABLE sub_events
  ALTER COLUMN starts_at TYPE TIMESTAMPTZ USING starts_at AT TIME ZONE 'Europe/Bucharest',
  ALTER COLUMN ends_at   TYPE TIMESTAMPTZ USING ends_at   AT TIME ZONE 'Europe/Bucharest';
