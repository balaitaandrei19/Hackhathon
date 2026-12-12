// Ore, numărători inverse și ferestrele de timp ale provocărilor. Totul se afișează în ora telefonului.

// Diferența dintre ceasul serverului și al telefonului: un telefon dat greșit nu strică numărătoarea inversă.
let offset = 0;
export const syncClock = (serverIso) => { if (serverIso) offset = Date.parse(serverIso) - Date.now(); };
export const serverNow = () => Date.now() + offset;

const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

/** „21:30” */
export const formatClock = (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
/** „21:30” azi, „Sat 21:30” în altă zi. */
export const formatWhen = (iso) =>
  sameDay(iso, serverNow()) ? formatClock(iso) : `${new Date(iso).toLocaleDateString([], { weekday: "short" })} ${formatClock(iso)}`;

/** „14:05” sau „1:02:33”. */
export function formatCountdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const two = (n) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** „soon” (încă închisă), „open” sau „ended”. Serverul verifică oricum la trimiterea pozei. */
export function windowState(q, now = serverNow()) {
  if (q.active_from && now < Date.parse(q.active_from)) return "soon";
  if (q.active_until && now >= Date.parse(q.active_until)) return "ended";
  return "open";
}
export const isFlash = (q) => q.window_kind === "flash";
/** Ce apare pe hartă și în listă: fără cele terminate. */
export const isListed = (q, now) => {
  const state = windowState(q, now);
  return state !== "ended" && !(isFlash(q) && state === "soon");
};

/** Ziua de festival: un set de la 01:30 ține de seara dinainte (ziua începe la 06:00). */
export const festivalDay = (iso) => new Date(Date.parse(iso) - 6 * 3600_000).toDateString();

// ---- <input type="datetime-local"> lucrează în ora telefonului, serverul cu momente exacte ----
export const toInput = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
export const fromInput = (value) => (value ? new Date(value).toISOString() : null);
