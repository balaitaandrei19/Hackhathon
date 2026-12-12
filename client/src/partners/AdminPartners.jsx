import { useEffect, useState } from "react";
import { api } from "../api.js";
import { isPartner, useAuth } from "../auth.jsx";
import { formatTime } from "../lib/format.js";
import { getQueryParam, Link, setQueryParam } from "../router.jsx";
import { Empty, Skeleton, stagger } from "../ui/bits.jsx";
import { useToast } from "../ui/Toasts.jsx";
import AdminQuest from "../admin/AdminQuest.jsx";
import PartnerPortal from "./PartnerPortal.jsx";

/**
 * /partners pentru admin: alege un partener și lucrează în portalul lui, fără să schimbe contul.
 * Partenerul ales stă în URL (?as=ID). Acțiunile rămân semnate de admin în jurnal.
 */
export default function AdminPartners() {
  const { user } = useAuth();
  const [partners, setPartners] = useState(null);
  const [error, setError] = useState("");
  const [asId, setAsId] = useState(() => Number(getQueryParam("as")) || null);

  useEffect(() => {
    api.get("/api/admin/users")
      .then((list) => setPartners(list.filter((u) => isPartner(u) && u.status === "active")))
      .catch((e) => setError(e.message));
  }, []);

  const choose = (id) => {
    setAsId(id);
    setQueryParam("as", id);
    window.scrollTo({ top: 0 });
  };
  const partner = partners?.find((p) => p.id === asId);

  return (
    <>
      <div className="admin-bar">
        <span>🛡️ Signed in as <b>{user.name}</b></span>
        <select className="input auto" value={partner ? asId : ""} onChange={(e) => choose(Number(e.target.value) || null)} aria-label="Partner portal to open">
          <option value="">All partners</option>
          {partners?.map((p) => <option key={p.id} value={p.id}>{p.org_name || p.name} ({p.role})</option>)}
        </select>
        <Link to="/admin" className="btn tiny">Admin console →</Link>
      </div>
      {partner ? <PartnerPortal key={partner.id} partner={partner} /> : (
        <div className="console-page screen">
          <div>
            <div className="eyebrow">Partner portals</div>
            <h1 className="console-title">Organizers &amp; sponsors</h1>
            <p className="muted small">Open a portal to manage festivals, line-ups and quests for that partner. You stay signed in as admin.</p>
          </div>
          {error && <div className="error">{error}</div>}
          {asId && partners && <div className="notice warn small">That partner account isn't active. Pick another one.</div>}
          {!partners && !error && <Skeleton h={220} />}
          {partners?.length === 0 && <Empty icon="🎪">No active partner accounts yet. Create one in the admin console, under People.</Empty>}
          <div className="cards stagger">
            {partners?.map((p, i) => (
              <button key={p.id} className="card partner-card" style={stagger(i)} onClick={() => choose(p.id)}>
                <span className="org-mark">{(p.org_name || p.name)[0].toUpperCase()}</span>
                <span className="grow"><b>{p.org_name || p.name}</b><small className="muted">{p.name}{p.role === "organizer" ? ` · ${p.events} festivals` : ""}</small></span>
                <span className={`pill ${p.role}`}>{p.role}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/** Adminul adaugă o provocare în numele partenerului, la orice festival aprobat. */
export function AddQuestFor({ partner, onCreated }) {
  const toast = useToast();
  const [events, setEvents] = useState([]);
  const [eventId, setEventId] = useState("");
  const [open, setOpen] = useState(false);

  useEffect(() => { api.get("/api/events").then(setEvents).catch(() => {}); }, []);

  return (
    <div className="row wrap">
      <select className="input grow" value={eventId} onChange={(e) => setEventId(e.target.value)} aria-label="Festival for the new quest">
        <option value="">Add a quest at…</option>
        {events.map((e) => <option key={e.id} value={e.id}>{e.emoji} {e.name}{e.starts_at ? ` · ${formatTime(e.starts_at)}` : ""}</option>)}
      </select>
      <button className="btn primary" disabled={!eventId} onClick={() => setOpen(true)}>＋ Quest</button>
      {open && (
        <AdminQuest
          eventId={eventId}
          partner={partner}
          onClose={() => setOpen(false)}
          onCreated={() => {
            setOpen(false);
            toast(`Quest is live for ${partner.org_name || partner.name}`, { icon: "🚀", kind: "ok" });
            onCreated();
          }}
        />
      )}
    </div>
  );
}
