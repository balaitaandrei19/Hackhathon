// CE trebuie anunțat, CUI și CÂND. Nu trimite nimic: cine livrează alege singur cum.
//   - acum: aplicația deschisă cere GET /api/me/reminders și arată un toast la `notify_at`;
//   - mai târziu (PWA): un worker poate apela dueReminders({ from, until }) pentru toți fanii și trimite push.
// `key` identifică anunțul: se schimbă doar dacă setul își schimbă ora, deci cine livrează poate evita dublurile.
import { all } from "./db.js";

export const REMIND_BEFORE_MIN = 10;

/**
 * Anunțurile al căror moment cade în intervalul [from, until), pentru seturi care încă n-au început.
 * @param {{ userId?: number|null, from: Date, until: Date, now?: Date }} p  fără userId = toți fanii
 */
export function dueReminders({ userId = null, from, until, now = new Date() }) {
  return all(
    `SELECT 'set:' || s.id || ':' || EXTRACT(EPOCH FROM s.starts_at)::bigint AS key, 'set_starting' AS type,
            v.user_id, s.starts_at - make_interval(mins => $1::int) AS notify_at,
            e.id AS event_id, e.name AS event_name, s.id AS set_id, s.name AS set_name, s.location_name AS place, s.starts_at
     FROM saved_sets v
     JOIN sub_events s ON s.id = v.sub_event_id JOIN events e ON e.id = s.event_id AND e.status = 'approved'
     JOIN users u ON u.id = v.user_id AND u.status = 'active'
     WHERE ($2::int IS NULL OR v.user_id = $2) AND s.starts_at > $5
       AND s.starts_at - make_interval(mins => $1::int) >= $3 AND s.starts_at - make_interval(mins => $1::int) < $4
     ORDER BY notify_at, s.id`,
    REMIND_BEFORE_MIN, userId, from, until, now
  );
}
