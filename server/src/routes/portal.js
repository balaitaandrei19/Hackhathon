// Portalul partenerilor (organizer / sponsor): /api/portal/*  (sesiunea cookie a partenerului)
import { Router } from "express";
import { all, get } from "../db.js";
import { currentUser, httpError, isStaff, partnerById } from "../lib.js";
import { publicUser } from "../auth.js";
import { MAP3D_COLUMNS } from "../map3d.js";

const router = Router();

/** Adminul vede portalul oricărui partener cu ?partner=ID.
 * Contul + festivalurile proprii (cu status) + provocările create de partener + câteva cifre. */
router.get("/me", async (req, res) => {
  const me = await currentUser(req, { allowAdmin: true });
  const u = me.role === "admin" ? await partnerById(req.query.partner) : me;
  if (!isStaff(u)) throw httpError(403, "Partner accounts only");
  const [events, challenges, stats] = await Promise.all([
    all(
      `SELECT e.id, e.name, e.kind, e.venue, e.emoji, e.status, e.review_note, e.starts_at, e.ends_at, e.lat, e.lng, e.created_at,
              (SELECT COUNT(*) FROM challenges c WHERE c.event_id = e.id AND c.status = 'approved') AS challenge_count,
              (SELECT COUNT(*) FROM sub_events s WHERE s.event_id = e.id) AS sub_event_count,
              (SELECT COUNT(*) FROM submissions s JOIN challenges c ON c.id = s.challenge_id
                WHERE c.event_id = e.id AND s.status = 'approved') AS completions,
              (SELECT score FROM hype h WHERE h.target_key = 'e:' || e.id) AS hype, ${MAP3D_COLUMNS}
       FROM events e WHERE e.organizer_id = $1 ORDER BY e.created_at DESC`, u.id),
    all(
      `SELECT c.id, c.title, c.status, c.source, c.points, c.reward, c.reward_claimable, c.reward_stock, c.window_kind, c.active_from, c.active_until, c.created_at, e.name AS event_name, e.id AS event_id,
              (SELECT COUNT(*) FROM submissions s WHERE s.challenge_id = c.id AND s.status = 'approved') AS completions,
              (SELECT COUNT(*) FROM submissions s WHERE s.challenge_id = c.id AND s.claimed_at IS NOT NULL) AS claimed,
              (SELECT COUNT(*) FROM submissions s WHERE s.challenge_id = c.id AND s.reward_won) AS won
       FROM challenges c JOIN events e ON e.id = c.event_id
       WHERE c.creator_id = $1 AND c.status != 'removed' ORDER BY c.created_at DESC LIMIT 50`, u.id),
    get(
      `SELECT COUNT(*) AS quests,
              COALESCE(SUM((SELECT COUNT(*) FROM submissions s WHERE s.challenge_id = c.id AND s.status = 'approved')), 0) AS completions
       FROM challenges c WHERE c.creator_id = $1 AND c.status = 'approved'`, u.id),
  ]);
  res.json({ user: publicUser(u), events, challenges, stats });
});

export default router;
