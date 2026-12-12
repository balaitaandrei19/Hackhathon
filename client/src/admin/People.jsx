import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { Button, CopyButton, Empty, ErrorText, Field, Segmented, Skeleton, StatusPill, stagger } from "../ui/bits.jsx";
import { Link } from "../router.jsx";
import Sheet from "../ui/Sheet.jsx";
import { useToast } from "../ui/Toasts.jsx";
import { ago } from "./logText.js";

const FILTERS = [
  { value: "", label: "Everyone" },
  { value: "organizer", label: "Organizers" },
  { value: "sponsor", label: "Sponsors" },
  { value: "attendee", label: "Fans" },
];

/** Conturile: creare de parteneri (parolă generată), resetare parolă, dezactivare, schimbare de rol. */
export default function People({ onChange }) {
  const toast = useToast();
  const [list, setList] = useState(null);
  const [role, setRole] = useState("");
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [secret, setSecret] = useState(null); // { name, password, title }

  const load = useCallback(() => {
    const params = new URLSearchParams();
    if (role) params.set("role", role);
    if (q.trim()) params.set("q", q.trim());
    return api.get(`/api/admin/users?${params}`).then(setList).catch(() => {});
  }, [role, q]);
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  async function act(fn, ok) {
    try {
      const res = await fn();
      if (ok) toast(ok, { icon: "✅", kind: "ok" });
      load();
      onChange();
      return res;
    } catch (err) {
      toast(err.message, { icon: "⚠️", kind: "err" });
    }
  }

  const resetPassword = async (u) => {
    if (!confirm(`Generate a new password for ${u.name}? They'll be signed out everywhere.`)) return;
    const res = await act(() => api.post(`/api/admin/users/${u.id}/reset-password`));
    if (res) setSecret({ name: u.name, password: res.password, title: "New password" });
  };
  const setStatus = (u, status) => {
    if (status === "disabled" && !confirm(`Disable ${u.name}? They'll be signed out and can't sign in until re-enabled.`)) return;
    act(() => api.post(`/api/admin/users/${u.id}/status`, { status }), status === "disabled" ? `${u.name} disabled` : `${u.name} re-enabled`);
  };
  const setRoleOf = (u, newRole) => {
    if (newRole === u.role) return;
    if (!confirm(`Change ${u.name} from ${u.role} to ${newRole}? They'll need to sign in again.`)) return;
    act(() => api.post(`/api/admin/users/${u.id}/role`, { role: newRole }), `${u.name} is now ${newRole}`);
  };

  return (
    <div className="console-view screen">
      <div className="console-head">
        <div>
          <div className="eyebrow">People</div>
          <h1 className="console-title">Accounts</h1>
          <p className="muted small">Fans sign up themselves. Partner accounts are approved or created here.</p>
        </div>
        <Button className="primary" onClick={() => setCreating(true)}>＋ Create partner account</Button>
      </div>

      <div className="row wrap">
        <div className="grow" style={{ minWidth: 260, maxWidth: 520 }}>
          <Segmented label="Filter by role" value={role} onChange={setRole} options={FILTERS} />
        </div>
        <input className="input search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or organization…" />
      </div>

      {!list && <Skeleton h={260} />}
      {list?.length === 0 && <Empty icon="👥">No accounts match.</Empty>}
      <div className="people stagger">
        {list?.map((u, i) => (
          <div key={u.id} className={`person card flat ${u.status}`} style={stagger(i)}>
            <div className="avatar">{u.name[0].toUpperCase()}</div>
            <div className="grow person-main">
              <div className="row wrap">
                <b>{u.name}</b>
                <span className={`pill ${u.role}`}>{u.role}</span>
                <StatusPill status={u.status} />
                {u.must_change_password && <span className="pill pending">temp password</span>}
                {!u.has_password && <span className="pill system">no password</span>}
              </div>
              <div className="tiny muted">
                {u.org_name && <>{u.org_name} · </>}
                {u.contact && <>{u.contact} · </>}
                {u.role === "attendee" ? `${u.points} pts · ` : u.role === "organizer" ? `${u.events} festivals · ` : ""}
                joined {ago(u.created_at)}{u.last_login_at ? ` · last seen ${ago(u.last_login_at)}` : " · never signed in"}
              </div>
            </div>
            <div className="person-actions">
              {u.status === "pending" ? (
                <span className="tiny muted">Decide in the review queue</span>
              ) : (
                <>
                  {u.role !== "attendee" && u.status === "active" && <Link to={`/partners?as=${u.id}`} className="btn tiny cyan">Open portal →</Link>}
                  <select className="input auto" value={u.role} onChange={(e) => setRoleOf(u, e.target.value)} aria-label={`Role of ${u.name}`}>
                    <option value="attendee">fan</option>
                    <option value="organizer">organizer</option>
                    <option value="sponsor">sponsor</option>
                  </select>
                  <button className="btn tiny" onClick={() => resetPassword(u)}>Reset password</button>
                  {u.status === "disabled"
                    ? <button className="btn tiny ok" onClick={() => setStatus(u, "active")}>Enable</button>
                    : <button className="btn tiny danger" onClick={() => setStatus(u, "disabled")}>Disable</button>}
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {creating && (
        <CreatePartner
          onClose={() => setCreating(false)}
          onCreated={(name, password) => {
            setCreating(false);
            setSecret({ name, password, title: "Account created" });
            load();
            onChange();
          }}
        />
      )}
      {secret && <SecretSheet {...secret} onClose={() => setSecret(null)} />}
    </div>
  );
}

function CreatePartner({ onClose, onCreated }) {
  const [f, setF] = useState({ role: "organizer", name: "", org_name: "", contact: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { password } = await api.post("/api/admin/users", f);
      onCreated(f.name, password);
    } catch (err) {
      setError(err.message);
      setNonce((n) => n + 1);
      setBusy(false);
    }
  }

  return (
    <Sheet as="form" onClose={onClose} onSubmit={submit} label="Create partner account">
      <div>
        <div className="eyebrow">New partner</div>
        <h2>Create a partner account</h2>
        <p className="muted small">A password is generated for you. The partner must change it the first time they sign in.</p>
      </div>
      <Segmented label="Account type" value={f.role} onChange={(role) => setF((x) => ({ ...x, role }))} options={[{ value: "organizer", label: "🎪 Organizer" }, { value: "sponsor", label: "◆ Sponsor" }]} />
      <Field label="Account name (they sign in with it)"><input value={f.name} onChange={set("name")} required maxLength={32} autoFocus /></Field>
      <Field label="Organization / brand"><input value={f.org_name} onChange={set("org_name")} maxLength={80} /></Field>
      <Field label="Contact (optional)"><input value={f.contact} onChange={set("contact")} maxLength={120} /></Field>
      <ErrorText nonce={nonce}>{error}</ErrorText>
      <Button className="primary block" busy={busy}>Create account</Button>
    </Sheet>
  );
}

/** Arată o singură dată parola generată. */
function SecretSheet({ name, password, title, onClose }) {
  return (
    <Sheet onClose={onClose} label={title}>
      <div className="center stack">
        <div className="sent-check">🔑</div>
        <h2>{title}</h2>
        <p className="muted small">Give these to <b>{name}</b>. The password is shown only once and must be changed at first sign-in on <code>/partners</code>.</p>
      </div>
      <div className="secret">
        <div className="kv"><span>Name</span><b>{name}</b></div>
        <div className="kv"><span>Password</span><code className="secret-pass">{password}</code></div>
      </div>
      <div className="row">
        <CopyButton text={`QuestMap partner sign-in: ${location.origin}/partners\nName: ${name}\nPassword: ${password}`} className="grow" />
        <button className="btn primary grow" onClick={onClose}>Done</button>
      </div>
    </Sheet>
  );
}
