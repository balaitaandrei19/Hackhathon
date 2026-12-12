import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { formatTime } from "../lib/format.js";
import { Empty, Skeleton, stagger } from "../ui/bits.jsx";
import { MiniMap } from "../ui/MapPicker.jsx";
import Sheet from "../ui/Sheet.jsx";
import { useToast } from "../ui/Toasts.jsx";
import { ago } from "./logText.js";

const ScenePreview = lazy(() => import("../map3d/Map3D.jsx").then((m) => ({ default: m.ScenePreview })));

/** Coada de aprobări: conturi de partener, festivaluri, provocări și poze semnalate de AI. */
export default function Queue({ onChange }) {
  const [q, setQ] = useState(null);
  const load = useCallback(() => api.get("/api/admin/queue").then(setQ).catch(() => {}), []);
  useEffect(() => {
    load();
    const id = setInterval(() => !document.hidden && !document.activeElement?.matches("input, textarea") && load(), 15000);
    return () => clearInterval(id);
  }, [load]);

  const done = () => { load(); onChange(); };

  return (
    <div className="console-view screen">
      <div className="console-head">
        <div>
          <div className="eyebrow">Review queue</div>
          <h1 className="console-title">Waiting for a human</h1>
          <p className="muted small">Everything the AI approved is already live. Only borderline cases land here.</p>
        </div>
        <button className="btn small" onClick={load}>↻ Refresh</button>
      </div>

      {!q && <div className="cards"><Skeleton h={200} /><Skeleton h={200} /></div>}
      {q && (
        <>
          <Section title="👤 Partner account requests" items={q.partners} render={(p) => <PartnerItem p={p} onDone={done} />} />
          <Section title="🎪 Festival requests" items={q.events} render={(e) => <EventItem e={e} onDone={done} />} />
          <Section title="🧊 3D maps proposed by organizers" items={q.maps} render={(m) => <MapItem m={m} onDone={done} />} />
          <Section title="🎯 Quests flagged by the AI" items={q.challenges} render={(c) => <ChallengeItem c={c} onDone={done} />} />
          <Section title="📸 Photos the AI wasn't sure about" items={q.submissions} render={(s) => <SubmissionItem s={s} onDone={done} />} />
        </>
      )}
    </div>
  );
}

function Section({ title, items, render }) {
  return (
    <section className="stack">
      <div className="row"><h2 className="section-title">{title}</h2>{items.length > 0 && <span className="badge">{items.length}</span>}</div>
      {items.length === 0 ? <Empty icon="✨">Nothing waiting here</Empty> : (
        <div className="cards stagger">{items.map((it, i) => <div key={it.id} style={stagger(i)}>{render(it)}</div>)}</div>
      )}
    </section>
  );
}

/** Butoanele de decizie + nota; cardul „pleacă” animat după decizie. */
function Decide({ url, negative = "reject", negLabel = "Reject", onDone, children, approveLabel = "Approve" }) {
  const toast = useToast();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(null);
  const [leaving, setLeaving] = useState(null);

  async function decide(decision) {
    setBusy(decision);
    try {
      await api.post(url, { decision, note });
      setLeaving(decision === "approve" ? "approved" : "rejected");
      toast(decision === "approve" ? "Approved" : decision === "remove" ? "Removed" : "Rejected", {
        icon: decision === "approve" ? "✅" : "🗑", kind: decision === "approve" ? "ok" : "",
      });
      setTimeout(onDone, 450);
    } catch (err) {
      toast(err.message, { icon: "⚠️", kind: "err" });
      setBusy(null);
    }
  }

  return (
    <div className={`card q-item ${leaving ? `leaving ${leaving}` : ""}`}>
      {children}
      <div className="decide">
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional, saved in the log)" maxLength={300} />
        <div className="row">
          <button className="btn small ok grow" disabled={!!busy} onClick={() => decide("approve")}>{busy === "approve" ? "…" : `✓ ${approveLabel}`}</button>
          <button className="btn small danger grow" disabled={!!busy} onClick={() => decide(negative)}>{busy === negative ? "…" : `✕ ${negLabel}`}</button>
        </div>
      </div>
    </div>
  );
}

function AiBox({ m }) {
  if (!m) return null;
  return (
    <div className="ai-verdict">
      <div className="row wrap"><span className="pill ai">🤖 {m.category || m.decision || "flagged"}</span>{m.mock && <span className="pill system">mock</span>}</div>
      <div>{m.reason || m.error}</div>
    </div>
  );
}

const PartnerItem = ({ p, onDone }) => (
  <Decide url={`/api/admin/partners/${p.id}`} onDone={onDone}>
    <div className="row spread">
      <h3>{p.name}</h3>
      <span className={`pill ${p.role}`}>{p.role}</span>
    </div>
    <div className="kv"><span>Organization</span><b>{p.org_name}</b></div>
    <div className="kv"><span>Contact</span><b>{p.contact || "—"}</b></div>
    {p.request_note && <div className="quote">“{p.request_note}”</div>}
    <div className="tiny muted">Requested {ago(p.created_at)}</div>
  </Decide>
);

const EventItem = ({ e, onDone }) => (
  <Decide url={`/api/admin/events/${e.id}`} onDone={onDone}>
    <div className="row spread">
      <h3>{e.emoji} {e.name}</h3>
      <span className="pill">{e.kind}</span>
    </div>
    <div className="muted small">📍 {e.venue || "no venue"} · 🗓 {e.starts_at ? formatTime(e.starts_at) : "no dates"}</div>
    {e.description && <div className="small">{e.description}</div>}
    <MiniMap lat={e.lat} lng={e.lng} emoji={e.emoji} />
    <div className="tiny muted">by <b>{e.organizer_name || "?"}</b>{e.organizer_org ? ` (${e.organizer_org})` : ""} · {ago(e.created_at)}</div>
  </Decide>
);

function MapItem({ m, onDone }) {
  const [open, setOpen] = useState(false);
  const names = m.scene.objects.map((o) => o.label).filter(Boolean);
  return (
    <Decide url={`/api/admin/maps/${m.id}`} onDone={onDone}>
      <h3>{m.emoji} {m.event_name}</h3>
      <div className="muted small">{m.scene.objects.length} objects · by <b>{m.user_name || "?"}</b> · {ago(m.created_at)}</div>
      {m.replaces && <div className="small">Replaces the 3D map that's live now.</div>}
      {names.length > 0 && <div className="quote small">{names.slice(0, 8).join(", ")}{names.length > 8 ? "…" : ""}</div>}
      <button className="btn small cyan" onClick={() => setOpen(true)}>🧊 Preview in 3D</button>
      {open && (
        <Sheet onClose={() => setOpen(false)} label={`3D map of ${m.event_name}`}>
          <h2>{m.emoji} {m.event_name}</h2>
          <Suspense fallback={<Skeleton h={320} />}><ScenePreview center={m} scene={m.scene} /></Suspense>
        </Sheet>
      )}
    </Decide>
  );
}

const ChallengeItem = ({ c, onDone }) => (
  <Decide url={`/api/admin/challenges/${c.id}`} negative="remove" negLabel="Remove" onDone={onDone}>
    <h3>{c.title}</h3>
    <div className="muted small">🎪 {c.event_name} · by {c.creator_name || "?"} · +{c.points} pts · {ago(c.created_at)}</div>
    <div className="small">{c.description}</div>
    <div className="quote"><span className="muted">Photo proof:</span> {c.proof}</div>
    <AiBox m={c.moderation} />
  </Decide>
);

function SubmissionItem({ s, onDone }) {
  const v = s.ai_verdict || {};
  return (
    <Decide url={`/api/admin/submissions/${s.id}`} onDone={onDone}>
      <a href={s.image_path} target="_blank" rel="noreferrer" className="q-photo"><img src={s.image_path} alt="Submitted" loading="lazy" /></a>
      <h3>{s.challenge_title}</h3>
      <div className="muted small">👤 {s.user_name} · 🎪 {s.event_name} · {ago(s.created_at)}</div>
      <div className="quote"><span className="muted">Must show:</span> {s.proof}</div>
      <div className="ai-verdict">
        <div className="row wrap">
          <span className="pill ai">🤖 {s.confidence != null ? `${Math.round(s.confidence * 100)}% sure` : "no verdict"}</span>
          {s.distance_m != null && <span className="pill">📏 {Math.round(s.distance_m)} m</span>}
          {v.mock && <span className="pill system">mock</span>}
        </div>
        <div>{v.reason || v.error}</div>
        {v.detected?.length > 0 && <div className="tiny muted">Seen: {v.detected.join(", ")}</div>}
      </div>
    </Decide>
  );
}
