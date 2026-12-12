import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CATALOG_BY_TYPE } from "./catalog.js";

// Modelele 3D, construite din forme simple. Unități: metri. Axe: x = est, y = nord, z = sus.
// La rotație 0, „fața” unui model privește spre sud (-y). Toate formele sunt unite în două plase
// (una luminată, una care strălucește), ca harta să meargă fluid și pe telefon.

const WHITE = "#f5f0ff", DARK = "#2a1c4a", STEEL = "#6f678c", WOOD = "#7a5638", TRUNK = "#6b4a30";
const T = Math.PI * 2;

/** Adună forme colorate; `matrix` = poziția, rotația și mărimea obiectului pe hartă. */
class Kit {
  constructor(out, matrix) { this.out = out; this.matrix = matrix; }

  put(geometry, color, x = 0, y = 0, z = 0, { glow = false, rx = 0, ry = 0, rz = 0 } = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.deleteAttribute("uv");
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    g.applyMatrix4(this.matrix);
    const c = new THREE.Color(color), n = g.attributes.position.count, colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    (glow ? this.out.glow : this.out.solid).push(g);
    return this;
  }
  /** Cutie cu baza la înălțimea z. */
  box(w, d, h, color, x, y, z = 0, o) { return this.put(new THREE.BoxGeometry(w, d, h), color, x, y, z + h / 2, o); }
  /** Cilindru / con vertical cu baza la înălțimea z. */
  cyl(r0, r1, h, color, x, y, z = 0, seg = 12, o) {
    return this.put(new THREE.CylinderGeometry(r1, r0, h, seg).rotateX(Math.PI / 2), color, x, y, z + h / 2, o);
  }
  ball(r, color, x, y, z, o, seg = 16) { return this.put(new THREE.SphereGeometry(r, seg, Math.ceil(seg / 2)).rotateX(Math.PI / 2), color, x, y, z, o); }
  /** Inel; implicit orizontal, `o.rx` îl ridică în picioare. */
  ring(r, tube, color, x, y, z, o, seg = 32) { return this.put(new THREE.TorusGeometry(r, tube, 6, seg), color, x, y, z, o); }
  /** Bară între două puncte. */
  bar(a, b, r, color, o, seg = 5) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va);
    const g = new THREE.CylinderGeometry(r, r, d.length(), seg)
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    const m = va.add(vb).multiplyScalar(0.5);
    return this.put(g, color, m.x, m.y, m.z, o);
  }
  /** O parte care se învârte în jurul axei date, cu pivotul în (x, y, z). */
  spin(axis, speed, x, y, z, build) {
    const out = { solid: [], glow: [] };
    build(new Kit(out, new THREE.Matrix4()));
    this.out.spinners.push({ out, axis, speed, matrix: this.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z)) });
    return this;
  }
}

const around = (n, r, fn) => { for (let i = 0; i < n; i++) fn(Math.cos((i / n) * T) * r, Math.sin((i / n) * T) * r, i); };
const tree = (k, x, y, s, color) => k.cyl(0.35 * s, 0.25 * s, 2 * s, TRUNK, x, y, 0, 5).cyl(2 * s, 0, 4.2 * s, color, x, y, 1.6 * s, 7).cyl(1.5 * s, 0, 3.2 * s, color, x, y, 3.6 * s, 7);

const MODELS = {
  arena(k, c) {
    k.cyl(34, 34, 0.25, "#3b2a5c", 0, -44, 0, 40).ring(34, 0.35, c, 0, -44, 0.4, { glow: true }, 48);
    k.box(64, 18, 2.4, DARK, 0, 0);
    k.box(30, 1, 13, c, 0, 5, 4, { glow: true });
    for (const s of [-1, 1]) {
      k.box(12, 1, 10, "#5ef4ff", s * 23, 4, 4, { glow: true });
      k.box(3, 3, 22, STEEL, s * 16.5, -7).box(3, 3, 22, STEEL, s * 16.5, 7);
      k.box(3, 3, 16, STEEL, s * 31, -6).box(3, 3, 16, STEEL, s * 31, 6);
      k.box(15, 17, 1.2, "#4a3478", s * 24, 0, 16);
      k.box(3.5, 2, 9, "#120a24", s * 12.5, -8.5, 8);
      k.box(12, 9, 3, "#4a3478", s * 36, -40).box(12, 0.5, 0.6, "#ffd23f", s * 36, -44.6, 3, { glow: true }); // platforme VIP
      k.bar([s * 16.5, -7, 22], [s * 9, -30, 46], 0.25, c, { glow: true }).bar([s * 31, -6, 16], [s * 34, -34, 40], 0.2, "#5ef4ff", { glow: true });
    }
    k.box(38, 18, 1.6, "#4a3478", 0, 0, 22).box(38, 0.6, 0.8, c, 0, -9.2, 22.4, { glow: true });
  },
  stage(k, c) {
    k.box(24, 12, 1.6, DARK, 0, 0).box(17, 0.8, 8, c, 0, 5, 2.2, { glow: true });
    for (const s of [-1, 1]) k.box(1.2, 1.2, 12, STEEL, s * 11, -5).box(1.2, 1.2, 12, STEEL, s * 11, 5).box(2, 1.6, 6, "#120a24", s * 9, -5.4, 4);
    k.box(25, 12.5, 1, "#4a3478", 0, 0, 12).box(25, 0.4, 0.6, c, 0, -6.4, 12.2, { glow: true });
    k.cyl(13, 13, 0.2, "#3b2a5c", 0, -19, 0, 28);
  },
  gate(k, c) {
    for (const s of [-1, 1]) k.box(2.4, 2.4, 9, "#4a3478", s * 8, 0).box(0.5, 2.6, 9, c, s * 6.7, 0, 0, { glow: true });
    k.box(20, 2.6, 2.6, DARK, 0, 0, 9).box(16, 0.3, 1.4, c, 0, -1.5, 9.6, { glow: true });
  },
  tower(k, c) {
    for (const [x, y] of [[-2, -2], [2, -2], [2, 2], [-2, 2]]) k.bar([x, y, 0], [x * 0.5, y * 0.5, 14], 0.25, STEEL);
    k.cyl(3, 3, 0.6, DARK, 0, 0, 14, 8).cyl(2.4, 2.4, 2.4, c, 0, 0, 14.6, 8, { glow: true }).cyl(3.2, 0, 2.4, DARK, 0, 0, 17, 8);
  },
  wheel(k, c) {
    const R = 18, Z = 21.5;
    for (const y of [-3.5, 3.5]) k.bar([-10, y * 1.6, 0], [0, y, Z], 0.55, WHITE).bar([10, y * 1.6, 0], [0, y, Z], 0.55, WHITE);
    k.box(24, 13, 0.8, DARK, 0, 0);
    k.spin("y", 0.12, 0, 0, Z, (w) => {
      for (const y of [-2, 2]) w.ring(R, 0.35, c, 0, y, 0, { glow: true, rx: Math.PI / 2 }, 48).ring(R * 0.55, 0.2, "#5ef4ff", 0, y, 0, { glow: true, rx: Math.PI / 2 });
      w.bar([0, -4, 0], [0, 4, 0], 1, WHITE, undefined, 10);
      const colors = [c, "#5ef4ff", "#ffd23f", "#7dff9b"];
      around(16, R, (x, z, i) => {
        for (const y of [-2, 2]) w.bar([0, y, 0], [x, y, z], 0.12, WHITE);
        w.ball(1.5, colors[i % 4], x, 0, z, undefined, 8);
      });
    });
  },
  carousel(k, c) {
    k.cyl(7, 7, 0.8, DARK, 0, 0, 0, 20).cyl(1, 1, 5, WHITE, 0, 0, 0.8, 10);
    k.spin("z", 0.5, 0, 0, 0, (w) => {
      w.cyl(7.5, 0.4, 3, c, 0, 0, 5.4, 12).ring(7.4, 0.2, "#ffd23f", 0, 0, 5.4, { glow: true });
      around(8, 5.2, (x, y, i) => w.bar([x, y, 0.8], [x, y, 5.6], 0.1, "#ffd23f").box(1.6, 0.7, 1.2, i % 2 ? WHITE : "#5ef4ff", x, y, 1.8 + (i % 2) * 0.7));
    });
  },
  swing(k, c) {
    k.cyl(3, 2, 1, DARK, 0, 0, 0, 12).cyl(1, 0.8, 15, WHITE, 0, 0, 1, 10);
    k.spin("z", 0.9, 0, 0, 15, (w) => {
      w.cyl(6, 4, 1.6, c, 0, 0, 0, 16).ring(6, 0.25, "#ffd23f", 0, 0, 0, { glow: true });
      around(12, 1, (x, y) => w.bar([x * 5.6, y * 5.6, 0], [x * 9.5, y * 9.5, -8], 0.06, WHITE).ball(0.6, "#ffd23f", x * 9.5, y * 9.5, -8.2, undefined, 6));
    });
  },
  // Singurul model la care mărimea schimbă lungimea (100 m la mărimea 1), nu și înălțimea.
  zipline(k, c, size) {
    const L = 50 * size;
    for (const s of [-1, 1]) {
      const h = s < 0 ? 18 : 11;
      for (const [x, y] of [[-1.5, -1.5], [1.5, -1.5], [0, 1.8]]) k.bar([s * L + x, y, 0], [s * L, 0, h], 0.22, STEEL);
      k.cyl(2.2, 2.2, 0.5, DARK, s * L, 0, h - 2, 8).ball(0.7, c, s * L, 0, h + 0.6, { glow: true }, 8);
    }
    k.bar([-L, 0, 18], [0, 0, 12.8], 0.14, c, { glow: true }).bar([0, 0, 12.8], [L, 0, 11], 0.14, c, { glow: true });
  },
  planet(k, c) {
    k.cyl(2.4, 1.6, 1.6, DARK, 0, 0, 0, 12).ball(5, c, 0, 0, 6.2, undefined, 22);
    const band = `#${new THREE.Color(c).offsetHSL(0, 0, 0.12).getHexString()}`;
    k.ring(4.85, 0.32, band, 0, 0, 7.4, { rx: 0.2 }).ring(4.4, 0.4, band, 0, 0, 4, { rx: 0.2 }).ring(6.2, 0.12, c, 0, 0, 0.4, { glow: true });
  },
  saturn(k, c) {
    k.cyl(2.4, 1.6, 1.6, DARK, 0, 0, 0, 12).ball(4.4, c, 0, 0, 7, undefined, 22);
    for (const [r, t] of [[6.2, 0.35], [7.2, 0.45], [8.3, 0.3]]) k.put(new THREE.TorusGeometry(r, t, 3, 40).scale(1, 1, 0.3), "#e8c48a", 0, 0, 7, { rx: 0.4, ry: 0.25, glow: true });
  },
  dome(k, c) {
    k.put(new THREE.SphereGeometry(7, 12, 6, 0, T, 0, Math.PI / 2).rotateX(Math.PI / 2), c).ring(7, 0.3, WHITE, 0, 0, 0.3, { glow: true }).box(3, 2, 3, DARK, 0, -6.6);
  },
  tent(k, c) {
    k.cyl(10, 10, 4, WHITE, 0, 0, 0, 12);
    for (let i = 0; i < 12; i++) k.put(new THREE.ConeGeometry(11.5, 8, 1, 1, true, (i / 12) * T, T / 12).rotateX(Math.PI / 2), i % 2 ? WHITE : c, 0, 0, 8);
    k.bar([0, 0, 11], [0, 0, 15], 0.15, WHITE).box(2, 0.1, 1.2, c, 1, 0, 13.6, { glow: true }).box(4, 0.4, 3, DARK, 0, -10);
  },
  food(k, c) {
    k.box(6, 4, 2.8, DARK, 0, 0.4).box(5, 0.2, 1.2, "#ffe7a8", 0, -1.7, 1.2, { glow: true });
    for (let i = 0; i < 6; i++) k.box(1.1, 3, 0.3, i % 2 ? WHITE : c, -2.75 + i * 1.1, -2.4, 2.9, { rx: -0.18 });
    k.box(6, 4, 0.3, c, 0, 0.4, 2.8);
  },
  bar(k, c) {
    k.cyl(4.5, 4.5, 1.3, DARK, 0, 0, 0, 10).ring(4.5, 0.15, c, 0, 0, 1.35, { glow: true });
    around(5, 3.6, (x, y) => k.bar([x, y, 0], [x, y, 4], 0.15, WOOD));
    k.cyl(6, 0.6, 2.8, "#b98a4e", 0, 0, 4, 10);
  },
  building(k, c) {
    k.box(12, 9, 6, c, 0, 0).box(12.6, 9.6, 0.5, DARK, 0, 0, 6);
    for (const x of [-4, 0, 4]) k.box(2.2, 0.2, 2, "#ffe7a8", x, -4.6, 2.4, { glow: true });
  },
  court(k, c) {
    k.box(12, 22, 0.2, c, 0, 0);
    for (const x of [-5, 5]) k.box(0.2, 20, 0.06, WHITE, x, 0, 0.2, { glow: true });
    for (const y of [-10, 0, 10]) k.box(10, 0.2, 0.06, WHITE, 0, y, 0.2, { glow: true });
    k.box(11, 0.1, 1, WHITE, 0, 0, 0.2);
    for (const x of [-6, 6]) for (const y of [-11, 11]) k.bar([x, y, 0], [x, y, 6], 0.12, STEEL).ball(0.4, "#ffe7a8", x, y, 6, { glow: true }, 6);
  },
  rink(k, c) {
    k.put(new THREE.CylinderGeometry(10, 10, 0.3, 32).rotateX(Math.PI / 2).scale(1.4, 1, 1), c, 0, 0, 0.15);
    for (const r of [10, 6]) k.put(new THREE.TorusGeometry(r, 0.18, 5, 40).scale(1.4, 1, 1), WHITE, 0, 0, 0.8, { glow: r === 10 });
  },
  camping(k, c) {
    const colors = [c, "#5ef4ff", "#ff3df2", "#7dff9b"];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) k.cyl(2.2, 0, 2.2, colors[(i + j * 2) % 4], (i - 2) * 6.5, (j - 1) * 7, 0, 4);
  },
  umbrella(k, c) {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const x = (i - 1.5) * 5, y = (j - 0.5) * 6;
      k.bar([x, y, 0], [x, y, 2.6], 0.08, WHITE).cyl(1.9, 0, 0.9, (i + j) % 2 ? WHITE : c, x, y, 2.3, 8).box(0.8, 2, 0.35, WOOD, x + 1.4, y);
    }
  },
  palm(k, c) {
    k.bar([0, 0, 0], [0.5, 0, 4.5], 0.3, TRUNK).bar([0.5, 0, 4.5], [1.4, 0, 8.4], 0.24, TRUNK);
    around(7, 1, (x, y) => k.bar([1.4, 0, 8.4], [1.4 + x * 2, y * 2, 9], 0.26, c, undefined, 4).bar([1.4 + x * 2, y * 2, 9], [1.4 + x * 3.6, y * 3.6, 7.2], 0.18, c, undefined, 4));
  },
  trees(k, c) {
    // Pozițiile sunt fixe: aceeași hartă arată la fel la fiecare deschidere.
    for (const [x, y, s] of [[0, 0, 1.25], [4.6, 1.6, 0.95], [-4.2, 2.4, 1.05], [1.8, -4.6, 0.85], [-3.4, -3.8, 1.1], [6.4, -3.4, 0.75]]) tree(k, x, y, s, c);
  },
  heart(k, c) {
    k.cyl(2, 1.6, 0.8, DARK, 0, 0, 0, 16);
    // Conturul unei inimi, desenat din bare care strălucesc, pe două planuri.
    const at = (i) => { const t = (i / 28) * T, s = Math.sin(t); return [0.14 * 16 * s * s * s, 0.14 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]; };
    for (const y of [-0.45, 0.45]) for (let i = 0; i < 28; i++) {
      const [x0, z0] = at(i), [x1, z1] = at(i + 1);
      k.bar([x0, y, z0 + 3.2], [x1, y, z1 + 3.2], 0.2, y < 0 ? c : "#ff9df8", { glow: true });
    }
  },
  lights(k, c) {
    // Patru stâlpi și ghirlande care atârnă între ei.
    const P = [[-9, -9], [9, -9], [9, 9], [-9, 9]];
    for (const [x, y] of P) k.bar([x, y, 0], [x, y, 6.5], 0.12, WOOD);
    for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]]) for (let i = 1; i < 10; i++) {
      const t = i / 10, at = (j) => P[a][j] + (P[b][j] - P[a][j]) * t;
      k.ball(0.24, c, at(0), at(1), 6.4 - 1.6 * 4 * t * (1 - t), { glow: true }, 5);
    }
  },
  boat(k, c) {
    k.put(new THREE.CylinderGeometry(1.7, 1, 1.3, 10).rotateX(Math.PI / 2).scale(0.75, 2.4, 1), WOOD, 0, 0, 0.65);
    k.bar([0, 0.4, 1], [0, 0.4, 8.5], 0.1, WHITE);
    const sail = (y) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0.4, 2, 0, 0.4, 8.2, 0, y, 2, 0, 0.4, 2, 0, y, 2, 0, 0.4, 8.2], 3)); g.computeVertexNormals(); return g; };
    k.put(sail(4), c).put(sail(-2.6), "#ff3df2");
  },
  flag(k, c) {
    k.bar([0, 0, 0], [0, 0, 10], 0.15, WHITE).box(4, 0.12, 2.4, c, 2.1, 0, 7.4, { glow: true });
  },
};

const solidMaterial = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const glowMaterial = () => new THREE.MeshBasicMaterial({ vertexColors: true });

function meshes(out) {
  const group = new THREE.Group();
  for (const [list, material] of [[out.solid, solidMaterial], [out.glow, glowMaterial]]) {
    if (!list.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(list), material());
    mesh.frustumCulled = false; // camera hărții nu e o cameră three.js obișnuită
    list.forEach((g) => g.dispose());
    group.add(mesh);
  }
  return group;
}

/** Construiește toate obiectele. `toLocal(lng, lat)` = metri față de centrul festivalului. */
export function buildObjects(objects, toLocal) {
  const out = { solid: [], glow: [], spinners: [] };
  for (const o of objects) {
    const model = MODELS[o.type];
    if (!model) continue;
    const [x, y] = toLocal(o.lng, o.lat);
    const s = o.type === "zipline" ? 1 : o.size || 1;
    const matrix = new THREE.Matrix4()
      .makeRotationZ((-(o.rot || 0) * Math.PI) / 180)
      .scale(new THREE.Vector3(s, s, s))
      .setPosition(x, y, 0);
    model(new Kit(out, matrix), o.color || CATALOG_BY_TYPE[o.type].color, o.size || 1);
  }
  const group = meshes(out);
  const spinners = out.spinners.map(({ out, axis, speed, matrix }) => {
    const pivot = new THREE.Group();
    pivot.matrixAutoUpdate = false;
    pivot.matrix.copy(matrix);
    const inner = meshes(out);
    pivot.add(inner);
    group.add(pivot);
    return (seconds) => { inner.rotation[axis] = seconds * speed; };
  });
  return { group, spin: spinners.length ? (seconds) => spinners.forEach((f) => f(seconds)) : null };
}

export function disposeGroup(group) {
  group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
}
