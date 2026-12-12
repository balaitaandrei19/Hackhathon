// Harta 3D a festivalului: /api/events/:id/map3d
//
//   GET    /        scena publicată (oricine vede festivalul)
//   GET    /draft   ce se editează: propunerea în așteptare sau, dacă nu există, scena publicată
//   POST   /        { scene } → adminul publică direct; organizatorul trimite o propunere la aprobat
//   DELETE /        adminul scoate harta 3D (festivalul rămâne doar cu harta 2D)
import { Router } from "express";
import { get } from "../db.js";
import { audit } from "../audit.js";
import { currentUser, httpError, intId, visibleEvent } from "../lib.js";
import { cleanScene, liveMap, removeMap, saveMap } from "../map3d.js";

const router = Router({ mergeParams: true });

/** Festivalul + contul care îi poate edita harta: adminul sau organizatorul lui. */
async function editor(req) {
  const u = await currentUser(req, { allowAdmin: true });
  const e = await get("SELECT * FROM events WHERE id = $1", intId(req.params.id, "Event not found"));
  if (!e) throw httpError(404, "Event not found");
  const admin = u.role === "admin";
  if (!admin && !(u.role === "organizer" && e.organizer_id === u.id)) throw httpError(403, "Only the festival's organizer can edit its 3D map");
  if (e.status === "rejected") throw httpError(409, "This festival was rejected");
  return { u, e, admin };
}

router.get("/", async (req, res) => {
  const e = await visibleEvent(req.params.id, await currentUser(req, { required: false }));
  const map = await liveMap(e.id);
  if (!map) throw httpError(404, "This festival has no 3D map");
  res.json(map.scene);
});

router.get("/draft", async (req, res) => {
  const { e } = await editor(req);
  const m = await get(
    "SELECT scene, status FROM event_maps WHERE event_id = $1 AND status IN ('pending', 'approved') ORDER BY status = 'pending' DESC LIMIT 1", e.id
  );
  res.json({ event: { id: e.id, name: e.name, emoji: e.emoji, lat: e.lat, lng: e.lng }, scene: m?.scene ?? null, status: m?.status ?? null });
});

router.post("/", async (req, res) => {
  const { u, e, admin } = await editor(req);
  const scene = cleanScene(req.body?.scene, e);
  const saved = await saveMap(e.id, scene, u.id, { publish: admin });
  await audit({
    actor: u, action: admin ? "map3d.published" : "map3d.proposed", targetType: "event", targetId: e.id, eventId: e.id,
    details: { name: e.name, objects: scene.objects.length },
  });
  res.json(saved);
});

router.delete("/", async (req, res) => {
  const { u, e, admin } = await editor(req);
  if (!admin) throw httpError(403, "Ask an admin to remove the 3D map");
  if (!(await removeMap(e.id))) throw httpError(404, "This festival has no 3D map");
  await audit({ actor: u, action: "map3d.removed", targetType: "event", targetId: e.id, eventId: e.id, details: { name: e.name } });
  res.json({ ok: true });
});

export default router;
