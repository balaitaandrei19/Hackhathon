import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { formatTime } from "../lib/format.js";
import { Link } from "../router.jsx";
import { AddQuestFor } from "./AdminPartners.jsx";
import { ChangePasswordForm } from "../ui/ChangePassword.jsx";
import { Button, CountUp, Empty, Skeleton, StatusPill, stagger } from "../ui/bits.jsx";
import FestivalForm from "../ui/FestivalForm.jsx";
import { MiniMap } from "../ui/MapPicker.jsx";
import RedeemBox from "../ui/RedeemBox.jsx";
import { useToast } from "../ui/Toasts.jsx";

const Map3DEditor = lazy(() => import("../map3d/Map3DEditor.jsx"));

/** Portalul partenerului: cifre, festivalurile proprii (cu aprobare), provocările lui și contul.
 * Cu `partner`, adminul lucrează în portalul acelui partener (vezi AdminPartners). */
export default function PartnerPortal({ partner }) {
  const { user: me, logout } = useAuth();
  const user = partner || me;
  const asAdmin = !!partner;
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const load = useCallback(() => api.get(`/api/portal/me${partner ? `?partner=${partner.id}` : ""}`).then(setData).catch((e) => setError(e.message)), [partner?.id]);
  useEffect(() => { load(); }, [load]);

  const organizer = user.role === "organizer";
  const live = data?.events.filter((e) => e.status === "approved") ?? [];

  async function requestFestival(body) {
    if (asAdmin) {
      await api.post("/api/admin/events", { ...body, organizer_id: partner.id }); // adminul nu mai are nevoie de aprobare
      toast("Festival published", { icon: "🎪", kind: "ok" });
    } else {
      await api.post("/api/events", body);
      toast("Festival sent for approval", { icon: "⏳", kind: "ok" });
    }
    setShowForm(false);
    load();
  }

  return (
    <div className="console-page screen">
      <header className="console-top">
        <div className="row">
          <div className="org-mark">{(user.org_name || user.name)[0].toUpperCase()}</div>
          <div>
            <div className="eyebrow">Partner portal</div>
            <h1 className="console-title">{user.org_name || user.name}</h1>
          </div>
        </div>
        <div className="row wrap">
          <span className={`pill ${user.role}`}>{user.role}</span>
          {!asAdmin && <Link to="/" className="btn small cyan">Open the app ↗</Link>}
          {!asAdmin && <button className="btn small ghost" onClick={logout}>Sign out</button>}
        </div>
      </header>

      {error && <div className="error">{error}</div>}

      <section className="stat-grid stagger">
        {[
          ["🎪", organizer ? "Live festivals" : "Festivals", organizer ? live.length : "—"],
          ["🎯", "Your live quests", data?.stats.quests],
          ["📸", "Completions", data?.stats.completions],
          ["🔥", "Best hype", live.length ? Math.max(...live.map((e) => e.hype ?? 0)) : null],
        ].map(([icon, label, value], i) => (
          <div key={label} className="stat-card card" style={stagger(i)}>
            <span className="stat-ico">{icon}</span>
            <b>{data ? (typeof value === "number" ? <CountUp value={value} /> : value ?? "–") : "…"}</b>
            <small>{label}</small>
          </div>
        ))}
      </section>

      {organizer ? (
        <section className="stack">
          <div className="row spread wrap">
            <h2 className="section-title">Your festivals</h2>
            <Button className={showForm ? "ghost" : "primary"} onClick={() => setShowForm((s) => !s)}>
              {showForm ? "Close" : asAdmin ? "＋ New festival" : "＋ Request a festival"}
            </Button>
          </div>
          {showForm && (
            <>
              {!asAdmin && <div className="notice small">An admin reviews every new festival. It shows up in the app as soon as it's approved.</div>}
              <FestivalForm submitLabel={asAdmin ? "Publish now" : "Send for approval"} onSubmit={requestFestival} onCancel={() => setShowForm(false)} />
            </>
          )}
          {!data && <div className="cards"><Skeleton h={260} r={22} /><Skeleton h={260} r={22} /></div>}
          {data?.events.length === 0 && !showForm && <Empty icon="🎪">No festivals yet. Request your first one — an admin will review it.</Empty>}
          <div className="cards stagger">
            {data?.events.map((e, i) => <FestivalCard key={e.id} ev={e} style={stagger(i)} asAdmin={asAdmin} onChanged={load} />)}
          </div>
        </section>
      ) : !asAdmin && (
        <div className="notice">
          ◆ <b>Sponsors</b> create branded quests right on the festival map: open the app, pick an event and tap <b>＋ Quest</b>.
          Rewards you attach appear in fans' wallets when they complete the quest.
        </div>
      )}

      <RedeemBox />

      <section className="stack">
        <h2 className="section-title">Your quests</h2>
        {asAdmin && <AddQuestFor partner={partner} onCreated={load} />}
        {data?.challenges.length === 0 && <Empty icon="🎯">Quests you create in the app show up here with live completion counts.</Empty>}
        {data?.challenges.length > 0 && (
          <div className="card flat table-wrap">
            <table className="table">
              <thead><tr><th>Quest</th><th>Festival</th><th>Status</th><th>Done</th></tr></thead>
              <tbody>
                {data.challenges.map((c) => (
                  <tr key={c.id}>
                    <td><b>{c.title}</b>{c.reward && <div className="tiny muted">🎁 {c.reward}{c.reward_stock != null && ` · ${c.won} of ${c.reward_stock} won`}{c.reward_claimable && ` · ${c.claimed} handed out`}</div>}</td>
                    <td className="muted">{c.event_name}</td>
                    <td><StatusPill status={c.status} /></td>
                    <td><b>{c.completions}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {!asAdmin && <section className="stack">
        <h2 className="section-title">Account</h2>
        <div className="card flat stack account-card">
          <div className="small muted">Signed in as <b>{user.name}</b>. Sessions last 30 days on this device.</div>
          {showPassword ? <ChangePasswordForm onDone={() => setShowPassword(false)} /> : (
            <button className="btn ghost" onClick={() => setShowPassword(true)}>🔒 Change password</button>
          )}
        </div>
      </section>}
    </div>
  );
}

function FestivalCard({ ev, style, asAdmin, onChanged }) {
  const toast = useToast();
  const [stage, setStage] = useState("");
  const [kind, setKind] = useState("artist");
  const [busy, setBusy] = useState(false);
  const [edit3d, setEdit3d] = useState(false);

  async function addStage(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/api/events/${ev.id}/sub-events`, { name: stage, kind });
      toast(`Added “${stage}” to the lineup`, { icon: "🎤", kind: "ok" });
      setStage("");
      onChanged();
    } catch (err) {
      toast(err.message, { icon: "⚠️", kind: "err" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`fest-card card ${ev.status}`} style={style}>
      <div className="row spread">
        <h3>{ev.emoji} {ev.name}</h3>
        <StatusPill status={ev.status} />
      </div>
      <div className="muted small">📍 {ev.venue || "No venue"} · 🗓 {ev.starts_at ? formatTime(ev.starts_at) : "no dates"}</div>
      <MiniMap lat={ev.lat} lng={ev.lng} emoji={ev.emoji} />
      {ev.review_note && <div className="notice small">Admin: “{ev.review_note}”</div>}
      {ev.status === "pending" && <div className="small muted">⏳ Waiting for an admin to approve it. {asAdmin && <Link to="/admin#queue">Review it →</Link>}</div>}
      <div className="mini-stats">
        <span><b>{ev.sub_event_count}</b> stages/artists</span>
        <span><b>{ev.challenge_count}</b> quests</span>
        <span><b>{ev.completions}</b> completions</span>
        {ev.hype != null && <span><b>{ev.hype}</b> hype</span>}
      </div>
      {ev.status !== "rejected" && (
        <form className="row" onSubmit={addStage}>
          <input className="input grow" value={stage} onChange={(e) => setStage(e.target.value)} placeholder="Add an artist, stage or panel" maxLength={80} required />
          <select className="input auto" value={kind} onChange={(e) => setKind(e.target.value)}>
            {["artist", "stage", "panel", "workshop", "food"].map((k) => <option key={k}>{k}</option>)}
          </select>
          <Button className="small" busy={busy}>Add</Button>
        </form>
      )}
      {ev.status !== "rejected" && (
        <div className="row spread wrap small">
          <span>🧊 3D map: <b>{ev.map3d_status === "pending" ? (ev.has_map3d ? "new version waiting for approval" : "waiting for approval") : ev.has_map3d ? "live" : ev.map3d_status === "rejected" ? "declined" : "none"}</b></span>
          <button type="button" className="btn tiny" onClick={() => setEdit3d(true)}>{ev.map3d_status === "pending" || ev.has_map3d ? "Edit" : asAdmin ? "Add" : "Propose one"}</button>
          {ev.map3d_status === "rejected" && ev.map3d_note && <div className="muted">Admin: “{ev.map3d_note}”</div>}
        </div>
      )}
      {edit3d && (
        <Suspense fallback={null}>
          <Map3DEditor eventId={ev.id} onClose={() => setEdit3d(false)} onSaved={() => { setEdit3d(false); onChanged(); }} />
        </Suspense>
      )}
      {ev.status === "approved" && !asAdmin && <Link to={`/?event=${ev.id}&tab=map`} className="btn small cyan">Open in the app →</Link>}
    </div>
  );
}
