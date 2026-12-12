// Helperi folosiți de mai multe rute (aplicația principală, portalul organizatorilor, adminul).
import { all, get } from "./db.js";
import { broadcast } from "./live.js";
import { httpError } from "./errors.js";
import { parseTime } from "./windows.js";

export { httpError };

/** Id numeric din URL; altfel 404 (Postgres ar da eroare pe un id ca „abc”). */
export function intId(value, notFound = "Not found") {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0 || n > 2147483647) throw httpError(404, notFound);
  return n;
}

/**
 * Contul logat, citit din cookie-ul de sesiune de `sessionMiddleware` (vezi auth.js).
 * Adminul nu folosește aplicația de participant: în aplicație contează ca nelogat.
 */
export async function currentUser(req, { required = true, allowAdmin = false } = {}) {
  const user = req.user && (allowAdmin || req.user.role !== "admin") ? req.user : null;
  if (!user && required) throw httpError(401, "Sign in first");
  return user;
}

/** Organizator sau sponsor aprobat de admin (rolul se schimbă doar la aprobare). */
export const isStaff = (u) => !!u && (u.role === "organizer" || u.role === "sponsor");

/** Partenerul activ în numele căruia lucrează adminul (vezi /partners?as=ID). */
export async function partnerById(id) {
  const p = await get("SELECT * FROM users WHERE id = $1 AND role IN ('organizer', 'sponsor') AND status = 'active'", intId(id, "Partner not found"));
  if (!p) throw httpError(404, "Partner not found");
  return p;
}

/** Poate publica provocări oficiale, cu premii: partenerii aprobați și adminul. */
export const canPublish = (u) => isStaff(u) || u?.role === "admin";

/** Festival vizibil în aplicație: aprobat. Proprietarul îl vede și cât e în așteptare. */
export async function visibleEvent(id, user) {
  const e = await get("SELECT * FROM events WHERE id = $1", intId(id, "Event not found"));
  if (!e || (e.status !== "approved" && e.organizer_id !== user?.id)) throw httpError(404, "Event not found");
  return e;
}

export function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371000, toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export async function userPoints(userId, eventId) {
  const row = eventId
    ? await get(
        `SELECT COALESCE(SUM(s.points_awarded), 0) AS p
         FROM submissions s JOIN challenges c ON c.id = s.challenge_id
         WHERE s.user_id = $1 AND c.event_id = $2`, userId, eventId)
    : await get("SELECT COALESCE(SUM(points_awarded), 0) AS p FROM submissions WHERE user_id = $1", userId);
  return row.p;
}

export function leaderboard(eventId, limit = 20) {
  return all(
    `SELECT u.id, u.name, u.avatar_url, SUM(s.points_awarded) AS points, COUNT(*) AS quests
     FROM submissions s JOIN challenges c ON c.id = s.challenge_id JOIN users u ON u.id = s.user_id
     WHERE c.event_id = $1 AND s.status = 'approved'
     GROUP BY u.id ORDER BY points DESC, MIN(s.created_at) ASC LIMIT $2`,
    eventId, limit
  );
}

/** Câte premii au mai rămas la provocarea `c` (NULL = nelimitat). */
const REWARDS_LEFT =
  "CASE WHEN c.reward_stock IS NOT NULL THEN GREATEST(0, c.reward_stock - (SELECT COUNT(*) FROM submissions s WHERE s.challenge_id = c.id AND s.reward_won)) END";

/**
 * Hotărăște, în tranzacția `tx` care aprobă o poză, dacă fanul prinde un premiu.
 * Blochează provocarea până la finalul tranzacției, ca două aprobări simultane să nu ia ultimul premiu.
 */
export async function winsReward(tx, challengeId) {
  await tx.get("SELECT 1 FROM challenges WHERE id = $1 FOR UPDATE", challengeId);
  // Interogare separată: abia după blocare vede premiile date de tranzacțiile dinainte.
  const c = await tx.get(`SELECT c.reward, ${REWARDS_LEFT} AS rewards_left FROM challenges c WHERE c.id = $1`, challengeId);
  return !!c?.reward && (c.rewards_left === null || c.rewards_left > 0);
}

/** Anunță participanții câte premii au mai rămas (doar la premiile în număr limitat). */
export async function broadcastStock(eventId, challengeId) {
  const c = await get(`SELECT ${REWARDS_LEFT} AS rewards_left FROM challenges c WHERE c.id = $1`, challengeId);
  if (c && c.rewards_left !== null) broadcast(eventId, "reward_stock", { id: challengeId, rewards_left: c.rewards_left });
}

/**
 * Provocări + statistici într-o singură interogare:
 * `completions` = câte rezolvări aprobate, `my_status` = starea utilizatorului curent ($2).
 */
export const CHALLENGE_COLUMNS = `c.*,
  (SELECT COUNT(*) FROM submissions s WHERE s.challenge_id = c.id AND s.status = 'approved') AS completions,
  (SELECT s.status FROM submissions s WHERE s.challenge_id = c.id AND s.user_id = $2
     ORDER BY (s.status = 'approved') DESC, (s.status = 'pending_review') DESC LIMIT 1) AS my_status,
  (SELECT s.id FROM submissions s WHERE s.challenge_id = c.id AND s.user_id = $2 AND s.status = 'approved' LIMIT 1) AS my_submission_id,
  (SELECT s.image_path FROM submissions s WHERE s.challenge_id = c.id AND s.user_id = $2 AND s.status = 'approved' LIMIT 1) AS my_photo,
  EXISTS (SELECT 1 FROM submissions s WHERE s.challenge_id = c.id AND s.user_id = $2 AND s.reward_won) AS my_reward_won,
  ${REWARDS_LEFT} AS rewards_left`;

export const challengeWithStats = (challengeId, userId) =>
  get(`SELECT ${CHALLENGE_COLUMNS} FROM challenges c WHERE c.id = $1`, challengeId, userId ?? null);

/** Validează câmpurile unui festival trimis de organizator sau de admin. */
export function parseEventBody(b) {
  const name = String(b.name || "").trim().slice(0, 80);
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!name) throw httpError(400, "Festival name is required");
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
    throw httpError(400, "Pick the festival location on the map");
  const starts = parseTime(b.starts_at, "start date"), ends = parseTime(b.ends_at, "end date");
  if (starts && ends && ends <= starts) throw httpError(400, "The festival has to end after it starts");
  const kinds = ["festival", "concert", "convention", "city"];
  return {
    name,
    kind: kinds.includes(b.kind) ? b.kind : "festival",
    description: String(b.description || "").slice(0, 600),
    venue: String(b.venue || "").slice(0, 120),
    lat, lng,
    starts_at: starts,
    ends_at: ends,
    emoji: String(b.emoji || "🎪").slice(0, 8),
  };
}
