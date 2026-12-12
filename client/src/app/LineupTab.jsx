import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { SOURCES } from "../constants.js";
import { useBoundary } from "../hooks/useNow.js";
import { refreshReminders } from "../hooks/useReminders.js";
import { festivalDay, formatClock } from "../lib/time.js";
import Avatar from "../ui/Avatar.jsx";
import { Empty, Segmented, Skeleton } from "../ui/bits.jsx";
import { useToast } from "../ui/Toasts.jsx";
import { ProfileLink } from "./profile-link.jsx";

const dayLabel = (day) => new Date(day).toLocaleDateString([], { weekday: "short", day: "numeric" });
/** Un set fără oră de sfârșit e considerat de o oră. */
const endOf = (s) => (s.ends_at ? Date.parse(s.ends_at) : Date.parse(s.starts_at) + 3600_000);

/**
 * „My lineup”: programul festivalului pe zile și scene, cu „Now playing” și „Up next”.
 * Steaua salvează un set (primești un reminder cu 10 minute înainte); colegii de echipă văd ce ai salvat.
 * `version` crește când organizatorul schimbă programul.
 */
export default function LineupTab({ ev, version, onQuest }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [day, setDay] = useState(null);
  const [mine, setMine] = useState(false);

  const load = useCallback(
    () => api.get(`/api/events/${ev.id}/lineup`).then(setData).catch((e) => toast(e.message, { icon: "⚠️", kind: "err" })),
    [ev.id, toast]
  );
  useEffect(() => { load(); }, [load, version]);
  const now = useBoundary((data?.sets ?? []).flatMap((s) => [s.starts_at, new Date(endOf(s)).toISOString()]));

  if (!data) return <div className="scroll-pane"><Skeleton h={120} /><Skeleton h={90} /><Skeleton h={90} /></div>;
  const { sets } = data;
  if (!sets.length) return <div className="scroll-pane"><Empty icon="📅">The schedule isn't out yet. Check back soon.</Empty></div>;

  const playing = sets.filter((s) => Date.parse(s.starts_at) <= now && now < endOf(s));
  const next = sets.filter((s) => Date.parse(s.starts_at) > now).slice(0, 2);
  const days = [...new Set(sets.map((s) => festivalDay(s.starts_at)))];
  const today = festivalDay(new Date(now).toISOString());
  const current = days.includes(day) ? day : days.includes(today) ? today : days[0];
  const shown = sets.filter((s) => festivalDay(s.starts_at) === current && (!mine || s.saved));
  const stages = [...new Set(shown.map((s) => s.location_name || "Other"))];

  async function toggle(s) {
    const saved = !s.saved;
    const mark = (value) => setData((d) => ({ ...d, sets: d.sets.map((x) => (x.id === s.id ? { ...x, saved: value } : x)) }));
    mark(saved); // imediat; dacă serverul refuză, revenim
    try {
      await (saved ? api.put : api.del)(`/api/events/${ev.id}/lineup/${s.id}`);
      if (saved) toast(`${s.name} saved. We'll remind you 10 minutes before.`, { icon: "⭐", kind: "ok" });
      refreshReminders();
    } catch (err) {
      mark(!saved);
      toast(err.message, { icon: "⚠️", kind: "err" });
    }
  }
  const card = (s) => (
    <SetCard key={s.id} set={s} now={now} quests={ev.challenges.filter((q) => q.sub_event_id === s.id)} onToggle={() => toggle(s)} onQuest={onQuest} />
  );

  return (
    <div className="scroll-pane">
      {data.demo && <div className="muted small center">Demo lineup: artists and times are for demonstration only.</div>}

      {playing.length > 0 && (
        <section className="stack tight">
          <h3 className="section-title"><span className="live-dot" /> Now playing</h3>
          {playing.map(card)}
        </section>
      )}
      {next.length > 0 && (
        <section className="stack tight">
          <h3 className="section-title">Up next</h3>
          {next.map(card)}
        </section>
      )}

      <h3 className="section-title">Full schedule</h3>
      {days.length > 1 && <Segmented label="Day" value={current} onChange={setDay} options={days.map((d) => ({ value: d, label: d === today ? `Today, ${dayLabel(d)}` : dayLabel(d) }))} />}
      <div className="filters">
        <button className={`chip ${mine ? "" : "on"}`} onClick={() => setMine(false)}>All sets</button>
        <button className={`chip ${mine ? "on" : ""}`} onClick={() => setMine(true)}>⭐ My lineup</button>
      </div>
      {stages.length === 0 && <Empty icon="⭐">Nothing saved for this day. Tap the star on a set you don't want to miss.</Empty>}
      {stages.map((stage) => (
        <section key={stage} className="stack tight">
          <div className="eyebrow">{stage}</div>
          {shown.filter((s) => (s.location_name || "Other") === stage).map(card)}
        </section>
      ))}
    </div>
  );
}

function SetCard({ set: s, now, quests, onToggle, onQuest }) {
  const start = Date.parse(s.starts_at), end = endOf(s);
  const live = start <= now && now < end;
  const minutes = Math.ceil((start - now) / 60_000);
  return (
    <div className={`set-card ${live ? "live" : ""} ${now >= end ? "past" : ""}`}>
      <div className="set-time"><b>{formatClock(s.starts_at)}</b>{s.ends_at && <small>{formatClock(s.ends_at)}</small>}</div>
      <div className="grow set-body">
        <b className="set-name">{s.name}</b>
        <div className="muted small">
          {s.location_name}
          {live && <> · <span className="ok">until {formatClock(new Date(end).toISOString())}</span></>}
          {minutes > 0 && minutes <= 60 && ` · in ${minutes} min`}
        </div>
        {s.crew.length > 0 && (
          <div className="set-crew">
            {s.crew.map((m) => <ProfileLink key={m.id} user={m}><Avatar user={m} className="xs" /></ProfileLink>)}
            <small className="muted">{s.crew.length === 1 ? `${s.crew[0].name} is going` : `${s.crew.length} from your crew are going`}</small>
          </div>
        )}
        {quests.length > 0 && (
          <div className="set-quests">
            {quests.map((q) => (
              <button key={q.id} type="button" className="tag" style={{ borderColor: SOURCES[q.source].color, color: SOURCES[q.source].color }} onClick={() => onQuest(q.id)}>
                {q.my_status === "approved" ? "✓" : "🎯"} {q.title} +{q.points}
              </button>
            ))}
          </div>
        )}
      </div>
      <button type="button" className={`star-btn ${s.saved ? "on" : ""}`} aria-pressed={s.saved} aria-label={s.saved ? `Remove ${s.name} from my lineup` : `Save ${s.name} to my lineup`} onClick={onToggle}>
        {s.saved ? "★" : "☆"}
      </button>
    </div>
  );
}
