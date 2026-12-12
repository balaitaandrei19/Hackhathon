// Ferestrele de timp ale provocărilor: validare la creare și verificare la trimiterea pozei.
// Interfața doar ascunde provocările închise; regula e impusă aici (assertOpen).
import { httpError } from "./errors.js";

/** Ora României, pentru textele scrise de server. Telefonul le afișează în ora lui, din active_from/active_until. */
export const EVENT_TZ = process.env.EVENT_TZ || "Europe/Bucharest";

export const FLASH_MINUTES = { min: 5, max: 120, default: 15 };
const MINUTE = 60_000;

const part = (date, options) => new Intl.DateTimeFormat("en-GB", { timeZone: EVENT_TZ, ...options }).format(new Date(date));
const clock = (date) => part(date, { hour: "2-digit", minute: "2-digit" });
const day = (date) => part(date, { year: "numeric", month: "2-digit", day: "2-digit" });
/** „21:30”, sau „Sat 21:30” dacă nu e azi. */
export const clockOrDay = (date, now = Date.now()) => (day(date) === day(now) ? clock(date) : `${part(date, { weekday: "short" })} ${clock(date)}`);

/** Un moment trimis de client: ISO cu fus orar (ex. „…Z”). Gol → null. */
export function parseTime(value, label = "time") {
  if (value == null || value === "") return null;
  const text = String(value);
  const ms = Date.parse(text);
  if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(text) || !Number.isFinite(ms)) throw httpError(400, `Invalid ${label}`);
  return new Date(ms);
}

/**
 * Fereastra unei provocări noi, din ce trimite formularul: { kind, from, until, minutes }.
 * `set` = sub-evenimentul legat (rând din baza de date) sau null.
 */
export function parseWindow(w, set, now = new Date()) {
  const kind = w?.kind ?? "none";
  if (kind === "none") return { kind, from: null, until: null };

  if (kind === "set") {
    if (!set) throw httpError(400, "Pick the set this quest belongs to");
    if (!set.starts_at || !set.ends_at) throw httpError(400, `${set.name} has no start and end time yet`);
    if (new Date(set.ends_at) <= now) throw httpError(400, `${set.name} has already finished`);
    return { kind, from: new Date(set.starts_at), until: new Date(set.ends_at) };
  }

  if (kind === "custom") {
    const from = parseTime(w.from, "start time"), until = parseTime(w.until, "end time");
    if (!from && !until) throw httpError(400, "Pick a start or an end time");
    if (from && until && until <= from) throw httpError(400, "The quest has to end after it starts");
    if (until && until <= now) throw httpError(400, "The end time is in the past");
    return { kind, from, until };
  }

  if (kind === "flash") {
    const minutes = w.minutes == null || w.minutes === "" ? FLASH_MINUTES.default : Number(w.minutes);
    if (!Number.isInteger(minutes) || minutes < FLASH_MINUTES.min || minutes > FLASH_MINUTES.max) {
      throw httpError(400, `A flash quest lasts ${FLASH_MINUTES.min} to ${FLASH_MINUTES.max} minutes`);
    }
    const planned = parseTime(w.from, "start time");
    if (planned && planned - now > 30 * 24 * 60 * MINUTE) throw httpError(400, "Schedule a flash quest at most 30 days ahead");
    const from = planned && planned > now ? planned : now; // o oră deja trecută înseamnă „acum”
    return { kind, from, until: new Date(from.getTime() + minutes * MINUTE) };
  }
  throw httpError(400, "Unknown time window");
}

/** Aruncă 409 dacă poza a ajuns la server în afara ferestrei provocării. */
export function assertOpen(challenge, at = new Date()) {
  const times = { active_from: challenge.active_from, active_until: challenge.active_until };
  if (challenge.active_from && at < new Date(challenge.active_from)) {
    throw httpError(409, `This quest opens at ${clockOrDay(challenge.active_from, at)}`, { code: "quest_not_open", ...times });
  }
  if (challenge.active_until && at >= new Date(challenge.active_until)) {
    throw httpError(409, "This quest has ended", { code: "quest_ended", ...times });
  }
}

/** Ce văd fanii: fără provocările terminate și fără flash quests programate (sunt o surpriză). */
export const LISTED = `(c.active_until IS NULL OR c.active_until > now()) AND (c.window_kind <> 'flash' OR c.active_from <= now())`;
