// Pagina publică /s/:id a unei provocări rezolvate. Facebook o citește ca să arate
// poza și titlul în postare (etichete Open Graph). Doar pozele aprobate au pagină;
// conține exact ce e deja public în fluxul evenimentului.
import { get } from "./db.js";
import { httpError, intId } from "./lib.js";
import { publicOrigin } from "./social.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function sharePage(req, res) {
  const s = await get(
    `SELECT s.id, s.image_path, s.points_awarded, u.name AS "user", c.title, c.description, e.id AS event_id, e.name AS event
     FROM submissions s JOIN challenges c ON c.id = s.challenge_id JOIN events e ON e.id = c.event_id JOIN users u ON u.id = s.user_id
     WHERE s.id = $1 AND s.status = 'approved' AND c.status = 'approved' AND e.status = 'approved'`,
    intId(req.params.id, "Not found")
  );
  if (!s) throw httpError(404, "Not found");
  const origin = publicOrigin(req);
  const title = esc(`${s.user} completed “${s.title}” at ${s.event}`);
  const about = esc(`${s.description} Can you do it too?`);
  const image = s.image_path ? esc(origin + s.image_path) : "";
  res.type("html").send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · QuestMap</title>
<meta property="og:type" content="article"><meta property="og:site_name" content="QuestMap">
<meta property="og:title" content="${title}"><meta property="og:description" content="${about}">
<meta property="og:url" content="${esc(`${origin}/s/${s.id}`)}">${image && `
<meta property="og:image" content="${image}"><meta name="twitter:card" content="summary_large_image">`}
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0716;color:#f5f0ff;font:16px/1.5 system-ui,sans-serif}
main{width:min(440px,calc(100% - 32px));padding:24px 0;text-align:center}img{width:100%;border-radius:22px}h1{font-size:24px;line-height:1.2}
p{color:#a49bc2}a{display:inline-block;padding:13px 24px;border-radius:99px;background:#ff3df2;color:#120624;font-weight:700;text-decoration:none}</style></head>
<body><main>${image && `<img src="${image}" alt="">`}<h1>${title}</h1><p>${about}</p>
<p><b>+${s.points_awarded} pts</b></p><a href="/?event=${s.event_id}">Take the quest on QuestMap</a></main></body></html>`);
}
