import { useEffect, useState } from "react";
import { api } from "../api.js";
import { formatTime } from "../lib/format.js";
import HypeMeter from "./HypeMeter.jsx";

/** Lista de evenimente (doar cele aprobate de admin). */
export default function Home({ user, aiOn, onOpen, onLogout }) {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/api/events").then(setEvents).catch((e) => setError(e.message));
  }, []);

  return (
    <div className="page">
      <header className="topbar">
        <h1 className="brand">Quest<span>Map</span></h1>
        <button className="chip" onClick={onLogout} title="Switch account">
          {user.name} · {user.role} ⎋
        </button>
      </header>
      {aiOn === false && (
        <div className="banner">
          AI is in mock mode. Set <code>ANTHROPIC_API_KEY</code> on the server to turn on real Claude verification.
        </div>
      )}
      <h2 className="section-title">Live &amp; upcoming</h2>
      {error && <div className="error">{error}</div>}
      {!events && !error && <div className="muted">Loading…</div>}
      <div className="event-list">
        {events?.map((ev) => (
          <button key={ev.id} className="event-card" onClick={() => onOpen(ev.id)}>
            <div className="event-emoji">{ev.emoji}</div>
            <div className="event-body">
              <div className="event-kind">{ev.kind}</div>
              <h3>{ev.name}</h3>
              <div className="muted small">{ev.venue} · {formatTime(ev.starts_at)}</div>
              <div className="muted small">{ev.challenge_count} quests on the map</div>
            </div>
            <HypeMeter score={ev.hype?.score} size={64} />
          </button>
        ))}
      </div>
    </div>
  );
}
