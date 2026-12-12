// Contul de admin: utilizatorul și parola stau în server/.env (nu în baza de date).
// După login, adminul primește aceeași sesiune cookie ca orice cont (vezi auth.js).
import crypto from "node:crypto";
import { get, run } from "./db.js";
import { httpError } from "./lib.js";

export const ADMIN_USER = (process.env.ADMIN_USER || "admin").trim();
const PROD = process.env.NODE_ENV === "production";
// În dezvoltare, fără ADMIN_PASSWORD în .env, parola e „admin”. În producție e obligatorie.
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || (PROD ? null : "admin");
export const adminLoginEnabled = !!ADMIN_PASSWORD;
export const usingDefaultPassword = !process.env.ADMIN_PASSWORD && !PROD;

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

/**
 * Contul de admin există mereu în `users` (pentru jurnal și sesiune).
 * Se apelează la pornire și la fiecare login, deci supraviețuiește și unui `npm run db:reset`.
 * Întoarce rândul adminului, sau null dacă numele e luat de un utilizator obișnuit.
 */
export async function ensureAdminAccount() {
  await run("INSERT INTO users (name, role, status) VALUES ($1, 'admin', 'active') ON CONFLICT (name) DO NOTHING", ADMIN_USER);
  return get("SELECT * FROM users WHERE name = $1 AND role = 'admin'", ADMIN_USER);
}

/** Middleware: doar sesiunile adminului trec. */
export function requireAdmin(req, _res, next) {
  if (req.user?.role !== "admin") return next(httpError(401, "Admin session expired — sign in again"));
  req.admin = req.user;
  next();
}
