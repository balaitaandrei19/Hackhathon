// Runner simplu de migrații: aplică, o singură dată și în ordine, fișierele .sql
// din server/db/migrations. Cele aplicate sunt ținute în tabela schema_migrations.
//
// Rulează automat la pornirea serverului; manual: `npm run db:migrate`.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool, waitForDb } from "./db.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(here, "..", "db", "migrations");
const LOCK_ID = 727274; // advisory lock: două instanțe pornite simultan nu migrează în paralel

export async function migrate({ log = console.log } = {}) {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_ID]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
    const done = new Set((await client.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
    const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files) {
      if (done.has(file)) continue;
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
        await client.query("COMMIT");
        log(`migrație aplicată: ${file}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`Migrația ${file} a eșuat: ${err.message}`);
      }
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [LOCK_ID]).catch(() => {});
    client.release();
  }
}

// Rulat direct: `node src/migrate.js`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await waitForDb();
    await migrate();
    console.log("Schema e la zi.");
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
