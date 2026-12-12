/** Tipurile de provocări: eticheta, culoarea pinului și simbolul de pe hartă. */
export const SOURCES = {
  official: { label: "Official", color: "#5ef4ff", icon: "★" },
  sponsor: { label: "Sponsored", color: "#ffd23f", icon: "◆" },
  ai: { label: "AI Quest", color: "#b388ff", icon: "✦" },
  community: { label: "Community", color: "#7dff9b", icon: "●" },
};

/** Bara de jos din ecranul unui eveniment: [id, iconiță, text]. */
export const TABS = [
  ["map", "🗺️", "Map"],
  ["quests", "🎯", "Quests"],
  ["lineup", "📅", "Lineup"],
  ["hype", "🔥", "Hype"],
  ["rank", "🏆", "Rank"],
  ["me", "👤", "Me"],
];

/** Starea de spirit citită de AI din comentarii. */
export const SENTIMENT = {
  ecstatic: "🤩 Ecstatic",
  positive: "😊 Positive",
  mixed: "😐 Mixed",
  negative: "😬 Negative",
};

/** Valorile goale ale formularului de provocare nouă. */
export const EMPTY_QUEST = {
  title: "",
  description: "",
  proof: "",
  sub_event_id: "",
  points: "",
  radius_m: 150,
  reward: "",
  reward_claimable: true,
  reward_stock: "",
  hashtag: "",
};

export const POINTS_PER_LEVEL = 200;
export const levelOf = (points) => Math.floor((points || 0) / POINTS_PER_LEVEL) + 1;
export const levelProgress = (points) => (((points || 0) % POINTS_PER_LEVEL) * 100) / POINTS_PER_LEVEL;
