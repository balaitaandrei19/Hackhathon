// Copiază datele din vechea bază SQLite (server/data/questmap.db) în PostgreSQL.
//
//   npm run db:import-sqlite                    # folosește server/data/questmap.db
//   npm run db:import-sqlite -- cale/alt.db     # alt fișier
//   npm run db:import-sqlite -- --force         # golește întâi tabelele din PostgreSQL
//
// Păstrează id-urile, ca legăturile dintre tabele să rămână corecte.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool, get, transaction, waitForDb } from "../src/db.js";
import { migrate } from "../src/migrate.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const force = args.includes("--force");
const file = args.find((a) => !a.startsWith("--")) || path.join(here, "..", "data", "questmap.db");

// Ordinea contează: întâi tabelele la care fac referire celelalte.
const TABLES = ["users", "events", "sub_events", "challenges", "submissions", "ratings", "hype"];
const UTC_COLUMNS = new Set(["created_at", "updated_at", "ai_updated_at"]); // SQLite: "YYYY-MM-DD HH:MM:SS" în UTC

const toPg = (column, value) => {
  if (value == null) return null;
  if (UTC_COLUMNS.has(column)) return value.replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? "" : "Z");
  if (column === "themes") return typeof value === "string" ? value : JSON.stringify(value);
  return value;
};

async function main() {
  if (!fs.existsSync(file)) throw new Error(`Nu găsesc fișierul SQLite: ${file}`);
  const sqlite = new DatabaseSync(file, { readOnly: true });

  await waitForDb();
  await migrate();

  const existing = (await get("SELECT COUNT(*) AS n FROM events")).n;
  if (existing > 0 && !force) {
    throw new Error(
      `PostgreSQL are deja ${existing} evenimente. Rulează cu --force ca să le ștergi și să imporți din SQLite.`
    );
  }

  await transaction(async ({ run }) => {
    await run("SET LOCAL TIME ZONE 'Europe/Bucharest'"); // în SQLite orele festivalurilor erau fără fus orar
    if (force) await run(`TRUNCATE ${TABLES.join(", ")} RESTART IDENTITY CASCADE`);
    for (const table of TABLES) {
      const rows = sqlite.prepare(`SELECT * FROM ${table}`).all();
      for (const row of rows) {
        const cols = Object.keys(row);
        const values = cols.map((c) => toPg(c, row[c]));
        const placeholders = cols.map((c, i) => (c === "themes" ? `$${i + 1}::jsonb` : `$${i + 1}`));
        await run(`INSERT INTO ${table} (${cols.join(", ")}) VALUES (${placeholders.join(", ")})`, ...values);
      }
      console.log(`${table}: ${rows.length} rânduri`);
    }
    // Baza veche nu știa de stocuri: orice provocare rezolvată cu premiu înseamnă premiu câștigat.
    await run(`UPDATE submissions s SET reward_won = true FROM challenges c
               WHERE c.id = s.challenge_id AND s.status = 'approved' AND c.reward IS NOT NULL`);
    // Contoarele de id trebuie mutate după cel mai mare id importat,
    // altfel următorul INSERT ar încerca un id deja folosit.
    for (const table of TABLES.filter((t) => t !== "hype")) {
      await run(
        `SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE(MAX(id), 1), MAX(id) IS NOT NULL) FROM ${table}`
      );
    }
  });
  sqlite.close();
  console.log("Import terminat.");
}

try {
  await main();
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
