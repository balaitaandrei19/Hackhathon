import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { distanceMeters } from "../lib/format.js";

const POLL_MS = 15000;       // cât de des citim pozițiile prietenilor
const RESEND_MS = 60000;     // stai pe loc: retrimitem poziția ca prietenii să vadă că ești tot acolo
const MIN_GAP_MS = 5000;     // te miști: cel mult o trimitere la 5 secunde
const MIN_MOVE_M = 15;       // sub 15 m nu contează ca mișcare

/**
 * Stratul social al hărții: prietenii și colegii de echipă care își arată locația,
 * punctul de întâlnire al echipei, câte invitații în echipă ai și partajarea propriei locații.
 * Datele vin de la GET /api/events/:id/social (cu sesiune), niciodată din fluxul live public.
 */
export function useSocial(eventId, location) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const locationRef = useRef(location);
  locationRef.current = location;
  const lastSent = useRef(null); // { at, lat, lng }

  const reload = useCallback(
    () => api.get(`/api/events/${eventId}/social`).then(setData).catch(() => {}),
    [eventId]
  );

  // Citire periodică, doar cât pagina e vizibilă; imediat la revenirea în aplicație.
  useEffect(() => {
    reload();
    const timer = setInterval(() => document.visibilityState === "visible" && reload(), POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reload]);

  const sharing = !!data?.sharing;

  const send = useCallback(async (loc) => {
    lastSent.current = { at: Date.now(), lat: loc.lat, lng: loc.lng };
    try {
      const res = await api.post(`/api/events/${eventId}/location`, { lat: loc.lat, lng: loc.lng, accuracy: loc.accuracy });
      setData((d) => d && { ...d, located: res.located });
    } catch (err) {
      // Partajarea a fost oprită în alt tab sau a expirat.
      if (err.status === 409) setData((d) => d && { ...d, sharing: false, located: false });
    }
  }, [eventId]);

  // Poziția s-a schimbat: o trimitem dacă te-ai mișcat destul și n-am trimis chiar acum.
  useEffect(() => {
    if (!sharing || !location) return;
    const last = lastSent.current;
    const gap = last ? Date.now() - last.at : Infinity;
    const moved = last ? distanceMeters(last, location) : Infinity;
    if ((moved >= MIN_MOVE_M && gap >= MIN_GAP_MS) || gap >= RESEND_MS) send(location);
  }, [sharing, location, send]);

  // Stai pe loc (GPS-ul nu mai raportează nimic nou): retrimitem din minut în minut.
  useEffect(() => {
    if (!sharing) return;
    const timer = setInterval(() => {
      const loc = locationRef.current;
      if (loc && document.visibilityState === "visible" && Date.now() - (lastSent.current?.at || 0) >= RESEND_MS) send(loc);
    }, RESEND_MS / 4);
    return () => clearInterval(timer);
  }, [sharing, send]);

  const setSharing = useCallback(async (on) => {
    setBusy(true);
    try {
      await api.post(`/api/events/${eventId}/location/sharing`, { on });
      // Prima poziție pleacă imediat: efectul de mai sus vede „nimic trimis încă”.
      lastSent.current = null;
      setData((d) => d && { ...d, sharing: on, located: false });
      await reload();
    } finally {
      setBusy(false);
    }
  }, [eventId, reload]);

  return { data, reload, sharing, setSharing, busy };
}
