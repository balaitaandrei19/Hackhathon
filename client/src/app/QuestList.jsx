import { useState } from "react";
import { SOURCES } from "../constants.js";
import { distanceMeters, formatDistance } from "../lib/format.js";
import { isFlash, windowState } from "../lib/time.js";
import { Empty, stagger } from "../ui/bits.jsx";

import { WindowTag } from "./FlashBanner.jsx";

const FILTERS = ["all", "todo", "official", "sponsor", "ai", "community"];

/** Tab-ul „Quests”: lista provocărilor, cu filtre; cele nerezolvate și apropiate sunt primele. */
export default function QuestList({ ev, now, location, onSelect }) {
  const [filter, setFilter] = useState("all");

  const quests = ev.challenges
    .filter((c) => filter === "all" || c.source === filter || (filter === "todo" && c.my_status !== "approved"))
    .map((c) => ({ ...c, dist: distanceMeters(location, c) }))
    // Întâi flash quests, la final cele care încă nu s-au deschis și cele rezolvate.
    .sort((a, b) => (a.my_status === "approved") - (b.my_status === "approved") || isFlash(b) - isFlash(a)
      || (windowState(a, now) === "soon") - (windowState(b, now) === "soon") || (a.dist ?? 0) - (b.dist ?? 0));
  const subEvents = Object.fromEntries(ev.sub_events.map((s) => [s.id, s]));
  const done = ev.challenges.filter((c) => c.my_status === "approved").length;

  return (
    <div className="scroll-pane">
      <div className="progress-card card flat">
        <div className="row spread">
          <b>Your progress</b>
          <span className="muted small">{done} / {ev.challenges.length} quests</span>
        </div>
        <div className="xp-bar"><i style={{ width: `${ev.challenges.length ? (done * 100) / ev.challenges.length : 0}%` }} /></div>
      </div>
      <div className="filters">
        {FILTERS.map((f) => (
          <button key={f} className={`chip ${filter === f ? "on" : ""}`} onClick={() => setFilter(f)}>
            {f === "all" ? "All" : f === "todo" ? "To do" : SOURCES[f].label}
          </button>
        ))}
      </div>
      {quests.length === 0 && <Empty icon="🎯">No quests here yet.</Empty>}
      <div className="stack stagger" key={filter}>
        {quests.map((q, i) => {
          const src = SOURCES[q.source];
          const isDone = q.my_status === "approved";
          return (
            <button key={q.id} style={{ ...stagger(i), "--c": src.color }} className={`quest-row ${isDone ? "done" : ""} ${isFlash(q) ? "flash" : windowState(q, now) === "soon" ? "soon" : ""}`} onClick={() => onSelect(q.id)}>
              <div className="quest-dot">{isDone ? "✓" : src.icon}</div>
              <div className="quest-body">
                <div className="quest-tags">
                  <span style={{ color: src.color }}>{q.source === "sponsor" ? q.sponsor_name : src.label}</span>
                  {q.sub_event_id && subEvents[q.sub_event_id] && <span>· {subEvents[q.sub_event_id].name}</span>}
                  {!isDone && <WindowTag quest={q} now={now} />}
                  {q.my_status === "pending_review" && <span className="pill pending_review">in review</span>}
                </div>
                <b>{q.title}</b>
                <div className="muted small">
                  {q.completions} completed{q.dist != null && ` · ${formatDistance(q.dist)} away`}{q.reward && (q.rewards_left === 0 ? " · 🎁 all gone" : q.rewards_left != null ? ` · 🎁 ${q.rewards_left} left` : " · 🎁 reward")}
                </div>
              </div>
              <div className="quest-pts">+{q.points}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
