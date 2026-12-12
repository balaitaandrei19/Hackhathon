/** Tipurile de provocări: eticheta, culoarea pinului și simbolul de pe hartă. */
export const SOURCES = {
  official: { label: "Official", color: "#7cf7ff", icon: "★" },
  sponsor: { label: "Sponsored", color: "#ffd23f", icon: "◆" },
  ai: { label: "AI Quest", color: "#b388ff", icon: "✦" },
  community: { label: "Community", color: "#7dff9b", icon: "●" },
};

/** Rolurile din ecranul de login. Organizer/Sponsor trimit o cerere care trebuie aprobată în /admin. */
export const ROLES = [
  { id: "attendee", title: "Attendee", text: "Hunt quests, rate sets, climb the board" },
  { id: "organizer", title: "Organizer", text: "Drop official quests & read the hype" },
  { id: "sponsor", title: "Sponsor", text: "Run branded challenges with rewards" },
];

/** Bara de jos din ecranul unui eveniment: [id, iconiță, text]. */
export const TABS = [
  ["map", "🗺️", "Map"],
  ["quests", "🎯", "Quests"],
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
  hashtag: "",
};
