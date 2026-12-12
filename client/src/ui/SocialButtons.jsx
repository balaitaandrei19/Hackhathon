const ICON = { facebook: "f", instagram: "◎" };

/**
 * Butoanele „Continue with Facebook / Instagram”. Sunt link-uri normale: serverul trimite browserul la platformă.
 * În dezvoltare apar și cele neconfigurate, dar inactive.
 */
export function SocialButtons({ providers, verb = "Continue with" }) {
  if (!providers?.length) return null;
  return (
    <div className="social-row">
      {providers.map((p) => p.enabled ? (
        <a key={p.id} className={`btn ${p.id}`} href={`/api/auth/oauth/${p.id}`}><b aria-hidden="true">{ICON[p.id]}</b> {verb} {p.label}</a>
      ) : (
        <button key={p.id} type="button" className={`btn ${p.id}`} disabled title="Add the app id and secret in server/.env">
          <b aria-hidden="true">{ICON[p.id]}</b> {p.label} · not set up
        </button>
      ))}
    </div>
  );
}

/** Codurile cu care serverul se întoarce din login-ul social (?social=...). */
export const SOCIAL_MESSAGES = {
  linked: ["Account connected", "ok"],
  taken: ["That account can't be connected: it's already in use, or you have another one connected.", "err"],
  cancelled: ["Sign-in cancelled", "err"],
  expired: ["That sign-in link expired. Try again.", "err"],
  failed: ["Couldn't sign you in. Try again in a moment.", "err"],
  disabled: ["This account has been disabled. Contact the organizers.", "err"],
  not_configured: ["This sign-in option isn't set up on the server yet.", "err"],
};
