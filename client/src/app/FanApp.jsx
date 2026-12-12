import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { getQueryParam, Link, setQueryParam } from "../router.jsx";
import { LogoPin } from "../ui/bits.jsx";
import AuthScreen from "./AuthScreen.jsx";
import EventView from "./EventView.jsx";
import Home from "./Home.jsx";

/** Aplicația pentru fani: login → lista de evenimente → ecranul unui eveniment. */
export default function FanApp() {
  const { user, logout } = useAuth();
  const [eventId, setEventId] = useState(() => Number(getQueryParam("event")) || null);
  const [aiOn, setAiOn] = useState(null);

  useEffect(() => {
    api.get("/api/config").then((c) => setAiOn(c.ai)).catch(() => {});
  }, []);

  // După „Sign out” pornim de la pagina principală (următorul cont nu intră în evenimentul celui dinainte).
  useEffect(() => {
    if (!user) setEventId(null);
  }, [user]);

  // Evenimentul deschis rămâne în URL: reîncărcarea paginii te duce înapoi exact acolo.
  useEffect(() => {
    setQueryParam("event", eventId);
    if (!eventId) setQueryParam("tab", null);
  }, [eventId]);

  if (!user) return <AuthScreen />;

  if (user.role === "admin") {
    return (
      <div className="auth-page screen">
        <div className="auth-card card glow center stack">
          <LogoPin emoji="🛡️" />
          <h1>You're signed in as admin</h1>
          <p className="muted">The admin account runs the console, not the fan app.</p>
          <Link to="/admin" className="btn primary block">Open the admin console</Link>
          <button className="btn ghost block" onClick={logout}>Sign out</button>
        </div>
      </div>
    );
  }

  if (eventId) return <EventView key={eventId} eventId={eventId} aiOn={aiOn} onBack={() => setEventId(null)} />;
  return <Home aiOn={aiOn} onOpen={setEventId} />;
}
