import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { useAuth, isPartner } from "../auth.jsx";
import { TABS } from "../constants.js";
import { useBoundary } from "../hooks/useNow.js";
import { useGeo } from "../hooks/useGeo.js";
import { useLiveEvents } from "../hooks/useLiveEvents.js";
import { useSocial } from "../hooks/useSocial.js";
import { distanceMeters } from "../lib/format.js";
import { formatWhen, isListed, syncClock, windowState } from "../lib/time.js";
import { supports3D } from "../map3d/catalog.js";
import { getQueryParam, setQueryParam } from "../router.jsx";
import { CountUp, Skeleton } from "../ui/bits.jsx";
import { useToast } from "../ui/Toasts.jsx";
import CreateQuestSheet from "./CreateQuestSheet.jsx";
import EventMap from "./EventMap.jsx";
import FlashBanner from "./FlashBanner.jsx";
import HypeTab from "./HypeTab.jsx";
import LineupTab from "./LineupTab.jsx";
import MeetSheet from "./MeetSheet.jsx";
import ProfileTab from "./ProfileTab.jsx";
import QuestList from "./QuestList.jsx";
import QuestSheet from "./QuestSheet.jsx";
import RankTab from "./RankTab.jsx";

// Harta 3D (MapLibre + three.js) se descarcă doar la festivalurile care o au.
const Map3D = lazy(() => import("../map3d/Map3D.jsx"));

const TAB_IDS = TABS.map(([id]) => id);
/** Ca pe server: departe de festival, prietenii nu-ți văd poziția. */
const FESTIVAL_RADIUS_M = 5000;

/** Ecranul unui eveniment: antet, 6 tab-uri, bannerul flash, butonul ＋, panourile și actualizările live. */
export default function EventView({ eventId, aiOn, onBack, onView }) {
  const { user } = useAuth();
  const toast = useToast();
  const [ev, setEv] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTabState] = useState(() => (TAB_IDS.includes(getQueryParam("tab")) ? getQueryParam("tab") : "map"));
  const [direction, setDirection] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState(null);       // locul ales pentru o provocare nouă
  const [picking, setPicking] = useState(null);   // aștept o atingere pe hartă: "quest" | "meet"
  const [meetDraft, setMeetDraft] = useState(null); // locul ales pentru punctul de întâlnire
  const [ticker, setTicker] = useState(null);     // ultima activitate live
  const [gain, setGain] = useState(null);         // „+80” care plutește peste puncte
  // 2D sau 3D: alegerea se ține minte pe dispozitiv. Contează doar dacă festivalul are hartă 3D.
  const [mode3d, setMode3d] = useState(() => localStorage.getItem("qm_map") !== "2d" && supports3D());
  const [lineupVersion, setLineupVersion] = useState(0); // crește când organizatorul schimbă programul
  const prevPoints = useRef(null);
  const geo = useGeo();
  const social = useSocial(eventId, geo.location);

  const load = useCallback(
    () => api.get(`/api/events/${eventId}`).then((e) => { syncClock(e.server_now); setEv(e); }).catch((e) => setError(e.message)),
    [eventId]
  );
  useEffect(() => { load(); }, [load]);

  // Redesenăm doar când o provocare se deschide sau se termină, nu în fiecare secundă.
  const now = useBoundary((ev?.challenges ?? []).flatMap((c) => [c.active_from, c.active_until]));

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
    // Aceeași provocare, acum activă; toast-ul și bannerul apar din FlashBanner.
    flash: (c) => setEv((e) => e && { ...e, challenges: [c, ...e.challenges.filter((x) => x.id !== c.id)] }),
    lineup: () => { setLineupVersion((v) => v + 1); load(); },
    poll: load,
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
  const listed = { ...ev, challenges: ev.challenges.filter((c) => isListed(c, now)) }; // fără cele terminate
  const hasOfficialQuests = ev.challenges.some((c) => c.source !== "community");
  const staff = isPartner(user);
  const tabIndex = TAB_IDS.indexOf(tab);

  function startCreating() {
    if (!staff && !hasOfficialQuests) {
      toast("Community quests unlock once the organizers drop the first official ones.", { icon: "🔒" });
      return;
    }
    setTab("map");
    setPicking("quest");
    toast("Tap the map where your quest should live", { icon: "📍" });
  }

  function setMapMode(on) {
    if (on && !supports3D()) return toast("This device can't show the 3D map.", { icon: "🧊", kind: "err" });
    localStorage.setItem("qm_map", on ? "3d" : "2d");
    setMode3d(on);
  }
  const in3D = ev?.has_map3d && mode3d;
  const ActiveMap = in3D ? Map3D : EventMap;

  /** Din tab-ul Rank → Crews: alegi pe hartă unde se întâlnește echipa. */
  function startMeetPick() {
    setTab("map");
    setPicking("meet");
    toast("Tap the map where your crew should meet", { icon: "🚩" });
  }

  async function toggleSharing() {
    const on = !social.sharing;
    try {
      await social.setSharing(on);
      toast(
        on ? "Friends and your crew can now see you on this map, only while you're at the festival." : "You're hidden from the map.",
        { icon: on ? "👥" : "🙈", kind: on ? "ok" : "", ms: on ? 5000 : 3000 }
      );
    } catch (err) {
      toast(err.message, { icon: "⚠️", kind: "err" });
    }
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

      <FlashBanner quests={listed.challenges} onOpen={setSelectedId} />

      {ticker && (
        <div key={ticker.key} className="ticker" onAnimationEnd={(e) => e.animationName === "ticker-life" && setTicker(null)}>
          <span className="live-dot" /> <b>{ticker.user}</b> completed “{ticker.challenge}” <span className="ticker-pts">+{ticker.points}</span>
        </div>
      )}

      <main className={`event-main tab-${tab}`}>
        <div key={tab} className={`tab-pane ${direction > 0 ? "from-right" : "from-left"}`}>
          {tab === "map" && (
            <Suspense fallback={<Skeleton h="100%" r={0} />}>
            <ActiveMap
              ev={listed}
              now={now}
              location={geo.location}
              selectedId={selectedId}
              onSelect={setSelectedId}
              pickMode={!!picking}
              draft={draft}
              social={social.data}
              meetDraft={social.data?.crew ? meetDraft : null}
              onPick={(at) => {
                if (picking === "meet") setMeetDraft({ ...at, label: social.data?.crew?.meet?.label });
                else setDraft({ ...at });
                setPicking(null);
              }}
              {...(in3D && { onFail: () => { setMode3d(false); toast("Couldn't load the 3D map, showing the 2D one.", { icon: "🗺️" }); } })}
            />
            </Suspense>
          )}
          {tab === "quests" && <QuestList ev={listed} now={now} location={geo.location} onSelect={setSelectedId} />}
          {tab === "lineup" && <LineupTab ev={listed} version={lineupVersion} onQuest={setSelectedId} />}
          {tab === "hype" && <HypeTab ev={ev} hypeFor={hypeFor} onRated={load} />}
          {tab === "rank" && (
            <RankTab ev={ev} invites={social.data?.invites || 0} onView={onView} onPickMeet={startMeetPick} onCrewChange={social.reload} />
          )}
          {tab === "me" && <ProfileTab eventId={ev.id} onView={onView} />}
        </div>

        {tab === "map" && (
          <div className="map-overlay">
            {ev.has_map3d && (
              <div className="mode-switch" role="group" aria-label="Map type">
                <button className={in3D ? "" : "on"} aria-pressed={!in3D} onClick={() => setMapMode(false)}>2D</button>
                <button className={in3D ? "on" : ""} aria-pressed={!!in3D} onClick={() => setMapMode(true)}>3D</button>
              </div>
            )}
            <LocationChip geo={geo} />
            {social.data && (
              <ShareChip
                sharing={social.sharing}
                busy={social.busy}
                away={!!geo.location && distanceMeters(geo.location, ev) > FESTIVAL_RADIUS_M}
                friendsHere={social.data.people.length}
                onToggle={toggleSharing}
              />
            )}
            {picking && (
              <button className="chip warn" onClick={() => setPicking(null)}>
                {picking === "meet" ? "Cancel meet point ✕" : "Cancel placing ✕"}
              </button>
            )}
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
            {id === "rank" && social.data?.invites > 0 && <i className="tab-dot" aria-label="Crew invite" />}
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
      {meetDraft && social.data?.crew && (
        <MeetSheet
          ev={ev}
          crew={social.data.crew}
          at={meetDraft}
          onClose={() => setMeetDraft(null)}
          onSaved={() => {
            setMeetDraft(null);
            social.reload();
            toast("Flag dropped. Your crew can see it on the map.", { icon: "🚩", kind: "ok" });
          }}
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
            load();
            if (c.window_kind === "flash" && windowState(c) === "soon") {
              toast(`Flash quest scheduled for ${formatWhen(c.active_from)}. Fans get an alert when it starts.`, { icon: "⚡", kind: "ok", ms: 6000 });
              return;
            }
            setSelectedId(c.id);
            toast(c.active_from && windowState(c) === "soon" ? `Quest published. It opens at ${formatWhen(c.active_from)}.` : "Quest is live on the map!", { icon: "🚀", kind: "ok" });
          }}
        />
      )}
    </div>
  );
}

/** Partajarea locației cu prietenii: pornită / oprită, câți prieteni se văd pe hartă. */
function ShareChip({ sharing, busy, away, friendsHere, onToggle }) {
  const count = friendsHere > 0 ? ` · ${friendsHere} on map` : "";
  if (!sharing) {
    return <button className="chip" disabled={busy} onClick={onToggle}>👥 Share location{count}</button>;
  }
  return (
    <button className={`chip ${away ? "warn" : "on"}`} disabled={busy} onClick={onToggle} title="Stop sharing your location">
      {away ? "🙈 Hidden: away from festival" : `📡 Sharing${count}`} · stop
    </button>
  );
}

/** Starea locației, în colțul hărții (GPS, locație demo sau „Locating…”). */
function LocationChip({ geo }) {
  if (geo.isDemo) return <button className="chip demo" onClick={() => geo.setDemo(null)}>🛰️ Demo location · reset</button>;
  if (geo.location) return <span className="chip"><i className="gps-dot" /> GPS ±{Math.round(geo.location.accuracy || 0)} m</span>;
  return <span className="chip muted">📡 {geo.error ? "Location off" : "Locating…"}</span>;
}
