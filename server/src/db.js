import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(here, "..", "data");
export const UPLOAD_DIR = path.join(here, "..", "uploads");
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new DatabaseSync(process.env.DB_PATH || path.join(DATA_DIR, "questmap.db"));
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'attendee',       -- attendee | organizer | sponsor
  org_name TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,                          -- festival | concert | convention | city
  description TEXT,
  venue TEXT,
  lat REAL NOT NULL, lng REAL NOT NULL,
  starts_at TEXT, ends_at TEXT,
  emoji TEXT DEFAULT '🎪',
  organizer_id INTEGER REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS sub_events (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'artist',         -- artist | panel | workshop | stage | food
  location_name TEXT,
  lat REAL, lng REAL,
  starts_at TEXT, ends_at TEXT
);
CREATE TABLE IF NOT EXISTS challenges (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  sub_event_id INTEGER REFERENCES sub_events(id) ON DELETE SET NULL,
  creator_id INTEGER REFERENCES users(id),
  source TEXT NOT NULL,                        -- official | sponsor | community | ai
  sponsor_name TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  proof TEXT NOT NULL,                         -- what the photo must show (used by AI verifier)
  lat REAL NOT NULL, lng REAL NOT NULL,
  radius_m INTEGER NOT NULL DEFAULT 150,
  points INTEGER NOT NULL DEFAULT 50,
  reward TEXT,
  hashtag TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY,
  challenge_id INTEGER NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  image_path TEXT NOT NULL,
  image_hash TEXT NOT NULL,
  lat REAL, lng REAL, distance_m REAL,
  status TEXT NOT NULL,                        -- approved | rejected
  confidence REAL,
  reason TEXT,
  points_awarded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS ratings (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  sub_event_id INTEGER REFERENCES sub_events(id) ON DELETE CASCADE,
  target_key TEXT NOT NULL,                    -- 'e:<id>' or 's:<id>'
  stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, target_key)
);
CREATE TABLE IF NOT EXISTS hype (
  target_key TEXT PRIMARY KEY,
  event_id INTEGER NOT NULL,
  score INTEGER NOT NULL,
  avg_stars REAL, rating_count INTEGER,
  sentiment TEXT, summary TEXT, themes TEXT, vibe INTEGER,
  ai_updated_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

export const all = (sql, ...p) => db.prepare(sql).all(...p);
export const get = (sql, ...p) => db.prepare(sql).get(...p);
export const run = (sql, ...p) => db.prepare(sql).run(...p);
