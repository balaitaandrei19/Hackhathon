import { useState } from "react";
import { api } from "../api.js";
import { EMPTY_QUEST } from "../constants.js";
import Sheet from "./Sheet.jsx";

/**
 * Formularul pentru o provocare nouă, plasată în punctul `at` ales pe hartă.
 * Organizatorii/sponsorii fac provocări oficiale/sponsorizate (până la 500 pct);
 * participanții fac provocări „community” (max. 60 pct), verificate de AI înainte de publicare.
 */
export default function CreateQuestSheet({ ev, user, at, aiOn, onClose, onCreated }) {
  const isStaff = user.role !== "attendee";
  const [form, setForm] = useState({ ...EMPTY_QUEST, points: isStaff ? 50 : 25 });
  const [theme, setTheme] = useState("");
  const [ideas, setIdeas] = useState(null);
  const [busy, setBusy] = useState(""); // '' | 'ai' | 'save' | 'all'
  const [error, setError] = useState("");

  const field = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function generateIdeas() {
    setBusy("ai");
    setError("");
    try {
      setIdeas(await api.post(`/api/events/${ev.id}/generate-quests`, { theme, count: 4 }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  const applyIdea = (idea) =>
    setForm((f) => ({
      ...f,
      title: idea.title,
      description: idea.description,
      proof: idea.proof,
      sub_event_id: idea.sub_event_id || "",
      points: idea.points,
      hashtag: idea.hashtag,
      _ai: true,
    }));

  /** Corpul cererii către server. */
  const payload = (q, lat, lng, fromAi) => ({
    ...q,
    sub_event_id: q.sub_event_id ? Number(q.sub_event_id) : null,
    points: Number(q.points),
    radius_m: Number(q.radius_m || 150),
    lat,
    lng,
    source: fromAi ? "ai" : undefined,
    sponsor_name: user.role === "sponsor" ? user.org_name || user.name : undefined,
  });

  async function save(e) {
    e.preventDefault();
    setBusy("save");
    setError("");
    try {
      onCreated(await api.post(`/api/events/${ev.id}/challenges`, payload(form, at.lat, at.lng, form._ai)));
    } catch (err) {
      // Aici apar și deciziile moderării AI („⏳ An admin will check…” / „🚫 …”).
      setError(err.message);
      setBusy("");
    }
  }

  async function publishAllIdeas() {
    setBusy("all");
    setError("");
    try {
      let last;
      for (const idea of ideas) {
        last = await api.post(`/api/events/${ev.id}/challenges`, payload({ ...idea, radius_m: 150 }, idea.lat, idea.lng, true));
      }
      onCreated(last);
    } catch (err) {
      setError(err.message);
      setBusy("");
    }
  }

  return (
    <Sheet as="form" onClose={onClose} onSubmit={save}>
      <h2>{isStaff ? (user.role === "sponsor" ? "New sponsored quest" : "New official quest") : "Create a community quest"}</h2>
      {!isStaff && <p className="muted small">Community quests are worth up to 60 pts. Share them to dare your friends.</p>}

      <div className="ai-box">
        <div className="ai-head">✦ Generate with AI {aiOn === false && <small className="muted">(mock)</small>}</div>
        <div className="row">
          <input
            value={theme}
            onChange={(e) => setTheme(e.target.value)}
            placeholder={isStaff ? "Brief: e.g. promote eco cups, hype the headliner" : "Vibe: e.g. silly dares for my crew"}
          />
          <button type="button" className="btn ai" onClick={generateIdeas} disabled={!!busy}>
            {busy === "ai" ? "…" : "Ideas"}
          </button>
        </div>
        {ideas && (
          <div className="ideas">
            {ideas.map((idea, i) => (
              <button key={i} type="button" className="idea" onClick={() => applyIdea(idea)}>
                <b>{idea.title}</b>
                <span>{idea.description}</span>
                <small>@ {idea.anchor} · +{idea.points}</small>
              </button>
            ))}
            {isStaff && (
              <button type="button" className="btn ghost small" onClick={publishAllIdeas} disabled={!!busy}>
                Publish all {ideas.length} at their suggested spots
              </button>
            )}
          </div>
        )}
      </div>

      <label>
        Title
        <input value={form.title} onChange={field("title")} required maxLength={80} />
      </label>
      <label>
        What to do
        <textarea value={form.description} onChange={field("description")} required maxLength={400} rows={2} />
      </label>
      <label>
        Photo proof (what the AI checks)
        <input value={form.proof} onChange={field("proof")} required maxLength={300} placeholder="e.g. a group selfie in front of the main stage" />
      </label>
      <div className="row">
        <label>
          Linked to
          <select value={form.sub_event_id} onChange={field("sub_event_id")}>
            <option value="">Whole event</option>
            {ev.sub_events.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="narrow">
          Points
          <input type="number" min={10} max={isStaff ? 500 : 60} value={form.points} onChange={field("points")} />
        </label>
      </div>
      <div className="row">
        <label className="narrow">
          Radius (m)
          <input type="number" min={30} max={2000} value={form.radius_m} onChange={field("radius_m")} />
        </label>
        <label>
          Hashtag
          <input value={form.hashtag} onChange={field("hashtag")} placeholder="NoSpaces" />
        </label>
      </div>
      {isStaff && (
        <label>
          Reward (optional)
          <input value={form.reward} onChange={field("reward")} placeholder="e.g. free drink at the sponsor bar" />
        </label>
      )}
      <div className="muted small">📍 Pinned at {at.lat.toFixed(5)}, {at.lng.toFixed(5)}</div>
      {error && <div className="error">{error}</div>}
      <div className="row">
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!!busy}>{busy === "save" ? "Publishing…" : "Publish quest"}</button>
      </div>
    </Sheet>
  );
}
