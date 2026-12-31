// Circulation autour du cercle : formes des voitures (données) et conduite. Rien d'affiché ici, donc tout se teste sans écran.
// Mesures en mètres, avant de la voiture vers -z. body et cab : silhouettes vues de côté [z, hauteur], carrosserie basse et habitacle.
import { WORLDS } from './sim.js';

// Empattements (écart entre les essieux) : ceux publiés pour les véhicules de Rob Run. Le reste est redessiné à l'œil à partir de cette mesure.
export const CARS = {
  comet: { name: 'Supercar', w: 2.06, belt: 0.88, wheel: 0.35, axles: [-1.36, 1.42], seat: 0.2, seatZ: 0.22, doors: [-0.78, 0.6], pillars: [0.68], glassEnd: 1.02,
    body: [[-2.38, 0.24], [-2.42, 0.34], [-2.1, 0.52], [-1.5, 0.74], [-0.7, 0.84], [0.9, 0.9], [1.6, 0.97], [2.32, 0.97], [2.42, 0.86], [2.32, 0.42], [2.1, 0.2], [-2.2, 0.18]],
    cab: [[-1.45, 0.7], [-0.7, 0.98], [0.02, 1.16], [0.4, 1.18], [0.75, 1.16], [2.15, 0.94], [2, 0.6], [-1.4, 0.6]] },
  brute: { name: 'Muscle car', w: 2, belt: 1, wheel: 0.37, axles: [-1.6, 1.4], seat: 0.4, seatZ: 0.26, doors: [-0.72, 0.8], pillars: [0.84], glassEnd: 1.28,
    body: [[-2.46, 0.3], [-2.52, 0.4], [-2.5, 0.72], [-2.42, 0.86], [-1.08, 0.96], [0.9, 0.98], [1.6, 1.05], [2.36, 1.05], [2.48, 0.96], [2.5, 0.5], [2.38, 0.29], [-2.3, 0.26]],
    cab: [[-1.12, 0.91], [-0.2, 1.38], [0.3, 1.44], [0.95, 1.41], [1.98, 1.03], [1.85, 0.7], [-1.05, 0.7]] },
  regent: { name: 'Berline', w: 1.9, belt: 1.04, wheel: 0.36, axles: [-1.63, 1.39], seat: 0.5, seatZ: 0.02, doors: [-0.9, 0.3, 1.24], pillars: [0.32, 1.26], glassEnd: 1.58,
    body: [[-2.42, 0.3], [-2.5, 0.48], [-2.48, 0.72], [-2.28, 0.83], [-1.05, 0.99], [1.4, 1.04], [2.1, 1.09], [2.42, 1.08], [2.5, 0.94], [2.46, 0.45], [2.3, 0.28], [-2.3, 0.24]],
    cab: [[-1.16, 0.95], [-0.16, 1.45], [0.16, 1.51], [0.6, 1.52], [1.12, 1.46], [2.1, 1.08], [1.95, 0.7], [-1.1, 0.7]] },
  arrow: { name: 'Fastback', w: 1.89, belt: 0.99, wheel: 0.34, axles: [-1.46, 1.46], seat: 0.46, seatZ: 0.1, doors: [-0.8, 0.36, 1.24], pillars: [0.38, 1.26], glassEnd: 1.62,
    body: [[-2.34, 0.3], [-2.43, 0.46], [-2.4, 0.7], [-2.15, 0.81], [-0.9, 0.95], [1.4, 1], [2.3, 1], [2.43, 0.9], [2.42, 0.45], [2.25, 0.28], [-2.2, 0.23]],
    cab: [[-1, 0.91], [0, 1.42], [0.26, 1.48], [0.62, 1.49], [1.1, 1.42], [2.28, 1], [2.1, 0.7], [-0.95, 0.7]] },
  crest: { name: 'SUV coupé', w: 2, belt: 1.18, wheel: 0.39, axles: [-1.57, 1.45], seat: 0.66, seatZ: 0.06, doors: [-0.84, 0.34, 1.24], pillars: [0.36, 1.26], glassEnd: 1.66,
    body: [[-2.38, 0.4], [-2.46, 0.58], [-2.44, 0.93], [-2.26, 1.02], [-0.98, 1.15], [1.4, 1.19], [2.3, 1.21], [2.45, 1.1], [2.46, 0.6], [2.32, 0.38], [-2.25, 0.33]],
    cab: [[-1.06, 1.09], [-0.02, 1.62], [0.26, 1.68], [0.7, 1.69], [1.2, 1.61], [2.3, 1.2], [2.2, 0.9], [-1, 0.9]] },
  ridge: { name: 'Pick-up', w: 2.05, belt: 1.42, wheel: 0.43, axles: [-2.02, 1.78], seat: 0.92, seatZ: -0.5, doors: [-1.38, -0.18, 0.72], pillars: [-0.16], glassEnd: 0.6, bed: [1.02, 2.84, 0.98],
    body: [[-2.94, 0.52], [-3, 0.66], [-2.97, 1.2], [-2.84, 1.31], [-1.8, 1.4], [0.85, 1.44], [2.94, 1.46], [3, 1.36], [2.98, 0.62], [2.85, 0.5], [-2.75, 0.45]],
    cab: [[-1.88, 1.33], [-1.02, 1.92], [-0.55, 1.99], [0.8, 1.95], [0.93, 1.42], [0.92, 1], [-1.8, 1]] },
  hauler: { name: 'Fourgon', w: 2.05, belt: 1.36, wheel: 0.41, axles: [-2.03, 1.68], seat: 0.9, seatZ: -1.12, doors: [-1.92, -0.74, 0.98], pillars: [-0.72, 0.12], glassEnd: 0.96, solidBack: true,
    body: [[-2.86, 0.42], [-2.93, 0.6], [-2.89, 1], [-2.74, 1.12], [-2.45, 1.24], [2.82, 1.3], [2.93, 1.2], [2.93, 0.5], [2.8, 0.38], [-2.75, 0.36]],
    cab: [[-2.56, 1.17], [-1.52, 2.05], [-1.1, 2.17], [2.66, 2.17], [2.86, 2.05], [2.92, 1.3], [2.9, 1], [-2.45, 1]] },
  pip: { name: 'Citadine', w: 1.7, belt: 0.94, wheel: 0.3, axles: [-1.21, 1.41], seat: 0.4, seatZ: 0.16, doors: [-0.72, 0.52], pillars: [0.56], glassEnd: 1.46,
    body: [[-2, 0.3], [-2.09, 0.46], [-2.04, 0.64], [-1.84, 0.73], [-0.88, 0.89], [1.4, 0.95], [1.98, 0.95], [2.08, 0.84], [2.07, 0.42], [1.92, 0.27], [-1.85, 0.24]],
    cab: [[-0.96, 0.84], [-0.12, 1.31], [0.16, 1.37], [0.7, 1.38], [1.3, 1.33], [1.98, 0.93], [1.88, 0.7], [-0.88, 0.7]] },
  sentry: { name: 'Berline de police', police: true, w: 1.92, belt: 1.02, wheel: 0.37, axles: [-1.57, 1.47], seat: 0.46, seatZ: 0.06, doors: [-0.84, 0.34, 1.26], pillars: [0.36], glassEnd: 1.4,
    body: [[-2.42, 0.32], [-2.5, 0.46], [-2.48, 0.78], [-2.34, 0.87], [-1, 0.98], [1.3, 1.02], [2.3, 1.07], [2.48, 0.98], [2.5, 0.5], [2.36, 0.3], [-2.3, 0.27]],
    cab: [[-1.1, 0.94], [-0.08, 1.41], [0.2, 1.47], [0.65, 1.48], [1.15, 1.42], [2.1, 1.05], [1.95, 0.7], [-1.05, 0.7]] },
  warden: { name: 'SUV de police', police: true, w: 2, belt: 1.2, wheel: 0.39, axles: [-1.54, 1.38], seat: 0.7, seatZ: 0.02, doors: [-0.88, 0.3, 1.2], pillars: [0.32, 1.26], glassEnd: 2.02,
    body: [[-2.44, 0.44], [-2.53, 0.6], [-2.51, 1], [-2.36, 1.09], [-1.05, 1.18], [2.32, 1.23], [2.5, 1.12], [2.53, 0.6], [2.38, 0.42], [-2.3, 0.38]],
    cab: [[-1.16, 1.12], [-0.22, 1.71], [0.25, 1.79], [1.92, 1.75], [2.4, 1.2], [2.32, 0.9], [-1.05, 0.9]] },
};
CARS.patrol = { ...CARS.brute, name: 'Police rapide', police: true };

// Chiffres de conduite de Rob Run (robrun.city, version du 18 décembre 2026, voitures sans amélioration).
// top : vitesse max en km/h. mass : tonnes. brake : freinage en m/s². tyre : adhérence des pneus avant. lock : braquage max en degrés.
// shift : durée d'un passage de vitesse en secondes. gears : [poussée en m/s², vitesse en km/h où l'on passe le rapport suivant].
const DRIVE = {
  comet: { top: 115, mass: 1.5, brake: 28, tyre: 2.52, lock: 25, shift: 0.05, gears: [[13.6, 28], [10.2, 73], [5.1, Infinity]] },
  brute: { top: 106, mass: 1.7, brake: 24, tyre: 2.31, lock: 27, shift: 0.12, gears: [[21.2, 32], [9.5, 68], [5, Infinity]] },
  regent: { top: 91, mass: 1.9, brake: 25, tyre: 2.35, lock: 26, shift: 0.1, gears: [[13.1, 32], [9.2, 56], [6.2, 76], [4, Infinity]] },
  arrow: { top: 84, mass: 1.35, brake: 21, tyre: 2.34, lock: 26, shift: 0.1, gears: [[9.2, 37], [5.8, 63], [2.7, Infinity]] },
  crest: { top: 90, mass: 2.1, brake: 24, tyre: 2.4, lock: 26, shift: 0.11, gears: [[13.9, 35], [8.6, 64], [4.6, Infinity]] },
  ridge: { top: 88, mass: 2.2, brake: 20, tyre: 2.14, lock: 28, shift: 0.15, gears: [[13.9, 26], [10.9, 42], [8.1, 58], [5.8, 73], [4, Infinity]] },
  hauler: { top: 76, mass: 2.45, brake: 18, tyre: 1.84, lock: 28, shift: 0.2, gears: [[11.1, 26], [8, 44], [4.9, 60], [3, Infinity]] },
  pip: { top: 76, mass: 1, brake: 20, tyre: 2.22, lock: 26, shift: 0.15, gears: [[9.2, 27], [8.3, 46], [5.3, 62], [3.1, Infinity]] },
  sentry: { top: 101, mass: 1.4, brake: 24, tyre: 2.35, lock: 26, shift: 0.1, gears: [[10.1, 39], [6.8, 63], [7.8, 91], [5.7, Infinity]] },
  warden: { top: 103, mass: 2.3, brake: 23, tyre: 2.42, lock: 28, shift: 0.1, gears: [[11.7, 35], [9.7, 48], [8.4, 68], [5.6, 85], [3.5, Infinity]] },
  patrol: { top: 115, mass: 1.7, brake: 24, tyre: 2.31, lock: 27, shift: 0.05, gears: [[15.6, 35], [7.1, 71], [7, Infinity]] },
};
for (const [kind, d] of Object.entries(DRIVE)) Object.assign(CARS[kind], d);

// Hauteur d'une silhouette à une abscisse donnée.
export function topAt(line, z) {
  let y = 0;
  line.forEach(([z1, y1], i) => { const [z2, y2] = line[(i + 1) % line.length]; if ((z1 - z) * (z2 - z) <= 0 && z1 !== z2) y = Math.max(y, y1 + (y2 - y1) * (z - z1) / (z2 - z1)); });
  return y;
}
// Tôle qui arrête les balles : tranches de carrosserie jusqu'au bas des vitres, plus le toit. Les vitres laissent passer.
for (const c of Object.values(CARS)) {
  const zs = c.body.map((q) => q[0]), lo = Math.min(...zs), hi = Math.max(...zs), n = 9, d = (hi - lo) / n;
  c.len = hi - lo + 0.1;
  c.shell = Array.from({ length: n }, (_, i) => { const z = lo + (i + 0.5) * d; return { x: 0, z, w: c.w - 0.06, d, y: 0.2, h: topAt(c.body, z) + 0.04 }; });
  const roof = Math.max(...c.cab.map((q) => q[1])), flat = c.cab.filter((q) => q[1] > roof - 0.09).map((q) => q[0]), a = Math.min(...flat), b = Math.max(...flat);
  c.shell.push({ x: 0, z: (a + b) / 2, w: c.w * 0.72, d: b - a, y: roof - 0.03, h: roof + 0.05 });
  if (c.solidBack) c.shell.push({ x: 0, z: (c.glassEnd + hi) / 2, w: c.w - 0.1, d: hi - c.glassEnd, y: 1, h: roof });
}

const WALL = WORLDS.traffic.curb; // les voitures rebondissent sur la bordure qui entoure le cercle
const FAR = 85, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), between = (a, b) => a + Math.random() * (b - a);

// Une voiture arrive du lointain. first : au lancement, elles sont déjà réparties autour du cercle.
export function newCar(kind, first = false) {
  const a = Math.random() * Math.PI * 2, r = first ? between(18, 34) : FAR, dir = Math.random() < 0.7 ? 1 : -1;
  const x = Math.cos(a) * r, z = Math.sin(a) * r, yaw = first ? Math.atan2(z * dir, -x * dir) : Math.atan2(x, z) + dir * 0.35;
  return { kind, x, z, yaw, vx: -Math.sin(yaw) * 14, vz: -Math.cos(yaw) * 14, spin: 0, grip: 1, dir, lane: between(13, 30), pace: 1, think: between(1, 3), steer: 0, roll: 0, gear: 0, clutch: 0, driven: true };
}

// Poussée du moteur à cette vitesse. Pendant un passage de rapport (clutch), le moteur ne pousse plus.
export function engine(c, speed, dt) {
  const { gears, shift } = CARS[c.kind], kmh = speed * 3.6;
  if (kmh > gears[c.gear][1]) { c.gear++; c.clutch = shift; }
  else if (c.gear && kmh < gears[c.gear - 1][1] * 0.85) c.gear--; // 0,85 : évite d'hésiter entre deux rapports
  return (c.clutch -= dt) > 0 ? 0 : gears[c.gear][0];
}

function drive(c, dt, scale) {
  const spec = CARS[c.kind], r = Math.hypot(c.x, c.z) || 1, nx = c.x / r, nz = c.z / r;
  if ((c.think -= dt) < 0) { // nouvelle envie : autre distance au cercle, autre allure, parfois demi-tour
    c.think = between(1, 3.2); c.lane = between(10, 32); c.pace = between(0.6, 1);
    if (Math.random() < 0.09) c.dir *= -1;
  }
  const lean = clamp((c.lane - r) / 9, -1, 1) * 1.05, hx = -nz * c.dir * Math.cos(lean) + nx * Math.sin(lean), hz = nx * c.dir * Math.cos(lean) + nz * Math.sin(lean);
  const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), sx = -fz, sz = fx;
  let ahead = c.vx * fx + c.vz * fz, side = c.vx * sx + c.vz * sz;
  const err = wrap(Math.atan2(-hx, -hz) - c.yaw), bend = Math.abs(err) > 0.7 ? 0.55 : 1;
  const bite = spec.tyre * 9.81; // ce que les pneus encaissent, en m/s² : au-delà, la voiture glisserait
  const want = c.driven ? Math.min(spec.top / 3.6 * scale, Math.sqrt(0.75 * bite * r)) * c.pace * bend : 0;
  const slow = c.driven ? Math.min(spec.brake, bite, Math.abs(want - ahead) * 4) : 5, push = engine(c, ahead, dt); // petit excès de vitesse, petit coup de frein
  ahead += clamp(want - ahead, -slow * dt, push * dt) * c.grip;
  const v = Math.abs(ahead), hold = Math.min(v * Math.tan(spec.lock * Math.PI / 180) / (spec.axles[1] - spec.axles[0]), bite / Math.max(v, 1)), turn = c.driven ? clamp(err * 3, -hold, hold) : 0;
  c.steer += (clamp(turn / Math.max(1, Math.abs(ahead)) * 2.8, -0.5, 0.5) - c.steer) * Math.min(1, 10 * dt);
  c.spin += (turn - c.spin) * Math.min(1, 7 * c.grip * dt);
  side *= Math.exp(-5 * c.grip * dt);
  c.vx = fx * ahead + sx * side; c.vz = fz * ahead + sz * side;
  c.x += c.vx * dt; c.z += c.vz * dt; c.yaw = wrap(c.yaw + c.spin * dt);
  c.roll += ahead / spec.wheel * dt; c.grip = Math.min(1, c.grip + dt * 0.9);
}

// ponytail: trois cercles par voiture — limite : les coins d'un pare-chocs se chevauchent d'environ 30 cm — revoir si : les chocs de face paraissent faux de près
const spots = (c) => { const s = CARS[c.kind], r = s.w / 2, e = s.len / 2 - r; return [-e, 0, e].map((k) => ({ x: Math.sin(c.yaw) * k, z: Math.cos(c.yaw) * k, r })); };
const inertia = (s) => s.mass * (s.len ** 2 + s.w ** 2) / 12;

// Choc entre a et b au point p, n allant de b vers a. b absent : le cercle du joueur, qui ne bouge pas. Renvoie la force du choc.
function hit(a, b, px, pz, nx, nz, deep) {
  const side = (c) => { if (!c) return null; const s = CARS[c.kind], rx = px - c.x, rz = pz - c.z, arm = rz * nx - rx * nz; return { im: 1 / s.mass, ii: 1 / inertia(s), arm, v: (c.vx + c.spin * rz) * nx + (c.vz - c.spin * rx) * nz }; };
  const A = side(a), B = side(b), total = A.im + (B?.im ?? 0), push = (c, o, s) => { c.x += nx * deep * s * o.im / total; c.z += nz * deep * s * o.im / total; };
  push(a, A, 1); if (b) push(b, B, -1);
  const speed = A.v - (B?.v ?? 0); if (speed >= 0) return 0;
  const j = -1.3 * speed / (total + A.arm ** 2 * A.ii + (B ? B.arm ** 2 * B.ii : 0));
  for (const [c, o, s] of [[a, A, 1], [b, B, -1]]) if (c) { c.vx += s * j * nx * o.im; c.vz += s * j * nz * o.im; c.spin = clamp(c.spin + s * j * o.arm * o.ii, -5, 5); c.grip = Math.min(c.grip, clamp(1 + speed / 9, 0.08, 1)); }
  return -speed;
}

// Avance tout le monde de dt secondes. Renvoie les chocs { x, z, force } pour le bruit et les étincelles.
export function stepTraffic(cars, dt, scale = 1) {
  const bumps = [];
  for (const c of cars) drive(c, dt, scale);
  for (let i = 0; i < cars.length; i++) {
    const a = cars[i];
    for (const p of spots(a)) { // le cercle du joueur : personne n'y entre
      const x = a.x + p.x, z = a.z + p.z, d = Math.hypot(x, z) || 1, deep = WALL + p.r - d;
      if (deep > 0) { const force = hit(a, null, x - x / d * p.r, z - z / d * p.r, x / d, z / d, deep); if (force > 1) bumps.push({ x: a.x, z: a.z, force }); }
    }
    for (let k = i + 1; k < cars.length; k++) {
      const b = cars[k]; if (Math.hypot(a.x - b.x, a.z - b.z) > 7) continue;
      for (const p of spots(a)) for (const q of spots(b)) {
        const dx = a.x + p.x - b.x - q.x, dz = a.z + p.z - b.z - q.z, d = Math.hypot(dx, dz) || 1e-6, deep = p.r + q.r - d; if (deep <= 0) continue;
        const nx = dx / d, nz = dz / d, x = b.x + q.x + nx * q.r, z = b.z + q.z + nz * q.r, force = hit(a, b, x, z, nx, nz, deep);
        if (force > 1) bumps.push({ x, z, force });
      }
    }
  }
  return bumps;
}

// Passe un point ou une direction du monde dans le repère de la voiture.
export const toCar = (c, v, dir) => { const x = dir ? v.x : v.x - c.x, z = dir ? v.z : v.z - c.z, s = Math.sin(c.yaw), k = Math.cos(c.yaw); return { x: x * k - z * s, y: v.y, z: x * s + z * k }; };
