import { useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { Link } from "../router.jsx";
import { Button, ErrorText, Field, LogoPin, PasswordField, Segmented } from "../ui/bits.jsx";
import { useToast } from "../ui/Toasts.jsx";

/**
 * Intrarea partenerilor: login cu contul aprobat sau cerere de cont nou.
 * Un cont cerut aici rămâne blocat până îl aprobă adminul.
 */
export default function PartnerAuth() {
  const [mode, setMode] = useState("login");
  const [sent, setSent] = useState(null);

  return (
    <div className="auth-page partner-page screen">
      <div className="auth-hero">
        <LogoPin emoji="🎪" />
        <div className="eyebrow">QuestMap for partners</div>
        <h1 className="wordmark small-mark">Organizers <span className="grad-text">&amp;</span> sponsors</h1>
        <p className="muted tagline">Put your festival on the map, drop official and sponsored quests, read the live hype.</p>
      </div>

      <div className="auth-card card glow">
        {sent ? (
          <div className="stack center sent">
            <div className="sent-check">✓</div>
            <h2>Request sent</h2>
            <p className="muted">
              Thanks, <b>{sent}</b>! An admin will review your partner account. Once it's approved you can sign in here with the
              name and password you just chose.
            </p>
            <button className="btn ghost block" onClick={() => { setSent(null); setMode("login"); }}>Back to sign in</button>
          </div>
        ) : (
          <>
            <Segmented
              label="Sign in or request an account"
              value={mode}
              onChange={setMode}
              options={[{ value: "login", label: "Partner sign in" }, { value: "request", label: "Request account" }]}
            />
            {mode === "login" ? <LoginForm /> : <RequestForm onSent={setSent} />}
          </>
        )}
      </div>

      <Link to="/" className="partner-link"><span>🎧</span> Just here to play? <b>Fan sign-in →</b></Link>
    </div>
  );
}

function LoginForm() {
  const { setUser } = useAuth();
  const toast = useToast();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [redirect, setRedirect] = useState(null);
  const [nonce, setNonce] = useState(0);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setRedirect(null);
    try {
      const { user } = await api.post("/api/auth/login", { name, password, portal: "partners" });
      toast(`Welcome, ${user.org_name || user.name}!`, { icon: "🎪", kind: "ok" });
      setUser(user);
    } catch (err) {
      setError(err.message);
      setRedirect(err.data?.redirect || null);
      setNonce((n) => n + 1);
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <Field label="Account name">
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" maxLength={32} required autoFocus />
      </Field>
      <PasswordField value={password} onChange={setPassword} required />
      <ErrorText nonce={nonce}>{error}</ErrorText>
      {redirect && <Link to={redirect} className="btn cyan block">{redirect === "/" ? "Go to the fan sign-in →" : "Go there →"}</Link>}
      <Button className="primary block" busy={busy} disabled={!name.trim() || !password}>Sign in</Button>
      <p className="small muted center">Demo organizer: <code>Pulse Crew</code> · sponsor: <code>FizzUp</code> · password <code>questmap</code></p>
    </form>
  );
}

function RequestForm({ onSent }) {
  const [f, setF] = useState({ role: "organizer", name: "", password: "", org_name: "", contact: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.post("/api/auth/partner-request", f);
      onSent(f.name);
    } catch (err) {
      setError(err.message);
      setNonce((n) => n + 1);
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <div className="field">
        <span>I am a…</span>
        <Segmented
          label="Account type"
          value={f.role}
          onChange={(role) => setF((x) => ({ ...x, role }))}
          options={[{ value: "organizer", label: "🎪 Organizer" }, { value: "sponsor", label: "◆ Sponsor" }]}
        />
      </div>
      <Field label={f.role === "organizer" ? "Organization / festival" : "Brand"}>
        <input value={f.org_name} onChange={set("org_name")} maxLength={80} required placeholder={f.role === "organizer" ? "e.g. Danube Pulse" : "e.g. FizzUp Energy"} />
      </Field>
      <Field label="Account name (you'll sign in with it)">
        <input value={f.name} onChange={set("name")} maxLength={32} required autoComplete="username" />
      </Field>
      <PasswordField label="Password" value={f.password} onChange={(password) => setF((x) => ({ ...x, password }))} autoComplete="new-password" minLength={8} required hint="At least 8 characters" />
      <Field label="Email or phone (for the admins)">
        <input value={f.contact} onChange={set("contact")} maxLength={120} required />
      </Field>
      <Field label="Message (optional)">
        <textarea value={f.message} onChange={set("message")} maxLength={600} placeholder="Tell us about your event or brand" />
      </Field>
      <ErrorText nonce={nonce}>{error}</ErrorText>
      <Button className="primary block" busy={busy}>Send request</Button>
    </form>
  );
}
