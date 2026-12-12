// Programul festivalului: /api/events/:id/*
//
//   GET    /lineup                 { demo, sets } — programul, stelele mele, colegii de echipă care au salvat fiecare set
//   PUT    /lineup/:setId          salvezi un set (stea)
//   DELETE /lineup/:setId          scoți steaua
//   GET    /sub-events             lista pentru editor (organizatorul festivalului sau adminul)
//   POST   /sub-events             { name, kind, location_name, lat, lng, starts_at, ends_at }
//   PATCH  /sub-events/:setId      aceleași câmpuri, doar cele trimise; provocările „during a set” își mută ora
//   DELETE /sub-events/:setId      provocările lui rămân, cu intervalul pe care îl aveau
import { Router } from "express";
import { all, get, run, transaction } from "../db.js";
import { audit } from "../audit.js";
import { broadcast } from "../live.js";
import { currentUser, httpError, intId, isStaff, visibleEvent } from "../lib.js";
import { parseTime } from "../windows.js";

const router = Router({ mergeParams: true });
const KINDS = ["artist", "stage", "panel", "workshop", "food"];

// ---- programul, pentru fani ------------------------------------------------------------------
router.get("/lineup", async (req, res) => {
  const u = await currentUser(req);
  const e = await visibleEvent(req.params.id, u);
  const sets = await all(
    `SELECT s.id, s.name, s.kind, s.location_name, s.lat, s.lng, s.starts_at, s.ends_at,
            EXISTS (SELECT 1 FROM saved_sets v WHERE v.sub_event_id = s.id AND v.user_id = $2) AS saved,
            COALESCE((
              SELECT json_agg(json_build_object('id', x.id, 'name', x.name, 'avatar_url', x.avatar_url) ORDER BY lower(x.name))
              FROM saved_sets v JOIN users x ON x.id = v.user_id AND x.status = 'active'
              JOIN crew_members m ON m.user_id = v.user_id AND m.event_id = $1 AND m.status = 'member'
              JOIN crew_members me ON me.crew_id = m.crew_id AND me.user_id = $2 AND me.status = 'member'
              WHERE v.sub_event_id = s.id AND v.user_id <> $2
            ), '[]'::json) AS crew
     FROM sub_events s WHERE s.event_id = $1 AND s.starts_at IS NOT NULL ORDER BY s.starts_at, s.id`, e.id, u.id
  );
  res.json({ demo: e.demo_lineup, sets });
});

async function setOf(e, id) {
  const s = await get("SELECT * FROM sub_events WHERE id = $1 AND event_id = $2", intId(id, "Set not found"), e.id);
  if (!s) throw httpError(404, "Set not found");
  return s;
}

router.put("/lineup/:setId", async (req, res) => {
  const u = await currentUser(req);
  const e = await visibleEvent(req.params.id, u);
  const s = await setOf(e, req.params.setId);
  if (!s.starts_at) throw httpError(409, `${s.name} isn't on the schedule yet`);
  const { rowCount } = await run("INSERT INTO saved_sets (user_id, sub_event_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", u.id, s.id);
  if (rowCount) await audit({ actor: u, action: "lineup.saved", targetType: "subevent", targetId: s.id, eventId: e.id, details: { set: s.name } });
  res.json({ saved: true });
});

router.delete("/lineup/:setId", async (req, res) => {
  const u = await currentUser(req);
  const e = await visibleEvent(req.params.id, u);
  const s = await setOf(e, req.params.setId);
  const { rowCount } = await run("DELETE FROM saved_sets WHERE user_id = $1 AND sub_event_id = $2", u.id, s.id);
  if (rowCount) await audit({ actor: u, action: "lineup.unsaved", targetType: "subevent", targetId: s.id, eventId: e.id, details: { set: s.name } });
  res.json({ saved: false });
});

// ---- editarea programului ----------------------------------------------------------------------
async function editor(req) {
  const u = await currentUser(req, { allowAdmin: true });
  const e = await get("SELECT * FROM events WHERE id = $1", intId(req.params.id, "Event not found"));
  if (!e) throw httpError(404, "Event not found");
  if (u.role !== "admin" && (!isStaff(u) || e.organizer_id !== u.id)) throw httpError(403, "Only the festival's organizer can edit the line-up");
  return { u, e };
}

/** Câmpurile unui set, peste valorile de dinainte (la editare). */
async function parseSet(b, e, before = {}) {
  const has = (k) => b?.[k] !== undefined;
  const name = has("name") ? String(b.name ?? "").trim().replace(/\s+/g, " ").slice(0, 80) : before.name;
  if (!name) throw httpError(400, "name required");
  const kind = has("kind") ? b.kind : before.kind ?? "artist";
  if (!KINDS.includes(kind)) throw httpError(400, "Unknown line-up type");
  const place = has("location_name") ? String(b.location_name ?? "").trim().slice(0, 80) || null : before.location_name ?? null;
  const starts = has("starts_at") ? parseTime(b.starts_at, "start time") : before.starts_at ? new Date(before.starts_at) : null;
  const ends = has("ends_at") ? parseTime(b.ends_at, "end time") : before.ends_at ? new Date(before.ends_at) : null;
  if (ends && !starts) throw httpError(400, "Add a start time too");
  if (ends && ends <= starts) throw httpError(400, "The set has to end after it starts");

  const coord = (v) => (v == null || v === "" ? null : Number(v));
  let lat = has("lat") ? coord(b.lat) : before.lat ?? null;
  let lng = has("lng") ? coord(b.lng) : before.lng ?? null;
  if ((lat !== null && !(Math.abs(lat) <= 90)) || (lng !== null && !(Math.abs(lng) <= 180))) throw httpError(400, "Invalid location");
  // Scena are deja un loc pe hartă, de la alt set: îl refolosim.
  if (place && !has("lat") && (lat === null || place !== before.location_name)) {
    const stage = await get(
      `SELECT lat, lng FROM sub_events WHERE event_id = $1 AND lower(location_name) = lower($2)
         AND lat IS NOT NULL AND lng IS NOT NULL ORDER BY id LIMIT 1`, e.id, place
    );
    if (stage) ({ lat, lng } = stage);
  }
  return [name, kind, place, lat, lng, starts, ends];
}

router.get("/sub-events", async (req, res) => {
  const { e } = await editor(req);
  res.json(await all("SELECT * FROM sub_events WHERE event_id = $1 ORDER BY starts_at NULLS LAST, id", e.id));
});

router.post("/sub-events", async (req, res) => {
  const { u, e } = await editor(req);
  const { rows } = await run(
    `INSERT INTO sub_events (event_id, name, kind, location_name, lat, lng, starts_at, ends_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`, e.id, ...(await parseSet(req.body, e))
  );
  await audit({ actor: u, action: "subevent.created", targetType: "event", targetId: e.id, eventId: e.id, details: { name: rows[0].name } });
  broadcast(e.id, "lineup", {});
  res.json(rows[0]);
});

router.patch("/sub-events/:setId", async (req, res) => {
  const { u, e } = await editor(req);
  const before = await setOf(e, req.params.setId);
  const values = await parseSet(req.body, e, before);
  const [starts, ends] = values.slice(5);
  const set = await transaction(async (tx) => {
    const quests = await tx.get(
      "SELECT COUNT(*) AS n FROM challenges WHERE sub_event_id = $1 AND window_kind = 'set' AND status <> 'removed'", before.id
    );
    if (quests.n && (!starts || !ends)) throw httpError(409, "Quests are open during this set, so it needs a start and an end time");
    const row = (await tx.run(
      `UPDATE sub_events SET name = $2, kind = $3, location_name = $4, lat = $5, lng = $6, starts_at = $7, ends_at = $8
       WHERE id = $1 RETURNING *`, before.id, ...values
    )).rows[0];
    if (starts && ends) {
      await tx.run("UPDATE challenges SET active_from = $2, active_until = $3 WHERE sub_event_id = $1 AND window_kind = 'set'", before.id, starts, ends);
    }
    return row;
  });
  await audit({
    actor: u, action: "subevent.updated", targetType: "event", targetId: e.id, eventId: e.id,
    details: { name: set.name, starts_at: set.starts_at, ends_at: set.ends_at },
  });
  broadcast(e.id, "lineup", {});
  res.json(set);
});

router.delete("/sub-events/:setId", async (req, res) => {
  const { u, e } = await editor(req);
  const s = await setOf(e, req.params.setId);
  await transaction(async (tx) => {
    await tx.run("UPDATE challenges SET window_kind = 'custom' WHERE sub_event_id = $1 AND window_kind = 'set'", s.id);
    await tx.run("DELETE FROM hype WHERE target_key = $1", `s:${s.id}`);
    await tx.run("DELETE FROM sub_events WHERE id = $1", s.id); // stelele și recenziile setului dispar odată cu el
  });
  await audit({ actor: u, action: "subevent.deleted", targetType: "event", targetId: e.id, eventId: e.id, details: { name: s.name } });
  broadcast(e.id, "lineup", {});
  res.json({ ok: true });
});

export default router;
