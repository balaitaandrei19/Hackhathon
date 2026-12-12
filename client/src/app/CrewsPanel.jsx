import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { ago } from "../admin/logText.js";
import Avatar from "../ui/Avatar.jsx";
import { Button, CountUp, Empty, ErrorText, Skeleton, stagger } from "../ui/bits.jsx";
import { ProfileLink } from "./profile-link.jsx";
import Sheet from "../ui/Sheet.jsx";
import { useToast } from "../ui/Toasts.jsx";

const REFRESH_MS = 20000;

/**
 * Echipele de la festival: invitațiile tale, echipa ta (membri, punct de întâlnire, invitații)
 * sau formularul de creare, apoi clasamentul echipelor.
 */
export default function CrewsPanel({ ev, onView, onPickMeet, onChange }) {
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);
  const [inviting, setInviting] = useState(false);

  const load = useCallback(
    () => api.get(`/api/events/${ev.id}/crews`).then((d) => { setData(d); setError(""); }),
    [ev.id]
  );
  const fail = (err) => { setError(err.message); setNonce((n) => n + 1); };

  // La deschidere, când se schimbă clasamentul (cineva a câștigat puncte) și periodic.
  useEffect(() => { load().catch(fail); }, [load, ev.leaderboard]);
  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === "visible" && load().catch(() => {}), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  /** Rulează o acțiune, arată mesajul, reîncarcă echipele și anunță harta (invitații, punct de întâlnire). */
  async function act(key, fn, message) {
    setBusy(key);
    setError("");
    try {
      const res = await fn();
      if (message) toast(typeof message === "function" ? message(res) : message[0], { icon: message[1], kind: "ok" });
      await load();
      onChange?.();
      return res;
    } catch (err) {
      fail(err);
      return null;
    } finally {
      setBusy(null);
    }
  }

  if (!data) return error ? <ErrorText nonce={nonce}>{error}</ErrorText> : <><Skeleton h={150} r={22} /><Skeleton h={60} /></>;

  const base = `/api/events/${ev.id}/crews`;
  const { mine, invites, board } = data;

  return (
    <>
      {invites.map((c) => (
        <div key={c.id} className="card crew-invite">
          <span className="crew-emoji">{c.emoji}</span>
          <div className="grow">
            <b>{c.name}</b>
            <div className="muted small">{c.invited_by ? `${c.invited_by} invited you` : "You're invited"} · {c.members} {c.members === 1 ? "member" : "members"}</div>
          </div>
          <div className="row">
            <Button className="primary small" busy={busy === `join${c.id}`} disabled={!!busy}
              onClick={() => act(`join${c.id}`, () => api.post(`${base}/${c.id}/join`), [`You joined ${c.name}!`, c.emoji])}>
              Join
            </Button>
            <button className="link muted small" disabled={!!busy}
              onClick={() => act(`decline${c.id}`, () => api.del(`${base}/${c.id}/members/${user.id}`), ["Invite declined", "👋"])}>
              Decline
            </button>
          </div>
        </div>
      ))}

      <ErrorText nonce={nonce}>{error}</ErrorText>

      {mine
        ? <MyCrew crew={mine} meId={user.id} busy={busy} act={act} base={base} total={board.length} onInvite={() => { setError(""); setInviting(true); }} onPickMeet={() => onPickMeet(mine)} />
        : <CreateCrew emojis={data.emojis} max={data.max} busy={busy} act={act} base={base} />}

      <h3 className="section-title">🏴 Crew ranking</h3>
      {board.length === 0 && <Empty icon="🤝">No crews yet. Be the first one!</Empty>}
      <ol className="lb stagger">
        {board.map((c, i) => (
          <li key={c.id} style={{ ...stagger(i), "--w": `${(c.points * 100) / (board[0].points || 1)}%` }} className={c.id === mine?.id ? "me" : ""}>
            <span className="lb-rank">{i + 1}</span>
            <span className="crew-emoji sm">{c.emoji}</span>
            <span className="lb-name">{c.name}</span>
            <span className="muted small">{c.members} 👤</span>
            <b>{c.points}</b>
          </li>
        ))}
      </ol>

      {inviting && mine && (
        <InviteSheet
          crew={mine}
          friends={data.friends}
          busy={busy}
          error={error}
          nonce={nonce}
          onClose={() => setInviting(false)}
          onFindFriends={() => onView("friends")}
          onInvite={(f) => act(`inv${f.id}`, () => api.post(`${base}/${mine.id}/invites`, { user_id: f.id }), [`Invite sent to ${f.name}`, "📨"])}
        />
      )}
    </>
  );

}

function MyCrew({ crew, meId, busy, act, base, total, onInvite, onPickMeet }) {
    return (
    <section className="card glow crew-card">
      <div className="crew-head">
        <span className="crew-emoji big">{crew.emoji}</span>
        <div className="grow">
          <div className="eyebrow">Your crew</div>
          <h2 className="ellipsis">{crew.name}</h2>
          <div className="muted small">#{crew.rank} of {total} · {crew.members.length} {crew.members.length === 1 ? "member" : "members"}</div>
        </div>
        <div className="crew-pts"><b><CountUp value={crew.points} /></b><small>pts</small></div>
      </div>

      <div className="crew-members">
        {crew.members.map((m) => (
          <div key={m.id} className={`crew-member ${m.id === meId ? "me" : ""}`}>
            <ProfileLink user={m} className="grow"><Avatar user={m} className="sm" /><span className="ellipsis">{m.name}{m.id === meId && <span className="muted"> (you)</span>}</span></ProfileLink>
            <b className="crew-member-pts">{m.points}</b>
          </div>
        ))}
        {crew.invited.map((m) => (
          <div key={m.id} className="crew-member invited">
            <ProfileLink user={m} className="grow"><Avatar user={m} className="sm" /><span className="ellipsis">{m.name} <span className="muted small">· invited</span></span></ProfileLink>
            <button className="link muted small" disabled={!!busy} aria-label={`Cancel invite for ${m.name}`}
              onClick={() => act(`cancel${m.id}`, () => api.del(`${base}/${crew.id}/members/${m.id}`), ["Invite cancelled", "✕"])}>
              Cancel
            </button>
          </div>
        ))}
      </div>

      <div className="crew-meet">
        {crew.meet ? (
          <>
            <span className="meet-dot">🚩</span>
            <div className="grow">
              <b>{crew.meet.label}</b>
              <div className="muted small">set by {crew.meet.by || "a member"} · {ago(crew.meet.at)}</div>
            </div>
            <button className="btn small" disabled={!!busy} onClick={onPickMeet}>Move</button>
            <button className="link muted small" disabled={!!busy}
              onClick={() => act("unmeet", () => api.del(`${base}/${crew.id}/meet`), ["Meet point cleared", "🧹"])}>
              Clear
            </button>
          </>
        ) : (
          <>
            <span className="meet-dot">🚩</span>
            <div className="grow muted small">Lost in the crowd? Drop a flag where your crew should meet.</div>
            <button className="btn small cyan" disabled={!!busy} onClick={onPickMeet}>Set on map</button>
          </>
        )}
      </div>

      <div className="row">
        <button className="btn primary grow" disabled={!!busy || crew.slots <= 0} onClick={onInvite}>
          ＋ Invite friends {crew.slots > 0 ? `(${crew.slots} ${crew.slots === 1 ? "spot" : "spots"})` : "(full)"}
        </button>
        <button className="btn ghost danger" disabled={!!busy}
          onClick={() => {
            const last = crew.members.length === 1;
            if (!confirm(last ? `You're the last one in ${crew.name}. Leaving deletes the crew. Leave?` : `Leave ${crew.name}? Your points leave with you.`)) return;
            act("leave", () => api.del(`${base}/${crew.id}/members/${meId}`), [last ? `${crew.name} was disbanded` : `You left ${crew.name}`, "👋"]);
          }}>
          Leave
        </button>
      </div>
    </section>
  );
}

function CreateCrew({ emojis, max, busy, act, base }) {
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState(emojis[0]);
  const trimmed = name.trim();

  return (
    <form
      className="card glow crew-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (trimmed.length >= 2) act("create", () => api.post(base, { name: trimmed, emoji }), [`${trimmed} is ready. Invite your friends!`, emoji]);
      }}
    >
      <div>
        <div className="eyebrow">Squad up</div>
        <h2>Start a crew</h2>
        <p className="muted small">Team up with up to {max - 1} friends: every point you score counts for the whole crew.</p>
      </div>
      <div className="emoji-row" role="radiogroup" aria-label="Crew emoji">
        {emojis.map((x) => (
          <button key={x} type="button" role="radio" aria-checked={x === emoji} className={`emoji-opt ${x === emoji ? "on" : ""}`} onClick={() => setEmoji(x)}>{x}</button>
        ))}
      </div>
      <div className="row">
        <input className="input grow" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder="Crew name" aria-label="Crew name" />
        <Button className="primary" busy={busy === "create"} disabled={!!busy || trimmed.length < 2}>Create</Button>
      </div>
    </form>
  );
}

function InviteSheet({ crew, friends, busy, error, nonce, onClose, onInvite, onFindFriends }) {
  const STATE = { here: null, taken: "In another crew" };
  return (
    <Sheet onClose={onClose} label="Invite friends">
      <div>
        <div className="eyebrow">{crew.emoji} {crew.name}</div>
        <h2>Invite friends</h2>
      </div>
      <p className="muted small">{crew.slots > 0 ? `${crew.slots} ${crew.slots === 1 ? "spot" : "spots"} left.` : "Your crew is full."} Only friends can join your crew.</p>
      <ErrorText nonce={nonce}>{error}</ErrorText>
      {friends.length === 0 && (
        <Empty icon="👋">
          No friends yet.{" "}
          <button className="link" onClick={onFindFriends}>Find friends</button>
        </Empty>
      )}
      <div className="stack tight">
        {friends.map((f) => {
          const status = f.state === "here"
            ? (crew.members.some((m) => m.id === f.id) ? "In your crew" : "Invited")
            : STATE[f.state];
          return (
            <div key={f.id} className="person">
              <Avatar user={f} />
              <b className="grow person-name">{f.name}</b>
              {status
                ? <span className="muted small">{status}</span>
                : <Button className="primary small" busy={busy === `inv${f.id}`} disabled={!!busy || crew.slots <= 0} onClick={() => onInvite(f)}>Invite</Button>}
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}
