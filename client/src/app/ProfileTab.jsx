import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { levelOf, levelProgress, POINTS_PER_LEVEL } from "../constants.js";
import Avatar from "../ui/Avatar.jsx";
import RewardQr from "../ui/RewardQr.jsx";
import ShareButtons from "../ui/ShareButtons.jsx";
import { CountUp, Skeleton, stagger } from "../ui/bits.jsx";

/** Tab-ul „Me”: nivelul, recompensele, pozele trimise la acest eveniment și contul. */
export default function ProfileTab({ eventId, onView }) {
  const { user, logout } = useAuth();
  const [me, setMe] = useState(null);
  const [error, setError] = useState("");
  const [qrFor, setQrFor] = useState(null); // premiul al cărui QR e deschis

  const load = () => api.get("/api/me").then(setMe).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  if (error) return <div className="scroll-pane"><div className="error">{error}</div></div>;
  if (!me) return <div className="scroll-pane stack"><Skeleton h={90} /><Skeleton h={120} /><Skeleton h={80} /></div>;

  const level = levelOf(me.points);
  const here = me.completed.filter((s) => s.event_id === eventId);

  return (
    <div className="scroll-pane">
      <div className="profile-head card glow">
        <Avatar user={user} className="big" />
        <div className="grow">
          <h2>{user.name}</h2>
          <div className="row wrap small">
            <span className={`pill ${user.role}`}>{user.role}</span>
            {user.org_name && <span className="muted">{user.org_name}</span>}
          </div>
        </div>
        <div className="level-badge"><small>LVL</small><b>{level}</b></div>
      </div>

      <div className="grid2">
        <button className="btn" onClick={() => onView("account")}>👤 My account</button>
        <button className="btn" onClick={() => onView("friends")}>👥 Friends</button>
      </div>

      <div className="level card flat">
        <div className="row spread">
          <b>Level {level}</b>
          <span><b><CountUp value={me.points} /></b> pts total</span>
        </div>
        <div className="xp-bar big"><i style={{ width: `${levelProgress(me.points)}%` }} /></div>
        <small className="muted">{POINTS_PER_LEVEL - (me.points % POINTS_PER_LEVEL)} pts to level {level + 1}</small>
      </div>

      <h3 className="section-title">🎁 Rewards wallet</h3>
      {me.rewards.length === 0 && <div className="muted small">Complete official or sponsored quests with a 🎁 to unlock rewards.</div>}
      <div className="stack stagger">
        {me.rewards.map((r, i) => {
          const open = r.reward_claimable && !r.claimed_at ? () => setQrFor(r.id) : null;
          const Tag = open ? "button" : "div"; // premiul neridicat e apăsabil cu totul
          return (
            <Tag key={r.id} className="reward-ticket" style={stagger(i)} {...(open && { type: "button", onClick: open })}>
              <div>
                <b>{r.reward}</b>
                <div className="muted small">{r.title} · {r.event_name}</div>
              </div>
              {!r.reward_claimable ? <code>QM-{String(r.id).padStart(5, "0")}</code>
                : r.claimed_at ? <span className="pill approved">✓ Claimed</span>
                : <span className="btn small primary">Show QR</span>}
            </Tag>
          );
        })}
      </div>

      {qrFor && <RewardQr submissionId={qrFor} onClose={() => { setQrFor(null); load(); }} />}

      <h3 className="section-title">Your quests here</h3>
      {here.length === 0 && <div className="muted small">No submissions yet.</div>}
      <div className="history stagger">
        {here.map((s, i) => (
          <div key={s.id} className={`hist ${s.status}`} style={stagger(i)}>
            {s.image_path && <img src={s.image_path} alt="" />}
            <div className="grow">
              <b>{s.title}</b>
              <div className="small">
                {s.status === "approved" ? `✅ +${s.points_awarded}` : s.status === "pending_review" ? "⏳ in review" : "❌ rejected"}
              </div>
              <div className="muted small">{s.reason}</div>
              {s.status === "approved" && (
                <ShareButtons small quest={s} eventName={s.event_name} points={s.points_awarded} photo={s.image_path || null} submissionId={s.id} />
              )}
            </div>
          </div>
        ))}
      </div>

      <h3 className="section-title">Account</h3>
      <div className="card flat stack">
        <div className="row spread">
          <span className="small muted">Signed in on this device. You'll stay signed in for 30 days.</span>
        </div>
        <button className="btn danger" onClick={logout}>⎋ Sign out</button>
      </div>
    </div>
  );
}
