import { useState } from "react";
import { api } from "../api.js";
import { isPartner, useAuth } from "../auth.jsx";
import { EMPTY_QUEST } from "../constants.js";
import { Button, ErrorText, Field, stagger } from "../ui/bits.jsx";
import { MapPicker } from "../ui/MapPicker.jsx";
import Sheet from "../ui/Sheet.jsx";
import WindowPicker, { NO_WINDOW, windowPayload } from "../ui/WindowPicker.jsx";
import { useToast } from "../ui/Toasts.jsx";

/**
 * Formularul pentru o provocare nouă, plasată în punctul `at` ales pe hartă.
 * Partenerii fac provocări oficiale/sponsorizate (până la 500 pct);
 * adminul face provocări oficiale din consolă și alege locul în formular (`pickSpot`);
 * fanii fac provocări „community” (max. 60 pct), verificate de AI înainte de publicare.
 */
export default function CreateQuestSheet({ ev, at, aiOn, pickSpot = false, partner, onClose, onCreated }) {
  const { user } = useAuth();
  const toast = useToast();
  const author = partner || user; // adminul poate crea în numele unui partener
  const staff = isPartner(author) || author.role === "admin";
  const [spot, setSpot] = useState(at);
  const [form, setForm] = useState({ ...EMPTY_QUEST, points: staff ? 50 : 25 });
  const [when, setWhen] = useState(NO_WINDOW);
  const [theme, setTheme] = useState("");
  const [ideas, setIdeas] = useState(null);
  const [busy, setBusy] = useState(""); // '' | 'ai' | 'save' | 'all'
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);

  const field = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const fail = (err) => { setError(err.message); setNonce((n) => n + 1); setBusy(""); };

  async function generateIdeas() {
    setBusy("ai");
    setError("");
    try {
      setIdeas(await api.post(`/api/events/${ev.id}/generate-quests`, { theme, count: 4, sub_event_id: form.sub_event_id ? Number(form.sub_event_id) : undefined }));
      setBusy("");
    } catch (err) {
      fail(err);
    }
  }

  const applyIdea = (idea) => {
    setWhen((w) => (idea.during_set ? { ...w, kind: "set" } : w.kind === "set" ? NO_WINDOW : w));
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
  };

  /** Corpul cererii către server. */
  const payload = (q, lat, lng, fromAi, window) => ({
    ...q,
    sub_event_id: q.sub_event_id ? Number(q.sub_event_id) : null,
    points: Number(q.points),
    radius_m: Number(q.radius_m || 150),
    lat,
    lng,
    source: fromAi ? "ai" : undefined,
    sponsor_name: author.role === "sponsor" ? author.org_name || author.name : undefined,
    partner_id: partner?.id,
    window: staff ? window : undefined,
  });

  async function save(e) {
    e.preventDefault();
    setBusy("save");
    setError("");
    try {
      onCreated(await api.post(`/api/events/${ev.id}/challenges`, payload(form, spot.lat, spot.lng, form._ai, windowPayload(when))));
    } catch (err) {
      // Moderarea AI: „review” = provocarea e salvată și așteaptă adminul → închidem panoul.
      // „removed” (sau orice altă eroare) rămâne afișată în formular.
      if (err.data?.status === "pending_review") {
        toast(err.message.replace(/^⏳\s*/, ""), { icon: "⏳", ms: 5000 });
        onClose();
        return;
      }
      fail(err);
    }
  }

  async function publishAllIdeas() {
    setBusy("all");
    setError("");
    try {
      let last;
      for (const idea of ideas) {
        last = await api.post(`/api/events/${ev.id}/challenges`, payload({ ...idea, radius_m: 150 }, idea.lat, idea.lng, true, { kind: idea.during_set ? "set" : "none" }));
      }
      onCreated(last);
    } catch (err) {
      fail(err);
    }
  }

  return (
    <Sheet as="form" onClose={onClose} onSubmit={save} label="New quest">
      <div>
        <div className="eyebrow">{staff ? (author.role === "sponsor" ? "Sponsored quest" : "Official quest") : "Community quest"}</div>
        <h2>{staff ? (author.role === "sponsor" ? "New sponsored quest" : "New official quest") : "Create a community quest"}</h2>
      </div>
      {!staff && <p className="muted small">Worth up to 60 pts. Our AI checks it before it goes live — keep it safe and fun.</p>}

      <div className="ai-box">
        <div className="ai-head">✦ Generate with AI {aiOn === false && <small className="muted">(mock)</small>}</div>
        <div className="row">
          <input
            className="input grow"
            value={theme}
            onChange={(e) => setTheme(e.target.value)}
            placeholder={staff ? "Brief: e.g. promote eco cups, hype the headliner" : "Vibe: e.g. silly dares for my crew"}
          />
          <Button type="button" className="ai-btn" onClick={generateIdeas} busy={busy === "ai"} disabled={!!busy}>
            {busy === "ai" ? "" : "Ideas"}
          </Button>
        </div>
        {ideas && (
          <div className="ideas stagger">
            {ideas.map((idea, i) => (
              <button key={i} type="button" className={`idea ${form.title === idea.title ? "on" : ""}`} style={stagger(i)} onClick={() => applyIdea(idea)}>
                <b>{idea.title}</b>
                <span>{idea.description}</span>
                <small>@ {idea.anchor}{idea.during_set ? " · during the set" : ""} · +{idea.points}</small>
              </button>
            ))}
            {staff && (
              <Button type="button" className="ghost small" onClick={publishAllIdeas} busy={busy === "all"} disabled={!!busy}>
                Publish all {ideas.length} at their suggested spots
              </Button>
            )}
          </div>
        )}
      </div>

      <Field label="Title">
        <input value={form.title} onChange={field("title")} required maxLength={80} />
      </Field>
      <Field label="What to do">
        <textarea value={form.description} onChange={field("description")} required maxLength={400} rows={2} />
      </Field>
      <Field label="Photo proof (what the AI checks)">
        <input value={form.proof} onChange={field("proof")} required maxLength={300} placeholder="e.g. a group selfie in front of the main stage" />
      </Field>
      <div className="grid2">
        <Field label="Linked to">
          <select value={form.sub_event_id} onChange={field("sub_event_id")}>
            <option value="">Whole event</option>
            {ev.sub_events.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Points">
          <input type="number" min={10} max={staff ? 500 : 60} value={form.points} onChange={field("points")} />
        </Field>
        <Field label="Radius (m)">
          <input type="number" min={30} max={2000} value={form.radius_m} onChange={field("radius_m")} />
        </Field>
        <Field label="Hashtag">
          <input value={form.hashtag} onChange={field("hashtag")} placeholder="NoSpaces" />
        </Field>
      </div>
      {staff && <WindowPicker value={when} onChange={setWhen} set={ev.sub_events.find((s) => s.id === Number(form.sub_event_id))} />}
      {staff && (
        <Field label="Reward (optional)">
          <input value={form.reward} onChange={field("reward")} placeholder="e.g. free drink at the sponsor bar" maxLength={120} />
        </Field>
      )}
      {staff && form.reward.trim() && (
        <Field label="How many rewards" hint="Leave empty for unlimited. When they run out, the quest gives points only.">
          <input type="number" min={1} max={100000} step={1} value={form.reward_stock} onChange={field("reward_stock")} placeholder="Unlimited" />
        </Field>
      )}
      {staff && form.reward.trim() && (
        <label className="check">
          <input type="checkbox" checked={form.reward_claimable} onChange={(e) => setForm((f) => ({ ...f, reward_claimable: e.target.checked }))} />
          <span><b>Claim with a QR code</b><small className="muted">Fans who finish the quest get a one-time QR code. Your team scans it to hand out the reward.</small></span>
        </label>
      )}
      {pickSpot && <MapPicker value={spot} onChange={setSpot} emoji="★" height={220} zoom={16} />}
      <div className="muted small">📍 Pinned at {spot.lat.toFixed(5)}, {spot.lng.toFixed(5)}{pickSpot && ". Tap the map to move it."}</div>
      <ErrorText nonce={nonce}>{error}</ErrorText>
      <div className="row">
        <button type="button" className="btn ghost grow" onClick={onClose}>Cancel</button>
        <Button className="primary grow" busy={busy === "save"} disabled={!!busy}>Publish quest</Button>
      </div>
    </Sheet>
  );
}
