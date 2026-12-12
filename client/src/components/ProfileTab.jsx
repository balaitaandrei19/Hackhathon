import { useEffect, useState } from "react";
import { api } from "../api.js";

const POINTS_PER_LEVEL = 200;

/** Tab-ul „Me”: nivelul, recompensele câștigate și pozele trimise la acest eveniment. */
export default function ProfileTab({ user, eventId }) {
  const [me, setMe] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/api/me").then(setMe).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="scroll-pane"><div className="error">{error}</div></div>;
  if (!me) return <div className="scroll-pane muted">Loading…</div>;

  const level = Math.floor(me.points / POINTS_PER_LEVEL) + 1;
  const progress = ((me.points % POINTS_PER_LEVEL) * 100) / POINTS_PER_LEVEL; // % din nivelul curent
  const here = me.completed.filter((s) => s.event_id === eventId);

  return (
    <div className="scroll-pane">
      <div className="profile-head">
        <div className="avatar big">{user.name[0].toUpperCase()}</div>
        <div>
          <h2>{user.name}</h2>
          <div className="muted small">{user.role}{user.org_name ? ` · ${user.org_name}` : ""}</div>
        </div>
      </div>

      <div className="level">
        <div className="row spread">
          <b>Level {level}</b>
          <span>{me.points} pts total</span>
        </div>
        <div className="bar"><div style={{ width: `${progress}%` }} /></div>
        <small className="muted">{POINTS_PER_LEVEL - (me.points % POINTS_PER_LEVEL)} pts to level {level + 1}</small>
      </div>

      <h3 className="section-title">🎁 Rewards wallet</h3>
      {me.rewards.length === 0 && (
        <div className="muted small">Complete official or sponsored quests with a 🎁 to unlock rewards.</div>
      )}
      {me.rewards.map((r) => (
        <div key={r.id} className="reward-ticket">
          <div>
            <b>{r.reward}</b>
            <div className="muted small">{r.title} · {r.event_name}</div>
          </div>
          <code>QM-{String(r.id).padStart(5, "0")}</code>
        </div>
      ))}

      <h3 className="section-title">Your quests here</h3>
      {here.length === 0 && <div className="muted small">No submissions yet.</div>}
      <div className="history">
        {here.map((s) => (
          <div key={s.id} className={`hist ${s.status}`}>
            {s.image_path && <img src={s.image_path} alt="" />}
            <div>
              <b>{s.title}</b>
              <div className="small">
                {s.status === "approved" ? `✅ +${s.points_awarded}` : s.status === "pending_review" ? "⏳ in review" : "❌ rejected"}
              </div>
              <div className="muted small">{s.reason}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
