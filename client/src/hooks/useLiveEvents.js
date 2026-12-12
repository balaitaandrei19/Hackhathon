import { useEffect, useRef } from "react";

const LIVE_EVENTS = ["hype", "leaderboard", "challenge", "challenge_removed", "reward_stock", "activity"];

/**
 * Actualizări în timp real de la server (Server-Sent Events) pentru un eveniment.
 * `handlers` = { hype: fn, leaderboard: fn, ... }; poate fi un obiect nou la fiecare randare.
 */
export function useLiveEvents(eventId, handlers) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!eventId) return;
    const source = new EventSource(`/api/events/${eventId}/stream`);
    const listeners = LIVE_EVENTS.map((type) => {
      const listener = (msg) => handlersRef.current[type]?.(JSON.parse(msg.data));
      source.addEventListener(type, listener);
      return [type, listener];
    });
    return () => {
      listeners.forEach(([type, listener]) => source.removeEventListener(type, listener));
      source.close();
    };
  }, [eventId]);
}
