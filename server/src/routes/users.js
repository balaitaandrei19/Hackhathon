// Pagina de profil a unui utilizator: GET /api/users/:id
//
// Oricine e logat vede: numele, poza, punctele, festivalurile și pozele aprobate (deja publice în fluxul live).
// Doar prietenii (și tu) văd numele complet, orașul și descrierea. Telefonul nu apare niciodată aici.
// Pozele respinse sau în așteptare nu apar.
import { Router } from "express";
import { all, get } from "../db.js";
import { currentUser, httpError, intId, userPoints } from "../lib.js";

const router = Router();

const friendsOf = (param) => `SELECT CASE WHEN requester_id = ${param} THEN addressee_id ELSE requester_id END AS id
  FROM friendships WHERE status = 'accepted' AND ${param} IN (requester_id, addressee_id)`;

router.get("/:id", async (req, res) => {
  const me = await currentUser(req);
  const u = await get("SELECT * FROM users WHERE id = $1 AND status = 'active' AND role <> 'admin'", intId(req.params.id, "User not found"));
  if (!u) throw httpError(404, "User not found");

  const [link, points, counts, mutual, events, photos] = await Promise.all([
    get(
      `SELECT status, requester_id FROM friendships
       WHERE LEAST(requester_id, addressee_id) = LEAST($1::int, $2::int) AND GREATEST(requester_id, addressee_id) = GREATEST($1::int, $2::int)`, me.id, u.id
    ),
    userPoints(u.id),
    get(
      `SELECT (SELECT COUNT(*) FROM submissions WHERE user_id = $1 AND status = 'approved') AS quests,
              (SELECT COUNT(*) FROM (${friendsOf("$1")}) f JOIN users x ON x.id = f.id AND x.status = 'active') AS friends`, u.id
    ),
    all(
      `SELECT x.id, x.name, x.avatar_url FROM (${friendsOf("$1")}) a JOIN (${friendsOf("$2")}) b ON b.id = a.id
       JOIN users x ON x.id = a.id AND x.status = 'active' ORDER BY lower(x.name) LIMIT 12`, me.id, u.id
    ),
    all(
      `SELECT e.id, e.name, e.emoji, SUM(s.points_awarded) AS points, COUNT(*) AS quests
       FROM submissions s JOIN challenges c ON c.id = s.challenge_id JOIN events e ON e.id = c.event_id
       WHERE s.user_id = $1 AND s.status = 'approved' AND e.status = 'approved'
       GROUP BY e.id ORDER BY points DESC, e.id`, u.id
    ),
    all(
      `SELECT s.id, s.image_path AS image, s.points_awarded AS points, c.title, e.name AS event
       FROM submissions s JOIN challenges c ON c.id = s.challenge_id JOIN events e ON e.id = c.event_id
       WHERE s.user_id = $1 AND s.status = 'approved' AND e.status = 'approved' AND s.image_path <> ''
       ORDER BY s.created_at DESC LIMIT 24`, u.id
    ),
  ]);

  const relation = u.id === me.id ? "self"
    : !link ? null
    : link.status === "accepted" ? "friend"
    : link.requester_id === me.id ? "sent" : "incoming";
  const close = relation === "self" || relation === "friend";
  res.json({
    id: u.id, name: u.name, avatar_url: u.avatar_url, role: u.role, org_name: u.org_name, created_at: u.created_at,
    relation, points, quests: counts.quests, friends: counts.friends,
    mutual: relation === "self" ? [] : mutual,
    details: close ? { full_name: u.full_name, city: u.city, bio: u.bio } : null,
    events, photos,
  });
});

export default router;
