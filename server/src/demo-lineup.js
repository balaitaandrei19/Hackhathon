// Programul demo de la Danube Pulse: artiști reali din catalogul Global Records, DOAR cu numele.
// Orele sunt inventate și se calculează față de momentul rulării, ca demo-ul să fie mereu „în desfășurare”:
// un set e live, unul începe în 20 de minute, restul mai târziu și a doua zi.
// Nu se pun aici recenzii, citate sau poze atribuite artiștilor.
const MINUTE = 60_000, DAY = 24 * 60;

const STAGES = {
  "Main Stage": [44.4718, 26.0798],
  "Forest Stage": [44.4693, 26.0841],
  "Lake Deck": [44.4689, 26.0789],
};

// artist, scenă, începe peste (minute), durată (minute)
export const SETS = [
  ["Minelli", "Main Stage", -25, 60],
  ["The Motans", "Forest Stage", 20, 60],
  ["Olivia Addams", "Lake Deck", 45, 50],
  ["Carla's Dreams", "Main Stage", 65, 70],
  ["Irina Rimes", "Forest Stage", 110, 60],
  ["INNA", "Main Stage", 165, 90],
  ["Gran Error", "Forest Stage", 200, 60],
  ["Sickotoy", "Lake Deck", 270, 90],
  ["Nicole Cherry", "Lake Deck", DAY, 50],
  ["Antonia", "Main Stage", DAY + 40, 60],
  ["Nouă Unșpe", "Forest Stage", DAY + 60, 60],
  ["Spania '99", "Main Stage", DAY + 130, 60],
];

// artist, titlu, descriere, dovadă, puncte, hashtag
const SET_QUESTS = [
  ["Minelli", "Front Row Energy", "Get a shot of the crowd with hands in the air while the set is on.", "A concert crowd with raised hands facing a stage", 70, "FrontRowEnergy"],
  ["The Motans", "Forest Singalong", "Catch your crew singing along at the Forest Stage.", "Two or more people singing or cheering at an outdoor concert", 80, "ForestSingalong"],
  ["INNA", "Headliner Light Show", "Capture the Main Stage light show during the headliner set.", "A large concert stage with bright, colourful lights at night", 120, "HeadlinerLights"],
];

/** Seturile inventate din versiunile vechi ale datelor demo. */
const OLD_SETS = ["Neon Lagoon", "The Paper Kites Club", "MC Vortex", "Sunrise Session: Lumen"];

/**
 * Pune (sau realiniază la ora curentă) programul demo. Se poate rula oricând: seturile existente își schimbă
 * doar ora, deci stelele fanilor rămân. Nu atinge conturi, puncte sau poze.
 */
export async function applyDemoLineup({ get, run }, eventId, now = Date.now()) {
  const base = Math.round(now / (5 * MINUTE)) * 5 * MINUTE; // ore rotunde: 21:35, nu 21:37
  const at = (minutes) => new Date(base + minutes * MINUTE);
  const e = await get("SELECT organizer_id FROM events WHERE id = $1", eventId);

  // Provocările vechi legate de un set inventat rămân, dar fără legătura cu el.
  await run(
    `UPDATE challenges SET title = 'Light Up the Main Stage', description = 'Join the phone-light ocean in front of the Main Stage.',
       hashtag = 'MainStageLights' WHERE event_id = $1 AND title = 'Lights Up for Neon Lagoon'`, eventId
  );
  await run("DELETE FROM hype WHERE target_key IN (SELECT 's:' || id FROM sub_events WHERE event_id = $1 AND name = ANY($2))", eventId, OLD_SETS);
  await run("DELETE FROM sub_events WHERE event_id = $1 AND name = ANY($2)", eventId, OLD_SETS);

  const ids = {};
  for (const [name, stage, start, minutes] of SETS) {
    const [lat, lng] = STAGES[stage], from = at(start), until = at(start + minutes);
    const row =
      (await run(
        `UPDATE sub_events SET starts_at = $3, ends_at = $4, location_name = $5, lat = $6, lng = $7
         WHERE event_id = $1 AND name = $2 RETURNING id`, eventId, name, from, until, stage, lat, lng
      )).rows[0] ??
      (await run(
        `INSERT INTO sub_events (event_id, name, kind, location_name, lat, lng, starts_at, ends_at)
         VALUES ($1, $2, 'artist', $3, $4, $5, $6, $7) RETURNING id`, eventId, name, stage, lat, lng, from, until
      )).rows[0];
    ids[name] = row.id;
    await run("UPDATE challenges SET active_from = $2, active_until = $3 WHERE sub_event_id = $1 AND window_kind = 'set'", row.id, from, until);
  }
  // Zona de mâncare rămâne pe hartă, dar nu e un set: fără ore.
  await run("UPDATE sub_events SET starts_at = NULL, ends_at = NULL WHERE event_id = $1 AND name = 'Street Food Alley'", eventId);

  for (const [artist, title, description, proof, points, hashtag] of SET_QUESTS) {
    if (await get("SELECT 1 FROM challenges WHERE event_id = $1 AND title = $2", eventId, title)) continue;
    const [, stage, start, minutes] = SETS.find(([name]) => name === artist);
    await run(
      `INSERT INTO challenges (event_id, sub_event_id, creator_id, source, title, description, proof, lat, lng, radius_m, points, hashtag, window_kind, active_from, active_until)
       VALUES ($1, $2, $3, 'official', $4, $5, $6, $7, $8, 200, $9, $10, 'set', $11, $12)`,
      eventId, ids[artist], e.organizer_id, title, description, proof, ...STAGES[stage], points, hashtag, at(start), at(start + minutes)
    );
  }
  await run("UPDATE events SET demo_lineup = true, starts_at = $2, ends_at = $3 WHERE id = $1", eventId, at(-180), at(2 * DAY));
  return ids;
}
