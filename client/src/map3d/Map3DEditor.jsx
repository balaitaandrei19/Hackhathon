import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { stageHtml } from "../app/pins.js";
import { Button, ErrorText, Splash } from "../ui/bits.jsx";
import { useToast } from "../ui/Toasts.jsx";
import { CATALOG, CATALOG_BY_TYPE } from "./catalog.js";
import { createMap3D } from "./engine.js";

const COLORS = ["#ff3df2", "#5ef4ff", "#ffd23f", "#7dff9b", "#b388ff", "#ff8a3d", "#2f7bff", "#f5f0ff"];

/**
 * Editorul hărții 3D: alegi un obiect, atingi harta ca să-l pui, apoi îl rotești, îi schimbi mărimea,
 * culoarea sau numele. Adminul publică direct; organizatorul trimite propunerea la aprobat.
 */
export default function Map3DEditor({ eventId, onClose, onSaved }) {
  const { user } = useAuth();
  const toast = useToast();
  const admin = user.role === "admin";
  const box = useRef(null);
  const [draft, setDraft] = useState(null);     // { event, scene, status } de la server
  const [map, setMap] = useState(null);
  const [objects, setObjects] = useState([]);
  const [tool, setTool] = useState(null);       // tipul care se pune la următoarea atingere, sau "move"
  const [selected, setSelected] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const change = (fn) => { setObjects(fn); setDirty(true); };
  const patch = (fields) => change((list) => list.map((o, i) => (i === selected ? { ...o, ...fields } : o)));

  useEffect(() => {
    api.get(`/api/events/${eventId}/map3d/draft`)
      .then((d) => { setDraft(d); setObjects(d.scene?.objects ?? []); })
      .catch((e) => setError(e.message));
  }, [eventId]);

  // Atingerea hărții: pune un obiect nou sau îl mută pe cel selectat.
  const onTap = useRef(null);
  onTap.current = (at) => {
    if (tool === "move" && selected != null) { patch(at); setTool(null); }
    else if (tool) { setSelected(objects.length); change((list) => [...list, { type: tool, ...at, rot: 0, size: 1 }]); setTool(null); }
    else setSelected(null);
  };

  useEffect(() => {
    if (!draft) return;
    let m;
    try {
      m = createMap3D(box.current, { center: draft.event, scene: draft.scene ?? { view: { zoom: 17 } }, onClick: (at) => onTap.current(at) });
    } catch {
      setError("This device can't show 3D maps. Try another browser.");
      return;
    }
    m.setGround(draft.scene?.ground);
    setMap(m);
    return () => { setMap(null); m.destroy(); };
  }, [draft]);

  useEffect(() => { map?.setObjects(objects); }, [map, objects]);
  useEffect(() => {
    map?.setMarkers(objects.map((o, i) => ({
      key: `o${i}`, lat: o.lat, lng: o.lng, size: [26, 26], anchor: [13, 13], z: i === selected ? 3 : 1,
      html: `<button type="button" class="obj-dot ${i === selected ? "on" : ""}" title="${CATALOG_BY_TYPE[o.type].name}">${CATALOG_BY_TYPE[o.type].icon}</button>${o.label ? stageHtml(o.label) : ""}`,
      onClick: tool ? null : () => setSelected(i),
    })));
  }, [map, objects, selected, tool]);

  const close = () => { if (!dirty || confirm("Leave without saving the 3D map?")) onClose(); };

  async function save() {
    setBusy("save");
    setError("");
    try {
      const scene = { view: map.view(), objects, ground: draft.scene?.ground ?? [] };
      const res = await api.post(`/api/events/${eventId}/map3d`, { scene });
      toast(res.status === "approved" ? "3D map published" : "3D map sent for approval", { icon: res.status === "approved" ? "🧊" : "⏳", kind: "ok" });
      onSaved();
    } catch (err) {
      setError(err.message);
      setBusy("");
    }
  }

  async function remove() {
    if (!confirm("Remove the 3D map? Fans will only see the 2D map.")) return;
    setBusy("remove");
    try {
      await api.del(`/api/events/${eventId}/map3d`);
      toast("3D map removed", { icon: "🗑" });
      onSaved();
    } catch (err) {
      setError(err.message);
      setBusy("");
    }
  }

  const obj = selected != null ? objects[selected] : null;
  const hint = tool === "move" ? "Tap the new place on the map"
    : tool ? `Tap the map to place: ${CATALOG_BY_TYPE[tool].name}`
    : "Pick an object from the list, then tap the map. Drag with two fingers or the right mouse button to tilt.";

  return createPortal(
    <div className="editor3d" role="dialog" aria-modal="true" aria-label="3D map editor">
      <header className="editor3d-top">
        <div className="grow"><div className="eyebrow">3D map</div><b className="ellipsis">{draft ? `${draft.event.emoji} ${draft.event.name}` : "Loading…"}</b></div>
        {admin && draft?.status && <button className="btn small danger" disabled={!!busy} onClick={remove}>Remove</button>}
        <button className="btn small ghost" onClick={close}>Close</button>
        <Button className="small primary" busy={busy === "save"} disabled={!map || !objects.length || !!busy} onClick={save}>{admin ? "Publish" : "Send for approval"}</Button>
      </header>

      <div className={`editor3d-map ${tool ? "picking" : ""}`}>
        <div ref={box} className="map map3d" />
        {!draft && !error && <Splash />}
        <div className="map-hint">{hint}</div>
      </div>

      <div className="editor3d-panel">
        <ErrorText>{error}</ErrorText>
        {draft?.status === "pending" && !admin && <div className="notice small">⏳ Your last version is waiting for an admin. Sending again replaces it.</div>}
        {obj && (
          <div className="card flat stack tight">
            <div className="row spread">
              <b>{CATALOG_BY_TYPE[obj.type].icon} {CATALOG_BY_TYPE[obj.type].name}</b>
              <div className="row">
                <button className={`btn tiny ${tool === "move" ? "cyan" : ""}`} onClick={() => setTool(tool === "move" ? null : "move")}>Move</button>
                <button className="btn tiny" onClick={() => { setSelected(objects.length); change((l) => [...l, { ...obj, lng: obj.lng + 0.0003 }]); }}>Copy</button>
                <button className="btn tiny danger" onClick={() => { change((l) => l.filter((_, i) => i !== selected)); setSelected(null); setTool(null); }}>Delete</button>
              </div>
            </div>
            <input className="input" value={obj.label ?? ""} maxLength={40} onChange={(e) => patch({ label: e.target.value })} placeholder="Name shown on the map (optional)" aria-label="Object name" />
            <label className="slider"><span>Rotate</span><input type="range" min={0} max={355} step={5} value={obj.rot ?? 0} onChange={(e) => patch({ rot: Number(e.target.value) })} /><output>{Math.round(obj.rot ?? 0)}°</output></label>
            <label className="slider"><span>Size</span><input type="range" min={0.3} max={4} step={0.1} value={obj.size ?? 1} onChange={(e) => patch({ size: Number(e.target.value) })} /><output>×{(obj.size ?? 1).toFixed(1)}</output></label>
            <div className="swatches">
              {COLORS.map((c) => <button key={c} type="button" className={(obj.color ?? CATALOG_BY_TYPE[obj.type].color) === c ? "on" : ""} style={{ background: c }} onClick={() => patch({ color: c })} aria-label={`Colour ${c}`} />)}
            </div>
          </div>
        )}
        <div className="palette">
          {CATALOG.map((c) => (
            <button key={c.type} type="button" className={tool === c.type ? "on" : ""} onClick={() => { setSelected(null); setTool(tool === c.type ? null : c.type); }}>
              <span>{c.icon}</span><small>{c.name}</small>
            </button>
          ))}
        </div>
        <div className="muted tiny">{objects.length} / 250 objects. The current camera angle is saved as the starting view. Buildings and streets come from OpenStreetMap.</div>
      </div>
    </div>,
    document.body
  );
}
