import express from "express";
import multer from "multer";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { all, get, run, transaction, pool, waitForDb, redact, DATABASE_URL, UPLOAD_DIR } from "./db.js";
import { migrate } from "./migrate.js";
import { aiEnabled, aiName, verifySubmission, generateQuests, moderateChallenge } from "./ai.js";
import { refreshHype, eventHype, targetKey, hypeRow, cancelPendingHype } from "./hype.js";
import { subscribe, broadcast } from "./live.js";
import { seedIfEmpty } from "./seed.js";
import { audit, AI_ACTOR, SYSTEM_ACTOR } from "./audit.js";
import {
  httpError, intId, currentUser, haversine, userPoints, leaderboard,
  CHALLENGE_COLUMNS, challengeWithStats, parseEventBody, visibleEvent, canPublish, partnerById, winsReward, broadcastStock,
} from "./lib.js";
import { ADMIN_USER, adminLoginEnabled, usingDefaultPassword, ensureAdminAccount } from "./admin-auth.js";
import adminRoutes from "./routes/admin.js";
import portalRoutes from "./routes/portal.js";
import authRoutes from "./routes/auth.js";
import friendRoutes from "./routes/friends.js";
import userRoutes from "./routes/users.js";
import claimRoutes from "./routes/claims.js";
import mapRoutes from "./routes/maps.js";
import { liveMap } from "./map3d.js";
import lineupRoutes from "./routes/lineup.js";
import { announceFlashQuests, startFlashScheduler } from "./flash.js";
import { dueReminders } from "./reminders.js";
import { assertOpen, LISTED, parseWindow } from "./windows.js";
import crewRoutes from "./routes/crews.js";
import locationRoutes, { startLocationCleanup } from "./routes/locations.js";
import profileRoutes, { privateProfile } from "./routes/profile.js";
import { socialProviders } from "./social.js";
import { sharePage } from "./share-page.js";
import { cleanPhoto } from "./photo.js";
import { sessionMiddleware, sameOriginOnly, startSessionCleanup, publicUser, rateLimit } from "./auth.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.set("trust proxy", 1); // IP-ul real și https în spatele Render/Docker (limite de login, cookie Secure)
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
// Fiecare cerere /api: blocăm cererile venite de pe alte site-uri, apoi citim sesiunea din cookie (req.user).
app.use("/api", sameOriginOnly, sessionMiddleware);
app.use("/uploads", express.static(UPLOAD_DIR, { maxAge: "1h" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)),
});

/** Sub acest prag de încredere, AI-ul nu decide singur: poza merge la admin. */
const REVIEW_CONFIDENCE = Number(process.env.REVIEW_CONFIDENCE || 0.7);

/** Câte generări de idei cu AI poate cere un cont în 15 minute. */
const IDEAS_LIMIT = { fan: 10, staff: 30 };

// ---- conturi ----------------------------------------------------------------
app.use("/api/auth", authRoutes);

app.get("/api/me", async (req, res) => {
  const u = await currentUser(req);
  const completed = await all(
    `SELECT s.id, s.status, s.points_awarded, s.image_path, s.reason, s.created_at, s.claimed_at, s.reward_won,
            c.id AS challenge_id, c.title, c.description, c.reward, c.reward_claimable, c.source, c.sponsor_name, c.hashtag,
            e.name AS event_name, e.id AS event_id
     FROM submissions s JOIN challenges c ON c.id = s.challenge_id JOIN events e ON e.id = c.event_id
     WHERE s.user_id = $1 ORDER BY s.created_at DESC`, u.id
  );
  const rewards = completed.filter((s) => s.reward_won);
  const social = await all("SELECT provider, display_name FROM social_accounts WHERE user_id = $1", u.id);
  res.json({ ...publicUser(u), profile: privateProfile(u), social, points: await userPoints(u.id), completed, rewards });
});
/** Ce trebuie anunțat în următoarea jumătate de oră (și ce s-a ratat recent, dacă setul încă n-a început). */
app.get("/api/me/reminders", async (req, res) => {
  const u = await currentUser(req);
  const now = new Date();
  const reminders = await dueReminders({ userId: u.id, from: new Date(now - 15 * 60_000), until: new Date(+now + 30 * 60_000), now });
  res.json({ server_now: now.toISOString(), reminders });
});
app.use("/api/me", profileRoutes);
app.use("/api/friends", friendRoutes);
app.use("/api/users", userRoutes);
app.use("/api/claims", claimRoutes);

app.get("/api/config", (_req, res) => res.json({ ai: aiEnabled, social: socialProviders() }));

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
    `SELECT e.*, (SELECT COUNT(*) FROM challenges c WHERE c.event_id = e.id AND c.status = 'approved' AND ${LISTED}) AS challenge_count
     FROM events e WHERE e.status = 'approved' ORDER BY e.starts_at NULLS FIRST, e.id`
  );
  res.json(await Promise.all(events.map(async (e) => ({ ...e, hype: await hypeRow(targetKey(e.id)) }))));
});

app.get("/api/events/:id", async (req, res) => {
  const user = await currentUser(req, { required: false });
  const e = await visibleEvent(req.params.id, user);
  const [subEvents, challenges, ratings, hype, board, myPoints, map3d] = await Promise.all([
    all("SELECT * FROM sub_events WHERE event_id = $1 ORDER BY starts_at NULLS FIRST, id", e.id),
    all(
      `SELECT ${CHALLENGE_COLUMNS} FROM challenges c WHERE c.event_id = $1 AND c.status = 'approved' AND ${LISTED}
       ORDER BY c.source != 'official', c.source != 'sponsor', c.created_at DESC`,
      e.id, user?.id ?? null
    ),
    user
      ? all("SELECT target_key, stars, comment FROM ratings WHERE user_id = $1 AND event_id = $2", user.id, e.id)
      : [],
    eventHype(e.id),
    leaderboard(e.id),
    user ? userPoints(user.id, e.id) : 0,
    liveMap(e.id),
  ]);
  res.json({
    ...e,
    server_now: new Date().toISOString(), // ceasul telefonului poate fi greșit: numărătorile inverse se raportează la server
    has_map3d: !!map3d, // scena se cere separat: GET /api/events/:id/map3d
    sub_events: subEvents,
    challenges,
    hype,
    leaderboard: board,
    my_points: myPoints,
    my_ratings: Object.fromEntries(ratings.map((r) => [r.target_key, r])),
  });
});

/** Organizatorii aprobați cer un festival nou; apare în aplicație după aprobarea adminului. */
app.post("/api/events", async (req, res) => {
  const u = await currentUser(req);
  if (u.role !== "organizer") throw httpError(403, "Only approved organizers can request a festival");
  const f = parseEventBody(req.body);
  const { rows } = await run(
    `INSERT INTO events (name, kind, description, venue, lat, lng, starts_at, ends_at, emoji, organizer_id, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending') RETURNING *`,
    f.name, f.kind, f.description, f.venue, f.lat, f.lng, f.starts_at, f.ends_at, f.emoji, u.id
  );
  await audit({ actor: u, action: "event.requested", targetType: "event", targetId: rows[0].id, eventId: rows[0].id, details: { name: f.name } });
  res.json(rows[0]);
});

// ---- challenges -------------------------------------------------------------
app.post("/api/events/:id/challenges", async (req, res) => {
  const u = await currentUser(req, { allowAdmin: true });
  const official = canPublish(u);
  const e = await visibleEvent(req.params.id, u);
  if (e.status !== "approved") throw httpError(409, "This festival is still waiting for admin approval");
  const b = req.body;
  if (!b.title || !b.description || !b.proof) throw httpError(400, "title, description and proof are required");
  if (!Number.isFinite(b.lat) || !Number.isFinite(b.lng)) throw httpError(400, "Pick a spot on the map");

  // Adminul poate publica în numele unui partener: provocarea e a lui, dar în jurnal apare adminul.
  const author = u.role === "admin" && b.partner_id ? await partnerById(b.partner_id) : u;

  let source, points;
  if (official) {
    source = b.source === "ai" ? "ai" : author.role === "sponsor" ? "sponsor" : "official";
    points = Math.max(10, Math.min(500, Number(b.points) || 50));
  } else {
    // Organizers seed the map first: community quests unlock once official ones exist.
    const seeded = (await get(
      "SELECT COUNT(*) AS n FROM challenges WHERE event_id = $1 AND status = 'approved' AND source IN ('official', 'sponsor', 'ai')", e.id
    )).n;
    if (!seeded) throw httpError(409, "Community quests unlock after the organizers publish the first official challenges");
    const mine = (await get(
      "SELECT COUNT(*) AS n FROM challenges WHERE event_id = $1 AND creator_id = $2 AND source = 'community' AND status != 'removed'", e.id, u.id
    )).n;
    if (mine >= 5) throw httpError(429, "You can create up to 5 community quests per event");
    source = "community";
    points = Math.max(10, Math.min(60, Number(b.points) || 25)); // community quests are capped
  }

  // Un sub-eveniment trimis de client trebuie să aparțină acestui eveniment.
  const set = b.sub_event_id ? await get("SELECT * FROM sub_events WHERE id = $1 AND event_id = $2", Number(b.sub_event_id), e.id) : null;

  // Fereastra de timp o aleg doar partenerii și adminul.
  const window = official ? parseWindow(b.window, set) : { kind: "none", from: null, until: null };
  if (window.kind === "flash" && (await get(
    `SELECT 1 FROM challenges WHERE event_id = $1 AND creator_id = $2 AND window_kind = 'flash' AND status = 'approved'
       AND active_from < $4 AND active_until > $3`, e.id, author.id, window.from, window.until
  ))) throw httpError(409, "You already have a flash quest at that time. One at a time keeps it special");

  // Provocările organizatorilor și sponsorilor (conturi aprobate de admin) se publică direct.
  // Cele ale participanților pornesc ascunse și trec întâi prin moderarea AI.
  const reward = official ? String(b.reward || "").trim().slice(0, 120) || null : null;
  let stock = null; // gol = nelimitat
  if (reward && b.reward_stock != null && b.reward_stock !== "") {
    stock = Number(b.reward_stock);
    if (!Number.isInteger(stock) || stock < 1 || stock > 100000) throw httpError(400, "The number of rewards must be between 1 and 100000");
  }
  const initialStatus = source === "community" ? "pending_review" : "approved";
  const { rows } = await run(
    `INSERT INTO challenges (event_id, sub_event_id, creator_id, source, sponsor_name, title, description, proof, lat, lng, radius_m, points, reward, hashtag, status, reward_claimable, reward_stock, window_kind, active_from, active_until)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20) RETURNING *`,
    e.id, set?.id ?? null, author.id, source,
    source === "sponsor" ? b.sponsor_name || author.org_name || author.name : b.sponsor_name || null,
    String(b.title).slice(0, 80), String(b.description).slice(0, 400), String(b.proof).slice(0, 300),
    b.lat, b.lng, Math.max(30, Math.min(2000, Number(b.radius_m) || 150)), points,
    reward,
    String(b.hashtag || "").replace(/[^\w]/g, "").slice(0, 40) || null,
    initialStatus, !!reward && b.reward_claimable === true, stock, window.kind, window.from, window.until
  );
  const created = rows[0];
  await audit({ actor: u, action: "challenge.created", targetType: "challenge", targetId: created.id, eventId: e.id, details: { title: created.title, source, ...(window.kind !== "none" && { window: window.kind }), ...(author !== u && { for: author.name }) } });

  if (source === "community") {
    const verdict = await moderate(created, e);
    if (verdict.decision === "review") {
      throw httpError(409, `⏳ ${verdict.user_message || "An admin will check your quest before it goes live."}`, {
        status: "pending_review", challenge_id: created.id,
      });
    }
    if (verdict.decision === "remove") {
      throw httpError(422, `🚫 ${verdict.user_message || "This quest can't be published."}`, {
        status: "removed", challenge_id: created.id, category: verdict.category,
      });
    }
  }
  const c = await challengeWithStats(created.id, u.id);
  // O flash quest se anunță când devine activă (poate fi programată); până atunci fanii nu află de ea.
  if (window.kind === "flash") await announceFlashQuests();
  else broadcast(e.id, "challenge", c);
  res.json(c);
});

/**
 * Moderarea AI a unei provocări noi: approve → publicată, review → coada adminului, remove → ascunsă.
 * Răspunsurile pentru „review” și „remove” sunt erori (409 / 422), pentru că interfața existentă
 * tratează orice răspuns de succes ca „provocarea e pe hartă”; mesajul apare în formular.
 */
async function moderate(challenge, event) {
  let verdict;
  try {
    verdict = await moderateChallenge({ challenge, event });
  } catch (err) {
    console.error("moderation failed:", err.message);
    verdict = { decision: "review", category: "other", reason: `AI unavailable (${err.message}) — needs a human decision.`, user_message: "An admin will check your quest before it goes live." };
  }
  const status = { approve: "approved", review: "pending_review", remove: "removed" }[verdict.decision] || "pending_review";
  await run("UPDATE challenges SET status = $1, moderation = $2::jsonb WHERE id = $3", status, JSON.stringify(verdict), challenge.id);
  await audit({
    actor: AI_ACTOR,
    action: { approved: "challenge.ai_approved", pending_review: "challenge.ai_flagged", removed: "challenge.ai_removed" }[status],
    targetType: "challenge", targetId: challenge.id, eventId: event.id,
    details: { title: challenge.title, category: verdict.category, reason: verdict.reason, mock: !!verdict.mock },
  });
  return verdict;
}

app.delete("/api/challenges/:id", async (req, res) => {
  const u = await currentUser(req);
  const c = await get("SELECT * FROM challenges WHERE id = $1", intId(req.params.id));
  if (!c) throw httpError(404, "Not found");
  const owner = await get("SELECT organizer_id FROM events WHERE id = $1", c.event_id);
  if (c.creator_id !== u.id && !(u.role === "organizer" && owner?.organizer_id === u.id)) throw httpError(403, "Not yours");
  // Ascunsă, nu ștearsă: un DELETE ar lua cu el rezolvările și punctele celorlalți participanți.
  const { rowCount } = await run("UPDATE challenges SET status = 'removed' WHERE id = $1 AND status != 'removed'", c.id);
  if (!rowCount) throw httpError(404, "Not found");
  await audit({ actor: u, action: "challenge.deleted", targetType: "challenge", targetId: c.id, eventId: c.event_id, details: { title: c.title } });
  broadcast(c.event_id, "challenge_removed", { id: c.id });
  res.json({ ok: true });
});

app.post("/api/events/:id/generate-quests", async (req, res) => {
  const u = await currentUser(req, { allowAdmin: true });
  const e = await visibleEvent(req.params.id, u);
  const limitKey = `ideas:${u.id}`;
  rateLimit.check(limitKey, canPublish(u) ? IDEAS_LIMIT.staff : IDEAS_LIMIT.fan);
  rateLimit.fail(limitKey); // numărăm fiecare cerere, nu doar eșecurile: fiecare costă un apel AI
  // Ideile privesc ce urmează: seturile terminate nu mai au rost. `sub_event_id` = idei pentru un set anume.
  const upcoming = await all(
    "SELECT * FROM sub_events WHERE event_id = $1 AND (ends_at IS NULL OR ends_at > now()) ORDER BY starts_at NULLS LAST, id", e.id
  );
  const focus = upcoming.find((s) => s.id === Number(req.body.sub_event_id)) ?? null;
  const subEvents = focus ? [focus] : upcoming;
  const existing = await all("SELECT title FROM challenges WHERE event_id = $1 AND status != 'removed'", e.id);
  const count = Math.max(1, Math.min(6, Number(req.body.count) || 4));
  const quests = await generateQuests({
    event: e, subEvents, focus, existing, theme: String(req.body.theme || "").slice(0, 300), count,
    audience: canPublish(u) ? `the ${u.role} (${u.org_name || u.name})` : "an attendee making a quest for friends",
  }).catch((err) => {
    console.error("quest ideas failed:", err.message);
    throw httpError(503, "The AI is busy right now. Try again in a minute, or write the quest yourself.");
  });
  // Place each quest at its sub-event if known, else jitter around the venue.
  const byId = new Map(subEvents.map((s) => [s.id, s]));
  res.json(quests.map((q, i) => {
    const s = byId.get(q.sub_event_id);
    const ang = (i / quests.length) * 2 * Math.PI;
    return {
      ...q,
      sub_event_id: s ? s.id : null,
      during_set: canPublish(u) && !!q.during_set && !!s?.starts_at && !!s?.ends_at,
      lat: s?.lat ?? e.lat + 0.0012 * Math.sin(ang),
      lng: s?.lng ?? e.lng + 0.0016 * Math.cos(ang),
      points: canPublish(u) ? q.points : Math.min(60, q.points),
    };
  }));
});

// ---- submissions (geo + AI visual verification) ------------------------------
/** Momentul în care a ajuns cererea: o poză mare, pe semnal slab, nu pierde fereastra cât se încarcă. */
const stampArrival = (req, _res, next) => { req.arrivedAt = new Date(); next(); };

app.post("/api/challenges/:id/submit", stampArrival, upload.single("photo"), async (req, res) => {
  const u = await currentUser(req);
  const c = await get(
    `SELECT c.* FROM challenges c JOIN events e ON e.id = c.event_id
     WHERE c.id = $1 AND c.status = 'approved' AND e.status = 'approved'`,
    intId(req.params.id, "Challenge not found")
  );
  if (!c) throw httpError(404, "Challenge not found");
  if (!req.file) throw httpError(400, "Attach a photo (jpeg, png, webp or gif, max 8 MB)");
  const previous = await get(
    "SELECT status FROM submissions WHERE challenge_id = $1 AND user_id = $2 AND status IN ('approved', 'pending_review') LIMIT 1", c.id, u.id
  );
  if (previous?.status === "approved") throw httpError(409, "You already completed this quest");
  if (previous) throw httpError(409, "⏳ Your photo for this quest is waiting for an admin — hang tight!");
  assertOpen(c, req.arrivedAt);
  if (c.creator_id === u.id && c.source === "community") throw httpError(403, "You can't complete your own quest");

  const lat = Number(req.body.lat), lng = Number(req.body.lng);
  const accuracy = Math.min(Number(req.body.accuracy) || 0, 200);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw httpError(400, "Location is required to verify you're on site");
  const distance = haversine(lat, lng, c.lat, c.lng);

  const hash = crypto.createHash("sha256").update(req.file.buffer).digest("hex");
  const dup = await get(
    "SELECT user_id FROM submissions WHERE image_hash = $1 AND status IN ('approved', 'pending_review') LIMIT 1", hash
  );

  // Hash-ul e al fișierului original (pentru duplicate); salvăm și trimitem la AI doar varianta fără metadate.
  const photo = await cleanPhoto(req.file.buffer);
  const file = `${hash.slice(0, 20)}.jpg`;
  fs.writeFileSync(path.join(UPLOAD_DIR, file), photo);

  // status: 'approved' | 'rejected' | 'pending_review' ; actor: cine a luat decizia (pentru jurnal)
  let status, reason, confidence = null, detected = [], aiVerdict = null, actor = AI_ACTOR, mock = false;
  if (distance > c.radius_m + accuracy) {
    status = "rejected"; actor = SYSTEM_ACTOR; confidence = 1;
    reason = `You're ${Math.round(distance)} m away — get within ${c.radius_m} m of the quest pin.`;
  } else if (dup) {
    status = "rejected"; actor = SYSTEM_ACTOR; confidence = 1;
    reason = "This exact photo was already used for a quest. Snap a fresh one!";
  } else {
    const e = await get("SELECT * FROM events WHERE id = $1", c.event_id);
    try {
      aiVerdict = await verifySubmission({ challenge: c, event: e, imageBuffer: photo, mediaType: "image/jpeg" });
      confidence = aiVerdict.confidence ?? null;
      detected = aiVerdict.detected || [];
      mock = !!aiVerdict.mock;
      if ((confidence ?? 1) < REVIEW_CONFIDENCE) {
        status = "pending_review";
        reason = "⏳ The AI isn't sure about this one, so an admin will review your photo. Points arrive once it's approved.";
      } else {
        status = aiVerdict.approved ? "approved" : "rejected";
        reason = aiVerdict.reason;
      }
    } catch (err) {
      console.error("verification failed:", err.message);
      status = "pending_review";
      aiVerdict = { error: err.message };
      reason = "⏳ The AI verifier is busy, so an admin will review your photo. Points arrive once it's approved.";
    }
  }
  const pts = status === "approved" ? c.points : 0;
  let won = false;
  const { rows } = await transaction(async (tx) => {
    won = status === "approved" && (await winsReward(tx, c.id));
    return tx.run(
      `INSERT INTO submissions (challenge_id, user_id, image_path, image_hash, lat, lng, distance_m, status, confidence, reason, points_awarded, ai_verdict, reward_won)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13)
       ON CONFLICT (user_id, challenge_id) WHERE status IN ('approved', 'pending_review') DO NOTHING RETURNING id`,
      c.id, u.id, `/uploads/${file}`, hash, lat, lng, distance, status, confidence, reason, pts, aiVerdict && JSON.stringify(aiVerdict), won
    );
  });
  // Altă trimitere a aceluiași utilizator a fost acceptată cât timp AI-ul o verifica pe asta.
  if (!rows.length) throw httpError(409, "You already submitted a photo for this quest");
  await audit({
    actor,
    action: { approved: "submission.approved", rejected: "submission.rejected", pending_review: "submission.ai_flagged" }[status],
    targetType: "submission", targetId: rows[0].id, eventId: c.event_id,
    details: { user: u.name, challenge: c.title, confidence, reason: aiVerdict?.reason || reason, distance_m: Math.round(distance), mock },
  });
  if (won) await broadcastStock(c.event_id, c.id);
  if (status === "approved") {
    broadcast(c.event_id, "leaderboard", await leaderboard(c.event_id));
    broadcast(c.event_id, "activity", { user: u.name, challenge: c.title, points: pts, image: `/uploads/${file}`, at: new Date().toISOString() });
  }
  res.json({
    id: rows[0].id,
    status,
    points: pts,
    reward: won ? c.reward : null, // null și când premiile s-au terminat
    reward_claimable: won && c.reward_claimable,
    reason,
    confidence,
    detected,
    distance_m: Math.round(distance),
    image: `/uploads/${file}`,
    mock,
  });
});

app.get("/api/events/:id/leaderboard", async (req, res) => {
  const e = await visibleEvent(req.params.id, null);
  res.json(await leaderboard(e.id, 50));
});

app.get("/api/events/:id/feed", async (req, res) => {
  res.json(await all(
    `SELECT u.id AS user_id, u.name AS "user", c.title AS challenge, s.points_awarded AS points, s.image_path AS image, s.created_at AS at
     FROM submissions s JOIN challenges c ON c.id = s.challenge_id JOIN users u ON u.id = s.user_id
     WHERE c.event_id = $1 AND s.status = 'approved' ORDER BY s.created_at DESC LIMIT 30`,
    intId(req.params.id, "Event not found")
  ));
});

// ---- ratings & hype ---------------------------------------------------------
app.post("/api/events/:id/ratings", async (req, res) => {
  const u = await currentUser(req);
  const e = await visibleEvent(req.params.id, null);
  const subId = req.body.sub_event_id ? Number(req.body.sub_event_id) : null;
  if (subId && !(await get("SELECT 1 FROM sub_events WHERE id = $1 AND event_id = $2", subId, e.id)))
    throw httpError(404, "Unknown sub-event");
  const stars = Math.round(Number(req.body.stars));
  if (!(stars >= 1 && stars <= 5)) throw httpError(400, "stars must be 1-5");
  const comment = String(req.body.comment || "").trim().slice(0, 280) || null;
  const key = targetKey(e.id, subId);
  await run(
    `INSERT INTO ratings (user_id, event_id, sub_event_id, target_key, stars, comment) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (user_id, target_key) DO UPDATE SET stars = excluded.stars, comment = excluded.comment, created_at = now()`,
    u.id, e.id, subId, key, stars, comment
  );
  await refreshHype(e.id, subId);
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

// ---- admin + portalul organizatorilor -----------------------------------------
app.use("/api/admin", adminRoutes);
app.use("/api/portal", portalRoutes);
// Echipe, clasamentul prietenilor și prietenii pe hartă (vezi routes/crews.js și routes/locations.js).
app.use("/api/events/:id/map3d", mapRoutes);
app.use("/api/events/:id", lineupRoutes);
app.use("/api/events/:id", crewRoutes, locationRoutes);
app.use("/api", (_req, _res, next) => next(httpError(404, "Not found")));

// ---- pagina publică a unei provocări rezolvate (pentru distribuire) ----------
app.get("/s/:id", sharePage);

// ---- static client (production build) --------------------------------------
const dist = path.join(here, "..", "..", "client", "dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  // Aplicația (/), portalul partenerilor (/partners) și consola adminului (/admin) sunt aceeași interfață React.
  app.get(/^\/(?!api\/|uploads\/).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

// Coduri de eroare PostgreSQL care înseamnă „date greșite de la client”, nu eroare de server.
const PG_CLIENT_ERRORS = {
  "22P02": "Invalid value",          // invalid_text_representation (ex. text în loc de număr)
  "22007": "Invalid date",           // invalid_datetime_format
  "22008": "Invalid date",           // datetime_field_overflow
  "23503": "Related item not found", // foreign_key_violation
  "23514": "Invalid value",          // check_violation
};

app.use((err, _req, res, _next) => {
  if (err.status) return res.status(err.status).json({ error: err.message, ...(err.extra || {}) });
  if (err instanceof multer.MulterError) return res.status(400).json({ error: err.message });
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON" });
  if (err.code && PG_CLIENT_ERRORS[err.code]) return res.status(400).json({ error: PG_CLIENT_ERRORS[err.code] });
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
});

// ---- pornire -------------------------------------------------------------------
try {
  await waitForDb();
  await migrate();
  await checkAdminAccount();
  await seedIfEmpty();
  startSessionCleanup();
  startLocationCleanup();
  startFlashScheduler();
} catch (err) {
  console.error(`\n❌ ${err.message}\n`);
  await pool.end().catch(() => {});
  process.exit(1);
}

async function checkAdminAccount() {
  if (!(await ensureAdminAccount())) {
    console.warn(`⚠️  Există deja un utilizator obișnuit numit „${ADMIN_USER}”. Setează alt ADMIN_USER în server/.env.`);
  }
  if (!adminLoginEnabled) console.warn("⚠️  ADMIN_PASSWORD lipsește: panoul /admin e dezactivat.");
  else if (usingDefaultPassword) console.warn(`⚠️  Admin: ${ADMIN_USER} / admin (parola implicită de dezvoltare — setează ADMIN_PASSWORD în server/.env)`);
}

const port = Number(process.env.PORT || 3001);
const server = app.listen(port, () => {
  console.log(`QuestMap API on http://localhost:${port}  (AI: ${aiName || "mock mode"}, DB: ${redact(DATABASE_URL)})`);
  console.log(`Partners: http://localhost:${port}/partners   Admin: http://localhost:${port}/admin`);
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
