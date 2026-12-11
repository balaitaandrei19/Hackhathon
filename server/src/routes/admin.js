// API-ul adminului: /api/admin/*
// Toate rutele, în afară de /login, cer `Authorization: Bearer <token>`.
import { Router } from "express";
import { all, get, run } from "../db.js";
import { audit } from "../audit.js";
import { broadcast } from "../live.js";
import { refreshHype } from "../hype.js";
import { httpError, intId, leaderboard, challengeWithStats, parseEventBody } from "../lib.js";
import {
  ADMIN_USER, adminLoginEnabled, checkCredentials, issueToken, requireAdmin, ensureAdminAccount,
  tooManyFailures, recordFailure, clearFailures,
} from "../admin-auth.js";

const router = Router();

/** Decizia trimisă de panou: 'approve' sau 'reject' / 'remove', plus o notă opțională. */
function decisionOf(body, negative = "reject") {
  const d = body?.decision;
  if (d !== "approve" && d !== negative) throw httpError(400, `decision must be 'approve' or '${negative}'`);
  return { approve: d === "approve", note: String(body.note || "").trim().slice(0, 300) || null };
}

// ---- login -------------------------------------------------------------------
router.post("/login", async (req, res) => {
  if (!adminLoginEnabled) throw httpError(503, "Admin login is disabled: set ADMIN_PASSWORD on the server");
  if (tooManyFailures(req.ip)) throw httpError(429, "Too many failed attempts. Try again in 15 minutes.");
  const { username = "", password = "" } = req.body || {};
  if (!checkCredentials(username, password)) {
    recordFailure(req.ip);
    await audit({ action: "admin.login_failed", details: { username: String(username).slice(0, 40), ip: req.ip } });
    throw httpError(401, "Wrong username or password");
  }
  clearFailures(req.ip);
  const admin = await ensureAdminAccount();
  if (!admin) throw httpError(409, `A regular user is already called “${ADMIN_USER}” — set another ADMIN_USER in server/.env`);
  await audit({ actor: admin, action: "admin.login", details: { ip: req.ip } });
  res.json({ token: issueToken(admin.id), user: { id: admin.id, name: admin.name, role: admin.role } });
});

router.use(requireAdmin);

router.get("/me", (req, res) => res.json({ id: req.admin.id, name: req.admin.name, role: req.admin.role }));

// ---- ce așteaptă o decizie ---------------------------------------------------------
router.get("/queue", async (_req, res) => {
  const [roles, events, challenges, submissions] = await Promise.all([
    all(`SELECT id, name, requested_role, org_name, role_requested_at
         FROM users WHERE role_status = 'pending' ORDER BY role_requested_at`),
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
  ]);
  res.json({
    counts: { roles: roles.length, events: events.length, challenges: challenges.length, submissions: submissions.length },
    roles, events, challenges, submissions,
  });
});

// ---- cereri de organizator / sponsor ----------------------------------------------
router.post("/roles/:id", async (req, res) => {
  const { approve, note } = decisionOf(req.body);
  const user = (await run(
    approve
      ? `UPDATE users SET role = requested_role, role_status = 'approved', role_note = $2
         WHERE id = $1 AND role_status = 'pending' RETURNING *`
      : `UPDATE users SET role_status = 'rejected', role_note = $2
         WHERE id = $1 AND role_status = 'pending' RETURNING *`,
    intId(req.params.id), note
  )).rows[0];
  if (!user) throw httpError(409, "This request was already handled");
  await audit({
    actor: req.admin, action: approve ? "role.approved" : "role.rejected",
    targetType: "user", targetId: user.id, details: { user: user.name, role: user.requested_role, note },
  });
  res.json(user);
});

// ---- festivaluri ---------------------------------------------------------------------
router.get("/events", async (_req, res) => {
  res.json(await all(
    `SELECT e.id, e.name, e.kind, e.venue, e.emoji, e.status, e.starts_at, e.ends_at, e.lat, e.lng, e.review_note, e.created_at,
            u.name AS organizer_name,
            (SELECT COUNT(*) FROM challenges c WHERE c.event_id = e.id AND c.status = 'approved') AS challenge_count
     FROM events e LEFT JOIN users u ON u.id = e.organizer_id
     ORDER BY (e.status = 'pending') DESC, e.created_at DESC`
  ));
});

/** Adminul poate crea direct un festival (aprobat imediat). */
router.post("/events", async (req, res) => {
  const f = parseEventBody(req.body);
  const organizerId = req.body.organizer_id ? Number(req.body.organizer_id) : null;
  if (organizerId && !(await get("SELECT 1 FROM users WHERE id = $1 AND role = 'organizer'", organizerId)))
    throw httpError(400, "organizer_id must be an approved organizer");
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
  const updated = (await run(
    `UPDATE submissions SET status = $2, points_awarded = $3, reason = $4, review_note = $5, reviewed_at = now()
     WHERE id = $1 AND status = 'pending_review' RETURNING *`,
    id, approve ? "approved" : "rejected", approve ? s.points : 0, reason, note
  )).rows[0];
  if (!updated) throw httpError(409, "This photo was already reviewed");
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

// ---- utilizatori cu roluri speciale -----------------------------------------------------
router.get("/users", async (_req, res) => {
  res.json(await all(
    `SELECT id, name, role, org_name, requested_role, role_status, role_note, role_requested_at, created_at,
            (SELECT COUNT(*) FROM events e WHERE e.organizer_id = u.id) AS events
     FROM users u WHERE role IN ('organizer', 'sponsor') OR role_status IS NOT NULL
     ORDER BY role_status = 'pending' DESC, role, name`
  ));
});

/** Schimbă rolul cuiva (ex. retrage drepturile de organizator). */
router.post("/users/:id/role", async (req, res) => {
  const role = req.body?.role;
  if (!["attendee", "organizer", "sponsor"].includes(role)) throw httpError(400, "role must be attendee, organizer or sponsor");
  const before = await get("SELECT * FROM users WHERE id = $1", intId(req.params.id));
  if (!before) throw httpError(404, "User not found");
  if (before.role === "admin") throw httpError(403, "The admin account can't be changed here");
  const user = (await run(
    `UPDATE users SET role = $2, role_status = CASE WHEN $2 = 'attendee' THEN role_status ELSE 'approved' END
     WHERE id = $1 RETURNING *`, before.id, role
  )).rows[0];
  await audit({
    actor: req.admin, action: "role.changed", targetType: "user", targetId: user.id,
    details: { user: user.name, from: before.role, to: role },
  });
  res.json(user);
});

// ---- jurnalul ------------------------------------------------------------------------
router.get("/log", async (req, res) => {
  const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
  const before = req.query.before ? Number(req.query.before) : null;   // paginare după id
  const action = req.query.action ? String(req.query.action) : null;   // prefix, ex. 'challenge.'
  const actorType = req.query.actor_type ? String(req.query.actor_type) : null;
  const eventId = req.query.event_id ? Number(req.query.event_id) : null;
  const q = req.query.q ? `%${String(req.query.q).slice(0, 60)}%` : null;
  res.json(await all(
    `SELECT l.*, e.name AS event_name FROM audit_log l LEFT JOIN events e ON e.id = l.event_id
     WHERE ($1::bigint IS NULL OR l.id < $1)
       AND ($2::text IS NULL OR l.action LIKE $2 || '%')
       AND ($3::text IS NULL OR l.actor_type = $3)
       AND ($4::int IS NULL OR l.event_id = $4)
       AND ($5::text IS NULL OR l.actor_name ILIKE $5 OR l.details::text ILIKE $5)
     ORDER BY l.id DESC LIMIT $6`,
    before, action, actorType, eventId, q, limit
  ));
});

export default router;
