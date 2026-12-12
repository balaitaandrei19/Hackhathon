// Pune programul demo la Danube Pulse și îl aliniază la ora curentă, fără să șteargă conturi, puncte sau poze:
//   npm run demo:lineup
import { get, pool, transaction, waitForDb } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { applyDemoLineup, SETS } from "../src/demo-lineup.js";

try {
  await waitForDb();
  await migrate();
  const e = await get("SELECT id FROM events WHERE name = 'Danube Pulse Festival' ORDER BY id LIMIT 1");
  if (!e) throw new Error("Nu există „Danube Pulse Festival”. Rulează: npm run db:reset");
  await transaction((tx) => applyDemoLineup(tx, e.id));
  console.log(`Program demo actualizat: ${SETS.length} seturi. Acum pe scenă: ${SETS[0][0]}; urmează ${SETS[1][0]}, în ~20 de minute.`);
  console.log("Reîncarcă aplicația ca să vezi programul nou.");
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
