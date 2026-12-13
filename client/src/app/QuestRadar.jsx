import { useMemo, useState } from "react";
import { SOURCES } from "../constants.js";
import { distanceMeters, formatDistance } from "../lib/format.js";
import { isFlash, windowState } from "../lib/time.js";
import { WindowTag } from "./FlashBanner.jsx";

/** Peste distanța asta de festival, radarul se centrează pe festival, nu pe tine. */
const NEAR_M = 5000;
const MAX_BLIPS = 16;
// Pozițiile se calculează pe un plan de 340 × 210, apoi devin procente: radarul se întinde cu ecranul.
const W = 340, H = 210, RX = 148, RY = 82, GAP = 38;

/** Așază provocările în jurul centrului (nordul sus) și le depărtează pe cele care s-ar suprapune. */
function layout(quests, center) {
  const max = Math.max(50, ...quests.map((q) => q.away));
  const points = quests.map((q, i) => {
    const dx = (q.lng - center.lng) * Math.cos((center.lat * Math.PI) / 180), dy = q.lat - center.lat;
    const angle = q.away < 5 ? i * 2.4 : Math.atan2(dx, dy); // chiar în centru nu există direcție
    const r = 0.3 + 0.7 * Math.sqrt(q.away / max);           // rădăcina: cele apropiate nu se înghesuie
    return { x: Math.sin(angle) * r * RX, y: -Math.cos(angle) * r * RY };
  });
  for (let pass = 0; pass < 40; pass++) {
    for (let i = 0; i < points.length; i++) {
      for (let j = 0; j < i; j++) {
        const a = points[i], b = points[j];
        const dx = a.x - b.x || 0.1, dy = a.y - b.y || 0.1, d = Math.hypot(dx, dy);
        if (d >= GAP) continue;
        const push = (GAP - d) / 2 / d;
        a.x += dx * push; a.y += dy * push; b.x -= dx * push; b.y -= dy * push;
      }
      const p = points[i], d = Math.hypot(p.x, p.y) || 1;
      if (d < GAP) { p.x *= GAP / d; p.y *= GAP / d; } // centrul rămâne liber
      p.x = Math.max(-RX, Math.min(RX, p.x));
      p.y = Math.max(-RY, Math.min(RY, p.y));
    }
  }
  return points.map((p) => ({ left: `${50 + (p.x * 100) / W}%`, top: `${50 + (p.y * 100) / H}%` }));
}

/**
 * Radarul din tab-ul Quests: provocările din jur, după direcție și distanță.
 * Atingi un punct (sau săgețile) ca să vezi provocarea; cardul de dedesubt o deschide.
 */
export default function QuestRadar({ ev, quests, now, location, onSelect }) {
  const [picked, setPicked] = useState(null);
  const here = location && distanceMeters(location, ev) <= NEAR_M;
  const center = here ? location : ev;

  const shown = useMemo(
    () => quests.map((q) => ({ ...q, away: distanceMeters(center, q) })).sort((a, b) => a.away - b.away).slice(0, MAX_BLIPS),
    [quests, center.lat, center.lng] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const spots = useMemo(() => layout(shown, center), [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shown.length) return null;

  // Implicit: cea mai apropiată provocare pe care o poți face acum.
  const suggested = shown.findIndex((q) => (!q.my_status || q.my_status === "rejected") && windowState(q, now) === "open");
  const found = shown.findIndex((q) => q.id === picked);
  const index = found >= 0 ? found : Math.max(0, suggested);
  const q = shown[index];
  const src = SOURCES[q.source];
  const step = (by) => setPicked(shown[(index + by + shown.length) % shown.length].id);

  return (
    <section className="radar card flat" aria-label="Quests around you">
      <div className="radar-view">
        <div className="radar-floor" aria-hidden="true"><i /><i /><i /><span /></div>
        <span className="radar-me" aria-hidden="true">{here ? <i className="gps-dot" /> : ev.emoji}</span>
        {shown.map((c, i) => (
          <button
            key={c.id}
            type="button"
            className={`blip ${c.id === q.id ? "on" : ""} ${c.my_status === "approved" ? "done" : ""} ${isFlash(c) ? "flash" : ""}`}
            style={{ ...spots[i], "--c": SOURCES[c.source].color }}
            aria-label={`${c.title}, ${formatDistance(c.away)}`}
            aria-pressed={c.id === q.id}
            onClick={() => (c.id === q.id ? onSelect(c.id) : setPicked(c.id))}
          >
            <span>{c.my_status === "approved" ? "✓" : SOURCES[c.source].icon}</span>
          </button>
        ))}
        <small className="radar-from">{here ? "Around you" : "Around the festival"}</small>
      </div>
      <div className="radar-pick">
        <button type="button" className="icon-btn" onClick={() => step(-1)} aria-label="Closer quest">‹</button>
        <button type="button" key={q.id} className="radar-card" style={{ "--c": src.color }} onClick={() => onSelect(q.id)}>
          <span className="grow">
            <b>{q.title}</b>
            <small>{formatDistance(q.away)} {here ? "from you" : "from the festival center"} <WindowTag quest={q} now={now} /></small>
          </span>
          <span className="quest-pts">{q.my_status === "approved" ? "✓" : `+${q.points}`}</span>
        </button>
        <button type="button" className="icon-btn" onClick={() => step(1)} aria-label="Farther quest">›</button>
      </div>
    </section>
  );
}
