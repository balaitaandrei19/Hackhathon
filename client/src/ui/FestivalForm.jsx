import { useState } from "react";
import { fromInput } from "../lib/time.js";
import { Button, ErrorText, Field } from "./bits.jsx";
import { MapPicker } from "./MapPicker.jsx";

const KINDS = ["festival", "concert", "convention", "city"];
const EMOJIS = ["🎪", "🎧", "🎤", "🎸", "🕹️", "🎨", "🌙", "❄️", "🌊", "🍔"];

/**
 * Formularul unui festival nou, cu pin pe hartă.
 * Folosit de organizatori (cerere → aprobare) și de admin (publicat direct).
 * `onSubmit(body)` trebuie să întoarcă o promisiune; eroarea ei apare în formular.
 */
export default function FestivalForm({ onSubmit, submitLabel, onCancel }) {
  const [f, setF] = useState({ name: "", kind: "festival", emoji: "🎪", venue: "", starts_at: "", ends_at: "", description: "" });
  const [spot, setSpot] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!spot) {
      setError("Tap the map to place the festival");
      setNonce((n) => n + 1);
      return;
    }
    setBusy(true);
    try {
      await onSubmit({ ...f, lat: spot.lat, lng: spot.lng, starts_at: fromInput(f.starts_at), ends_at: fromInput(f.ends_at) });
    } catch (err) {
      setError(err.message);
      setNonce((n) => n + 1);
      setBusy(false);
    }
  }

  return (
    <form className="card festival-form stack pop" onSubmit={submit}>
      <div className="grid2">
        <Field label="Festival name *">
          <input value={f.name} onChange={set("name")} required maxLength={80} placeholder="e.g. Summer Beats 2027" />
        </Field>
        <Field label="Venue">
          <input value={f.venue} onChange={set("venue")} maxLength={120} placeholder="e.g. Herăstrău Park, Bucharest" />
        </Field>
        <Field label="Type">
          <select value={f.kind} onChange={set("kind")}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select>
        </Field>
        <div className="field">
          <span>Icon</span>
          <div className="emoji-pick">
            {EMOJIS.map((em) => (
              <button type="button" key={em} className={f.emoji === em ? "on" : ""} onClick={() => setF((x) => ({ ...x, emoji: em }))} aria-label={`Icon ${em}`}>{em}</button>
            ))}
          </div>
        </div>
        <Field label="Starts"><input type="datetime-local" value={f.starts_at} onChange={set("starts_at")} /></Field>
        <Field label="Ends"><input type="datetime-local" value={f.ends_at} onChange={set("ends_at")} /></Field>
      </div>
      <Field label="Description">
        <textarea value={f.description} onChange={set("description")} maxLength={600} placeholder="What is it, who plays, what's special?" />
      </Field>
      <div className="field">
        <span>Location * {spot && <b className="ok">· 📍 {spot.lat.toFixed(5)}, {spot.lng.toFixed(5)}</b>}</span>
        <MapPicker value={spot} onChange={setSpot} emoji={f.emoji} />
      </div>
      <ErrorText nonce={nonce}>{error}</ErrorText>
      <div className="row end">
        {onCancel && <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>}
        <Button className="primary" busy={busy}>{submitLabel}</Button>
      </div>
    </form>
  );
}
