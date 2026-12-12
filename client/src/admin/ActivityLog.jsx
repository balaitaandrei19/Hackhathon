import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { Empty, Segmented, Skeleton } from "../ui/bits.jsx";
import { ACTOR_ICON, logDetail, logText, when } from "./logText.js";

const FILTERS = [
  { value: "", label: "All" },
  { value: "accounts", label: "Accounts" },
  { value: "event.", label: "Festivals" },
  { value: "challenge.", label: "Quests" },
  { value: "submission.", label: "Photos" },
];

/** Jurnalul: cine a făcut ce, când și de ce (utilizatori, AI, admin, sistem). */
export default function ActivityLog() {
  const [rows, setRows] = useState(null);
  const [done, setDone] = useState(false);
  const [action, setAction] = useState("");
  const [actor, setActor] = useState("");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");

  const fetchPage = useCallback(async (before) => {
    const params = new URLSearchParams({ limit: "50" });
    if (action) params.set("action", action);
    if (actor) params.set("actor_type", actor);
    if (query) params.set("q", query);
    if (before) params.set("before", before);
    return api.get(`/api/admin/log?${params}`);
  }, [action, actor, query]);

  useEffect(() => {
    let alive = true;
    setRows(null);
    fetchPage().then((r) => { if (alive) { setRows(r); setDone(r.length < 50); } }).catch(() => setRows([]));
    return () => { alive = false; };
  }, [fetchPage]);

  async function more() {
    const r = await fetchPage(rows[rows.length - 1].id);
    setRows((x) => [...x, ...r]);
    setDone(r.length < 50);
  }

  return (
    <div className="console-view screen">
      <div className="console-head">
        <div>
          <div className="eyebrow">Activity log</div>
          <h1 className="console-title">Who did what</h1>
          <p className="muted small">Every decision by people, the AI and admins — newest first.</p>
        </div>
      </div>

      <div className="log-filters">
        <Segmented label="Filter by type" value={action} onChange={setAction} options={FILTERS} />
        <div className="row wrap">
          <select className="input auto" value={actor} onChange={(e) => setActor(e.target.value)} aria-label="Filter by actor">
            <option value="">anyone</option>
            <option value="user">users</option>
            <option value="ai">AI</option>
            <option value="admin">admins</option>
            <option value="system">system</option>
          </select>
          <form className="row grow" onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }}>
            <input className="input grow" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search names, titles, reasons…" />
            <button className="btn small">Search</button>
          </form>
        </div>
      </div>

      {!rows && <Skeleton h={300} />}
      {rows?.length === 0 && <Empty icon="📜">No entries match.</Empty>}
      {rows?.length > 0 && (
        <div className="timeline">
          {rows.map((l, i) => {
            const detail = logDetail(l);
            return (
              <div key={l.id} className={`tl-row ${l.actor_type}`} style={{ "--i": Math.min(i, 14) }}>
                <div className="tl-dot">{ACTOR_ICON[l.actor_type]}</div>
                <div className="tl-body">
                  <div className="tl-line">
                    <b>{l.actor_name || l.actor_type}</b> {logText(l)}
                  </div>
                  {detail && <div className="tl-detail">{detail}</div>}
                  <div className="tl-meta"><span>{when(l.at)}</span><code>{l.action}</code></div>
                </div>
              </div>
            );
          })}
          {!done && <button className="btn small block" onClick={more}>Load older entries</button>}
        </div>
      )}
    </div>
  );
}
