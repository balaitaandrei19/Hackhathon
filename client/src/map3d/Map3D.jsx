import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { draftHtml, friendHtml, meetHtml, questHtml, stageHtml, YOU_HTML } from "../app/pins.js";
import { SOURCES } from "../constants.js";
import { distanceMeters } from "../lib/format.js";
import { createMap3D } from "./engine.js";

const LABEL = { size: [0, 0], anchor: [0, 0] };
const labelPins = (objects) =>
  objects.filter((o) => o.label).map((o, i) => ({ ...LABEL, key: `label${i}`, lat: o.lat, lng: o.lng, html: stageHtml(o.label) }));

/** Ține o hartă 3D legată de viața componentei. `onFail` = browserul nu poate (fără WebGL). */
function useMap3D(center, scene, onClick, onFail) {
  const box = useRef(null);
  const click = useRef(onClick);
  click.current = onClick;
  const [map, setMap] = useState(null);

  useEffect(() => {
    if (!scene) return;
    let m;
    try {
      m = createMap3D(box.current, { center, scene, onClick: (at) => click.current?.(at) });
    } catch (err) {
      console.warn("map3d:", err.message);
      onFail?.();
      return;
    }
    m.setGround(scene.ground);
    m.setObjects(scene.objects);
    setMap(m);
    return () => { setMap(null); m.destroy(); };
  }, [scene]); // eslint-disable-line react-hooks/exhaustive-deps

  return [box, map];
}

/** Harta 3D a evenimentului. Primește exact aceleași date ca harta 2D (EventMap). */
export default function Map3D({ ev, location, selectedId, onSelect, pickMode, onPick, draft, social, meetDraft, onFail }) {
  const [scene, setScene] = useState(null);
  useEffect(() => {
    let alive = true;
    api.get(`/api/events/${ev.id}/map3d`).then((s) => alive && setScene(s)).catch(() => alive && onFail());
    return () => { alive = false; };
  }, [ev.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const [box, map] = useMap3D(ev, scene, pickMode ? onPick : null, onFail);
  const selected = ev.challenges.find((c) => c.id === selectedId);
  const meet = meetDraft || social?.crew?.meet;

  useEffect(() => {
    if (!map) return;
    const labels = labelPins(scene.objects);
    // Scenele din program care nu au deja un obiect cu nume lângă ele.
    const stages = ev.sub_events.filter((s, i, all) =>
      s.lat && !labels.some((l) => distanceMeters(l, s) < 40) && all.findIndex((x) => x.lat === s.lat && x.lng === s.lng) === i);
    map.setMarkers([
      ...labels,
      ...stages.map((s) => ({ ...LABEL, key: `st${s.id}`, lat: s.lat, lng: s.lng, html: stageHtml(s.location_name || s.name) })),
      ...ev.challenges.map((c) => ({
        key: `q${c.id}`, lat: c.lat, lng: c.lng, size: [36, 44], anchor: [18, 42], z: c.id === selectedId ? 5 : 2,
        html: questHtml(SOURCES[c.source].color, SOURCES[c.source].icon, { done: c.my_status === "approved", selected: c.id === selectedId }),
        onClick: pickMode ? null : () => onSelect(c.id),
      })),
      ...(draft?.lat ? [{ key: "draft", lat: draft.lat, lng: draft.lng, size: [36, 44], anchor: [18, 42], z: 6, html: draftHtml }] : []),
      ...(social?.people ?? []).map((p) => ({ key: `f${p.id}`, lat: p.lat, lng: p.lng, size: [36, 36], anchor: [18, 18], z: p.crew ? 4 : 3, html: friendHtml(p) })),
      ...(meet ? [{ key: meetDraft ? "meet-draft" : `meet-${meet.at}`, lat: meet.lat, lng: meet.lng, size: [40, 40], anchor: [20, 36], z: 5, html: meetHtml(meet.label, !!meetDraft) }] : []),
      ...(location ? [{ key: "you", lat: location.lat, lng: location.lng, size: [20, 20], anchor: [10, 10], z: 4, html: YOU_HTML }] : []),
    ]);
    map.setRadius(selected && { lat: selected.lat, lng: selected.lng, radius: selected.radius_m, color: SOURCES[selected.source].color });
  });

  return <div ref={box} className={`map map3d ${pickMode ? "picking" : ""}`} />;
}

/** Previzualizarea unei scene (coada de aprobări a adminului). */
export function ScenePreview({ center, scene }) {
  const [failed, setFailed] = useState(false);
  const [box, map] = useMap3D(center, scene, null, () => setFailed(true));
  useEffect(() => { map?.setMarkers(labelPins(scene.objects)); }, [map, scene]);
  if (failed) return <div className="notice warn small">This device can't show 3D maps.</div>;
  return <div ref={box} className="map3d scene-preview" />;
}
