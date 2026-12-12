// Prietenii pe hartă: /api/events/:id/*
//
//   GET  /social             { sharing, people, crew, invites } — ce desenează harta, cerut periodic de aplicație
//   POST /location/sharing   { on } → pornești / oprești partajarea locației la acest festival
//   POST /location           { lat, lng, accuracy } → poziția ta curentă (doar cât partajarea e pornită)
//
// Confidențialitate:
//   - partajarea e oprită implicit și pornește doar din butonul de pe hartă;
//   - te văd doar prietenii (prietenie acceptată) și colegii din echipa ta de la acest festival;
//   - poziția se păstrează doar cât ești la festival (sub FESTIVAL_RADIUS_M de centru); altfel ești ascuns;
//   - oprirea șterge poziția; după STALE_HOURS fără actualizări serverul o șterge singur;
//   - pozițiile nu trec prin fluxul live public (SSE), ci doar prin această rută, cu sesiune.
import { Router } from "express";
import { all, get, run } from "../db.js";
import { currentUser, haversine, httpError, visibleEvent } from "../lib.js";

const router = Router({ mergeParams: true });

const FESTIVAL_RADIUS_M = 5000;
const STALE_HOURS = 12;

const FRIEND_IDS = `SELECT CASE WHEN requester_id = $2 THEN addressee_id ELSE requester_id END AS id
  FROM friendships WHERE status = 'accepted' AND $2 IN (requester_id, addressee_id)`;

async function context(req) {
  const u = await currentUser(req);
  const e = await visibleEvent(req.params.id, u);
  return { u, e };
}

router.get("/social", async (req, res) => {
  const { u, e } = await context(req);
  const [mine, people, crew, invites] = await Promise.all([
    get("SELECT event_id, lat IS NOT NULL AS located FROM live_locations WHERE user_id = $1", u.id),
    all(
      `WITH crewmates AS (
         SELECT m.user_id FROM crew_members m
         JOIN crew_members me ON me.crew_id = m.crew_id AND me.user_id = $2 AND me.status = 'member'
         WHERE m.event_id = $1 AND m.status = 'member'
       ), friends AS (${FRIEND_IDS})
       SELECT u.id, u.name, u.avatar_url, l.lat, l.lng, l.accuracy_m,
              EXTRACT(EPOCH FROM now() - l.updated_at)::int AS age_s,
              EXISTS (SELECT 1 FROM crewmates c WHERE c.user_id = u.id) AS crew,
              EXISTS (SELECT 1 FROM friends f WHERE f.id = u.id) AS friend
       FROM live_locations l JOIN users u ON u.id = l.user_id AND u.status = 'active'
       WHERE l.event_id = $1 AND l.user_id <> $2 AND l.lat IS NOT NULL
         AND l.updated_at > now() - make_interval(hours => ${STALE_HOURS})
         AND (EXISTS (SELECT 1 FROM friends f WHERE f.id = u.id) OR EXISTS (SELECT 1 FROM crewmates c WHERE c.user_id = u.id))
       ORDER BY crew DESC, age_s ASC`, e.id, u.id
    ),
    get(
      `SELECT c.id, c.name, c.emoji, c.meet_lat, c.meet_lng, c.meet_label, c.meet_at, mb.name AS meet_by
       FROM crew_members m JOIN crews c ON c.id = m.crew_id LEFT JOIN users mb ON mb.id = c.meet_by
       WHERE m.event_id = $1 AND m.user_id = $2 AND m.status = 'member'`, e.id, u.id
    ),
    get("SELECT COUNT(*) AS n FROM crew_members WHERE event_id = $1 AND user_id = $2 AND status = 'invited'", e.id, u.id),
  ]);
  res.json({
    sharing: mine?.event_id === e.id,
    // „located”: serverul are o poziție a ta la festival (altfel ești ascuns, de ex. ești departe).
    located: mine?.event_id === e.id && mine.located,
    people,
    crew: crew && {
      id: crew.id, name: crew.name, emoji: crew.emoji,
      meet: crew.meet_lat == null ? null
        : { lat: crew.meet_lat, lng: crew.meet_lng, label: crew.meet_label, by: crew.meet_by, at: crew.meet_at },
    },
    invites: invites.n,
  });
});

router.post("/location/sharing", async (req, res) => {
  const { u, e } = await context(req);
  if (req.body?.on === true) {
    // Un singur festival odată: pornirea aici o oprește pe cea de la alt festival.
    await run(
      `INSERT INTO live_locations (user_id, event_id) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET
         event_id = EXCLUDED.event_id,
         lat = CASE WHEN live_locations.event_id = EXCLUDED.event_id THEN live_locations.lat END,
         lng = CASE WHEN live_locations.event_id = EXCLUDED.event_id THEN live_locations.lng END,
         accuracy_m = CASE WHEN live_locations.event_id = EXCLUDED.event_id THEN live_locations.accuracy_m END,
         updated_at = now()`, u.id, e.id
    );
    return res.json({ sharing: true });
  }
  if (req.body?.on === false) {
    await run("DELETE FROM live_locations WHERE user_id = $1", u.id);
    return res.json({ sharing: false });
  }
  throw httpError(400, "Send { on: true } or { on: false }");
});

router.post("/location", async (req, res) => {
  const { u, e } = await context(req);
  const lat = Number(req.body?.lat), lng = Number(req.body?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw httpError(400, "Invalid location");
  const accuracy = Number.isFinite(Number(req.body?.accuracy)) ? Math.min(Math.max(Number(req.body.accuracy), 0), 100000) : null;
  // Departe de festival nu păstrăm poziția: prietenii nu trebuie să vadă unde locuiești.
  const atFestival = haversine(lat, lng, e.lat, e.lng) <= FESTIVAL_RADIUS_M;
  const { rowCount } = await run(
    "UPDATE live_locations SET lat = $1, lng = $2, accuracy_m = $3, updated_at = now() WHERE user_id = $4 AND event_id = $5",
    atFestival ? lat : null, atFestival ? lng : null, atFestival ? accuracy : null, u.id, e.id
  );
  if (!rowCount) throw httpError(409, "Location sharing is off", { sharing: false });
  res.json({ sharing: true, located: atFestival });
});

/** Șterge pozițiile fără actualizări de STALE_HOURS (partajarea se oprește singură). */
export function startLocationCleanup() {
  const clean = () =>
    run(`DELETE FROM live_locations WHERE updated_at < now() - make_interval(hours => ${STALE_HOURS})`)
      .catch((e) => console.error("location cleanup:", e.message));
  clean();
  return setInterval(clean, 3600_000).unref();
}

export default router;
