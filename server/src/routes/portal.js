// Portalul organizatorilor: /api/portal/*
// Aceeași autentificare ca aplicația (header `x-user-id` primit de la /api/login).
import { Router } from "express";
import { all, run } from "../db.js";
import { audit } from "../audit.js";
import { currentUser, httpError } from "../lib.js";

const router = Router();

/** Starea contului + festivalurile și provocările proprii, cu statusul fiecăreia. */
router.get("/me", async (req, res) => {
  const u = await currentUser(req);
  if (u.role === "admin") throw httpError(403, "Use the admin login");
  const [events, challenges, submissions] = await Promise.all([
    all(
      `SELECT e.id, e.name, e.kind, e.venue, e.emoji, e.status, e.review_note, e.starts_at, e.ends_at, e.lat, e.lng, e.created_at,
              (SELECT COUNT(*) FROM challenges c WHERE c.event_id = e.id AND c.status = 'approved') AS challenge_count,
              (SELECT COUNT(*) FROM sub_events s WHERE s.event_id = e.id) AS sub_event_count
       FROM events e WHERE e.organizer_id = $1 ORDER BY e.created_at DESC`, u.id),
    all(
      `SELECT c.id, c.title, c.status, c.review_note, c.moderation->>'user_message' AS ai_message, c.created_at,
              e.name AS event_name
       FROM challenges c JOIN events e ON e.id = c.event_id
       WHERE c.creator_id = $1 AND c.source = 'community' ORDER BY c.created_at DESC LIMIT 30`, u.id),
    all(
      `SELECT s.id, s.status, s.reason, s.points_awarded, s.created_at, c.title AS challenge_title
       FROM submissions s JOIN challenges c ON c.id = s.challenge_id
       WHERE s.user_id = $1 ORDER BY s.created_at DESC LIMIT 30`, u.id),
  ]);
  res.json({ user: u, events, challenges, submissions });
});

/** Cerere pentru rolul de organizator sau sponsor (o aprobă adminul). */
router.post("/role-request", async (req, res) => {
  const u = await currentUser(req);
  const role = req.body?.role;
  if (!["organizer", "sponsor"].includes(role)) throw httpError(400, "role must be organizer or sponsor");
  if (u.role !== "attendee") throw httpError(409, `You're already ${u.role === "admin" ? "an admin" : `a${u.role === "organizer" ? "n" : ""} ${u.role}`}`);
  if (u.role_status === "pending") throw httpError(409, "Your request is already waiting for an admin");
  const orgName = String(req.body.org_name || "").trim().slice(0, 60) || null;
  const user = (await run(
    `UPDATE users SET requested_role = $2, role_status = 'pending', role_note = NULL, role_requested_at = now(),
       org_name = COALESCE($3, org_name)
     WHERE id = $1 RETURNING *`, u.id, role, orgName
  )).rows[0];
  await audit({ actor: user, action: "role.requested", targetType: "user", targetId: user.id, details: { role, org_name: user.org_name } });
  res.json(user);
});

export default router;
