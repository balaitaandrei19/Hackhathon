// API-ul adminului: /api/admin/*  (doar cu sesiunea adminului; login: POST /api/auth/admin-login)
import { Router } from "express";
import { all, get, run, transaction } from "../db.js";
import { audit } from "../audit.js";
import { broadcast } from "../live.js";
import { refreshHype } from "../hype.js";
import { httpError, intId, leaderboard, challengeWithStats, parseEventBody, winsReward, broadcastStock } from "../lib.js";
import { MAP3D_COLUMNS, reviewMap } from "../map3d.js";
import { requireAdmin } from "../admin-auth.js";
import { hashPassword, generatePassword, validateName, publicUser, endAllSessions } from "../auth.js";

const router = Router();
router.use(requireAdmin);

const STAFF = ["organizer", "sponsor"];

/** Decizia trimisă de panou: 'approve' sau 'reject' / 'remove', plus o notă opțională. */
function decisionOf(body, negative = "reject") {
  const d = body?.decision;
  if (d !== "approve" && d !== negative) throw httpError(400, `decision must be 'approve' or '${negative}'`);
  return { approve: d === "approve", note: String(body.note || "").trim().slice(0, 300) || null };
}

/** Un cont care poate fi administrat (nu adminul). */
async function managedUser(id) {
  const u = await get("SELECT * FROM users WHERE id = $1", intId(id, "User not found"));
  if (!u) throw httpError(404, "User not found");
  if (u.role === "admin") throw httpError(403, "The admin account can't be changed here");
  return u;
}

router.get("/me", (req, res) => res.json(publicUser(req.admin)));

// ---- ce așteaptă o decizie ---------------------------------------------------------
router.get("/queue", async (_req, res) => {
  const [partners, events, challenges, submissions, maps] = await Promise.all([
    all(`SELECT id, name, role, org_name, contact, request_note, created_at
         FROM users WHERE status = 'pending' ORDER BY created_at`),
    all(`SELECT e.*, u.name AS organizer_name, u.org_name AS organizer_org
         FROM events e LEFT JOIN users u ON u.id = e.organizer_id
         WHERE e.status = 'pending' ORDER BY e.created_at`),
    all(`SELECT c.id, c.title, c.description, c.proof, c.points, c.lat, c.lng, c.created_at, c.moderation,
                e.id AS event_id, e.name AS event_name, u.name AS creator_name
         FROM challenges c JOIN events e ON e.id = c.event_id LEFT JOIN users u ON u.id = c.creator_id
         WHERE c.status = 'pending_review' ORDER BY c.created_at`),
    all(`SELECT s.id, s.image_path, s.confidence, s.distance_m, s.created_at, s.ai_verdict,
                c.id AS challenge_id, c.title AS challenge_title, c.proof, c.points,
                e.id AS event_id, e.name AS event_name, u.name AS user_name
         FROM submissions s JOIN challenges c ON c.id = s.challenge_id JOIN events e ON e.id = c.event_id
         JOIN users u ON u.id = s.user_id
         WHERE s.status = 'pending_review' ORDER BY s.created_at`),
    all(`SELECT m.id, m.event_id, m.scene, m.created_at, e.name AS event_name, e.emoji, e.lat, e.lng, u.name AS user_name,
                EXISTS (SELECT 1 FROM event_maps x WHERE x.event_id = m.event_id AND x.status = 'approved') AS replaces
         FROM event_maps m JOIN events e ON e.id = m.event_id LEFT JOIN users u ON u.id = m.created_by
         WHERE m.status = 'pending' ORDER BY m.created_at`),
  ]);
  res.json({
    counts: { partners: partners.length, events: events.length, challenges: challenges.length, submissions: submissions.length, maps: maps.length },
    partners, events, challenges, submissions, maps,
  });
});

/** Statistici pentru panou. */
router.get("/stats", async (_req, res) => {
  res.json(await get(
    `SELECT
       (SELECT COUNT(*) FROM users WHERE role = 'attendee' AND status = 'active') AS fans,
       (SELECT COUNT(*) FROM users WHERE role IN ('organizer', 'sponsor') AND status = 'active') AS partners,
       (SELECT COUNT(*) FROM events WHERE status = 'approved') AS festivals,
       (SELECT COUNT(*) FROM challenges WHERE status = 'approved') AS quests,
       (SELECT COUNT(*) FROM submissions WHERE status = 'approved') AS photos,
       (SELECT COUNT(*) FROM sessions WHERE expires_at > now() AND last_seen_at > now() - interval '15 minutes') AS online`
  ));
});

// ---- cereri de cont de partener ----------------------------------------------------
router.post("/partners/:id", async (req, res) => {
  const { approve, note } = decisionOf(req.body);
  const user = (await run(
    `UPDATE users SET status = $2, review_note = $3, reviewed_at = now()
     WHERE id = $1 AND status = 'pending' RETURNING *`,
    intId(req.params.id), approve ? "active" : "rejected", note
  )).rows[0];
  if (!user) throw httpError(409, "This request was already handled");
  await audit({
    actor: req.admin, action: approve ? "partner.approved" : "partner.rejected",
    targetType: "user", targetId: user.id, details: { user: user.name, role: user.role, org_name: user.org_name, note },
  });
  res.json(publicUser(user));
});

// ---- conturi ----------------------------------------------------------------------------
router.get("/users", async (req, res) => {
  const q = req.query.q ? `%${String(req.query.q).slice(0, 40)}%` : null;
  const role = ["attendee", "organizer", "sponsor"].includes(req.query.role) ? req.query.role : null;
  res.json(await all(
    `SELECT id, name, role, org_name, status, contact, must_change_password, created_at, last_login_at, review_note,
            (password_hash IS NOT NULL) AS has_password,
            (SELECT COUNT(*) FROM events e WHERE e.organizer_id = u.id) AS events,
            (SELECT COALESCE(SUM(points_awarded), 0) FROM submissions s WHERE s.user_id = u.id) AS points
     FROM users u
     WHERE role != 'admin' AND ($1::text IS NULL OR name ILIKE $1 OR org_name ILIKE $1) AND ($2::text IS NULL OR role = $2)
     ORDER BY (status = 'pending') DESC, (role IN ('organizer', 'sponsor')) DESC, created_at DESC
     LIMIT 300`, q, role
  ));
});

/** Adminul creează un cont de partener; parola generată se afișează o singură dată. */
router.post("/users", async (req, res) => {
  const name = validateName(req.body?.name);
  const role = req.body?.role;
  if (!STAFF.includes(role)) throw httpError(400, "Role must be organizer or sponsor");
  const org = String(req.body?.org_name ?? "").trim().slice(0, 80) || null;
  const contact = String(req.body?.contact ?? "").trim().slice(0, 120) || null;
  if (await get("SELECT 1 FROM users WHERE lower(name) = lower($1)", name)) throw httpError(409, "That name is taken");
  const password = generatePassword();
  const user = (await run(
    `INSERT INTO users (name, role, org_name, contact, status, password_hash, must_change_password, reviewed_at)
     VALUES ($1, $2, $3, $4, 'active', $5, true, now()) ON CONFLICT (name) DO NOTHING RETURNING *`,
    name, role, org, contact, await hashPassword(password)
  )).rows[0];
  if (!user) throw httpError(409, "That name is taken");
  await audit({ actor: req.admin, action: "account.created", targetType: "user", targetId: user.id, details: { user: name, role, org_name: org } });
  res.json({ user: publicUser(user), password });
});

/** Parolă nouă generată; utilizatorul e deconectat peste tot și o schimbă la primul login. */
router.post("/users/:id/reset-password", async (req, res) => {
  const u = await managedUser(req.params.id);
  const password = generatePassword();
  await run("UPDATE users SET password_hash = $2, must_change_password = true WHERE id = $1", u.id, await hashPassword(password));
  await endAllSessions(u.id);
  await audit({ actor: req.admin, action: "account.password_reset", targetType: "user", targetId: u.id, details: { user: u.name } });
  res.json({ password });
});

router.post("/users/:id/status", async (req, res) => {
  const status = req.body?.status;
  if (!["active", "disabled"].includes(status)) throw httpError(400, "status must be active or disabled");
  const u = await managedUser(req.params.id);
  if (u.status === "pending") throw httpError(409, "Approve or reject the request first");
  const user = (await run("UPDATE users SET status = $2 WHERE id = $1 RETURNING *", u.id, status)).rows[0];
  if (status === "disabled") await endAllSessions(u.id);
  await audit({
    actor: req.admin, action: status === "disabled" ? "account.disabled" : "account.enabled",
    targetType: "user", targetId: u.id, details: { user: u.name },
  });
  res.json(publicUser(user));
});

/** Schimbă rolul cuiva (ex. retrage drepturile de organizator). */
router.post("/users/:id/role", async (req, res) => {
  const role = req.body?.role;
  if (!["attendee", "organizer", "sponsor"].includes(role)) throw httpError(400, "role must be attendee, organizer or sponsor");
  const before = await managedUser(req.params.id);
  const user = (await run("UPDATE users SET role = $2 WHERE id = $1 RETURNING *", before.id, role)).rows[0];
  await endAllSessions(before.id); // rolul nou se aplică de la următorul login, în portalul potrivit
  await audit({
    actor: req.admin, action: "role.changed", targetType: "user", targetId: user.id,
    details: { user: user.name, from: before.role, to: role },
  });
  res.json(publicUser(user));
});

// ---- festivaluri ---------------------------------------------------------------------
router.get("/events", async (_req, res) => {
  res.json(await all(
    `SELECT e.id, e.name, e.kind, e.venue, e.emoji, e.status, e.starts_at, e.ends_at, e.lat, e.lng, e.review_note, e.created_at,
            u.name AS organizer_name,
            (SELECT COUNT(*) FROM challenges c WHERE c.event_id = e.id AND c.status = 'approved') AS challenge_count, ${MAP3D_COLUMNS}
     FROM events e LEFT JOIN users u ON u.id = e.organizer_id
     ORDER BY (e.status = 'pending') DESC, e.created_at DESC`
  ));
});

/** Adminul poate crea direct un festival (aprobat imediat). */
router.post("/events", async (req, res) => {
  const f = parseEventBody(req.body);
  const organizerId = req.body.organizer_id ? Number(req.body.organizer_id) : null;
  if (organizerId && !(await get("SELECT 1 FROM users WHERE id = $1 AND role = 'organizer'", organizerId)))
    throw httpError(400, "organizer_id must be an organizer");
  const { rows } = await run(
    `INSERT INTO events (name, kind, description, venue, lat, lng, starts_at, ends_at, emoji, organizer_id, status, reviewed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'approved', now()) RETURNING *`,
    f.name, f.kind, f.description, f.venue, f.lat, f.lng, f.starts_at, f.ends_at, f.emoji, organizerId
  );
  await refreshHype(rows[0].id, null);
  await audit({ actor: req.admin, action: "event.created", targetType: "event", targetId: rows[0].id, eventId: rows[0].id, details: { name: f.name } });
  res.json(rows[0]);
});

router.post("/events/:id", async (req, res) => {
  const { approve, note } = decisionOf(req.body);
  const e = (await run(
    `UPDATE events SET status = $2, review_note = $3, reviewed_at = now()
     WHERE id = $1 AND status = 'pending' RETURNING *`,
    intId(req.params.id), approve ? "approved" : "rejected", note
  )).rows[0];
  if (!e) throw httpError(409, "This festival was already reviewed");
  if (approve) await refreshHype(e.id, null);
  await audit({
    actor: req.admin, action: approve ? "event.approved" : "event.rejected",
    targetType: "event", targetId: e.id, eventId: e.id, details: { name: e.name, note },
  });
  res.json(e);
});

// ---- hărți 3D propuse de organizatori ------------------------------------------------
router.post("/maps/:id", async (req, res) => {
  const { approve, note } = decisionOf(req.body);
  const m = await reviewMap(intId(req.params.id), approve, note);
  if (!m) throw httpError(409, "This 3D map was already reviewed");
  const e = await get("SELECT name FROM events WHERE id = $1", m.event_id);
  await audit({
    actor: req.admin, action: approve ? "map3d.approved" : "map3d.rejected",
    targetType: "event", targetId: m.event_id, eventId: m.event_id, details: { name: e.name, note },
  });
  res.json(m);
});

// ---- provocări semnalate de AI -------------------------------------------------------
router.post("/challenges/:id", async (req, res) => {
  const { approve, note } = decisionOf(req.body, "remove");
  const c = (await run(
    `UPDATE challenges SET status = $2, review_note = $3, reviewed_at = now()
     WHERE id = $1 AND status = 'pending_review' RETURNING *`,
    intId(req.params.id), approve ? "approved" : "removed", note
  )).rows[0];
  if (!c) throw httpError(409, "This quest was already reviewed");
  if (approve) broadcast(c.event_id, "challenge", await challengeWithStats(c.id, null));
  await audit({
    actor: req.admin, action: approve ? "challenge.approved" : "challenge.removed",
    targetType: "challenge", targetId: c.id, eventId: c.event_id, details: { title: c.title, note },
  });
  res.json(c);
});

// ---- poze semnalate de AI ------------------------------------------------------------
router.post("/submissions/:id", async (req, res) => {
  const { approve, note } = decisionOf(req.body);
  const id = intId(req.params.id);
  const s = await get(
    `SELECT s.*, c.points, c.title, c.event_id, c.reward, u.name AS user_name
     FROM submissions s JOIN challenges c ON c.id = s.challenge_id JOIN users u ON u.id = s.user_id
     WHERE s.id = $1`, id
  );
  if (!s) throw httpError(404, "Not found");
  const reason = approve
    ? `✅ Approved by an admin${note ? `: ${note}` : ""}`
    : `❌ Rejected by an admin${note ? `: ${note}` : ""}`;
  const updated = await transaction(async (tx) => {
    const won = approve && (await winsReward(tx, s.challenge_id));
    return (await tx.run(
      `UPDATE submissions SET status = $2, points_awarded = $3, reason = $4, review_note = $5, reviewed_at = now(), reward_won = $6
       WHERE id = $1 AND status = 'pending_review' RETURNING *`,
      id, approve ? "approved" : "rejected", approve ? s.points : 0, reason, note, won
    )).rows[0];
  });
  if (!updated) throw httpError(409, "This photo was already reviewed");
  if (updated.reward_won) await broadcastStock(s.event_id, s.challenge_id);
  if (approve) {
    broadcast(s.event_id, "leaderboard", await leaderboard(s.event_id));
    broadcast(s.event_id, "activity", { user: s.user_name, challenge: s.title, points: s.points, image: s.image_path, at: new Date().toISOString() });
  }
  await audit({
    actor: req.admin, action: approve ? "submission.approved" : "submission.rejected",
    targetType: "submission", targetId: id, eventId: s.event_id,
    details: { user: s.user_name, challenge: s.title, points: approve ? s.points : 0, note },
  });
  res.json(updated);
});

// ---- jurnalul ------------------------------------------------------------------------
router.get("/log", async (req, res) => {
  const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
  const before = req.query.before ? Number(req.query.before) : null;   // paginare după id
  const action = req.query.action ? String(req.query.action) : null;   // prefix, ex. 'challenge.'
  const actorType = req.query.actor_type ? String(req.query.actor_type) : null;
  const eventId = req.query.event_id ? Number(req.query.event_id) : null;
  const q = req.query.q ? `%${String(req.query.q).slice(0, 60)}%` : null;
  // Filtrul „Accounts” acoperă mai multe prefixe (conturi, prieteni, echipe).
  const prefixes = action === "accounts" ? ["auth.", "account.", "partner.", "role.", "user.", "admin.", "friend.", "crew."] : action ? [action] : null;
  res.json(await all(
    `SELECT l.*, e.name AS event_name FROM audit_log l LEFT JOIN events e ON e.id = l.event_id
     WHERE ($1::bigint IS NULL OR l.id < $1)
       AND ($2::text[] IS NULL OR l.action LIKE ANY (SELECT p || '%' FROM unnest($2::text[]) AS p))
       AND ($3::text IS NULL OR l.actor_type = $3)
       AND ($4::int IS NULL OR l.event_id = $4)
       AND ($5::text IS NULL OR l.actor_name ILIKE $5 OR l.details::text ILIKE $5)
     ORDER BY l.id DESC LIMIT $6`,
    before, prefixes, actorType, eventId, q, limit
  ));
});

export default router;
