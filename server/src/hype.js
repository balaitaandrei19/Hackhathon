import { all, get, run } from "./db.js";
import { summarizeHype } from "./ai.js";
import { broadcast } from "./live.js";

const AI_DEBOUNCE_MS = Number(process.env.HYPE_DEBOUNCE_MS || 15000);
const timers = new Map();

export const targetKey = (eventId, subEventId) => (subEventId ? `s:${subEventId}` : `e:${eventId}`);

/**
 * Live hype score (0-100) blends three signals:
 *  - quality: Bayesian-smoothed star average (prior 3.5★ weighted as 5 ratings)
 *  - vibe:    AI-read excitement in the comments (falls back to quality)
 *  - momentum: ratings in the last 60 minutes
 */
function computeScore(ratings, vibe) {
  const n = ratings.length;
  const sum = ratings.reduce((a, r) => a + r.stars, 0);
  const bayes = (sum + 3.5 * 5) / (n + 5);
  const quality = ((bayes - 1) / 4) * 100;
  const hourAgo = Date.now() - 3600_000;
  const recent = ratings.filter((r) => Date.parse(r.created_at) > hourAgo).length; // created_at e ISO cu Z
  const momentum = Math.min(100, recent * 12);
  const v = vibe ?? quality;
  return {
    score: Math.round(0.5 * quality + 0.3 * v + 0.2 * momentum),
    avg: n ? sum / n : null,
    n,
  };
}

function ratingsFor(key) {
  return all("SELECT stars, comment, created_at FROM ratings WHERE target_key = $1 ORDER BY created_at", key);
}

async function targetName(eventId, subEventId) {
  if (subEventId) return (await get("SELECT name FROM sub_events WHERE id = $1", subEventId))?.name;
  return (await get("SELECT name FROM events WHERE id = $1", eventId))?.name;
}

/** Recompute the numeric part immediately; schedule a debounced AI pass. */
export async function refreshHype(eventId, subEventId) {
  const key = targetKey(eventId, subEventId);
  const ratings = await ratingsFor(key);
  const prev = await get("SELECT vibe FROM hype WHERE target_key = $1", key);
  const { score, avg, n } = computeScore(ratings, prev ? prev.vibe : null);
  await run(
    `INSERT INTO hype (target_key, event_id, score, avg_stars, rating_count, updated_at)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (target_key) DO UPDATE SET score = excluded.score, avg_stars = excluded.avg_stars,
       rating_count = excluded.rating_count, updated_at = excluded.updated_at`,
    key, eventId, score, avg, n
  );
  broadcast(eventId, "hype", await hypeRow(key));

  if (!timers.has(key)) {
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        runAiPass(eventId, subEventId).catch((e) => console.error("hype AI failed:", e.message));
      }, AI_DEBOUNCE_MS)
    );
  }
}

async function runAiPass(eventId, subEventId) {
  const key = targetKey(eventId, subEventId);
  const ratings = await ratingsFor(key);
  const ai = await summarizeHype({ targetName: await targetName(eventId, subEventId), ratings });
  const vibe = Number.isFinite(ai.vibe_score) ? Math.round(ai.vibe_score) : null;
  const { score } = computeScore(ratings, vibe);
  await run(
    `UPDATE hype SET score = $1, sentiment = $2, summary = $3, themes = $4::jsonb, vibe = $5,
       ai_updated_at = now(), updated_at = now() WHERE target_key = $6`,
    score, ai.sentiment, ai.summary, JSON.stringify(ai.themes || []), vibe, key
  );
  broadcast(eventId, "hype", await hypeRow(key));
}

/** themes e JSONB, deci vine deja ca array — nu mai e nevoie de JSON.parse. */
export function hypeRow(key) {
  return get("SELECT * FROM hype WHERE target_key = $1", key);
}

export function eventHype(eventId) {
  return all("SELECT * FROM hype WHERE event_id = $1", eventId);
}

/** Run AI passes for everything right away (used after seeding). */
export async function warmAllHype() {
  for (const h of await all("SELECT target_key, event_id FROM hype WHERE ai_updated_at IS NULL")) {
    const sub = h.target_key.startsWith("s:") ? Number(h.target_key.slice(2)) : null;
    await runAiPass(h.event_id, sub).catch((e) => console.error("hype warmup:", e.message));
  }
}

/** Oprește timerele AI în așteptare (folosit la oprirea serverului). */
export function cancelPendingHype() {
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
}
