import { useEffect, useState } from "react";
import { serverNow } from "../lib/time.js";

/** Ora serverului, actualizată la `ms` milisecunde. Se folosește în componente mici (numărători inverse). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/**
 * Ora serverului, actualizată doar când trece unul din momentele date (o provocare se deschide, se termină).
 * Așa harta nu se redesenează în fiecare secundă.
 */
export function useBoundary(times) {
  const [now, setNow] = useState(serverNow);
  const next = Math.min(...times.filter(Boolean).map((t) => Date.parse(t)).filter((t) => t > now), Infinity);
  useEffect(() => {
    if (next === Infinity) return;
    // setTimeout nu acceptă peste ~24 de zile; la revenirea din fundal verificăm din nou.
    const id = setTimeout(() => setNow(serverNow()), Math.min(Math.max(next - serverNow(), 0) + 50, 3600_000));
    const onVisible = () => !document.hidden && setNow(serverNow());
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearTimeout(id); document.removeEventListener("visibilitychange", onVisible); };
  }, [next, now]);
  return now;
}
