import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { formatTime } from "../lib/format.js";
import { Button, Empty, Skeleton, StatusPill, stagger } from "../ui/bits.jsx";
import FestivalForm from "../ui/FestivalForm.jsx";
import RedeemBox from "../ui/RedeemBox.jsx";
import { useToast } from "../ui/Toasts.jsx";
import LineupEditor from "../partners/LineupEditor.jsx";
import AdminQuest from "./AdminQuest.jsx";

const Map3DEditor = lazy(() => import("../map3d/Map3DEditor.jsx"));

/** Toate festivalurile, cu status; adminul poate publica direct unul nou. */
export default function Festivals({ go }) {
  const toast = useToast();
  const [list, setList] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [lineupFor, setLineupFor] = useState(null); // festivalul al cărui program îl editez
  const [map3dFor, setMap3dFor] = useState(null); // festivalul a cărui hartă 3D o editez
  const [questFor, setQuestFor] = useState(null); // festivalul la care adaug o provocare
  const load = useCallback(() => api.get("/api/admin/events").then(setList).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);

  async function create(body) {
    await api.post("/api/admin/events", body);
    toast("Festival published", { icon: "🎪", kind: "ok" });
    setShowForm(false);
    load();
  }

  return (
    <div className="console-view screen">
      <div className="console-head">
        <div>
          <div className="eyebrow">Festivals</div>
          <h1 className="console-title">On the map</h1>
          <p className="muted small">Only approved festivals are visible in the app.</p>
        </div>
        <Button className={showForm ? "ghost" : "primary"} onClick={() => setShowForm((s) => !s)}>{showForm ? "Close" : "＋ New festival"}</Button>
      </div>
      {showForm && <FestivalForm submitLabel="Publish now" onSubmit={create} onCancel={() => setShowForm(false)} />}
      {!list && <Skeleton h={240} />}
      {list?.length === 0 && <Empty icon="🎪">No festivals yet.</Empty>}
      {list?.length > 0 && (
        <div className="card flat table-wrap">
          <table className="table">
            <thead><tr><th>Festival</th><th>Status</th><th>Organizer</th><th>Starts</th><th>Quests</th><th>3D map</th></tr></thead>
            <tbody className="stagger">
              {list.map((e, i) => (
                <tr key={e.id} style={stagger(i)}>
                  <td><b>{e.emoji} {e.name}</b><div className="tiny muted">{e.kind} · {e.venue || "no venue"}</div>{e.review_note && <div className="tiny muted">Note: {e.review_note}</div>}</td>
                  <td>
                    <StatusPill status={e.status} />
                    {e.status === "pending" && <div><button className="link tiny" onClick={() => go("queue")}>review →</button></div>}
                  </td>
                  <td>{e.organizer_name || <span className="dim">—</span>}</td>
                  <td className="small">{e.starts_at ? formatTime(e.starts_at) : <span className="dim">—</span>}</td>
                  <td>
                    <b>{e.challenge_count}</b>
                    {e.status === "approved" && <div><button className="link tiny" onClick={() => setQuestFor(e.id)}>＋ quest</button></div>}
                    {e.status !== "rejected" && <div><button className="link tiny" onClick={() => setLineupFor(e)}>line-up</button></div>}
                  </td>
                  <td className="small">
                    {e.has_map3d ? <StatusPill status="approved" /> : <span className="dim">2D only</span>}
                    {e.map3d_status === "pending" && <div><button className="link tiny" onClick={() => go("queue")}>proposal: review →</button></div>}
                    {e.status !== "rejected" && <div><button className="link tiny" onClick={() => setMap3dFor(e.id)}>{e.has_map3d ? "edit" : "＋ add"}</button></div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <RedeemBox />
      {lineupFor && <LineupEditor ev={lineupFor} onClose={() => setLineupFor(null)} onChanged={load} />}
      {map3dFor && (
        <Suspense fallback={null}>
          <Map3DEditor eventId={map3dFor} onClose={() => setMap3dFor(null)} onSaved={() => { setMap3dFor(null); load(); }} />
        </Suspense>
      )}
      {questFor && (
        <AdminQuest
          eventId={questFor}
          onClose={() => setQuestFor(null)}
          onCreated={() => {
            setQuestFor(null);
            toast("Quest published", { icon: "🚀", kind: "ok" });
            load();
          }}
        />
      )}
    </div>
  );
}
