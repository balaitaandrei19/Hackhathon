-- O singură rezolvare activă (aprobată sau în așteptare) per utilizator și provocare.
-- Până acum regula era verificată doar în cod, înaintea apelului AI, deci două trimiteri
-- simultane puteau fi aprobate amândouă. Pozele respinse nu contează: poți încerca din nou.

-- Dublurile existente: rămâne cea aprobată (sau cea mai veche), celelalte devin respinse, cu 0 puncte.
UPDATE submissions SET status = 'rejected', points_awarded = 0, reason = 'Duplicate submission for the same quest.'
WHERE id IN (
  SELECT id FROM (
    SELECT id, row_number() OVER (PARTITION BY user_id, challenge_id ORDER BY (status = 'approved') DESC, id) AS n
    FROM submissions WHERE status IN ('approved', 'pending_review')
  ) ranked WHERE n > 1
);

CREATE UNIQUE INDEX submissions_one_active_key ON submissions (user_id, challenge_id)
  WHERE status IN ('approved', 'pending_review');
