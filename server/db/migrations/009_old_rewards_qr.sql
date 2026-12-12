-- Premiile provocărilor create înainte să existe codurile QR (migrația 006) nu au avut niciodată
-- opțiunea „Claim with a QR code”: o pornim, cum e implicit la cele noi.
-- Provocările create după aceea păstrează alegerea făcută de creator.
UPDATE challenges SET reward_claimable = true
WHERE reward IS NOT NULL AND NOT reward_claimable
  AND created_at < (SELECT applied_at FROM schema_migrations WHERE name = '006_reward_claims.sql');
