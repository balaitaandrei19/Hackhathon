// Predarea premiilor: /api/claims/*   (codul vine din QR-ul arătat de fan)
//
//   GET  /:code   ce premiu e, al cui e și dacă a fost deja predat
//   POST /:code   marchează premiul ca predat (o singură dată)
//
// Au voie: adminul, cel care a creat provocarea și organizatorul festivalului.
import { Router } from "express";
import { get, run } from "../db.js";
import { audit } from "../audit.js";
import { currentUser, httpError } from "../lib.js";
import { rateLimit } from "../auth.js";

const router = Router();

async function findClaim(req) {
  const u = await currentUser(req, { allowAdmin: true });
  const key = `claim:${u.id}`;
  rateLimit.check(key, 30); // codurile nu se pot ghici prin încercări
  const code = String(req.params.code).replace(/[^0-9a-z]/gi, "").toUpperCase();
  const c = await get(
    `SELECT s.id, s.claim_code AS code, s.created_at AS completed_at, s.claimed_at, by_user.name AS claimed_by,
            c.reward, c.title, c.creator_id, e.id AS event_id, e.name AS event_name, e.organizer_id,
            u.name AS "user", u.avatar_url
     FROM submissions s JOIN challenges c ON c.id = s.challenge_id JOIN events e ON e.id = c.event_id
     JOIN users u ON u.id = s.user_id LEFT JOIN users by_user ON by_user.id = s.claimed_by
     WHERE s.claim_code = $1 AND s.reward_won AND c.reward_claimable`, code
  );
  if (!c) {
    rateLimit.fail(key);
    throw httpError(404, "This reward code isn't valid");
  }
  const { creator_id, organizer_id, ...claim } = c;
  const allowed = u.role === "admin"
    || (u.role === "organizer" && organizer_id === u.id)
    || ((u.role === "organizer" || u.role === "sponsor") && creator_id === u.id);
  if (!allowed) throw httpError(403, "Only the team behind this quest can hand out its reward");
  return { u, claim };
}

router.get("/:code", async (req, res) => res.json((await findClaim(req)).claim));

router.post("/:code", async (req, res) => {
  const { u, claim } = await findClaim(req);
  // Condiția din UPDATE garantează o singură predare, chiar dacă doi oameni scanează simultan.
  const row = (await run(
    "UPDATE submissions SET claimed_at = now(), claimed_by = $2 WHERE id = $1 AND claimed_at IS NULL RETURNING claimed_at", claim.id, u.id
  )).rows[0];
  if (!row) throw httpError(409, "This reward was already handed out");
  await audit({
    actor: u, action: "reward.claimed", targetType: "submission", targetId: claim.id, eventId: claim.event_id,
    details: { user: claim.user, reward: claim.reward, challenge: claim.title },
  });
  res.json({ ...claim, claimed_at: row.claimed_at, claimed_by: u.name });
});

export default router;
