import { useState } from "react";
import { SOURCES } from "../constants.js";
import { distanceMeters, formatDistance } from "../lib/format.js";

const FILTERS = ["all", "todo", "official", "sponsor", "ai", "community"];

/** Tab-ul „Quests”: lista provocărilor, cu filtre; cele nerezolvate și apropiate sunt primele. */
export default function QuestList({ ev, location, onSelect }) {
  const [filter, setFilter] = useState("all");

  const quests = ev.challenges
    .filter((c) => filter === "all" || c.source === filter || (filter === "todo" && c.my_status !== "approved"))
    .map((c) => ({ ...c, dist: distanceMeters(location, c) }))
    .sort((a, b) => (a.my_status === "approved") - (b.my_status === "approved") || (a.dist ?? 0) - (b.dist ?? 0));
  const subEvents = Object.fromEntries(ev.sub_events.map((s) => [s.id, s]));

  return (
    <div className="scroll-pane">
      <div className="filters">
        {FILTERS.map((f) => (
          <button key={f} className={`chip ${filter === f ? "on" : ""}`} onClick={() => setFilter(f)}>
            {f === "all" ? "All" : f === "todo" ? "To do" : SOURCES[f].label}
          </button>
        ))}
      </div>
      {quests.length === 0 && <div className="empty">No quests here yet.</div>}
      {quests.map((q) => {
        const src = SOURCES[q.source];
        const done = q.my_status === "approved";
        return (
          <button key={q.id} className={`quest-row ${done ? "done" : ""}`} onClick={() => onSelect(q.id)}>
            <div className="quest-dot" style={{ background: src.color }}>{done ? "✓" : src.icon}</div>
            <div className="quest-body">
              <div className="quest-tags">
                <span style={{ color: src.color }}>{q.source === "sponsor" ? q.sponsor_name : src.label}</span>
                {q.sub_event_id && subEvents[q.sub_event_id] && <span>· {subEvents[q.sub_event_id].name}</span>}
              </div>
              <b>{q.title}</b>
              <div className="muted small">
                {q.completions} completed{q.dist != null && ` · ${formatDistance(q.dist)} away`}{q.reward && " · 🎁 reward"}
              </div>
            </div>
            <div className="quest-pts">+{q.points}</div>
          </button>
        );
      })}
    </div>
  );
}
