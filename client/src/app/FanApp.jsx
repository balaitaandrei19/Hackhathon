import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { getQueryParam, Link, setQueryParam } from "../router.jsx";
import { LogoPin } from "../ui/bits.jsx";
import { SOCIAL_MESSAGES } from "../ui/SocialButtons.jsx";
import { useToast } from "../ui/Toasts.jsx";
import AccountPage from "./AccountPage.jsx";
import AuthScreen from "./AuthScreen.jsx";
import EventView from "./EventView.jsx";
import FriendsPage from "./FriendsPage.jsx";
import Home from "./Home.jsx";

/** Aplicația pentru fani: login → lista de evenimente → ecranul unui eveniment. */
export default function FanApp() {
  const { user, logout } = useAuth();
  const [eventId, setEventId] = useState(() => Number(getQueryParam("event")) || null);
  const [view, setView] = useState(() => getQueryParam("view")); // "account" | "friends", peste ecranul curent
  const [aiOn, setAiOn] = useState(null);
  const [providers, setProviders] = useState([]);
  const toast = useToast();

  useEffect(() => {
    api.get("/api/config").then((c) => { setAiOn(c.ai); setProviders(c.social); }).catch(() => {});
  }, []);

  // Întoarcerea de la Facebook / Instagram.
  useEffect(() => {
    const result = SOCIAL_MESSAGES[getQueryParam("social")];
    setQueryParam("social", null);
    if (result) toast(result[0], { icon: result[1] === "ok" ? "✓" : "⚠️", kind: result[1] });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setQueryParam("view", view);
    window.scrollTo({ top: 0 });
  }, [view]);

  // După „Sign out” pornim de la pagina principală (următorul cont nu intră în evenimentul celui dinainte).
  useEffect(() => {
    if (!user) { setEventId(null); setView(null); }
  }, [user]);

  // Evenimentul deschis rămâne în URL: reîncărcarea paginii te duce înapoi exact acolo.
  useEffect(() => {
    setQueryParam("event", eventId);
    if (!eventId) setQueryParam("tab", null);
  }, [eventId]);

  if (!user) return <AuthScreen providers={providers} />;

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

  if (view === "account") return <AccountPage providers={providers} onBack={() => setView(null)} />;
  if (view === "friends") return <FriendsPage onBack={() => setView(null)} />;
  if (eventId) return <EventView key={eventId} eventId={eventId} aiOn={aiOn} onBack={() => setEventId(null)} onView={setView} />;
  return <Home aiOn={aiOn} onOpen={setEventId} onView={setView} />;
}
