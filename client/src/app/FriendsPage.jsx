import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { levelOf } from "../constants.js";
import Avatar from "../ui/Avatar.jsx";
import { Button, Empty, ErrorText, Skeleton } from "../ui/bits.jsx";
import { useToast } from "../ui/Toasts.jsx";
import { ProfileLink } from "./profile-link.jsx";

const suggestionReason = (p) =>
  p.mutual > 0 ? `${p.mutual} mutual friend${p.mutual > 1 ? "s" : ""}`
  : p.shared_event ? `Also at ${p.shared_event}`
  : `Level ${levelOf(p.points)}`;

/** Prietenii: adăugare după numele de utilizator, cereri, listă și sugestii. */
export default function FriendsPage({ active, onBack }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);

  const load = useCallback(() => api.get("/api/friends").then(setData), []);
  const fail = (err) => { setError(err.message); setNonce((n) => n + 1); };
  // `active` redevine true la întoarcerea dintr-un profil, unde poate ai trimis sau acceptat o cerere.
  useEffect(() => { if (active) load().catch(fail); }, [load, active]);

  // Căutare pe măsură ce scrii; `data` în dependențe reîmprospătează starea după o acțiune.
  const q = query.trim();
  useEffect(() => {
    if (q.length < 2) { setResults(null); return; }
    let stale = false;
    const t = setTimeout(() => {
      api.get(`/api/friends/search?q=${encodeURIComponent(q)}`).then((r) => !stale && setResults(r)).catch((e) => !stale && fail(e));
    }, 250);
    return () => { stale = true; clearTimeout(t); };
  }, [q, data]);

  async function act(key, action, message) {
    setBusy(key);
    setError("");
    try {
      const res = await action();
      if (message) toast(typeof message === "function" ? message(res) : message, { icon: "👋", kind: "ok" });
      await load();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  }

  const add = (name) => act(name, () => api.post("/api/friends", { name }),
    (r) => (r.status === "friend" ? `You and ${r.name} are now friends` : `Request sent to ${r.name}`));
  const accept = (p) => act(p.name, () => api.post(`/api/friends/${p.id}/accept`), `You and ${p.name} are now friends`);
  const remove = (p, message) => act(p.name, () => api.del(`/api/friends/${p.id}`), message);

  const addButton = (p) => <Button className="small cyan" busy={busy === p.name} disabled={!!busy} onClick={() => add(p.name)}>Add</Button>;
  const acceptButton = (p) => <Button className="small ok" busy={busy === p.name} disabled={!!busy} onClick={() => accept(p)}>Accept</Button>;

  return (
    <div className="page screen">
      <header className="topbar">
        <button className="icon-btn" onClick={onBack} aria-label="Back">←</button>
        <h1 className="page-title">Friends</h1>
      </header>

      <form className="friend-add" onSubmit={(e) => { e.preventDefault(); if (q) add(q); }}>
        <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Add by username" aria-label="Add by username" maxLength={32} autoComplete="off" autoCapitalize="none" />
        <Button className="primary" disabled={!q || !!busy}>Add</Button>
      </form>
      <ErrorText nonce={nonce}>{error}</ErrorText>
      {results && (
        <div className="stack tight">
          {results.length === 0 && <div className="muted small">No username starts with “{q}”.</div>}
          {results.map((p) => (
            <Person key={p.id} p={p} note={`Level ${levelOf(p.points)}`}>
              {p.relation === "friend" ? <span className="muted small">Friends</span>
                : p.relation === "sent" ? <span className="muted small">Request sent</span>
                : p.relation === "incoming" ? acceptButton(p) : addButton(p)}
            </Person>
          ))}
        </div>
      )}

      {!data ? !error && <><Skeleton h={68} /><Skeleton h={68} /><Skeleton h={68} /></> : (
        <>
          {data.incoming.length > 0 && (
            <Section title="Friend requests" count={data.incoming.length}>
              {data.incoming.map((p) => (
                <Person key={p.id} p={p} note="Wants to be your friend">
                  {acceptButton(p)}
                  <button className="link muted small" disabled={!!busy} onClick={() => remove(p, "Request declined")}>Decline</button>
                </Person>
              ))}
            </Section>
          )}

          <Section title="Your friends" count={data.friends.length}>
            {data.friends.length === 0 && <Empty icon="👋">No friends yet. Add someone by username or pick a suggestion.</Empty>}
            {data.friends.map((p) => (
              <Person key={p.id} p={p} note={[p.full_name, p.city, `${p.points} pts`].filter(Boolean).join(" · ")} bio={p.bio}>
                <button className="link muted small" disabled={!!busy} onClick={() => confirm(`Remove ${p.name} from your friends?`) && remove(p, `${p.name} removed`)}>Remove</button>
              </Person>
            ))}
          </Section>

          {data.suggestions.length > 0 && (
            <Section title="Suggestions">
              {data.suggestions.map((p) => <Person key={p.id} p={p} note={suggestionReason(p)}>{addButton(p)}</Person>)}
            </Section>
          )}

          {data.outgoing.length > 0 && (
            <Section title="Sent requests" count={data.outgoing.length}>
              {data.outgoing.map((p) => (
                <Person key={p.id} p={p} note="Waiting for an answer">
                  <button className="link muted small" disabled={!!busy} onClick={() => remove(p, "Request cancelled")}>Cancel</button>
                </Person>
              ))}
            </Section>
          )}
        </>
      )}
    </div>
  );
}

const Section = ({ title, count, children }) => (
  <section className="stack tight">
    <h2 className="section-title">{title}{count > 0 && <span className="pill">{count}</span>}</h2>
    {children}
  </section>
);

const Person = ({ p, note, bio, children }) => (
  <div className="person">
    <ProfileLink user={p} className="grow">
      <Avatar user={p} />
      <span className="grow">
        <b className="person-name">{p.name}</b>
        <span className="muted small">{note}</span>
        {bio && <span className="small person-name">{bio}</span>}
      </span>
    </ProfileLink>
    <div className="row">{children}</div>
  </div>
);
