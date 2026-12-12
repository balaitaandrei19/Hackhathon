// Contul meu: /api/me/*   (GET /api/me e în index.js)
//
//   POST   /profile   { full_name, phone, city, bio }
//   POST   /avatar    multipart, câmpul „photo”
//   DELETE /avatar
//   GET    /rewards/:id   un premiu câștigat, cu codul lui (doar pentru proprietar)
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import { get, run, UPLOAD_DIR } from "../db.js";
import { audit } from "../audit.js";
import { currentUser, httpError, intId } from "../lib.js";
import { publicUser } from "../auth.js";

const router = Router();
const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, Object.hasOwn(EXT, file.mimetype)),
});

/** Câmpurile de profil, așa cum le vede doar proprietarul lor. */
export const privateProfile = (u) => ({ full_name: u.full_name, phone: u.phone, city: u.city, bio: u.bio });

const text = (v, max) => String(v ?? "").trim().slice(0, max) || null;

function parsePhone(raw) {
  const phone = text(raw, 40);
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (!/^\+?[\d\s().\-/]+$/.test(phone) || digits.length < 7 || digits.length > 15) {
    throw httpError(400, "Enter a valid phone number, e.g. +40 712 345 678");
  }
  return (phone.startsWith("+") ? "+" : "") + digits;
}

router.post("/profile", async (req, res) => {
  const u = await currentUser(req);
  const b = req.body ?? {};
  const next = { full_name: text(b.full_name, 80), phone: parsePhone(b.phone), city: text(b.city, 60), bio: text(b.bio, 200) };
  const user = (await run(
    "UPDATE users SET full_name = $2, phone = $3, city = $4, bio = $5 WHERE id = $1 RETURNING *",
    u.id, next.full_name, next.phone, next.city, next.bio
  )).rows[0];
  // În jurnal ajung doar numele câmpurilor schimbate, nu și valorile (date personale).
  const changed = Object.keys(next).filter((k) => next[k] !== u[k]);
  if (changed.length) await audit({ actor: u, action: "account.profile_updated", targetType: "user", targetId: u.id, details: { changed } });
  res.json({ user: publicUser(user), profile: privateProfile(user) });
});

async function setAvatar(u, url) {
  const user = (await run("UPDATE users SET avatar_url = $2 WHERE id = $1 RETURNING *", u.id, url)).rows[0];
  if (u.avatar_url) await fs.unlink(path.join(UPLOAD_DIR, path.basename(u.avatar_url))).catch(() => {});
  await audit({ actor: u, action: "account.avatar_changed", targetType: "user", targetId: u.id, details: { removed: !url } });
  return user;
}

router.post("/avatar", upload.single("photo"), async (req, res) => {
  const u = await currentUser(req);
  if (!req.file) throw httpError(400, "Attach a photo (jpeg, png or webp, max 4 MB)");
  const file = `avatar-${crypto.randomBytes(12).toString("hex")}.${EXT[req.file.mimetype]}`;
  await fs.writeFile(path.join(UPLOAD_DIR, file), req.file.buffer);
  res.json({ user: publicUser(await setAvatar(u, `/uploads/${file}`)) });
});

router.delete("/avatar", async (req, res) => {
  const u = await currentUser(req);
  res.json({ user: publicUser(u.avatar_url ? await setAvatar(u, null) : u) });
});

router.get("/rewards/:id", async (req, res) => {
  const u = await currentUser(req);
  const reward = await get(
    `SELECT s.id, s.claim_code AS code, s.claimed_at, c.reward, c.title, e.name AS event_name
     FROM submissions s JOIN challenges c ON c.id = s.challenge_id JOIN events e ON e.id = c.event_id
     WHERE s.id = $1 AND s.user_id = $2 AND s.reward_won AND c.reward_claimable`,
    intId(req.params.id, "Reward not found"), u.id
  );
  if (!reward) throw httpError(404, "Reward not found");
  res.json(reward);
});

export default router;
