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
  const recent = ratings.filter((r) => Date.parse(r.created_at + "Z") > hourAgo).length;
  const momentum = Math.min(100, recent * 12);
  const v = vibe ?? quality;
  return {
    score: Math.round(0.5 * quality + 0.3 * v + 0.2 * momentum),
    avg: n ? sum / n : null,
    n,
  };
}

function ratingsFor(key) {
  return all("SELECT stars, comment, created_at FROM ratings WHERE target_key = ? ORDER BY created_at", key);
}

function targetName(eventId, subEventId) {
  if (subEventId) return get("SELECT name FROM sub_events WHERE id = ?", subEventId)?.name;
  return get("SELECT name FROM events WHERE id = ?", eventId)?.name;
}

/** Recompute the numeric part immediately; schedule a debounced AI pass. */
export function refreshHype(eventId, subEventId) {
  const key = targetKey(eventId, subEventId);
  const ratings = ratingsFor(key);
  const prev = get("SELECT * FROM hype WHERE target_key = ?", key);
  const { score, avg, n } = computeScore(ratings, prev ? prev.vibe : null);
  run(
    `INSERT INTO hype (target_key, event_id, score, avg_stars, rating_count, updated_at)
     VALUES (?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(target_key) DO UPDATE SET score=excluded.score, avg_stars=excluded.avg_stars,
       rating_count=excluded.rating_count, updated_at=excluded.updated_at`,
    key, eventId, score, avg, n
  );
  broadcast(eventId, "hype", hypeRow(key));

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
  const ratings = ratingsFor(key);
  const ai = await summarizeHype({ targetName: targetName(eventId, subEventId), ratings });
  const { score } = computeScore(ratings, ai.vibe_score);
  run(
    `UPDATE hype SET score = ?, sentiment = ?, summary = ?, themes = ?, vibe = ?,
       ai_updated_at = datetime('now'), updated_at = datetime('now') WHERE target_key = ?`,
    score, ai.sentiment, ai.summary, JSON.stringify(ai.themes || []), ai.vibe_score, key
  );
  broadcast(eventId, "hype", hypeRow(key));
}

export function hypeRow(key) {
  const h = get("SELECT * FROM hype WHERE target_key = ?", key);
  if (!h) return null;
  return { ...h, themes: h.themes ? JSON.parse(h.themes) : [] };
}

export function eventHype(eventId) {
  return all("SELECT * FROM hype WHERE event_id = ?", eventId).map((h) => ({
    ...h,
    themes: h.themes ? JSON.parse(h.themes) : [],
  }));
}

/** Run AI passes for everything right away (used after seeding). */
export async function warmAllHype() {
  for (const h of all("SELECT target_key, event_id FROM hype WHERE ai_updated_at IS NULL")) {
    const sub = h.target_key.startsWith("s:") ? Number(h.target_key.slice(2)) : null;
    await runAiPass(h.event_id, sub).catch((e) => console.error("hype warmup:", e.message));
  }
}
