// HTML-ul pinilor, comun hărții 2D (Leaflet) și celei 3D (MapLibre). Desenul e în CSS.
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const questHtml = (color, symbol, { done, selected } = {}) =>
  `<div class="pin-wrap ${done ? "done" : "open"} ${selected ? "sel" : ""}" style="--c:${color}"><i class="pin-ring"></i><div class="pin"><span>${done ? "✓" : symbol}</span></div></div>`;

export const YOU_HTML = `<div class="you-dot"><i></i></div>`;
export const stageHtml = (label) => `<div class="stage-label">${esc(label)}</div>`;
export const draftHtml = questHtml("#ffffff", "＋", { selected: true });

/** „acum”, „4m”, „2h” — de când n-a mai trimis poziția. */
export const seenAgo = (s) => (s < 120 ? "now" : s < 3600 ? `${Math.round(s / 60)}m` : `${Math.round(s / 3600)}h`);
/** După 15 minute fără poziție nouă, pinul pălește: poate s-a mutat de atunci. */
const STALE_S = 15 * 60;

export const friendHtml = (p) =>
  `<div class="friend-pin ${p.crew ? "crew" : ""} ${p.age_s > STALE_S ? "stale" : ""}">
      <div class="friend-ava">${p.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="">` : esc(p.name[0].toUpperCase())}</div>
      <span class="friend-name">${esc(p.name)} · ${seenAgo(p.age_s)}</span></div>`;

export const meetHtml = (label, draft) =>
  `<div class="meet-pin ${draft ? "draft" : ""}"><i class="meet-ring"></i><div class="meet-flag">🚩</div><span class="meet-label">${esc(label || "Meet here")}</span></div>`;
