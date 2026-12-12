import { useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { Link } from "../router.jsx";
import { Button, ErrorText, Field, LogoPin, PasswordField, Segmented } from "../ui/bits.jsx";
import { SocialButtons } from "../ui/SocialButtons.jsx";
import { useToast } from "../ui/Toasts.jsx";

const ORBIT = ["🎧", "🎤", "🕹️", "🎪", "📸", "🔥"];

/** Prima pagină pentru cine nu e logat: intrare în cont sau cont nou (nume + parolă). */
export default function AuthScreen({ providers }) {
  const { setUser } = useAuth();
  const toast = useToast();
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);
  const [redirect, setRedirect] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setRedirect(null);
    try {
      const { user } = mode === "login"
        ? await api.post("/api/auth/login", { name, password, portal: "app" })
        : await api.post("/api/auth/register", { name, password });
      toast(mode === "login" ? `Welcome back, ${user.name}!` : `Account created. Let's play, ${user.name}!`, { icon: "🎉", kind: "ok" });
      setUser(user);
    } catch (err) {
      setError(err.message);
      setRedirect(err.data?.redirect || null);
      setNonce((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page screen">
      <div className="auth-hero">
        <div className="orbit">
          <LogoPin />
          {ORBIT.map((emoji, i) => (
            <span key={emoji} className="orbit-item" style={{ "--d": `${-i * (14 / ORBIT.length)}s` }}>{emoji}</span>
          ))}
        </div>
        <h1 className="wordmark">Quest<span className="grad-text">Map</span></h1>
        <p className="muted tagline">Every gathering is a game. Find quests on the map, prove them with a photo, climb the board.</p>
      </div>

      <form className="auth-card card glow" onSubmit={submit}>
        <Segmented
          label="Sign in or create an account"
          value={mode}
          onChange={(m) => { setMode(m); setError(""); setRedirect(null); }}
          options={[{ value: "login", label: "Sign in" }, { value: "register", label: "Create account" }]}
        />
        <Field label="Username" hint={mode === "register" ? "Unique: friends use it to find you." : undefined}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. ana.beats" autoComplete="username" maxLength={32} autoFocus required />
        </Field>
        <PasswordField
          value={password}
          onChange={setPassword}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          minLength={mode === "register" ? 8 : undefined}
          hint={mode === "register" ? "At least 8 characters. You'll stay signed in on this device." : undefined}
          required
        />
        <ErrorText nonce={nonce}>{error}</ErrorText>
        {redirect && (
          <Link to={redirect} className="btn cyan block">
            {redirect === "/partners" ? "Go to the partner sign-in →" : redirect === "/admin" ? "Go to the admin console →" : "Go there →"}
          </Link>
        )}
        <Button className="primary block" busy={busy} disabled={!name.trim() || !password}>
          {mode === "login" ? "Sign in" : "Create my account"}
        </Button>
        {providers.length > 0 && <div className="or">or</div>}
        <SocialButtons providers={providers} />
        <p className="small muted center">
          Demo fan: <code>ana.beats</code> / <code>questmap</code>
        </p>
      </form>

      <Link to="/partners" className="partner-link">
        <span>🎪</span> Organizer or sponsor? <b>Partner sign-in →</b>
      </Link>
    </div>
  );
}
