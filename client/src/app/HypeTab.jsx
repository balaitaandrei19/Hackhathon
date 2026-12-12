import { useEffect, useState } from "react";
import { api } from "../api.js";
import { SENTIMENT } from "../constants.js";
import { formatTime } from "../lib/format.js";
import { Button, ErrorText, stagger } from "../ui/bits.jsx";
import HypeMeter from "../ui/HypeMeter.jsx";
import Sheet from "../ui/Sheet.jsx";
import { useToast } from "../ui/Toasts.jsx";

/**
 * Tab-ul „Hype”: scorul evenimentului și clasamentul live al artiștilor/scenelor,
 * cu rezumatul AI al comentariilor și posibilitatea de a da note.
 */
export default function HypeTab({ ev, hypeFor, onRated }) {
  const [rating, setRating] = useState(null);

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
      <div className="stack stagger">
        {lineup.map((t, i) => (
          <HypeCard key={t.key} style={stagger(i)} eventId={ev.id} target={t} rank={i + 1} mine={ev.my_ratings[t.key]} onRate={() => setRating(t)} />
        ))}
      </div>
      {rating && (
        <RateSheet
          ev={ev}
          target={rating}
          existing={ev.my_ratings[rating.key]}
          onClose={() => setRating(null)}
          onDone={() => { setRating(null); onRated(); }}
        />
      )}
    </div>
  );
}

function HypeCard({ eventId, target, big, rank, mine, onRate, style }) {
  const hype = target.hype;
  const [showComments, setShowComments] = useState(false);
  const avg = hype?.avg_stars;

  return (
    <div className={`hype-card card flat ${big ? "big glow" : ""} ${(hype?.score ?? 0) >= 80 ? "on-fire" : ""}`} style={style}>
      <div className="hype-card-main">
        {rank && <div className={`rank-n r${rank}`}>#{rank}</div>}
        <HypeMeter score={hype?.score} size={big ? 92 : 58} />
        <div className="hype-info">
          <b>{target.name}</b>
          <div className="muted small">{target.meta}</div>
          <div className="small">
            {avg ? (
              <><span className="stars">{"★".repeat(Math.round(avg))}<span className="dim">{"★".repeat(5 - Math.round(avg))}</span></span> {avg.toFixed(1)} · {hype.rating_count} ratings</>
            ) : "No ratings yet"}
            {hype?.sentiment && <span className="sent"> · {SENTIMENT[hype.sentiment]}</span>}
          </div>
        </div>
        <button className={`btn small ${mine ? "ghost" : "primary"}`} onClick={onRate}>
          {mine ? `${mine.stars}★ edit` : "Rate"}
        </button>
      </div>
      {hype?.summary && <div className="ai-summary">✦ {hype.summary}</div>}
      {hype?.themes?.length > 0 && <div className="themes">{hype.themes.map((t) => <span key={t}>{t}</span>)}</div>}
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
    <ul className="comments stagger">
      {list.map((c, i) => (
        <li key={i} style={stagger(i)}>
          <b>{c.user}</b> <span className="stars">{"★".repeat(c.stars)}</span>
          {c.comment && <div>{c.comment}</div>}
        </li>
      ))}
    </ul>
  );
}

function RateSheet({ ev, target, existing, onClose, onDone }) {
  const toast = useToast();
  const [stars, setStars] = useState(existing?.stars || 0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState(existing?.comment || "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function post() {
    setSaving(true);
    try {
      await api.post(`/api/events/${ev.id}/ratings`, { sub_event_id: target.sub_event_id, stars, comment });
      toast("Thanks! Your rating feeds the live hype.", { icon: "🔥", kind: "ok" });
      onDone();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Sheet onClose={onClose} label={`Rate ${target.name}`}>
      <div>
        <div className="eyebrow">Rate</div>
        <h2>{target.name}</h2>
      </div>
      <div className="star-pick" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            className={n <= (hover || stars) ? "on" : ""}
            style={{ "--i": n }}
            onMouseEnter={() => setHover(n)}
            onClick={() => setStars(n)}
            aria-label={`${n} stars`}
          >★</button>
        ))}
      </div>
      <textarea
        className="input"
        rows={3}
        maxLength={280}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="What's the vibe? (feeds the AI hype readout)"
      />
      <ErrorText>{error}</ErrorText>
      <Button className="primary block" disabled={!stars} busy={saving} onClick={post}>Post rating</Button>
    </Sheet>
  );
}
