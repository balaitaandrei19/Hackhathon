// Hărțile 3D demo: Danube Pulse (festival fictiv, în Parcul Regele Mihai I din București) și Nibiru.
//
// Nibiru (Costinești) e o demonstrație neoficială: zonele și pozițiile sunt reale (aproximate din OpenStreetMap și din harta
// publică a complexului), dar provocările sunt inventate. Modelele 3D sunt desenate de noi.
import fs from "node:fs";
import { cleanScene } from "./map3d.js";

const CENTER = { lat: 43.96427, lng: 28.64345 };

const ZONES = [
  ["Nibiru Arena", "stage", "Nibiru Arena", 43.96289, 28.643305],
  ["Central Stage", "stage", "Promenada", 43.965171, 28.646078],
  ["The Fool Stand-up", "stage", "The Fool", 43.963915, 28.644604],
  ["Berăria Nibiru", "food", "Berăria Nibiru", 43.966015, 28.641536],
];

// titlu, descriere, dovada din poză, lat, lng, rază, puncte, hashtag, zona
const QUESTS = [
  ["Planet Hopper", "Walk the Planet Museum and strike a pose with your favourite planet.", "A person posing next to a large planet model or illuminated sphere", 43.964505, 28.642022, 120, 80, "PlanetHopper", null],
  ["Top of the Wheel", "Ride the 40-metre wheel and catch the Black Sea from the top.", "A view from a Ferris wheel, or a person in front of a large Ferris wheel", 43.965527, 28.642254, 100, 100, "NibiruWheel", null],
  ["Arena Lights", "Get the whole Arena stage glowing in one shot.", "A large concert stage with bright lights or LED screens", 43.963469, 28.643455, 150, 120, "ArenaLights", 0],
  ["Food Street Explorer", "Try something you have never eaten before and show it off.", "A person holding street food, or a close-up of a street food dish", 43.965753, 28.644169, 120, 50, "NibiruEats", null],
  ["Central Stage Crew", "Gather at least three friends in front of the Central Stage.", "A group selfie with three or more people near a stage", 43.965021, 28.645735, 120, 70, "CentralCrew", 1],
  ["Match Point", "Play a point at the courts. Winning is optional.", "A person on a padel or basketball court, with a racket or a ball", 43.96547, 28.643272, 80, 60, "MatchPoint", null],
];

const publish = (run, eventId, file, center) =>
  run(
    "INSERT INTO event_maps (event_id, scene, status, reviewed_at) VALUES ($1, $2::jsonb, 'approved', now())",
    eventId, JSON.stringify(cleanScene(JSON.parse(fs.readFileSync(new URL(`./data/${file}`, import.meta.url), "utf8")), center))
  );

/** Harta 3D pentru Danube Pulse. Nu înlocuiește niciodată o hartă sau o propunere existentă. */
export async function addDanubeMap({ get, run }) {
  const e = await get(
    `SELECT id, lat, lng FROM events e WHERE name = 'Danube Pulse Festival'
       AND NOT EXISTS (SELECT 1 FROM event_maps m WHERE m.event_id = e.id AND m.status IN ('approved', 'pending')) ORDER BY id LIMIT 1`
  );
  if (!e) return null;
  await publish(run, e.id, "danube-map3d.json", e);
  return e.id;
}

/** Adaugă festivalul, zonele, provocările și harta 3D. Întoarce id-ul, sau null dacă există deja. */
export async function addNibiru({ get, run }) {
  if (await get("SELECT 1 FROM events WHERE name = 'Nibiru'")) return null;
  const id = (await run(
    `INSERT INTO events (name, kind, description, venue, lat, lng, starts_at, ends_at, emoji, status)
     VALUES ('Nibiru', 'festival', $1, 'Nibiru, Costinești', $2, $3, '2027-06-24T17:00:00+03:00', '2027-09-05T23:59:00+03:00', '🪐', 'approved') RETURNING id`,
    "Unofficial demo of a 3D festival map: the Nibiru seaside complex in Costinești, with its arena, Planet Museum, Ferris wheel and food street.",
    CENTER.lat, CENTER.lng
  )).rows[0].id;

  const zones = [];
  for (const [name, kind, place, lat, lng] of ZONES) {
    zones.push((await run(
      "INSERT INTO sub_events (event_id, name, kind, location_name, lat, lng) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id", id, name, kind, place, lat, lng
    )).rows[0].id);
  }
  for (const [title, description, proof, lat, lng, radius, points, hashtag, zone] of QUESTS) {
    await run(
      `INSERT INTO challenges (event_id, sub_event_id, source, title, description, proof, lat, lng, radius_m, points, hashtag)
       VALUES ($1, $2, 'official', $3, $4, $5, $6, $7, $8, $9, $10)`,
      id, zone == null ? null : zones[zone], title, description, proof, lat, lng, radius, points, hashtag
    );
  }
  await publish(run, id, "nibiru-map3d.json", CENTER);
  return id;
}
