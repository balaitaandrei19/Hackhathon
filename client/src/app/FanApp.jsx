import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useReminders } from "../hooks/useReminders.js";
import { getQueryParam, Link, setQueryParam } from "../router.jsx";
import { LogoPin } from "../ui/bits.jsx";
import { SOCIAL_MESSAGES } from "../ui/SocialButtons.jsx";
import { useToast } from "../ui/Toasts.jsx";
import AccountPage from "./AccountPage.jsx";
import AuthScreen from "./AuthScreen.jsx";
import EventView from "./EventView.jsx";
import FriendsPage from "./FriendsPage.jsx";
import Home from "./Home.jsx";
import { ProfileContext } from "./profile-link.jsx";
import ProfilePage from "./ProfilePage.jsx";

/** Aplicația pentru fani: login → lista de evenimente → ecranul unui eveniment. */
export default function FanApp() {
  const { user, logout } = useAuth();
  const [eventId, setEventId] = useState(() => Number(getQueryParam("event")) || null);
  const [view, setView] = useState(() => getQueryParam("view")); // "account" | "friends", peste ecranul curent
  // Profilurile deschise, unul peste altul (prieten → prieten comun → …), cu poziția la care te întorci.
  const [profiles, setProfiles] = useState(() => (Number(getQueryParam("user")) ? [{ id: Number(getQueryParam("user")), scroll: 0 }] : []));
  const profileId = profiles.at(-1)?.id ?? null;
  const [aiOn, setAiOn] = useState(null);
  const [providers, setProviders] = useState([]);
  const toast = useToast();
  useReminders(user && user.role !== "admin" ? user.id : null);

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

  useEffect(() => { setQueryParam("user", profileId); }, [profileId]);
  const openProfile = useCallback((id) => {
    const scroll = window.scrollY;
    setProfiles((list) => (list.at(-1)?.id === id ? list : [...list, { id, scroll }]));
    window.scrollTo({ top: 0 });
  }, []);
  const closeProfile = () => {
    const { scroll } = profiles.at(-1);
    setProfiles((list) => list.slice(0, -1));
    requestAnimationFrame(() => window.scrollTo({ top: scroll }));
  };

  // După „Sign out” pornim de la pagina principală (următorul cont nu intră în evenimentul celui dinainte).
  useEffect(() => {
    if (!user) { setEventId(null); setView(null); setProfiles([]); }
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

  return (
    <ProfileContext.Provider value={openProfile}>
      {profileId && (
        <ProfilePage
          key={profileId}
          userId={profileId}
          onBack={closeProfile}
          onEdit={() => { setProfiles([]); setView("account"); }}
          onOpenEvent={(id) => { setProfiles([]); setView(null); setEventId(id); }}
        />
      )}
      {/* Lista de prieteni rămâne sub profil, ca la întoarcere să găsești căutarea așa cum ai lăsat-o. */}
      {view === "friends" && <div hidden={!!profileId}><FriendsPage active={!profileId} onBack={() => setView(null)} /></div>}
      {!profileId && view !== "friends" && screen()}
    </ProfileContext.Provider>
  );

  function screen() {
    if (view === "account") return <AccountPage providers={providers} onBack={() => setView(null)} onViewProfile={() => openProfile(user.id)} />;
    if (eventId) return <EventView key={eventId} eventId={eventId} aiOn={aiOn} onBack={() => setEventId(null)} onView={setView} />;
    return <Home aiOn={aiOn} onOpen={setEventId} onView={setView} />;
  }
}
