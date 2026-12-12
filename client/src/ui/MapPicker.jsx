import L from "leaflet";
import { MapContainer, Marker, TileLayer, useMapEvents } from "react-leaflet";

// Hărți mici pentru portal și consolă: alegerea locului unui festival și previzualizarea lui.

const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const DEFAULT_CENTER = [44.4268, 26.1025]; // București

export const emojiPin = (emoji) =>
  L.divIcon({
    className: "",
    html: `<div class="pin festival" style="--c:#ff3df2"><span>${String(emoji || "📍").replace(/</g, "&lt;")}</span></div>`,
    iconSize: [36, 44],
    iconAnchor: [18, 42],
  });

function ClickToPick({ onPick }) {
  useMapEvents({ click: (e) => onPick({ lat: +e.latlng.lat.toFixed(6), lng: +e.latlng.lng.toFixed(6) }) });
  return null;
}

/** Hartă pe care dai click ca să pui pinul. `value` = { lat, lng } sau null. */
export function MapPicker({ value, onChange, emoji, height = 280, zoom = 12 }) {
  return (
    <div className="map-frame" style={{ height }}>
      <MapContainer center={value ? [value.lat, value.lng] : DEFAULT_CENTER} zoom={zoom} style={{ height: "100%" }} attributionControl>
        <TileLayer url={TILE_URL} attribution={ATTRIBUTION} className="dark-tiles" maxZoom={19} />
        <ClickToPick onPick={onChange} />
        {value && <Marker position={[value.lat, value.lng]} icon={emojiPin(emoji)} />}
      </MapContainer>
      {!value && <div className="map-hint">Tap the map to drop the pin</div>}
    </div>
  );
}

/** Previzualizare fixă a unui loc. */
export function MiniMap({ lat, lng, emoji, height = 150 }) {
  return (
    <div className="map-frame" style={{ height }}>
      <MapContainer
        center={[lat, lng]}
        zoom={14}
        style={{ height: "100%" }}
        zoomControl={false}
        attributionControl={false}
        dragging={false}
        scrollWheelZoom={false}
        doubleClickZoom={false}
        touchZoom={false}
        keyboard={false}
      >
        <TileLayer url={TILE_URL} className="dark-tiles" />
        <Marker position={[lat, lng]} icon={emojiPin(emoji)} interactive={false} />
      </MapContainer>
    </div>
  );
}
