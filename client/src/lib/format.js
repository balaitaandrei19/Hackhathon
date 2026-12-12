/** Distanța în metri dintre două puncte {lat, lng} (formula haversine). */
export function distanceMeters(a, b) {
  if (!a || !b) return null;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 12742e3 * Math.asin(Math.sqrt(h)); // 12742 km = diametrul Pământului
}

/** „85 m” sau „1.2 km”. */
export const formatDistance = (m) => (m == null ? "" : m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);

/** „Sat 21:00” în formatul local al browserului. */
export const formatTime = (iso) =>
  iso ? new Date(iso).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" }) : "";
