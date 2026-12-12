import { lazy, useEffect, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { formatTime } from "../lib/format.js";
import PartnerAuth from "../partners/PartnerAuth.jsx";
import { Link, navigate } from "../router.jsx";
import Avatar from "../ui/Avatar.jsx";
import { Button, ErrorText, LogoPin, Skeleton } from "../ui/bits.jsx";
import QrScanner from "../ui/QrScanner.jsx";

const AdminLogin = lazy(() => import("../admin/AdminApp.jsx").then((m) => ({ default: m.AdminLogin })));

/** /claim/:code: pagina deschisă de QR. Echipa verifică premiul și îl marchează ca predat. */
export default function ClaimPage({ code }) {
  const { user } = useAuth();
  const [asAdmin, setAsAdmin] = useState(false);

  // După login rămânem pe aceeași adresă, deci premiul scanat apare imediat.
  if (!user) {
    return (
      <>
        <div className="claim-login notice small center">
          🎁 Sign in with the team account to hand out this reward.{" "}
          <button className="link" onClick={() => setAsAdmin((a) => !a)}>{asAdmin ? "I'm a partner" : "I'm an admin"}</button>
        </div>
        {asAdmin ? <AdminLogin /> : <PartnerAuth />}
      </>
    );
  }
  return <Claim key={`${code}-${user.id}`} code={code} />;
}

function Claim({ code }) {
  const { user, logout } = useAuth();
  const [claim, setClaim] = useState(null);
  const [justNow, setJustNow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(false);
  const url = `/api/claims/${encodeURIComponent(code)}`;

  useEffect(() => { api.get(url).then(setClaim).catch((e) => setError(e.message)); }, [url]);

  async function handOut() {
    setBusy(true);
    setError("");
    try {
      setClaim(await api.post(url));
      setJustNow(true);
    } catch (err) {
      setError(err.message);
      if (err.status === 409) api.get(url).then(setClaim).catch(() => {}); // predat între timp de altcineva
    } finally {
      setBusy(false);
    }
  }

  const home = user.role === "admin" ? "/admin" : user.role === "attendee" ? "/" : "/partners";
  return (
    <div className="auth-page screen">
      <div className="auth-card card glow center stack">
        {justNow ? <div className="sent-check">✓</div> : <LogoPin emoji="🎁" />}
        {!claim && !error && <Skeleton h={180} />}
        {claim && (
          <>
            <div>
              <div className="eyebrow">{claim.event_name}</div>
              <h1>{claim.reward}</h1>
              <p className="muted small">{claim.title}</p>
            </div>
            <div className="person claim-person">
              <Avatar user={{ name: claim.user, avatar_url: claim.avatar_url }} />
              <div className="grow">
                <b className="person-name">{claim.user}</b>
                <div className="muted small">Completed {formatTime(claim.completed_at)}</div>
              </div>
            </div>
            {justNow ? <p className="ok"><b>Reward handed out</b></p>
              : claim.claimed_at ? (
                <div className="notice warn">⚠️ Already handed out {formatTime(claim.claimed_at)}{claim.claimed_by ? ` by ${claim.claimed_by}` : ""}. Don't give it again.</div>
              ) : <Button className="primary block" busy={busy} onClick={handOut}>Mark as handed out</Button>}
          </>
        )}
        {!claim?.claimed_at && <ErrorText>{error}</ErrorText>}
        {user.role === "attendee" && <button className="btn block" onClick={logout}>Sign in with a team account</button>}
        {user.role !== "attendee" && (justNow || claim?.claimed_at || error) && <button className="btn primary block" onClick={() => setScanning(true)}>📷 Scan the next one</button>}
        {scanning && <QrScanner onClose={() => setScanning(false)} onCode={(c) => { setScanning(false); navigate(`/claim/${c}`); }} />}
        <Link to={home} className="btn ghost block">{justNow ? "Done" : "Back"}</Link>
      </div>
    </div>
  );
}
