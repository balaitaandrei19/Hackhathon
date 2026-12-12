import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { levelOf, levelProgress } from "../constants.js";
import Avatar from "../ui/Avatar.jsx";
import { Button, CountUp, Empty, ErrorText, Skeleton, stagger } from "../ui/bits.jsx";
import { useToast } from "../ui/Toasts.jsx";
import { ProfileLink } from "./profile-link.jsx";

const since = (iso) => new Date(iso).toLocaleDateString([], { month: "long", year: "numeric" });

/** Pagina de profil a cuiva: nivel, puncte, prieteni comuni, festivaluri și pozele aprobate. */
export default function ProfilePage({ userId, onBack, onOpenEvent, onEdit }) {
  const toast = useToast();
  const [p, setP] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);

  const load = useCallback(() => api.get(`/api/users/${userId}`).then(setP), [userId]);
  const fail = (err) => { setError(err.message); setNonce((n) => n + 1); };
  useEffect(() => { load().catch(fail); }, [load]);

  async function act(action, message) {
    setBusy(true);
    setError("");
    try {
      const res = await action();
      toast(typeof message === "function" ? message(res) : message, { icon: "👋", kind: "ok" });
      await load();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }
  const drop = (message) => act(() => api.del(`/api/friends/${p.id}`), message);

  const header = (
    <header className="topbar">
      <button className="icon-btn" onClick={onBack} aria-label="Back">←</button>
      <h1 className="page-title">Profile</h1>
    </header>
  );
  if (!p) return <div className="page screen">{header}{error ? <ErrorText>{error}</ErrorText> : <><Skeleton h={240} r={22} /><Skeleton h={160} r={22} /></>}</div>;

  const level = levelOf(p.points);
  return (
    <div className="page screen">
      {header}

      <section className="card glow profile-card">
        <Avatar user={p} className="huge" />
        <div>
          <h2 className="person-name">{p.name}</h2>
          {p.details?.full_name && <div className="person-name">{p.details.full_name}</div>}
          <div className="muted small">
            {[p.role !== "attendee" && (p.org_name || p.role), p.details?.city && `📍 ${p.details.city}`, `Here since ${since(p.created_at)}`].filter(Boolean).join(" · ")}
          </div>
        </div>
        {p.details?.bio && <p className="person-name">{p.details.bio}</p>}

        <div className="hero-stats">
          <div><b><CountUp value={p.points} /></b><small>points</small></div>
          <div><b><CountUp value={p.quests} /></b><small>quests done</small></div>
          <div><b><CountUp value={p.friends} /></b><small>friends</small></div>
        </div>
        <div className="xp">
          <div className="row spread small"><b>Level {level}</b><span className="muted">Level {level + 1}</span></div>
          <div className="xp-bar"><i style={{ width: `${levelProgress(p.points)}%` }} /></div>
        </div>

        {p.relation === "self" && <button className="btn block" onClick={onEdit}>Edit my account</button>}
        {p.relation === null && (
          <Button className="primary block" busy={busy}
            onClick={() => act(() => api.post("/api/friends", { name: p.name }), (r) => (r.status === "friend" ? `You and ${p.name} are now friends` : `Request sent to ${p.name}`))}>
            Add friend
          </Button>
        )}
        {p.relation === "incoming" && (
          <div className="row">
            <Button className="ok grow" busy={busy} onClick={() => act(() => api.post(`/api/friends/${p.id}/accept`), `You and ${p.name} are now friends`)}>Accept request</Button>
            <button className="btn ghost" disabled={busy} onClick={() => drop("Request declined")}>Decline</button>
          </div>
        )}
        {p.relation === "sent" && <div className="row spread small"><span className="muted">Friend request sent</span><button className="link muted" disabled={busy} onClick={() => drop("Request cancelled")}>Cancel request</button></div>}
        {p.relation === "friend" && (
          <div className="row spread small">
            <span className="ok"><b>✓ Friends</b></span>
            <button className="link muted" disabled={busy} onClick={() => confirm(`Remove ${p.name} from your friends?`) && drop(`${p.name} removed`)}>Remove friend</button>
          </div>
        )}
        <ErrorText nonce={nonce}>{error}</ErrorText>
      </section>

      {p.mutual.length > 0 && (
        <section className="stack tight">
          <h2 className="section-title">Mutual friends<span className="pill">{p.mutual.length}</span></h2>
          <div className="mutual-row">
            {p.mutual.map((m) => (
              <ProfileLink key={m.id} user={m} className="mutual"><Avatar user={m} /><small className="ellipsis">{m.name}</small></ProfileLink>
            ))}
          </div>
        </section>
      )}

      <section className="stack tight">
        <h2 className="section-title">Festivals</h2>
        {p.events.length === 0 && <Empty icon="🎪">No quests completed yet.</Empty>}
        {p.events.map((e) => (
          <button key={e.id} type="button" className="person profile-event" onClick={() => onOpenEvent(e.id)}>
            <span className="crew-emoji">{e.emoji}</span>
            <span className="grow"><b>{e.name}</b><small className="muted">{e.quests} {e.quests === 1 ? "quest" : "quests"}</small></span>
            <b className="crew-member-pts">{e.points} pts</b>
          </button>
        ))}
      </section>

      {p.photos.length > 0 && (
        <section className="stack tight">
          <h2 className="section-title">Quest photos</h2>
          <div className="feed stagger">
            {p.photos.map((f, i) => (
              <figure key={f.id} style={stagger(i)}>
                <img src={f.image} alt={`${p.name}: ${f.title}`} loading="lazy" />
                <figcaption><b>{f.title}</b> · {f.event} <span>+{f.points}</span></figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
