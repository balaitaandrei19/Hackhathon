import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { squareAvatar } from "../lib/image.js";
import Avatar from "../ui/Avatar.jsx";
import { Button, ErrorText, Field, Skeleton } from "../ui/bits.jsx";
import { ChangePasswordForm } from "../ui/ChangePassword.jsx";
import { SocialButtons } from "../ui/SocialButtons.jsx";
import { useToast } from "../ui/Toasts.jsx";

/** „My account”: poza, datele personale, conturile conectate și parola. */
export default function AccountPage({ providers, onBack, onViewProfile }) {
  const { user, setUser, logout } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [social, setSocial] = useState([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const fileInput = useRef(null);

  const fill = (p) => setForm({ full_name: p.full_name ?? "", phone: p.phone ?? "", city: p.city ?? "", bio: p.bio ?? "" });
  const fail = (message) => { setError(message); setNonce((n) => n + 1); };

  useEffect(() => {
    api.get("/api/me").then((me) => { fill(me.profile); setSocial(me.social); }).catch((e) => fail(e.message));
  }, []);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function run(what, action, done) {
    setBusy(what);
    setError("");
    try {
      await action();
      toast(done, { icon: "✓", kind: "ok" });
    } catch (err) {
      fail(err.message);
    } finally {
      setBusy("");
    }
  }

  const save = (e) => {
    e.preventDefault();
    run("save", async () => {
      const res = await api.post("/api/me/profile", form);
      setUser(res.user);
      fill(res.profile);
    }, "Profile saved");
  };

  const pickPhoto = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    run("photo", async () => {
      const blob = await squareAvatar(file).catch(() => { throw new Error("That file isn't a photo we can read. Try a JPG or PNG."); });
      const body = new FormData();
      body.append("photo", blob, "avatar.jpg");
      setUser((await api.post("/api/me/avatar", body)).user);
    }, "Photo updated");
  };

  const removePhoto = () => run("photo", async () => setUser((await api.del("/api/me/avatar")).user), "Photo removed");
  const disconnect = (p) => run(p.id, async () => {
    await api.del(`/api/auth/oauth/${p.id}`);
    setSocial((list) => list.filter((s) => s.provider !== p.id));
  }, `${p.label} disconnected`);

  const linked = new Map(social.map((s) => [s.provider, s]));

  return (
    <div className="page screen">
      <header className="topbar">
        <button className="icon-btn" onClick={onBack} aria-label="Back">←</button>
        <h1 className="page-title">My account</h1>
      </header>

      <section className="card account-photo">
        <Avatar user={user} className="huge" />
        <div className="stack tight grow">
          <h2>{user.name}</h2>
          <button className="link small" onClick={onViewProfile}>See my profile page</button>
          <div className="row wrap">
            <Button type="button" className="small cyan" busy={busy === "photo"} onClick={() => fileInput.current.click()}>
              {user.avatar_url ? "Change photo" : "Add a photo"}
            </Button>
            {user.avatar_url && <button className="link danger small" disabled={!!busy} onClick={removePhoto}>Remove</button>}
          </div>
          <input ref={fileInput} type="file" accept="image/*" hidden onChange={pickPhoto} />
        </div>
      </section>
      <ErrorText nonce={nonce}>{error}</ErrorText>

      {!form ? !error && <Skeleton h={360} r={22} /> : (
        <form className="card stack" onSubmit={save}>
          <Field label="Full name"><input value={form.full_name} onChange={set("full_name")} maxLength={80} autoComplete="name" /></Field>
          <Field label="Phone number" hint="Only you can see this.">
            <input type="tel" value={form.phone} onChange={set("phone")} maxLength={40} autoComplete="tel" placeholder="+40 712 345 678" />
          </Field>
          <Field label="City"><input value={form.city} onChange={set("city")} maxLength={60} autoComplete="address-level2" /></Field>
          <Field label="About you" hint="Friends see your full name, city and this text.">
            <textarea value={form.bio} onChange={set("bio")} maxLength={200} rows={3} />
          </Field>
          <Button className="primary block" busy={busy === "save"}>Save profile</Button>
        </form>
      )}

      {providers.length > 0 && form && (
        <section className="stack">
          <h2 className="section-title">Connected accounts</h2>
          {providers.filter((p) => linked.has(p.id)).map((p) => (
            <div key={p.id} className="person">
              <div className="grow"><b>{p.label}</b><div className="muted small">{linked.get(p.id).display_name || "Connected"}</div></div>
              <Button className="small" busy={busy === p.id} onClick={() => disconnect(p)}>Disconnect</Button>
            </div>
          ))}
          <SocialButtons providers={providers.filter((p) => !linked.has(p.id))} verb="Connect" />
        </section>
      )}

      <section className="stack">
        <h2 className="section-title">Password</h2>
        {showPassword
          ? <div className="card"><ChangePasswordForm submitLabel={user.has_password ? undefined : "Set password"} onDone={() => setShowPassword(false)} /></div>
          : <button className="btn" onClick={() => setShowPassword(true)}>{user.has_password ? "Change password" : "Set a password"}</button>}
        <button className="btn danger" onClick={logout}>Sign out</button>
      </section>
    </div>
  );
}
