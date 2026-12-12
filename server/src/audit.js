// Jurnalul de acțiuni (tabela audit_log): cine a făcut ce, când și asupra cărui obiect.
import { run } from "./db.js";
import { aiName } from "./ai.js";

export const AI_ACTOR = { type: "ai" };
export const SYSTEM_ACTOR = { type: "system" };

/**
 * Scrie o intrare în jurnal. Nu aruncă erori: o problemă la jurnalizare
 * nu trebuie să blocheze acțiunea utilizatorului (dar apare în consola serverului).
 *
 * @param {object} p
 * @param {object|null} p.actor   rând din `users`, sau AI_ACTOR / SYSTEM_ACTOR
 * @param {string} p.action       ex. 'challenge.ai_flagged', 'event.approved'
 * @param {string} [p.targetType] 'user' | 'event' | 'challenge' | 'submission'
 * @param {number} [p.targetId]
 * @param {number} [p.eventId]    festivalul de care ține acțiunea (pentru filtrare)
 * @param {object} [p.details]    orice altceva util (motiv, scor AI, notă admin…)
 */
export async function audit({ actor = SYSTEM_ACTOR, action, targetType = null, targetId = null, eventId = null, details = {} }, exec = { run }) {
  const actorType = actor?.type ?? (actor?.role === "admin" ? "admin" : "user");
  const actorName =
    actorType === "ai" ? (details?.mock ? "AI (mock)" : `AI (${aiName || "mock"})`)
    : actorType === "system" ? "system"
    : actor.name;
  try {
    await exec.run(
      `INSERT INTO audit_log (actor_type, actor_id, actor_name, action, target_type, target_id, event_id, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
      actorType, actor?.id ?? null, actorName, action, targetType, targetId, eventId, JSON.stringify(details ?? {})
    );
  } catch (err) {
    console.error(`audit log failed (${action}):`, err.message);
  }
}
