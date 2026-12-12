// Prieteni: /api/friends/*
//
//   GET    /                { friends, incoming, outgoing, suggestions }
//   GET    /search?q=ana    conturi al căror nume începe cu textul dat
//   POST   /                { name } → cerere (sau acceptare, dacă celălalt ți-a trimis deja una)
//   POST   /:id/accept      acceptă cererea primită
//   DELETE /:id             șterge prietenul / refuză / anulează cererea
import { Router } from "express";
import { all, get, run } from "../db.js";
import { audit } from "../audit.js";
import { currentUser, httpError, intId } from "../lib.js";

const router = Router();
const MAX_PENDING = 50;

const POINTS = "(SELECT COALESCE(SUM(s.points_awarded), 0) FROM submissions s WHERE s.user_id = u.id)";
// Ce se vede despre altcineva. Telefonul nu apare niciodată aici.
const PERSON = `u.id, u.name, u.avatar_url, ${POINTS} AS points`;
const PAIR = "LEAST(requester_id, addressee_id) = LEAST($1::int, $2::int) AND GREATEST(requester_id, addressee_id) = GREATEST($1::int, $2::int)";

const suggestionsFor = (userId) => all(
  `WITH friends AS (
     SELECT CASE WHEN requester_id = $1 THEN addressee_id ELSE requester_id END AS id
     FROM friendships WHERE status = 'accepted' AND $1 IN (requester_id, addressee_id)
   ), activity AS (
     SELECT s.user_id, c.event_id FROM submissions s JOIN challenges c ON c.id = s.challenge_id WHERE s.status = 'approved'
     UNION SELECT user_id, event_id FROM ratings
   ), candidates AS (
     SELECT ${PERSON},
       (SELECT COUNT(*) FROM friendships f JOIN friends m ON m.id IN (f.requester_id, f.addressee_id)
         WHERE f.status = 'accepted' AND u.id IN (f.requester_id, f.addressee_id)) AS mutual,
       (SELECT MIN(e.name) FROM activity a JOIN activity mine ON mine.event_id = a.event_id AND mine.user_id = $1
         JOIN events e ON e.id = a.event_id AND e.status = 'approved' WHERE a.user_id = u.id) AS shared_event
     FROM users u
     WHERE u.id <> $1 AND u.role = 'attendee' AND u.status = 'active'
       AND NOT EXISTS (SELECT 1 FROM friendships f WHERE $1 IN (f.requester_id, f.addressee_id) AND u.id IN (f.requester_id, f.addressee_id))
   )
   SELECT * FROM candidates ORDER BY mutual DESC, (shared_event IS NOT NULL) DESC, points DESC, id DESC LIMIT 8`, userId
);

router.get("/", async (req, res) => {
  const u = await currentUser(req);
  const [relations, suggestions] = await Promise.all([
    all(
      `SELECT ${PERSON}, f.status, f.requester_id = $1 AS sent,
              CASE WHEN f.status = 'accepted' THEN u.full_name END AS full_name,
              CASE WHEN f.status = 'accepted' THEN u.city END AS city,
              CASE WHEN f.status = 'accepted' THEN u.bio END AS bio
       FROM friendships f JOIN users u ON u.id = CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
       WHERE $1 IN (f.requester_id, f.addressee_id) AND u.status = 'active' ORDER BY lower(u.name)`, u.id
    ),
    suggestionsFor(u.id),
  ]);
  res.json({
    friends: relations.filter((r) => r.status === "accepted"),
    incoming: relations.filter((r) => r.status === "pending" && !r.sent),
    outgoing: relations.filter((r) => r.status === "pending" && r.sent),
    suggestions,
  });
});

router.get("/search", async (req, res) => {
  const u = await currentUser(req);
  const q = String(req.query.q ?? "").trim().normalize("NFC").slice(0, 32);
  if (q.length < 2) return res.json([]);
  res.json(await all(
    `SELECT ${PERSON},
       (SELECT CASE WHEN f.status = 'accepted' THEN 'friend' WHEN f.requester_id = $1 THEN 'sent' ELSE 'incoming' END
        FROM friendships f WHERE $1 IN (f.requester_id, f.addressee_id) AND u.id IN (f.requester_id, f.addressee_id)) AS relation
     FROM users u
     WHERE starts_with(lower(u.name), lower($2)) AND u.id <> $1 AND u.status = 'active' AND u.role <> 'admin'
     ORDER BY length(u.name), lower(u.name) LIMIT 10`, u.id, q
  ));
});

router.post("/", async (req, res) => {
  const u = await currentUser(req);
  const name = String(req.body?.name ?? "").trim().normalize("NFC");
  if (!name) throw httpError(400, "Enter a username");
  const target = await get("SELECT * FROM users WHERE lower(name) = lower($1) AND status = 'active' AND role <> 'admin'", name);
  if (!target) throw httpError(404, `No one is called “${name.slice(0, 32)}”`);
  if (target.id === u.id) throw httpError(400, "That's you! Add someone else");

  const { n } = await get("SELECT COUNT(*) AS n FROM friendships WHERE requester_id = $1 AND status = 'pending'", u.id);
  if (n >= MAX_PENDING) throw httpError(429, "Too many pending requests. Cancel some first");

  const created = (await run(
    "INSERT INTO friendships (requester_id, addressee_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", u.id, target.id
  )).rowCount;
  if (created) {
    await audit({ actor: u, action: "friend.requested", targetType: "user", targetId: target.id, details: { user: target.name } });
    return res.json({ status: "sent", name: target.name });
  }
  // Există deja o relație: dacă cererea venea de la celălalt, o acceptăm.
  if (await accept(u, target)) return res.json({ status: "friend", name: target.name });
  const rel = await get(`SELECT status FROM friendships WHERE ${PAIR}`, u.id, target.id);
  throw httpError(409, rel?.status === "accepted" ? `You and ${target.name} are already friends` : `You already sent ${target.name} a request`);
});

async function accept(u, other) {
  const { rowCount } = await run(
    `UPDATE friendships SET status = 'accepted', responded_at = now()
     WHERE requester_id = $1 AND addressee_id = $2 AND status = 'pending'`, other.id, u.id
  );
  if (rowCount) await audit({ actor: u, action: "friend.accepted", targetType: "user", targetId: other.id, details: { user: other.name } });
  return rowCount > 0;
}

const findUser = async (id) => {
  const other = await get("SELECT id, name FROM users WHERE id = $1", intId(id, "User not found"));
  if (!other) throw httpError(404, "User not found");
  return other;
};

router.post("/:id/accept", async (req, res) => {
  const u = await currentUser(req);
  const other = await findUser(req.params.id);
  if (!(await accept(u, other))) throw httpError(404, "That request is no longer there");
  res.json({ status: "friend", name: other.name });
});

router.delete("/:id", async (req, res) => {
  const u = await currentUser(req);
  const other = await findUser(req.params.id);
  const { rows } = await run(`DELETE FROM friendships WHERE ${PAIR} RETURNING status`, u.id, other.id);
  if (!rows.length) throw httpError(404, "You're not connected with this person");
  await audit({ actor: u, action: "friend.removed", targetType: "user", targetId: other.id, details: { user: other.name, was: rows[0].status } });
  res.json({ ok: true });
});

export default router;
