import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { useAuth, isPartner } from "../auth.jsx";
import { TABS } from "../constants.js";
import { useGeo } from "../hooks/useGeo.js";
import { useLiveEvents } from "../hooks/useLiveEvents.js";
import { getQueryParam, setQueryParam } from "../router.jsx";
import { CountUp, Skeleton } from "../ui/bits.jsx";
import { useToast } from "../ui/Toasts.jsx";
import CreateQuestSheet from "./CreateQuestSheet.jsx";
import EventMap from "./EventMap.jsx";
import HypeTab from "./HypeTab.jsx";
import ProfileTab from "./ProfileTab.jsx";
import QuestList from "./QuestList.jsx";
import QuestSheet from "./QuestSheet.jsx";
import RankTab from "./RankTab.jsx";

const TAB_IDS = TABS.map(([id]) => id);

/** Ecranul unui eveniment: antet, 5 tab-uri, butonul ＋, panourile și actualizările live. */
export default function EventView({ eventId, aiOn, onBack, onView }) {
  const { user } = useAuth();
  const toast = useToast();
  const [ev, setEv] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTabState] = useState(() => (TAB_IDS.includes(getQueryParam("tab")) ? getQueryParam("tab") : "map"));
  const [direction, setDirection] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState(null);       // locul ales pentru o provocare nouă
  const [picking, setPicking] = useState(false);  // aștept o atingere pe hartă
  const [ticker, setTicker] = useState(null);     // ultima activitate live
  const [gain, setGain] = useState(null);         // „+80” care plutește peste puncte
  const prevPoints = useRef(null);
  const geo = useGeo();

  const load = useCallback(
    () => api.get(`/api/events/${eventId}`).then(setEv).catch((e) => setError(e.message)),
    [eventId]
  );
  useEffect(() => { load(); }, [load]);

  function setTab(next) {
    setDirection(TAB_IDS.indexOf(next) >= TAB_IDS.indexOf(tab) ? 1 : -1);
    setTabState(next);
    setQueryParam("tab", next);
  }

  // Punctele cresc → bulă „+N” animată.
  useEffect(() => {
    if (!ev) return;
    if (prevPoints.current != null && ev.my_points > prevPoints.current) {
      setGain({ n: ev.my_points - prevPoints.current, key: Date.now() });
    }
    prevPoints.current = ev.my_points;
  }, [ev?.my_points]); // eslint-disable-line react-hooks/exhaustive-deps

  // Actualizări live: hype, clasament, provocări noi/șterse, ce au rezolvat ceilalți.
  useLiveEvents(eventId, {
    hype: (h) => h && setEv((e) => e && { ...e, hype: [...e.hype.filter((x) => x.target_key !== h.target_key), h] }),
    leaderboard: (lb) => setEv((e) => e && { ...e, leaderboard: lb }),
    challenge: (c) => setEv((e) => e && { ...e, challenges: [c, ...e.challenges.filter((x) => x.id !== c.id)] }),
    challenge_removed: ({ id }) => setEv((e) => e && { ...e, challenges: e.challenges.filter((x) => x.id !== id) }),
    reward_stock: ({ id, rewards_left }) => setEv((e) => e && { ...e, challenges: e.challenges.map((c) => (c.id === id ? { ...c, rewards_left } : c)) }),
    activity: (a) => {
      if (a.user === user.name) return;
      setTicker({ ...a, key: Date.now() });
    },
  });

  if (error) {
    return (
      <div className="page screen">
        <button className="btn ghost small" onClick={onBack}>← Events</button>
        <div className="error">{error}</div>
      </div>
    );
  }
  if (!ev) {
    return (
      <div className="page">
        <Skeleton h={64} r={20} />
        <Skeleton h={420} r={24} />
      </div>
    );
  }

  const hypeFor = (key) => ev.hype.find((h) => h.target_key === key);
  const eventHype = hypeFor(`e:${ev.id}`);
  const selected = selectedId && ev.challenges.find((c) => c.id === selectedId);
  const hasOfficialQuests = ev.challenges.some((c) => c.source !== "community");
  const staff = isPartner(user);
  const tabIndex = TAB_IDS.indexOf(tab);

  function startCreating() {
    if (!staff && !hasOfficialQuests) {
      toast("Community quests unlock once the organizers drop the first official ones.", { icon: "🔒" });
      return;
    }
    setTab("map");
    setPicking(true);
    toast("Tap the map where your quest should live", { icon: "📍" });
  }

  return (
    <div className="event-view">
      <header className="event-header">
        <button className="icon-btn" onClick={onBack} aria-label="Back to events">←</button>
        <div className="event-title">
          <span className="event-emoji-sm">{ev.emoji}</span>
          <div className="grow">
            <h1>{ev.name}</h1>
            <div className="muted small ellipsis">{ev.venue}</div>
          </div>
        </div>
        <div className="header-stats">
          <div className="stat">
            <b><CountUp value={ev.my_points} /></b>
            <small>pts</small>
            {gain && <span key={gain.key} className="gain">+{gain.n}</span>}
          </div>
          <div className="stat hype">
            <b><CountUp value={eventHype?.score} /></b>
            <small>hype</small>
          </div>
        </div>
      </header>

      {ticker && (
        <div key={ticker.key} className="ticker" onAnimationEnd={(e) => e.animationName === "ticker-life" && setTicker(null)}>
          <span className="live-dot" /> <b>{ticker.user}</b> completed “{ticker.challenge}” <span className="ticker-pts">+{ticker.points}</span>
        </div>
      )}

      <main className={`event-main tab-${tab}`}>
        <div key={tab} className={`tab-pane ${direction > 0 ? "from-right" : "from-left"}`}>
          {tab === "map" && (
            <EventMap
              ev={ev}
              location={geo.location}
              selectedId={selectedId}
              onSelect={setSelectedId}
              pickMode={picking}
              draft={draft}
              onPick={(at) => {
                setPicking(false);
                setDraft({ ...at });
              }}
            />
          )}
          {tab === "quests" && <QuestList ev={ev} location={geo.location} onSelect={setSelectedId} />}
          {tab === "hype" && <HypeTab ev={ev} hypeFor={hypeFor} onRated={load} />}
          {tab === "rank" && <RankTab ev={ev} />}
          {tab === "me" && <ProfileTab eventId={ev.id} onView={onView} />}
        </div>

        {tab === "map" && (
          <div className="map-overlay">
            <LocationChip geo={geo} />
            {picking && <button className="chip warn" onClick={() => setPicking(false)}>Cancel placing ✕</button>}
          </div>
        )}
        {(tab === "map" || tab === "quests") && !picking && (
          <button className="fab" onClick={startCreating} aria-label="Create quest">
            <span className="fab-plus">＋</span><span>{staff ? "Quest" : "My quest"}</span>
          </button>
        )}
      </main>

      <nav className="tabbar" style={{ "--tab-i": tabIndex, "--tabs": TABS.length }}>
        <span className="tab-indicator" />
        {TABS.map(([id, icon, label]) => (
          <button key={id} className={tab === id ? "on" : ""} onClick={() => setTab(id)} aria-current={tab === id ? "page" : undefined}>
            <span className="tab-ico">{icon}</span>
            <small>{label}</small>
          </button>
        ))}
      </nav>

      {selected && (
        <QuestSheet
          quest={selected}
          ev={ev}
          geo={geo}
          aiOn={aiOn}
          onClose={() => setSelectedId(null)}
          onDone={(res) => { if (res.status === "approved") load(); }}
          onDeleted={() => { setSelectedId(null); load(); }}
        />
      )}
      {draft && (
        <CreateQuestSheet
          ev={ev}
          at={draft}
          aiOn={aiOn}
          onClose={() => setDraft(null)}
          onCreated={(c) => {
            setDraft(null);
            setSelectedId(c.id);
            toast("Quest is live on the map!", { icon: "🚀", kind: "ok" });
          }}
        />
      )}
    </div>
  );
}

/** Starea locației, în colțul hărții (GPS, locație demo sau „Locating…”). */
function LocationChip({ geo }) {
  if (geo.isDemo) return <button className="chip demo" onClick={() => geo.setDemo(null)}>🛰️ Demo location · reset</button>;
  if (geo.location) return <span className="chip"><i className="gps-dot" /> GPS ±{Math.round(geo.location.accuracy || 0)} m</span>;
  return <span className="chip muted">📡 {geo.error ? "Location off" : "Locating…"}</span>;
}
