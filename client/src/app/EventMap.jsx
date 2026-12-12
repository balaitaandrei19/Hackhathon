import L from "leaflet";
import { Circle, MapContainer, Marker, TileLayer, useMapEvents } from "react-leaflet";
import { SOURCES } from "../constants.js";

// ---- iconițele de pe hartă (HTML desenat cu CSS: .pin, .you-dot, .stage-label) ----
const questIcon = (color, symbol, { done, selected } = {}) =>
  L.divIcon({
    className: "",
    html: `<div class="pin-wrap ${done ? "done" : "open"} ${selected ? "sel" : ""}" style="--c:${color}"><i class="pin-ring"></i><div class="pin"><span>${done ? "✓" : symbol}</span></div></div>`,
    iconSize: [36, 44],
    iconAnchor: [18, 42],
  });

const youIcon = L.divIcon({ className: "", html: `<div class="you-dot"><i></i></div>`, iconSize: [20, 20], iconAnchor: [10, 10] });

const stageIcon = (label) =>
  L.divIcon({ className: "", html: `<div class="stage-label">${label.replace(/</g, "&lt;")}</div>`, iconSize: [0, 0] });

const draftIcon = questIcon("#ffffff", "＋", { selected: true });

/** În modul „plasează provocarea”, o atingere pe hartă alege locul. */
function PickOnClick({ enabled, onPick }) {
  useMapEvents({ click: (e) => enabled && onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

/**
 * Harta evenimentului: scenele, provocările (pin colorat după tip, ✓ dacă e rezolvată),
 * raza provocării selectate, locul ales pentru o provocare nouă și poziția ta.
 */
export default function EventMap({ ev, location, selectedId, onSelect, pickMode, onPick, draft }) {
  // O singură etichetă pentru fiecare loc (mai mulți artiști pot cânta pe aceeași scenă).
  const stages = [];
  const seen = new Set();
  for (const s of ev.sub_events) {
    const label = s.location_name || s.name;
    if (s.lat && !seen.has(label)) {
      seen.add(label);
      stages.push(s);
    }
  }
  const selected = ev.challenges.find((c) => c.id === selectedId);

  return (
    <MapContainer center={[ev.lat, ev.lng]} zoom={16} className={`map ${pickMode ? "picking" : ""}`} zoomControl={false}>
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        maxZoom={19}
        className="dark-tiles"
      />
      <PickOnClick enabled={pickMode} onPick={onPick} />
      {stages.map((s) => (
        <Marker key={`st${s.id}`} position={[s.lat, s.lng]} icon={stageIcon(s.location_name || s.name)} interactive={false} />
      ))}
      {selected && (
        <Circle
          center={[selected.lat, selected.lng]}
          radius={selected.radius_m}
          pathOptions={{ color: SOURCES[selected.source].color, weight: 1.5, fillOpacity: 0.1, dashArray: "6 6", className: "quest-radius" }}
        />
      )}
      {ev.challenges.map((c) => {
        const src = SOURCES[c.source];
        return (
          <Marker
            key={c.id}
            position={[c.lat, c.lng]}
            icon={questIcon(src.color, src.icon, { done: c.my_status === "approved", selected: c.id === selectedId })}
            eventHandlers={{ click: () => !pickMode && onSelect(c.id) }}
          />
        );
      })}
      {draft?.lat && <Marker position={[draft.lat, draft.lng]} icon={draftIcon} />}
      {location && <Marker position={[location.lat, location.lng]} icon={youIcon} interactive={false} />}
    </MapContainer>
  );
}
