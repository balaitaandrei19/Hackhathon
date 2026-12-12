// Adaugă hărțile 3D demo (Danube Pulse și festivalul Nibiru) fără să atingă restul datelor:  npm run db:demo-3d
import { pool, transaction, waitForDb } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { addDanubeMap, addNibiru } from "../src/demo-3d.js";

try {
  await waitForDb();
  await migrate();
  const id = await transaction(addNibiru);
  const danube = await transaction(addDanubeMap);
  console.log(danube ? "Danube Pulse Festival are acum hartă 3D." : "Danube Pulse: are deja o hartă 3D sau festivalul nu există. Nu am schimbat nimic.");
  console.log(id ? `Festivalul Nibiru a fost adăugat (id ${id}).` : "Există deja un festival „Nibiru”. Nu am schimbat nimic.");
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
