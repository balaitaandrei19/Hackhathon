import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { Link } from "../router.jsx";
import { Button, ErrorText, Field, LogoPin, PasswordField } from "../ui/bits.jsx";
import { useToast } from "../ui/Toasts.jsx";
import ActivityLog from "./ActivityLog.jsx";
import Festivals from "./Festivals.jsx";
import Overview from "./Overview.jsx";
import People from "./People.jsx";
import Queue from "./Queue.jsx";

const TABS = [
  ["overview", "📊", "Overview"],
  ["queue", "🧾", "Review queue"],
  ["festivals", "🎪", "Festivals"],
  ["people", "👥", "People"],
  ["log", "📜", "Activity log"],
];

/** /admin: login cu datele din server/.env, apoi consola. */
export default function AdminApp() {
  const { user } = useAuth();
  if (user?.role !== "admin") return <AdminLogin />;
  return <Console />;
}

export function AdminLogin() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { user } = await api.post("/api/auth/admin-login", { username, password });
      toast("Welcome to the console", { icon: "🛡️", kind: "ok" });
      setUser(user);
    } catch (err) {
      setError(err.message);
      setNonce((n) => n + 1);
      setBusy(false);
    }
  }

  return (
    <div className="auth-page screen">
      <div className="auth-hero">
        <LogoPin emoji="🛡️" />
        <h1 className="wordmark small-mark">Admin <span className="grad-text">console</span></h1>
        <p className="muted tagline">Approve partners and festivals, decide what the AI flagged, read the activity log.</p>
      </div>
      <form className="auth-card card glow" onSubmit={submit}>
        {user && <div className="notice small">You're signed in as <b>{user.name}</b>. Signing in as admin replaces that session.</div>}
        <Field label="Username">
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </Field>
        <PasswordField value={password} onChange={setPassword} required autoFocus />
        <ErrorText nonce={nonce}>{error}</ErrorText>
        <Button className="primary block" busy={busy}>Sign in</Button>
      </form>
      <Link to="/" className="partner-link"><span>←</span> Back to the app</Link>
    </div>
  );
}

function Console() {
  const { user, logout } = useAuth();
  const [tab, setTab] = useState(() => (TABS.some(([id]) => id === location.hash.slice(1)) ? location.hash.slice(1) : "overview"));
  const [counts, setCounts] = useState(null);

  // Numărul de elemente care așteaptă decizie, pentru insigna din meniu (reîmprospătat periodic).
  const refreshCounts = useCallback(() => api.get("/api/admin/queue").then((q) => setCounts(q.counts)).catch(() => {}), []);
  useEffect(() => {
    refreshCounts();
    const id = setInterval(() => !document.hidden && refreshCounts(), 15000);
    return () => clearInterval(id);
  }, [refreshCounts]);

  const go = (id) => {
    setTab(id);
    history.replaceState(null, "", `#${id}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const waiting = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : 0;

  return (
    <div className="console">
      <aside className="console-side">
        <div className="side-brand">
          <LogoPin emoji="🛡️" />
          <div><b>QuestMap</b><small>Admin console</small></div>
        </div>
        <nav className="side-nav" style={{ "--i": TABS.findIndex(([id]) => id === tab) }}>
          <span className="side-indicator" />
          {TABS.map(([id, icon, label]) => (
            <button key={id} className={tab === id ? "on" : ""} onClick={() => go(id)}>
              <span className="side-ico">{icon}</span>
              <span className="side-label">{label}</span>
              {id === "queue" && waiting > 0 && <span className="badge">{waiting}</span>}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <span className="small muted">Signed in as <b>{user.name}</b></span>
          <div className="row">
            <Link to="/" className="btn tiny ghost">App ↗</Link>
            <Link to="/partners" className="btn tiny ghost">Partners ↗</Link>
            <button className="btn tiny" onClick={logout}>Sign out</button>
          </div>
        </div>
      </aside>
      <main className="console-main" key={tab}>
        {tab === "overview" && <Overview counts={counts} go={go} />}
        {tab === "queue" && <Queue onChange={refreshCounts} />}
        {tab === "festivals" && <Festivals go={go} />}
        {tab === "people" && <People onChange={refreshCounts} />}
        {tab === "log" && <ActivityLog />}
      </main>
    </div>
  );
}
