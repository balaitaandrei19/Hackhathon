import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { isPartner, useAuth } from "../auth.jsx";
import { levelOf, levelProgress, POINTS_PER_LEVEL } from "../constants.js";
import { formatTime } from "../lib/format.js";
import { Link } from "../router.jsx";
import { CountUp, Empty, Skeleton, stagger } from "../ui/bits.jsx";
import HypeMeter from "../ui/HypeMeter.jsx";

/** Pagina principală: salutul, nivelul tău și evenimentele (doar cele aprobate de admin). */
export default function Home({ aiOn, onOpen, onView }) {
  const { user, logout } = useAuth();
  const [events, setEvents] = useState(null);
  const [me, setMe] = useState(null);
  const [error, setError] = useState("");
  const [requests, setRequests] = useState(0); // cereri de prietenie primite
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    api.get("/api/events").then(setEvents).catch((e) => setError(e.message));
    api.get("/api/me").then(setMe).catch(() => {});
    api.get("/api/friends").then((f) => setRequests(f.incoming.length)).catch(() => {});
  }, []);

  const points = me?.points ?? 0;
  const done = me?.completed.filter((s) => s.status === "approved").length ?? 0;

  return (
    <div className="page screen">
      <header className="topbar">
        <div className="brand">Quest<span className="grad-text">Map</span></div>
        <div className="menu-wrap">
          <button className="avatar-btn" onClick={() => setMenu((m) => !m)} aria-label="Account menu" aria-expanded={menu}>
            {user.avatar_url ? <img src={user.avatar_url} alt="" /> : user.name[0].toUpperCase()}
            {requests > 0 && <span className="badge">{requests}</span>}
          </button>
          {menu && (
            <>
              <div className="menu-backdrop" onClick={() => setMenu(false)} />
              <div className="menu pop">
                <div className="menu-head">
                  <b>{user.name}</b>
                  <span className={`pill ${user.role}`}>{user.role}</span>
                </div>
                <button className="menu-item" onClick={() => onView("account")}>👤 My account</button>
                <button className="menu-item" onClick={() => onView("friends")}>👥 Friends{requests > 0 && <span className="badge">{requests}</span>}</button>
                {isPartner(user) && <Link to="/partners" className="menu-item">🎪 Partner portal</Link>}
                <button className="menu-item danger" onClick={logout}>⎋ Sign out</button>
              </div>
            </>
          )}
        </div>
      </header>

      <section className="hero card glow">
        <div className="hero-top">
          <div>
            <div className="eyebrow">Welcome back</div>
            <h1 className="hero-title">Hey {user.name} <span className="wave">👋</span></h1>
          </div>
          <div className="level-badge" title="Your level">
            <small>LVL</small>
            <b><CountUp value={levelOf(points)} duration={600} /></b>
          </div>
        </div>
        <div className="hero-stats">
          <div><b><CountUp value={points} /></b><small>points</small></div>
          <div><b><CountUp value={done} /></b><small>quests done</small></div>
          <div><b><CountUp value={me?.rewards.length ?? 0} /></b><small>rewards</small></div>
        </div>
        <div className="xp">
          <div className="xp-bar"><i style={{ width: `${levelProgress(points)}%` }} /></div>
          <small className="muted">{POINTS_PER_LEVEL - (points % POINTS_PER_LEVEL)} pts to level {levelOf(points) + 1}</small>
        </div>
      </section>

      {isPartner(user) && (
        <Link to="/partners" className="notice partner-notice">
          🎪 You're signed in as a <b>{user.role}</b>. Manage festivals and see your stats in the <b>partner portal →</b>
        </Link>
      )}
      {aiOn === false && (
        <div className="notice warn small">
          AI is in mock mode. Set <code>ANTHROPIC_API_KEY</code> on the server to turn on real Claude verification.
        </div>
      )}

      <div className="row spread">
        <h2 className="section-title">Live &amp; upcoming</h2>
        {events && <span className="pill">{events.length} events</span>}
      </div>
      {error && <div className="error">{error}</div>}
      {!events && !error && (
        <div className="stack">
          <Skeleton h={118} r={24} /><Skeleton h={118} r={24} />
        </div>
      )}
      {events?.length === 0 && <Empty icon="🎪">No events yet. Check back soon!</Empty>}
      <div className="event-list stagger">
        {events?.map((ev, i) => <EventCard key={ev.id} ev={ev} style={stagger(i)} onOpen={() => onOpen(ev.id)} />)}
      </div>
    </div>
  );
}

/** Statusul în timp al evenimentului: LIVE, „în 2z 4h” sau „încheiat”. */
function timing(ev) {
  const now = Date.now();
  const start = ev.starts_at ? Date.parse(ev.starts_at) : null;
  const end = ev.ends_at ? Date.parse(ev.ends_at) : null;
  if (start && now < start) {
    const h = Math.round((start - now) / 3600_000);
    return { kind: "soon", text: h >= 48 ? `in ${Math.round(h / 24)} days` : h >= 1 ? `in ${h} h` : "starting soon" };
  }
  if (end && now > end) return { kind: "ended", text: "ended" };
  return { kind: "live", text: "LIVE" };
}

function EventCard({ ev, onOpen, style }) {
  const ref = useRef(null);
  const t = timing(ev);

  // Înclinare 3D ușoară după poziția mouse-ului / degetului.
  const onMove = (e) => {
    const r = ref.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    ref.current.style.setProperty("--rx", `${(-y * 6).toFixed(2)}deg`);
    ref.current.style.setProperty("--ry", `${(x * 8).toFixed(2)}deg`);
    ref.current.style.setProperty("--mx", `${((x + 0.5) * 100).toFixed(1)}%`);
  };
  const reset = () => {
    ref.current.style.setProperty("--rx", "0deg");
    ref.current.style.setProperty("--ry", "0deg");
  };

  return (
    <button ref={ref} className={`event-card ${t.kind}`} style={style} onClick={onOpen} onPointerMove={onMove} onPointerLeave={reset}>
      <div className="event-emoji">{ev.emoji}</div>
      <div className="event-body">
        <div className="row event-meta">
          <span className="event-kind">{ev.kind}</span>
          {t.kind === "live" ? <span className="pill live"><i className="live-dot" /> LIVE</span> : <span className="pill">{t.text}</span>}
        </div>
        <h3>{ev.name}</h3>
        <div className="muted small">📍 {ev.venue || "Venue TBA"}{ev.starts_at ? ` · ${formatTime(ev.starts_at)}` : ""}</div>
        <div className="small event-quests"><b>{ev.challenge_count}</b> quests on the map →</div>
      </div>
      <HypeMeter score={ev.hype?.score} size={66} />
    </button>
  );
}
