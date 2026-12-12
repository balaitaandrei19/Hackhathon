import { useEffect } from "react";
import { useNow } from "../hooks/useNow.js";
import { formatCountdown, formatWhen, isFlash, windowState } from "../lib/time.js";
import { useToast } from "../ui/Toasts.jsx";

/** Numărătoare inversă până la un moment. */
export function Countdown({ until }) {
  return <span className="countdown">{formatCountdown(Date.parse(until) - useNow())}</span>;
}

/** Eticheta de timp a unei provocări: ⚡ 12:34, „Opens at 21:30” sau „until 23:00”. */
export function WindowTag({ quest, now }) {
  const state = windowState(quest, now);
  if (state === "soon") return <span className="pill soon">🕘 Opens at {formatWhen(quest.active_from)}</span>;
  if (state === "ended") return <span className="pill">Ended</span>;
  if (isFlash(quest)) return <span className="pill flash">⚡ <Countdown until={quest.active_until} /></span>;
  if (quest.active_until) return <span className="pill">until {formatWhen(quest.active_until)}</span>;
  return null;
}

const SEEN_KEY = "qm_flash";
const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY)) || []; } catch { return []; } };

/**
 * Bannerul cu flash quest-ul activ. Prima dată când telefonul o vede (prin SSE, la verificarea periodică
 * sau la deschiderea aplicației) apare și un toast, o singură dată.
 */
export default function FlashBanner({ quests, onOpen }) {
  const toast = useToast();
  const active = quests.filter((q) => isFlash(q) && windowState(q) === "open" && q.my_status !== "approved")
    .sort((a, b) => Date.parse(a.active_until) - Date.parse(b.active_until));
  const ids = active.map((q) => q.id).join();

  useEffect(() => {
    const fresh = active.filter((q) => !seen().includes(q.id));
    if (!fresh.length) return;
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen().slice(-99), ...fresh.map((q) => q.id)]));
    fresh.forEach((q) => toast(`Flash quest: ${q.title} · +${q.points} pts`, { icon: "⚡", kind: "ok", ms: 7000 }));
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!active.length) return null;
  const [q] = active;
  return (
    <button type="button" className="flash-banner" onClick={() => onOpen(q.id)}>
      <span className="flash-ico" aria-hidden="true">⚡</span>
      <span className="grow ellipsis"><b>{q.title}</b>{active.length > 1 && <small> +{active.length - 1} more</small>}</span>
      <span>+{q.points}</span>
      <b><Countdown until={q.active_until} /></b>
    </button>
  );
}
