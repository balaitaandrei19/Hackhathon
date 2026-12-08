import express from "express";
import multer from "multer";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { all, get, run, pool, waitForDb, redact, DATABASE_URL, UPLOAD_DIR } from "./db.js";
import { migrate } from "./migrate.js";
import { aiEnabled, verifySubmission, generateQuests } from "./ai.js";
import { refreshHype, eventHype, targetKey, hypeRow, cancelPendingHype } from "./hype.js";
import { subscribe, broadcast } from "./live.js";
import { seedIfEmpty } from "./seed.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: "1mb" }));
app.use("/uploads", express.static(UPLOAD_DIR, { maxAge: "1h" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)),
});

// ---- helpers ---------------------------------------------------------------
// Express 5 prinde singur erorile din handler-ele async, deci nu mai e nevoie de un wrapper.
const httpError = (status, message) => Object.assign(new Error(message), { status });

/** Id numeric din URL; altfel 404 (Postgres ar da eroare pe un id ca „abc”). */
function intId(value, notFound = "Not found") {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0 || n > 2147483647) throw httpError(404, notFound);
  return n;
}

/** Hackathon-grade auth: the client sends the id it got from /api/login. */
async function currentUser(req, { required = true } = {}) {
  const id = Number(req.get("x-user-id"));
  const user = Number.isInteger(id) && id > 0 && id <= 2147483647
    ? await get("SELECT * FROM users WHERE id = $1", id)
    : null;
  if (!user && required) throw httpError(401, "Log in first");
  return user;
}
const isStaff = (u) => u && (u.role === "organizer" || u.role === "sponsor");

function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371000, toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

async function userPoints(userId, eventId) {
  const row = eventId
    ? await get(
        `SELECT COALESCE(SUM(s.points_awarded), 0) AS p
         FROM submissions s JOIN challenges c ON c.id = s.challenge_id
         WHERE s.user_id = $1 AND c.event_id = $2`, userId, eventId)
    : await get("SELECT COALESCE(SUM(points_awarded), 0) AS p FROM submissions WHERE user_id = $1", userId);
  return row.p;
}

function leaderboard(eventId, limit = 20) {
  return all(
    `SELECT u.id, u.name, SUM(s.points_awarded) AS points, COUNT(*) AS quests
     FROM submissions s JOIN challenges c ON c.id = s.challenge_id JOIN users u ON u.id = s.user_id
     WHERE c.event_id = $1 AND s.status = 'approved'
     GROUP BY u.id ORDER BY points DESC, MIN(s.created_at) ASC LIMIT $2`,
    eventId, limit
  );
}

/**
 * Provocări + statistici într-o singură interogare:
 * `completions` = câte rezolvări aprobate, `my_status` = starea utilizatorului curent.
 */
const CHALLENGE_COLUMNS = `c.*,
  (SELECT COUNT(*) FROM submissions s WHERE s.challenge_id = c.id AND s.status = 'approved') AS completions,
  (SELECT s.status FROM submissions s WHERE s.challenge_id = c.id AND s.user_id = $2
     ORDER BY (s.status = 'approved') DESC LIMIT 1) AS my_status`;

const challengeWithStats = (challengeId, userId) =>
  get(`SELECT ${CHALLENGE_COLUMNS} FROM challenges c WHERE c.id = $1`, challengeId, userId ?? null);

// ---- auth ------------------------------------------------------------------
app.post("/api/login", async (req, res) => {
  const name = String(req.body.name || "").trim().slice(0, 32);
  const role = ["attendee", "organizer", "sponsor"].includes(req.body.role) ? req.body.role : "attendee";
  if (!name) throw httpError(400, "Pick a name");
  // ON CONFLICT: dacă numele există deja, nu se creează un al doilea cont (sigur și la cereri simultane).
  await run(
    "INSERT INTO users (name, role, org_name) VALUES ($1, $2, $3) ON CONFLICT (name) DO NOTHING",
    name, role, req.body.org_name || null
  );
  res.json(await get("SELECT * FROM users WHERE name = $1", name));
});

app.get("/api/me", async (req, res) => {
  const u = await currentUser(req);
  const completed = await all(
    `SELECT s.id, s.status, s.points_awarded, s.image_path, s.reason, s.created_at,
            c.id AS challenge_id, c.title, c.reward, c.source, c.sponsor_name, c.hashtag,
            e.name AS event_name, e.id AS event_id
     FROM submissions s JOIN challenges c ON c.id = s.challenge_id JOIN events e ON e.id = c.event_id
     WHERE s.user_id = $1 ORDER BY s.created_at DESC`, u.id
  );
  const rewards = completed.filter((s) => s.status === "approved" && s.reward);
  res.json({ ...u, points: await userPoints(u.id), completed, rewards });
});

app.get("/api/config", (_req, res) => res.json({ ai: aiEnabled }));

/** Verificare de sănătate: serverul și baza de date răspund. Folosită de Docker. */
app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, db: "up" });
  } catch {
    res.status(503).json({ ok: false, db: "down" });
  }
});

// ---- events ----------------------------------------------------------------
app.get("/api/events", async (_req, res) => {
  const events = await all(
    `SELECT e.*, (SELECT COUNT(*) FROM challenges c WHERE c.event_id = e.id) AS challenge_count
     FROM events e ORDER BY e.starts_at NULLS FIRST, e.id`
  );
  res.json(await Promise.all(events.map(async (e) => ({ ...e, hype: await hypeRow(targetKey(e.id)) }))));
});

app.get("/api/events/:id", async (req, res) => {
  const user = await currentUser(req, { required: false });
  const e = await get("SELECT * FROM events WHERE id = $1", intId(req.params.id, "Event not found"));
  if (!e) throw httpError(404, "Event not found");
  const [subEvents, challenges, ratings, hype, board, myPoints] = await Promise.all([
    all("SELECT * FROM sub_events WHERE event_id = $1 ORDER BY starts_at NULLS FIRST, id", e.id),
    all(
      `SELECT ${CHALLENGE_COLUMNS} FROM challenges c WHERE c.event_id = $1
       ORDER BY c.source != 'official', c.source != 'sponsor', c.created_at DESC`,
      e.id, user?.id ?? null
    ),
    user
      ? all("SELECT target_key, stars, comment FROM ratings WHERE user_id = $1 AND event_id = $2", user.id, e.id)
      : [],
    eventHype(e.id),
    leaderboard(e.id),
    user ? userPoints(user.id, e.id) : 0,
  ]);
  res.json({
    ...e,
    sub_events: subEvents,
    challenges,
    hype,
    leaderboard: board,
    my_points: myPoints,
    my_ratings: Object.fromEntries(ratings.map((r) => [r.target_key, r])),
  });
});

app.post("/api/events", async (req, res) => {
  const u = await currentUser(req);
  if (!isStaff(u)) throw httpError(403, "Only organizers can create events");
  const { name, kind = "festival", description = "", venue = "", lat, lng, starts_at, ends_at, emoji = "🎪" } = req.body;
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) throw httpError(400, "name, lat, lng required");
  const { rows } = await run(
    `INSERT INTO events (name, kind, description, venue, lat, lng, starts_at, ends_at, emoji, organizer_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    name, kind, description, venue, lat, lng, starts_at || null, ends_at || null, emoji, u.id
  );
  await refreshHype(rows[0].id, null);
  res.json(rows[0]);
});

app.post("/api/events/:id/sub-events", async (req, res) => {
  const u = await currentUser(req);
  if (!isStaff(u)) throw httpError(403, "Only organizers can add sub-events");
  const eventId = intId(req.params.id, "Event not found");
  if (!(await get("SELECT 1 FROM events WHERE id = $1", eventId))) throw httpError(404, "Event not found");
  const { name, kind = "artist", location_name = "", lat = null, lng = null, starts_at = null, ends_at = null } = req.body;
  if (!name) throw httpError(400, "name required");
  const { rows } = await run(
    `INSERT INTO sub_events (event_id, name, kind, location_name, lat, lng, starts_at, ends_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    eventId, name, kind, location_name, lat, lng, starts_at, ends_at
  );
  res.json(rows[0]);
});

// ---- challenges -------------------------------------------------------------
app.post("/api/events/:id/challenges", async (req, res) => {
  const u = await currentUser(req);
  const eventId = intId(req.params.id, "Event not found");
  const e = await get("SELECT * FROM events WHERE id = $1", eventId);
  if (!e) throw httpError(404, "Event not found");
  const b = req.body;
  if (!b.title || !b.description || !b.proof) throw httpError(400, "title, description and proof are required");
  if (!Number.isFinite(b.lat) || !Number.isFinite(b.lng)) throw httpError(400, "Pick a spot on the map");

  let source, points;
  if (isStaff(u)) {
    source = b.source === "ai" ? "ai" : u.role === "sponsor" ? "sponsor" : "official";
    points = Math.max(10, Math.min(500, Number(b.points) || 50));
  } else {
    // Organizers seed the map first: community quests unlock once official ones exist.
    const official = (await get(
      "SELECT COUNT(*) AS n FROM challenges WHERE event_id = $1 AND source IN ('official', 'sponsor', 'ai')", eventId
    )).n;
    if (!official) throw httpError(409, "Community quests unlock after the organizers publish the first official challenges");
    const mine = (await get(
      "SELECT COUNT(*) AS n FROM challenges WHERE event_id = $1 AND creator_id = $2 AND source = 'community'", eventId, u.id
    )).n;
    if (mine >= 5) throw httpError(429, "You can create up to 5 community quests per event");
    source = "community";
    points = Math.max(10, Math.min(60, Number(b.points) || 25)); // community quests are capped
  }

  // Un sub-eveniment trimis de client trebuie să aparțină acestui eveniment.
  let subEventId = b.sub_event_id ? Number(b.sub_event_id) : null;
  if (subEventId && !(await get("SELECT 1 FROM sub_events WHERE id = $1 AND event_id = $2", subEventId, eventId))) {
    subEventId = null;
  }

  const { rows } = await run(
    `INSERT INTO challenges (event_id, sub_event_id, creator_id, source, sponsor_name, title, description, proof, lat, lng, radius_m, points, reward, hashtag)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
    eventId, subEventId, u.id, source,
    source === "sponsor" ? b.sponsor_name || u.org_name || u.name : b.sponsor_name || null,
    String(b.title).slice(0, 80), String(b.description).slice(0, 400), String(b.proof).slice(0, 300),
    b.lat, b.lng, Math.max(30, Math.min(2000, Number(b.radius_m) || 150)), points,
    isStaff(u) ? b.reward || null : null,
    String(b.hashtag || "").replace(/[^\w]/g, "").slice(0, 40) || null
  );
  const c = await challengeWithStats(rows[0].id, u.id);
  broadcast(eventId, "challenge", c);
  res.json(c);
});

app.delete("/api/challenges/:id", async (req, res) => {
  const u = await currentUser(req);
  const c = await get("SELECT * FROM challenges WHERE id = $1", intId(req.params.id));
  if (!c) throw httpError(404, "Not found");
  if (c.creator_id !== u.id && u.role !== "organizer") throw httpError(403, "Not yours");
  await run("DELETE FROM challenges WHERE id = $1", c.id);
  broadcast(c.event_id, "challenge_removed", { id: c.id });
  res.json({ ok: true });
});

app.post("/api/events/:id/generate-quests", async (req, res) => {
  const u = await currentUser(req);
  const e = await get("SELECT * FROM events WHERE id = $1", intId(req.params.id, "Event not found"));
  if (!e) throw httpError(404, "Event not found");
  const subEvents = await all("SELECT * FROM sub_events WHERE event_id = $1", e.id);
  const existing = await all("SELECT title FROM challenges WHERE event_id = $1", e.id);
  const count = Math.max(1, Math.min(6, Number(req.body.count) || 4));
  const quests = await generateQuests({
    event: e, subEvents, existing, theme: String(req.body.theme || "").slice(0, 300), count,
    audience: isStaff(u) ? `the ${u.role} (${u.org_name || u.name})` : "an attendee making a quest for friends",
  });
  // Place each quest at its sub-event if known, else jitter around the venue.
  const byId = new Map(subEvents.map((s) => [s.id, s]));
  res.json(quests.map((q, i) => {
    const s = byId.get(q.sub_event_id);
    const ang = (i / quests.length) * 2 * Math.PI;
    return {
      ...q,
      sub_event_id: s ? s.id : null,
      lat: s?.lat ?? e.lat + 0.0012 * Math.sin(ang),
      lng: s?.lng ?? e.lng + 0.0016 * Math.cos(ang),
      points: isStaff(u) ? q.points : Math.min(60, q.points),
    };
  }));
});

// ---- submissions (geo + AI visual verification) ------------------------------
app.post("/api/challenges/:id/submit", upload.single("photo"), async (req, res) => {
  const u = await currentUser(req);
  const c = await get("SELECT * FROM challenges WHERE id = $1", intId(req.params.id, "Challenge not found"));
  if (!c) throw httpError(404, "Challenge not found");
  if (!req.file) throw httpError(400, "Attach a photo (jpeg, png, webp or gif, max 8 MB)");
  if (await get("SELECT 1 FROM submissions WHERE challenge_id = $1 AND user_id = $2 AND status = 'approved'", c.id, u.id))
    throw httpError(409, "You already completed this quest");
  if (c.creator_id === u.id && c.source === "community") throw httpError(403, "You can't complete your own quest");

  const lat = Number(req.body.lat), lng = Number(req.body.lng);
  const accuracy = Math.min(Number(req.body.accuracy) || 0, 200);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw httpError(400, "Location is required to verify you're on site");
  const distance = haversine(lat, lng, c.lat, c.lng);

  const hash = crypto.createHash("sha256").update(req.file.buffer).digest("hex");
  const dup = await get("SELECT user_id FROM submissions WHERE image_hash = $1 AND status = 'approved' LIMIT 1", hash);

  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" }[req.file.mimetype];
  const file = `${hash.slice(0, 20)}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, file), req.file.buffer);

  let verdict;
  if (distance > c.radius_m + accuracy) {
    verdict = { approved: false, confidence: 1, reason: `You're ${Math.round(distance)} m away — get within ${c.radius_m} m of the quest pin.` };
  } else if (dup) {
    verdict = { approved: false, confidence: 1, reason: "This exact photo was already used for a quest. Snap a fresh one!" };
  } else {
    const e = await get("SELECT * FROM events WHERE id = $1", c.event_id);
    try {
      verdict = await verifySubmission({ challenge: c, event: e, imageBuffer: req.file.buffer, mediaType: req.file.mimetype });
    } catch (err) {
      console.error("verification failed:", err.message);
      throw httpError(502, "The AI verifier is unavailable right now. Try again in a moment.");
    }
  }
  const approved = !!verdict.approved && (verdict.confidence ?? 1) >= 0.5;
  const pts = approved ? c.points : 0;
  const { rows } = await run(
    `INSERT INTO submissions (challenge_id, user_id, image_path, image_hash, lat, lng, distance_m, status, confidence, reason, points_awarded)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    c.id, u.id, `/uploads/${file}`, hash, lat, lng, distance, approved ? "approved" : "rejected",
    verdict.confidence ?? null, verdict.reason, pts
  );
  if (approved) {
    broadcast(c.event_id, "leaderboard", await leaderboard(c.event_id));
    broadcast(c.event_id, "activity", { user: u.name, challenge: c.title, points: pts, image: `/uploads/${file}`, at: new Date().toISOString() });
  }
  res.json({
    id: rows[0].id,
    status: approved ? "approved" : "rejected",
    points: pts,
    reward: approved ? c.reward : null,
    reason: verdict.reason,
    confidence: verdict.confidence,
    detected: verdict.detected || [],
    distance_m: Math.round(distance),
    image: `/uploads/${file}`,
    mock: !!verdict.mock,
  });
});

app.get("/api/events/:id/leaderboard", async (req, res) =>
  res.json(await leaderboard(intId(req.params.id, "Event not found"), 50))
);

app.get("/api/events/:id/feed", async (req, res) => {
  res.json(await all(
    `SELECT u.name AS "user", c.title AS challenge, s.points_awarded AS points, s.image_path AS image, s.created_at AS at
     FROM submissions s JOIN challenges c ON c.id = s.challenge_id JOIN users u ON u.id = s.user_id
     WHERE c.event_id = $1 AND s.status = 'approved' ORDER BY s.created_at DESC LIMIT 30`,
    intId(req.params.id, "Event not found")
  ));
});

// ---- ratings & hype ---------------------------------------------------------
app.post("/api/events/:id/ratings", async (req, res) => {
  const u = await currentUser(req);
  const eventId = intId(req.params.id, "Event not found");
  if (!(await get("SELECT 1 FROM events WHERE id = $1", eventId))) throw httpError(404, "Event not found");
  const subId = req.body.sub_event_id ? Number(req.body.sub_event_id) : null;
  if (subId && !(await get("SELECT 1 FROM sub_events WHERE id = $1 AND event_id = $2", subId, eventId)))
    throw httpError(404, "Unknown sub-event");
  const stars = Math.round(Number(req.body.stars));
  if (!(stars >= 1 && stars <= 5)) throw httpError(400, "stars must be 1-5");
  const comment = String(req.body.comment || "").trim().slice(0, 280) || null;
  const key = targetKey(eventId, subId);
  await run(
    `INSERT INTO ratings (user_id, event_id, sub_event_id, target_key, stars, comment) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (user_id, target_key) DO UPDATE SET stars = excluded.stars, comment = excluded.comment, created_at = now()`,
    u.id, eventId, subId, key, stars, comment
  );
  await refreshHype(eventId, subId);
  res.json(await hypeRow(key));
});

app.get("/api/events/:id/ratings", async (req, res) => {
  const key = req.query.sub ? `s:${Number(req.query.sub)}` : `e:${intId(req.params.id, "Event not found")}`;
  res.json(await all(
    `SELECT u.name AS "user", r.stars, r.comment, r.created_at FROM ratings r JOIN users u ON u.id = r.user_id
     WHERE r.target_key = $1 ORDER BY r.created_at DESC LIMIT 50`, key
  ));
});

app.get("/api/events/:id/stream", (req, res) => subscribe(intId(req.params.id, "Event not found"), res));

// ---- static client (production build) --------------------------------------
const dist = path.join(here, "..", "..", "client", "dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api|uploads).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

// Coduri de eroare PostgreSQL care înseamnă „date greșite de la client”, nu eroare de server.
const PG_CLIENT_ERRORS = {
  "22P02": "Invalid value",         // invalid_text_representation (ex. text în loc de număr)
  "22007": "Invalid date",          // invalid_datetime_format
  "22008": "Invalid date",          // datetime_field_overflow
  "23503": "Related item not found", // foreign_key_violation
  "23514": "Invalid value",         // check_violation
};

app.use((err, _req, res, _next) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err instanceof multer.MulterError) return res.status(400).json({ error: err.message });
  if (err.code && PG_CLIENT_ERRORS[err.code]) return res.status(400).json({ error: PG_CLIENT_ERRORS[err.code] });
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
});

// ---- pornire -------------------------------------------------------------------
try {
  await waitForDb();
  await migrate();
  await seedIfEmpty();
} catch (err) {
  console.error(`\n❌ ${err.message}\n`);
  await pool.end().catch(() => {});
  process.exit(1);
}

const port = Number(process.env.PORT || 3001);
const server = app.listen(port, () => {
  console.log(`QuestMap API on http://localhost:${port}  (AI: ${aiEnabled ? "Claude" : "mock mode"}, DB: ${redact(DATABASE_URL)})`);
});

// Oprire curată (Ctrl+C sau `docker stop`): închidem serverul și conexiunile la baza de date.
let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`\n${signal}: opresc serverul…`);
  cancelPendingHype();
  server.closeAllConnections?.(); // închide și conexiunile SSE deschise
  server.close();
  await pool.end().catch(() => {});
  process.exit(0);
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
