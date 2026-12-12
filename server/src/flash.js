// Anunță flash quests în momentul în care devin active, inclusiv pe cele programate.
// Căutarea în baza de date face ca anunțul să funcționeze și după restart, și pentru cele create din alt proces
// (`npm run demo:flash`). `announced_at` se scrie în aceeași comandă, deci fiecare se anunță o singură dată.
import { all } from "./db.js";
import { audit, SYSTEM_ACTOR } from "./audit.js";
import { challengeWithStats } from "./lib.js";
import { broadcast } from "./live.js";

const CHECK_MS = 5000;

export async function announceFlashQuests() {
  // Cele expirate cât timp serverul era oprit nu se mai anunță.
  const started = await all(
    `UPDATE challenges c SET announced_at = now() FROM events e
     WHERE e.id = c.event_id AND e.status = 'approved' AND c.status = 'approved' AND c.window_kind = 'flash'
       AND c.announced_at IS NULL AND c.active_from <= now() AND c.active_until > now()
     RETURNING c.id, c.event_id, c.title, c.active_until`
  );
  for (const c of started) {
    broadcast(c.event_id, "flash", await challengeWithStats(c.id, null));
    await audit({
      actor: SYSTEM_ACTOR, action: "challenge.flash_started", targetType: "challenge", targetId: c.id, eventId: c.event_id,
      details: { title: c.title, until: c.active_until },
    });
  }
}

export function startFlashScheduler() {
  const tick = () => announceFlashQuests().catch((e) => console.error("flash quests:", e.message));
  tick();
  return setInterval(tick, CHECK_MS).unref();
}
