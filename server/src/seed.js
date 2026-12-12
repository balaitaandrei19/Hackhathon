// Demo data: fictional events, lineups, quests and ratings.
// Rulează doar dacă tabela `events` e goală, într-o singură tranzacție.
import fs from "node:fs";
import path from "node:path";
import { get, transaction, UPLOAD_DIR } from "./db.js";
import { refreshHype } from "./hype.js";
import { audit } from "./audit.js";
import { hashPassword } from "./auth.js";
import { addDanubeMap, addNibiru } from "./demo-3d.js";

/** Parola tuturor conturilor demo (vezi README → „Conturi demo”). */
export const DEMO_PASSWORD = "questmap";

// Ilustrație simplă (răsărit peste mulțime) pentru poza demo din coada adminului.
const SEED_PHOTO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b1b4d"/><stop offset=".6" stop-color="#ff7a59"/><stop offset="1" stop-color="#ffd27a"/></linearGradient></defs>
<rect width="400" height="300" fill="url(#s)"/><circle cx="200" cy="215" r="48" fill="#ffe7a8" opacity=".9"/>
<path d="M0 240 Q40 205 70 235 T140 230 T210 238 T280 228 T350 236 T400 230 V300 H0Z" fill="#1a1030"/>
<g fill="#1a1030"><circle cx="60" cy="222" r="9"/><circle cx="118" cy="218" r="10"/><circle cx="262" cy="216" r="9"/><circle cx="330" cy="222" r="10"/></g>
</svg>`;

const today = new Date().toISOString().slice(0, 10);
const at = (hhmm, dayOffset = 0) => {
  const d = new Date(today + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + dayOffset);
  return `${d.toISOString().slice(0, 10)}T${hhmm}:00`;
};

export async function seedIfEmpty() {
  if ((await get("SELECT COUNT(*) AS n FROM events")).n > 0) return false;
  console.log("Seeding demo data…");

  const demoHash = await hashPassword(DEMO_PASSWORD);
  const targets = await transaction(async ({ all, get, run }) => {
    const insertId = async (sql, ...p) => (await run(sql + " RETURNING id", ...p)).rows[0].id;

    const user = (name, role, org = null) =>
      insertId("INSERT INTO users (name, role, org_name, status, password_hash) VALUES ($1, $2, $3, 'active', $4)", name, role, org, demoHash);
    const org = await user("Pulse Crew", "organizer", "Danube Pulse");
    const sponsor = await user("FizzUp", "sponsor", "FizzUp Energy");
    const fans = [];
    for (const n of ["ana.beats", "mihai_r", "ioana.v", "drumandbass_dan", "cristina", "vlad.on.tour"]) {
      fans.push(await user(n, "attendee"));
    }

    // Câteva prietenii, ca lista și sugestiile să nu fie goale la demo.
    const friends = (a, b, status = "accepted") =>
      run("INSERT INTO friendships (requester_id, addressee_id, status) VALUES ($1, $2, $3)", fans[a], fans[b], status);
    await friends(0, 1);
    await friends(0, 2);
    await friends(1, 3);
    await friends(2, 4);
    await friends(5, 0, "pending");
    await friends(4, 5);

    const event = (name, kind, description, venue, lat, lng, starts, ends, emoji) =>
      insertId(
        `INSERT INTO events (name, kind, description, venue, lat, lng, starts_at, ends_at, emoji, organizer_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        name, kind, description, venue, lat, lng, starts, ends, emoji, org
      );
    const subEvent = (eventId, name, kind, loc, lat, lng, s, e) =>
      insertId(
        `INSERT INTO sub_events (event_id, name, kind, location_name, lat, lng, starts_at, ends_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        eventId, name, kind, loc, lat, lng, s, e
      );
    const challenge = (eventId, sub_event_id, creator, source, sponsor_name, title, description, proof, lat, lng, radius, points, reward, hashtag) =>
      insertId(
        `INSERT INTO challenges (event_id, sub_event_id, creator_id, source, sponsor_name, title, description, proof, lat, lng, radius_m, points, reward, hashtag, reward_claimable)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $13::text IS NOT NULL)`,
        eventId, sub_event_id, creator, source, sponsor_name, title, description, proof, lat, lng, radius, points, reward, hashtag
      );

    // --- Event 1: music festival in a park --------------------------------
    const ev = await event(
      "Danube Pulse Festival", "festival",
      "Three stages of electronic, indie and hip-hop by the lake. Quests, merch drops and sunrise sets.",
      "Lakeside Park, Bucharest", 44.4705, 26.0815, at("14:00"), at("04:00", 3), "🎧"
    );
    const s1 = await subEvent(ev, "Neon Lagoon", "artist", "Main Stage", 44.4718, 26.0798, at("21:00"), at("22:30"));
    const s2 = await subEvent(ev, "The Paper Kites Club", "artist", "Forest Stage", 44.4693, 26.0841, at("19:00"), at("20:15"));
    const s3 = await subEvent(ev, "MC Vortex", "artist", "Main Stage", 44.4718, 26.0798, at("23:00"), at("00:30", 1));
    const s4 = await subEvent(ev, "Sunrise Session: Lumen", "artist", "Lake Deck", 44.4689, 26.0789, at("04:30", 1), at("06:30", 1));
    const s5 = await subEvent(ev, "Street Food Alley", "food", "North Gate", 44.4727, 26.0832, at("14:00"), at("03:00", 1));

    await challenge(ev, s1, org, "official", null, "Lights Up for Neon Lagoon", "Join the phone-light ocean during the Neon Lagoon set.",
      "A crowd at night holding up phone flashlights toward a stage", 44.4718, 26.0798, 200, 120, "Fast-lane entry for Day 2", "NeonLagoonLights");
    await challenge(ev, null, org, "official", null, "Find the Giant Pulse Heart", "Locate the 4-metre neon heart sculpture and strike a pose.",
      "A person posing next to a large glowing heart-shaped sculpture", 44.4709, 26.0822, 120, 80, null, "PulseHeart");
    await challenge(ev, s4, org, "official", null, "Sunrise Survivor", "Still standing for the sunrise session? Prove it.",
      "A sunrise or early-morning sky over water with people visible", 44.4689, 26.0789, 200, 150, "Limited 'Sunrise Survivor' enamel pin", "SunriseSurvivor");
    await challenge(ev, s5, sponsor, "sponsor", "FizzUp Energy", "FizzUp Toast", "Grab a FizzUp at the sponsor bar and toast with your crew.",
      "Two or more people clinking cans or drinks together", 44.4727, 26.0832, 150, 60, "Free FizzUp can at the bar", "FizzUpToast");
    await challenge(ev, s2, fans[0], "community", null, "Forest Stage Fairy Lights", "Get a dreamy shot under the fairy lights at the Forest Stage.",
      "String lights or fairy lights among trees", 44.4693, 26.0841, 150, 30, null, "ForestLights");

    // A few approved submissions so the leaderboard isn't empty
    const subm = (userId, challengeId, pts, minsAgo) =>
      run(
        `INSERT INTO submissions (challenge_id, user_id, image_path, image_hash, status, confidence, reason, points_awarded, created_at, reward_won)
         VALUES ($1, $2, '', $3, 'approved', 0.9, 'Seed data', $4, now() - make_interval(mins => $5),
                 (SELECT reward IS NOT NULL FROM challenges WHERE id = $1))`,
        challengeId, userId, `seed-${userId}-${challengeId}`, pts, minsAgo
      );
    const ids = await all("SELECT id, points FROM challenges WHERE event_id = $1 ORDER BY id", ev);
    await run("UPDATE challenges SET reward_stock = 50 WHERE id = $1", ids[3].id); // FizzUp Toast: premii limitate
    await subm(fans[1], ids[0].id, ids[0].points, 50);
    await subm(fans[1], ids[1].id, ids[1].points, 40);
    await subm(fans[2], ids[1].id, ids[1].points, 35);
    await subm(fans[3], ids[3].id, ids[3].points, 20);
    await subm(fans[2], ids[3].id, ids[3].points, 10);
    await subm(fans[5], ids[4].id, ids[4].points, 5);

    // Echipe: „Bass Pirates” (ana.beats + mihai_r, ioana.v invitată) și „Night Owls” (cristina + vlad.on.tour).
    const crew = (name, emoji, members, invited = [], meet = null) => insertId(
      `INSERT INTO crews (event_id, name, emoji, created_by, meet_lat, meet_lng, meet_label, meet_by, meet_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $5::float8 IS NULL THEN NULL ELSE now() END)`,
      ev, name, emoji, members[0], meet?.[0] ?? null, meet?.[1] ?? null, meet?.[2] ?? null, meet ? members[0] : null
    ).then(async (id) => {
      for (const m of members) {
        await run("INSERT INTO crew_members (crew_id, event_id, user_id, status, joined_at) VALUES ($1, $2, $3, 'member', now())", id, ev, m);
      }
      for (const m of invited) {
        await run("INSERT INTO crew_members (crew_id, event_id, user_id, status, invited_by) VALUES ($1, $2, $3, 'invited', $4)", id, ev, m, members[0]);
      }
      return id;
    });
    await crew("Bass Pirates", "🏴‍☠️", [fans[0], fans[1]], [fans[2]], [44.4699, 26.0815, "By the sound tower"]);
    await crew("Night Owls", "🦉", [fans[4], fans[5]]);

    // Prieteni care își arată locația pe hartă (pozițiile expiră după 12 h: `npm run db:reset` le reîmprospătează).
    const share = (userId, lat, lng, minsAgo) => run(
      "INSERT INTO live_locations (user_id, event_id, lat, lng, accuracy_m, updated_at) VALUES ($1, $2, $3, $4, 12, now() - make_interval(mins => $5))",
      userId, ev, lat, lng, minsAgo
    );
    await share(fans[1], 44.4706, 26.0797, 1);   // mihai_r, lângă Main Stage
    await share(fans[2], 44.4712, 26.0838, 3);   // ioana.v, lângă inima uriașă
    await share(fans[3], 44.4720, 26.0815, 40);  // drumandbass_dan, acum 40 de minute
    await share(fans[5], 44.4693, 26.0802, 2);   // vlad.on.tour, lângă Lake Deck

    const rate = (u, subId, stars, comment) =>
      run(
        "INSERT INTO ratings (user_id, event_id, sub_event_id, target_key, stars, comment) VALUES ($1, $2, $3, $4, $5, $6)",
        u, ev, subId, subId ? `s:${subId}` : `e:${ev}`, stars, comment
      );
    await rate(fans[0], null, 5, "Best lineup this year, the lake at night is unreal");
    await rate(fans[1], null, 4, "Great vibes but the toilet lines are long");
    await rate(fans[2], null, 5, "Quests made me explore the whole park!");
    await rate(fans[3], s1, 5, "Neon Lagoon's light show was insane, crowd was jumping");
    await rate(fans[4], s1, 5, "Goosebumps during the last track");
    await rate(fans[5], s1, 4, "Sound a bit quiet at the back but amazing visuals");
    await rate(fans[0], s2, 4, "Cozy and intimate, perfect sunset set");
    await rate(fans[1], s3, 3, "Started late and bass was muddy");
    await rate(fans[4], s5, 4, "Langoși were elite, queues ok");

    // --- Event 2: comic & gaming convention --------------------------------
    const ev2 = await event(
      "PixelCon 2026", "convention", "Comics, cosplay, indie games and panels across two halls.",
      "Expo Halls, Bucharest", 44.4765, 26.0626, at("10:00", 5), at("20:00", 6), "🕹️"
    );
    const p1 = await subEvent(ev2, "Cosplay Championship", "panel", "Hall A Stage", 44.4768, 26.0619, at("16:00", 5), at("18:00", 5));
    await subEvent(ev2, "Indie Dev Showcase", "workshop", "Hall B", 44.4761, 26.0633, at("11:00", 5), at("19:00", 5));
    await challenge(ev2, p1, org, "official", null, "Cosplay Squad Photo", "Take a photo with three different cosplayers.",
      "At least three people in costume", 44.4768, 26.0619, 150, 100, "Backstage tour at the Championship", "PixelConCosplay");

    // --- Ce așteaptă decizia adminului (ca panoul /admin să nu fie gol la demo) ---------
    const fakeRun = { run };
    const ai = { type: "ai" };
    const luna = await insertId(
      `INSERT INTO users (name, role, org_name, status, password_hash, contact, request_note, created_at)
       VALUES ('LunaFest Crew', 'organizer', 'LunaFest Events', 'pending', $1, 'hello@lunafest.example',
               'We run a 2-day open-air electronic festival in Tineretului Park and want to add quests.', now() - interval '2 hours')`, demoHash
    );
    await audit({ actor: { id: luna, name: "LunaFest Crew", role: "organizer" }, action: "partner.requested", targetType: "user", targetId: luna, details: { role: "organizer", org_name: "LunaFest Events" } }, fakeRun);
    const snack = await insertId(
      `INSERT INTO users (name, role, org_name, status, password_hash, contact, request_note, created_at)
       VALUES ('SnackAttack', 'sponsor', 'SnackAttack Foods', 'pending', $1, '+40 700 000 000',
               'Street-food brand, we would sponsor tasting quests with free snacks.', now() - interval '40 minutes')`, demoHash
    );
    await audit({ actor: { id: snack, name: "SnackAttack", role: "sponsor" }, action: "partner.requested", targetType: "user", targetId: snack, details: { role: "sponsor", org_name: "SnackAttack Foods" } }, fakeRun);

    const ev3 = await insertId(
      `INSERT INTO events (name, kind, description, venue, lat, lng, starts_at, ends_at, emoji, organizer_id, status)
       VALUES ('Winter Lights Market', 'city', 'Light installations, mulled-wine stalls and a skating rink in the old town.',
               'Old Town, Bucharest', 44.4313, 26.1003, $1, $2, '❄️', $3, 'pending')`,
      at("17:00", 10), at("23:00", 12), org
    );
    await audit({ actor: { id: org, name: "Pulse Crew", role: "organizer" }, action: "event.requested", targetType: "event", targetId: ev3, eventId: ev3, details: { name: "Winter Lights Market" } }, fakeRun);

    const flagged = await insertId(
      `INSERT INTO challenges (event_id, creator_id, source, title, description, proof, lat, lng, points, status, moderation)
       VALUES ($1, $2, 'community', 'Beer Pong Legend', 'Win a round of beer pong at the bar tent.',
               'People playing beer pong with cups on a table', 44.4724, 26.0828, 40, 'pending_review', $3::jsonb)`,
      ev, fans[4], JSON.stringify({ decision: "review", category: "alcohol", reason: 'Mock moderator: mentions "beer" — borderline, needs a human decision.', mock: true })
    );
    await audit({ actor: ai, action: "challenge.ai_flagged", targetType: "challenge", targetId: flagged, eventId: ev, details: { title: "Beer Pong Legend", category: "alcohol", reason: "Mentions alcohol — borderline, needs a human decision.", mock: true } }, fakeRun);

    const removed = await insertId(
      `INSERT INTO challenges (event_id, creator_id, source, title, description, proof, lat, lng, points, status, moderation)
       VALUES ($1, $2, 'community', 'Wristband Heist', 'Steal a VIP wristband from the backstage area.',
               'A VIP wristband', 44.4716, 26.0803, 60, 'removed', $3::jsonb)`,
      ev, fans[5], JSON.stringify({ decision: "remove", category: "illegal", reason: 'Mock moderator: mentions "steal", which isn\'t allowed in quests.', mock: true })
    );
    await audit({ actor: ai, action: "challenge.ai_removed", targetType: "challenge", targetId: removed, eventId: ev, details: { title: "Wristband Heist", category: "illegal", reason: "Encourages theft.", mock: true } }, fakeRun);

    // O poză „neclară” trimisă la admin: imagine SVG generată, ca să nu depindem de fișiere externe.
    fs.writeFileSync(path.join(UPLOAD_DIR, "seed-review.svg"), SEED_PHOTO);
    const sunrise = ids[2];
    const pendingSub = await insertId(
      `INSERT INTO submissions (challenge_id, user_id, image_path, image_hash, lat, lng, distance_m, status, confidence, reason, ai_verdict, created_at)
       VALUES ($1, $2, '/uploads/seed-review.svg', 'seed-review', 44.4690, 26.0790, 12, 'pending_review', 0.55,
               '⏳ The AI isn''t sure about this one, so an admin will review your photo.', $3::jsonb, now() - interval '15 minutes')`,
      sunrise.id, fans[0], JSON.stringify({ approved: true, confidence: 0.55, reason: "Sky looks like dawn but no water is visible.", detected: ["sky", "people"], mock: true })
    );
    await audit({ actor: ai, action: "submission.ai_flagged", targetType: "submission", targetId: pendingSub, eventId: ev, details: { user: "ana.beats", challenge: "Sunrise Survivor", confidence: 0.55, mock: true } }, fakeRun);

    // Hărțile 3D: Danube Pulse și al patrulea festival, Nibiru.
    await addDanubeMap({ get, run });
    await addNibiru({ get, run });

    return [[ev, null], [ev, s1], [ev, s2], [ev, s3], [ev, s4], [ev, s5], [ev2, null], [ev2, p1]];
  });

  for (const target of targets) await refreshHype(...target);
  return true;
}
