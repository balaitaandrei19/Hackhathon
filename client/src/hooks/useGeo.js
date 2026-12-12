import { useEffect, useState } from "react";

/**
 * Locația telefonului (GPS), urmărită continuu.
 * `setDemo` permite „teleportarea” la o provocare când testezi fără să fii la fața locului.
 */
export function useGeo() {
  const [gps, setGps] = useState(null);
  const [demo, setDemo] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!navigator.geolocation) return setError("Geolocation not supported");
    const id = navigator.geolocation.watchPosition(
      (pos) => setGps({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      (err) => setError(err.message),
      { enableHighAccuracy: true, maximumAge: 10000 }
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  return { location: demo || gps, isDemo: !!demo, setDemo, error };
}
