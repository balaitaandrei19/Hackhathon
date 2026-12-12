import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { TABS } from "../constants.js";
import { useGeo } from "../hooks/useGeo.js";
import { useLiveEvents } from "../hooks/useLiveEvents.js";
import CreateQuestSheet from "./CreateQuestSheet.jsx";
import EventMap from "./EventMap.jsx";
import HypeTab from "./HypeTab.jsx";
import ProfileTab from "./ProfileTab.jsx";
import QuestList from "./QuestList.jsx";
import QuestSheet from "./QuestSheet.jsx";
import RankTab from "./RankTab.jsx";

/** Ecranul unui eveniment: antetul, cele 5 tab-uri, butonul ＋ și panourile care se deschid peste. */
export default function EventView({ eventId, user, aiOn, onBack }) {
  const [ev, setEv] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState(() => new URLSearchParams(location.search).get("tab") || "map");
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState(null);       // locul ales pentru o provocare nouă
  const [picking, setPicking] = useState(false);  // aștept o atingere pe hartă
  const [toast, setToast] = useState(null);
  const toastTimer = useRef();
  const geo = useGeo();

  const load = useCallback(() => api.get(`/api/events/${eventId}`).then(setEv).catch((e) => setError(e.message)), [eventId]);
  useEffect(() => {
    load();
  }, [load]);

  function showToast(text) {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }

  // Actualizări live: hype, clasament, provocări noi/șterse, ce au rezolvat ceilalți.
  useLiveEvents(eventId, {
    hype: (h) => h && setEv((e) => e && { ...e, hype: [...e.hype.filter((x) => x.target_key !== h.target_key), h] }),
    leaderboard: (lb) => setEv((e) => e && { ...e, leaderboard: lb }),
    challenge: (c) => setEv((e) => e && { ...e, challenges: [c, ...e.challenges.filter((x) => x.id !== c.id)] }),
    challenge_removed: ({ id }) => setEv((e) => e && { ...e, challenges: e.challenges.filter((x) => x.id !== id) }),
    activity: (a) => a.user !== user.name && showToast(`🎉 ${a.user} completed “${a.challenge}” +${a.points}`),
  });

  if (error) {
    return (
      <div className="page">
        <button className="link" onClick={onBack}>← Events</button>
        <div className="error">{error}</div>
      </div>
    );
  }
  if (!ev) return <div className="page muted">Loading…</div>;

  const hypeFor = (key) => ev.hype.find((h) => h.target_key === key);
  const eventHype = hypeFor(`e:${ev.id}`);
  const selected = selectedId && ev.challenges.find((c) => c.id === selectedId);
  const hasOfficialQuests = ev.challenges.some((c) => c.source !== "community");
  const isStaff = user.role !== "attendee";

  function startCreating() {
    if (!isStaff && !hasOfficialQuests) return showToast("Community quests unlock once the organizers drop the first official ones.");
    setTab("map");
    setPicking(true);
    showToast("Tap the map where your quest should live");
  }

  return (
    <div className="event-view">
      <header className="event-header">
        <button className="icon-btn" onClick={onBack} aria-label="Back">←</button>
        <div className="event-title">
          <span className="event-emoji-sm">{ev.emoji}</span>
          <div>
            <h1>{ev.name}</h1>
            <div className="muted small">{ev.venue}</div>
          </div>
        </div>
        <div className="header-stats">
          <div className="stat"><b>{ev.my_points}</b><small>pts</small></div>
          <div className="stat hype"><b>{eventHype?.score ?? "–"}</b><small>hype</small></div>
        </div>
      </header>

      <main className={`event-main tab-${tab}`}>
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
              setToast(null);
              setDraft({ ...at });
            }}
          />
        )}
        {tab === "quests" && <QuestList ev={ev} location={geo.location} onSelect={(id) => setSelectedId(id)} />}
        {tab === "hype" && <HypeTab ev={ev} user={user} hypeFor={hypeFor} onRated={load} />}
        {tab === "rank" && <RankTab ev={ev} user={user} />}
        {tab === "me" && <ProfileTab user={user} eventId={ev.id} />}
        {tab === "map" && (
          <div className="map-overlay">
            <LocationChip geo={geo} />
            {picking && <button className="chip warn" onClick={() => setPicking(false)}>Cancel placing ✕</button>}
          </div>
        )}
        {(tab === "map" || tab === "quests") && !picking && (
          <button className="fab" onClick={startCreating} aria-label="Create quest">
            ＋<span>{isStaff ? "Quest" : "My quest"}</span>
          </button>
        )}
      </main>

      <nav className="tabbar">
        {TABS.map(([id, icon, label]) => (
          <button key={id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>
            <span>{icon}</span>
            <small>{label}</small>
          </button>
        ))}
      </nav>

      {selected && (
        <QuestSheet
          quest={selected}
          ev={ev}
          user={user}
          geo={geo}
          aiOn={aiOn}
          onClose={() => setSelectedId(null)}
          onDone={(res) => {
            if (res.status === "approved") load();
          }}
          onDeleted={() => {
            setSelectedId(null);
            load();
          }}
        />
      )}
      {draft && (
        <CreateQuestSheet
          ev={ev}
          user={user}
          at={draft}
          aiOn={aiOn}
          onClose={() => setDraft(null)}
          onCreated={(c) => {
            setDraft(null);
            setSelectedId(c.id);
            showToast("Quest is live on the map!");
          }}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

/** Starea locației, în colțul hărții (GPS, locație demo sau „Locating…”). */
function LocationChip({ geo }) {
  if (geo.isDemo) {
    return <button className="chip demo" onClick={() => geo.setDemo(null)}>🛰️ Demo location · reset</button>;
  }
  if (geo.location) return <span className="chip">📡 GPS ±{Math.round(geo.location.accuracy || 0)} m</span>;
  return <span className="chip muted">📡 {geo.error ? "Location off" : "Locating…"}</span>;
}
