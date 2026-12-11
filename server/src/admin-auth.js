// Autentificarea adminului: utilizator + parolă din .env, apoi un token semnat (HMAC)
// trimis în header-ul `Authorization: Bearer <token>`.
// Restul aplicației folosește în continuare autentificarea simplă „doar cu nume”.
import crypto from "node:crypto";
import { get, run } from "./db.js";
import { httpError } from "./lib.js";

export const ADMIN_USER = (process.env.ADMIN_USER || "admin").trim();
const PROD = process.env.NODE_ENV === "production";
// În dezvoltare, fără ADMIN_PASSWORD în .env, parola e „admin”. În producție e obligatorie.
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || (PROD ? null : "admin");
export const adminLoginEnabled = !!ADMIN_PASSWORD;
export const usingDefaultPassword = !process.env.ADMIN_PASSWORD && !PROD;

const SECRET = process.env.ADMIN_SECRET || crypto.createHash("sha256").update(`questmap-admin|${ADMIN_PASSWORD}`).digest("hex");
const TOKEN_TTL_MS = 12 * 3600_000;

const b64 = (s) => Buffer.from(s).toString("base64url");
const sign = (payload) => crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");

export function issueToken(userId) {
  const payload = b64(JSON.stringify({ uid: userId, exp: Date.now() + TOKEN_TTL_MS }));
  return `${payload}.${sign(payload)}`;
}

function readToken(token) {
  const [payload, sig] = String(token || "").split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    return data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

/** Compară utilizatorul și parola în timp constant. */
export function checkCredentials(username, password) {
  if (!adminLoginEnabled) return false;
  const eq = (a, b) => {
    const ha = crypto.createHash("sha256").update(String(a)).digest();
    const hb = crypto.createHash("sha256").update(String(b)).digest();
    return crypto.timingSafeEqual(ha, hb);
  };
  const userOk = eq(username, ADMIN_USER);
  const passOk = eq(password, ADMIN_PASSWORD); // calculat mereu, ca timpul de răspuns să nu dea indicii
  return userOk && passOk;
}

// Limită simplă de încercări greșite: 10 în 15 minute per IP.
const failures = new Map();
export function tooManyFailures(ip) {
  const f = failures.get(ip);
  return !!f && f.count >= 10 && Date.now() - f.since < 15 * 60_000;
}
export function recordFailure(ip) {
  const f = failures.get(ip);
  if (!f || Date.now() - f.since > 15 * 60_000) failures.set(ip, { count: 1, since: Date.now() });
  else f.count++;
}
export const clearFailures = (ip) => failures.delete(ip);

/**
 * Contul de admin există mereu în `users` (pentru jurnal); parola stă în .env, nu în baza de date.
 * Se apelează la pornire și la fiecare login, deci supraviețuiește și unui `npm run db:reset`.
 * Întoarce rândul adminului, sau null dacă numele e luat de un utilizator obișnuit.
 */
export async function ensureAdminAccount() {
  await run("INSERT INTO users (name, role) VALUES ($1, 'admin') ON CONFLICT (name) DO NOTHING", ADMIN_USER);
  return get("SELECT * FROM users WHERE name = $1 AND role = 'admin'", ADMIN_USER);
}

/** Middleware: lasă să treacă doar cererile cu token de admin valid; pune adminul în req.admin. */
export async function requireAdmin(req, _res, next) {
  const token = (req.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const data = readToken(token);
  const admin = data && (await get("SELECT * FROM users WHERE id = $1 AND role = 'admin'", data.uid));
  if (!admin) return next(httpError(401, "Admin session expired — sign in again"));
  req.admin = admin;
  next();
}
