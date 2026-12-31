// Règles du jeu, sans affichage : ce fichier se teste tout seul avec « npm test ».

import DATA from './weapons.json' with { type: 'json' };

// Réglages modifiables arme par arme : clé, libellé, min, max, pas, unité.
// Les dispersions sont en centimètres à 50 m, comme sur les sites de statistiques du jeu.
export const FIELDS = [
  ['rpm', 'Cadence', 30, 1200, 5, 'tirs/min'],
  ['dmg', 'Dégâts', 1, 200, 1, ''],
  ['head', 'Multiplicateur tête', 1, 4, 0.05, '×'],
  ['mag', 'Chargeur', 1, 150, 1, 'balles'],
  ['reload', 'Rechargement', 0.1, 6, 0.05, 's'],
  ['recoil', 'Recul', 0, 3, 0.05, '×'],
  ['adsMin', 'Dispersion en visée, minimum', 0, 300, 0.5, 'cm'],
  ['adsMax', 'Dispersion en visée, maximum', 0, 300, 0.5, 'cm'],
  ['hip', 'Dispersion à la hanche', 0, 3, 0.05, '×'],
  ['inc', 'Bloom ajouté par tir', 0, 200, 0.25, 'cm'],
  ['dec', 'Bloom perdu toutes les 50 ms', 0, 60, 0.25, 'cm'],
  ['dist', 'Portée pleine puissance', 1, 150, 1, 'm'],
];
export const WEAPONS = DATA;
export const KINDS = { SMG: 'Mitraillette', AR: "Fusil d'assaut", LMG: 'Mitrailleuse', DMR: 'Fusil de précision', Shotgun: 'Fusil à pompe', Pistol: 'Pistolet' };

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Les réglages viennent du navigateur ou de l'autre joueur : on ne garde que des nombres dans les bornes.
export function sanitizeWeapons(raw) {
  const out = {};
  for (const [id, base] of Object.entries(WEAPONS)) {
    out[id] = { ...base };
    for (const [k, , min, max] of FIELDS) {
      const v = raw?.[id]?.[k];
      if (typeof v === 'number' && Number.isFinite(v)) out[id][k] = clamp(v, min, max);
    }
    out[id].mag = Math.round(out[id].mag);
    out[id].adsMax = Math.max(out[id].adsMin, out[id].adsMax);
  }
  return out;
}

export const TICK = 50; // le jeu calcule le tir 20 fois par seconde
export const PELLET_RING = { ads: Math.tan(1.2 * Math.PI / 180), hip: Math.tan(4.5 * Math.PI / 180) };
const MOVING = 0.02; // m/s, comme dans Rob Run

// Bornes [mini, maxi] de la dispersion selon la posture, en centimètres à 50 m.
export function spreadRange(w, { aim = false, speed = 0, air = false, crouch = false } = {}) {
  if (air) return w.air.map((v) => v * w.hip);
  if (aim) return [w.adsMin, w.adsMax];
  return (speed > MOVING ? w.move : crouch ? w.crouch : w.stand).map((v) => v * w.hip);
}
export const slope = (cm) => cm / 5000; // cm à 50 m, vers décalage par mètre parcouru

export const newFire = (w) => ({ ammo: w.mag, bloom: 0, t: 0, next: TICK, end: -1e9, press: -1e9, held: false, fired: false, shot: 0, reload: 0, busy: 0 });

export function startReload(f, w) {
  if (f.reload > 0 || f.ammo >= w.mag) return false;
  f.reload = w.pre + w.reload;
  return true;
}

// Fait avancer l'arme de dt secondes. Renvoie un élément par balle tirée : sa dispersion et son numéro dans la rafale.
// i : { trigger, range, bloomOn, ready }
export function stepFire(f, w, dt, { trigger = false, range, bloomOn = true, ready = true }) {
  const cd = Math.round(60000 / w.rpm), shots = [], now = f.t + dt * 1000;
  const pressed = trigger && !f.held;
  f.held = trigger;
  if (pressed) f.press = now;
  if (f.busy > 0) f.busy = Math.max(0, f.busy - dt);
  if (f.reload > 0) {
    if (w.single && pressed && f.ammo > 0) f.reload = 0; // cartouche par cartouche : tirer interrompt
    else if ((f.reload -= dt) <= 0) {
      f.reload = 0;
      f.ammo = w.single ? f.ammo + 1 : w.mag;
      if (w.single && f.ammo < w.mag) f.reload = w.reload;
    }
  }
  const [min, max] = range;
  // La balle part à son heure exacte (« end »), pas au tick suivant : sinon l'écart entre deux tirs
  // alterne entre 50 et 100 ms et s'entend comme des rafales. Seul le bloom avance par ticks de 50 ms.
  for (;;) {
    const at = Math.max(f.t, f.end, f.press), asked = w.auto ? trigger : at - f.press < 200;
    if (asked && ready && !f.busy && !f.reload && f.ammo > 0 && at <= Math.min(now, f.next) + 1e-6) {
      // la balle part avec le bloom d'avant son propre tir ; le tick qui suit ne récupère rien
      f.bloom = clamp(f.bloom, min, max);
      if (at - (f.end - cd) > 1000 * w.hold) f.shot = 0; // plus de « hold » depuis le tir d'avant : le motif de recul repart du début
      shots.push({ spread: bloomOn ? f.bloom : min, n: f.shot++ });
      if (at >= f.end + TICK) f.next = at; // arme au repos : les ticks repartent du clic
      f.t = at; f.end = at + cd;
      f.bloom = clamp(f.bloom + w.inc, min, max);
      f.press = -1e9; f.fired = true;
      f.ammo--;
    } else if (f.next <= now + 1e-6) {
      f.bloom = clamp(f.fired ? f.bloom : f.bloom - w.dec, min, max);
      f.t = f.next; f.next += TICK; f.fired = false;
    } else break;
  }
  f.t = now;
  return shots;
}

// Recul : la vue monte en « atk » secondes, puis revient une fois « hold » secondes passées depuis le tir.
// Le retour est exponentiel : la source donne une vitesse (6 ou 10) sans dire la courbe exacte.
export const newRecoil = () => ({ x: 0, y: 0, vx: 0, vy: 0, left: 0, wait: 0 });
export function kick(r, w, n, rnd = Math.random) {
  r.x += r.vx * r.left; r.y += r.vy * r.left;
  const [x, y] = w.kicks[n % w.kicks.length], j = () => (rnd() * 2 - 1) * w.rand;
  r.vx = (x + j()) * w.recoil / w.atk; r.vy = (y + j()) * w.recoil / w.atk;
  r.left = w.atk; r.wait = w.hold - w.atk;
}
export function stepRecoil(r, w, dt) {
  const s = Math.min(dt, r.left);
  r.x += r.vx * s; r.y += r.vy * s; r.left -= s;
  if (r.left > 0) return;
  const rest = dt - s, back = Math.min(rest, rest - r.wait); // temps de cette image passé à revenir
  r.wait -= rest;
  if (back > 0) { const k = Math.exp(-w.back * back); r.x *= k; r.y *= k; }
}

// Dégâts d'une balle (ou d'un plomb) à une distance donnée : baisse en ligne droite entre les paliers, arrondie au
// point le plus proche (le petit 1e-3 évite que 12,49999 devienne 12). La tête multiplie ensuite ce nombre entier,
// et un demi-point va au nombre pair : 22,5 donne 22, 31,5 donne 32.
export function damageAt(w, dist, head = false) {
  let d = w.dist, part = dist <= d ? 1 : 0; // 0 : au-delà de la portée maximale
  let from = 1;
  if (!part) for (const [off, next] of w.fall) {
    const end = w.dist + off;
    if (dist <= end) { part = from + (next - from) * (dist - d) / (end - d); break; }
    d = end; from = next;
  }
  const body = Math.round(w.dmg / w.pellets * part + 1e-3);
  if (!head) return body;
  const hit = body * w.head, low = Math.floor(hit);
  return hit - low === 0.5 ? low + low % 2 : Math.round(hit);
}

export const ARMORS = [['Aucun', 0, 0], ['Léger, 25', 25, 0], ['Moyen, 50', 50, 0], ['Assaut, 75', 75, 0], ['Lourd, 100', 100, 0], ['Bastion, 100, bloque 25\u00a0%', 100, 0.25]];
// Le gilet encaisse tout, tête comprise ; seul le surplus de la dernière balle touche la vie.
// Le Bastion réduit de 25 % toute balle qui le touche, surplus compris, et arrondit au point supérieur.
// hits : dégâts de chaque balle ou plomb. Un par un : une fois le gilet cassé, les plombs suivants font plein dégât.
export function hurt(t, hits) {
  for (let dmg of hits) {
    if (t.ap > 0) {
      dmg = Math.ceil(dmg * (1 - (t.block || 0)) - 1e-6);
      const taken = Math.min(t.ap, dmg);
      t.ap -= taken; dmg -= taken;
    }
    t.hp = Math.max(0, t.hp - dmg);
  }
  return t.hp <= 0;
}
// Ce qu'une touche affiche : ce que la cible a vraiment perdu, si elle avait encore du bouclier, et s'il vient de casser.
export const hitInfo = (was, now) => ({ lost: Math.round(was.ap - now.ap + was.hp - now.hp), shield: was.ap > 0, broke: was.ap > 0 && now.ap <= 0 });

// Distance entre o et la première boîte touchée dans la direction d (longueur 1), ou Infinity. Le sol compte.
export function rayBoxes(o, d, boxes) {
  let best = d.y < 0 ? -o.y / d.y : Infinity;
  for (const b of boxes) {
    let near = 0, far = best;
    for (const [k, lo, hi] of [['x', b.x - b.w / 2, b.x + b.w / 2], ['y', b.y ?? 0, b.h], ['z', b.z - b.d / 2, b.z + b.d / 2]]) {
      if (Math.abs(d[k]) < 1e-9) { if (o[k] < lo || o[k] > hi) far = -1; continue; }
      const p = (lo - o[k]) / d[k], q = (hi - o[k]) / d[k];
      near = Math.max(near, Math.min(p, q)); far = Math.min(far, Math.max(p, q));
    }
    if (near <= far) best = near;
  }
  return best;
}

export const RADIUS = 0.35;
export const heightOf = (p) => 1.77 - 0.5 * p.crouch;
const overlaps = (p, b) => Math.abs(p.x - b.x) < b.w / 2 + RADIUS && Math.abs(p.z - b.z) < b.d / 2 + RADIUS
  && p.y < b.h && p.y + heightOf(p) > 0;

export const newBody = (x = 0, z = 0) => ({ x, y: 0, z, vx: 0, vy: 0, vz: 0, crouch: 0, ground: true });

const approach = (v, to, step) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));

// Vitesses de Rob Run arme en main, en m/s.
export const SPEED = { sprint: 5.7, sprintSide: 4.85, walk: 4, side: 3.7, back: 3.45, aim: 2.1, crouch: 2.1, crouchAim: 1.3 };

// S’accroupir prend environ 0,25 s, relevé image par image sur une vidéo de Rob Run.
// ponytail: élan et saut (1,1 m) réglés au jugé — limite : Rob Run ne les publie pas — revoir si : une source donne les chiffres
// Avance un joueur de dt secondes. i : { f, r } de -1 à 1, plus jump, crouch, sprint, aim.
export function stepBody(p, i, yaw, dt, boxes) {
  const len = Math.hypot(i.f, i.r) || 1;
  const f = i.f / len, r = i.r / len;
  p.crouch = approach(p.crouch, i.crouch ? 1 : 0, dt / 0.25);
  const slow = i.aim ? (i.crouch ? SPEED.crouchAim : SPEED.aim) : i.crouch ? SPEED.crouch : 0, run = i.sprint && i.f >= 0;
  // ponytail: en diagonale, mélange des vitesses avant et côté — limite : Rob Run ne publie que les directions droites — revoir si : une source donne la diagonale
  const vf = f * (slow || (f < 0 ? SPEED.back : run ? SPEED.sprint : SPEED.walk)), vr = r * (slow || (run ? SPEED.sprintSide : SPEED.side));
  const tx = -Math.sin(yaw) * vf + Math.cos(yaw) * vr;
  const tz = -Math.cos(yaw) * vf - Math.sin(yaw) * vr;
  const rate = (p.ground ? 40 : 10) * dt;
  p.vx = approach(p.vx, tx, rate);
  p.vz = approach(p.vz, tz, rate);
  if (i.jump && p.ground) { p.vy = 6.4; p.ground = false; }
  p.vy = Math.max(-15, p.vy - 18 * dt);

  for (const [axis, v, size] of [['x', 'vx', 'w'], ['z', 'vz', 'd']]) {
    const move = p[v] * dt;
    p[axis] += move;
    for (const b of boxes) if (move && overlaps(p, b)) {
      p[axis] = b[axis] - Math.sign(move) * (b[size] / 2 + RADIUS + 1e-4); // petite marge : sans elle, un arrondi fait traverser le mur
      p[v] = 0;
    }
  }
  const before = p.y;
  p.y += p.vy * dt;
  p.ground = false;
  for (const b of boxes) if (before >= b.h && overlaps(p, b)) { p.y = b.h; p.vy = 0; p.ground = true; }
  if (p.y <= 0) { p.y = 0; p.vy = 0; p.ground = true; }
}

// Décors : boîtes posées au sol (centre x/z, largeur, profondeur, hauteur).
const box = (x, z, w, d, h) => ({ x, z, w, d, h });
const walls = (w, d, h) => [box(0, -d / 2 - 0.5, w + 2, 1, h), box(0, d / 2 + 0.5, w + 2, 1, h), box(-w / 2 - 0.5, 0, 1, d, h), box(w / 2 + 0.5, 0, 1, d, h)];
const half = [box(0, 9, 5, 1, 2.4), box(-9, 6, 1, 6, 2.4), box(9, 8, 3, 3, 1), box(5, 4, 1.4, 1.4, 3.4), box(-4.5, 3.4, 3, 1.2, 1), box(13.5, 3, 3, 1, 2.4)];
export const WORLDS = {
  range: { w: 18, d: 66, boxes: [...walls(18, 66, 4), ...[-24, -12, 0, 12].flatMap((z) => [box(-7.8, z, 1.6, 3, 2.2), box(7.8, z + 6, 1.6, 3, 1)])] },
  arena: {
    w: 34, d: 30,
    boxes: [...walls(34, 30, 5), box(0, 0, 3, 3, 1), ...half, ...half.map((b) => ({ ...b, x: -b.x, z: -b.z }))],
    spawns: [[-13, 12.5], [13, -12.5], [13, 12.5], [-13, -12.5]],
  },
  traffic: { w: 240, d: 240, boxes: [], ring: 4.5, curb: 6.2 }, // on se tient dans ring, les voitures restent hors de curb
};
// Retient quelqu'un dans un cercle de rayon r autour du centre : il glisse le long du bord.
export function keepIn(p, r) {
  const d = Math.hypot(p.x, p.z); if (d <= r) return;
  const nx = p.x / d, nz = p.z / d, out = Math.max(0, p.vx * nx + p.vz * nz);
  p.x = nx * r; p.z = nz * r; p.vx -= out * nx; p.vz -= out * nz;
}
export function farSpawn(from) {
  let best = 0, d = -1;
  WORLDS.arena.spawns.forEach(([x, z], i) => { const n = Math.hypot(x - from.x, z - from.z); if (n > d) { d = n; best = i; } });
  return best;
}
