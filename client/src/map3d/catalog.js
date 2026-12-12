/** Obiectele care se pot pune pe harta 3D (aceleași tipuri ca OBJECT_TYPES din server/src/map3d.js). */
export const CATALOG = [
  { type: "arena", icon: "🏟️", name: "Main stage", color: "#ff3df2" },
  { type: "stage", icon: "🎤", name: "Stage", color: "#5ef4ff" },
  { type: "gate", icon: "🚪", name: "Entrance", color: "#ffd23f" },
  { type: "tower", icon: "🗼", name: "Tower", color: "#b388ff" },
  { type: "wheel", icon: "🎡", name: "Ferris wheel", color: "#ff3df2" },
  { type: "carousel", icon: "🎠", name: "Carousel", color: "#ffd23f" },
  { type: "swing", icon: "🎢", name: "Swing ride", color: "#5ef4ff" },
  { type: "zipline", icon: "🧗", name: "Zip line", color: "#7dff9b" },
  { type: "planet", icon: "🌍", name: "Planet", color: "#ff8a3d" },
  { type: "saturn", icon: "🪐", name: "Ringed planet", color: "#ffd9a0" },
  { type: "dome", icon: "🔮", name: "Dome", color: "#b388ff" },
  { type: "tent", icon: "🎪", name: "Big tent", color: "#ff3df2" },
  { type: "food", icon: "🍔", name: "Food stall", color: "#ff8a3d" },
  { type: "bar", icon: "🍹", name: "Bar", color: "#5ef4ff" },
  { type: "building", icon: "🏠", name: "Building", color: "#8a6bd1" },
  { type: "court", icon: "🎾", name: "Sports court", color: "#2f7bff" },
  { type: "rink", icon: "🛼", name: "Roller rink", color: "#ff8a3d" },
  { type: "camping", icon: "⛺", name: "Camping", color: "#ffd23f" },
  { type: "umbrella", icon: "🏖️", name: "Beach umbrellas", color: "#ffd23f" },
  { type: "palm", icon: "🌴", name: "Palm tree", color: "#4fd17a" },
  { type: "trees", icon: "🌳", name: "Trees", color: "#2f8f5b" },
  { type: "heart", icon: "💗", name: "Neon heart", color: "#ff3df2" },
  { type: "lights", icon: "✨", name: "Fairy lights", color: "#ffd98a" },
  { type: "boat", icon: "⛵", name: "Boat", color: "#f5f0ff" },
  { type: "flag", icon: "🚩", name: "Flag", color: "#ff3df2" },
];
export const CATALOG_BY_TYPE = Object.fromEntries(CATALOG.map((c) => [c.type, c]));

/** Harta 3D are nevoie de WebGL 2; pe dispozitivele fără, rămâne harta 2D. */
export const supports3D = () => {
  try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; }
};
