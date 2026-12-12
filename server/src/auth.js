// Autentificarea: parole (scrypt), sesiuni în baza de date, cookie httpOnly.
//
// Cum funcționează o sesiune:
//   1. La login serverul generează un token aleator (32 de octeți) și îl trimite în cookie-ul `qm_session`.
//   2. În tabela `sessions` se salvează doar sha256(token), deci cine vede baza de date nu poate folosi sesiunile.
//   3. La fiecare cerere, middleware-ul `sessionMiddleware` citește cookie-ul și pune utilizatorul în `req.user`.
//   4. Sesiunea durează 30 de zile și se prelungește singură cât timp e folosită.
//   5. Logout, parolă schimbată/resetată sau cont dezactivat → sesiunile sunt șterse.
import crypto from "node:crypto";
import { promisify } from "node:util";
import { get, run } from "./db.js";
import { httpError } from "./lib.js";

const scrypt = promisify(crypto.scrypt);

export const COOKIE_NAME = "qm_session";
const SESSION_DAYS = 30;
const SESSION_MS = SESSION_DAYS * 24 * 3600_000;
const RENEW_WHEN_LEFT_MS = 15 * 24 * 3600_000; // prelungim când au rămas sub 15 zile
const SEEN_UPDATE_MS = 5 * 60_000;

// ---- parole --------------------------------------------------------------------------------
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(String(password), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(password, stored) {
  if (!stored) return false;
  const [algo, N, r, p, saltB64, hashB64] = stored.split("$");
  if (algo !== "scrypt") return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = await scrypt(String(password), Buffer.from(saltB64, "base64"), expected.length, { N: +N, r: +r, p: +p });
  return crypto.timingSafeEqual(actual, expected);
}

// Hash folosit când utilizatorul nu există, ca timpul de răspuns să nu dezvăluie ce nume sunt luate.
let dummyHash;
export async function burnPasswordCheck(password) {
  dummyHash ??= await hashPassword("questmap-dummy-password");
  await verifyPassword(password, dummyHash);
}

/** Parolă ușor de dictat, fără caractere care se confundă (0/O, 1/l/I): ex. „k7mq-x9pt-4rwd”. */
export function generatePassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(12);
  const chars = [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

// ---- validare -----------------------------------------------------------------------------------
export function validateName(raw) {
  const name = String(raw ?? "").normalize("NFC").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 32) throw httpError(400, "Name must be 2–32 characters");
  if (!/^[\p{L}\p{N} ._\-']+$/u.test(name)) throw httpError(400, "Use letters, numbers, spaces, dots, dashes or underscores");
  return name;
}

export function validatePassword(raw) {
  const password = String(raw ?? "");
  if (password.length < 8) throw httpError(400, "Password must be at least 8 characters");
  if (password.length > 128) throw httpError(400, "Password is too long");
  return password;
}

/** Ce poate vedea clientul despre un cont (niciodată hash-ul parolei). */
export const publicUser = (u) => u && {
  id: u.id,
  name: u.name,
  role: u.role,
  org_name: u.org_name,
  avatar_url: u.avatar_url,
  has_password: !!u.password_hash,
  status: u.status,
  must_change_password: u.must_change_password,
  created_at: u.created_at,
};

// ---- cookie ---------------------------------------------------------------------------------------
export function parseCookies(header = "") {
  const out = {};
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    if (key) out[key] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function setCookie(req, res, token, maxAgeMs) {
  const parts = [
    `${COOKIE_NAME}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
  ];
  if (req.secure) parts.push("Secure"); // doar pe https (Render, producție); pe http local cookie-ul merge și fără
  res.append("Set-Cookie", parts.join("; "));
}

const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");

// ---- sesiuni ----------------------------------------------------------------------------------------
export async function startSession(req, res, user) {
  const token = crypto.randomBytes(32).toString("base64url");
  await run(
    `INSERT INTO sessions (token_hash, user_id, expires_at, user_agent, ip)
     VALUES ($1, $2, now() + make_interval(days => $3), $4, $5)`,
    sha256(token), user.id, SESSION_DAYS, String(req.get("user-agent") || "").slice(0, 200), req.ip
  );
  await run("UPDATE users SET last_login_at = now() WHERE id = $1", user.id);
  setCookie(req, res, token, SESSION_MS);
}

export async function endSession(req, res) {
  const token = parseCookies(req.get("cookie"))[COOKIE_NAME];
  if (token) await run("DELETE FROM sessions WHERE token_hash = $1", sha256(token));
  setCookie(req, res, "", 0);
}

/** Închide toate sesiunile unui cont (opțional păstrând-o pe cea curentă). */
export async function endAllSessions(userId, exceptReq = null) {
  const token = exceptReq && parseCookies(exceptReq.get("cookie"))[COOKIE_NAME];
  if (token) await run("DELETE FROM sessions WHERE user_id = $1 AND token_hash != $2", userId, sha256(token));
  else await run("DELETE FROM sessions WHERE user_id = $1", userId);
}

/** Pune în req.user contul din cookie (sau null). Prelungește sesiunea cât timp e folosită. */
export async function sessionMiddleware(req, res, next) {
  req.user = null;
  const token = parseCookies(req.get("cookie"))[COOKIE_NAME];
  if (!token) return next();
  const row = await get(
    `SELECT s.expires_at, s.last_seen_at, u.*
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`, sha256(token)
  );
  if (!row || row.status !== "active") return next(); // sesiune expirată sau cont dezactivat
  const { expires_at, last_seen_at, ...user } = row;
  req.user = user;

  const now = Date.now();
  if (Date.parse(expires_at) - now < RENEW_WHEN_LEFT_MS) {
    await run("UPDATE sessions SET expires_at = now() + make_interval(days => $2), last_seen_at = now() WHERE token_hash = $1", sha256(token), SESSION_DAYS);
    setCookie(req, res, token, SESSION_MS);
  } else if (now - Date.parse(last_seen_at) > SEEN_UPDATE_MS) {
    await run("UPDATE sessions SET last_seen_at = now() WHERE token_hash = $1", sha256(token));
  }
  next();
}

/** Șterge periodic sesiunile expirate. */
export function startSessionCleanup() {
  const clean = () => run("DELETE FROM sessions WHERE expires_at < now()").catch((e) => console.error("session cleanup:", e.message));
  clean();
  return setInterval(clean, 3600_000).unref();
}

// ---- protecție CSRF ---------------------------------------------------------------------------------
/**
 * Cererile care schimbă date trebuie să vină de pe același site.
 * Cookie-ul are SameSite=Lax; în plus, refuzăm orice POST/DELETE al cărui Origin e alt site.
 */
export function sameOriginOnly(req, _res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.get("origin");
  if (!origin) return next(); // cereri fără Origin (curl, aplicații) nu au cookie de browser furat
  let host;
  try { host = new URL(origin).host; } catch { host = null; }
  if (host !== req.get("host")) return next(httpError(403, "Cross-site request blocked"));
  next();
}

// ---- limitarea încercărilor greșite ------------------------------------------------------------------
const WINDOW_MS = 15 * 60_000;
const attempts = new Map();

/** Maxim `limit` eșecuri în 15 minute per cheie (ex. IP sau IP+nume). */
export const rateLimit = {
  check(key, limit = 10) {
    const a = attempts.get(key);
    if (a && Date.now() - a.since < WINDOW_MS && a.count >= limit) {
      throw httpError(429, "Too many attempts. Try again in 15 minutes.");
    }
  },
  fail(key) {
    const a = attempts.get(key);
    if (!a || Date.now() - a.since > WINDOW_MS) attempts.set(key, { count: 1, since: Date.now() });
    else a.count++;
  },
  clear: (key) => attempts.delete(key),
};
setInterval(() => {
  for (const [k, a] of attempts) if (Date.now() - a.since > WINDOW_MS) attempts.delete(k);
}, WINDOW_MS).unref();
