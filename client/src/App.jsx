import { useEffect, useState } from "react";
import { api, userStore } from "./api.js";
import EventView from "./components/EventView.jsx";
import Home from "./components/Home.jsx";
import Login from "./components/Login.jsx";

/**
 * Rădăcina aplicației: login → lista de evenimente → ecranul unui eveniment.
 * Link-uri directe: `/?as=<nume>&event=<id>&tab=map|quests|hype|rank|me`.
 */
export default function App() {
  const [user, setUser] = useState(userStore.get());
  const [eventId, setEventId] = useState(() => Number(new URLSearchParams(location.search).get("event")) || null);
  const [aiOn, setAiOn] = useState(null);

  // ?as=<nume> intră automat cu acel cont (util pentru demo și teste).
  useEffect(() => {
    const as = new URLSearchParams(location.search).get("as");
    if (as && as !== user?.name) {
      api.post("/api/login", { name: as }).then((u) => {
        userStore.set(u);
        setUser(u);
      });
    }
  }, []);

  useEffect(() => {
    api.get("/api/config").then((c) => setAiOn(c.ai)).catch(() => {});
  }, []);

  // Evenimentul deschis rămâne în URL, ca pagina să poată fi reîncărcată sau trimisă cuiva.
  useEffect(() => {
    const url = new URL(location.href);
    eventId ? url.searchParams.set("event", eventId) : url.searchParams.delete("event");
    history.replaceState(null, "", url);
  }, [eventId]);

  const login = (u) => {
    userStore.set(u);
    setUser(u);
  };

  if (!user) return <Login onLogin={login} />;
  if (eventId) return <EventView eventId={eventId} user={user} aiOn={aiOn} onBack={() => setEventId(null)} />;
  return (
    <Home
      user={user}
      aiOn={aiOn}
      onOpen={setEventId}
      onLogout={() => {
        userStore.clear();
        setUser(null);
      }}
    />
  );
}
