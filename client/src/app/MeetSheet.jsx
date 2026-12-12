import { useState } from "react";
import { api } from "../api.js";
import { Button, ErrorText, Field } from "../ui/bits.jsx";
import Sheet from "../ui/Sheet.jsx";

const SUGGESTIONS = ["By the sound tower", "Food trucks", "Main entrance", "Left of the stage"];

/** Punctul de întâlnire al echipei: locul ales pe hartă + o etichetă scurtă. */
export default function MeetSheet({ ev, crew, at, onClose, onSaved }) {
  const [label, setLabel] = useState(crew.meet?.label || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.post(`/api/events/${ev.id}/crews/${crew.id}/meet`, { lat: at.lat, lng: at.lng, label });
      onSaved();
    } catch (err) {
      setError(err.message);
      setNonce((n) => n + 1);
      setBusy(false);
    }
  }

  return (
    <Sheet as="form" onClose={onClose} onSubmit={save} label="Meet point">
      <div>
        <div className="eyebrow">{crew.emoji} {crew.name}</div>
        <h2>Meet point</h2>
      </div>
      <p className="muted small">Only your crew sees this flag on the map.</p>
      <Field label="Label">
        <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} placeholder="Meet here" autoFocus />
      </Field>
      <div className="row wrap">
        {SUGGESTIONS.map((s) => (
          <button key={s} type="button" className={`chip ${label === s ? "on" : ""}`} onClick={() => setLabel(s)}>{s}</button>
        ))}
      </div>
      <ErrorText nonce={nonce}>{error}</ErrorText>
      <div className="row">
        <button type="button" className="btn ghost grow" onClick={onClose}>Cancel</button>
        <Button className="primary grow" busy={busy} disabled={busy}>🚩 Drop the flag</Button>
      </div>
    </Sheet>
  );
}
