import { useEffect, useState } from "react";
import { api } from "../api.js";
import { CountUp, Skeleton, stagger } from "../ui/bits.jsx";
import { ACTOR_ICON, ago, logText } from "./logText.js";

const STATS = [
  ["fans", "👤", "Fans"],
  ["partners", "🎪", "Partners"],
  ["festivals", "🗺️", "Live festivals"],
  ["quests", "🎯", "Live quests"],
  ["photos", "📸", "Verified photos"],
  ["online", "🟢", "Online now"],
];

/** Prima pagină a consolei: cifre animate, ce așteaptă decizie și activitatea recentă (live). */
export default function Overview({ counts, go }) {
  const [stats, setStats] = useState(null);
  const [recent, setRecent] = useState(null);

  useEffect(() => {
    const load = () => {
      api.get("/api/admin/stats").then(setStats).catch(() => {});
      api.get("/api/admin/log?limit=8").then(setRecent).catch(() => {});
    };
    load();
    const id = setInterval(() => !document.hidden && load(), 10000);
    return () => clearInterval(id);
  }, []);

  const todo = counts
    ? [
        ["partners", "👤", "partner account requests"],
        ["events", "🎪", "festival requests"],
        ["maps", "🧊", "3D map proposals"],
        ["challenges", "🎯", "quests flagged by AI"],
        ["submissions", "📸", "photos flagged by AI"],
      ].filter(([k]) => counts[k] > 0)
    : [];

  return (
    <div className="console-view screen">
      <div className="console-head">
        <div>
          <div className="eyebrow">Overview</div>
          <h1 className="console-title">Everything at a glance</h1>
        </div>
      </div>

      <div className="stat-grid six stagger">
        {STATS.map(([key, icon, label], i) => (
          <div key={key} className="stat-card card" style={stagger(i)}>
            <span className="stat-ico">{icon}</span>
            <b>{stats ? <CountUp value={stats[key]} /> : "…"}</b>
            <small>{label}</small>
          </div>
        ))}
      </div>

      <div className="two-col">
        <section className="card stack">
          <div className="row spread">
            <h2 className="section-title">Needs your decision</h2>
            <button className="btn tiny" onClick={() => go("queue")}>Open queue →</button>
          </div>
          {!counts && <Skeleton h={90} />}
          {counts && todo.length === 0 && <div className="all-clear"><span>✨</span><div><b>All clear</b><div className="muted small">Nothing is waiting. The AI handles the rest.</div></div></div>}
          <div className="stack tight stagger">
            {todo.map(([k, icon, label], i) => (
              <button key={k} className="todo-row" style={stagger(i)} onClick={() => go("queue")}>
                <span className="todo-ico">{icon}</span>
                <span className="grow"><b>{counts[k]}</b> {label}</span>
                <span className="muted">→</span>
              </button>
            ))}
          </div>
        </section>

        <section className="card stack">
          <div className="row spread">
            <h2 className="section-title"><span className="live-dot" /> Live activity</h2>
            <button className="btn tiny" onClick={() => go("log")}>Full log →</button>
          </div>
          {!recent && <Skeleton h={160} />}
          <div className="mini-log">
            {recent?.map((l) => (
              <div key={l.id} className="mini-log-row">
                <span className="mini-log-ico">{ACTOR_ICON[l.actor_type]}</span>
                <span className="grow"><b>{l.actor_name}</b> {logText(l)}</span>
                <span className="tiny muted">{ago(l.at)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
