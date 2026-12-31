// Les 17 armes, dessinées pour KAOLIN d'après les proportions des vraies armes de chaque type.
// Tout est en centimètres et vu de côté : [avant, haut]. La poignée est à l'origine, le canon pointe vers l'avant.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

function grain() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const x = c.getContext('2d'); x.fillStyle = '#c9c0b6'; x.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 130; i++) { // veines du bois : des traits longs, presque droits
    const y = (i * 47) % 128, a = ((i * 29) % 10) / 10;
    x.strokeStyle = i % 3 ? `rgba(70,40,20,${0.1 + a * 0.25})` : `rgba(255,240,215,${0.1 + a * 0.2})`; x.lineWidth = 0.6 + a * 1.6;
    x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(80, y + 5 * a, 170, y - 6 * a, 256, y); x.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(5, 9);
  return t;
}
const wood = grain(), mat = (color, roughness, metalness = 0, map = null) => new THREE.MeshStandardMaterial({ color, roughness, metalness, map });
export const GUN_MAT = {
  steel: mat('#4a4e55', 0.42, 0.75), dark: mat('#2b2d31', 0.5, 0.6), chrome: mat('#c3c7cc', 0.24, 0.9), nickel: mat('#8d9197', 0.22, 0.95), brass: mat('#c79a3c', 0.32, 0.8),
  poly: mat('#2a2c2f', 0.72), grey: mat('#4b4f54', 0.65), tan: mat('#8f7850', 0.68), olive: mat('#565c42', 0.75), rust: mat('#5b2f24', 0.5),
  wood: mat('#b5662f', 0.5, 0, wood), redwood: mat('#8e3a20', 0.38, 0, wood), walnut: mat('#7d4526', 0.45, 0, wood), glass: mat('#5b1f2a', 0.1, 0.3),
  lens: Object.assign(mat('#d98f4e', 0.1), { transparent: true, opacity: 0.14, depthWrite: false }), dot: new THREE.MeshBasicMaterial({ color: '#ff2d20', fog: false }),
};

// Reflets d'un studio photo, sur les armes seulement : sans eux, le métal paraît noir.
export function shineGuns(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer), { texture } = pmrem.fromScene(new RoomEnvironment(), 0.04);
  for (const m of Object.values(GUN_MAT)) if (m.isMeshStandardMaterial) { m.envMap = texture; m.envMapIntensity = 0.9; }
  pmrem.dispose(); return texture;
}

// ---------- Outils de dessin ----------
// plaque : contour vu de côté, épaisseur en largeur
const p = (m, w, pts, x = 0, holes = []) => ({ m, geo: () => {
  const v = (l) => l.map(([f, y]) => new THREE.Vector2(f, y)), shape = new THREE.Shape(v(pts)), b = Math.min(0.18, w * 0.2);
  shape.holes = holes.map((h) => new THREE.Path(v(h)));
  return new THREE.ExtrudeGeometry(shape, { depth: w - 2 * b, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, steps: 1 }).translate(0, 0, b - w / 2).rotateY(Math.PI / 2).translate(x, 0, 0);
} });
const b = (m, w, f0, f1, y0, y1, x = 0) => p(m, w, [[f0, y0], [f1, y0], [f1, y1], [f0, y1]], x);
// tube dans l'axe du canon : liste [avant, rayon]
const t = (m, y, pts, x = 0, n = 20) => ({ m, geo: () => new THREE.LatheGeometry([[pts[0][0], 0], ...pts, [pts.at(-1)[0], 0]].map(([f, r]) => new THREE.Vector2(Math.max(r, 1e-4), f)), n).rotateX(-Math.PI / 2).translate(x, y, 0) });
// axe en travers de l'arme (vis, barillet, bouton)
const o = (m, r, w, f, y, x = 0) => ({ m, geo: () => new THREE.CylinderGeometry(r, r, w, 18).rotateZ(Math.PI / 2).translate(x, y, -f) });
// tige pliée (pontet, crosse en fil) : une plaque par segment
const s = (m, w, d, pts, x = 0) => pts.slice(1).map(([f1, y1], i) => {
  const [f0, y0] = pts[i], l = Math.hypot(f1 - f0, y1 - y0), u = ((f1 - f0) / l) * d / 2, v = ((y1 - y0) / l) * d / 2;
  return p(m, w, [[f0 - u - v, y0 - v + u], [f0 - u + v, y0 - v - u], [f1 + u + v, y1 + v - u], [f1 + u - v, y1 + v + u]], x);
});
const rail = (m, f0, f1, y, w = 2.1) => [b(m, w * 0.75, f0, f1, y - 0.5, y + 0.15), ...Array.from({ length: Math.floor((f1 - f0) / 1.1) }, (_, i) => b(m, w, f0 + i * 1.1 + 0.15, f0 + i * 1.1 + 0.75, y, y + 0.5))];
const slots = (m, w, f0, f1, y0, y1, step = 2, slant = 0) => Array.from({ length: Math.floor((f1 - f0) / step) }, (_, i) => { const f = f0 + i * step; return p(m, w, [[f, y0], [f + step * 0.45, y0], [f + step * 0.45 + slant, y1], [f + slant, y1]]); });
// chargeur : part de (f, y), descend de « len », penche de « lean » degrés puis se courbe de « bend » degrés vers l'avant
function mag(m, w, f, y, d, len, lean = 0, bend = 0, ribs = 3) {
  const n = bend ? 9 : 1, A = [], B = []; let cf = f, cy = y;
  for (let i = 0; i <= n; i++) {
    const a = ((lean + bend * i / n) * Math.PI) / 180, c = Math.cos(a) * d / 2, k = Math.sin(a) * d / 2;
    A.push([cf + c, cy + k]); B.push([cf - c, cy - k]);
    cf += Math.sin(a) * len / n; cy -= Math.cos(a) * len / n;
  }
  const mix = (i, q) => [B[i][0] + (A[i][0] - B[i][0]) * q, B[i][1] + (A[i][1] - B[i][1]) * q];
  const lines = Array.from({ length: ribs }, (_, r) => { const q = (r + 1) / (ribs + 1); return p(m, w + 0.35, [...A.map((_, i) => mix(i, q - 0.05)), ...A.map((_, i) => mix(i, q + 0.05)).reverse()]); });
  const e = A.length - 1, [a, z] = [A[e], B[e]], h = [(a[1] - z[1]) / d * 1, -(a[0] - z[0]) / d * 1];
  return [p(m, w, [...A, ...B.reverse()]), ...lines, p(m, w + 0.5, [a, z, [z[0] + h[0], z[1] + h[1]], [a[0] + h[0], a[1] + h[1]]])];
}
const grip = (m, w = 3, lean = 4, len = 10.5) => [
  p(m, w, [[1.6, 1.5], [1.4, -2], [0.6 - lean * 0.55, -len * 0.6], [0.9 - lean, -len], [-3.6 - lean, -len + 0.4], [-3.4 - lean * 0.45, -len * 0.5], [-3.2, -1.5], [-2.9, 1.5]]),
  ...[0.35, 0.5, 0.65, 0.8].map((q) => p(m, w + 0.25, [[0.2 - lean * q, -len * q], [0.1 - lean * q, -len * q - 0.5], [-2.6 - lean * q, -len * q - 0.3], [-2.5 - lean * q, -len * q + 0.2]])),
];
const trigger = (m = 'dark', f = 1.5, y = 1, l = 6) => [...s(m, 1, 0.45, [[f, y - 3.2], [f + 1, y - 4], [f + l - 1, y - 4], [f + l, y - 2.8], [f + l, y]]), p('steel', 0.7, [[f + l * 0.55, y], [f + l * 0.5, y - 1.5], [f + l * 0.62, y - 2.8], [f + l * 0.45, y - 2.7], [f + l * 0.35, y - 1.4], [f + l * 0.35, y]])];
const post = (m, f, y, h = 3, w = 1.6) => [p(m, w, [[f - 1.4, y], [f + 1.4, y], [f + 0.6, y + h], [f - 0.6, y + h]]), b(m, 0.35, f - 0.2, f + 0.2, y + h - 0.4, y + h + 0.6)].map((q) => ({ ...q, iron: true })); // guidon, replié sous un viseur holographique
const ring = (m, f, y, r = 1.1) => [{ m, geo: () => new THREE.TorusGeometry(r, 0.28, 8, 18).translate(0, y + r, -f) }, b(m, 1.8, f - 0.9, f + 0.9, y - 2, y + 0.3)];
const notch = (m, f, y) => [b(m, 2.2, f - 0.4, f + 0.4, y - 2, y - 0.7), ...[-0.8, 0.8].map((x) => b(m, 0.6, f - 0.4, f + 0.4, y - 1, y + 0.3, x))];
const screws = (...at) => at.map(([f, y, w]) => o('steel', 0.38, w, f, y));

// viseur holographique posé à la hauteur y : cadre noir, verre, et un réticule rouge (anneau, quatre traits, point)
const HOLO = 3.1; // hauteur du point rouge au-dessus du rail
function box(w, h, r) {
  const s = new THREE.Shape(), x = w / 2, y = h / 2;
  return s.moveTo(-x + r, -y).lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r).lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y).lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r).lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
}
const holo = (f, y) => {
  const flat = (m, geo) => ({ m, geo: () => geo().translate(0, y + HOLO, -f - 1.8) });
  return [
    b('dark', 3.3, f - 3, f + 4.4, y - 0.4, y + 1.3), b('poly', 2.6, f - 3.4, f - 0.6, y + 0.3, y + 1.1), o('steel', 0.45, 3.7, f + 3.6, y + 0.5), o('steel', 0.45, 3.7, f - 2, y + 0.5),
    { m: 'dark', geo: () => { const s = box(4.5, 4.1, 0.9); s.holes = [box(3.5, 3.1, 0.55)]; return new THREE.ExtrudeGeometry(s, { depth: 3, bevelThickness: 0.12, bevelSize: 0.12, bevelOffset: -0.12, bevelSegments: 2, curveSegments: 6 }).translate(0, y + HOLO, -f - 3.4); } },
    flat('lens', () => new THREE.PlaneGeometry(3.5, 3.1).translate(0, 0, -0.05)),
    flat('dot', () => new THREE.RingGeometry(0.44, 0.475, 48)), flat('dot', () => new THREE.CircleGeometry(0.035, 16)),
    ...[0, 1, 2, 3].map((i) => flat('dot', () => new THREE.PlaneGeometry(0.035, 0.14).translate(0, 0.53, 0).rotateZ((i * Math.PI) / 2))),
  ];
};

// ---------- Les armes : tip = bout du canon, hold = là où la main gauche touche l'arme ----------
// sight = mire en fer arrière [avant, hauteur de l'œil], rear = ses pièces, holo = où se fixe le viseur holographique
const GUNS = {
  // mitraillettes
  'JP-7': { tip: 27, hold: [16, 2], sight: [-5, 13], rear: ring('dark', -5, 11.9), holo: [2, 10.9], parts: [ // type MP7
    p('poly', 4.4, [[-9, 3], [-9, 9.4], [-7, 10.2], [18, 10.2], [20.5, 8], [20.5, 4], [18, 2], [8, 2], [7, 1], [-4, 1]]),
    p('poly', 3.4, [[2.2, 1.5], [2, -12], [-3, -12.4], [-3.8, 1.5]]), ...slots('grey', 3.7, -2.6, 1.6, -10, -2, 1.1),
    ...mag('dark', 2.4, -0.6, -12, 4, 8, 2, 0, 2), ...trigger('poly', 2, 1.2, 6.5),
    ...rail('dark', -8, 19, 10.4), ...post('dark', 17, 10.8, 1.6),
    b('dark', 4.6, 0, 6.5, 6.4, 8.8), ...slots('grey', 4.8, 10, 19, 3.4, 4.6, 1.6), ...screws([-6, 4.5, 4.7], [8.6, 3, 4.7], [-1.5, 3.4, 4.8]),
    t('steel', 6.6, [[20, 0.9], [24, 0.9], [24, 1.3], [27, 1.3], [27, 0.7]]),
    b('steel', 0.7, -24, -8, 7.4, 8.4, 1.3), b('steel', 0.7, -24, -8, 7.4, 8.4, -1.3), p('poly', 3.6, [[-23, 9.6], [-25.4, 9.6], [-26, -2.5], [-23.8, -3], [-23.2, 4]]),
  ] },
  'CB45': { tip: 40, hold: [24, 2.1], sight: [-8, 12.6], rear: ring('dark', -8, 11.4, 1.2), holo: [0, 10.3], parts: [ // type UMP
    p('poly', 4.4, [[-10, 3.4], [-10, 9.6], [18, 9.6], [18, 3], [16, 1], [-3, 1]]), p('poly', 4.6, [[18, 2.6], [31, 3.4], [32, 5], [32, 9], [18, 9.6]]),
    ...grip('poly', 3.2, 4.5, 10), ...trigger('poly', 1.6, 1.2, 6.4), p('poly', 4, [[9.5, 2], [15.8, 2], [15.4, -3], [10, -3]]),
    ...mag('dark', 2.6, 12.7, -2.5, 4.4, 19, 4, 0, 1), ...rail('dark', -6, 14, 9.8), ...rail('dark', 20, 31, 2.6, 2.4),
    ...post('dark', 29, 9.2, 2.8), b('dark', 4.7, 5.5, 12, 6, 8.4), o('dark', 0.7, 3, 22, 8.2, -2.4),
    ...screws([-7, 5, 4.7], [-1.5, 3, 4.8], [8, 3, 4.7]), t('steel', 6.4, [[31, 0.95], [36, 0.95], [36, 1.3], [40, 1.3], [40, 0.7]]),
    ...s('poly', 2.2, 1.6, [[-10, 8.4], [-32, 8], [-33, -4], [-30, -4], [-18, 3.6], [-10, 4.4]]), b('poly', 3.4, -34.4, -32.6, -5, 9),
  ] },
  'PDW90': { tip: 27, hold: [11, -5.4], sight: [1, 16.2], rear: ring('dark', 1, 15.1), holo: [3, 14.3], parts: [ // type P90 : crosse trouée et chargeur couché sur le dessus
    p('poly', 5, [[-29, -6], [-30, -4], [-30, 7.4], [16, 7.4], [18, 6], [18, 2.5], [15.5, -4.6], [11.5, -6], [8, -5], [6, -6.6], [-9, -6.6], [-12, -4], [-17, -6]], 0,
      [[[2.6, 2.6], [8.4, 2.6], [9.8, 0], [8, -2.6], [3.4, -3.6], [1.6, -0.5]], [[-2.6, 2.4], [-9.6, 2.4], [-11.6, 0], [-9, -3.4], [-3.6, -3.8], [-1.6, -1]]]),
    p('dark', 4.2, [[-14, 7.2], [18, 7.2], [18, 9.4], [12, 9.4], [12, 8.4], [-14, 8.4]]), b('rust', 3.6, -24, 12, 7.6, 9.6), b('grey', 4.4, -27, -20, 7, 10),
    p('dark', 3.4, [[-3, 9.6], [17, 9.6], [17, 11.6], [12, 13.6], [1, 13.6], [-3, 11.6]]), ...rail('dark', 0, 13, 13.8), ...post('dark', 11.4, 14.2, 1.4, 1.2), ...rail('dark', 4, 16, 6.2, 5.6),
    p('steel', 0.7, [[6.2, 2.6], [5.2, 0], [5.8, -2], [5, -2], [4.2, 0], [4.8, 2.6]]), b('grey', 5.3, -29, -26, -4.5, 6.4), ...screws([-15, 4, 5.3], [13, -1, 5.3]),
    t('steel', 5, [[17, 1.1], [22, 1.1], [22, 1.5], [27, 1.5], [27, 0.7]]), ...slots('dark', 3.3, 22.6, 26.6, 4.4, 5.6, 1.3),
  ] },
  'AP Scalar': { tip: 34, hold: [17, 0], sight: [-6, 13.4], rear: ring('dark', -6, 12.3), holo: [2, 11.1], parts: [ // type Vector : gros bloc incliné devant la détente
    p('poly', 4.2, [[-9, 5], [-9, 10.4], [22, 10.4], [22, 6.6], [8, 5]]), p('tan', 4.4, [[8, 6.6], [23, 6.6], [23, 3.4], [17.6, -7], [11, -7.6], [7.4, 1.4]]),
    p('dark', 4.7, [[15, 4.6], [19.6, 4.6], [16.6, -3.6], [13.6, -3.6]]), ...screws([10, 4.8, 4.8], [21, 4.8, 4.8], [12.2, -5.6, 4.8]),
    p('poly', 3.4, [[-4, 5.4], [9, 5.4], [8, 1], [-3, 1]]), ...grip('poly', 3, 4, 10), ...trigger('poly', 1.6, 1.2, 6),
    ...mag('dark', 2.6, 14.2, -7, 4, 16, 8, 0, 1), ...rail('dark', -8, 21, 10.6), ...post('dark', 20, 11, 1.8), ...rail('dark', 17, 23.6, 3, 2.4),
    t('steel', 5.4, [[22, 1], [30, 1], [30, 1.35], [34, 1.35], [34, 0.7]]),
    ...s('poly', 2, 1.7, [[-9, 8.6], [-25, 8.6], [-26, 5]]), ...s('poly', 2, 1.4, [[-9, 5.6], [-20, 5.8], [-25, 1]]), p('poly', 3.6, [[-24, 9.6], [-28, 9.6], [-28.6, -4.6], [-25.6, -4.6], [-24.8, 2]]),
  ] },
  'MC-10': { tip: 22, hold: [9, 1.5], sight: [-9, 11.6], rear: ring('dark', -9, 10.5), holo: [-6, 9.1], parts: [ // type MAC-10
    p('steel', 4.6, [[-10, 2], [-10, 9], [15, 9], [15, 3.4], [13, 2]]), b('dark', 4.8, -9.6, 14.6, 5.6, 5.9), o('dark', 1.1, 1.6, 6, 10), b('dark', 1.2, 5.4, 6.6, 8.8, 10.4),
    p('dark', 4, [[2.6, 2], [2.4, -11], [-3, -11], [-3.2, 2]]), ...slots('steel', 4.2, -2.4, 2, -9.6, -1, 1.2), ...mag('dark', 2.6, -0.3, -11, 4.2, 12, 0, 0, 1),
    ...trigger('dark', 2.4, 2, 6.4), ...post('dark', 13.6, 9, 2, 1), b('dark', 4.8, 1, 6, 6.6, 8.2),
    t('steel', 6, [[14, 1.2], [15.5, 1.2]]), t('dark', 6, [[15.4, 1.5], [21.6, 1.5], [22, 1.2], [22, 0.7]]),
    b('steel', 0.6, -24, -9, 3, 3.7, 1.5), b('steel', 0.6, -24, -9, 3, 3.7, -1.5), ...s('steel', 3.4, 0.7, [[-24, 3.4], [-26, -1], [-34, 3], [-35, 8]]),
  ] },
  // fusils d'assaut
  'KL-545': { tip: 62, hold: [27, 4.1], sight: [13.9, 12.2], rear: notch('steel', 13.9, 12.2), holo: [1, 10.1], parts: [ // type AK
    p('steel', 3.4, [[-9, 1.4], [-9, 7.4], [18, 7.4], [18, 2.4], [15, 1.4]]), p('dark', 3.3, [[-8.6, 7.2], [-8.6, 9], [-7, 10], [13, 10], [14.6, 9], [14.6, 7.2]]), ...slots('steel', 3.42, -4, 13, 7.8, 9.4, 3.4),
    p('dark', 0.4, [[-3, 4.6], [9, 6.6], [9, 7.2], [-3, 5.8]], 1.85), ...screws([-6.5, 3.6, 3.7], [2, 3.4, 3.7], [12.6, 5.4, 3.7]), o('steel', 0.45, 3, 8, 8.2, 2.6),
    p('redwood', 3.6, [[-9, 7], [-31, 5.4], [-32, 4.4], [-32, -6.6], [-29, -6.8], [-17, 0.4], [-9, 1.8]]), b('dark', 3.5, -33, -32, -6.6, 5),
    p('redwood', 2.9, [[1.6, 1.6], [1.2, -1.6], [-2.4, -9.6], [-6.8, -8.8], [-4, -2], [-3, 1.6]]), ...trigger('dark', 1.4, 1.6, 7),
    ...mag('poly', 2.6, 12.4, 2.4, 6.4, 21, 8, 34, 2), p('dark', 2.6, [[14, 7.4], [20, 7.4], [20, 9.6], [14, 11.2]]),
    p('wood', 4.4, [[18.4, 3.6], [36, 4.6], [36, 8.2], [18.4, 8.2]]), p('wood', 3.2, [[20.4, 8.6], [34, 8.6], [34, 10.8], [21, 11]]), b('steel', 4, 35.8, 37.4, 4.2, 8.8), b('steel', 4.6, 18, 18.9, 3.2, 8.4),
    t('dark', 9.6, [[34, 0.95], [41, 0.95]]), p('dark', 1.9, [[39, 5.4], [42.5, 5.4], [43.4, 7.4], [41, 10.8], [39, 10.8]]), t('steel', 6.5, [[18, 0.85], [57, 0.85]]), t('steel', 4.7, [[37, 0.3], [55, 0.3]]),
    ...[p('dark', 1.6, [[50, 5.6], [54, 5.6], [53.2, 11], [51.4, 11]]), ...ring('dark', 52.3, 11.4, 0.8), b('dark', 0.35, 52.1, 52.5, 10.6, 12.2)].map((q) => ({ ...q, iron: true })), t('dark', 6.5, [[55.5, 1.1], [56, 1.4], [62, 1.4], [62, 0.7]]), ...slots('steel', 2.95, 57.4, 61.6, 6, 7, 2),
  ] },
  'RC 5.56': { tip: 52, hold: [29, 2.9], sight: [-7.6, 12.9], rear: ring('dark', -7.6, 11.8), holo: [2, 10.3], parts: [ // type M4 court
    p('dark', 3.2, [[-10, 5], [-10, 9.6], [15.6, 9.6], [15.6, 5]]), p('dark', 3, [[-10, 5.2], [-10, 3], [-4, 1], [8.6, 1], [8.6, -2], [15, -2.4], [15.6, 5.2]]),
    ...grip('poly', 3, 4.6, 10), ...trigger('dark', 1.6, 1.2, 6.6), ...mag('grey', 2.4, 11.8, -1.6, 6, 17, 6, 12, 3), b('steel', 3.4, 3.4, 9, 6.2, 8.2), p('dark', 1, [[-1, 6.8], [2.6, 6.6], [2.6, 8.4], [0, 8.4]], 1.7),
    ...rail('dark', -10, 15, 9.8), b('dark', 3.6, 15.6, 41, 4, 9.2), ...rail('dark', 16, 41, 9.8), ...rail('dark', 16, 41, 3.4), ...[-2.1, 2.1].map((x) => rail('dark', 16, 41, 6.4, 0.9).map((q) => ({ ...q, geo: () => q.geo().translate(x, 0, 0) }))).flat(),
    ...post('dark', 38, 10.4, 1.9), ...screws([-8, 4, 3.4], [-1, 2.8, 3.4], [14.4, 4, 3.4]),
    t('dark', 7, [[41, 0.95], [46.6, 0.95], [46.6, 1.35], [52, 1.35], [52, 0.7]]), t('steel', 7, [[46.2, 1.5], [46.9, 1.5]]),
    t('dark', 7.2, [[-26, 1.6], [-10, 1.6]]), p('poly', 3.6, [[-15, 9.4], [-29, 9.4], [-30, 8.6], [-30.6, -3.6], [-28.4, -4], [-25.6, 2.4], [-15.6, 4.4]]), ...slots('grey', 3.8, -26, -18, 5.6, 6.8, 2.6), b('dark', 3.4, -31.4, -30.2, -3.6, 9),
  ] },
  'Star-H': { tip: 58, hold: [27, 2.4], sight: [-6.6, 13.4], rear: ring('dark', -6.6, 12.3), holo: [2, 11.3], parts: [ // type SCAR lourd
    p('tan', 4, [[-10, 5], [-10, 10.6], [35, 10.6], [36, 9], [36, 5]]), p('tan', 3.4, [[-10, 5.2], [-8, 2], [-3.4, 1], [9, 1], [9, -2.6], [17.4, -2.6], [18.4, 5.2]]), p('tan', 3.8, [[18.4, 3.4], [36, 3.4], [36, 5], [18.4, 5]]),
    ...grip('tan', 3, 4.4, 10), ...trigger('tan', 1.6, 1.2, 6.6), ...mag('grey', 3, 13.2, -2, 7.4, 13, 4, 4, 3), ...rail('dark', -9.6, 35, 10.8), ...rail('dark', 19, 36, 2.9, 2.3),
    b('dark', 4.2, 4, 12, 6.6, 8.6), b('dark', 4.1, 14, 34, 7.6, 8), ...screws([-7, 7.6, 4.3], [-1.4, 3, 3.8], [21, 6.4, 4.3], [27, 6.4, 4.3], [33, 6.4, 4.3]), o('steel', 0.5, 2, 15, 9.2, -2.4),
    ...post('dark', 38, 8.4, 4.4), t('dark', 7, [[36, 1.1], [41, 1.1], [41, 0.95], [51, 0.95], [51, 1.45], [58, 1.45], [58, 0.7]]), t('steel', 7, [[53, 1.55], [53.6, 1.55]]), t('steel', 7, [[55, 1.55], [55.6, 1.55]]),
    p('tan', 3.8, [[-10, 9.8], [-15, 11], [-27, 11], [-31, 9], [-32.6, -4.6], [-30, -5], [-24, 2], [-10, 4.6]]), p('grey', 4, [[-16, 11.4], [-25, 11.4], [-25, 9], [-16, 9]]), b('dark', 3.6, -34, -32, -5, 8.4), o('dark', 0.9, 4.2, -12.4, 5.6),
  ] },
  'SR Reaper': { tip: 56, hold: [24, 3.3], sight: [15, 12], rear: notch('steel', 15, 12), holo: [1, 9.7], parts: [ // type AS Val : canon entièrement silencieux
    p('dark', 3.4, [[-9, 1.6], [-9, 8], [-7, 9.6], [16, 9.6], [17, 8], [17, 2.6], [14, 1.6]]), ...slots('steel', 3.5, -5, 14, 8, 9.2, 3.2), p('steel', 0.4, [[-2, 4.8], [8, 6.6], [8, 7.2], [-2, 6]], 1.85), o('steel', 0.45, 3, 8, 7.8, 2.6),
    ...grip('rust', 2.9, 4, 10), ...trigger('dark', 1.4, 1.6, 6.8), ...mag('rust', 2.5, 12, 2.4, 6.2, 16, 8, 14, 3), p('rust', 4.2, [[17, 3], [29, 3.6], [30, 5], [30, 9], [17, 9.6]]), ...slots('dark', 4.4, 18.6, 28.6, 5, 7.6, 2),
    t('dark', 6.6, [[29, 1.7], [31, 1.7], [31, 2.2], [55, 2.2], [56, 1.7], [56, 0.8]], 0, 24), t('steel', 6.6, [[33, 2.32], [34, 2.32]]), t('steel', 6.6, [[52, 2.32], [52.6, 2.32]]), ...post('dark', 50.6, 8.6, 2.8, 1.2), p('dark', 2.2, [[14, 9.6], [21, 9.6], [21, 10.4], [14, 11.6]]),
    ...s('steel', 1.5, 1.3, [[-9, 7.6], [-32, 6.6], [-32.6, -5], [-29.4, -5], [-19, 2.6], [-9, 3.4]]), ...s('steel', 1.5, 1.1, [[-19, 2.8], [-21, 7]]), b('poly', 2.8, -34, -32.4, -5.6, 7.4),
  ] },
  // mitrailleuse
  'LM 249': { tip: 66, hold: [31, 1.6], sight: [-4, 13], rear: [], holo: [2, 11.9], parts: [ // type M249 : caisse à munitions et bipied replié
    p('tan', 4.8, [[-12, 3], [-12, 8.6], [22, 8.6], [22, 2.6], [16, 1.2], [-4, 1]]), p('dark', 4.4, [[-6, 8.4], [14, 8.4], [13, 11.2], [-5, 11.2]]), ...rail('dark', -5, 12, 11.4), p('tan', 5, [[22, 2.6], [40, 3.4], [40, 7.4], [22, 9.4]]), ...slots('dark', 5.2, 24, 38, 6, 7, 2.4),
    ...grip('tan', 3.1, 4.4, 10), ...trigger('dark', 1.6, 1.2, 6.8), p('olive', 9, [[8.6, 1], [19.6, 1], [19.6, -13], [18.4, -14], [9.8, -14], [8.6, -13]]), b('dark', 9.2, 9.6, 18.6, -7, -6.4), b('dark', 6, 9, 19, 0.4, 2.2),
    ...Array.from({ length: 7 }, (_, i) => t('brass', 3.4 + Math.sin(i / 6 * 1.6) * 5, [[10.4, 0.55], [15.6, 0.55], [17.6, 0.25]], -4.2 + i * 0.45, 8)),
    t('steel', 7, [[22, 1.3], [40, 1.3], [40, 1.05], [59, 1.05], [59, 1.5], [66, 1.5], [66, 0.7]]), t('dark', 4.2, [[38, 0.9], [48, 0.9]]), p('dark', 2.2, [[46, 3.2], [49, 3.2], [49, 8.6], [46, 8.6]]), ...post('dark', 55, 7.6, 4),
    ...s('dark', 1.4, 1, [[24, 8.6], [27, 13], [36, 13]]), b('dark', 1.6, 28, 36, 12.4, 14), ...[-2.6, 2.6].map((x) => t('steel', 2.2, [[26, 0.55], [47, 0.55], [47, 0.9], [49, 0.9]], x, 10)), b('dark', 6.4, 46.6, 48.6, 1.8, 4),
    t('dark', 6.6, [[-27, 1.7], [-12, 1.7]]), p('poly', 3.8, [[-17, 8.8], [-31, 9], [-32, -5], [-28.6, -5], [-24, 2.6], [-17, 4]]), b('dark', 4, -33.4, -31.8, -5, 9), ...screws([-9, 5, 5], [0, 4, 5], [6, 5, 5]),
    p('dark', 2.6, [[33, 3.4], [36.4, 3.6], [36, -7.6], [33.2, -7.6]]), b('dark', 3, 32.8, 36.4, -8.4, -7.4), // poignée avant
  ] },
  // fusil de précision
  'DRM-14': { tip: 68, hold: [30, 1.6], sight: [-5, 13], rear: ring('dark', -5, 11.9), holo: [3, 10.3], parts: [ // type M14 court
    p('poly', 4.4, [[-10, 2.6], [-7, 1.2], [18, 0.4], [40, 2.6], [41, 4], [41, 6], [-10, 6]]), p('steel', 3.2, [[-7, 5.8], [-7, 8.2], [-4, 9.4], [17, 9], [17, 5.8]]), b('dark', 3.3, 2, 13, 7, 9.6), o('steel', 0.6, 2.8, 12, 7.8, 2.8),
    p('dark', 4, [[17, 5.8], [40, 5.8], [40, 8], [36, 8.8], [17, 9]]), ...slots('grey', 4.2, 19, 38, 7, 8, 2.4), ...grip('poly', 3.1, 4.6, 10), ...trigger('dark', 1.6, 1, 6.6), ...mag('dark', 2.8, 13.4, 1.6, 7.4, 9.5, 6, 6, 2),
    t('steel', 7, [[40, 0.95], [62, 0.95], [62, 1.4], [68, 1.4], [68, 0.7]]), t('dark', 4.8, [[41, 0.9], [51, 0.9]]), b('dark', 1.8, 48.6, 50.6, 4, 8), ...post('dark', 60, 7.6, 4.8), ...slots('dark', 2.9, 63, 67, 6.5, 7.5, 1.4),
    ...rail('dark', -4, 26, 9.8), t('dark', 5, [[-26, 1.5], [-10, 1.5]]), p('poly', 3.8, [[-14, 7.6], [-31, 7.6], [-32, -5], [-29.4, -5], [-26, 0.8], [-14, 2.4]]), b('poly', 3.9, -28, -17, 7.4, 9), b('dark', 3.6, -33.4, -31.8, -5, 7.4), ...screws([-6, 3.6, 4.7], [8, 3, 4.7], [22, 3, 4.7]),
  ] },
  // fusils à pompe
  'Harris 500': { tip: 66, hold: [35, 1.1], sight: [8, 10.4], rear: notch('dark', 8, 10.4), holo: [0, 9.5], parts: [ // type fusil à pompe de chasse
    p('dark', 3.6, [[-8, 2.6], [-8, 7], [-5, 9.4], [15, 9.4], [15, 1.6], [-4, 1.6]]), b('steel', 3.75, 4, 12.4, 5.2, 8.2), ...screws([-2, 3.4, 3.8], [5, 3, 3.8]), ...trigger('dark', 1, 1.8, 6.6),
    t('steel', 7.4, [[15, 1.35], [66, 1.2], [66, 0.95]]), t('steel', 3.8, [[15, 1.25], [59, 1.25], [59.6, 0.7]]), b('dark', 1.8, 56, 58, 3, 8.2), b('dark', 0.4, 64.2, 65, 8, 10), o('brass', 0.35, 0.7, 64.6, 10.1),
    p('walnut', 4.4, [[26, 1.6], [28, 1], [43, 1.2], [44.6, 2.4], [44.6, 5.4], [43, 6.2], [28, 6.2], [26, 5.4]]), ...slots('dark', 4.45, 29, 42, 2, 5, 1.4), b('steel', 0.4, 14, 27, 3.4, 4.4, 1.3), b('steel', 0.4, 14, 27, 3.4, 4.4, -1.3),
    p('walnut', 3.8, [[-8, 7], [-12, 5.6], [-17, 5], [-36, 3.8], [-37, -8], [-34, -8.4], [-18, -2.8], [-13, -2.4], [-9, 0], [-4, 1.7], [-8, 3]]), b('dark', 3.7, -38.4, -36.6, -8.2, 3.8),
  ] },
  'ORDR-12': { tip: 60, hold: [33, 1.1], sight: [8, 11.2], rear: notch('dark', 8, 11.2), holo: [1, 9.7], parts: [ // type SPAS-12
    p('dark', 4, [[-9, 2], [-9, 8], [-7, 9.6], [18, 9.6], [18, 1.6], [-4, 1.2]]), b('steel', 4.15, 5, 13, 5.4, 8.4), ...grip('poly', 3.1, 4.8, 10), ...trigger('dark', 1.6, 1.2, 6.6), ...screws([-6, 5, 4.2], [0, 3.4, 4.2], [15, 3.6, 4.2]),
    p('poly', 5, [[22, 0.6], [44, 1.6], [46, 3.4], [46, 6], [22, 6.6]]), ...slots('dark', 5.2, 25, 44, 2, 5.4, 1.7), p('dark', 3.6, [[18, 6.6], [44, 6.6], [44, 9.4], [18, 9.6]]), ...slots('steel', 3.75, 20, 43, 7.6, 8.8, 2.4),
    t('steel', 7.4, [[44, 1.3], [57, 1.3], [57, 1.6], [60, 1.6], [60, 1]]), t('steel', 3.8, [[44, 1.3], [55, 1.3], [55.6, 0.8]]), b('dark', 2, 52, 54, 3, 8.4), ...post('dark', 56, 8.6, 2, 1),
    ...s('dark', 2.4, 1.8, [[-9, 7.4], [-30, 9], [-32, 7.6], [-32.4, -4]]), ...slots('steel', 2.6, -27, -12, 7.8, 8.6, 3), ...s('dark', 2.4, 1.2, [[-14, 7], [-28, 5.6], [-31, 1]]), b('poly', 3.4, -34, -32, -5, 8.6),
  ] },
  'TAG-12k': { tip: 58, hold: [28, 2.3], sight: [-5, 13.4], rear: ring('dark', -5, 12.3), holo: [2, 11.1], parts: [ // type Saïga
    p('dark', 3.6, [[-9, 1.4], [-9, 7.4], [18, 7.4], [18, 2.4], [15, 1.4]]), p('dark', 3.5, [[-8.6, 7.2], [-8.6, 9], [-7, 10.2], [15, 10.2], [16, 9], [16, 7.2]]), p('steel', 0.4, [[-3, 4.6], [9, 6.6], [9, 7.2], [-3, 5.8]], 1.95), o('steel', 0.5, 3, 8, 8.4, 2.6),
    ...grip('poly', 3.1, 4.4, 10), ...trigger('dark', 1.4, 1.6, 6.8), ...mag('rust', 3.4, 12.8, 2.4, 7.6, 17, 10, 14, 3), b('dark', 4, 18, 42, 3.4, 10), ...slots('steel', 4.15, 20, 41, 6, 7.4, 2.8), ...rail('dark', -7, 42, 10.6), ...rail('dark', 19, 42, 2.8, 2.4),
    t('steel', 6.6, [[42, 1.35], [51, 1.35], [51, 1.8], [58, 1.8], [58, 1]]), ...slots('dark', 3.75, 52.4, 57.6, 6, 7.2, 1.7), p('dark', 2, [[43, 5.4], [46, 5.4], [46, 10], [43, 10]]), ...post('dark', 40, 11.2, 1.6),
    ...s('dark', 2.2, 1.7, [[-9, 7], [-28, 6.4], [-31, 3]]), ...s('dark', 2.2, 1.3, [[-9, 3], [-16, 1.4], [-20, 6]]), p('poly', 3.4, [[-29.6, 8], [-32.6, 8], [-33.4, -5.4], [-30.6, -5.4], [-29.8, 0]]), ...screws([-6.5, 3.6, 3.9], [2, 3.4, 3.9], [21, 4.6, 4.2], [39, 4.6, 4.2]),
  ] },
  // armes de poing
  'DP-9': { tip: 16, hold: [1, -4.5], parts: [ // type pistolet de service
    p('dark', 2.9, [[-4.6, 3.6], [-4.6, 7], [-4, 7.5], [15, 7.5], [15.6, 6.8], [15.6, 3.6]]), ...slots('steel', 3, -3.8, 0.6, 4.2, 7, 0.75), b('steel', 2.95, 4.4, 8.4, 5.6, 7.2),
    p('poly', 2.7, [[-5.4, 3.6], [15.2, 3.6], [15.2, 2], [8, 1.6], [-3.4, 0.6], [-5.4, 2.6]]), p('poly', 3.1, [[1.8, 2], [1.2, -1.6], [-0.8, -9.4], [-6.4, -9], [-4.8, -2], [-4.4, 2]]), ...slots('grey', 3.2, -4.6, -0.4, -7.6, -1.6, 0.9, 1.6), b('dark', 3.2, -6.6, -0.6, -10.2, -9.2),
    ...trigger('poly', 1.4, 1.8, 5.8), t('steel', 5.7, [[15, 0.85], [16, 0.85], [16, 0.55]]), b('dark', 0.5, 13.8, 14.8, 7.4, 8.2), b('dark', 1.8, -4, -3, 7.4, 8.2), ...rail('poly', 9.6, 15, 1.4, 1.8), p('steel', 1, [[-4.6, 4.4], [-6, 6.4], [-5.2, 7], [-4.2, 6]]),
  ] },
  'LBR44': { tip: 24, hold: [1, -4.5], parts: [ // type revolver à canon long
    p('nickel', 2.4, [[-4, 1.4], [-4.6, 6.4], [-3, 8], [8.4, 8], [8.4, 0.8], [1, 0.6]]), t('nickel', 4.6, [[-1, 2.05], [-0.4, 2.2], [5.6, 2.2], [6.2, 2]], 0, 24), ...Array.from({ length: 6 }, (_, i) => { const a = (i * Math.PI) / 3; return { m: 'dark', geo: () => new THREE.CapsuleGeometry(0.42, 3.4, 4, 8).rotateX(Math.PI / 2).translate(Math.cos(a) * 2.1, 4.6 + Math.sin(a) * 2.1, -3.8) }; }),
    p('nickel', 1.9, [[8.2, 7.8], [22.4, 7.8], [22.4, 2.6], [21, 2.2], [8.2, 2.2]]), t('nickel', 6, [[8, 1.15], [24, 1.15], [24, 0.6]]), p('nickel', 1, [[8.2, 7.6], [23.4, 7.6], [23.4, 9], [8.2, 9]], 0, [[[10, 8], [13, 8], [13, 8.6], [10, 8.6]], [[14.4, 8], [17.4, 8], [17.4, 8.6], [14.4, 8.6]], [[18.8, 8], [21.4, 8], [21.4, 8.6], [18.8, 8.6]]]),
    t('nickel', 3.2, [[9, 0.5], [20, 0.5]]), p('glass', 0.4, [[20.6, 8.8], [23.2, 8.8], [22.8, 10.2]]), b('dark', 1.5, -2.6, -0.6, 7.8, 9), p('steel', 0.8, [[-3.6, 5.4], [-6.6, 8.6], [-5.4, 9.2], [-2.8, 7.2]]), ...trigger('steel', 1, 1.2, 6),
    p('walnut', 3, [[1, 1], [0.2, -2.4], [-2, -6], [-3.2, -10.4], [-9, -9.6], [-8.4, -5], [-5.2, -0.6], [-4, 2]]), o('brass', 0.5, 3.2, -4.4, -5),
  ] },
  'Vulture 50': { tip: 23, hold: [1, -4.5], parts: [ // type gros pistolet chromé
    p('chrome', 3.2, [[-5.6, 4], [-5.6, 8.2], [7, 8.2], [8, 7.2], [22.4, 7.2], [23, 6.4], [23, 4.6], [22, 4]]), p('chrome', 2.2, [[6.6, 6.8], [22.6, 6.8], [22.6, 8.4], [7.2, 8.4]]), ...slots('dark', 3.3, -5, 0.8, 4.8, 7.8, 0.85), ...slots('dark', 2.3, 18, 22.4, 7.4, 8.1, 1), b('dark', 3.3, 2.4, 6.6, 6.4, 8),
    p('nickel', 3, [[-6.4, 4.2], [21.6, 4.2], [21.6, 2.2], [9, 1.8], [-3.6, 0.8], [-7.4, 2.8]]), p('poly', 3.6, [[2, 2], [1.4, -2], [-0.6, -10.4], [-7, -10], [-5.4, -3], [-4.8, 2.4]]), ...slots('grey', 3.7, -5.2, -0.4, -8.6, -1.4, 0.9, 1.6), b('chrome', 3.6, -7.4, -0.4, -11.4, -10.2),
    ...trigger('steel', 1.6, 1.8, 6.4), t('dark', 6, [[22.8, 0.95], [23.1, 0.95]]), b('dark', 0.5, 20.6, 22, 8.2, 9.4), b('dark', 2, -5, -3.6, 8, 9.2), p('steel', 1, [[-5.6, 5], [-8, 7], [-7, 7.8], [-5.2, 6.8]]), ...rail('steel', 11, 21, 1.9, 2),
  ] },
};

// Flash au bout du canon : une étoile vue de face et deux flammes en croix, vues de côté.
function flare() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'); x.translate(64, 64);
  for (let i = 0; i < 7; i++) {
    x.rotate((Math.PI * 2) / 7); const l = i % 2 ? 60 : 44, g = x.createLinearGradient(0, 0, l, 0);
    g.addColorStop(0, '#fff6d0'); g.addColorStop(0.45, '#ffb43c'); g.addColorStop(1, 'rgba(255,110,20,0)'); x.fillStyle = g;
    x.beginPath(); x.moveTo(0, -11); x.lineTo(l, 0); x.lineTo(0, 11); x.fill();
  }
  const g = x.createRadialGradient(0, 0, 0, 0, 0, 30); g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, 'rgba(255,214,120,.9)'); g.addColorStop(1, 'rgba(255,150,40,0)');
  x.fillStyle = g; x.fillRect(-32, -32, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
}
// hauteur du canon, en cm
const BORE = { 'JP-7': 6.6, CB45: 6.4, PDW90: 5, 'AP Scalar': 5.4, 'MC-10': 6, 'KL-545': 6.5, 'RC 5.56': 7, 'Star-H': 7, 'SR Reaper': 6.6, 'LM 249': 7, 'DRM-14': 7, 'Harris 500': 7.4, 'ORDR-12': 7.4, 'TAG-12k': 6.6, 'DP-9': 5.7, LBR44: 6, 'Vulture 50': 6 };
const flareMat = flare(), star = new THREE.PlaneGeometry(0.26, 0.26), flame = new THREE.PlaneGeometry(0.34, 0.13).rotateY(Math.PI / 2).translate(0, 0, -0.12);

// Une arme prête à poser dans la main : les pièces de même matière sont soudées pour que le jeu reste fluide.
export const noHit = () => {};
export const hasHolo = (w) => w.mk > 1 && w.kind !== 'Pistol';
const cache = {};
export function makeGun(w) {
  const spec = GUNS[w.base], red = hasHolo(w), g = new THREE.Group();
  cache[w.base + red] ??= Object.entries(Object.groupBy([...spec.parts.filter((q) => !(red && q.iron)), ...(red ? holo(...spec.holo) : spec.rear ?? [])], (q) => q.m)).map(([m, list]) => {
    const geo = mergeGeometries(list.map((q) => { const g = q.geo(); return g.index ? g.toNonIndexed() : g; }));
    if (GUN_MAT[m].map) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 100, uv.getY(i) / 100); }
    return [geo.scale(0.01, 0.01, 0.01), m];
  });
  const add = (parent, geo, m) => { const mesh = new THREE.Mesh(geo, m); mesh.raycast = noHit; parent.add(mesh); return mesh; };
  for (const [geo, m] of cache[w.base + red]) add(g, geo, GUN_MAT[m]).castShadow = m !== 'lens' && m !== 'dot';
  const flash = new THREE.Group(); flash.visible = false; flash.position.set(0, BORE[w.base] / 100, -spec.tip / 100 - 0.01); g.add(flash);
  add(flash, star, flareMat); add(flash, flame, flareMat); add(flash, flame, flareMat).rotation.z = Math.PI / 2;
  const [f, y] = red ? [spec.holo[0] + 1.8 - 17, spec.holo[1] + HOLO] : spec.sight ? [spec.sight[0] - 15, spec.sight[1]] : [0, 0];
  return Object.assign(g, { userData: { hold: new THREE.Vector3(0, spec.hold[1] / 100, -spec.hold[0] / 100), eye: new THREE.Vector3(0, y / 100, -f / 100), flash } });
}
// Le flash suit le recul de l'arme : visible environ 50 ms après chaque tir.
export function flashGun(gun, kick, size = 1) {
  const { flash } = gun.userData; flash.visible = kick > 0.35;
  if (flash.visible) { flash.rotation.z = Math.random() * 7; flash.scale.setScalar(size * (0.75 + Math.random() * 0.5)); }
}
