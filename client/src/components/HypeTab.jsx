import { useEffect, useState } from "react";
import { api } from "../api.js";
import { SENTIMENT } from "../constants.js";
import { formatTime } from "../lib/format.js";
import HypeMeter from "./HypeMeter.jsx";
import Sheet from "./Sheet.jsx";

/**
 * Tab-ul „Hype”: scorul evenimentului și clasamentul live al artiștilor/scenelor,
 * cu rezumatul AI al comentariilor și posibilitatea de a da note.
 */
export default function HypeTab({ ev, hypeFor, onRated }) {
  const [rating, setRating] = useState(null); // ținta evaluată acum (deschide RateSheet)

  const [main, ...lineup] = [
    { key: `e:${ev.id}`, sub_event_id: null, name: ev.name, meta: "Whole event" },
    ...ev.sub_events.map((s) => ({
      key: `s:${s.id}`,
      sub_event_id: s.id,
      name: s.name,
      meta: `${s.location_name || s.kind} · ${formatTime(s.starts_at)}`,
    })),
  ].map((t) => ({ ...t, hype: hypeFor(t.key) }));
  lineup.sort((a, b) => (b.hype?.score ?? -1) - (a.hype?.score ?? -1));

  return (
    <div className="scroll-pane">
      <HypeCard eventId={ev.id} target={main} big mine={ev.my_ratings[main.key]} onRate={() => setRating(main)} />
      <h3 className="section-title">Live lineup hype</h3>
      {lineup.map((t, i) => (
        <HypeCard key={t.key} eventId={ev.id} target={t} rank={i + 1} mine={ev.my_ratings[t.key]} onRate={() => setRating(t)} />
      ))}
      {rating && (
        <RateSheet
          ev={ev}
          target={rating}
          existing={ev.my_ratings[rating.key]}
          onClose={() => setRating(null)}
          onDone={() => {
            setRating(null);
            onRated();
          }}
        />
      )}
    </div>
  );
}

function HypeCard({ eventId, target, big, rank, mine, onRate }) {
  const hype = target.hype;
  const [showComments, setShowComments] = useState(false);
  const stars = hype?.avg_stars
    ? `${"★".repeat(Math.round(hype.avg_stars))}${"☆".repeat(5 - Math.round(hype.avg_stars))} ${hype.avg_stars.toFixed(1)} · ${hype.rating_count} ratings`
    : "No ratings yet";

  return (
    <div className={`hype-card ${big ? "big" : ""}`}>
      <div className="hype-card-main">
        {rank && <div className="rank-n">#{rank}</div>}
        <HypeMeter score={hype?.score} size={big ? 88 : 56} />
        <div className="hype-info">
          <b>{target.name}</b>
          <div className="muted small">{target.meta}</div>
          <div className="small">
            {stars}
            {hype?.sentiment && <span className="sent"> · {SENTIMENT[hype.sentiment]}</span>}
          </div>
        </div>
        <button className={`btn small ${mine ? "ghost" : "primary"}`} onClick={onRate}>
          {mine ? `${mine.stars}★ edit` : "Rate"}
        </button>
      </div>
      {hype?.summary && <div className="ai-summary">✦ {hype.summary}</div>}
      {hype?.themes?.length > 0 && (
        <div className="themes">{hype.themes.map((t) => <span key={t}>{t}</span>)}</div>
      )}
      <button className="link small" onClick={() => setShowComments(!showComments)}>
        {showComments ? "Hide" : "Read"} fan comments
      </button>
      {showComments && <Comments eventId={eventId} sub={target.sub_event_id} />}
    </div>
  );
}

function Comments({ eventId, sub }) {
  const [list, setList] = useState(null);

  useEffect(() => {
    api.get(`/api/events/${eventId}/ratings${sub ? `?sub=${sub}` : ""}`).then(setList).catch(() => setList([]));
  }, [eventId, sub]);

  if (!list) return <div className="muted small">Loading…</div>;
  if (!list.length) return <div className="muted small">No comments yet. Be the first!</div>;
  return (
    <ul className="comments">
      {list.map((c, i) => (
        <li key={i}>
          <b>{c.user}</b> <span className="stars">{"★".repeat(c.stars)}</span>
          {c.comment && <div>{c.comment}</div>}
        </li>
      ))}
    </ul>
  );
}

function RateSheet({ ev, target, existing, onClose, onDone }) {
  const [stars, setStars] = useState(existing?.stars || 0);
  const [comment, setComment] = useState(existing?.comment || "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function post() {
    setSaving(true);
    try {
      await api.post(`/api/events/${ev.id}/ratings`, { sub_event_id: target.sub_event_id, stars, comment });
      onDone();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Sheet onClose={onClose}>
      <h2>Rate {target.name}</h2>
      <div className="star-pick">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} className={n <= stars ? "on" : ""} onClick={() => setStars(n)} aria-label={`${n} stars`}>★</button>
        ))}
      </div>
      <textarea
        rows={3}
        maxLength={280}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="What's the vibe? (feeds the AI hype readout)"
      />
      {error && <div className="error">{error}</div>}
      <button className="btn primary" disabled={!stars || saving} onClick={post}>
        {saving ? "Saving…" : "Post rating"}
      </button>
    </Sheet>
  );
}
