import { useEffect, useRef } from "react";

const LIVE_EVENTS = ["hype", "leaderboard", "challenge", "challenge_removed", "reward_stock", "activity", "flash", "lineup"];
const SILENT_MS = 45_000; // serverul trimite „ping” la 20 de secunde
const POLL_MS = 20_000;

/**
 * Actualizări în timp real de la server (Server-Sent Events) pentru un eveniment.
 * `handlers` = { hype: fn, leaderboard: fn, ... }; poate fi un obiect nou la fiecare randare.
 * `handlers.poll` e apelată la 20 de secunde doar cât fluxul live nu livrează nimic
 * (unele proxy-uri, ca tunelul rapid Cloudflare, nu lasă SSE să treacă).
 */
export function useLiveEvents(eventId, handlers) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!eventId) return;
    const source = new EventSource(`/api/events/${eventId}/stream`);
    let lastSign = 0;
    const listeners = ["ping", ...LIVE_EVENTS].map((type) => {
      const listener = (msg) => {
        lastSign = Date.now();
        handlersRef.current[type]?.(JSON.parse(msg.data));
      };
      source.addEventListener(type, listener);
      return [type, listener];
    });
    const poll = setInterval(() => {
      if (!document.hidden && Date.now() - lastSign > SILENT_MS) handlersRef.current.poll?.();
    }, POLL_MS);
    return () => {
      clearInterval(poll);
      listeners.forEach(([type, listener]) => source.removeEventListener(type, listener));
      source.close();
    };
  }, [eventId]);
}
