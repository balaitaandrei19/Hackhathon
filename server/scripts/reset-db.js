// Șterge TOATE datele din PostgreSQL și pune la loc datele demo.
// Util înainte de prezentare:  npm run db:reset
import { pool, transaction, waitForDb } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { seedIfEmpty } from "../src/seed.js";
import { cancelPendingHype } from "../src/hype.js";
import { ensureAdminAccount } from "../src/admin-auth.js";

try {
  await waitForDb();
  await transaction(({ run }) =>
    run(`DROP TABLE IF EXISTS saved_sets, event_maps, live_locations, crew_members, crews, friendships, social_accounts, sessions, audit_log, hype, ratings, submissions, challenges, sub_events, events, users, schema_migrations CASCADE`)
  );
  await migrate();
  await ensureAdminAccount();
  await seedIfEmpty();
  cancelPendingHype(); // nu așteptăm trecerea AI programată de seed; o face serverul la nevoie
  console.log("Baza de date a fost resetată la datele demo.");
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
