// Lansează imediat o flash quest la Danube Pulse, pentru prezentare:
//   npm run demo:flash            15 minute
//   npm run demo:flash -- 5       5 minute
// Scrie doar în baza de date; serverul pornit o găsește și o anunță fanilor în cel mult 5 secunde (vezi src/flash.js).
import { get, pool, run, waitForDb } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { audit } from "../src/audit.js";
import { FLASH_MINUTES, parseWindow } from "../src/windows.js";

// titlu, descriere, dovadă, lat, lng, puncte, hashtag
const QUESTS = [
  ["Hands Up, Danube!", "Right now: get everyone around you to throw their hands in the air.", "Several people with their hands raised", 44.4709, 26.0822, 100, "HandsUpDanube"],
  ["Neon Minute", "Find the brightest neon glow near you and pose with it.", "A person next to neon or brightly coloured lights", 44.4712, 26.0812, 90, "NeonMinute"],
  ["Squad Roll Call", "Four or more friends, one photo, before the clock runs out.", "A group photo with at least four people", 44.4705, 26.0815, 110, "SquadRollCall"],
];

try {
  await waitForDb();
  await migrate();
  const e = await get(
    `SELECT e.id, u.id AS org_id, u.name AS org_name, u.role AS org_role
     FROM events e LEFT JOIN users u ON u.id = e.organizer_id WHERE e.name = 'Danube Pulse Festival' ORDER BY e.id LIMIT 1`
  );
  if (!e) throw new Error("Nu există „Danube Pulse Festival”. Rulează: npm run db:reset");
  const w = parseWindow({ kind: "flash", minutes: process.argv[2] ?? FLASH_MINUTES.default });

  let quest;
  for (const q of QUESTS) {
    const active = await get("SELECT 1 FROM challenges WHERE event_id = $1 AND title = $2 AND active_until > now() AND status = 'approved'", e.id, q[0]);
    if (!active) { quest = q; break; }
  }
  if (!quest) throw new Error("Toate cele trei flash quests demo sunt deja active. Așteaptă să expire una.");

  const [title, description, proof, lat, lng, points, hashtag] = quest;
  const { rows } = await run(
    `INSERT INTO challenges (event_id, creator_id, source, title, description, proof, lat, lng, radius_m, points, hashtag, window_kind, active_from, active_until)
     VALUES ($1, $2, 'official', $3, $4, $5, $6, $7, 400, $8, $9, 'flash', $10, $11) RETURNING id`,
    e.id, e.org_id, title, description, proof, lat, lng, points, hashtag, w.from, w.until
  );
  await audit({
    actor: e.org_id ? { id: e.org_id, name: e.org_name, role: e.org_role } : undefined,
    action: "challenge.created", targetType: "challenge", targetId: rows[0].id, eventId: e.id, details: { title, source: "official", window: "flash" },
  });
  console.log(`⚡ „${title}” e activă ${Math.round((w.until - w.from) / 60000)} minute. Fanii cu festivalul deschis o văd în câteva secunde.`);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
