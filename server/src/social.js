// Login cu Facebook / Instagram (OAuth 2.0, fluxul „authorization code”).
//
// Fiecare platformă e activă doar dacă are id-ul și secretul aplicației în server/.env.
// Din contul social păstrăm doar id-ul și numele; token-ul Meta nu se salvează.
const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v25.0";
const PROD = process.env.NODE_ENV === "production";

async function call(url, options = {}) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(10_000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    throw new Error(data.error?.message || data.error_message || `HTTP ${res.status}`);
  }
  return data;
}

const PROVIDERS = {
  facebook: {
    label: "Facebook",
    clientId: process.env.FACEBOOK_APP_ID,
    secret: process.env.FACEBOOK_APP_SECRET,
    authorizeUrl: `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`,
    scope: "public_profile",
    async profile({ code, redirectUri }) {
      const token = await call(`https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token?` + new URLSearchParams({
        client_id: this.clientId, client_secret: this.secret, redirect_uri: redirectUri, code,
      }));
      const me = await call(`https://graph.facebook.com/${GRAPH_VERSION}/me?fields=id,name`, {
        headers: { authorization: `Bearer ${token.access_token}` },
      });
      return { id: me.id, name: me.name };
    },
  },
  // Meta oferă login direct cu Instagram doar conturilor profesionale (business / creator).
  instagram: {
    label: "Instagram",
    clientId: process.env.INSTAGRAM_APP_ID,
    secret: process.env.INSTAGRAM_APP_SECRET,
    authorizeUrl: "https://www.instagram.com/oauth/authorize",
    scope: "instagram_business_basic",
    async profile({ code, redirectUri }) {
      const token = await call("https://api.instagram.com/oauth/access_token", {
        method: "POST",
        body: new URLSearchParams({
          client_id: this.clientId, client_secret: this.secret, grant_type: "authorization_code", redirect_uri: redirectUri, code,
        }),
      });
      const accessToken = token.access_token || token.data?.[0]?.access_token;
      // id-ul se ia din /me (text); cel din răspunsul anterior e un număr prea mare pentru JavaScript.
      const me = await call(`https://graph.instagram.com/${GRAPH_VERSION}/me?` + new URLSearchParams({
        fields: "user_id,username", access_token: accessToken,
      }));
      return { id: me.user_id || me.id, name: me.username };
    },
  },
};

const enabled = (p) => !!(p.clientId && p.secret);

/** Platforma cerută, sau null dacă nu există. */
export const getProvider = (id) => (Object.hasOwn(PROVIDERS, id) ? { ...PROVIDERS[id], id, enabled: enabled(PROVIDERS[id]) } : null);

/** Butoanele pentru interfață. În producție apar doar platformele configurate. */
export const socialProviders = () =>
  Object.entries(PROVIDERS)
    .map(([id, p]) => ({ id, label: p.label, enabled: enabled(p) }))
    .filter((p) => p.enabled || !PROD);

/** Adresa publică a aplicației, fără „/” la final. */
export const publicOrigin = (req) => (process.env.PUBLIC_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
