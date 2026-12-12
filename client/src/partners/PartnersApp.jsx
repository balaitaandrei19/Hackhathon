import { isPartner, useAuth } from "../auth.jsx";
import { Link } from "../router.jsx";
import { LogoPin } from "../ui/bits.jsx";
import PartnerAuth from "./PartnerAuth.jsx";
import PartnerPortal from "./PartnerPortal.jsx";

/** /partners: login separat pentru organizatori și sponsori, cererea de cont și portalul lor. */
export default function PartnersApp() {
  const { user, logout } = useAuth();
  if (!user) return <PartnerAuth />;
  if (isPartner(user)) return <PartnerPortal />;

  // Logat cu alt tip de cont (fan sau admin).
  return (
    <div className="auth-page screen">
      <div className="auth-card card glow center stack">
        <LogoPin emoji="🎪" />
        <h1>Partner portal</h1>
        <p className="muted">
          You're signed in as <b>{user.name}</b> ({user.role}). This page is for organizer and sponsor accounts.
        </p>
        <button className="btn primary block" onClick={logout}>Sign out and use a partner account</button>
        <Link to={user.role === "admin" ? "/admin" : "/"} className="btn ghost block">
          {user.role === "admin" ? "Back to the admin console" : "Back to the app"}
        </Link>
      </div>
    </div>
  );
}
