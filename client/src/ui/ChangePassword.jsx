import { useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { Button, ErrorText, LogoPin, PasswordField } from "./bits.jsx";
import { useToast } from "./Toasts.jsx";

/** Formularul de schimbare a parolei (în profil sau, obligatoriu, după o parolă generată de admin). */
export function ChangePasswordForm({ onDone, submitLabel = "Change password" }) {
  const { user: me, setUser } = useAuth();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (next !== again) {
      setError("The new passwords don't match");
      setNonce((n) => n + 1);
      return;
    }
    setBusy(true);
    try {
      const { user } = await api.post("/api/auth/password", { current, next });
      setUser(user);
      toast("Password updated. Other devices were signed out.", { icon: "🔒", kind: "ok" });
      setCurrent(""); setNext(""); setAgain("");
      onDone?.();
    } catch (err) {
      setError(err.message);
      setNonce((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      {me.has_password && <PasswordField label="Current password" value={current} onChange={setCurrent} required />}
      <PasswordField label="New password" value={next} onChange={setNext} autoComplete="new-password" minLength={8} required hint="At least 8 characters" />
      <PasswordField label="Repeat new password" value={again} onChange={setAgain} autoComplete="new-password" minLength={8} required />
      <ErrorText nonce={nonce}>{error}</ErrorText>
      <Button className="primary block" busy={busy}>{submitLabel}</Button>
    </form>
  );
}

/** Ecran plin: contul are o parolă generată de admin și trebuie schimbată înainte de orice altceva. */
export function ForcePasswordChange() {
  const { user, logout } = useAuth();
  return (
    <div className="auth-page screen">
      <div className="auth-card card glow">
        <div className="auth-head">
          <LogoPin emoji="🔐" />
          <h1>Pick your own password</h1>
          <p className="muted">
            Hi <b>{user.name}</b>, your account was set up with a temporary password. Choose a new one to continue.
          </p>
        </div>
        <ChangePasswordForm submitLabel="Save and continue" />
        <button className="link muted small center" onClick={logout}>Sign out</button>
      </div>
    </div>
  );
}
