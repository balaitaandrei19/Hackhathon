-- Fereastra de timp a unei provocări: în afara ei nu se poate trimite poză (regula e în src/windows.js).
--   none    fără limită
--   set     cât ține setul legat (se mută odată cu ora setului)
--   custom  interval ales; poate avea doar început sau doar sfârșit
--   flash   scurtă; fanii o văd doar cât e activă și sunt anunțați când începe
ALTER TABLE challenges
  ADD COLUMN window_kind  TEXT NOT NULL DEFAULT 'none' CHECK (window_kind IN ('none', 'set', 'custom', 'flash')),
  ADD COLUMN active_from  TIMESTAMPTZ,
  ADD COLUMN active_until TIMESTAMPTZ,
  ADD COLUMN announced_at TIMESTAMPTZ,     -- când a fost anunțată flash quest-ul (o singură dată, și după restart)
  ADD CONSTRAINT challenges_window_order CHECK (active_until > active_from),
  ADD CONSTRAINT challenges_window_bounds CHECK (CASE window_kind
    WHEN 'none'   THEN active_from IS NULL AND active_until IS NULL
    WHEN 'custom' THEN active_from IS NOT NULL OR active_until IS NOT NULL
    ELSE active_from IS NOT NULL AND active_until IS NOT NULL END);

CREATE INDEX idx_challenges_flash_due ON challenges (active_from) WHERE window_kind = 'flash' AND announced_at IS NULL;
