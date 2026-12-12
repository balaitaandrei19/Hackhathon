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

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** „acum”, „4m”, „2h” — de când n-a mai trimis poziția. */
export const seenAgo = (s) => (s < 120 ? "now" : s < 3600 ? `${Math.round(s / 60)}m` : `${Math.round(s / 3600)}h`);
/** După 15 minute fără poziție nouă, pinul pălește: poate s-a mutat de atunci. */
const STALE_S = 15 * 60;

// Aceeași iconiță pentru același HTML: altfel Leaflet ar reconstrui pinul (și animația) la fiecare randare.
const iconCache = new Map();
const cachedIcon = (html, size, anchor) => {
  let icon = iconCache.get(html);
  if (!icon) {
    if (iconCache.size > 300) iconCache.clear();
    icon = L.divIcon({ className: "", html, iconSize: size, iconAnchor: anchor });
    iconCache.set(html, icon);
  }
  return icon;
};

const friendIcon = (p) =>
  cachedIcon(
    `<div class="friend-pin ${p.crew ? "crew" : ""} ${p.age_s > STALE_S ? "stale" : ""}">
      <div class="friend-ava">${p.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="">` : esc(p.name[0].toUpperCase())}</div>
      <span class="friend-name">${esc(p.name)} · ${seenAgo(p.age_s)}</span></div>`,
    [36, 36], [18, 18]
  );

const meetIcon = (label, draft) =>
  cachedIcon(
    `<div class="meet-pin ${draft ? "draft" : ""}"><i class="meet-ring"></i><div class="meet-flag">🚩</div><span class="meet-label">${esc(label || "Meet here")}</span></div>`,
    [40, 40], [20, 36]
  );

/** În modul „plasează provocarea”, o atingere pe hartă alege locul. */
function PickOnClick({ enabled, onPick }) {
  useMapEvents({ click: (e) => enabled && onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

/**
 * Harta evenimentului: scenele, provocările (pin colorat după tip, ✓ dacă e rezolvată),
 * raza provocării selectate, locul ales pentru o provocare nouă și poziția ta.
 * `social`: prietenii care își arată locația și punctul de întâlnire al echipei (vezi useSocial).
 * `meetDraft`: locul ales pentru un punct de întâlnire nou, cât timp panoul lui e deschis.
 */
export default function EventMap({ ev, location, selectedId, onSelect, pickMode, onPick, draft, social, meetDraft }) {
  const meet = meetDraft || social?.crew?.meet;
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
      {social?.people.map((p) => (
        <Marker key={`f${p.id}`} position={[p.lat, p.lng]} icon={friendIcon(p)} interactive={false} zIndexOffset={p.crew ? 300 : 200} />
      ))}
      {meet && (
        <Marker
          key={meetDraft ? "meet-draft" : `meet-${meet.at}`}
          position={[meet.lat, meet.lng]}
          icon={meetIcon(meet.label, !!meetDraft)}
          interactive={false}
          zIndexOffset={400}
        />
      )}
      {location && <Marker position={[location.lat, location.lng]} icon={youIcon} interactive={false} />}
    </MapContainer>
  );
}
