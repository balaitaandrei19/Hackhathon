// Textele omenești pentru intrările din jurnal (audit_log.action → propoziție).

const ACTIONS = {
  "user.created": "joined QuestMap",
  "auth.login": (d) => `signed in${d.portal === "partners" ? " to the partner portal" : ""}`,
  "auth.login_failed": (d) => `failed sign-in${d.name ? ` as “${d.name}”` : ""}`,
  "auth.logout": "signed out",
  "account.password_set": "set a password for an old account",
  "account.password_changed": "changed their password",
  "account.profile_updated": (d) => `updated their profile${d.changed ? ` (${d.changed.join(", ").replace("_", " ")})` : ""}`,
  "account.avatar_changed": (d) => (d.removed ? "removed their profile photo" : "changed their profile photo"),
  "account.social_linked": (d) => `connected their ${d.provider} account`,
  "account.social_unlinked": (d) => `disconnected their ${d.provider} account`,
  "friend.requested": (d) => `sent ${d.user} a friend request`,
  "friend.accepted": (d) => `accepted ${d.user}'s friend request`,
  "friend.removed": (d) => `${d.was === "pending" ? "dropped the friend request with" : "unfriended"} ${d.user}`,
  "crew.created": (d) => `created crew “${d.crew}”`,
  "crew.invited": (d) => `invited ${d.user} to crew “${d.crew}”`,
  "crew.joined": (d) => `joined crew “${d.crew}”`,
  "crew.left": (d) => `left crew “${d.crew}”${d.disbanded ? " (crew disbanded)" : ""}`,
  "crew.meet_set": (d) => `set the meet point of “${d.crew}”${d.label ? ` (${d.label})` : ""}`,
  "account.created": (d) => `created ${d.role} account “${d.user}”${d.org_name ? ` (${d.org_name})` : ""}`,
  "account.password_reset": (d) => `reset the password of ${d.user}`,
  "account.disabled": (d) => `disabled ${d.user}'s account`,
  "account.enabled": (d) => `re-enabled ${d.user}'s account`,
  "partner.requested": (d) => `requested ${d.role === "organizer" ? "an" : "a"} ${d.role} account${d.org_name ? ` for ${d.org_name}` : ""}`,
  "partner.approved": (d) => `approved ${d.user} as ${d.role}`,
  "partner.rejected": (d) => `rejected ${d.user}'s ${d.role} request`,
  "role.requested": (d) => `requested the ${d.role} role`,
  "role.approved": (d) => `approved ${d.user} as ${d.role}`,
  "role.rejected": (d) => `rejected ${d.user}'s ${d.role} request`,
  "role.changed": (d) => `changed ${d.user}'s role: ${d.from} → ${d.to}`,
  "event.requested": (d) => `requested festival “${d.name}”`,
  "event.created": (d) => `created festival “${d.name}”`,
  "event.approved": (d) => `approved festival “${d.name}”`,
  "event.rejected": (d) => `rejected festival “${d.name}”`,
  "map3d.proposed": (d) => `proposed a 3D map for “${d.name}”`,
  "map3d.published": (d) => `published a 3D map for “${d.name}”`,
  "map3d.approved": (d) => `approved the 3D map of “${d.name}”`,
  "map3d.rejected": (d) => `rejected the 3D map of “${d.name}”`,
  "map3d.removed": (d) => `removed the 3D map of “${d.name}”`,
  "subevent.updated": (d) => `changed “${d.name}” in the lineup`,
  "subevent.deleted": (d) => `removed “${d.name}” from the lineup`,
  "lineup.saved": (d) => `saved “${d.set}” to their lineup`,
  "lineup.unsaved": (d) => `removed “${d.set}” from their lineup`,
  "challenge.flash_started": (d) => `announced flash quest “${d.title}”`,
  "subevent.created": (d) => `added “${d.name}” to the lineup`,
  "challenge.created": (d) => `created ${d.window === "flash" ? "flash" : d.source} quest “${d.title}”${d.for ? ` for ${d.for}` : ""}`,
  "challenge.ai_approved": (d) => `approved quest “${d.title}”`,
  "challenge.ai_flagged": (d) => `sent quest “${d.title}” to admin review`,
  "challenge.ai_removed": (d) => `removed quest “${d.title}”`,
  "challenge.approved": (d) => `approved quest “${d.title}”`,
  "challenge.removed": (d) => `removed quest “${d.title}”`,
  "challenge.deleted": (d) => `deleted quest “${d.title}”`,
  "submission.approved": (d) => `approved ${d.user}'s photo for “${d.challenge}”${d.points ? ` (+${d.points})` : ""}`,
  "submission.rejected": (d) => `rejected ${d.user}'s photo for “${d.challenge}”`,
  "submission.ai_flagged": (d) => `sent ${d.user}'s photo for “${d.challenge}” to admin review`,
  "reward.claimed": (d) => `handed out “${d.reward}” to ${d.user} (${d.challenge})`,
  "admin.login": "signed in to the console",
  "admin.login_failed": (d) => `failed admin sign-in${d.username ? ` as “${d.username}”` : ""}`,
};

export function logText(entry) {
  const a = ACTIONS[entry.action];
  return typeof a === "function" ? a(entry.details || {}) : a || entry.action;
}

export function logDetail(entry) {
  const d = entry.details || {};
  const bits = [];
  if (d.reason) bits.push(d.reason);
  if (d.category && d.category !== "ok") bits.push(`category: ${d.category}`);
  if (d.confidence != null) bits.push(`AI ${Math.round(d.confidence * 100)}% sure`);
  if (d.note) bits.push(`note: “${d.note}”`);
  if (d.ip) bits.push(`ip ${d.ip}`);
  if (entry.event_name) bits.push(`🎪 ${entry.event_name}`);
  return bits.join(" · ");
}

export const ACTOR_ICON = { user: "👤", ai: "🤖", admin: "🛡️", system: "⚙️" };

export function ago(iso) {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)} h ago`;
  return new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });
}

export const when = (iso) =>
  iso ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
