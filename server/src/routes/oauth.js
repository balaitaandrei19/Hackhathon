// Login social: /api/auth/oauth/*
//
//   GET    /:provider            trimite la Facebook / Instagram
//   GET    /:provider/callback   întoarcerea: login, cont nou sau legare la contul deja logat
//   DELETE /:provider            dezleagă contul social (doar dacă există și o parolă)
//
// Conturile nu se unesc NICIODATĂ automat după nume. Cine are deja cont cu parolă intră în el
// și apasă „Connect” din profil.
import crypto from "node:crypto";
import { Router } from "express";
import { get, run, transaction } from "../db.js";
import { audit } from "../audit.js";
import { currentUser, httpError, isStaff } from "../lib.js";
import { parseCookies, rateLimit, startSession } from "../auth.js";
import { getProvider, publicOrigin } from "../social.js";

const router = Router();
const STATE_COOKIE = "qm_oauth";

const redirectUri = (req, provider) => `${publicOrigin(req)}/api/auth/oauth/${provider.id}/callback`;

function setStateCookie(req, res, value, maxAge) {
  res.append("Set-Cookie", `${STATE_COOKIE}=${value}; Path=/api/auth/oauth; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${req.secure ? "; Secure" : ""}`);
}

router.get("/:provider", (req, res) => {
  const p = getProvider(req.params.provider);
  if (!p) throw httpError(404, "Unknown sign-in provider");
  if (!p.enabled) return res.redirect("/?social=not_configured");
  const state = crypto.randomBytes(24).toString("base64url");
  setStateCookie(req, res, `${p.id}.${state}`, 600);
  res.redirect(`${p.authorizeUrl}?${new URLSearchParams({
    client_id: p.clientId, redirect_uri: redirectUri(req, p), state, scope: p.scope, response_type: "code",
  })}`);
});

router.get("/:provider/callback", async (req, res) => {
  const p = getProvider(req.params.provider);
  if (!p?.enabled) return res.redirect("/?social=not_configured");
  const back = (code) => res.redirect(req.user ? `/?view=account&social=${code}` : `/?social=${code}`);

  const expected = parseCookies(req.get("cookie"))[STATE_COOKIE];
  setStateCookie(req, res, "", 0);
  if (req.query.error) return back("cancelled");
  // `state` dovedește că fluxul a pornit din acest browser.
  if (!expected || typeof req.query.code !== "string" || expected !== `${p.id}.${req.query.state}`) return back("expired");

  let profile;
  try {
    profile = await p.profile({ code: req.query.code, redirectUri: redirectUri(req, p) });
    if (!profile.id) throw new Error("no user id in profile");
  } catch (err) {
    console.error(`${p.id} login failed:`, err.message);
    return back("failed");
  }

  const me = await currentUser(req, { required: false });
  const linked = await get(
    "SELECT u.* FROM social_accounts s JOIN users u ON u.id = s.user_id WHERE s.provider = $1 AND s.provider_user_id = $2", p.id, String(profile.id)
  );

  if (me) {
    if (linked) return back(linked.id === me.id ? "linked" : "taken");
    const { rowCount } = await link({ run }, p, profile, me.id);
    if (!rowCount) return back("taken"); // are deja alt cont al aceleiași platforme
    await audit({ actor: me, action: "account.social_linked", targetType: "user", targetId: me.id, details: { provider: p.id } });
    return back("linked");
  }

  let user = linked;
  if (!user) {
    const key = `register:${req.ip}`;
    try { rateLimit.check(key, 100); } catch { return back("failed"); }
    rateLimit.fail(key);
    user = await createUser(p, profile);
    await audit({ actor: user, action: "user.created", targetType: "user", targetId: user.id, details: { provider: p.id } });
  }
  if (user.status !== "active") return back("disabled");
  await startSession(req, res, user);
  await audit({ actor: user, action: "auth.login", targetType: "user", targetId: user.id, details: { portal: "app", provider: p.id, ip: req.ip } });
  res.redirect(isStaff(user) ? "/partners" : "/");
});

router.delete("/:provider", async (req, res) => {
  const u = await currentUser(req);
  if (!u.password_hash) throw httpError(409, "Set a password first, otherwise you couldn't sign in again");
  const { rowCount } = await run("DELETE FROM social_accounts WHERE user_id = $1 AND provider = $2", u.id, req.params.provider);
  if (!rowCount) throw httpError(404, "That account isn't connected");
  await audit({ actor: u, action: "account.social_unlinked", targetType: "user", targetId: u.id, details: { provider: req.params.provider } });
  res.json({ ok: true });
});

const link = (db, p, profile, userId) =>
  db.run(
    `INSERT INTO social_accounts (provider, provider_user_id, user_id, display_name) VALUES ($1, $2, $3, $4)
     ON CONFLICT DO NOTHING`, p.id, String(profile.id), userId, String(profile.name || "").slice(0, 80) || null
  );

/** Cont nou din profilul social; dacă numele e luat, primește un număr la final (ana.pop → ana.pop482). */
function createUser(p, profile) {
  const clean = String(profile.name || "").normalize("NFC").replace(/[^\p{L}\p{N} ._\-']/gu, "").replace(/\s+/g, " ").trim().slice(0, 26).trim();
  const base = clean.length >= 2 ? clean : "player";
  return transaction(async (db) => {
    for (let i = 0; i < 20; i++) {
      const name = i === 0 ? base : `${base}${crypto.randomInt(10, 10 ** Math.min(6, i + 2))}`;
      const user = (await db.run(
        "INSERT INTO users (name, role, status) VALUES ($1, 'attendee', 'active') ON CONFLICT DO NOTHING RETURNING *", name
      )).rows[0];
      if (!user) continue;
      const { rowCount } = await link(db, p, profile, user.id);
      if (!rowCount) throw httpError(409, "Try again"); // două logări simultane: prima a câștigat, a doua se anulează
      return user;
    }
    throw httpError(409, "Couldn't pick a free username");
  });
}

export default router;
