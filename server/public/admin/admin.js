// QuestMap Console: admin panel + organizer portal. Vanilla JS, no build step.
// All user-provided text goes through `html` (auto-escaped) before reaching the DOM.

const app = document.getElementById("app");
const store = {
  get token() { return sessionStorage.getItem("qm_admin_token"); },
  set token(v) { v ? sessionStorage.setItem("qm_admin_token", v) : sessionStorage.removeItem("qm_admin_token"); },
  get user() { try { return JSON.parse(localStorage.getItem("qm_console_user")); } catch { return null; } },
  set user(v) { v ? localStorage.setItem("qm_console_user", JSON.stringify({ id: v.id, name: v.name })) : localStorage.removeItem("qm_console_user"); },
};
const state = {
  mode: null,            // 'admin' | 'organizer' | null
  loginTab: "admin",
  tab: "queue",          // admin tabs: queue | festivals | people | log
  admin: null, queue: null, events: null, people: null,
  log: [], logDone: false, logFilter: { action: "", actor_type: "", q: "" },
  showEventForm: false,
  portal: null,
};

// ---- templating (escapes everything except raw()) -------------------------------------
class Raw { constructor(s) { this.s = s; } }
const raw = (s) => new Raw(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (v) => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(fmt).join("") : v == null || v === false ? "" : esc(v);
const html = (strings, ...vals) => raw(strings.reduce((out, s, i) => out + s + (i < vals.length ? fmt(vals[i]) : ""), ""));

// ---- helpers ---------------------------------------------------------------------------
async function api(method, url, body, { admin = false } = {}) {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (admin && store.token) headers.authorization = `Bearer ${store.token}`;
  if (!admin && store.user) headers["x-user-id"] = String(store.user.id);
  const r = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && admin && url !== "/api/admin/login") { logout(); throw new Error("Session expired — sign in again"); }
  if (!r.ok) throw new Error(data.error || r.statusText);
  return data;
}
const adminApi = (m, u, b) => api(m, u, b, { admin: true });

let toastTimer;
function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 3200);
}
const when = (iso) => iso ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
function ago(iso) {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)} h ago`;
  return when(iso);
}
const dateRange = (a, b) => a ? `${when(a)}${b ? ` → ${when(b)}` : ""}` : "no dates";
const pill = (cls, text) => html`<span class="pill ${cls}">${text}</span>`;
const STATUS_TEXT = { pending: "⏳ pending", pending_review: "⏳ in review", approved: "✅ approved", rejected: "❌ rejected", removed: "🗑 removed" };
const statusPill = (s) => pill(s, STATUS_TEXT[s] || s);
const leafletReady = () => typeof window.L !== "undefined";
const DEFAULT_CENTER = [44.4268, 26.1025]; // Bucharest

// ---- boot / auth -------------------------------------------------------------------------
async function boot() {
  if (store.token) {
    try { state.admin = await adminApi("GET", "/api/admin/me"); state.mode = "admin"; return showAdmin(); } catch { store.token = null; }
  }
  if (store.user) {
    state.mode = "organizer";
    try { return await showPortal(); } catch { store.user = null; state.mode = null; }
  }
  renderLogin();
}

function logout() {
  store.token = null; store.user = null;
  Object.assign(state, { mode: null, admin: null, queue: null, events: null, people: null, portal: null, log: [] });
  renderLogin();
}

function renderLogin(error = "") {
  const admin = state.loginTab === "admin";
  app.innerHTML = html`
    <div class="login">
      <div class="brand"><span class="logo">🛡️</span><h1>QuestMap Console<small>Admin panel & organizer portal</small></h1></div>
      <div class="seg">
        <button data-action="login-tab" data-tab="admin" class="${admin ? "on" : ""}">Admin</button>
        <button data-action="login-tab" data-tab="organizer" class="${admin ? "" : "on"}">Organizer</button>
      </div>
      ${admin ? html`
        <form class="card stack" data-form="admin-login">
          <label class="field"><span>Username</span><input name="username" autocomplete="username" required value="admin" /></label>
          <label class="field"><span>Password</span><input name="password" type="password" autocomplete="current-password" required autofocus /></label>
          <div class="error">${error}</div>
          <button class="btn primary">Sign in</button>
          <div class="muted small">Approve organizers and festivals, review what the AI flagged and read the activity log.</div>
        </form>` : html`
        <form class="card stack" data-form="org-login">
          <label class="field"><span>Your name (same as in the app)</span><input name="name" required maxlength="32" autofocus /></label>
          <label class="field"><span>I want to…</span>
            <select name="role">
              <option value="">just sign in</option>
              <option value="organizer">organize festivals (needs admin approval)</option>
              <option value="sponsor">sponsor quests (needs admin approval)</option>
            </select>
          </label>
          <label class="field"><span>Organization (optional)</span><input name="org_name" maxlength="60" /></label>
          <div class="error">${error}</div>
          <button class="btn primary">Continue</button>
          <div class="muted small">Demo organizer: <b>Pulse Crew</b>. Approved organizers can request new festivals here.</div>
        </form>`}
      <a class="small" href="/">← Back to the app</a>
    </div>`.s;
}

// ================================= ADMIN ==================================================
async function showAdmin() {
  renderShell();
  await loadTab();
}

function renderShell() {
  const total = state.queue ? Object.values(state.queue.counts).reduce((a, b) => a + b, 0) : 0;
  const tabs = [["queue", "🧾", "Review queue"], ["festivals", "🎪", "Festivals"], ["people", "👥", "People"], ["log", "📜", "Activity log"]];
  app.innerHTML = html`
    <div class="shell">
      <aside class="side">
        <div class="brand"><span class="logo">🛡️</span><h3>QuestMap<small>Admin console</small></h3></div>
        <nav class="nav">
          ${tabs.map(([id, icon, label]) => html`
            <button data-action="tab" data-tab="${id}" class="${state.tab === id ? "on" : ""}">
              <span>${icon}</span>${label}${id === "queue" && total ? html`<span class="badge">${total}</span>` : ""}
            </button>`)}
        </nav>
        <div class="who">
          <span>Signed in as <b>${state.admin?.name}</b></span>
          <div class="row"><a class="btn small ghost" href="/" target="_blank">Open app ↗</a><button class="btn small" data-action="logout">Sign out</button></div>
        </div>
      </aside>
      <main class="main" id="main"><div class="muted">Loading…</div></main>
    </div>`.s;
}

async function loadTab() {
  try {
    if (state.tab === "queue") state.queue = await adminApi("GET", "/api/admin/queue");
    if (state.tab === "festivals") state.events = await adminApi("GET", "/api/admin/events");
    if (state.tab === "people") state.people = await adminApi("GET", "/api/admin/users");
    if (state.tab === "log") { state.log = []; state.logDone = false; await loadLog(); }
    if (state.tab !== "queue" && !state.queue) state.queue = await adminApi("GET", "/api/admin/queue");
  } catch (e) { toast(e.message); }
  renderShell();
  renderMain();
}

function renderMain() {
  const main = document.getElementById("main");
  if (!main) return;
  const view = { queue: queueView, festivals: festivalsView, people: peopleView, log: logView }[state.tab];
  main.innerHTML = view().s;
  initMaps(main);
}

// ---- queue ---------------------------------------------------------------------------------
function queueView() {
  const q = state.queue;
  if (!q) return html`<div class="muted">Loading…</div>`;
  const c = q.counts;
  const stat = (key, label) => html`<div class="stat ${c[key] ? "hot" : ""}" data-action="jump" data-target="sec-${key}"><b>${c[key]}</b><span class="muted small">${label}</span></div>`;
  return html`
    <div class="head">
      <div><h1>Review queue</h1><div class="muted">Everything that waits for a human decision. AI-approved items never land here.</div></div>
      <button class="btn small" data-action="refresh">↻ Refresh</button>
    </div>
    <div class="stats">
      ${stat("roles", "organizer / sponsor requests")}${stat("events", "festival requests")}
      ${stat("challenges", "quests flagged by AI")}${stat("submissions", "photos flagged by AI")}
    </div>
    ${section("roles", "👤 Organizer & sponsor requests", q.roles, roleItem)}
    ${section("events", "🎪 Festival requests", q.events, eventItem)}
    ${section("challenges", "🎯 Quests flagged by the AI", q.challenges, challengeItem)}
    ${section("submissions", "📷 Photos the AI wasn't sure about", q.submissions, submissionItem)}`;
}

function section(key, title, list, item) {
  return html`
    <section class="section" id="sec-${key}">
      <div class="section-title"><h2>${title}</h2>${list.length ? html`<span class="badge">${list.length}</span>` : ""}</div>
      ${list.length ? html`<div class="items">${list.map(item)}</div>` : html`<div class="empty">Nothing waiting here ✨</div>`}
    </section>`;
}

const decide = (kind, id, negative = "reject", negLabel = "Reject") => html`
  <div class="decide">
    <input name="note" class="grow" placeholder="Note (optional, saved in the log)" maxlength="300" />
    <button class="btn small approve" data-action="decide" data-kind="${kind}" data-id="${id}" data-decision="approve">Approve</button>
    <button class="btn small reject" data-action="decide" data-kind="${kind}" data-id="${id}" data-decision="${negative}">${negLabel}</button>
  </div>`;

const roleItem = (u) => html`
  <div class="card item">
    <div class="row"><h3 class="grow">${u.name}</h3>${pill("pending", `wants: ${u.requested_role}`)}</div>
    <div class="meta muted small">${u.org_name ? html`<span>🏢 ${u.org_name}</span>` : html`<span>no organization given</span>`}<span>· ${ago(u.role_requested_at)}</span></div>
    ${decide("roles", u.id)}
  </div>`;

const eventItem = (e) => html`
  <div class="card item">
    <div class="row"><h3 class="grow">${e.emoji} ${e.name}</h3>${pill("", e.kind)}</div>
    <div class="meta muted small"><span>📍 ${e.venue || "no venue"}</span><span>· 🗓 ${dateRange(e.starts_at, e.ends_at)}</span></div>
    ${e.description ? html`<div class="small">${e.description}</div>` : ""}
    <div class="minimap" data-lat="${e.lat}" data-lng="${e.lng}" data-emoji="${e.emoji}"></div>
    <div class="muted small">Requested by <b>${e.organizer_name || "unknown"}</b>${e.organizer_org ? ` (${e.organizer_org})` : ""} · ${ago(e.created_at)}</div>
    ${decide("events", e.id)}
  </div>`;

function aiBox(m) {
  if (!m) return "";
  return html`<div class="ai-box"><div class="row wrap">${pill("ai", `🤖 ${m.category || "flagged"}`)}${m.mock ? pill("system", "mock") : ""}</div><div style="margin-top:6px">${m.reason || m.error || ""}</div></div>`;
}

const challengeItem = (c) => html`
  <div class="card item">
    <h3>${c.title}</h3>
    <div class="meta muted small"><span>🎪 ${c.event_name}</span><span>· by ${c.creator_name || "?"}</span><span>· +${c.points} pts</span><span>· ${ago(c.created_at)}</span></div>
    <div class="small">${c.description}</div>
    <div class="proof"><span class="muted">Photo proof:</span> ${c.proof}</div>
    ${aiBox(c.moderation)}
    ${decide("challenges", c.id, "remove", "Remove")}
  </div>`;

function submissionItem(s) {
  const v = s.ai_verdict || {};
  return html`
    <div class="card item">
      <a href="${s.image_path}" target="_blank"><img class="photo" src="${s.image_path}" alt="Submitted photo" loading="lazy" /></a>
      <h3>${s.challenge_title}</h3>
      <div class="meta muted small"><span>👤 ${s.user_name}</span><span>· 🎪 ${s.event_name}</span><span>· ${ago(s.created_at)}</span></div>
      <div class="proof"><span class="muted">Must show:</span> ${s.proof}</div>
      <div class="ai-box">
        <div class="row wrap">
          ${pill("ai", s.confidence != null ? `🤖 ${Math.round(s.confidence * 100)}% sure` : "🤖 no verdict")}
          ${s.distance_m != null ? pill("", `📏 ${Math.round(s.distance_m)} m from pin`) : ""}
          ${v.mock ? pill("system", "mock") : ""}
        </div>
        <div style="margin-top:6px">${v.reason || v.error || ""}</div>
        ${v.detected?.length ? html`<div class="muted small" style="margin-top:4px">Seen: ${v.detected.join(", ")}</div>` : ""}
      </div>
      ${decide("submissions", s.id)}
    </div>`;
}

// ---- festivals ----------------------------------------------------------------------------
function festivalsView() {
  const list = state.events;
  return html`
    <div class="head">
      <div><h1>Festivals</h1><div class="muted">Only approved festivals are visible in the app. Requests are reviewed in the queue.</div></div>
      <button class="btn primary" data-action="toggle-event-form">${state.showEventForm ? "Close form" : "＋ New festival"}</button>
    </div>
    ${state.showEventForm ? eventForm("admin-event", "Create festival (published immediately)") : ""}
    ${!list ? html`<div class="muted">Loading…</div>` : !list.length ? html`<div class="empty">No festivals yet.</div>` : html`
      <div class="card table-wrap"><table class="table">
        <thead><tr><th>Festival</th><th>Status</th><th>Organizer</th><th>Dates</th><th>Quests</th><th>Admin note</th></tr></thead>
        <tbody>${list.map((e) => html`
          <tr>
            <td><b>${e.emoji} ${e.name}</b><div class="muted small">${e.kind} · ${e.venue || "no venue"}</div></td>
            <td>${statusPill(e.status)}${e.status === "pending" ? html`<div><a href="#" class="small" data-action="tab" data-tab="queue">review →</a></div>` : ""}</td>
            <td>${e.organizer_name || html`<span class="muted">—</span>`}</td>
            <td class="small">${dateRange(e.starts_at, e.ends_at)}</td>
            <td>${e.challenge_count}</td>
            <td class="small muted">${e.review_note || ""}</td>
          </tr>`)}</tbody>
      </table></div>`}`;
}

/** Festival form with a map to drop the location pin (shared by admin and organizers). */
function eventForm(formName, submitLabel) {
  return html`
    <form class="card stack" data-form="${formName}">
      <div class="grid2">
        <label class="field"><span>Name *</span><input name="name" required maxlength="80" placeholder="e.g. Summer Beats 2027" /></label>
        <div class="grid2">
          <label class="field"><span>Type</span><select name="kind"><option>festival</option><option>concert</option><option>convention</option><option>city</option></select></label>
          <label class="field"><span>Emoji</span><input name="emoji" value="🎪" maxlength="8" /></label>
        </div>
        <label class="field"><span>Venue</span><input name="venue" maxlength="120" placeholder="e.g. Herăstrău Park, Bucharest" /></label>
        <div class="grid2">
          <label class="field"><span>Starts</span><input name="starts_at" type="datetime-local" /></label>
          <label class="field"><span>Ends</span><input name="ends_at" type="datetime-local" /></label>
        </div>
      </div>
      <label class="field"><span>Description</span><textarea name="description" maxlength="600" placeholder="What is it, who plays, what's special?"></textarea></label>
      <div class="field"><span>Location * — click the map to drop the pin</span>
        <div class="picker" data-picker="${formName}"></div>
        <div class="muted small" data-coords>No location picked yet.</div>
      </div>
      <input type="hidden" name="lat" /><input type="hidden" name="lng" />
      <div class="error" data-error></div>
      <div class="row"><button class="btn primary">${submitLabel}</button></div>
    </form>`;
}

// ---- people -----------------------------------------------------------------------------------
function peopleView() {
  const list = state.people;
  return html`
    <div class="head"><div><h1>People</h1><div class="muted">Organizers, sponsors and everyone who asked for a role. New accounts start as attendees.</div></div></div>
    ${!list ? html`<div class="muted">Loading…</div>` : !list.length ? html`<div class="empty">No organizers or requests yet.</div>` : html`
      <div class="card table-wrap"><table class="table">
        <thead><tr><th>Name</th><th>Role</th><th>Last request</th><th>Festivals</th><th>Change role</th></tr></thead>
        <tbody>${list.map((u) => html`
          <tr>
            <td><b>${u.name}</b><div class="muted small">${u.org_name || ""}</div></td>
            <td>${pill(u.role === "attendee" ? "" : "approved", u.role)}</td>
            <td>${u.role_status ? html`${statusPill(u.role_status)} <span class="muted small">${u.requested_role || ""}</span>${u.role_note ? html`<div class="muted small">“${u.role_note}”</div>` : ""}` : html`<span class="muted">—</span>`}</td>
            <td>${u.events}</td>
            <td><div class="row">
              <select data-role-for="${u.id}" style="width:auto">
                ${["attendee", "organizer", "sponsor"].map((r) => html`<option ${r === u.role ? raw("selected") : ""}>${r}</option>`)}
              </select>
              <button class="btn small" data-action="set-role" data-id="${u.id}">Save</button>
            </div></td>
          </tr>`)}</tbody>
      </table></div>`}`;
}

// ---- activity log ----------------------------------------------------------------------------
const LOG_FILTERS = [["", "All"], ["role.", "Roles"], ["event.", "Festivals"], ["challenge.", "Quests"], ["submission.", "Photos"], ["admin.", "Admin logins"]];
const ACTIONS = {
  "user.created": "joined QuestMap",
  "role.requested": (d) => `requested the ${d.role} role${d.org_name ? ` for ${d.org_name}` : ""}`,
  "role.approved": (d) => `approved ${d.user} as ${d.role}`,
  "role.rejected": (d) => `rejected ${d.user}'s ${d.role} request`,
  "role.changed": (d) => `changed ${d.user}'s role: ${d.from} → ${d.to}`,
  "event.requested": (d) => `requested festival “${d.name}”`,
  "event.created": (d) => `created festival “${d.name}”`,
  "event.approved": (d) => `approved festival “${d.name}”`,
  "event.rejected": (d) => `rejected festival “${d.name}”`,
  "subevent.created": (d) => `added “${d.name}” to the lineup`,
  "challenge.created": (d) => `created ${d.source} quest “${d.title}”`,
  "challenge.ai_approved": (d) => `approved quest “${d.title}”`,
  "challenge.ai_flagged": (d) => `sent quest “${d.title}” to admin review`,
  "challenge.ai_removed": (d) => `removed quest “${d.title}”`,
  "challenge.approved": (d) => `approved quest “${d.title}”`,
  "challenge.removed": (d) => `removed quest “${d.title}”`,
  "challenge.deleted": (d) => `deleted quest “${d.title}”`,
  "submission.approved": (d) => `approved ${d.user}'s photo for “${d.challenge}”${d.points ? ` (+${d.points})` : ""}`,
  "submission.rejected": (d) => `rejected ${d.user}'s photo for “${d.challenge}”`,
  "submission.ai_flagged": (d) => `sent ${d.user}'s photo for “${d.challenge}” to admin review`,
  "admin.login": "signed in to the console",
  "admin.login_failed": (d) => `failed admin sign-in${d.username ? ` as “${d.username}”` : ""}`,
};

function logDetail(l) {
  const d = l.details || {};
  const bits = [];
  if (d.reason) bits.push(d.reason);
  if (d.category && d.category !== "ok") bits.push(`category: ${d.category}`);
  if (d.confidence != null) bits.push(`AI confidence ${Math.round(d.confidence * 100)}%`);
  if (d.note) bits.push(`note: “${d.note}”`);
  if (d.ip) bits.push(`ip ${d.ip}`);
  if (l.event_name) bits.push(`🎪 ${l.event_name}`);
  return bits.join(" · ");
}

function logView() {
  const f = state.logFilter;
  return html`
    <div class="head"><div><h1>Activity log</h1><div class="muted">Every decision by people, the AI and admins — newest first.</div></div></div>
    <form class="filters" data-form="log-filter">
      ${LOG_FILTERS.map(([v, label]) => html`<button type="button" class="chip ${f.action === v ? "on" : ""}" data-action="log-action" data-value="${v}">${label}</button>`)}
      <select name="actor_type" style="width:auto">
        ${[["", "anyone"], ["user", "users"], ["ai", "AI"], ["admin", "admins"], ["system", "system"]].map(([v, l]) => html`<option value="${v}" ${f.actor_type === v ? raw("selected") : ""}>${l}</option>`)}
      </select>
      <input name="q" class="grow" style="min-width:180px" placeholder="Search names, titles, reasons…" value="${f.q}" />
      <button class="btn small">Search</button>
    </form>
    <div class="card">
      ${state.log.length ? state.log.map(logLine) : html`<div class="empty">No entries match.</div>`}
      ${!state.logDone && state.log.length ? html`<div class="row" style="justify-content:center;margin-top:12px"><button class="btn small" data-action="log-more">Load older entries</button></div>` : ""}
    </div>`;
}

function logLine(l) {
  const a = ACTIONS[l.action];
  const text = typeof a === "function" ? a(l.details || {}) : a || l.action;
  const detail = logDetail(l);
  return html`
    <div class="log-line">
      <div class="muted small">${when(l.at)}</div>
      <div>${pill(l.actor_type, l.actor_type === "ai" ? `🤖 ${l.actor_name}` : l.actor_name || l.actor_type)}</div>
      <div class="what"><b>${text}</b> <span class="mono muted">${l.action}</span>${detail ? html`<div class="detail">${detail}</div>` : ""}</div>
    </div>`;
}

async function loadLog() {
  const f = state.logFilter;
  const params = new URLSearchParams({ limit: "50" });
  if (f.action) params.set("action", f.action);
  if (f.actor_type) params.set("actor_type", f.actor_type);
  if (f.q) params.set("q", f.q);
  const last = state.log[state.log.length - 1];
  if (last) params.set("before", last.id);
  const rows = await adminApi("GET", `/api/admin/log?${params}`);
  state.log.push(...rows);
  state.logDone = rows.length < 50;
}

// ================================ ORGANIZER PORTAL ==============================================
async function showPortal() {
  state.portal = await api("GET", "/api/portal/me");
  store.user = state.portal.user;
  renderPortal();
}

function renderPortal() {
  const { user, events, challenges, submissions } = state.portal;
  app.innerHTML = html`
    <div class="portal">
      <div class="head">
        <div class="brand"><span class="logo">🎪</span><h1>Organizer portal<small>Signed in as ${user.name}</small></h1></div>
        <div class="row"><a class="btn small ghost" href="/">Open app ↗</a><button class="btn small" data-action="portal-refresh">↻</button><button class="btn small" data-action="logout">Sign out</button></div>
      </div>
      ${accountCard(user)}
      ${user.role === "organizer" ? html`
        <section class="section">
          <div class="head"><h2>Your festivals</h2><button class="btn primary" data-action="toggle-event-form">${state.showEventForm ? "Close form" : "＋ Request a festival"}</button></div>
          ${state.showEventForm ? eventForm("org-event", "Send for approval") : ""}
          ${events.length ? html`<div class="items">${events.map(myEventItem)}</div>` : html`<div class="empty">No festivals yet. Request one — an admin will review it.</div>`}
        </section>` : ""}
      <section class="section">
        <h2>Your community quests</h2>
        ${challenges.length ? html`<div class="card table-wrap"><table class="table">
          <thead><tr><th>Quest</th><th>Festival</th><th>Status</th><th>Why</th></tr></thead>
          <tbody>${challenges.map((c) => html`<tr><td><b>${c.title}</b></td><td>${c.event_name}</td><td>${statusPill(c.status)}</td><td class="small muted">${c.review_note ? `Admin: ${c.review_note}` : c.ai_message || ""}</td></tr>`)}</tbody>
        </table></div>` : html`<div class="empty">Quests you create in the app show up here with the AI's decision.</div>`}
      </section>
      <section class="section">
        <h2>Your photos</h2>
        ${submissions.length ? html`<div class="card table-wrap"><table class="table">
          <thead><tr><th>Quest</th><th>Status</th><th>Points</th><th>Details</th></tr></thead>
          <tbody>${submissions.map((s) => html`<tr><td><b>${s.challenge_title}</b><div class="muted small">${when(s.created_at)}</div></td><td>${statusPill(s.status)}</td><td>${s.points_awarded}</td><td class="small muted">${s.reason}</td></tr>`)}</tbody>
        </table></div>` : html`<div class="empty">No photos yet.</div>`}
      </section>
    </div>`.s;
  initMaps(app);
}

function accountCard(u) {
  const role = u.role;
  let icon, title, text, form = "";
  if (role === "organizer" || role === "sponsor") {
    icon = "✅"; title = `You're an approved ${role}`;
    text = role === "organizer"
      ? "Request festivals below. Once approved, add official quests from the app."
      : "Create sponsored quests directly in the app.";
  } else if (u.role_status === "pending") {
    icon = "⏳"; title = `Your ${u.requested_role} request is waiting for an admin`;
    text = `Sent ${ago(u.role_requested_at)}. Refresh this page later to see the decision.`;
  } else {
    icon = u.role_status === "rejected" ? "❌" : "👋";
    title = u.role_status === "rejected" ? `Your ${u.requested_role} request was rejected` : "You're an attendee";
    text = u.role_status === "rejected" && u.role_note ? `Admin note: “${u.role_note}”. You can ask again.` : "Want to run a festival or sponsor quests? Ask an admin for the role.";
    form = html`
      <form class="row wrap" data-form="role-request" style="margin-top:12px">
        <select name="role" style="width:auto"><option value="organizer">organizer</option><option value="sponsor">sponsor</option></select>
        <input name="org_name" class="grow" placeholder="Organization (optional)" value="${u.org_name || ""}" maxlength="60" />
        <button class="btn primary">Request role</button>
      </form>`;
  }
  return html`<div class="card"><div class="status-card"><span class="big">${icon}</span><div><h3>${title}</h3><div class="muted small">${text}</div></div></div>${form}</div>`;
}

const myEventItem = (e) => html`
  <div class="card item">
    <div class="row"><h3 class="grow">${e.emoji} ${e.name}</h3>${statusPill(e.status)}</div>
    <div class="meta muted small"><span>📍 ${e.venue || "no venue"}</span><span>· 🗓 ${dateRange(e.starts_at, e.ends_at)}</span></div>
    <div class="minimap" data-lat="${e.lat}" data-lng="${e.lng}" data-emoji="${e.emoji}"></div>
    ${e.review_note ? html`<div class="small">Admin note: “${e.review_note}”</div>` : ""}
    <div class="muted small">${e.sub_event_count} stages/artists · ${e.challenge_count} live quests</div>
    ${e.status !== "rejected" ? html`
      <form class="row" data-form="sub-event" data-event="${e.id}">
        <input name="name" class="grow" placeholder="Add an artist, stage or panel" maxlength="80" required />
        <select name="kind" style="width:auto"><option>artist</option><option>stage</option><option>panel</option><option>workshop</option><option>food</option></select>
        <button class="btn small">Add</button>
      </form>` : ""}
    ${e.status === "approved" ? html`<a class="small" href="/?event=${e.id}&tab=map">Open in the app →</a>` : ""}
  </div>`;

// ================================ MAPS ============================================================
function tiles(map) {
  window.L.tileLayer("https://{s}.basemap.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
    maxZoom: 19, attribution: "© OpenStreetMap, © CARTO",
  }).addTo(map);
}
const pinIcon = (emoji) => window.L.divIcon({ className: "", html: `<div class="pin">${esc(emoji || "📍")}</div>`, iconSize: [30, 30], iconAnchor: [15, 28] });

function initMaps(root) {
  if (!leafletReady()) {
    root.querySelectorAll(".minimap").forEach((el) => { el.outerHTML = `<div class="muted small">📍 ${esc(el.dataset.lat)}, ${esc(el.dataset.lng)}</div>`; });
    root.querySelectorAll(".picker").forEach((el) => { el.outerHTML = `<div class="muted small">Map unavailable — check your internet connection.</div>`; });
    return;
  }
  root.querySelectorAll(".minimap").forEach((el) => {
    const ll = [Number(el.dataset.lat), Number(el.dataset.lng)];
    const map = window.L.map(el, { zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: false }).setView(ll, 14);
    tiles(map);
    window.L.marker(ll, { icon: pinIcon(el.dataset.emoji) }).addTo(map);
  });
  root.querySelectorAll(".picker").forEach((el) => {
    const form = el.closest("form");
    const map = window.L.map(el).setView(DEFAULT_CENTER, 12);
    tiles(map);
    let marker;
    map.on("click", (ev) => {
      const { lat, lng } = ev.latlng;
      form.lat.value = lat.toFixed(6); form.lng.value = lng.toFixed(6);
      form.querySelector("[data-coords]").textContent = `📍 ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      const icon = pinIcon(form.emoji.value);
      marker ? marker.setLatLng(ev.latlng).setIcon(icon) : (marker = window.L.marker(ev.latlng, { icon }).addTo(map));
    });
  });
}

// ================================ EVENTS (clicks & forms) ===========================================
document.addEventListener("click", async (ev) => {
  const el = ev.target.closest("[data-action]");
  if (!el) return;
  const a = el.dataset.action;
  if (el.tagName === "A") ev.preventDefault();
  try {
    if (a === "login-tab") { state.loginTab = el.dataset.tab; renderLogin(); }
    else if (a === "logout") logout();
    else if (a === "tab") { state.tab = el.dataset.tab; state.showEventForm = false; await loadTab(); }
    else if (a === "refresh") await loadTab();
    else if (a === "jump") document.getElementById(el.dataset.target)?.scrollIntoView({ behavior: "smooth" });
    else if (a === "toggle-event-form") { state.showEventForm = !state.showEventForm; state.mode === "admin" ? renderMain() : renderPortal(); }
    else if (a === "portal-refresh") await showPortal();
    else if (a === "decide") {
      const card = el.closest(".item");
      const note = card.querySelector("input[name=note]")?.value || "";
      card.querySelectorAll("button").forEach((b) => (b.disabled = true));
      await adminApi("POST", `/api/admin/${el.dataset.kind}/${el.dataset.id}`, { decision: el.dataset.decision, note });
      toast(el.dataset.decision === "approve" ? "✅ Approved" : el.dataset.decision === "remove" ? "🗑 Removed" : "❌ Rejected");
      await loadTab();
    } else if (a === "set-role") {
      const role = document.querySelector(`[data-role-for="${el.dataset.id}"]`).value;
      await adminApi("POST", `/api/admin/users/${el.dataset.id}/role`, { role });
      toast(`Role saved: ${role}`);
      await loadTab();
    } else if (a === "log-action") {
      state.logFilter.action = el.dataset.value;
      state.log = []; state.logDone = false; await loadLog(); renderMain();
    } else if (a === "log-more") { await loadLog(); renderMain(); }
  } catch (e) {
    toast(e.message);
    el.closest(".item")?.querySelectorAll("button").forEach((b) => (b.disabled = false));
  }
});

document.addEventListener("submit", async (ev) => {
  const form = ev.target.closest("form[data-form]");
  if (!form) return;
  ev.preventDefault();
  const kind = form.dataset.form;
  const data = Object.fromEntries(new FormData(form));
  const errorEl = form.querySelector("[data-error]") || form.querySelector(".error");
  const button = form.querySelector("button:not([type=button])");
  if (button) button.disabled = true;
  try {
    if (kind === "admin-login") {
      const r = await api("POST", "/api/admin/login", { username: data.username, password: data.password });
      store.token = r.token; state.admin = r.user; state.mode = "admin"; state.tab = "queue";
      await showAdmin();
    } else if (kind === "org-login") {
      const u = await api("POST", "/api/login", { name: data.name, role: data.role || undefined, org_name: data.org_name || undefined });
      store.user = u; state.mode = "organizer";
      await showPortal();
      if (data.role) toast(u.role_status === "pending" ? "Request sent to the admins ⏳" : "Signed in");
    } else if (kind === "role-request") {
      await api("POST", "/api/portal/role-request", { role: data.role, org_name: data.org_name });
      toast("Request sent to the admins ⏳");
      await showPortal();
    } else if (kind === "org-event" || kind === "admin-event") {
      if (!data.lat) throw new Error("Click the map to place the festival");
      const body = { ...data, lat: Number(data.lat), lng: Number(data.lng), starts_at: data.starts_at || null, ends_at: data.ends_at || null };
      if (kind === "admin-event") {
        await adminApi("POST", "/api/admin/events", body);
        toast("🎪 Festival published"); state.showEventForm = false; await loadTab();
      } else {
        await api("POST", "/api/events", body);
        toast("Sent for approval ⏳"); state.showEventForm = false; await showPortal();
      }
    } else if (kind === "sub-event") {
      await api("POST", `/api/events/${form.dataset.event}/sub-events`, { name: data.name, kind: data.kind });
      toast(`Added “${data.name}”`);
      await showPortal();
    } else if (kind === "log-filter") {
      Object.assign(state.logFilter, { actor_type: data.actor_type, q: data.q.trim() });
      state.log = []; state.logDone = false; await loadLog(); renderMain();
    }
  } catch (e) {
    if (kind === "admin-login" || kind === "org-login") renderLogin(e.message);
    else if (errorEl) errorEl.textContent = e.message;
    else toast(e.message);
  } finally {
    if (button?.isConnected) button.disabled = false;
  }
});

// Keep the queue fresh while an admin watches it (skipped while typing a note).
setInterval(async () => {
  if (state.mode !== "admin" || state.tab !== "queue" || document.hidden) return;
  if (document.activeElement?.matches("input, textarea, select")) return;
  try {
    const q = await adminApi("GET", "/api/admin/queue");
    if (JSON.stringify(q) !== JSON.stringify(state.queue)) { state.queue = q; renderShell(); renderMain(); }
  } catch { /* ignore */ }
}, 15000);

boot();
