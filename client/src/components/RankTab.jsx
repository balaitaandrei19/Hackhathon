import { useEffect, useState } from "react";
import { api } from "../api.js";

/** Tab-ul „Rank”: podiumul, restul clasamentului și pozele aprobate recent. */
export default function RankTab({ ev, user }) {
  const [feed, setFeed] = useState([]);

  useEffect(() => {
    api.get(`/api/events/${ev.id}/feed`).then(setFeed).catch(() => {});
  }, [ev.id, ev.leaderboard]);

  const board = ev.leaderboard;
  const podium = [board[1], board[0], board[2]]; // locul 2, 1, 3 (cel mai înalt la mijloc)
  const myIndex = board.findIndex((p) => p.id === user.id);

  return (
    <div className="scroll-pane">
      <div className="podium">
        {podium.map((p, i) => p && (
          <div key={p.id} className={`podium-step p${[2, 1, 3][i]} ${p.id === user.id ? "me" : ""}`}>
            <div className="avatar">{p.name[0].toUpperCase()}</div>
            <b>{p.name}</b>
            <small>{p.points} pts</small>
            <div className="step">{[2, 1, 3][i]}</div>
          </div>
        ))}
      </div>
      {board.length === 0 && <div className="empty">No one on the board yet. Complete a quest to claim #1!</div>}
      <ol className="lb">
        {board.slice(3).map((p, i) => (
          <li key={p.id} className={p.id === user.id ? "me" : ""}>
            <span className="lb-rank">{i + 4}</span>
            <span className="lb-name">{p.name}</span>
            <span className="muted small">{p.quests} quests</span>
            <b>{p.points}</b>
          </li>
        ))}
      </ol>
      {myIndex === -1 && <div className="muted small center">You're not ranked yet ({ev.my_points} pts).</div>}

      <h3 className="section-title">Live proof feed</h3>
      <div className="feed">
        {feed.filter((f) => f.image).map((f, i) => (
          <figure key={i}>
            <img src={f.image} alt={`${f.user}: ${f.challenge}`} loading="lazy" />
            <figcaption>
              <b>{f.user}</b> · {f.challenge} <span>+{f.points}</span>
            </figcaption>
          </figure>
        ))}
        {!feed.some((f) => f.image) && <div className="muted small">Verified quest photos will appear here.</div>}
      </div>
    </div>
  );
}
