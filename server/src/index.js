import express from "express";
import multer from "multer";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { all, get, run, UPLOAD_DIR } from "./db.js";
import { aiEnabled, verifySubmission, generateQuests } from "./ai.js";
import { refreshHype, eventHype, targetKey, hypeRow } from "./hype.js";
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
const httpError = (status, message) => Object.assign(new Error(message), { status });
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Hackathon-grade auth: the client sends the id it got from /api/login. */
function currentUser(req, { required = true } = {}) {
  const id = Number(req.get("x-user-id"));
  const user = id ? get("SELECT * FROM users WHERE id = ?", id) : null;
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

function userPoints(userId, eventId) {
  const row = eventId
    ? get(`SELECT COALESCE(SUM(s.points_awarded),0) p FROM submissions s JOIN challenges c ON c.id = s.challenge_id
           WHERE s.user_id = ? AND c.event_id = ?`, userId, eventId)
    : get("SELECT COALESCE(SUM(points_awarded),0) p FROM submissions WHERE user_id = ?", userId);
  return row.p;
}

function leaderboard(eventId, limit = 20) {
  return all(
    `SELECT u.id, u.name, SUM(s.points_awarded) AS points, COUNT(*) AS quests
     FROM submissions s JOIN challenges c ON c.id = s.challenge_id JOIN users u ON u.id = s.user_id
     WHERE c.event_id = ? AND s.status = 'approved'
     GROUP BY u.id ORDER BY points DESC, MIN(s.created_at) ASC LIMIT ?`,
    eventId, limit
  );
}

function challengeWithStats(c, userId) {
  const stats = get(
    "SELECT COUNT(*) n FROM submissions WHERE challenge_id = ? AND status = 'approved'", c.id
  );
  const mine = userId
    ? get("SELECT status FROM submissions WHERE challenge_id = ? AND user_id = ? ORDER BY status = 'approved' DESC LIMIT 1", c.id, userId)
    : null;
  return { ...c, completions: stats.n, my_status: mine?.status || null };
}

// ---- auth ------------------------------------------------------------------
app.post("/api/login", (req, res) => {
  const name = String(req.body.name || "").trim().slice(0, 32);
  const role = ["attendee", "organizer", "sponsor"].includes(req.body.role) ? req.body.role : "attendee";
  if (!name) throw httpError(400, "Pick a name");
  let user = get("SELECT * FROM users WHERE name = ?", name);
  if (!user) {
    const r = run("INSERT INTO users (name, role, org_name) VALUES (?, ?, ?)", name, role, req.body.org_name || null);
    user = get("SELECT * FROM users WHERE id = ?", r.lastInsertRowid);
  }
  res.json(user);
});

app.get("/api/me", (req, res) => {
  const u = currentUser(req);
  const completed = all(
    `SELECT s.id, s.status, s.points_awarded, s.image_path, s.reason, s.created_at,
            c.id challenge_id, c.title, c.reward, c.source, c.sponsor_name, c.hashtag, e.name event_name, e.id event_id
     FROM submissions s JOIN challenges c ON c.id = s.challenge_id JOIN events e ON e.id = c.event_id
     WHERE s.user_id = ? ORDER BY s.created_at DESC`, u.id
  );
  const rewards = completed.filter((s) => s.status === "approved" && s.reward);
  res.json({ ...u, points: userPoints(u.id), completed, rewards });
});

app.get("/api/config", (_req, res) => res.json({ ai: aiEnabled }));

// ---- events ----------------------------------------------------------------
app.get("/api/events", (_req, res) => {
  const events = all("SELECT * FROM events ORDER BY starts_at");
  res.json(
    events.map((e) => ({
      ...e,
      challenge_count: get("SELECT COUNT(*) n FROM challenges WHERE event_id = ?", e.id).n,
      hype: hypeRow(targetKey(e.id)),
    }))
  );
});

app.get("/api/events/:id", (req, res) => {
  const user = currentUser(req, { required: false });
  const e = get("SELECT * FROM events WHERE id = ?", req.params.id);
  if (!e) throw httpError(404, "Event not found");
  const subEvents = all("SELECT * FROM sub_events WHERE event_id = ? ORDER BY starts_at", e.id);
  const challenges = all("SELECT * FROM challenges WHERE event_id = ? ORDER BY source != 'official', source != 'sponsor', created_at DESC", e.id)
    .map((c) => challengeWithStats(c, user?.id));
  const myRatings = user
    ? Object.fromEntries(all("SELECT target_key, stars, comment FROM ratings WHERE user_id = ? AND event_id = ?", user.id, e.id).map((r) => [r.target_key, r]))
    : {};
  res.json({
    ...e,
    sub_events: subEvents,
    challenges,
    hype: eventHype(e.id),
    leaderboard: leaderboard(e.id),
    my_points: user ? userPoints(user.id, e.id) : 0,
    my_ratings: myRatings,
  });
});

app.post("/api/events", (req, res) => {
  const u = currentUser(req);
  if (!isStaff(u)) throw httpError(403, "Only organizers can create events");
  const { name, kind = "festival", description = "", venue = "", lat, lng, starts_at, ends_at, emoji = "🎪" } = req.body;
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) throw httpError(400, "name, lat, lng required");
  const r = run(
    "INSERT INTO events (name, kind, description, venue, lat, lng, starts_at, ends_at, emoji, organizer_id) VALUES (?,?,?,?,?,?,?,?,?,?)",
    name, kind, description, venue, lat, lng, starts_at || null, ends_at || null, emoji, u.id
  );
  refreshHype(Number(r.lastInsertRowid), null);
  res.json(get("SELECT * FROM events WHERE id = ?", r.lastInsertRowid));
});

app.post("/api/events/:id/sub-events", (req, res) => {
  const u = currentUser(req);
  if (!isStaff(u)) throw httpError(403, "Only organizers can add sub-events");
  const { name, kind = "artist", location_name = "", lat = null, lng = null, starts_at = null, ends_at = null } = req.body;
  if (!name) throw httpError(400, "name required");
  const r = run(
    "INSERT INTO sub_events (event_id, name, kind, location_name, lat, lng, starts_at, ends_at) VALUES (?,?,?,?,?,?,?,?)",
    req.params.id, name, kind, location_name, lat, lng, starts_at, ends_at
  );
  res.json(get("SELECT * FROM sub_events WHERE id = ?", r.lastInsertRowid));
});

// ---- challenges -------------------------------------------------------------
app.post("/api/events/:id/challenges", (req, res) => {
  const u = currentUser(req);
  const eventId = Number(req.params.id);
  const e = get("SELECT * FROM events WHERE id = ?", eventId);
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
    const official = get("SELECT COUNT(*) n FROM challenges WHERE event_id = ? AND source IN ('official','sponsor','ai')", eventId).n;
    if (!official) throw httpError(409, "Community quests unlock after the organizers publish the first official challenges");
    const mineToday = get("SELECT COUNT(*) n FROM challenges WHERE event_id = ? AND creator_id = ? AND source = 'community'", eventId, u.id).n;
    if (mineToday >= 5) throw httpError(429, "You can create up to 5 community quests per event");
    source = "community";
    points = Math.max(10, Math.min(60, Number(b.points) || 25)); // community quests are capped
  }
  const r = run(
    `INSERT INTO challenges (event_id, sub_event_id, creator_id, source, sponsor_name, title, description, proof, lat, lng, radius_m, points, reward, hashtag)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    eventId, b.sub_event_id || null, u.id, source,
    source === "sponsor" ? b.sponsor_name || u.org_name || u.name : b.sponsor_name || null,
    String(b.title).slice(0, 80), String(b.description).slice(0, 400), String(b.proof).slice(0, 300),
    b.lat, b.lng, Math.max(30, Math.min(2000, Number(b.radius_m) || 150)), points,
    isStaff(u) ? b.reward || null : null,
    String(b.hashtag || "").replace(/[^\w]/g, "").slice(0, 40) || null
  );
  const c = challengeWithStats(get("SELECT * FROM challenges WHERE id = ?", r.lastInsertRowid), u.id);
  broadcast(eventId, "challenge", c);
  res.json(c);
});

app.delete("/api/challenges/:id", (req, res) => {
  const u = currentUser(req);
  const c = get("SELECT * FROM challenges WHERE id = ?", req.params.id);
  if (!c) throw httpError(404, "Not found");
  if (c.creator_id !== u.id && u.role !== "organizer") throw httpError(403, "Not yours");
  run("DELETE FROM challenges WHERE id = ?", c.id);
  broadcast(c.event_id, "challenge_removed", { id: c.id });
  res.json({ ok: true });
});

app.post("/api/events/:id/generate-quests", wrap(async (req, res) => {
  const u = currentUser(req);
  const e = get("SELECT * FROM events WHERE id = ?", req.params.id);
  if (!e) throw httpError(404, "Event not found");
  const subEvents = all("SELECT * FROM sub_events WHERE event_id = ?", e.id);
  const existing = all("SELECT title FROM challenges WHERE event_id = ?", e.id);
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
}));

// ---- submissions (geo + AI visual verification) ------------------------------
app.post("/api/challenges/:id/submit", upload.single("photo"), wrap(async (req, res) => {
  const u = currentUser(req);
  const c = get("SELECT * FROM challenges WHERE id = ?", req.params.id);
  if (!c) throw httpError(404, "Challenge not found");
  if (!req.file) throw httpError(400, "Attach a photo (jpeg, png, webp or gif, max 8 MB)");
  if (get("SELECT 1 FROM submissions WHERE challenge_id = ? AND user_id = ? AND status = 'approved'", c.id, u.id))
    throw httpError(409, "You already completed this quest");
  if (c.creator_id === u.id && c.source === "community") throw httpError(403, "You can't complete your own quest");

  const lat = Number(req.body.lat), lng = Number(req.body.lng);
  const accuracy = Math.min(Number(req.body.accuracy) || 0, 200);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw httpError(400, "Location is required to verify you're on site");
  const distance = haversine(lat, lng, c.lat, c.lng);

  const hash = crypto.createHash("sha256").update(req.file.buffer).digest("hex");
  const dup = get("SELECT user_id FROM submissions WHERE image_hash = ? AND status = 'approved'", hash);

  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" }[req.file.mimetype];
  const file = `${hash.slice(0, 20)}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, file), req.file.buffer);

  let verdict;
  if (distance > c.radius_m + accuracy) {
    verdict = { approved: false, confidence: 1, reason: `You're ${Math.round(distance)} m away — get within ${c.radius_m} m of the quest pin.` };
  } else if (dup) {
    verdict = { approved: false, confidence: 1, reason: "This exact photo was already used for a quest. Snap a fresh one!" };
  } else {
    const e = get("SELECT * FROM events WHERE id = ?", c.event_id);
    try {
      verdict = await verifySubmission({ challenge: c, event: e, imageBuffer: req.file.buffer, mediaType: req.file.mimetype });
    } catch (err) {
      console.error("verification failed:", err.message);
      throw httpError(502, "The AI verifier is unavailable right now. Try again in a moment.");
    }
  }
  const approved = !!verdict.approved && (verdict.confidence ?? 1) >= 0.5;
  const pts = approved ? c.points : 0;
  const r = run(
    `INSERT INTO submissions (challenge_id, user_id, image_path, image_hash, lat, lng, distance_m, status, confidence, reason, points_awarded)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    c.id, u.id, `/uploads/${file}`, hash, lat, lng, distance, approved ? "approved" : "rejected",
    verdict.confidence ?? null, verdict.reason, pts
  );
  if (approved) {
    broadcast(c.event_id, "leaderboard", leaderboard(c.event_id));
    broadcast(c.event_id, "activity", { user: u.name, challenge: c.title, points: pts, image: `/uploads/${file}`, at: new Date().toISOString() });
  }
  res.json({
    id: Number(r.lastInsertRowid),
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
}));

app.get("/api/events/:id/leaderboard", (req, res) => res.json(leaderboard(Number(req.params.id), 50)));

app.get("/api/events/:id/feed", (req, res) => {
  res.json(all(
    `SELECT u.name user, c.title challenge, s.points_awarded points, s.image_path image, s.created_at at
     FROM submissions s JOIN challenges c ON c.id = s.challenge_id JOIN users u ON u.id = s.user_id
     WHERE c.event_id = ? AND s.status = 'approved' ORDER BY s.created_at DESC LIMIT 30`, req.params.id
  ));
});

// ---- ratings & hype ---------------------------------------------------------
app.post("/api/events/:id/ratings", (req, res) => {
  const u = currentUser(req);
  const eventId = Number(req.params.id);
  const subId = req.body.sub_event_id ? Number(req.body.sub_event_id) : null;
  if (subId && !get("SELECT 1 FROM sub_events WHERE id = ? AND event_id = ?", subId, eventId)) throw httpError(404, "Unknown sub-event");
  const stars = Math.round(Number(req.body.stars));
  if (!(stars >= 1 && stars <= 5)) throw httpError(400, "stars must be 1-5");
  const comment = String(req.body.comment || "").trim().slice(0, 280) || null;
  const key = targetKey(eventId, subId);
  run(
    `INSERT INTO ratings (user_id, event_id, sub_event_id, target_key, stars, comment) VALUES (?,?,?,?,?,?)
     ON CONFLICT(user_id, target_key) DO UPDATE SET stars = excluded.stars, comment = excluded.comment, created_at = datetime('now')`,
    u.id, eventId, subId, key, stars, comment
  );
  refreshHype(eventId, subId);
  res.json(hypeRow(key));
});

app.get("/api/events/:id/ratings", (req, res) => {
  const key = req.query.sub ? `s:${Number(req.query.sub)}` : `e:${Number(req.params.id)}`;
  res.json(all(
    `SELECT u.name user, r.stars, r.comment, r.created_at FROM ratings r JOIN users u ON u.id = r.user_id
     WHERE r.target_key = ? ORDER BY r.created_at DESC LIMIT 50`, key
  ));
});

app.get("/api/events/:id/stream", (req, res) => subscribe(Number(req.params.id), res));

// ---- static client (production build) --------------------------------------
const dist = path.join(here, "..", "..", "client", "dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api|uploads).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

app.use((err, _req, res, _next) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err instanceof multer.MulterError) return res.status(400).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
});

seedIfEmpty();
const port = Number(process.env.PORT || 3001);
app.listen(port, () => {
  console.log(`QuestMap API on http://localhost:${port}  (AI: ${aiEnabled ? "Claude" : "mock mode"})`);
});
