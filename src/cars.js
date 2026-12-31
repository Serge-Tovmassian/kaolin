// Voitures dessinées pour KAOLIN : carrosserie sculptée d'un bloc à partir de deux silhouettes (traffic.js), puis peinte avec un dessin en canvas.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noHit } from './guns.js';
import { blend, brick, carve, mix, ramp, rod, sculpt, slab, smin } from './people.js';
import { CARS, topAt } from './traffic.js';

export const PAINTS = { comet: ['#f0a010', '#d8dade', '#3fae5a'], brute: ['#b3202a', '#2456b8', '#e8761c'], regent: ['#2b3340', '#c9ccd1', '#6d1f2b'], ridge: ['#7a2026', '#e9e7e0', '#1f4a63'], hauler: ['#ecebe6', '#3a6ea5', '#c8b48a'], pip: ['#59b7c9', '#e8c53a', '#d9594c'], arrow: ['#c3202a', '#e6e7ea', '#2f5fa8'], crest: ['#7d8188', '#20242b', '#a5472f'], patrol: ['#15171c'], sentry: ['#15171c'], warden: ['#22252b'] };
export const CAR_KINDS = Object.keys(PAINTS);

// Tout ce qui n'est pas la carrosserie : une seule matière, la couleur est portée par la forme.
const PARTS = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25 });
const GLASS = new THREE.MeshStandardMaterial({ color: '#0f1a22', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.3, depthWrite: false });
const GLOW = { red: new THREE.MeshBasicMaterial({ color: '#ff2b2b' }), blue: new THREE.MeshBasicMaterial({ color: '#2f6bff' }) };
let sky = null;
export const shineCars = (envMap) => { sky = envMap; for (const m of [PARTS, GLASS]) { m.envMap = envMap; m.envMapIntensity = m === GLASS ? 1.4 : 0.8; } };

const DARK = '#17181b', RUBBER = '#1c1c1e', METAL = '#b9bdc4', SEAT = '#2a2724';
const tint = (color, ...list) => {
  const c = new THREE.Color(color);
  return list.map((geo) => {
    geo.deleteAttribute('uv'); if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);
    return geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: geo.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
  });
};
const tilt = (geo, y, z, a) => geo.translate(0, -y, -z).rotateX(a).translate(0, y, z);

// ---------- Forme ----------
const smax = (a, b, k) => -smin(-a, -b, k);
const outline = (line) => (z, y) => { // distance signée à une silhouette fermée
  let d = Infinity, inside = false;
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
    const [ax, ay] = line[i], [bx, by] = line[j], ex = bx - ax, ey = by - ay, wx = z - ax, wy = y - ay, t = Math.min(1, Math.max(0, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
    d = Math.min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2);
    if (ay > y !== by > y && z < ex * (y - ay) / ey + ax) inside = !inside;
  }
  return Math.sqrt(d) * (inside ? -1 : 1);
};

// Le sculpteur avance en x : pour un même (a, b), on garde la dernière réponse.
const once = (fn) => { let a, b, v; return (p, q) => (p === a && q === b ? v : (v = fn(a = p, b = q))); };
// Ce qui change la carrure vue de face : resserrement aux deux bouts, ailes gonflées, arrondi des arêtes, vitres penchées, cabine en retrait.
const BUILD = {
  comet: { flare: 0.06, lean: 0.62, inset: 0.2, ends: 0.12 }, brute: { flare: 0.06, lean: 0.42, inset: 0.17, ends: 0.1 }, crest: { flare: 0.05, lean: 0.36 }, sentry: { flare: 0.045 },
  ridge: { ends: 0.07, flare: 0.05, edge: 0.09, lean: 0.24, inset: 0.15 }, hauler: { ends: 0.07, edge: 0.09, lean: 0.17, inset: 0.05 }, warden: { ends: 0.11, edge: 0.11, lean: 0.24, inset: 0.11 },
};
BUILD.patrol = BUILD.brute;
function shape(kind) {
  const c = CARS[kind], half = c.w / 2, low = once(outline(c.body)), top = once(outline(c.cab)), roof = Math.max(...c.cab.map((q) => q[1])), mid = c.belt * 0.62, L = c.len / 2, van = c.solidBack, { ends = 0.15, flare = 0.035, edge = 0.14, lean = 0.32, inset = 0.13 } = BUILD[kind] ?? {};
  const wide = once((y, z) => { // demi-largeur : plus étroite aux deux bouts et en bas, ailes gonflées autour des roues
    const e = Math.max(0, Math.abs(z) - L * 0.55) / (L * 0.45), v = y - mid, near = Math.min(...c.axles.map((a) => Math.hypot(z - a, y - c.wheel)));
    return half - flare - ends * e ** 2.4 - (v < 0 ? 0.1 * (v / mid) ** 2 : 0.05 * (v / (c.belt - mid)) ** 2) + flare * (1 - ramp(c.wheel + 0.08, c.wheel + 0.24, near));
  });
  const body = (x, y, z) => smax(low(z, y) - 0.05, Math.abs(x) - wide(y, z), edge);
  const hip = half - inset;
  const cabWide = (y) => hip - lean * Math.max(0, y - c.belt) - 0.03 * Math.max(0, (y - c.belt) / (roof - c.belt)) ** 3;
  const cab = (x, y, z) => smax(top(z, y) - 0.03, Math.abs(x) - cabWide(y), 0.11);
  const hollow = blend(0.05, (x, y, z) => cab(x, y, z) + 0.055, brick(0, (c.belt + c.seat - 0.12) / 2, (c.doors[0] + c.doors[1]) / 2 + 0.12, c.w - 0.3, c.belt - c.seat + 0.12, c.doors[1] - c.doors[0] + 0.5, 0.06));
  const arches = (x, y, z) => Math.max(half - 0.34 - Math.abs(x), Math.min(...c.axles.map((a) => Math.hypot(z - a, y - c.wheel))) - c.wheel - 0.045);
  // Vitres : là où cette fonction est négative, la tôle est ouverte.
  const sideWin = once((y, z) => Math.max(top(z, y) + 0.065, c.belt + 0.035 - y, z - c.glassEnd, ...c.pillars.map((p) => 0.035 - Math.abs(z - p))));
  const crown = c.cab.filter((q) => q[1] > roof - 0.09).map((q) => q[0]), z1 = Math.min(...crown), z2 = Math.max(...crown);
  const panes = (x, y, z) => { // pare-brise et lunette : prennent toute la largeur entre les montants
    const a = Math.abs(x), wide = a - cabWide(y) + 0.085, high = Math.max(y - roof + 0.055, Math.min(topAt(c.body, z), c.belt) + 0.085 - y);
    return Math.max(wide, high, top(z, y) - 0.07, van || kind === 'comet' ? z - z1 - 0.05 : Math.min(z - z1 - 0.05, z2 - 0.02 - z));
  };
  const open = (x, y, z) => Math.min(panes(x, y, z), Math.max(sideWin(y, z), 0.3 - Math.abs(x)));
  const solid = blend(0.05, body, cab), cuts = [hollow, arches, open];
  if (c.bed) { const [a, b, floor] = c.bed; cuts.push(brick(0, floor + 0.5, (a + b) / 2, c.w - 0.38, 1, b - a, 0.05)); } // benne ouverte du pick-up
  return { c, cab, cuts, open, roof, z1, z2, f: carve(0.02, solid, ...cuts) };
}

// ---------- Peinture ----------
// Faces et arrières, en mètres. lamp : [forme, hauteur, largeur, épaisseur] ; grille et low (prise d'air du bas) : [demi-largeur, bas, hauteur] ; tail : [forme, hauteur, largeur, épaisseur].
const FACES = {
  comet: { low: [0.5, 0.22, 0.1], tail: ['slim', 0.74, 0.5, 0.07] },
  brute: { lamp: ['round', 0.7], grille: [0.9, 0.6, 0.2], low: [0.74, 0.34, 0.13], tail: ['squares', 0.76] },
  regent: { lamp: ['slim', 0.68, 0.38, 0.1], grille: [0.46, 0.52, 0.24], low: [0.72, 0.32, 0.13], tail: ['slim', 0.86, 0.52, 0.1], chrome: true },
  arrow: { lamp: ['slim', 0.65, 0.42, 0.11], grille: [0.6, 0.61, 0.09], low: [0.64, 0.31, 0.2], tail: ['slim', 0.8, 0.42, 0.13] },
  crest: { lamp: ['slim', 0.86, 0.36, 0.09], grille: [0.5, 0.74, 0.21], low: [0.7, 0.42, 0.24], tail: ['slim', 0.99, 0.56, 0.08], chrome: true },
  ridge: { lamp: ['block', 0.84, 0.2, 0.38], grille: [0.74, 0.84, 0.38], tail: ['block', 1.02, 0.15, 0.38], chrome: true },
  hauler: { lamp: ['block', 0.76, 0.26, 0.28], grille: [0.66, 0.74, 0.32], tail: ['block', 1.42, 0.13, 0.5], chrome: true },
  pip: { lamp: ['slim', 0.57, 0.36, 0.13], grille: [0.36, 0.6, 0.05], low: [0.56, 0.3, 0.14], tail: ['block', 0.66, 0.16, 0.26] },
  sentry: { lamp: ['slim', 0.7, 0.36, 0.1], grille: [0.54, 0.62, 0.16], low: [0.7, 0.32, 0.18], tail: ['slim', 0.84, 0.86, 0.1] },
  warden: { lamp: ['slim', 0.86, 0.36, 0.13], grille: [0.56, 0.72, 0.26], low: [0.66, 0.48, 0.14], tail: ['block', 0.84, 0.26, 0.24] },
};
FACES.patrol = FACES.brute;

const PX = 200, CW = 1280, CH = 1330, SIDE = 450; // un seul dessin : vue de côté, vue de dessus, puis avant et arrière
function paint(kind, color) {
  const canvas = Object.assign(document.createElement('canvas'), { width: CW, height: CH }), g = canvas.getContext('2d'), c = CARS[kind], half = c.w / 2, { lamp, grille, low, tail, chrome } = FACES[kind];
  const zx = (z) => (z + CW / PX / 2) * PX, sy = (y) => SIDE - y * PX, ty = (x) => SIDE + 210 + x * PX, fx = (x) => 210 + x * PX, bx = (x) => 640 + x * PX, ey = (y) => CH - 5 - y * PX;
  const path = (pts, close = true) => { g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); if (close) g.closePath(); };
  const line = (pts, w = 2.4, s = 'rgba(0,0,0,.72)') => { path(pts, false); g.lineWidth = w; g.strokeStyle = s; g.stroke(); };
  const fill = (pts, s) => { path(pts); g.fillStyle = s; g.fill(); };
  const box = (x, y, w, h, r, s) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = s; g.fill(); };
  const BLACK = '#0c0d0f', RED = '#c3161c', LIGHT = '#f6f8ff', WHITE = '#f1f1ee';
  g.fillStyle = color; g.fillRect(0, 0, CW, CH); g.lineJoin = 'round'; g.lineCap = 'round';
  // Côté
  const front = Math.min(...c.body.map((q) => q[0])), back = Math.max(...c.body.map((q) => q[0])), sill = Math.min(...c.body.map((q) => q[1])), [d0, ...rest] = c.doors, last = rest.at(-1), rocker = sill + 0.1;
  if (c.police) fill([[zx(d0), sy(0.2)], [zx(d0), sy(c.belt + 0.04)], [zx(last), sy(c.belt + 0.04)], [zx(last), sy(0.2)]], WHITE);
  g.fillStyle = DARK; g.fillRect(0, sy(rocker), CW, 110);
  g.save(); path(c.cab.map(([z, y]) => [zx(z), sy(y)])); g.clip(); g.beginPath(); g.rect(0, 0, zx(c.glassEnd + 0.05), sy(c.belt + 0.005)); g.clip();
  g.fillStyle = '#0d0e10'; g.fillRect(0, 0, CW, SIDE); path(c.cab.map(([z, y]) => [zx(z), sy(y)])); g.strokeStyle = color; g.lineWidth = 2 * 0.035 * PX; g.stroke(); g.restore();
  for (const [dy, w, s] of [[0, 5, 'rgba(0,0,0,.16)'], [0.022, 3, 'rgba(255,255,255,.3)']]) line([[zx(front + 0.25), sy(c.belt * 0.7 + dy)], [zx(d0), sy(c.belt * 0.74 + dy)], [zx(back - 0.3), sy(c.belt * 0.8 + dy)]], w, s);
  c.doors.forEach((z, i) => {
    const nearWheel = z > c.axles[1] - c.wheel - 0.2, k = i ? 0 : -0.05;
    line([[zx(z), sy(c.belt + 0.03)], [zx(z + k), sy(c.belt * 0.62)], [zx(z + k + (nearWheel ? -0.16 : 0)), sy(rocker + 0.04)]]);
    if (i) box(zx(z - 0.24), sy(c.belt - 0.07), 34, 7, 3, 'rgba(0,0,0,.6)');
  });
  line([[zx(d0 - 0.05), sy(rocker + 0.04)], [zx(last), sy(rocker + 0.04)]]);
  if (kind === 'comet') fill([[zx(0.42), sy(0.6)], [zx(0.92), sy(0.8)], [zx(1.06), sy(0.78)], [zx(0.98), sy(0.46)]], DARK);
  if (c.bed) { line([[zx(0.98), sy(c.belt)], [zx(0.98), sy(rocker + 0.04)]]); line([[zx(1.02), sy(1.4)], [zx(back - 0.08), sy(1.41)]], 3, 'rgba(0,0,0,.4)'); }
  if (c.solidBack) line([[zx(last), sy(1.3)], [zx(back - 0.1), sy(1.3)]], 4, 'rgba(0,0,0,.4)');
  if (c.police) { g.fillStyle = '#1d3f9a'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 17 : 38; g.lineTo(zx((d0 + last) / 2) + Math.cos(a) * r, sy(c.belt * 0.66) + Math.sin(a) * r); } g.fill(); }
  // Dessus
  const hood = c.cab[0][0] - 0.03, nose = front + 0.22, h2 = half - 0.3, roof = Math.max(...c.cab.map((q) => q[1])), crown = c.cab.filter((q) => q[1] > roof - 0.09).map((q) => q[0]);
  for (const s of [-1, 1]) line([[zx(nose), ty(s * (h2 - 0.1))], [zx(nose + 0.4), ty(s * h2)], [zx(hood), ty(s * h2)]]), line([[zx(nose + 0.15), ty(s * 0.36)], [zx(hood - 0.1), ty(s * 0.44)]], 5, 'rgba(0,0,0,.14)');
  line([[zx(nose), ty(-h2 + 0.1)], [zx(nose - 0.03), ty(0)], [zx(nose), ty(h2 - 0.1)]]);
  const lid = { regent: '#0e1013', crest: '#0e1013', patrol: WHITE, sentry: WHITE }[kind]; if (lid) box(zx(crown[0] - 0.05), ty(-half), (crown.at(-1) - crown[0] + 0.1) * PX, c.w * PX, 6, lid); // toit vitré, ou blanc pour la police
  if (kind === 'comet') {
    for (const s of [-1, 1]) fill([[zx(-2.3), ty(s * 0.48)], [zx(-1.95), ty(s * 0.62)], [zx(-1.82), ty(s * 0.84)], [zx(-2.16), ty(s * 0.8)]], '#101114'), line([[zx(-2.22), ty(s * 0.55)], [zx(-2.06), ty(s * 0.7)], [zx(-1.9), ty(s * 0.8)]], 9, LIGHT), line([[zx(-2.06), ty(s * 0.7)], [zx(-2.13), ty(s * 0.77)]], 8, LIGHT);
    fill([[zx(0.86), ty(-0.5)], [zx(2.05), ty(-0.36)], [zx(2.05), ty(0.36)], [zx(0.86), ty(0.5)]], BLACK); for (let i = 0; i < 5; i++) line([[zx(1.05 + i * 0.2), ty(-0.4)], [zx(1.05 + i * 0.2), ty(0.4)]], 9, '#2a2c31');
  }
  if (['brute', 'patrol', 'regent', 'sentry'].includes(kind)) line([[zx(2.08), ty(-half + 0.25)], [zx(2.08), ty(half - 0.25)]]);
  // Avant et arrière
  const foot = rocker + 0.02, a = half - 0.1, slot = ([w, y, h], at = fx) => box(at(-w), ey(y + h), w * 2 * PX, h * PX, 8, BLACK);
  g.fillStyle = DARK; g.fillRect(0, ey(foot), CW, 120);
  if (low) slot(low);
  if (['regent', 'arrow', 'crest', 'comet', 'sentry'].includes(kind)) for (const s of [-1, 1]) fill([[fx(s * a), ey(low[1] + 0.24)], [fx(s * (a - 0.2)), ey(low[1] + 0.18)], [fx(s * (a - 0.28)), ey(low[1])], [fx(s * a), ey(low[1])]], BLACK); // écopes des coins
  if (grille) {
    const [w, y, h] = grille, n = Math.max(2, Math.round(h / 0.055)); slot(grille);
    for (let i = 1; i < n; i++) line([[fx(-w + 0.03), ey(y + h * i / n)], [fx(w - 0.03), ey(y + h * i / n)]], 2, '#4b4f57');
    if (chrome) { g.strokeStyle = METAL; g.lineWidth = 6; g.beginPath(); g.roundRect(fx(-w), ey(y + h), w * 2 * PX, h * PX, 10); g.stroke(); }
    if (kind === 'hauler') line([[fx(-a), ey(y + h / 2)], [fx(a), ey(y + h / 2)]], 10, METAL);
    if (kind === 'regent' || kind === 'crest') line([[fx(0), ey(y)], [fx(0), ey(y + h)]], 6, METAL);
  }
  // Un feu : slim (effilé, plus haut dehors), block (carré), round (deux ronds), squares (trois carrés sur bandeau noir).
  const light = (at, s, [type, y, w, h], tone) => {
    const poly = (m) => [[at(s * (a - m)), ey(y + h - m)], [at(s * (a - w + m)), ey(y + h * 0.6 - m)], [at(s * (a - w + m * 1.5)), ey(y + h * 0.05 + m)], [at(s * (a - m)), ey(y + m)]];
    if (type === 'slim') fill(poly(0), '#101114'), fill(poly(0.018), tone);
    if (type === 'block') box(Math.min(at(s * a), at(s * (a - w))), ey(y + h), w * PX, h * PX, 7, '#101114'), box(Math.min(at(s * (a - 0.02)), at(s * (a - w + 0.02))), ey(y + h - 0.02), (w - 0.04) * PX, (h - 0.04) * PX, 5, tone);
    if (type === 'round') for (const d of [0.15, 0.36]) { g.fillStyle = METAL; g.beginPath(); g.arc(at(s * (a - d)), ey(y), 0.085 * PX, 0, 7); g.fill(); g.fillStyle = tone; g.beginPath(); g.arc(at(s * (a - d)), ey(y), 0.066 * PX, 0, 7); g.fill(); }
    if (type === 'squares') for (const d of [0.12, 0.31, 0.5]) box(at(s * (a - d)) - 16, ey(y + 0.18), 32, 26, 6, tone);
  };
  if (tail[0] === 'squares') box(bx(-a), ey(0.98), a * 2 * PX, 0.26 * PX, 8, BLACK);
  if (kind === 'comet') box(bx(-a), ey(0.86), a * 2 * PX, 0.24 * PX, 6, BLACK), box(bx(-0.62), ey(0.5), 1.24 * PX, 0.4 * PX, 6, BLACK);
  if (kind === 'brute' || kind === 'patrol') box(bx(-half), ey(0.5), c.w * PX, 0.4 * PX, 0, DARK);
  if (c.solidBack) { for (const s of [-1, 1]) box(bx(s > 0 ? 0.05 : -0.77), ey(1.98), 0.72 * PX, 0.54 * PX, 10, '#0d0e10'); line([[bx(0), ey(2.08)], [bx(0), ey(foot + 0.05)]]); }
  for (const s of [-1, 1]) {
    if (lamp) light(fx, s, lamp, LIGHT);
    if (kind === 'hauler') box(Math.min(fx(s * a), fx(s * (a - 0.26))), ey(0.76), 0.26 * PX, 14, 3, '#e8871c');
    if (kind === 'ridge') { box(fx(s * (a - 0.1)) - 13, ey(1.1), 26, 32, 4, '#101114'); }
    light(bx, s, tail, RED);
    if (!['hauler', 'ridge', 'warden'].includes(kind)) for (const d of kind === 'regent' || kind === 'crest' ? [0.3, 0.44] : [0.36]) box(bx(s * (half - d)) - 14, ey(kind === 'comet' ? 0.58 : foot + 0.07), 28, 15, 6, METAL);
    // Feux qui débordent sur les côtés
    if (lamp && lamp[0] !== 'round') { const [, y, , h] = lamp; fill([[zx(front - 0.1), sy(y + h)], [zx(front + 0.3), sy(y + h - 0.01)], [zx(front + 0.16), sy(y + 0.02)], [zx(front - 0.1), sy(y)]], '#dfe4ec'); }
    if (tail[0] !== 'squares' && kind !== 'comet') { const [, y, , h] = tail, k = tail[0] === 'block' ? 0.12 : 0.26; fill([[zx(back + 0.1), sy(y + h)], [zx(back - k), sy(y + h)], [zx(back - k * 0.7), sy(y)], [zx(back + 0.1), sy(y)]], RED); }
  }
  const plate = { hauler: 1.06, ridge: 1.02, brute: 0.6, patrol: 0.6, comet: 0.34 }[kind] ?? tail[1] - 0.16; box(bx(-0.2), ey(plate + 0.12), 0.4 * PX, 0.13 * PX, 3, '#e9e9e4');
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return wrapPaint(new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0, envMap: sky, envMapIntensity: 0.22 }), map, c.belt * 0.55);
}

// Chaque pixel prend la vue (côté, dessus, avant, arrière) qui le regarde le plus en face. shade < 0 : intérieur, passages de roue.
const VIEW = `vec3 q = abs(vN); vec2 px = q.y > q.x && q.y > q.z * 0.9 && vP.y > LOW ? vec2(vP.z * PX + CW * 0.5, SIDE + 210.0 + vP.x * PX) : q.x > q.z * 0.8 ? vec2(vP.z * PX + CW * 0.5, SIDE - vP.y * PX) : vec2((vN.z < 0.0 ? 210.0 : 640.0) + vP.x * PX, CH - 5.0 - vP.y * PX);
  float d = max(length(dFdx(vP)), length(dFdy(vP))) * PX; vec2 size = vec2(CW, CH);
  diffuseColor.rgb *= vShade < 0.0 || vN.y < -0.75 ? vec3(0.007) : textureGrad(coat, vec2(px.x, CH - px.y) / size, vec2(d, 0.0) / size, vec2(0.0, d) / size).rgb;`;
function wrapPaint(m, coat, low) {
  m.defines = { ...m.defines, PX: PX.toFixed(1), CW: CW.toFixed(1), CH: CH.toFixed(1), SIDE: SIDE.toFixed(1), LOW: low.toFixed(2) };
  m.onBeforeCompile = (s) => {
    s.uniforms.coat = { value: coat };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float shade; varying float vShade; varying vec3 vP, vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvShade = shade; vP = position; vN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D coat; varying float vShade; varying vec3 vP, vN;').replace('#include <map_fragment>', VIEW);
  };
  return m;
}

// ---------- Pièces ----------
function wheelGeo(r, sport) {
  const w = 0.23, parts = [], ring = (pts) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 28).rotateZ(-Math.PI / 2);
  parts.push(...tint(RUBBER, ring([[r * 0.68, -w / 2], [r * 0.93, -w / 2], [r, -w / 2 + 0.03], [r, w / 2 - 0.03], [r * 0.93, w / 2], [r * 0.68, w / 2]])));
  parts.push(...tint(sport ? '#3b3e44' : METAL, ring([[r * 0.6, 0.02], [r * 0.7, w / 2 - 0.01], [r * 0.73, w / 2 + 0.004]]), new THREE.CylinderGeometry(r * 0.17, r * 0.17, 0.05, 14).rotateZ(Math.PI / 2).translate(w / 2 - 0.035, 0, 0)));
  parts.push(...tint('#0e0f11', new THREE.CylinderGeometry(r * 0.66, r * 0.66, 0.02, 24).rotateZ(Math.PI / 2)));
  const n = sport ? 10 : 5; for (let i = 0; i < n; i++) parts.push(...tint(sport ? '#4a4d54' : METAL, new THREE.BoxGeometry(0.035, r * 0.6, r * (sport ? 0.09 : 0.24)).translate(w / 2 - 0.035, r * 0.4, 0).rotateX(i * 2 * Math.PI / n)));
  return mergeGeometries(parts);
}

function fittings(kind, s) {
  const { c } = s, half = c.w / 2, seatX = half * 0.38, dash = c.doors[0] + 0.12, list = [], add = (color, ...geo) => list.push(...tint(color, ...geo)), front = Math.min(...c.body.map((q) => q[0])), back = Math.max(...c.body.map((q) => q[0]));
  for (const x of [-seatX, seatX]) add(SEAT, slab(0.46, 0.12, 0.48, 0.05, x, Math.max(c.seat - 0.12, c.wheel - 0.02), c.seatZ), tilt(slab(0.44, 0.6, 0.12, 0.05, x, c.seat + 0.22, c.seatZ + 0.25), c.seat, c.seatZ + 0.25, 0.2), slab(0.22, 0.14, 0.08, 0.035, x, Math.min(c.seat + 0.66, s.roof - 0.16), c.seatZ + 0.38));
  add(DARK, slab(c.w - 0.34, 0.16, 0.34, 0.06, 0, c.belt - 0.09, dash - 0.02));
  add(DARK, tilt(new THREE.TorusGeometry(0.17, 0.016, 8, 22).translate(-seatX, c.seat + 0.42, c.seatZ - 0.42), c.seat + 0.42, c.seatZ - 0.42, -0.4), rod(0.022, [-seatX, c.seat + 0.42, c.seatZ - 0.42], [-seatX, c.seat + 0.34, dash - 0.05]));
  const mz = c.doors[0] + 0.12; for (const x of [-1, 1]) add(DARK, rod(0.02, [x * (half - 0.14), c.belt + 0.03, mz], [x * (half + 0.05), c.belt + 0.09, mz]), slab(0.17, 0.12, 0.09, 0.035, x * (half + 0.1), c.belt + 0.12, mz));
  for (const a of c.axles) add('#101113', new THREE.CylinderGeometry(0.05, 0.05, c.w - 0.5, 8).rotateZ(Math.PI / 2).translate(0, c.wheel, a));
  if (kind === 'comet') add(DARK, slab(1.72, 0.03, 0.2, 0.012, 0, 0.985, back - 0.12), slab(1.5, 0.03, 0.26, 0.012, 0, 0.21, front + 0.16));
  if (kind === 'brute' || kind === 'patrol') add(DARK, slab(1.66, 0.045, 0.2, 0.018, 0, 1.1, back - 0.14), tilt(slab(0.62, 0.07, 0.62, 0.03, 0, 0.955, -1.62), 0.955, -1.62, -0.07));
  if (kind === 'pip') add(DARK, slab(1.02, 0.03, 0.18, 0.012, 0, 1.36, 1.22));
  if (kind === 'ridge') add(METAL, slab(1.86, 0.24, 0.16, 0.05, 0, 0.66, front - 0.01), slab(1.8, 0.2, 0.18, 0.04, 0, 0.62, back + 0.02));
  if (kind === 'hauler') add(DARK, slab(1.92, 0.24, 0.16, 0.05, 0, 0.56, front), slab(1.96, 0.2, 0.16, 0.04, 0, 0.55, back + 0.02));
  if (kind === 'warden') for (const x of [-0.6, 0.6]) add(DARK, rod(0.02, [x, s.roof + 0.03, 0.2], [x, s.roof + 0.0, 1.85]));
  if (c.police) { // pare-buffle et support de rampe
    const y0 = c.wheel, y1 = c.belt - 0.14, bar = s.z1 + 0.32;
    for (const x of [-0.42, 0.42]) add(DARK, rod(0.03, [x, y0, front - 0.13], [x, y1, front - 0.11]));
    for (const k of [0.1, 0.55, 1]) add(DARK, rod(0.026, [-0.68, mix(y0, y1, k), front - 0.12], [0.68, mix(y0, y1, k), front - 0.12]));
    add(DARK, slab(1.16, 0.05, 0.24, 0.02, 0, s.roof + 0.07, bar));
  }
  return mergeGeometries(list);
}

// Une forme par type, fabriquée une seule fois, partagée par toutes les voitures du même type.
const forms = {}, coats = {};
function form(kind) {
  if (forms[kind]) return forms[kind];
  const same = kind === 'patrol' ? form('brute') : null; // la voiture de police est une muscle car : même tôle, autres accessoires
  const s = shape(kind), { c } = s, half = c.w / 2, L = c.len / 2;
  const body = same?.body ?? sculpt(s.f, [-half - 0.1, 0.08, -L - 0.1], [half + 0.1, s.roof + 0.14, L + 0.1], 0.04);
  const at = body.attributes.position.array;
  if (!same) body.setAttribute('shade', new THREE.Float32BufferAttribute(Array.from({ length: at.length / 3 }, (_, i) => { const p = [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]]; return Math.min(...s.cuts.map((cut) => cut(...p))) - 0.029; }), 1));
  const pane = same?.pane ?? sculpt((x, y, z) => s.cab(x, y, z) + 0.02, [-half, c.belt - 0.1, c.cab[0][0] - 0.12], [half, s.roof + 0.1, L + 0.1], 0.05), P = pane.attributes.position.array, old = pane.index.array, keep = [];
  if (!same) for (let i = 0; i < old.length; i += 3) { const m = [0, 1, 2].map((a) => (P[old[i] * 3 + a] + P[old[i + 1] * 3 + a] + P[old[i + 2] * 3 + a]) / 3); if (s.open(...m) < 0.045) keep.push(old[i], old[i + 1], old[i + 2]); }
  if (!same) pane.setIndex(keep);
  return (forms[kind] = { body, pane, parts: fittings(kind, s), wheel: wheelGeo(c.wheel, !['hauler', 'ridge', 'pip'].includes(kind)), roof: s.roof, bar: s.z1 + 0.32 });
}

const add = (parent, geo, material, shadow = true) => { const m = new THREE.Mesh(geo, material); m.castShadow = shadow; m.receiveShadow = shadow; m.raycast = noHit; parent.add(m); return m; };

export function makeCar(kind, color = PAINTS[kind][0]) {
  const f = form(kind), c = CARS[kind], g = new THREE.Group(), coat = (coats[kind + color] ??= paint(kind, color));
  add(g, f.body, coat); add(g, f.parts, PARTS, false); add(g, f.pane, GLASS, false).renderOrder = 1;
  const wheels = c.axles.flatMap((z, i) => [-1, 1].map((x) => { const hub = new THREE.Group(); hub.position.set(x * (c.w / 2 - 0.145), c.wheel, z); hub.rotation.y = x < 0 ? Math.PI : 0; g.add(hub); return { hub, turn: add(hub, f.wheel, PARTS), x, front: i === 0 }; }));
  const lights = c.police ? [['red', -1], ['blue', 1]].map(([k, x]) => add(g, new THREE.BoxGeometry(0.5, 0.09, 0.2).translate(x * 0.28, f.roof + 0.13, f.bar), GLOW[k], false)) : [];
  return { g, kind, seat: { x: -c.w / 2 * 0.38, y: c.seat, z: c.seatZ }, pose(car, time) {
    g.position.set(car.x, 0, car.z); g.rotation.y = car.yaw;
    for (const w of wheels) { w.hub.rotation.y = (w.x < 0 ? Math.PI : 0) + (w.front ? car.steer : 0); w.turn.rotation.x = -car.roll * w.x; }
    lights.forEach((l, i) => { l.visible = Math.floor(time * 6) % 2 === i; });
  } };
}
