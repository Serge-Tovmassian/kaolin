// Personnages : une femme et un homme dessinés pour KAOLIN, sculptés par le code, puis animés (tir, marche, course, accroupi).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { flashGun, hasHolo, makeGun, noHit } from './guns.js';

const mat = (color, roughness = 0.9) => new THREE.MeshStandardMaterial({ color, roughness });
export const BODIES = [['f', 'Femme'], ['m', 'Homme']];
export const isBody = (b) => b === 'm' || b === 'f';
// La couleur de la veste dit qui est qui (toi en bleu, l'adversaire en jaune), quel que soit le personnage choisi.
const wear = (hood, rib, pants, shoe, skin, hair, top, iris) => ({ hood: mat(hood), rib: mat(rib), pants: mat(pants), shoe: mat(shoe, 0.65), skin: mat(skin, 0.6), hair: mat(hair, 0.7), top: mat(top), iris: mat(iris, 0.2), stripe: mat('#eceae2', 0.8), eye: mat('#efece6', 0.3), lip: mat(new THREE.Color(skin).lerp(new THREE.Color('#8f2f35'), 0.45), 0.55), gear: mat('#25272d', 0.8), metal: mat('#a9adb5', 0.35) });
export const OUTFITS = {
  me: { m: wear('#2348c4', '#16286e', '#a2977f', '#33302d', '#c98f6b', '#2b1c14', '#e6e3da', '#3c2a1c'), f: wear('#2348c4', '#16286e', '#1d1f27', '#e4e1d8', '#dba784', '#8a4a24', '#d9d6cd', '#3f6b57') },
  foe: { m: wear('#e0a526', '#8f6410', '#3b3f49', '#4a3527', '#8a5a3c', '#15100d', '#22242b', '#1f130c'), f: wear('#e0a526', '#8f6410', '#2b2730', '#c9553b', '#b67c58', '#1c1412', '#26282f', '#2d1c12') },
};

// ---------- Sculpture ----------
// Une forme est une fonction qui donne la distance à la surface (négative à l'intérieur). On les fond entre elles, puis sculpt() en tire un maillage.
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const ramp = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;
export const blend = (k, ...fs) => (x, y, z) => { let d = fs[0](x, y, z); for (let i = 1; i < fs.length; i++) d = smin(d, fs[i](x, y, z), k); return d; };
export const carve = (k, f, ...gs) => (x, y, z) => { let d = -f(x, y, z); for (const g of gs) d = smin(d, g(x, y, z), k); return -d; };
export const twin = (f) => (x, y, z) => f(Math.abs(x), y, z); // même forme à gauche et à droite
const egg = (cx, cy, cz, rx, ry, rz) => (x, y, z) => { const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz, q = Math.hypot(a, b, c); return q < 1e-4 ? -Math.min(rx, ry, rz) : (q * (q - 1)) / Math.hypot(a / rx, b / ry, c / rz); };
const stick = (a, b, ra, rb = ra) => { // bâton arrondi, d'une épaisseur à l'autre
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = dx * dx + dy * dy + dz * dz;
  return (x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2], t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / l)); return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - mix(ra, rb, t); };
};
export const brick = (cx, cy, cz, w, h, d, r) => (x, y, z) => { const a = Math.abs(x - cx) - w / 2 + r, b = Math.abs(y - cy) - h / 2 + r, c = Math.abs(z - cz) - d / 2 + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(0, Math.max(a, b, c)) - r; };
// Volume vertical qui passe par des anneaux [hauteur, demi-largeur, demi-profondeur, décalage]. e > 2 : section plus carrée.
const tube = (rings, e = 2, round = 0.02) => {
  const curve = new THREE.CubicInterpolant(rings.map((r) => r[0]), rings.flatMap(([, rx, rz = rx, z = 0]) => [rx, rz, z]), 3), lo = rings[0][0], hi = rings.at(-1)[0];
  const N = 160, table = Array.from({ length: N + 1 }, (_, i) => [...curve.evaluate(mix(lo, hi, i / N))]);
  return (x, y, z) => {
    const [rx, rz, oz] = table[Math.round(Math.min(1, Math.max(0, (y - lo) / (hi - lo))) * N)];
    const q = (Math.abs(x / rx) ** e + Math.abs((z - oz) / rz) ** e) ** (1 / e);
    return -smin(-(q - 1) * Math.min(rx, rz), -Math.max(lo - y, y - hi), round);
  };
};
const patch = (f, thick, where) => (x, y, z) => Math.max(f(x, y, z) - thick, where(x, y, z)); // une couche posée sur une forme, là où `where` est négatif
const creased = (f, amp) => (x, y, z) => f(x, y, z) + amp(x, y, z);
const folds = (x, y, z) => Math.sin(y * 95 + 3 * Math.sin(x * 26 + 1) + 2.5 * Math.sin(z * 31)) * 0.6 + Math.sin(y * 47 - 2.6 * Math.sin(z * 24 + 2) + x * 20) * 0.4;

export function sculpt(f, lo, hi, h) {
  const [nx, ny, nz] = lo.map((v, i) => Math.ceil((hi[i] - v) / h) + 1), val = new Float32Array(nx * ny * nz), B = 4;
  const at = (i, j, k) => i + nx * (j + ny * k), step = [1, nx, nx * ny];
  // Par blocs : loin de la surface, une seule mesure suffit pour tout le bloc.
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const c = (B - 1) / 2, d = f(lo[0] + (i + c) * h, lo[1] + (j + c) * h, lo[2] + (k + c) * h), near = Math.abs(d) < 1.5 * B * h;
    for (let c3 = k; c3 < Math.min(nz, k + B); c3++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) val[at(a, b, c3)] = near ? f(lo[0] + a * h, lo[1] + b * h, lo[2] + c3 * h) : d;
  }
  const pos = [], nor = [], index = [], cell = new Int32Array(val.length).fill(-1), g = [0, 0, 0], e = h * 0.35;
  const slope = (x, y, z) => { g[0] = f(x + e, y, z) - f(x - e, y, z); g[1] = f(x, y + e, z) - f(x, y - e, z); g[2] = f(x, y, z + e) - f(x, y, z - e); const l = Math.hypot(...g) || 1; g[0] /= l; g[1] /= l; g[2] /= l; return l / (2 * e); };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = at(i, j, k); let n = 0; const p = [0, 0, 0];
    for (let ax = 0; ax < 3; ax++) for (let q = 0; q < 4; q++) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, from = o + (q & 1) * step[u] + (q >> 1) * step[v], a = val[from], b = val[from + step[ax]];
      if (a < 0 === b < 0) continue;
      p[ax] += a / (a - b); p[u] += q & 1; p[v] += q >> 1; n++;
    }
    if (!n) continue;
    let [x, y, z] = [lo[0] + (i + p[0] / n) * h, lo[1] + (j + p[1] / n) * h, lo[2] + (k + p[2] / n) * h];
    const s = Math.max(0.5, slope(x, y, z)), d = Math.min(h, Math.max(-h, f(x, y, z) / s)) * 0.8; // on recolle le point à la surface exacte
    x -= g[0] * d; y -= g[1] * d; z -= g[2] * d; slope(x, y, z);
    cell[o] = pos.length / 3; pos.push(x, y, z); nor.push(...g);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) for (let ax = 0; ax < 3; ax++) {
    const o = at(i, j, k), a = val[o] < 0; if (a === val[o + step[ax]] < 0) continue;
    const u = step[(ax + 1) % 3], v = step[(ax + 2) % 3], [p, q, r, s] = [cell[o - u - v], cell[o - v], cell[o], cell[o - u]];
    if (a) index.push(p, q, r, p, r, s); else index.push(p, r, q, p, s, r);
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)).setIndex(index);
}

export const slab = (w, h, d, r, x, y, z) => new RoundedBoxGeometry(w, h, d, 3, r).translate(x, y, z);
const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
export const rod = (r, a, b) => { // capsule tendue entre deux points
  const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), len = d.length();
  return new THREE.CapsuleGeometry(r, len, 4, 10).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
};
// Fusionne les pièces par matière : un seul objet dessiné par couleur.
const byMat = (parts) => Object.entries(Object.groupBy(parts, (q) => q[0])).map(([m, list]) => [m, mergeGeometries(list.map(([, geo]) => {
  geo.deleteAttribute('uv'); if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]); return geo;
}))]);

// ---------- Les deux corps ----------
// Mesures en mètres, debout, regard vers -z. arm, leg : épaisseurs le long du membre, de l'épaule au poignet et de la hanche à la cheville.
const HIP = 0.86, THIGH = 0.4, SHIN = 0.4, ANKLE = 0.09, NECK = 1.4, ARM = 0.31, TWIST = -0.45, REACH = 0.42, FACE = 1.5;
const FORM = {
  m: { shoulder: 0.19, hip: 0.095, sway: 0.6 },
  f: { shoulder: 0.158, hip: 0.09, sway: 1 },
};
const above = (h) => (x, y) => h - y, under = (h) => (x, y) => y - h;

function skull(f) {
  const jaw = f ? 0.86 : 1, neck = f ? 0.041 : 0.053, eye = [0.0305, 1.641, -0.0765];
  const bone = blend(0.035, egg(0, 1.674, 0.012, 0.076, 0.086, 0.096), egg(0, 1.607, -0.028, 0.059 * jaw, 0.078, 0.061),
    twin(egg(0.045 * jaw, 1.576 + (f ? 0.006 : 0), -0.014, 0.02, 0.024, 0.026)), egg(0, f ? 1.539 : 1.537, -0.068, f ? 0.013 : 0.022, 0.015, 0.017), twin(egg(0.043, 1.616, -0.056, 0.021, 0.015, 0.02)));
  const face = blend(0.014, carve(0.016, blend(0.014, bone, twin(stick([0.012, 1.66, -0.083], [0.05, 1.659, -0.062], f ? 0.007 : 0.0105))), twin(egg(0.031, 1.641, -0.102, 0.02, 0.0125, 0.017))),
    egg(0, 1.578, -0.073, 0.027, 0.022, 0.019), stick([0, 1.65, -0.083], [0, 1.609, f ? -0.097 : -0.103], f ? 0.005 : 0.0065, f ? 0.0066 : 0.0105), twin(egg(f ? 0.007 : 0.011, 1.604, f ? -0.09 : -0.093, f ? 0.0058 : 0.0075, 0.0062, 0.009)));
  const lids = carve(0.003, blend(0.006, face, twin(egg(...eye, 0.0165, 0.0135, 0.0145))), twin(egg(0.0305, 1.6405, -0.096, f ? 0.0162 : 0.0145, f ? 0.0082 : 0.0056, 0.016)));
  const ear = twin(carve(0.006, egg(0.077, 1.632, 0.016, 0.009, 0.029, 0.018), egg(0.086, 1.636, 0.012, 0.006, 0.018, 0.01)));
  const skin = blend(0.012, blend(0.03, lids, stick([0, 1.58, 0.022], [0, 1.4, 0.03], neck, neck * 1.12)), ear);
  const box = [[-0.1, 1.41, -0.13], [0.1, 1.78, 0.13]];
  const parts = [['skin', sculpt(skin, ...box, 0.005)],
    ['lip', sculpt(patch(skin, f ? 0.0028 : 0.0016, (x, y, z) => Math.max(z, Math.abs(y - 1.577 + Math.abs(x) * 0.06) - (f ? 0.0098 : 0.0062) * Math.sqrt(Math.max(0, 1 - (x / 0.0235) ** 2)), Math.abs(x) - 0.0235, 0.0009 - Math.abs(y - 1.577))), [-0.03, 1.555, -0.12], [0.03, 1.6, -0.06], 0.0018)],
    ['hair', sculpt(patch(skin, f ? 0.0022 : 0.0034, twin((x, y, z) => Math.max(z, Math.abs(y - 1.664 - ramp(0.012, 0.04, x) * 0.005 + ramp(0.04, 0.056, x) * 0.006) - mix(f ? 0.0032 : 0.0052, 0.0018, ramp(0.012, 0.056, x)), 0.0135 - x, x - 0.054))), [-0.06, 1.645, -0.12], [0.06, 1.685, -0.03], 0.002)]];
  for (const s of [-1, 1]) {
    const c = [s * eye[0], eye[1], eye[2]];
    parts.push(['eye', new THREE.SphereGeometry(0.0134, 16, 12).translate(...c)], ['iris', new THREE.SphereGeometry(f ? 0.0068 : 0.0062, 12, 10).scale(1, 1, 0.45).translate(c[0] - s * 0.001, c[1], c[2] - 0.0118)]);
    if (f) parts.push(['gear', rod(0.0013, [s * 0.017, 1.6455, -0.0915], [s * 0.0315, 1.6485, -0.0925])], ['gear', rod(0.0013, [s * 0.0315, 1.6485, -0.0925], [s * 0.047, 1.645, -0.0835])], ['metal', new THREE.TorusGeometry(0.008, 0.0014, 6, 14).rotateY(Math.PI / 2).translate(s * 0.082, 1.597, 0.012)]);
  }
  // Cheveux : une calotte coupée à la ligne d'implantation (tempes, oreilles, nuque), plus épaisse sur le dessus.
  const edge = new THREE.LinearInterpolant([-0.13, -0.08, -0.055, -0.036, -0.022, -0.008, 0.012, 0.036, 0.05, 0.13], [1.708, 1.713, 1.703, 1.668, 1.622, 1.625, 1.664, 1.652, 1.6, f ? 1.585 : 1.572], 1);
  const start = (x, y, z) => (edge.evaluate(Math.min(0.13, Math.max(-0.13, z)))[0] - y) * 0.75;
  const scalp = blend(0.035, egg(0, 1.674, 0.012, 0.077, 0.087, 0.097), egg(0, 1.62, 0.03, 0.062, 0.06, 0.07));
  if (f) {
    const comb = (x, y, z) => Math.sin(Math.atan2(y - 1.735, Math.abs(x) + 1e-4) * 26 + z * 30) * 0.0011;
    parts.push(['hair', sculpt(creased(patch(scalp, 0.0085, start), comb), [-0.1, 1.55, -0.12], [0.1, 1.79, 0.14], 0.006)],
      ['hair', sculpt(twin(blend(0.01, stick([0.03, 1.728, -0.068], [0.064, 1.69, -0.058], 0.003, 0.0065), stick([0.064, 1.69, -0.058], [0.0735, 1.63, -0.052], 0.0065, 0.0052), stick([0.0735, 1.63, -0.052], [0.067, 1.572, -0.056], 0.0055, 0.002))), [-0.09, 1.56, -0.1], [0.09, 1.75, -0.03], 0.004)],
      ['rib', new THREE.TorusGeometry(0.0185, 0.0075, 8, 18).rotateX(-0.55).translate(0, 1.742, 0.106)]);
  } else {
    const tufts = (x, y, z) => ramp(1.7, 1.745, y) * (Math.sin(x * 210 + 2 * Math.sin(z * 60)) * Math.sin(z * 95 + 2 * Math.sin(x * 70)) * 0.0036);
    parts.push(['hair', sculpt(creased((x, y, z) => Math.max(scalp(x, y, z) - 0.0025 - 0.014 * ramp(1.67, 1.735, y) - 0.008 * ramp(0.02, -0.09, z) * ramp(1.7, 1.74, y), start(x, y, z)), tufts), [-0.11, 1.55, -0.13], [0.11, 1.8, 0.14], 0.006)]);
  }
  return parts.map(([m, geo]) => [m, geo.translate(0, -FACE, 0)]);
}
// Queue de cheval, à part pour qu'elle se balance. L'origine est l'élastique.
function tail() {
  const strands = (x, y, z) => Math.sin(Math.atan2(x, z - 0.03) * 9 + y * 25) * 0.0018;
  const f = blend(0.02, stick([0, 0, 0], [0, 0.004, 0.04], 0.014, 0.022), stick([0, 0.004, 0.04], [0, -0.075, 0.068], 0.022, 0.029), stick([0, -0.075, 0.068], [0, -0.18, 0.058], 0.029, 0.021), stick([0, -0.18, 0.058], [0.004, -0.262, 0.04], 0.021, 0.003));
  return [['hair', sculpt(creased(f, strands), [-0.05, -0.29, -0.03], [0.05, 0.04, 0.12], 0.006)]];
}

function trunk(f) {
  const s = FORM[f ? 'f' : 'm'].shoulder, hem = f ? 1.06 : 0.9;
  const base = f
    ? tube([[1.06, 0.146, 0.112], [1.09, 0.15, 0.116], [1.18, 0.148, 0.114], [1.28, 0.152, 0.116], [1.36, 0.135, 0.104, 0.004], [1.42, 0.08, 0.076, 0.014], [1.46, 0.055, 0.056, 0.02]], 2.2)
    : tube([[0.9, 0.166, 0.124], [0.94, 0.176, 0.13], [1.06, 0.174, 0.126], [1.18, 0.186, 0.13], [1.3, 0.194, 0.13], [1.38, 0.165, 0.112, 0.004], [1.43, 0.1, 0.086, 0.014], [1.47, 0.065, 0.066, 0.02]], 2.4);
  const chest = f ? twin(egg(0.06, 1.262, -0.074, 0.062, 0.058, 0.056)) : twin(egg(0.082, 1.29, -0.07, 0.085, 0.07, 0.055));
  const shape = blend(0.05, base, chest, twin(stick([0.03, f ? 1.436 : 1.446, 0.014], [s - 0.012, 1.34, 0.004], f ? 0.036 : 0.044, f ? 0.054 : 0.066)));
  const coat = creased(shape, (x, y, z) => folds(x * 0.5, y * 0.6, z) * (0.0012 + 0.0032 * ramp(hem + 0.17, hem + 0.03, y) + 0.002 * ramp(0.1, 0.17, Math.abs(x))));
  const box = [[-0.29, f ? 0.88 : 0.86, -0.2], [0.29, 1.54, 0.2]], c = 0.0125;
  // Col montant ouvert devant, avec le haut visible dans l'échancrure.
  const ring = tube([[1.4, f ? 0.074 : 0.086, f ? 0.074 : 0.084, 0.018], [1.45, f ? 0.066 : 0.077, f ? 0.067 : 0.076, 0.02], [1.53, f ? 0.069 : 0.079, f ? 0.071 : 0.08, 0.022]], 2);
  const collar = (x, y, z) => -smin(-(Math.abs(ring(x, y, z)) - 0.0075), -Math.max(y - 1.512 - z * 0.25, 1.4 - y, z < 0 ? 0.014 + (y - 1.4) * 0.45 - Math.abs(x) : -1), 0.008);
  const open = (x, y, z) => Math.max(z, Math.abs(x) - 0.05 * ramp(f ? 1.29 : 1.35, f ? 1.42 : 1.44, y), (f ? 1.29 : 1.35) - y);
  const parts = [
    ['hood', sculpt(carve(0.004, coat, (x, y, z) => Math.max(open(x, y, z), -0.02 - shape(x, y, z))), ...box, 0.009)], ['hood', sculpt(collar, [-0.11, 1.38, -0.1], [0.11, 1.57, 0.12], 0.0048)],
    ['top', sculpt(creased(shape, () => 0.008), [-0.1, 1.25, -0.2], [0.1, 1.54, 0.1], 0.011)],
    ['rib', sculpt(patch(shape, 0.0045, under(hem + 0.042)), ...box, c)],
    ['rib', sculpt(patch(coat, 0.0032, (x, y, z) => 1.315 + Math.abs(x) * 0.42 * (z < 0 ? 1 : 0.2) - y + (open(x, y, z) < 0.004 ? 1 : 0)), ...box, 0.008)], // empiècement d'épaules
    ['stripe', sculpt(patch(coat, 0.0042, (x, y, z) => Math.max(Math.abs(1.309 + Math.abs(x) * 0.42 * (z < 0 ? 1 : 0.2) - y) - 0.0062, open(x, y, z) < 0.004 ? 1 : -1)), ...box, 0.0065)],
    ['metal', sculpt(patch(coat, 0.0035, (x, y, z) => Math.max(z, Math.abs(x) - 0.0045, y - (f ? 1.29 : 1.35))), [-0.02, hem - 0.02, -0.2], [0.02, 1.4, 0], 0.006)],
  ];
  // Sac porté en travers du dos, sangle de l'épaule gauche à la hanche droite.
  const y0 = f ? 1.21 : 1.17, belt = (x, y) => Math.abs((x * 0.72 + (y - y0) * 0.69) - 0.004) - 0.0165;
  const strap = patch(shape, 0.0085, (x, y, z) => Math.max(z < 0 ? Math.abs((-x * 0.72 - (y - y0) * -0.69)) - 0.0165 : belt(-x, y), hem + 0.03 - y));
  const [w, h, d] = f ? [0.2, 0.17, 0.085] : [0.25, 0.3, 0.11], z = (f ? 0.115 : 0.128) + d / 2;
  parts.push(['gear', sculpt(strap, ...box, 0.0075)],
    ['gear', sculpt(blend(0.012, brick(0, y0, z, w, h, d, 0.035), brick(0, y0 - h * 0.17, z + d * 0.42, w * 0.78, h * 0.5, d * 0.4, 0.02)), [-0.16, y0 - 0.2, 0.08], [0.16, y0 + 0.2, 0.32], 0.011)],
    ['hood', slab(w * 0.6, 0.012, 0.006, 0.003, 0, y0 - h * 0.17 + h * 0.18, z + d * 0.62)], ['metal', slab(0.03, 0.022, 0.008, 0.003, 0, y0, -(f ? 0.13 : 0.142))]);
  if (f) parts.push(['top', sculpt(tube([[0.95, 0.112, 0.085], [1.0, 0.118, 0.091], [1.06, 0.12, 0.093], [1.12, 0.13, 0.1]], 2.2), [-0.16, 0.9, -0.13], [0.16, 1.15, 0.13], 0.011)]);
  return parts.map(([m, geo]) => [m, geo.translate(0, -NECK, 0)]);
}

function pelvis(f) {
  const shape = f
    ? blend(0.045, tube([[0.72, 0.09, 0.07], [0.77, 0.146, 0.098], [0.83, 0.164, 0.11], [0.89, 0.155, 0.11], [0.96, 0.128, 0.098], [1.0, 0.122, 0.094]], 2.2), twin(egg(0.068, 0.838, 0.058, 0.078, 0.082, 0.066)))
    : blend(0.04, tube([[0.72, 0.1, 0.08], [0.77, 0.158, 0.106], [0.82, 0.173, 0.116], [0.88, 0.168, 0.118], [0.96, 0.158, 0.114]], 2.4), twin(egg(0.07, 0.838, 0.05, 0.08, 0.085, 0.066)));
  const box = [[-0.2, 0.7, -0.17], [0.2, 1.03, 0.17]];
  return [['pants', sculpt(creased(shape, (x, y, z) => folds(x, y, z) * (f ? 0.0006 : 0.0022)), ...box, 0.0125)], ['gear', sculpt(patch(shape, f ? 0.009 : 0.005, (x, y) => Math.abs(y - (f ? 0.972 : 0.915)) - (f ? 0.02 : 0.015)), ...box, 0.011)]].map(([m, geo]) => [m, geo.translate(0, -HIP, 0)]);
}

// Membres : dessinés tendus vers +y, coude ou genou côté -z, extérieur côté +x.
function arm(f) {
  const k = f ? 0.82 : 1, r = (y, a, b = a) => [y, a * k, b * k];
  const shape = tube([r(-0.062, 0.03), r(-0.04, 0.056), r(0.02, 0.071), r(0.1, 0.066), r(0.2, 0.058), r(0.31, 0.055), r(0.4, 0.053), r(0.48, 0.051), r(0.535, 0.05), r(0.562, 0.041)], 2, 0.03);
  const sleeve = creased(shape, (x, y, z) => folds(x, y, z) * (0.0012 + 0.0036 * Math.exp(-(((y - 0.3) / 0.07) ** 2)) + 0.0032 * ramp(0.42, 0.52, y)));
  const box = [[-0.09, -0.075, -0.09], [0.09, 0.61, 0.09]];
  return [['hood', sculpt(sleeve, ...box, 0.011)], ['rib', sculpt(tube([r(0.545, 0.036), r(0.556, 0.043), r(0.575, 0.041), r(0.594, 0.037)], 2, 0.006), ...box, 0.007)],
    ['stripe', sculpt(patch(sleeve, 0.003, (x, y, z) => Math.max(-x, Math.abs(Math.abs(z) - 0.0135) - 0.0065, y - 0.545, 0.012 - y)), ...box, 0.006)],
    ['skin', sculpt(tube([r(0.56, 0.03), r(0.62, 0.028, 0.026), r(0.65, 0.028, 0.026)], 2, 0.01), ...box, 0.007)]];
}
function leg(f) {
  const box = [[-0.13, -0.09, -0.12], [0.13, 0.84, 0.12]];
  if (f) {
    const shape = tube([[-0.07, 0.035], [-0.04, 0.056, 0.06], [0.03, 0.074, 0.08], [0.14, 0.076, 0.082], [0.27, 0.063, 0.068], [0.38, 0.051, 0.055], [0.44, 0.049, 0.051], [0.52, 0.051, 0.055, 0.01], [0.62, 0.043, 0.046, 0.008], [0.73, 0.033, 0.036], [0.77, 0.034, 0.037]], 2, 0.03);
    const cloth = creased(shape, (x, y, z) => folds(x, y, z) * (0.0004 + 0.0014 * Math.exp(-(((y - 0.42) / 0.04) ** 2)) + 0.0014 * ramp(0.68, 0.76, y)));
    return [['pants', sculpt(cloth, ...box, 0.011)], ['hood', sculpt(patch(cloth, 0.0022, (x, y, z) => Math.max(-x, Math.abs(z) - 0.011, 0.02 - y, y - 0.74)), ...box, 0.006)], ['stripe', sculpt(tube([[0.745, 0.036, 0.039], [0.77, 0.038, 0.041], [0.815, 0.037, 0.04]], 2, 0.008), ...box, 0.007)]];
  }
  const shape = tube([[-0.07, 0.035], [-0.04, 0.058, 0.062], [0.03, 0.079, 0.084], [0.16, 0.086, 0.091], [0.3, 0.076, 0.082], [0.4, 0.07, 0.075], [0.5, 0.07, 0.076, 0.006], [0.6, 0.066, 0.071, 0.005], [0.7, 0.064, 0.067], [0.735, 0.05, 0.053]], 2.2, 0.03);
  const cloth = creased(shape, (x, y, z) => folds(x * 1.6, y * 0.55, z * 1.3) * (0.0022 + 0.0026 * Math.exp(-(((y - 0.42) / 0.06) ** 2)) + 0.0042 * ramp(0.58, 0.7, y)));
  const pocket = blend(0.006, brick(0.083, 0.27, 0.005, 0.036, 0.15, 0.115, 0.012), brick(0.088, 0.205, 0.005, 0.038, 0.042, 0.123, 0.008));
  const kneepad = blend(0.008, cloth, patch(cloth, 0.005, (x, y, z) => Math.hypot(x / 0.055, (y - 0.4) / 0.085) * 0.05 - 0.05 + Math.max(0, z))); // renfort cousu au genou
  return [['pants', sculpt(blend(0.007, kneepad, pocket), ...box, 0.011)], ['shoe', sculpt(tube([[0.66, 0.05, 0.054], [0.72, 0.05, 0.055], [0.82, 0.047, 0.054]], 2, 0.01), ...box, 0.011)]];
}
// Chaussure : l'origine est la cheville, le sol est à -0,09.
function shoe(f) {
  const k = f ? 0.92 : 1, floor = (g) => (x, y, z) => g(x / k, y, z / k) * k;
  const upper = blend(0.03, stick([0, 0.035, 0.012], [0, -0.03, 0.004], 0.044, 0.045), stick([0, -0.046, -0.01], [0.004, -0.055, -0.115], 0.041, 0.034), egg(0, -0.045, 0.035, 0.038, 0.045, 0.036));
  const under2 = (grow) => { const plan = stick([0, 0, 0.035], [0.005, 0, -0.118], 0.042 + grow, 0.047 + grow); return (x, y, z) => plan(x, 0, z); };
  const flat = (lo, hi, grow) => (x, y, z) => -smin(-under2(grow)(x, y, z), -Math.max(y - hi - 0.012 * ramp(-0.1, -0.16, z), lo - y + 0.012 * ramp(-0.11, -0.17, z)), 0.008);
  const box = [[-0.07, -0.1, -0.19], [0.07, 0.1, 0.11]];
  const parts = [['shoe', sculpt(floor((x, y, z) => Math.max(upper(x, y, z), -0.085 - y)), ...box, 0.0065)], [f ? 'stripe' : 'gear', sculpt(floor(flat(-0.09, f ? -0.058 : -0.064, 0.003)), ...box, 0.0055)]];
  parts.push([f ? 'hood' : 'gear', sculpt(floor(patch(upper, 0.003, (x, y, z) => f ? Math.max(Math.abs(z * 0.8 + y * 0.6 + 0.052) - 0.0085, -0.06 - y) : Math.max(-0.105 - z * -1, z + 0.105, -0.075 - y))), ...box, 0.005)]);
  for (let i = 0; i < 5; i++) { const t = i / 4; parts.push([f ? 'stripe' : 'metal', slab(mix(0.044, 0.036, t) * k, 0.005, 0.007, 0.0024, 0, 0, 0).rotateX(0.75).translate(0.001, mix(0.02, -0.022, t), mix(-0.036, -0.088, t) * k)]); }
  return parts;
}

// Mains : la peau d'un seul tenant, puis une mitaine posée dessus (doigts nus au bout).
const chain = (r, ...pts) => blend(0.006, ...pts.slice(1).map((p, i) => stick(pts[i], p, r, r * 0.95)));
const mitten = (skin, bare, lo, hi) => [['skin', sculpt(skin, lo, hi, 0.0062)], ['gear', sculpt(patch(skin, 0.0026, bare), lo, hi, 0.0062)]];
// Main droite sur la poignée : paume derrière, doigts qui font le tour par la droite. point : index tendu vers la détente.
function fist(point) {
  const fingers = [0, 1, 2, 3].map((i) => { const y = -0.013 - i * 0.0208; return i || !point ? chain(0.0108, [0.029, y, 0.006], [0.028, y, -0.03], [0.004, y - 0.001, -0.042], [-0.021, y - 0.002, -0.027]) : chain(0.0102, [0.029, y, 0.006], [0.029, y + 0.004, -0.034], [0.01, y + 0.005, -0.058]); });
  const palm = blend(0.022, brick(0.019, -0.044, 0.024, 0.032, 0.084, 0.044, 0.014), stick([0.012, -0.045, 0.034], [0.012, -0.055, 0.064], 0.026, 0.026), chain(0.0118, [0.012, -0.014, 0.036], [-0.018, -0.004, 0.026], [-0.029, -0.007, -0.01]));
  return mitten(blend(0.007, palm, ...fingers), (x, y, z) => Math.max(-0.022 - z, -0.012 - x, z - 0.056), [-0.05, -0.12, -0.08], [0.06, 0.03, 0.1]);
}
// Main gauche sous le garde-main : l'arme repose dans la paume (y = 0), quatre doigts remontent à droite, le pouce à gauche.
function cup() {
  const fingers = [0, 1, 2, 3].map((i) => { const z = 0.031 - i * 0.0208; return chain(0.0106, [0.008, -0.017, z], [0.032, -0.008, z - 0.003], [0.036, 0.014, z - 0.006], [0.03, 0.031, z - 0.008]); });
  const palm = blend(0.022, brick(-0.006, -0.016, 0.002, 0.052, 0.028, 0.082, 0.013), stick([-0.006, -0.018, 0.03], [-0.012, -0.036, 0.075], 0.024, 0.026), chain(0.0118, [-0.018, -0.016, 0.026], [-0.035, -0.002, 0.006], [-0.034, 0.016, -0.018]));
  return mitten(blend(0.007, palm, ...fingers), (x, y, z) => Math.max(y + 0.002, z - 0.066), [-0.06, -0.075, -0.07], [0.06, 0.055, 0.115]);
}

// Chaque pièce est sculptée une seule fois, à la première utilisation, puis partagée entre les joueurs.
const MAKERS = { skull, tail, trunk, pelvis, arm, leg, shoe, trigger: () => fist(true), around: () => fist(false), cup }, LIMB = { arm: ARM, leg: THIGH }, cache = {};
function piece(name, body, mirror = false) {
  return cache[name + body + mirror] ??= (() => {
    if (mirror) return piece(name, body).map(([m, geo]) => { // l'autre côté : x inversé, faces retournées
      const g = geo.clone().scale(-1, 1, 1), i = g.index.array;
      for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]];
      return [m, g];
    });
    const list = byMat(MAKERS[name](body === 'f')), bendAt = LIMB[name];
    if (bendAt) for (const [, geo] of list) { // poids des deux os, fondus autour du coude ou du genou
      const y = geo.attributes.position, idx = [], w = [];
      for (let i = 0; i < y.count; i++) { const t = ramp(bendAt - 0.075, bendAt + 0.075, y.getY(i)); idx.push(0, 1, 0, 0); w.push(1 - t, t, 0, 0); }
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4)).setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
    }
    return list;
  })();
}
const quiet = (mesh) => { mesh.castShadow = true; mesh.raycast = noHit; return mesh; }; // jamais touché par les balles : seules les zones de touche comptent
function dress(group, look, body, name, mirror) { group.clear(); for (const [m, geo] of piece(name, body, mirror)) group.add(quiet(new THREE.Mesh(geo, look[m]))); }
// Bras ou jambe d'un seul tenant : deux os déforment la même peau, sans raccord au coude ni au genou.
function makeLimb(g, name, mirror) {
  const bones = [new THREE.Bone(), new THREE.Bone()], shell = new THREE.Group();
  const skeleton = new THREE.Skeleton(bones, [new THREE.Matrix4(), new THREE.Matrix4().makeTranslation(0, -LIMB[name], 0)]);
  g.add(...bones, shell);
  return { bones, shell, dress(look, body) {
    shell.clear();
    for (const [m, geo] of piece(name, body, mirror)) { const mesh = quiet(new THREE.SkinnedMesh(geo, look[m])); mesh.frustumCulled = false; mesh.bind(skeleton, new THREE.Matrix4()); shell.add(mesh); }
  } };
}

// Oriente un os de a vers b ; `out` donne le côté du coude ou du genou, pour que le membre ne vrille pas.
const dir = new THREE.Vector3(), out = new THREE.Vector3(), mid = new THREE.Vector3(), ax = new THREE.Vector3(), az = new THREE.Vector3(), basis = new THREE.Matrix4();
function aimBone(o, a, b, len) {
  dir.subVectors(b, a); const d = dir.length(); dir.divideScalar(d);
  az.copy(out).addScaledVector(dir, -out.dot(dir)).normalize().negate(); ax.crossVectors(dir, az);
  o.position.copy(a); o.quaternion.setFromRotationMatrix(basis.makeBasis(ax, dir, az)); o.scale.y = d / len;
}
// Place le coude (ou le genou) entre deux points, plié du côté de `pole`.
function bend([upper, lower], a, b, l1, l2, pole) {
  dir.subVectors(b, a); const d = Math.max(0.01, dir.length()); dir.divideScalar(d);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  out.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  mid.copy(a).addScaledVector(dir, x).addScaledVector(out, h);
  aimBone(upper, a, mid, l1); aimBone(lower, mid, b, l2);
}

const poleR = new THREE.Vector3(0.7, -1, 0.15), poleL = new THREE.Vector3(-0.45, -1, 0.1);
// Deux bras qui tiennent l'arme ; sert au personnage et à la vue dans le viseur.
export function makeArms(looks) {
  const g = new THREE.Group(), hand = new THREE.Group(), palm = new THREE.Group(), left = new THREE.Group(), under = new THREE.Group(), around = new THREE.Group(), wrist = new THREE.Vector3();
  const r = makeLimb(g, 'arm', false), l = makeLimb(g, 'arm', true);
  left.add(under, around); hand.add(palm, left); g.add(hand);
  let gun = null, id = null;
  return {
    g, hand, get gun() { return gun; },
    setBody(body) { const look = looks[body]; r.dress(look, body); l.dress(look, body); dress(palm, look, body, 'trigger'); dress(under, look, body, 'cup'); dress(around, look, body, 'around', true); },
    setGun(w) {
      const next = w.base + hasHolo(w); if (next === id) return;
      id = next; if (gun) hand.remove(gun);
      hand.add(gun = makeGun(w));
      // Pistolet : la main gauche enveloppe la droite. Arme longue : elle porte le garde-main par en dessous.
      around.visible = w.kind === 'Pistol'; under.visible = !around.visible;
      if (around.visible) left.position.set(-0.012, -0.012, -0.012); else left.position.copy(gun.userData.hold);
    },
    // Épaules dans le repère de g ; la place et l'angle de `hand` sont réglés par l'appelant.
    pose(right, leftShoulder, kick, flash) {
      if (gun) flashGun(gun, kick, flash);
      bend(r.bones, right, wrist.set(0.012, -0.055, 0.066).applyQuaternion(hand.quaternion).add(hand.position), ARM, ARM, poleR);
      if (around.visible) wrist.set(-0.012, -0.055, 0.066); else wrist.set(-0.012, -0.036, 0.077);
      wrist.add(left.position);
      bend(l.bones, leftShoulder, wrist.applyQuaternion(hand.quaternion).add(hand.position), ARM, ARM, poleL);
    },
    // Au volant : `hand` est le centre du volant, une main de chaque côté.
    drive(right, leftShoulder, turn) {
      under.visible = false; around.visible = true; hand.rotation.set(-0.4, 0, turn);
      palm.position.set(0.165, 0.05, -0.03); left.position.set(-0.165, 0.05, -0.03);
      bend(r.bones, right, wrist.set(0.012, -0.055, 0.066).add(palm.position).applyQuaternion(hand.quaternion).add(hand.position), ARM, ARM, poleR);
      bend(l.bones, leftShoulder, wrist.set(-0.012, -0.055, 0.066).add(left.position).applyQuaternion(hand.quaternion).add(hand.position), ARM, ARM, poleL);
    },
  };
}

// Zones de touche du serveur de Rob Run, invisibles et identiques pour les deux personnages : une boule pour la tête, une gélule pour le corps, une pour les jambes. Elles seules arrêtent les balles.
const GHOST = new THREE.MeshBasicMaterial({ visible: false });
function hitShapes(g) {
  const add = (geo, y, part) => { const mesh = new THREE.Mesh(geo, GHOST); mesh.position.y = y; mesh.userData.part = part; g.add(mesh); return mesh; };
  const head = add(new THREE.SphereGeometry(.145, 32, 24), 1.653, 'head');
  const body = add(new THREE.CapsuleGeometry(.26, .26, 12, 32), 1.23, 'body'); // de 0,84 à 1,62 m
  const legs = add(new THREE.CapsuleGeometry(.22, .44, 12, 32), .46, 'body'); // de 0,02 à 0,90 m
  return (drop) => {
    head.position.y = 1.653 - drop; body.position.y = 1.23 - drop;
    legs.scale.y = 1 - drop / .88; legs.position.y = .46 - drop / 2;
  };
}

const knee = new THREE.Vector3();
export function makePerson(looks, first = 'm') {
  const g = new THREE.Group(), chest = new THREE.Group(), hips = new THREE.Group(), face = new THREE.Group(), hairTail = new THREE.Group(), skullG = new THREE.Group(), arms = makeArms(looks), hits = hitShapes(g);
  const legs = [-1, 1].map((s) => { const foot = new THREE.Group(); g.add(foot); return { s, foot, ...makeLimb(g, 'leg', s > 0) }; });
  hairTail.position.set(0, 1.742 - FACE, .106); face.add(skullG, hairTail); face.scale.setScalar(1.07); g.add(chest, hips, face, arms.g);
  hips.rotation.order = chest.rotation.order = 'YXZ';
  let phase = 0, last = 0, carry = 0, body = null, form;
  const right = new THREE.Vector3(), left = new THREE.Vector3(), hip = new THREE.Vector3(), ankle = new THREE.Vector3();
  function setBody(b) {
    if (b === body) return;
    body = b; form = FORM[b]; const look = looks[b];
    dress(skullG, look, b, 'skull'); dress(chest, look, b, 'trunk'); dress(hips, look, b, 'pelvis'); arms.setBody(b);
    hairTail.clear(); if (b === 'f') dress(hairTail, look, b, 'tail');
    legs.forEach((l) => { l.dress(look, b); dress(l.foot, look, b, 'shoe', l.s < 0); });
  }
  setBody(first);
  return {
    g, setBody, setGun: arms.setGun,
    // Assis au volant, l'origine de g une hauteur de bassin sous le siège. Les jambes sont cachées par la portière.
    sit(turn, look) {
      hits(0); hips.visible = false; legs.forEach((l) => { l.foot.visible = l.shell.visible = false; });
      chest.position.set(0, NECK, 0); face.position.set(0, FACE - .014, -.012); face.rotation.set(0, look, 0);
      arms.g.position.y = 1.3; arms.hand.position.set(0, HIP + .42 - 1.3, -.42);
      arms.drive(right.set(form.shoulder, .02, 0), left.set(-form.shoulder, .02, 0), turn);
    },
    pose(p, yaw, pitch, time, kick = 0) {
      g.position.set(p.x, p.y, p.z); g.rotation.y = yaw;
      const speed = Math.hypot(p.vx, p.vz), moving = speed > .05, drop = .5 * p.crouch, dt = Math.min(.1, Math.max(0, time - last));
      last = time; hits(drop);
      // Foulée réglée sur des vidéos de Rob Run : 0,67 s pour deux pas au sprint.
      // ponytail: cadence de la marche et de l'accroupi déduite de celle du sprint — limite : non mesurée — revoir si : une vidéo montre ces déplacements de près.
      const cycle = moving ? .67 * (5.7 / speed) ** .35 : 1, stride = speed * cycle, ground = Math.min(.5, 2 * REACH / Math.max(stride, .01)), reach = stride * ground / 2, gait = Math.min(1, reach / REACH);
      if (moving) phase = (phase + dt / cycle) % 1;
      const ahead = moving ? -(p.vx * Math.sin(yaw) + p.vz * Math.cos(yaw)) / speed : 0, aside = moving ? (p.vx * Math.cos(yaw) - p.vz * Math.sin(yaw)) / speed : 0;
      const fast = Math.min(1, speed / 5.7) ** 2, kneel = p.crouch * (1 - gait);
      // Au sprint, l'arme descend en travers du buste ; au premier tir, elle remonte aussitôt.
      const wants = speed > 4.6 && ahead > .5 && !kick ? 1 : 0; carry += (wants - carry) * (1 - Math.exp(-(wants ? 9 : 32) * dt));
      // swing : 1 quand le pied gauche est devant, -1 quand c'est le droit. load : 1 quand le poids est sur la jambe gauche.
      const swing = Math.cos(2 * Math.PI * phase) * gait * ahead, load = Math.cos(2 * Math.PI * (phase - ground / 2)) * gait, bounce = Math.cos(4 * Math.PI * (phase - ground / 2));
      const breath = Math.sin(time * 1.7) * .0025 * (1 - gait);
      // Le buste se penche et se tasse autour du cou : la tête reste ainsi dans sa zone de touche.
      const lean = .24 * fast * ahead + .12 * p.crouch, squash = 1 - .2 * p.crouch, bob = -.032 * fast * bounce - .008 * gait * bounce;
      const down = (h) => NECK - drop + bob - (NECK - h) * squash * Math.cos(lean), back = (h) => (NECK - h) * squash * Math.sin(lean);
      // Bassin et épaules tournent en sens opposés, comme dans une vraie foulée.
      const twist = TWIST * (1 - .75 * carry) + swing * (.06 + .2 * carry), turn = TWIST * .4 * (1 - gait) - swing * (.1 + .12 * fast), roll = -load * (.03 + .05 * fast) * form.sway;
      chest.scale.set(1, squash, 1); chest.rotation.set(-lean, twist, load * .035 * fast); chest.position.set(0, NECK - drop + bob + breath, 0);
      hips.rotation.set(-lean * .6, turn, roll); hips.position.set(load * -.012 * form.sway, down(HIP), back(HIP));
      face.position.set(0, FACE - .014 - drop + bob * .35, -.012 - .02 * fast * Math.max(0, ahead)); face.rotation.set(pitch * .4, 0, -.05 * (1 - carry));
      hairTail.rotation.set(-.55 * fast * Math.max(0, ahead) - .16 * fast * bounce - pitch * .3, 0, load * .22 * (.3 + .7 * fast));
      const tilt = pitch * .9 * (1 - carry);
      arms.g.position.y = 1.3 - drop + bob + breath; arms.g.rotation.x = tilt;
      arms.hand.position.set(mix(.115, .15, carry) + swing * .028 * carry, mix(.03, -.2, carry) + bounce * .012 * carry, mix(-.3, -.23, carry) - swing * .03 * carry + kick * .05);
      arms.hand.rotation.set(-.3 * carry, (.85 + swing * .13) * carry, .22 * carry);
      arms.pose(right.set(form.shoulder, .02, 0).applyAxisAngle(UP, twist).applyAxisAngle(X, -tilt), left.set(-form.shoulder, .02, 0).applyAxisAngle(UP, twist).applyAxisAngle(X, -tilt), kick);
      const push = gait * Math.max(0, ahead) * (.45 + .55 * fast); // force du déroulé du pied, seulement en avançant
      legs.forEach((l, i) => {
        // Au sol, le pied recule à la vitesse exacte du joueur : talon d'abord, puis la pointe pousse. En l'air, le talon remonte et le genou passe devant.
        const u = (phase + i / 2) % 1, floor = u / ground, air = (u - ground) / (1 - ground);
        const heel = air < 0 ? push * (.75 * ramp(.5, 1, floor) - .28 * ramp(.22, 0, floor)) : push * (mix(.75, -.28, ramp(.25, 1, air)) + .55 * Math.sin(Math.PI * air) * (1 - air));
        const go = reach * (air < 0 ? 1 - 2 * floor : -Math.cos(Math.PI * air)) + .12 * (1 - Math.cos(Math.max(0, heel))) * (air < 0 ? 1 : 1 - air);
        const roll2 = air < 0 ? .13 * Math.sin(Math.max(0, heel)) + .05 * Math.sin(Math.max(0, -heel)) : mix(.13 * Math.sin(.75 * push), .05 * Math.sin(.28 * push), air);
        const lift = roll2 + (air < 0 ? 0 : (.05 + .3 * fast) * gait * Math.sin(Math.PI * air ** .72));
        hip.set(l.s * form.hip, 0, 0).applyEuler(hips.rotation).add(hips.position);
        const span = Math.sqrt(Math.max(.01, (THIGH + SHIN - .012) ** 2 - (go * ahead - hip.z) ** 2)), up = Math.max(hip.y - ANKLE - span, lift);
        // À l'arrêt : pieds décalés debout, genou droit au sol une fois accroupi.
        const rest = (1 - gait) * (1 - p.crouch) * .09 * l.s + kneel * (l.s > 0 ? .38 : -.3);
        const wide = mix(.125, form.sway > .8 ? .055 : .075, gait * Math.abs(ahead)) + .05 * p.crouch * (1 - .5 * gait);
        ankle.set(l.s * wide + go * aside * .5, ANKLE + up + (l.s > 0 ? .05 * kneel : 0), -go * ahead + rest + back(HIP) * (1 - gait));
        const toeOut = l.s * -.18 * (1 - .6 * gait);
        bend(l.bones, hip, ankle, THIGH, SHIN, knee.set(l.s * .16 * (1 - .8 * gait), 0, -1));
        l.foot.position.copy(ankle); l.foot.rotation.set(-heel - Math.max(0, up - lift) * 3 - (l.s > 0 ? .8 * kneel : 0), toeOut, 0, 'YXZ');
      });
    },
  };
}
