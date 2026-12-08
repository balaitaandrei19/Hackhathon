// Stratul de date: PostgreSQL prin driverul `pg`.
// Toate funcțiile sunt asincrone: `await all(...)`, `await get(...)`, `await run(...)`.
// Parametrii se scriu $1, $2, ... (nu `?` ca în SQLite).
import pg from "pg";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(here, "..", "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const DATABASE_URL =
  process.env.DATABASE_URL || "postgres://questmap:questmap@localhost:5432/questmap";

// --- conversii de tipuri, ca JSON-ul trimis clientului să arate ca înainte ---
// COUNT(*) și SUM(...) întorc bigint, pe care `pg` îl dă implicit ca text.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => parseInt(v, 10));
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => parseFloat(v));
// TIMESTAMP (ora locală a evenimentului) -> "2026-12-08T14:00:00", pe care clientul îl citește cu new Date()
pg.types.setTypeParser(pg.types.builtins.TIMESTAMP, (v) => v.replace(" ", "T"));
// TIMESTAMPTZ (momente de timp) -> ISO în UTC, de ex. "2026-12-08T17:31:35.000Z"
pg.types.setTypeParser(pg.types.builtins.TIMESTAMPTZ, (v) => new Date(v).toISOString());

export const pool = new pg.Pool({
  connectionString: DATABASE_URL,
  max: Number(process.env.PG_POOL_MAX || 10),
});
pool.on("error", (err) => console.error("postgres pool error:", err.message));

/** Helperi de interogare legați de un „executor”: pool-ul sau clientul unei tranzacții. */
function helpers(executor) {
  return {
    /** Toate rândurile. */
    all: async (sql, ...params) => (await executor.query(sql, params)).rows,
    /** Primul rând sau null. */
    get: async (sql, ...params) => (await executor.query(sql, params)).rows[0] ?? null,
    /** INSERT/UPDATE/DELETE. Folosește `RETURNING ...` ca să primești rândul în `.rows`. */
    run: async (sql, ...params) => executor.query(sql, params),
  };
}

export const { all, get, run } = helpers(pool);

/** Rulează `fn` într-o tranzacție; la eroare face ROLLBACK. */
export async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(helpers(client));
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Așteaptă până răspunde baza de date (de ex. imediat după `docker compose up`). */
export async function waitForDb({ attempts = 30, delayMs = 1000 } = {}) {
  for (let i = 1; ; i++) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch (err) {
      if (i >= attempts) {
        throw new Error(
          `Nu mă pot conecta la PostgreSQL (${redact(DATABASE_URL)}): ${err.message}. ` +
            "Ai pornit baza de date? Rulează: docker compose up -d db"
        );
      }
      if (i === 1) console.log("Aștept PostgreSQL…");
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

/** Ascunde parola când afișăm URL-ul în log-uri. */
export const redact = (url) => url.replace(/\/\/([^:/@]+):[^@]*@/, "//$1:***@");
