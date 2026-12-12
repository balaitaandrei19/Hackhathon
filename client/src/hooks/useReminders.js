import { useEffect, useRef } from "react";
import { api } from "../api.js";
import { formatClock, serverNow, syncClock } from "../lib/time.js";
import { useToast } from "../ui/Toasts.jsx";

const REFRESH_MS = 60_000;
const SEEN_KEY = "qm_reminded";

/** Apelată după ce se schimbă stelele, ca un set care începe curând să fie anunțat imediat. */
export const refreshReminders = () => window.dispatchEvent(new Event("qm:reminders"));

const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY)) || []; } catch { return []; } };
const markSeen = (key) => localStorage.setItem(SEEN_KEY, JSON.stringify([...seen().slice(-99), key]));

/**
 * Arată un toast cu 10 minute înainte de un set salvat, oriunde ești în aplicație.
 * Ce se anunță și când decide serverul (server/src/reminders.js); aici e doar livrarea, deci PWA-ul
 * va putea trimite aceleași anunțuri ca notificări push. `key` ține fiecare anunț la o singură apariție.
 */
export function useReminders(userId) {
  const toast = useToast();
  const timers = useRef(new Map());

  useEffect(() => {
    if (!userId) return;
    const pending = timers.current;

    const show = (r) => {
      pending.delete(r.key);
      if (seen().includes(r.key)) return; // deja anunțat, poate în alt tab
      const minutes = Math.round((Date.parse(r.starts_at) - serverNow()) / 60_000);
      if (minutes < 0) return;
      markSeen(r.key);
      const when = minutes < 1 ? "is starting now" : `starts in ${minutes} min`;
      toast(`${r.set_name} ${when}${r.place ? ` · ${r.place}` : ""} (${formatClock(r.starts_at)})`, { icon: "⭐", kind: "ok", ms: 9000 });
    };

    const refresh = async () => {
      const { server_now, reminders } = await api.get("/api/me/reminders").catch(() => ({}));
      if (!reminders) return;
      syncClock(server_now);
      // Refacem programările: un set scos din listă sau mutat nu mai trebuie anunțat la ora veche.
      pending.forEach(clearTimeout);
      pending.clear();
      for (const r of reminders) {
        if (!seen().includes(r.key)) pending.set(r.key, setTimeout(() => show(r), Math.max(0, Date.parse(r.notify_at) - serverNow())));
      }
    };

    refresh();
    const id = setInterval(() => !document.hidden && refresh(), REFRESH_MS);
    const onVisible = () => !document.hidden && refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("qm:reminders", refresh);
    return () => {
      clearInterval(id);
      pending.forEach(clearTimeout);
      pending.clear();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("qm:reminders", refresh);
    };
  }, [userId, toast]);
}
