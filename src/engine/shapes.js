// Every 3D object on the site. Each builder returns a THREE.Group plus a few
// hints. The engine samples "strokes" (short tracer lines) from its edges and
// faces, so one set of strokes can turn into any object here.
//
// To add an object: write a builder, then add it to SHAPES at the bottom.
import * as THREE from 'three';
import land from './land.json';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// Small repeatable random generator, so objects look the same on every visit.
export function rng(seed = 7) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// paint: 'body' (blue), 'pale' (white) or 'hot' (vermilion)
function mesh(geo, paint = 'body', o = {}) {
  const m = new THREE.Mesh(geo);
  m.userData = { paint, ...o };
  return m;
}
const box = (w, h, d, x, y, z, paint, o) => {
  const m = mesh(new THREE.BoxGeometry(w, h, d), paint, o);
  m.position.set(x, y, z);
  return m;
};
// Round bar between two points
function bar(a, b, r = 0.03, paint, o) {
  const d = b.clone().sub(a);
  const m = mesh(new THREE.CylinderGeometry(r, r, d.length(), 8), paint, { edge: 0.35, ...o });
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  return m;
}
const tube = (pts, r, paint, seg = 40, o) =>
  mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 12), paint, { edge: 0.15, ...o });
const onX = (geo) => geo.rotateZ(Math.PI / 2);
const onZ = (geo) => geo.rotateX(Math.PI / 2);
// A part that turns: `w` is radians per second about the object's spin axis
function spinner(x, y, z, w) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.userData.spin = w;
  return g;
}

// ---------------------------------------------------------------- compressor
function blade(hub, span, chord, a0, a1, camber) {
  const g = new THREE.PlaneGeometry(1, 1, 8, 6);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const c = p.getX(i), s = p.getY(i) + 0.5;
    const ang = a0 + (a1 - a0) * s;
    const bend = camber * (1 - 4 * c * c);
    const x = c * chord * Math.cos(ang) - bend * Math.sin(ang);
    const z = c * chord * Math.sin(ang) + bend * Math.cos(ang);
    p.setXYZ(i, x, hub + s * span, z);
  }
  g.computeVertexNormals();
  return g;
}
function compressor() {
  const g = new THREE.Group();
  const rotor = spinner(0, 0, 0, 0.9), n = 22, m = 26;
  rotor.add(mesh(onX(new THREE.CylinderGeometry(1.02, 0.94, 0.95, 48)).translate(-0.5, 0, 0), 'body'));
  rotor.add(mesh(onX(new THREE.SphereGeometry(0.94, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2)).scale(0.75, 1, 1).translate(-0.97, 0, 0), 'pale', { edge: 0 }));
  for (let i = 0; i < n; i++) {
    const b = mesh(blade(0.96, 0.86, 0.72, 0.65, 1.05, 0.07), 'hot', { edge: 0.6 });
    b.position.x = -0.5; b.rotation.x = (i / n) * Math.PI * 2;
    rotor.add(b);
  }
  g.add(rotor);
  g.add(mesh(onX(new THREE.CylinderGeometry(1.08, 1.04, 0.85, 48)).translate(0.5, 0, 0), 'body'));
  for (let i = 0; i < m; i++) {
    const b = mesh(blade(1.04, 0.78, 0.6, -0.6, -0.4, -0.06), 'pale', { edge: 0.6 });
    b.position.x = 0.52; b.rotation.x = (i / m) * Math.PI * 2;
    g.add(b);
  }
  g.add(mesh(onX(new THREE.CylinderGeometry(0.34, 0.34, 0.9, 28)).translate(1.3, 0, 0), 'body'));
  for (const x of [-1.05, 1.02]) g.add(mesh(new THREE.TorusGeometry(1.92, 0.03, 8, 90).rotateY(Math.PI / 2).translate(x, 0, 0), 'pale', { edge: 0 }));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    g.add(bar(V(-1.05, Math.cos(a) * 1.92, Math.sin(a) * 1.92), V(1.02, Math.cos(a) * 1.92, Math.sin(a) * 1.92), 0.018, 'pale'));
  }
  return { group: g, axis: [1, 0, 0], yaw: -0.85, pitch: 0.22, scale: 1.02 };
}

// ------------------------------------------------------- PIV towing tank
function piv() {
  const g = new THREE.Group(), r = rng(3);
  const X = 1.95, Y = 0.62, Z = 0.6, f = 0.045;
  for (const y of [-Y, Y]) for (const z of [-Z, Z]) g.add(bar(V(-X, y, z), V(X, y, z), f, 'pale'));
  for (const x of [-X, 0, X]) for (const z of [-Z, Z]) g.add(bar(V(x, -Y - 0.75, z), V(x, Y, z), f, 'pale'));
  for (const x of [-X, X]) for (const y of [-Y, Y]) g.add(bar(V(x, y, -Z), V(x, y, Z), f, 'pale'));
  g.add(box(2 * X, 0.04, 2 * Z, 0, -Y, 0, 'body'));
  // Gantry carrying the plate
  for (const z of [-0.2, 0.2]) g.add(bar(V(-X, Y + 0.22, z), V(X, Y + 0.22, z), 0.03, 'pale'));
  g.add(box(0.42, 0.2, 0.62, -0.65, Y + 0.28, 0, 'hot'));
  g.add(bar(V(-0.65, Y + 0.2, 0), V(-0.65, 0.05, 0), 0.035, 'pale'));
  const plate = box(0.95, 0.05, 0.8, -0.65, 0.02, 0, 'pale'); plate.rotation.z = -0.21; g.add(plate);
  // High-speed camera
  g.add(box(0.36, 0.36, 0.42, 1.35, -0.5, 1.7, 'hot'));
  g.add(mesh(onZ(new THREE.CylinderGeometry(0.13, 0.15, 0.28, 24)).translate(1.35, -0.5, 1.38), 'pale'));
  g.add(bar(V(1.35, -0.6, 1.7), V(1.35, -1.37, 1.7), 0.04, 'pale'));
  // Laser sheet: tracers around the shed vortices
  const cores = [[-0.1, 0.12, 1], [0.38, -0.14, -1], [0.88, 0.14, 1], [1.4, -0.12, -1]];
  const extra = [];
  for (let i = 0; i < 5200; i++) {
    const c = cores[Math.floor(r() * 4)], rad = 0.05 + 0.3 * Math.sqrt(r()), a = r() * 6.283;
    extra.push({
      p: [c[0] + rad * Math.cos(a), c[1] + rad * Math.sin(a), (r() - 0.5) * 0.03],
      d: [-Math.sin(a) * c[2], Math.cos(a) * c[2], 0], n: [0, 0, 0], len: 0.07, tone: c[2] * 0.95,
      m: [c[0], c[1], 0, (c[2] * 0.35) / (0.18 + rad)]
    });
  }
  for (let i = 0; i < 1500; i++)
    extra.push({ p: [(r() - 0.5) * 2 * X, (r() - 0.5) * 1.9 * Y, 0], d: [1, (r() - 0.5) * 0.2, 0], n: [0, 0, 0], len: 0.08, tone: 0, m: [0, 0, 0, 0] });
  return { group: g, extra, extraShare: 0.5, axis: [0, 0, 1], yaw: -0.42, pitch: 0.2, scale: 1.16 };
}

// ----------------------------------------------------------- Bijuli UAV
function wing(chord, span, t = 0.12) {
  const s = new THREE.Shape(), N = 18, y = (x) => 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  for (let i = 0; i <= N; i++) { const x = (1 - Math.cos((i / N) * Math.PI)) / 2; i ? s.lineTo(x * chord, y(x) * chord) : s.moveTo(0, 0); }
  for (let i = N - 1; i > 0; i--) { const x = (1 - Math.cos((i / N) * Math.PI)) / 2; s.lineTo(x * chord, -y(x) * chord); }
  return new THREE.ExtrudeGeometry(s, { depth: span, bevelEnabled: false, steps: 6 }).translate(-chord / 2, 0, -span / 2);
}
function uav() {
  const g = new THREE.Group();
  const prof = [[0, -1.25], [0.13, -1.2], [0.2, -1.0], [0.23, -0.6], [0.22, 0], [0.13, 0.45], [0.07, 0.8], [0.055, 1.7], [0, 1.72]].map(([a, b]) => new THREE.Vector2(a, b));
  g.add(mesh(new THREE.LatheGeometry(prof, 28).rotateZ(-Math.PI / 2), 'body', { edge: 0.1 }));
  const w = mesh(wing(0.5, 4.5), 'pale', { edge: 0.3 }); w.position.set(-0.3, 0.27, 0); g.add(w);
  for (const s of [-1, 1]) {
    g.add(bar(V(-0.3, -0.12, s * 0.12), V(-0.3, 0.25, s * 0.95), 0.02, 'pale'));
    g.add(bar(V(-0.35, -0.15, s * 0.1), V(-0.3, -0.55, s * 0.42), 0.022, 'pale'));
    g.add(mesh(onZ(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 20)).translate(-0.3, -0.56, s * 0.45), 'body'));
    g.add(box(0.12, 0.02, 0.95, -0.02, 0.27, s * 1.65, 'hot'));
  }
  g.add(bar(V(-1, -0.12, 0), V(-1.02, -0.52, 0), 0.022, 'pale'));
  g.add(mesh(onZ(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 20)).translate(-1.02, -0.54, 0), 'body'));
  const fin = mesh(wing(0.42, 0.72, 0.1), 'pale'); fin.rotation.x = Math.PI / 2; fin.position.set(1.55, 0.36, 0); g.add(fin);
  const tail = mesh(wing(0.34, 1.35, 0.1), 'hot'); tail.position.set(1.62, 0.72, 0); g.add(tail);
  g.add(mesh(new THREE.SphereGeometry(0.13, 20, 14).translate(-0.75, -0.24, 0), 'hot', { edge: 0 }));
  const prop = spinner(-1.32, 0, 0, 9);
  for (const s of [0, 1]) { const b = box(0.02, 0.5, 0.07, 0, s ? -0.27 : 0.27, 0, 'pale'); b.rotation.y = 0.4; prop.add(b); }
  prop.add(mesh(new THREE.ConeGeometry(0.08, 0.16, 20).rotateZ(Math.PI / 2).translate(-0.04, 0, 0), 'hot'));
  g.add(prop);
  return { group: g, axis: [1, 0, 0], yaw: 0.65, pitch: 0.42, scale: 1.2, bob: 1 };
}

// --------------------------------------------- airfoil in the wind tunnel
function airfoil() {
  const g = new THREE.Group(), r = rng(5);
  const a = mesh(wing(1.9, 1.7), 'pale', { edge: 0.25 }); a.rotation.z = -0.2; g.add(a);
  g.add(bar(V(0, -0.12, 0), V(0, -1.35, 0), 0.05, 'body'));
  g.add(box(0.9, 0.16, 0.3, 0, -1.42, 0, 'hot'));
  g.add(box(0.2, 0.34, 0.42, 0.52, -1.42, 0, 'pale'));
  for (const x of [-2.1, 2.1]) {
    const c = [[-1.15, -1], [1.15, -1], [1.15, 1], [-1.15, 1]];
    c.forEach((q, i) => { const n = c[(i + 1) % 4]; g.add(bar(V(x, q[0], q[1]), V(x, n[0], n[1]), 0.022, 'body')); });
  }
  const extra = [];
  for (let i = 0; i < 6500; i++) {
    const row = (Math.floor(r() * 26) + 0.5) / 26;
    const y = (row - 0.5) * 2.1;
    extra.push({ p: [(r() - 0.5) * 4.4, y, (Math.floor(r() * 7) / 6 - 0.5) * 1.5], d: [1, 0, 0], n: [0, 0, 0], len: 0.15, tone: y > 0 && y < 0.55 ? 0.95 : 0, m: [0, 0, 0, 0.7 + (y > 0 && y < 0.6 ? 0.45 : 0)] });
  }
  return { group: g, extra, extraShare: 0.66, mode: 2, yaw: -0.38, pitch: 0.16, scale: 0.97 };
}

// ------------------------------------------------- thermal vacuum chamber
function chamber() {
  const g = new THREE.Group();
  const R = 1.08, L = 1.0, open = Math.PI * 1.45;
  const shell = (r, l) => onX(new THREE.CylinderGeometry(r, r, l, 56, 1, true, 0.35, open));
  g.add(mesh(shell(R, 2 * L), 'body', { edge: 0.12 }));
  g.add(mesh(shell(0.86, 1.8 * L), 'pale', { edge: 0.12 }));
  g.add(mesh(onX(new THREE.SphereGeometry(R, 44, 14, 0, Math.PI * 2, 0, Math.PI / 2)).scale(0.42, 1, 1).translate(-L, 0, 0), 'body', { edge: 0 }));
  for (const x of [-L, -0.35, 0.35, L]) g.add(mesh(new THREE.TorusGeometry(R + 0.02, 0.045, 8, 70, open).rotateY(Math.PI / 2).rotateX(-open / 2 - 0.35 + Math.PI * 0.725 + 2.6).translate(x, 0, 0), 'body', { edge: 0 }));
  // Nitrogen loops of the cryoshroud
  for (let i = 0; i < 6; i++) g.add(mesh(new THREE.TorusGeometry(0.74, 0.026, 8, 60).rotateY(Math.PI / 2).translate(-0.75 + i * 0.3, 0, 0), 'pale', { edge: 0 }));
  // Heated platen with a 6U CubeSat on it
  g.add(box(1.3, 0.06, 0.74, 0, -0.42, 0, 'hot'));
  g.add(box(0.72, 0.44, 0.34, 0, -0.14, 0, 'hot', { edge: 0.7 }));
  for (const s of [-1, 1]) g.add(box(0.7, 0.02, 0.36, 0, 0.09, s * 0.36, 'pale', { edge: 0.6 }));
  // Door swung open
  const door = mesh(onX(new THREE.CylinderGeometry(R, R, 0.1, 56)), 'pale', { edge: 0.4 }); door.rotation.y = -1.15; door.position.set(L + 0.45, 0, -R - 0.02 + 0.03); g.add(door);
  for (const x of [-0.7, 0.7]) for (const z of [-0.62, 0.62]) { g.add(bar(V(x, -0.88, z), V(x, -1.65, z * 1.15), 0.045, 'pale')); }
  for (const z of [-0.72, 0.72]) g.add(bar(V(-0.85, -1.65, z), V(0.85, -1.65, z), 0.045, 'pale'));
  return { group: g, yaw: 0.62, pitch: 0.24, scale: 1.2 };
}

// ------------------------------------------------ exhaust stack trolley
function trolley() {
  const g = new THREE.Group();
  const X = 1.35, Z = 0.72, y0 = -0.75, y1 = -0.2, y2 = 0.35;
  const rect = (y, x, z, r, p) => { const c = [V(-x, y, -z), V(x, y, -z), V(x, y, z), V(-x, y, z)]; c.forEach((q, i) => g.add(bar(q, c[(i + 1) % 4], r, p))); };
  g.add(box(2 * X, 0.05, 2 * Z, 0, y0, 0, 'body'));
  for (const z of [-Z, Z]) g.add(box(2 * X, 0.42, 0.03, 0, y0 + 0.22, z, 'body'));
  rect(y0, X, Z, 0.05, 'pale'); rect(y1, X, Z, 0.045, 'pale');
  rect(y2 - 0.22, X * 0.92, Z * 0.86, 0.03, 'pale'); rect(y2, X * 0.92, Z * 0.86, 0.035, 'pale'); rect(y2 + 0.2, X * 0.92, Z * 0.86, 0.03, 'pale');
  g.add(box(2 * X, 0.04, 2 * Z, 0, y1, 0, 'body'));
  for (const x of [-1, -0.33, 0.33, 1]) for (const s of [-1, 1]) {
    g.add(bar(V(x * X * 0.92, y1, s * Z * 0.86), V(x * X * 0.92, y2 + 0.2, s * Z * 0.86), 0.03, 'pale'));
    g.add(bar(V(x * X, y0, s * Z), V(x * X, y1, s * Z), 0.035, 'pale'));
  }
  for (const s of [-1, 1]) g.add(tube([V(X, y1, s * 0.5), V(X + 0.22, 0.35, s * 0.5), V(X + 0.5, 0.95, s * 0.5), V(X + 0.88, 1.05, s * 0.5)], 0.04, 'pale', 24));
  g.add(bar(V(X + 0.88, 1.05, -0.56), V(X + 0.88, 1.05, 0.56), 0.06, 'hot'));
  for (const x of [-1.1, 1.1]) for (const z of [-0.6, 0.6]) {
    g.add(box(0.16, 0.2, 0.14, x, y0 - 0.14, z, 'pale'));
    const w = spinner(x + 0.05, y0 - 0.38, z, -1.6);
    w.add(mesh(onZ(new THREE.CylinderGeometry(0.19, 0.19, 0.1, 24)), 'body', { edge: 0.5 })); g.add(w);
  }
  // Exhaust stacks in their racks
  const S = (z, y, k) => tube([V(-1.0, y, z), V(-0.5, y + 0.05 * k, z + 0.03), V(0, y + 0.22 * k, z), V(0.55, y + 0.12 * k, z - 0.04), V(1.02, y, z)], 0.13, 'hot', 40);
  g.add(S(-0.36, y1 + 0.2, 1), S(0, y1 + 0.2, 1.4), S(0.36, y1 + 0.2, 1));
  return { group: g, axis: [0, 0, 1], yaw: -0.6, pitch: 0.34, scale: 0.96 };
}

// ------------------------------------------------------------ quadcopter
function quadcopter() {
  const g = new THREE.Group();
  for (const y of [-0.08, 0.1]) g.add(mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.04, 8).translate(0, y, 0), 'pale', { edge: 0.6 }));
  g.add(box(0.5, 0.13, 0.36, 0, 0.19, 0, 'hot'));
  g.add(box(0.56, 0.16, 0.26, 0, -0.18, 0, 'body'));
  let k = 0;
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const c = V(x * 1.12, 0, z * 1.12);
    g.add(bar(V(x * 0.22, 0, z * 0.22), c, 0.055, 'body', { edge: 0.4 }));
    g.add(mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.2, 24).translate(c.x, 0.1, c.z), 'hot'));
    g.add(bar(V(c.x * 0.82, -0.02, c.z * 0.82), V(c.x * 0.9, -0.52, c.z * 0.9), 0.028, 'pale'));
    const p = spinner(c.x, 0.23, c.z, k++ % 3 ? -7 : 7);
    for (const s of [-1, 1]) { const b = box(0.66, 0.015, 0.11, s * 0.35, 0, 0, 'pale'); b.rotation.x = s * 0.22; p.add(b); }
    g.add(p);
    g.add(mesh(new THREE.TorusGeometry(0.72, 0.012, 6, 60).rotateX(Math.PI / 2).translate(c.x, 0.23, c.z), 'body', { edge: 0 }));
  }
  return { group: g, axis: [0, 1, 0], yaw: 0.5, pitch: 0.5, scale: 1.0, bob: 1 };
}

// ----------------------------------------- finite element heated plate
function plate() {
  const g = new THREE.Group();
  const T = (x, z) => 1.15 * Math.exp(-((x + 0.5) ** 2 + (z - 0.25) ** 2) / 0.34) + 0.62 * Math.exp(-((x - 0.85) ** 2 + (z + 0.6) ** 2) / 0.22);
  const geo = new THREE.PlaneGeometry(3.4, 3, 26, 22).rotateX(-Math.PI / 2), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, T(p.getX(i), p.getZ(i)));
  geo.computeVertexNormals();
  g.add(mesh(geo, 'body', { edge: 0.9, wire: true, heat: 1.1, tone: (q) => Math.min(1, q.y * 1.5) }));
  g.add(box(3.4, 0.08, 3, 0, -0.12, 0, 'body'));
  g.position.y = -0.3;
  return { group: g, yaw: -0.55, pitch: 0.42, scale: 1.0 };
}

// ------------------------------------------------- extra library objects
function gears() {
  const g = new THREE.Group();
  const gear = (n, r, paint) => {
    const s = new THREE.Shape(), k = n * 4;
    for (let i = 0; i <= k; i++) { const a = ((i - 0.5) / k) * Math.PI * 2, q = i % 4 < 2 ? r + 0.09 : r - 0.09; i ? s.lineTo(q * Math.cos(a), q * Math.sin(a)) : s.moveTo(q * Math.cos(a), q * Math.sin(a)); }
    s.holes.push(new THREE.Path().absarc(0, 0, r * 0.3, 0, Math.PI * 2, true));
    for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283; s.holes.push(new THREE.Path().absarc(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6, r * 0.17, 0, Math.PI * 2, true)); }
    return mesh(new THREE.ExtrudeGeometry(s, { depth: 0.4, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -0.2), paint, { edge: 0.6 });
  };
  const a = spinner(-0.62, -0.15, 0, 0.4), b = spinner(1.12, 0.62, 0, -0.4 * (24 / 14));
  a.add(gear(24, 1.2, 'pale')); b.add(gear(14, 0.7, 'hot')); g.add(a, b);
  return { group: g, axis: [0, 0, 1], yaw: -0.5, pitch: 0.2, scale: 1.05 };
}
function exchanger() {
  const g = new THREE.Group();
  for (let i = 0; i < 22; i++) g.add(box(0.025, 1.9, 0.9, -1.4 + (i * 2.8) / 21, 0, 0, 'body', { edge: 0.5 }));
  for (const z of [-0.24, 0.24]) {
    const pts = []; for (let r = 0; r < 6; r++) { const y = -0.8 + r * 0.32, s = r % 2 ? -1 : 1; pts.push(V(-1.5 * s, y, z), V(1.5 * s, y, z), V(1.72 * s, y + 0.16, z)); }
    g.add(tube(pts, 0.065, z > 0 ? 'hot' : 'pale', 220));
  }
  for (const x of [-1.5, 1.5]) g.add(box(0.06, 2.1, 1.05, x, 0, 0, 'pale'));
  return { group: g, yaw: -0.6, pitch: 0.22, scale: 1 };
}

// ----------------------------------------------------------------- globe
export const onGlobe = (lat, lon, r = 1.75) => {
  const a = (lat * Math.PI) / 180, b = (lon * Math.PI) / 180;
  return V(r * Math.cos(a) * Math.sin(b), r * Math.sin(a), r * Math.cos(a) * Math.cos(b));
};
function globe(places = []) {
  const g = new THREE.Group(), extra = [], r = rng(9);
  g.add(mesh(new THREE.SphereGeometry(1.735, 64, 40), 'body', { edge: 0, strokes: false }));
  const add = (p, d, len, tone, w = 0.6) => { const n = p.clone().normalize(); extra.push({ p: p.toArray(), d: d.normalize().toArray(), n: n.toArray(), len, tone, w, m: [0, 0, 0, 0] }); };
  for (let i = 0; i < land.length; i += 2) {
    const p = onGlobe(land[i] / 10, land[i + 1] / 10, 1.755);
    add(p, V(0, 1, 0).cross(p), 0.05, 0, 0.95);
  }
  for (let i = 0; i < 700; i++) { const lon = Math.floor(r() * 12) * 30, p = onGlobe(-80 + r() * 160, lon, 1.74); add(p, p.clone().cross(V(0, 1, 0)).cross(p), 0.05, -0.6, 0.25); }
  for (const q of places) {
    const base = onGlobe(q.lat, q.lon, 1.75), up = base.clone().normalize();
    const pin = mesh(new THREE.SphereGeometry(0.045, 14, 10), 'hot', { strokes: false }); pin.position.copy(up).multiplyScalar(1.98); g.add(pin);
    g.add(bar(base, up.clone().multiplyScalar(1.98), 0.008, 'hot', { strokes: false }));
  }
  // The route between places, in order
  for (let i = 1; i < places.length; i++) {
    const a = onGlobe(places[i - 1].lat, places[i - 1].lon, 1), b = onGlobe(places[i].lat, places[i].lon, 1), w = a.angleTo(b);
    if (w < 0.01) continue;
    const at = (t) => a.clone().multiplyScalar(Math.sin((1 - t) * w)).addScaledVector(b, Math.sin(t * w)).divideScalar(Math.sin(w)).normalize().multiplyScalar(1.78 + Math.min(0.55, w * 0.32) * Math.sin(Math.PI * t));
    const pts = []; for (let k = 0; k <= 40; k++) pts.push(at(k / 40));
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.011, 6), 'hot', { strokes: false }));
  }
  return { group: g, extra, extraShare: 1, yaw: 0, pitch: 0.2, scale: 1.05, still: true };
}

// ----------------------------------------------- counter-rotating vortices
function vortex() {
  const extra = [], r = rng(11);
  for (let i = 0; i < 12000; i++) {
    const s = r() < 0.5 ? -1 : 1, rad = 0.06 + 0.6 * Math.pow(r(), 0.8), a = r() * 6.283;
    extra.push({
      p: [rad * Math.cos(a), rad * Math.sin(a), (r() - 0.5) * 13], d: [-Math.sin(a) * s, Math.cos(a) * s, 0.35],
      n: [0, 0, 0], len: 0.1 + 0.12 * rad, tone: s, w: 0.95 - rad * 0.8, m: [-s, 0, 0, (s * 0.55) / (0.14 + rad)]
    });
  }
  return { group: new THREE.Group(), extra, extraShare: 1, mode: 3, yaw: 0, pitch: 0, scale: 1, world: true };
}

// key -> { label shown in the admin studio, builder }
export const SHAPES = {
  vortex: { label: 'Vortex pair', build: vortex },
  compressor: { label: 'Axial compressor', build: compressor },
  piv: { label: 'PIV towing tank', build: piv },
  uav: { label: 'Fixed-wing UAV', build: uav },
  airfoil: { label: 'Airfoil in a wind tunnel', build: airfoil },
  chamber: { label: 'Vacuum chamber', build: chamber },
  trolley: { label: 'Trolley', build: trolley },
  quadcopter: { label: 'Quadcopter', build: quadcopter },
  plate: { label: 'Heated plate (FEM)', build: plate },
  gears: { label: 'Gear pair', build: gears },
  exchanger: { label: 'Heat exchanger coil', build: exchanger },
  globe: { label: 'Globe', build: globe }
};

// Turn an object into stroke data. The strokes come out shuffled, so drawing
// only the first half still gives an even picture on slower devices.
export function sample(shape, N) {
  const { group, extra = [], extraShare = 0 } = shape, r = rng(21);
  group.updateMatrixWorld(true);
  const P = new Float32Array(N * 4), D = new Float32Array(N * 4), U = new Float32Array(N * 4), M = new Float32Array(N * 4);
  const parts = [], nm = new THREE.Matrix3();
  group.traverse((m) => {
    if (!m.isMesh || m.userData.strokes === false) return;
    let spin = [0, 0, 0, 0];
    for (let q = m.parent; q; q = q.parent) if (q.userData.spin) { const c = q.getWorldPosition(V()); spin = [c.x, c.y, c.z, q.userData.spin]; }
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, pos = geo.attributes.position, nor = geo.attributes.normal;
    const E = (m.userData.wire ? new THREE.WireframeGeometry(m.geometry) : new THREE.EdgesGeometry(m.geometry, 24)).attributes.position;
    nm.getNormalMatrix(m.matrixWorld);
    const tris = [], edges = []; let area = 0, length = 0; const a = V(), b = V(), c = V();
    for (let i = 0; i < pos.count; i += 3) { a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2); area += b.sub(a).cross(c.sub(a)).length() / 2; tris.push(area); }
    for (let i = 0; i < E.count; i += 2) { length += a.fromBufferAttribute(E, i).distanceTo(b.fromBufferAttribute(E, i + 1)); edges.push(length); }
    parts.push({ m, pos, nor, E, tris, edges, area, length, spin, nm: nm.clone(), mw: m.matrixWorld, edge: length ? m.userData.edge ?? 0.45 : 0 });
  });
  const weight = parts.map((q) => Math.pow(q.area, 0.75) + 0.12 * q.length * (q.edge > 0 ? 1 : 0)); let acc = 0; const cum = weight.map((w) => (acc += w));
  const pick = (arr, v) => { let lo = 0, hi = arr.length - 1; while (lo < hi) { const k = (lo + hi) >> 1; arr[k] < v ? (lo = k + 1) : (hi = k); } return lo; };
  const a = V(), b = V(), c = V(), p = V(), d = V(), n = V(), ref = V();
  for (let i = 0; i < N; i++) {
    let len, tone = 0, w = 0.5, mo;
    if (extra.length && (!parts.length || r() < extraShare)) {
      const e = extra[Math.floor(r() * extra.length)];
      p.fromArray(e.p); d.fromArray(e.d); n.fromArray(e.n); len = e.len; tone = e.tone; w = e.w ?? 0.6; mo = e.m;
    } else {
      const q = parts[pick(cum, r() * acc)]; mo = q.spin;
      if (r() < q.edge) {
        const k = pick(q.edges, r() * q.length) * 2; a.fromBufferAttribute(q.E, k).applyMatrix4(q.mw); b.fromBufferAttribute(q.E, k + 1).applyMatrix4(q.mw);
        const L = a.distanceTo(b); len = Math.min(L, 0.34); p.lerpVectors(a, b, L > len ? (len / 2 + r() * (L - len)) / L : 0.5); d.copy(b).sub(a).normalize(); n.set(0, 0, 0); w = 1;
      } else {
        const k = pick(q.tris, r() * q.area) * 3; let s = r(), t = r(); if (s + t > 1) { s = 1 - s; t = 1 - t; }
        a.fromBufferAttribute(q.pos, k); b.fromBufferAttribute(q.pos, k + 1); c.fromBufferAttribute(q.pos, k + 2);
        p.copy(a).addScaledVector(b.sub(a), s).addScaledVector(c.sub(a), t).applyMatrix4(q.mw);
        n.fromBufferAttribute(q.nor, k).applyMatrix3(q.nm).normalize();
        ref.set(0.35, 1, 0.2); d.crossVectors(n, ref); if (d.lengthSq() < 0.05) d.crossVectors(n, ref.set(1, 0, 0)); d.normalize();
        len = 0.1; w = 0.42;
      }
      if (q.m.userData.paint === 'pale') tone = -2;
      if (q.m.userData.tone) tone = q.m.userData.tone(p);
    }
    P.set([p.x, p.y, p.z, tone], i * 4); D.set([d.x, d.y, d.z, len], i * 4); U.set([n.x, n.y, n.z, w], i * 4); M.set(mo, i * 4);
  }
  return { P, D, U, M };
}
