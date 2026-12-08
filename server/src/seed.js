// Demo data: fictional events, lineups, quests and ratings.
// Rulează doar dacă tabela `events` e goală, într-o singură tranzacție.
import { get, transaction } from "./db.js";
import { refreshHype } from "./hype.js";

const today = new Date().toISOString().slice(0, 10);
const at = (hhmm, dayOffset = 0) => {
  const d = new Date(today + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + dayOffset);
  return `${d.toISOString().slice(0, 10)}T${hhmm}:00`;
};

export async function seedIfEmpty() {
  if ((await get("SELECT COUNT(*) AS n FROM events")).n > 0) return false;
  console.log("Seeding demo data…");

  const targets = await transaction(async ({ all, run }) => {
    const insertId = async (sql, ...p) => (await run(sql + " RETURNING id", ...p)).rows[0].id;

    const user = (name, role, org = null) =>
      insertId("INSERT INTO users (name, role, org_name) VALUES ($1, $2, $3)", name, role, org);
    const org = await user("Pulse Crew", "organizer", "Danube Pulse");
    const sponsor = await user("FizzUp", "sponsor", "FizzUp Energy");
    const fans = [];
    for (const n of ["ana.beats", "mihai_r", "ioana.v", "drumandbass_dan", "cristina", "vlad.on.tour"]) {
      fans.push(await user(n, "attendee"));
    }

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
        `INSERT INTO challenges (event_id, sub_event_id, creator_id, source, sponsor_name, title, description, proof, lat, lng, radius_m, points, reward, hashtag)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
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
        `INSERT INTO submissions (challenge_id, user_id, image_path, image_hash, status, confidence, reason, points_awarded, created_at)
         VALUES ($1, $2, '', $3, 'approved', 0.9, 'Seed data', $4, now() - make_interval(mins => $5))`,
        challengeId, userId, `seed-${userId}-${challengeId}`, pts, minsAgo
      );
    const ids = await all("SELECT id, points FROM challenges WHERE event_id = $1 ORDER BY id", ev);
    await subm(fans[1], ids[0].id, ids[0].points, 50);
    await subm(fans[1], ids[1].id, ids[1].points, 40);
    await subm(fans[2], ids[1].id, ids[1].points, 35);
    await subm(fans[3], ids[3].id, ids[3].points, 20);
    await subm(fans[2], ids[3].id, ids[3].points, 10);
    await subm(fans[5], ids[4].id, ids[4].points, 5);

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

    return [[ev, null], [ev, s1], [ev, s2], [ev, s3], [ev, s4], [ev, s5], [ev2, null], [ev2, p1]];
  });

  for (const target of targets) await refreshHype(...target);
  return true;
}
