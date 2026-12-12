-- Premii în număr limitat: reward_stock = câte se dau în total (NULL = nelimitat).
-- La aprobarea pozei se hotărăște dacă fanul prinde un premiu (reward_won); când stocul
-- s-a terminat, provocarea dă doar puncte.

ALTER TABLE challenges ADD COLUMN reward_stock INTEGER CHECK (reward_stock > 0);
ALTER TABLE submissions ADD COLUMN reward_won BOOLEAN NOT NULL DEFAULT false;

-- Premiile câștigate până acum rămân valabile.
UPDATE submissions s SET reward_won = true
FROM challenges c WHERE c.id = s.challenge_id AND s.status = 'approved' AND c.reward IS NOT NULL;

CREATE INDEX idx_submissions_rewards ON submissions (challenge_id) WHERE reward_won;
