import * as THREE from "three";
import { AttributionControl, Map as GLMap, Marker, MercatorCoordinate, NavigationControl, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { buildObjects, disposeGroup } from "./models.js";

setWorkerUrl(workerUrl);

// Motorul hărții 3D: MapLibre (teren, străzi, clădiri din OpenStreetMap) + un strat three.js
// cu obiectele festivalului. Nu știe nimic despre React sau despre provocări.

const empty = { type: "FeatureCollection", features: [] };
const isArea = ["match", ["geometry-type"], ["Polygon", "MultiPolygon"], true, false];
const isLine = ["match", ["geometry-type"], ["LineString", "MultiLineString"], true, false];
const roadWidth = (k) => ["interpolate", ["exponential", 1.8], ["zoom"], 13, 0.6 * k, 16, 3 * k, 19, 16 * k];
const kind = (k) => ["==", ["get", "kind"], k];

const STYLE = {
  version: 8,
  sources: {
    // Hărți vectoriale gratuite, fără cheie: https://openfreemap.org
    base: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
    ground: { type: "geojson", data: empty, attribution: "© OpenStreetMap contributors" },
    radius: { type: "geojson", data: empty },
  },
  layers: [
    { id: "land", type: "background", paint: { "background-color": "#1b1233" } },
    { id: "residential", type: "fill", source: "base", "source-layer": "landuse", filter: isArea, paint: { "fill-color": "#21163d" } },
    { id: "green", type: "fill", source: "base", "source-layer": "landcover", filter: isArea, paint: { "fill-color": ["match", ["get", "class"], "sand", "#5d4a3a", "#1c2a3a"], "fill-opacity": 0.8 } },
    { id: "water", type: "fill", source: "base", "source-layer": "water", filter: isArea, paint: { "fill-color": "#0c2f5e" } },
    { id: "ground", type: "fill", source: "ground", filter: isArea, paint: { "fill-color": ["match", ["get", "kind"], "grass", "#1f5140", "sand", "#8a6f4a", "water", "#1a5fa8", "#3a2a5c"] } },
    { id: "roads", type: "line", source: "base", "source-layer": "transportation", filter: ["all", isLine, ["!=", ["get", "class"], "rail"], ["!=", ["get", "class"], "path"]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#4a3a70", "line-width": roadWidth(1.4) } },
    { id: "rail", type: "line", source: "base", "source-layer": "transportation", filter: ["all", isLine, ["==", ["get", "class"], "rail"]], paint: { "line-color": "#6f678c", "line-width": roadWidth(0.5), "line-dasharray": [3, 2] } },
    { id: "walks", type: "line", source: "ground", filter: ["all", isLine, kind("path")], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#c9a6e8", "line-width": roadWidth(1), "line-opacity": 0.75 } },
    { id: "radius-fill", type: "fill", source: "radius", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.14 } },
    { id: "radius-line", type: "line", source: "radius", paint: { "line-color": ["get", "color"], "line-width": 2, "line-dasharray": [3, 2] } },
    { id: "buildings", type: "fill-extrusion", source: "base", "source-layer": "building", minzoom: 13, paint: { "fill-extrusion-color": "#4b3a7a", "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6], "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0], "fill-extrusion-opacity": 0.92 } },
  ],
  sky: { "sky-color": "#12082a", "horizon-color": "#5b2a7a", "fog-color": "#1b1233", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.75 },
};

const groundData = (ground = []) => ({
  type: "FeatureCollection",
  features: ground.map(({ kind, coords }) => ({
    type: "Feature",
    properties: { kind },
    geometry: kind === "path" ? { type: "LineString", coordinates: coords } : { type: "Polygon", coordinates: [[...coords, coords[0]]] },
  })),
});

const circle = ({ lat, lng, radius, color }) => {
  const dLat = radius / 111320, dLng = dLat / Math.cos((lat * Math.PI) / 180);
  const ring = Array.from({ length: 65 }, (_, i) => [lng + dLng * Math.cos((i / 64) * 2 * Math.PI), lat + dLat * Math.sin((i / 64) * 2 * Math.PI)]);
  return { type: "Feature", properties: { color }, geometry: { type: "Polygon", coordinates: [ring] } };
};

/** Stratul three.js, desenat cu aceeași cameră și același context WebGL ca harta. */
function objectsLayer(origin) {
  const o = MercatorCoordinate.fromLngLat(origin), unit = o.meterInMercatorCoordinateUnits();
  const toLocal = (lng, lat) => {
    const m = MercatorCoordinate.fromLngLat({ lng, lat });
    return [(m.x - o.x) / unit, -(m.y - o.y) / unit];
  };
  const place = new THREE.Matrix4().makeTranslation(o.x, o.y, o.z).scale(new THREE.Vector3(unit, -unit, unit));
  const scene = new THREE.Scene(), camera = new THREE.Camera();
  scene.add(new THREE.HemisphereLight("#d9c8ff", "#2a1640", 2.1));
  const sun = new THREE.DirectionalLight("#fff0dd", 2.2);
  sun.position.set(-60, -90, 120);
  scene.add(sun);

  let map, renderer, timer, objects = { group: new THREE.Group(), spin: null };
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const animate = () => { if (!document.hidden) map.triggerRepaint(); };

  return {
    id: "festival-objects",
    type: "custom",
    renderingMode: "3d",
    onAdd(m, gl) {
      map = m;
      renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true });
      renderer.autoClear = false;
      this.animate();
    },
    onRemove() {
      clearInterval(timer);
      disposeGroup(objects.group);
      renderer.dispose();
    },
    /** Părțile mobile (roata, caruselul) se redesenează de ~30 de ori pe secundă, doar dacă există. */
    animate() {
      clearInterval(timer);
      if (map && objects.spin && !calm) timer = setInterval(animate, 33);
    },
    setObjects(list) {
      scene.remove(objects.group);
      disposeGroup(objects.group);
      objects = buildObjects(list, toLocal);
      scene.add(objects.group);
      this.animate();
      map?.triggerRepaint();
    },
    render(gl, { defaultProjectionData }) {
      camera.projectionMatrix.fromArray(defaultProjectionData.mainMatrix).multiply(place);
      if (!calm) objects.spin?.(performance.now() / 1000);
      renderer.resetState();
      renderer.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight); // pânza se poate redimensiona
      renderer.render(scene, camera);
      renderer.resetState();
    },
  };
}

/**
 * Pornește o hartă 3D în `container`. Aruncă o eroare dacă browserul nu poate (fără WebGL).
 * @param {{ center: {lat, lng}, scene: object, onClick?: (at) => void }} options
 */
export function createMap3D(container, { center, scene, onClick }) {
  const map = new GLMap({
    container,
    style: STYLE,
    center: [center.lng, center.lat],
    zoom: 16, pitch: 55, bearing: 0,
    ...scene?.view,
    minZoom: 13, maxZoom: 19.5, maxPitch: 70,
    maxBounds: [[center.lng - 0.06, center.lat - 0.04], [center.lng + 0.06, center.lat + 0.04]],
    attributionControl: false,
    canvasContextAttributes: { antialias: true },
  });
  map.addControl(new AttributionControl({ compact: true }), "bottom-left");
  map.addControl(new NavigationControl({ showZoom: false, visualizePitch: true }), "top-right");
  map.on("error", (e) => console.warn("map3d:", e.error?.message)); // ex. fără internet: rămân terenul și obiectele

  // De departe, numele s-ar suprapune: le ascundem din CSS.
  const far = () => container.classList.toggle("far", map.getZoom() < 15.4);
  map.on("zoom", far);
  far();

  const layer = objectsLayer([center.lng, center.lat]);
  const ready = new Promise((resolve) => map.once("style.load", () => { map.addLayer(layer); resolve(); }));
  if (onClick) map.on("click", (e) => onClick({ lat: e.lngLat.lat, lng: e.lngLat.lng }));

  // Pinii sunt HTML obișnuit (aceiași ca pe harta 2D); îi actualizăm după cheie, fără să-i recreăm.
  const markers = new Map();
  function setMarkers(list) {
    const seen = new Set();
    for (const m of list) {
      seen.add(m.key);
      let entry = markers.get(m.key);
      if (!entry) {
        const el = document.createElement("div");
        entry = { el, marker: new Marker({ element: el, anchor: "top-left", offset: [-m.anchor[0], -m.anchor[1]] }) };
        el.addEventListener("click", (e) => {
          if (!entry.onClick) return;
          e.stopPropagation();
          entry.onClick();
        });
        entry.marker.setLngLat([m.lng, m.lat]).addTo(map);
        markers.set(m.key, entry);
      }
      entry.onClick = m.onClick;
      if (entry.html !== m.html) entry.el.innerHTML = entry.html = m.html;
      Object.assign(entry.el.style, { width: `${m.size[0]}px`, height: `${m.size[1]}px`, zIndex: m.z || 1, pointerEvents: m.onClick ? "auto" : "none", cursor: "pointer" });
      entry.marker.setLngLat([m.lng, m.lat]);
    }
    for (const [key, entry] of markers) if (!seen.has(key)) { entry.marker.remove(); markers.delete(key); }
  }

  return {
    map,
    setMarkers,
    setObjects: (objects) => layer.setObjects(objects),
    setGround: (ground) => ready.then(() => map.getSource("ground")?.setData(groundData(ground))),
    setRadius: (c) => ready.then(() => map.getSource("radius")?.setData(c ? circle(c) : empty)),
    /** Unghiul curent al camerei, ca să poată fi salvat ca vedere de pornire. */
    view: () => ({ zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }),
    destroy: () => map.remove(),
  };
}
