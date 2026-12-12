-- Premii revendicate cu cod QR.
-- Creatorul provocării alege dacă premiul se revendică (reward_claimable). Fiecare rezolvare are un cod
-- propriu, pe care fanul îl arată ca QR; la predarea premiului se notează când și de către cine.

ALTER TABLE challenges ADD COLUMN reward_claimable BOOLEAN NOT NULL DEFAULT false;

-- 12 caractere hexazecimale: se pot dicta sau scrie de mână dacă nu merge camera.
ALTER TABLE submissions
  ADD COLUMN claim_code TEXT NOT NULL DEFAULT upper(left(md5(gen_random_uuid()::text), 12)),
  ADD COLUMN claimed_at TIMESTAMPTZ,
  ADD COLUMN claimed_by INTEGER REFERENCES users(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX submissions_claim_code_key ON submissions (claim_code);
