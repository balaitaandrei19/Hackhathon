import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import Avatar from "../ui/Avatar.jsx";
import { CountUp, Empty, Segmented, Skeleton, stagger } from "../ui/bits.jsx";
import CrewsPanel from "./CrewsPanel.jsx";
import { ProfileLink } from "./profile-link.jsx";

/**
 * Tab-ul „Rank”: clasamentul tuturor (podium + listă), al prietenilor sau al echipelor,
 * apoi pozele aprobate recent.
 */
export default function RankTab({ ev, invites = 0, onView, onPickMeet, onCrewChange }) {
  const { user } = useAuth();
  const [feed, setFeed] = useState([]);
  // Ai o invitație în echipă: deschidem direct echipele.
  const [scope, setScope] = useState(() => (invites > 0 ? "crews" : "all"));

  useEffect(() => {
    api.get(`/api/events/${ev.id}/feed`).then(setFeed).catch(() => {});
  }, [ev.id, ev.leaderboard]);

  return (
    <div className="scroll-pane">
      <Segmented
        label="Ranking"
        value={scope}
        onChange={setScope}
        options={[
          { value: "all", label: "🌍 Everyone" },
          { value: "friends", label: "👥 Friends" },
          { value: "crews", label: <>🏴 Crews{invites > 0 && <span className="badge seg-badge">{invites}</span>}</> },
        ]}
      />

      <div key={scope} className="stack rank-pane">
        {scope === "all" && <EveryoneBoard ev={ev} user={user} />}
        {scope === "friends" && <FriendsBoard ev={ev} user={user} onView={onView} />}
        {scope === "crews" && <CrewsPanel ev={ev} onView={onView} onPickMeet={onPickMeet} onChange={onCrewChange} />}
      </div>

      <h3 className="section-title"><span className="live-dot" /> Live proof feed</h3>
      <div className="feed stagger">
        {feed.filter((f) => f.image).map((f, i) => (
          <figure key={i} style={stagger(i)}>
            <img src={f.image} alt={`${f.user}: ${f.challenge}`} loading="lazy" />
            <figcaption>
              <ProfileLink user={{ id: f.user_id, name: f.user }}><b>{f.user}</b></ProfileLink> · {f.challenge} <span>+{f.points}</span>
            </figcaption>
          </figure>
        ))}
        {!feed.some((f) => f.image) && <div className="muted small">Verified quest photos will appear here.</div>}
      </div>
    </div>
  );
}

function EveryoneBoard({ ev, user }) {
  const board = ev.leaderboard;
  const podium = [board[1], board[0], board[2]]; // locul 2, 1, 3 (cel mai înalt la mijloc)
  const myIndex = board.findIndex((p) => p.id === user.id);
  const top = board[0]?.points || 1;

  return (
    <>
      {board.length > 0 && (
        <div className="podium">
          {podium.map((p, i) => p && (
            <div key={p.id} className={`podium-step p${[2, 1, 3][i]} ${p.id === user.id ? "me" : ""}`}>
              {i === 1 && <div className="crown">👑</div>}
              <ProfileLink user={p} className="column"><Avatar user={p} /><b className="ellipsis">{p.name}</b></ProfileLink>
              <small><CountUp value={p.points} /> pts</small>
              <div className="step"><span>{[2, 1, 3][i]}</span></div>
            </div>
          ))}
        </div>
      )}
      {board.length === 0 && <Empty icon="🏆">No one on the board yet. Complete a quest to claim #1!</Empty>}
      <ol className="lb stagger">
        {board.slice(3).map((p, i) => (
          <li key={p.id} style={{ ...stagger(i), "--w": `${(p.points * 100) / top}%` }} className={p.id === user.id ? "me" : ""}>
            <span className="lb-rank">{i + 4}</span>
            <ProfileLink user={p} className="lb-name">{p.name}</ProfileLink>
            <span className="muted small">{p.quests} quests</span>
            <b>{p.points}</b>
          </li>
        ))}
      </ol>
      {myIndex === -1 && <div className="muted small center">You're not ranked yet ({ev.my_points} pts). Complete a quest to join the board!</div>}
    </>
  );
}

const pts = (n) => `${n} ${n === 1 ? "pt" : "pts"}`;

/** Tu și prietenii tăi, după punctele de la acest festival (și cei cu 0 puncte). */
function FriendsBoard({ ev, user, onView }) {
  const [board, setBoard] = useState(null);

  useEffect(() => {
    api.get(`/api/events/${ev.id}/friends-board`).then(setBoard).catch(() => setBoard([]));
  }, [ev.id, ev.leaderboard]);

  if (!board) return <><Skeleton h={58} /><Skeleton h={58} /><Skeleton h={58} /></>;
  const top = board[0]?.points || 1;
  const myIndex = board.findIndex((p) => p.id === user.id);

  return (
    <>
      {board.length > 1 && myIndex >= 0 && (
        <div className="friends-standing">
          {myIndex === 0
            ? board[1].points < board[0].points
              ? <>👑 You're leading your friends by {pts(board[0].points - board[1].points)}</>
              : <>⚔️ You're tied for first with <b>{board[1].name}</b></>
            : <>🎯 {pts(board[myIndex - 1].points - board[myIndex].points + 1)} to pass <b>{board[myIndex - 1].name}</b></>}
        </div>
      )}
      <ol className="lb stagger">
        {board.map((p, i) => (
          <li key={p.id} style={{ ...stagger(i), "--w": `${(p.points * 100) / top}%` }} className={p.id === user.id ? "me" : ""}>
            <span className="lb-rank">{i + 1}</span>
            <ProfileLink user={p} className="lb-name"><Avatar user={p} className="sm" /><span className="ellipsis">{p.name}{p.id === user.id && <span className="muted"> (you)</span>}</span></ProfileLink>
            <span className="muted small">{p.quests} quests</span>
            <b>{p.points}</b>
          </li>
        ))}
      </ol>
      {board.length <= 1 && (
        <Empty icon="👥">
          Rankings are more fun with friends.{" "}
          <button className="link" onClick={() => onView("friends")}>Add friends</button>
        </Empty>
      )}
    </>
  );
}
