import { useEffect, useRef } from "react";
import { formatClock } from "../lib/time.js";

const PX_PER_MIN = 1.7;
const HOUR = 3600_000;

/** Seturile unei scene care se suprapun merg pe rânduri diferite. */
function rows(sets, endOf) {
  const ends = [];
  return sets.map((s) => {
    const start = Date.parse(s.starts_at);
    let row = ends.findIndex((end) => end <= start);
    if (row < 0) row = ends.length;
    ends[row] = endOf(s);
    return { set: s, row };
  });
}

/**
 * Programul unei zile ca linie a timpului: scenele pe rânduri, orele pe orizontală, linia roz = acum.
 * Atingi un set ca să-i vezi detaliile; `dim` estompează seturile nesalvate.
 */
export default function LineupTimeline({ sets, now, endOf, selectedId, onSelect, dim, clashing }) {
  const scroller = useRef(null);
  const first = Math.floor(Math.min(...sets.map((s) => Date.parse(s.starts_at))) / HOUR) * HOUR;
  const last = Math.ceil(Math.max(...sets.map(endOf)) / HOUR) * HOUR;
  const x = (ms) => ((ms - first) / 60_000) * PX_PER_MIN;
  const hours = Array.from({ length: (last - first) / HOUR + 1 }, (_, i) => first + i * HOUR);
  const stages = [...new Set(sets.map((s) => s.location_name || "Other"))];
  const isNow = now >= first && now <= last;

  // La deschidere și la schimbarea zilei: derulăm la ora curentă, altfel la primul set propriu-zis
  // (zonele deschise toată ziua, ca street food, încep mult înaintea concertelor).
  useEffect(() => {
    if (!scroller.current) return;
    const opener = sets.find((s) => endOf(s) - Date.parse(s.starts_at) < 4 * HOUR) ?? sets[0];
    scroller.current.scrollLeft = isNow ? x(now) - scroller.current.clientWidth / 3 : x(Date.parse(opener.starts_at)) - 24;
  }, [first]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="tl" ref={scroller} tabIndex={0} role="group" aria-label="Timeline, scroll sideways">
      <div className="tl-canvas" style={{ width: x(last) + 60, "--hour": `${60 * PX_PER_MIN}px` }}>
        <div className="tl-hours" aria-hidden="true">
          {hours.map((h) => <small key={h} style={{ left: x(h) }}>{formatClock(h)}</small>)}
        </div>
        {stages.map((stage) => {
          const placed = rows(sets.filter((s) => (s.location_name || "Other") === stage), endOf);
          return (
            <div key={stage} className="tl-stage">
              <span className="tl-name">{stage}</span>
              <div className="tl-lane" style={{ "--rows": Math.max(...placed.map((p) => p.row)) + 1 }}>
                {placed.map(({ set: s, row }) => {
                  const start = Date.parse(s.starts_at), end = endOf(s);
                  const state = now >= end ? "past" : now >= start ? "live" : "";
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className={`tl-set ${state} ${s.saved ? "saved" : dim ? "dim" : ""} ${s.id === selectedId ? "on" : ""}`}
                      style={{ left: x(start), width: Math.max(44, x(end) - x(start) - 4), "--row": row }}
                      aria-pressed={s.id === selectedId}
                      aria-label={`${s.name}, ${stage}, ${formatClock(s.starts_at)}${s.saved ? ", saved" : ""}`}
                      onClick={() => onSelect(s.id)}
                    >
                      <span>{s.saved && "★ "}{clashing(s) && "⚠️ "}{s.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
        {isNow && <div className="tl-now" style={{ transform: `translateX(${x(now)}px)` }} aria-hidden="true" />}
      </div>
    </div>
  );
}
