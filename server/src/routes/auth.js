// Conturi și sesiuni: /api/auth/*
//
//   POST /register         participant nou (nume + parolă) → logat imediat
//   POST /login            { name, password, portal: 'app' | 'partners' }
//   POST /partner-request  cerere de cont organizer/sponsor → așteaptă aprobarea adminului
//   POST /admin-login      { username, password } din server/.env
//   POST /password         schimbarea parolei (obligatorie după o parolă generată de admin)
//   POST /logout
//   GET  /me               { user } sau { user: null }
import { Router } from "express";
import { get, run } from "../db.js";
import { audit } from "../audit.js";
import { httpError } from "../lib.js";
import {
  hashPassword, verifyPassword, burnPasswordCheck, validateName, validatePassword, publicUser,
  startSession, endSession, endAllSessions, rateLimit,
} from "../auth.js";
import oauthRoutes from "./oauth.js";
import { checkCredentials, ensureAdminAccount, adminLoginEnabled } from "../admin-auth.js";

const router = Router();
router.use("/oauth", oauthRoutes);
const STAFF = ["organizer", "sponsor"];

const findByName = (name) =>
  get("SELECT * FROM users WHERE lower(name) = lower($1)", name.normalize("NFC")); // unic: vezi 004_*.sql

// ---- cont nou de participant -----------------------------------------------------------------------
router.post("/register", async (req, res) => {
  rateLimit.check(`register:${req.ip}`, 100); // multe telefoane pot ieși prin același Wi-Fi
  const name = validateName(req.body?.name);
  const password = validatePassword(req.body?.password);
  if (await findByName(name)) throw httpError(409, "That name is taken — pick another one");
  rateLimit.fail(`register:${req.ip}`); // limită și pentru conturi create în masă
  const user = (await run(
    `INSERT INTO users (name, role, status, password_hash) VALUES ($1, 'attendee', 'active', $2)
     ON CONFLICT DO NOTHING RETURNING *`, name, await hashPassword(password)
  )).rows[0];
  if (!user) throw httpError(409, "That name is taken — pick another one");
  await startSession(req, res, user);
  await audit({ actor: user, action: "user.created", targetType: "user", targetId: user.id });
  res.json({ user: publicUser(user) });
});

// ---- login (aplicația și portalul partenerilor) ----------------------------------------------------
router.post("/login", async (req, res) => {
  const portal = req.body?.portal === "partners" ? "partners" : "app";
  const name = String(req.body?.name ?? "").trim();
  const password = String(req.body?.password ?? "");
  const key = `login:${req.ip}:${name.toLowerCase()}`;
  rateLimit.check(key);
  rateLimit.check(`login-ip:${req.ip}`, 200);
  if (!name || !password) throw httpError(400, "Enter your name and password");

  let user = await findByName(name);
  // `count: false` = parola era corectă (cont blocat / pagina greșită): nu se numără la limita de încercări.
  const fail = async (status, message, extra, { count = true } = {}) => {
    if (count) {
      rateLimit.fail(key);
      rateLimit.fail(`login-ip:${req.ip}`);
    }
    await audit({ actor: user || undefined, action: "auth.login_failed", targetType: user ? "user" : null, targetId: user?.id ?? null, details: { name: name.slice(0, 40), portal, ip: req.ip, reason: message } });
    throw httpError(status, message, extra);
  };

  if (!user) {
    await burnPasswordCheck(password);
    return fail(401, "Wrong name or password");
  }
  if (user.role === "admin") return fail(403, "Admins sign in at /admin", { redirect: "/admin" });

  if (!user.password_hash) {
    // Cont făcut prin Facebook / Instagram: fără verificarea asta, oricine știe numele i-ar putea alege parola.
    const social = await get("SELECT provider FROM social_accounts WHERE user_id = $1 LIMIT 1", user.id);
    if (social) return fail(403, `This account signs in with ${social.provider === "facebook" ? "Facebook" : "Instagram"}.`);
    // Cont creat înainte de parole: un participant își alege acum parola; un partener o cere adminului.
    if (STAFF.includes(user.role)) return fail(403, "This partner account has no password yet. Ask an admin to reset it.");
    validatePassword(password);
    user = (await run("UPDATE users SET password_hash = $2 WHERE id = $1 AND password_hash IS NULL RETURNING *", user.id, await hashPassword(password))).rows[0];
    if (!user) return fail(409, "Try again");
    await audit({ actor: user, action: "account.password_set", targetType: "user", targetId: user.id, details: { legacy: true } });
  } else if (!(await verifyPassword(password, user.password_hash))) {
    return fail(401, "Wrong name or password");
  }

  const ok = { count: false };
  if (user.status === "pending") return fail(403, "Your partner account is waiting for admin approval.", undefined, ok);
  if (user.status === "rejected") return fail(403, `Your partner request was declined${user.review_note ? `: ${user.review_note}` : "."}`, undefined, ok);
  if (user.status === "disabled") return fail(403, "This account has been disabled. Contact the organizers.", undefined, ok);

  const isStaff = STAFF.includes(user.role);
  if (portal === "app" && isStaff) return fail(403, "This is a partner account — sign in on the partner page.", { redirect: "/partners" }, ok);
  if (portal === "partners" && !isStaff) return fail(403, "This is a fan account — sign in on the main app.", { redirect: "/" }, ok);

  rateLimit.clear(key);
  await startSession(req, res, user);
  await audit({ actor: user, action: "auth.login", targetType: "user", targetId: user.id, details: { portal, ip: req.ip } });
  res.json({ user: publicUser(user) });
});

// ---- cerere de cont de partener --------------------------------------------------------------------
router.post("/partner-request", async (req, res) => {
  rateLimit.check(`partner:${req.ip}`, 5);
  const name = validateName(req.body?.name);
  const password = validatePassword(req.body?.password);
  const role = req.body?.role;
  if (!STAFF.includes(role)) throw httpError(400, "Choose organizer or sponsor");
  const org = String(req.body?.org_name ?? "").trim().slice(0, 80);
  if (org.length < 2) throw httpError(400, "Tell us the organization or brand name");
  const contact = String(req.body?.contact ?? "").trim().slice(0, 120);
  if (contact.length < 5) throw httpError(400, "Leave an email or phone so the admins can reach you");
  const note = String(req.body?.message ?? "").trim().slice(0, 600) || null;
  if (await findByName(name)) throw httpError(409, "That name is taken — pick another one");

  rateLimit.fail(`partner:${req.ip}`);
  const user = (await run(
    `INSERT INTO users (name, role, org_name, status, password_hash, contact, request_note)
     VALUES ($1, $2, $3, 'pending', $4, $5, $6) ON CONFLICT DO NOTHING RETURNING *`,
    name, role, org, await hashPassword(password), contact, note
  )).rows[0];
  if (!user) throw httpError(409, "That name is taken — pick another one");
  await audit({ actor: user, action: "partner.requested", targetType: "user", targetId: user.id, details: { role, org_name: org } });
  res.json({ ok: true, status: "pending" });
});

// ---- admin ---------------------------------------------------------------------------------------------
router.post("/admin-login", async (req, res) => {
  if (!adminLoginEnabled) throw httpError(503, "Admin login is disabled: set ADMIN_PASSWORD on the server");
  const { username = "", password = "" } = req.body || {};
  if (!checkCredentials(username, password)) {
    await audit({ action: "admin.login_failed", details: { username: String(username).slice(0, 40), ip: req.ip } });
    throw httpError(401, "Wrong username or password");
  }
  const admin = await ensureAdminAccount();
  if (!admin) throw httpError(409, "A regular user already has the admin name — set another ADMIN_USER in server/.env");
  await startSession(req, res, admin);
  await audit({ actor: admin, action: "admin.login", details: { ip: req.ip } });
  res.json({ user: publicUser(admin) });
});

// ---- sesiunea curentă ------------------------------------------------------------------------------------
router.get("/me", (req, res) => res.json({ user: publicUser(req.user) }));

router.post("/logout", async (req, res) => {
  if (req.user) await audit({ actor: req.user, action: "auth.logout", targetType: "user", targetId: req.user.id });
  await endSession(req, res);
  res.json({ ok: true });
});

router.post("/password", async (req, res) => {
  const u = req.user;
  if (!u) throw httpError(401, "Sign in first");
  if (u.role === "admin") throw httpError(403, "The admin password is set in server/.env");
  rateLimit.check(`password:${u.id}`);
  // Conturile făcute prin Facebook / Instagram nu au încă parolă: își aleg una fără „parola curentă”.
  if (u.password_hash && !(await verifyPassword(String(req.body?.current ?? ""), u.password_hash))) {
    rateLimit.fail(`password:${u.id}`);
    throw httpError(401, "Your current password is wrong");
  }
  const next = validatePassword(req.body?.next);
  if (u.password_hash && next === req.body?.current) throw httpError(400, "Pick a different password");
  const user = (await run(
    "UPDATE users SET password_hash = $2, must_change_password = false WHERE id = $1 RETURNING *", u.id, await hashPassword(next)
  )).rows[0];
  await endAllSessions(u.id, req); // celelalte dispozitive sunt deconectate
  await audit({ actor: user, action: "account.password_changed", targetType: "user", targetId: user.id });
  res.json({ user: publicUser(user) });
});

export default router;
