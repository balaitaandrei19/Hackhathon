// Harta 3D a unui festival: validarea scenei și operațiile pe tabela event_maps.
//
// O scenă e doar JSON:
//   view:    { zoom, pitch, bearing }                        camera de pornire
//   objects: [{ type, lat, lng, rot, size, color, label }]   modelele 3D (desenate în client/src/map3d/models.js)
//   ground:  [{ kind, coords: [[lng, lat], ...] }]           iarbă, nisip, piațete și alei (opțional)
import { get, run, transaction } from "./db.js";
import { haversine, httpError } from "./lib.js";

/** Trebuie să corespundă cu CATALOG din client/src/map3d/catalog.js. */
export const OBJECT_TYPES = [
  "arena", "stage", "tower", "gate", "wheel", "carousel", "swing", "zipline", "planet", "saturn", "dome", "tent",
  "food", "bar", "building", "court", "rink", "camping", "umbrella", "palm", "trees", "heart", "lights", "boat", "flag",
];
const GROUND_KINDS = ["grass", "sand", "plaza", "water", "path"];
const MAX_OBJECTS = 250, MAX_GROUND = 120, MAX_POINTS = 200, MAX_DISTANCE_M = 3000;

const num = (v, min, max, fallback) => {
  const n = typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};
const round = (n, d) => Number(n.toFixed(d));

/** Păstrează doar câmpurile cunoscute, în limite sigure; aruncă 400 dacă scena nu e validă. */
export function cleanScene(raw, event) {
  const near = (lat, lng) => {
    if (typeof lat !== "number" || typeof lng !== "number" || !(haversine(lat, lng, event.lat, event.lng) <= MAX_DISTANCE_M)) {
      throw httpError(400, "Everything on the 3D map has to be within 3 km of the festival");
    }
  };
  const objects = Array.isArray(raw?.objects) ? raw.objects : [];
  const ground = Array.isArray(raw?.ground) ? raw.ground : [];
  if (!objects.length) throw httpError(400, "Add at least one object to the 3D map");
  if (objects.length > MAX_OBJECTS) throw httpError(400, `A 3D map has at most ${MAX_OBJECTS} objects`);
  if (ground.length > MAX_GROUND) throw httpError(400, "Too many ground areas");
  return {
    view: {
      zoom: round(num(raw.view?.zoom, 13, 19, 16), 2),
      pitch: round(num(raw.view?.pitch, 0, 70, 55), 1),
      bearing: round(num(raw.view?.bearing, -360, 360, 0), 1),
    },
    objects: objects.map((o) => {
      if (!OBJECT_TYPES.includes(o?.type)) throw httpError(400, "Unknown 3D object");
      near(o.lat, o.lng);
      const label = String(o.label ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
      return {
        type: o.type, lat: round(o.lat, 6), lng: round(o.lng, 6),
        rot: round(((num(o.rot, -3600, 3600, 0) % 360) + 360) % 360, 1),
        size: round(num(o.size, 0.3, 4, 1), 2),
        ...(/^#[0-9a-f]{6}$/i.test(o.color) && { color: o.color }),
        ...(label && { label }),
      };
    }),
    ground: ground.map((g) => {
      const min = g?.kind === "path" ? 2 : 3;
      if (!GROUND_KINDS.includes(g?.kind) || !Array.isArray(g.coords) || g.coords.length < min || g.coords.length > MAX_POINTS) {
        throw httpError(400, "Invalid ground area");
      }
      return { kind: g.kind, coords: g.coords.map((p) => { near(p?.[1], p?.[0]); return [round(p[0], 6), round(p[1], 6)]; }) };
    }),
  };
}

export const liveMap = (eventId) => get("SELECT scene FROM event_maps WHERE event_id = $1 AND status = 'approved'", eventId);

/** Coloane pentru listele de festivaluri: are hartă publicată? ce s-a întâmplat cu ultima versiune? */
export const MAP3D_COLUMNS = `
  EXISTS (SELECT 1 FROM event_maps m WHERE m.event_id = e.id AND m.status = 'approved') AS has_map3d,
  (SELECT m.status FROM event_maps m WHERE m.event_id = e.id ORDER BY m.id DESC LIMIT 1) AS map3d_status,
  (SELECT m.review_note FROM event_maps m WHERE m.event_id = e.id ORDER BY m.id DESC LIMIT 1) AS map3d_note`;

/** Salvează o scenă: publicată imediat (admin) sau ca propunere, care o înlocuiește pe cea în așteptare. */
export function saveMap(eventId, scene, userId, { publish }) {
  return transaction(async (tx) => {
    await tx.get("SELECT 1 FROM events WHERE id = $1 FOR UPDATE", eventId); // două salvări simultane: pe rând
    await tx.run("UPDATE event_maps SET status = 'replaced' WHERE event_id = $1 AND status = ANY($2)", eventId, publish ? ["pending", "approved"] : ["pending"]);
    return (await tx.run(
      `INSERT INTO event_maps (event_id, scene, status, created_by, reviewed_at)
       VALUES ($1, $2::jsonb, $3, $4, CASE WHEN $5 THEN now() END) RETURNING id, status`,
      eventId, JSON.stringify(scene), publish ? "approved" : "pending", userId, publish
    )).rows[0];
  });
}

/** Decizia adminului pe o propunere. Întoarce null dacă a fost deja rezolvată sau înlocuită. */
export function reviewMap(id, approve, note) {
  return transaction(async (tx) => {
    const m = await tx.get("SELECT id, event_id FROM event_maps WHERE id = $1 AND status = 'pending'", id);
    if (!m) return null;
    await tx.get("SELECT 1 FROM events WHERE id = $1 FOR UPDATE", m.event_id);
    if (approve) await tx.run("UPDATE event_maps SET status = 'replaced' WHERE event_id = $1 AND status = 'approved'", m.event_id);
    const { rows } = await tx.run(
      "UPDATE event_maps SET status = $2, review_note = $3, reviewed_at = now() WHERE id = $1 AND status = 'pending' RETURNING id, event_id, status",
      id, approve ? "approved" : "rejected", note
    );
    if (!rows.length) throw httpError(409, "This 3D map was already reviewed"); // anulează și „replaced” de mai sus
    return rows[0];
  });
}

export const removeMap = async (eventId) =>
  (await run("UPDATE event_maps SET status = 'replaced' WHERE event_id = $1 AND status IN ('approved', 'pending')", eventId)).rowCount;
