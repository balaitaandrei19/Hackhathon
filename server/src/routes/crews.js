// Echipe („crews”) și clasamentul prietenilor la un festival: /api/events/:id/*
//
//   GET    /crews                      { mine, invites, board, friends }
//   POST   /crews                      { name, emoji } → creezi o echipă și intri în ea
//   POST   /crews/:crewId/invites      { user_id } → inviți un prieten (doar membrii)
//   POST   /crews/:crewId/join         accepți invitația
//   DELETE /crews/:crewId/members/:uid tu: ieși / refuzi invitația; altcineva invitat: anulezi invitația
//   POST   /crews/:crewId/meet         { lat, lng, label } → punctul de întâlnire al echipei
//   DELETE /crews/:crewId/meet         șterge punctul de întâlnire
//   GET    /friends-board              tu + prietenii tăi, după punctele de la acest festival
//
// Reguli (impuse și de baza de date, vezi 006_crews_locations.sql):
//   - cel mult o echipă pe festival pentru fiecare om, cel mult MAX_CREW oameni (membri + invitați);
//   - inviți doar prieteni (prietenia acceptată), nu există „căpitan”: orice membru invită;
//   - punctele echipei = suma punctelor membrilor actuali la acest festival;
//   - când pleacă ultimul membru, echipa dispare.
import { Router } from "express";
import { all, get, run, transaction } from "../db.js";
import { audit } from "../audit.js";
import { currentUser, haversine, httpError, intId, visibleEvent } from "../lib.js";

const router = Router({ mergeParams: true });

export const MAX_CREW = 6;
export const CREW_EMOJIS = ["🏴‍☠️", "🦉", "🔥", "⚡", "🎧", "🌈", "🐙", "🚀", "👾", "🦄", "🌙", "🍕"];
/** Punctul de întâlnire trebuie să fie pe festival, nu în alt oraș. */
const MEET_MAX_DISTANCE_M = 5000;

/** Punctele fiecărui om la festivalul $1 (rezolvări aprobate). */
const POINTS_AT_EVENT = `SELECT s.user_id, SUM(s.points_awarded) AS points, COUNT(*) AS quests
  FROM submissions s JOIN challenges ch ON ch.id = s.challenge_id
  WHERE ch.event_id = $1 AND s.status = 'approved' GROUP BY s.user_id`;

const FRIEND_IDS = `SELECT CASE WHEN requester_id = $2 THEN addressee_id ELSE requester_id END AS id
  FROM friendships WHERE status = 'accepted' AND $2 IN (requester_id, addressee_id)`;

const isUniqueViolation = (err) => err?.code === "23505";

/** Festivalul din URL + contul logat. */
async function context(req) {
  const u = await currentUser(req);
  const e = await visibleEvent(req.params.id, u);
  return { u, e };
}

/** Echipa din URL, verificând că ține de acest festival. */
async function crewOf(e, crewId) {
  const c = await get("SELECT * FROM crews WHERE id = $1 AND event_id = $2", intId(crewId, "Crew not found"), e.id);
  if (!c) throw httpError(404, "Crew not found");
  return c;
}

const membership = (crewId, userId) =>
  get("SELECT status FROM crew_members WHERE crew_id = $1 AND user_id = $2", crewId, userId);

async function requireMember(c, u) {
  if ((await membership(c.id, u.id))?.status !== "member") throw httpError(403, "Only crew members can do that");
}

const crewBoard = (eventId) => all(
  `WITH pts AS (${POINTS_AT_EVENT})
   SELECT c.id, c.name, c.emoji, COUNT(*) AS members,
          COALESCE(SUM(pts.points), 0) AS points, COALESCE(SUM(pts.quests), 0) AS quests
   FROM crews c
   JOIN crew_members m ON m.crew_id = c.id AND m.status = 'member'
   JOIN users u ON u.id = m.user_id AND u.status = 'active'
   LEFT JOIN pts ON pts.user_id = m.user_id
   WHERE c.event_id = $1
   GROUP BY c.id ORDER BY points DESC, c.created_at ASC LIMIT 50`, eventId
);

router.get("/crews", async (req, res) => {
  const { u, e } = await context(req);
  const mine = await get(
    `SELECT c.id, c.name, c.emoji, c.created_at, c.meet_lat, c.meet_lng, c.meet_label, c.meet_at, mb.name AS meet_by
     FROM crew_members m JOIN crews c ON c.id = m.crew_id LEFT JOIN users mb ON mb.id = c.meet_by
     WHERE m.event_id = $1 AND m.user_id = $2 AND m.status = 'member'`, e.id, u.id
  );
  const [invites, board] = await Promise.all([
    all(
      `SELECT c.id, c.name, c.emoji, ib.name AS invited_by,
              (SELECT COUNT(*) FROM crew_members x WHERE x.crew_id = c.id AND x.status = 'member') AS members
       FROM crew_members m JOIN crews c ON c.id = m.crew_id LEFT JOIN users ib ON ib.id = m.invited_by
       WHERE m.event_id = $1 AND m.user_id = $2 AND m.status = 'invited' ORDER BY m.created_at DESC`, e.id, u.id
    ),
    crewBoard(e.id),
  ]);

  let crew = null, friends = [];
  if (mine) {
    const members = await all(
      `WITH pts AS (${POINTS_AT_EVENT})
       SELECT u.id, u.name, u.avatar_url, m.status, COALESCE(pts.points, 0) AS points, COALESCE(pts.quests, 0) AS quests
       FROM crew_members m JOIN users u ON u.id = m.user_id AND u.status = 'active' LEFT JOIN pts ON pts.user_id = u.id
       WHERE m.crew_id = $2 ORDER BY m.status = 'invited', points DESC, lower(u.name)`, e.id, mine.id
    );
    const rank = board.findIndex((b) => b.id === mine.id);
    crew = {
      id: mine.id, name: mine.name, emoji: mine.emoji, created_at: mine.created_at,
      rank: rank === -1 ? null : rank + 1,
      points: members.filter((m) => m.status === "member").reduce((sum, m) => sum + m.points, 0),
      members: members.filter((m) => m.status === "member"),
      invited: members.filter((m) => m.status === "invited"),
      meet: mine.meet_lat == null ? null
        : { lat: mine.meet_lat, lng: mine.meet_lng, label: mine.meet_label, by: mine.meet_by, at: mine.meet_at },
      slots: MAX_CREW - (await get("SELECT COUNT(*) AS n FROM crew_members WHERE crew_id = $1", mine.id)).n,
    };
    // Prietenii tăi și dacă îi poți invita: liber, deja în altă echipă sau deja invitat aici.
    friends = await all(
      `SELECT u.id, u.name, u.avatar_url,
              CASE WHEN EXISTS (SELECT 1 FROM crew_members x WHERE x.crew_id = $3 AND x.user_id = u.id) THEN 'here'
                   WHEN EXISTS (SELECT 1 FROM crew_members x WHERE x.event_id = $1 AND x.user_id = u.id AND x.status = 'member') THEN 'taken'
                   ELSE 'free' END AS state
       FROM (${FRIEND_IDS}) f JOIN users u ON u.id = f.id AND u.status = 'active' AND u.role <> 'admin'
       ORDER BY lower(u.name)`, e.id, u.id, mine.id
    );
  }
  res.json({ mine: crew, invites, board, friends, max: MAX_CREW, emojis: CREW_EMOJIS });
});

router.post("/crews", async (req, res) => {
  const { u, e } = await context(req);
  const name = String(req.body?.name ?? "").trim().replace(/\s+/g, " ").normalize("NFC");
  if (name.length < 2 || name.length > 24) throw httpError(400, "Crew name: 2–24 characters");
  const emoji = CREW_EMOJIS.includes(req.body?.emoji) ? req.body.emoji : CREW_EMOJIS[0];

  const already = await get("SELECT 1 FROM crew_members WHERE event_id = $1 AND user_id = $2 AND status = 'member'", e.id, u.id);
  if (already) throw httpError(409, "You're already in a crew at this festival. Leave it first");

  const crewId = await transaction(async (tx) => {
    const { rows } = await tx.run(
      "INSERT INTO crews (event_id, name, emoji, created_by) VALUES ($1, $2, $3, $4) RETURNING id", e.id, name, emoji, u.id
    ).catch((err) => { throw isUniqueViolation(err) ? httpError(409, `There's already a crew called “${name}” here`) : err; });
    const id = rows[0].id;
    await tx.run(
      "INSERT INTO crew_members (crew_id, event_id, user_id, status, joined_at) VALUES ($1, $2, $3, 'member', now())", id, e.id, u.id
    ).catch((err) => { throw isUniqueViolation(err) ? httpError(409, "You're already in a crew at this festival. Leave it first") : err; });
    // Ești în echipă: celelalte invitații de la acest festival nu mai au rost.
    await tx.run("DELETE FROM crew_members WHERE event_id = $1 AND user_id = $2 AND status = 'invited'", e.id, u.id);
    return id;
  });
  await audit({ actor: u, action: "crew.created", targetType: "crew", targetId: crewId, eventId: e.id, details: { crew: name } });
  res.status(201).json({ id: crewId });
});

router.post("/crews/:crewId/invites", async (req, res) => {
  const { u, e } = await context(req);
  const c = await crewOf(e, req.params.crewId);
  await requireMember(c, u);
  const target = await get("SELECT id, name FROM users WHERE id = $1 AND status = 'active' AND role <> 'admin'", intId(req.body?.user_id, "User not found"));
  if (!target) throw httpError(404, "User not found");
  const friends = await get(`SELECT 1 FROM (${FRIEND_IDS}) f WHERE f.id = $1`, target.id, u.id);
  if (!friends) throw httpError(403, `You can only invite friends. Add ${target.name} as a friend first`);

  await transaction(async (tx) => {
    // Blocăm rândul echipei ca două invitații simultane să nu treacă peste limită.
    await tx.run("SELECT id FROM crews WHERE id = $1 FOR UPDATE", c.id);
    const here = await tx.get("SELECT status FROM crew_members WHERE crew_id = $1 AND user_id = $2", c.id, target.id);
    if (here) throw httpError(409, here.status === "member" ? `${target.name} is already in your crew` : `${target.name} is already invited`);
    const taken = await tx.get("SELECT 1 FROM crew_members WHERE event_id = $1 AND user_id = $2 AND status = 'member'", e.id, target.id);
    if (taken) throw httpError(409, `${target.name} is already in another crew here`);
    const { n } = await tx.get("SELECT COUNT(*) AS n FROM crew_members WHERE crew_id = $1", c.id);
    if (n >= MAX_CREW) throw httpError(409, `A crew has at most ${MAX_CREW} people (invites included)`);
    await tx.run(
      "INSERT INTO crew_members (crew_id, event_id, user_id, status, invited_by) VALUES ($1, $2, $3, 'invited', $4)", c.id, e.id, target.id, u.id
    );
  });
  await audit({ actor: u, action: "crew.invited", targetType: "crew", targetId: c.id, eventId: e.id, details: { crew: c.name, user: target.name } });
  res.status(201).json({ ok: true, name: target.name });
});

router.post("/crews/:crewId/join", async (req, res) => {
  const { u, e } = await context(req);
  const c = await crewOf(e, req.params.crewId);
  await transaction(async (tx) => {
    const { rowCount } = await tx.run(
      "UPDATE crew_members SET status = 'member', joined_at = now() WHERE crew_id = $1 AND user_id = $2 AND status = 'invited'", c.id, u.id
    ).catch((err) => { throw isUniqueViolation(err) ? httpError(409, "You're already in a crew at this festival. Leave it first") : err; });
    if (!rowCount) throw httpError(404, "That invite is no longer there");
    await tx.run("DELETE FROM crew_members WHERE event_id = $1 AND user_id = $2 AND status = 'invited'", e.id, u.id);
  });
  await audit({ actor: u, action: "crew.joined", targetType: "crew", targetId: c.id, eventId: e.id, details: { crew: c.name } });
  res.json({ ok: true, name: c.name });
});

router.delete("/crews/:crewId/members/:userId", async (req, res) => {
  const { u, e } = await context(req);
  const c = await crewOf(e, req.params.crewId);
  const targetId = intId(req.params.userId, "User not found");

  if (targetId === u.id) {
    const result = await transaction(async (tx) => {
      const { rows } = await tx.run("DELETE FROM crew_members WHERE crew_id = $1 AND user_id = $2 RETURNING status", c.id, u.id);
      if (!rows.length) throw httpError(404, "You're not in this crew");
      if (rows[0].status === "invited") return "declined";
      // Ultimul membru a plecat: echipa (și invitațiile ei) dispare.
      const left = await tx.get("SELECT COUNT(*) AS n FROM crew_members WHERE crew_id = $1 AND status = 'member'", c.id);
      if (left.n === 0) {
        await tx.run("DELETE FROM crews WHERE id = $1", c.id);
        return "disbanded";
      }
      return "left";
    });
    if (result !== "declined") {
      await audit({ actor: u, action: "crew.left", targetType: "crew", targetId: c.id, eventId: e.id, details: { crew: c.name, disbanded: result === "disbanded" } });
    }
    return res.json({ ok: true, result });
  }

  // Altcineva: un membru poate anula doar o invitație. Nu există „dat afară”.
  await requireMember(c, u);
  const { rowCount } = await run(
    "DELETE FROM crew_members WHERE crew_id = $1 AND user_id = $2 AND status = 'invited'", c.id, targetId
  );
  if (!rowCount) throw httpError(404, "There's no pending invite for this person");
  res.json({ ok: true, result: "cancelled" });
});

router.post("/crews/:crewId/meet", async (req, res) => {
  const { u, e } = await context(req);
  const c = await crewOf(e, req.params.crewId);
  await requireMember(c, u);
  const lat = Number(req.body?.lat), lng = Number(req.body?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw httpError(400, "Pick a spot on the map");
  if (haversine(lat, lng, e.lat, e.lng) > MEET_MAX_DISTANCE_M) throw httpError(400, "The meet point has to be at the festival");
  const label = String(req.body?.label ?? "").trim().replace(/\s+/g, " ").slice(0, 40) || "Meet here";
  await run(
    "UPDATE crews SET meet_lat = $1, meet_lng = $2, meet_label = $3, meet_by = $4, meet_at = now() WHERE id = $5",
    lat, lng, label, u.id, c.id
  );
  await audit({ actor: u, action: "crew.meet_set", targetType: "crew", targetId: c.id, eventId: e.id, details: { crew: c.name, label } });
  res.json({ ok: true });
});

router.delete("/crews/:crewId/meet", async (req, res) => {
  const { u, e } = await context(req);
  const c = await crewOf(e, req.params.crewId);
  await requireMember(c, u);
  await run("UPDATE crews SET meet_lat = NULL, meet_lng = NULL, meet_label = NULL, meet_by = NULL, meet_at = NULL WHERE id = $1", c.id);
  res.json({ ok: true });
});

router.get("/friends-board", async (req, res) => {
  const { u, e } = await context(req);
  res.json(await all(
    `WITH pts AS (${POINTS_AT_EVENT}), people AS (SELECT $2::int AS id UNION ${FRIEND_IDS})
     SELECT u.id, u.name, u.avatar_url, COALESCE(pts.points, 0) AS points, COALESCE(pts.quests, 0) AS quests
     FROM people JOIN users u ON u.id = people.id AND u.status = 'active' LEFT JOIN pts ON pts.user_id = u.id
     ORDER BY points DESC, quests DESC, lower(u.name)`, e.id, u.id
  ));
});

export default router;
