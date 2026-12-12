import { useState } from "react";
import { api } from "../api.js";
import { ROLES } from "../constants.js";

/** Ecranul de intrare: un nume și rolul dorit (organizer/sponsor trimit o cerere către admin). */
export default function Login({ onLogin }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("attendee");
  const [org, setOrg] = useState("");
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    try {
      onLogin(await api.post("/api/login", { name, role, org_name: org || undefined }));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="login">
      <div className="login-hero">
        <div className="logo-mark">📍</div>
        <h1>Quest<span>Map</span></h1>
        <p>Every gathering is a game. Find quests on the map, prove them with a photo, share the moment.</p>
      </div>
      <form onSubmit={submit} className="card login-card">
        <label>
          Your handle
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. ana.beats" autoFocus maxLength={32} />
        </label>
        <div className="role-grid">
          {ROLES.map((r) => (
            <button key={r.id} type="button" className={`role ${role === r.id ? "on" : ""}`} onClick={() => setRole(r.id)}>
              <b>{r.title}</b>
              <small>{r.text}</small>
            </button>
          ))}
        </div>
        {role !== "attendee" && (
          <label>
            Organization
            <input value={org} onChange={(e) => setOrg(e.target.value)} placeholder="Brand or festival name" />
          </label>
        )}
        {error && <div className="error">{error}</div>}
        <button className="btn primary" disabled={!name.trim()}>Let's go</button>
        <p className="hint">
          Existing handles log straight back in. Try <code>Pulse Crew</code> (organizer) or <code>FizzUp</code> (sponsor).
        </p>
      </form>
    </div>
  );
}
