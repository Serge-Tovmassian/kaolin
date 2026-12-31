import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, WORLDS, RADIUS, spreadRange, newFire, stepFire, startReload, newRecoil, kick, stepRecoil, damageAt, hurt, hitInfo, rayBoxes, ARMORS, sanitizeWeapons, newBody, stepBody, keepIn, farSpawn } from '../src/sim.js';
import { CARS, engine, newCar, stepTraffic, toCar } from '../src/traffic.js';
import { SHOTS } from '../src/shots.js';

const CAR_IDS = Object.keys(CARS);

const still = { f: 0, r: 0 };
const id = (name) => Object.keys(WEAPONS).find((k) => WEAPONS[k].name === name);
const burst = (w, secs, fps = 200, extra = {}) => {
  const f = newFire(w), out = [];
  for (let i = 0; i < secs * fps; i++) for (const s of stepFire(f, w, 1 / fps, { trigger: true, range: spreadRange(w, { aim: true }), ...extra })) out.push(s.spread);
  return out;
};

test('bloom : suite exacte de la KL-545, quelle que soit la fluidité', () => {
  const w = WEAPONS[id('KL-545 Mk1')];
  // 15 cm au repos ; +3 par tir, -2,15 pendant le tick sans tir
  const want = [15, 15.85, 16.7, 17.55, 18.4];
  for (const fps of [30, 60, 144, 240]) burst(w, 1, fps).slice(0, 5).forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 1e-6, `${fps} ${i} ${v}`));
  assert.ok(burst(w, 1, 60, { bloomOn: false }).every((v) => v === w.adsMin));
});

test('tir continu régulier : même écart entre toutes les balles', () => {
  for (const w of Object.values(WEAPONS).filter((v) => v.auto)) {
    const f = newFire(w), at = [], fps = 1000;
    for (let i = 0; i < 1.5 * fps; i++) for (const _ of stepFire(f, w, 1 / fps, { trigger: true, range: spreadRange(w, { aim: true }) })) at.push(i);
    assert.ok(at.length > 3, w.name);
    at.slice(1).forEach((v, i) => assert.ok(Math.abs(v - at[i] - 60000 / w.rpm) < 2, `${w.name} ${v - at[i]}`));
  }
});

test('bloom : borné, puis retour au minimum', () => {
  const w = WEAPONS[id('RC 5.56 Mk3')], range = spreadRange(w, { aim: true }), f = newFire(w);
  for (let i = 0; i < 400; i++) stepFire(f, w, 0.01, { trigger: true, range });
  assert.ok(f.bloom <= w.adsMax && f.bloom > w.adsMin);
  for (let i = 0; i < 200; i++) stepFire(f, w, 0.01, { range });
  assert.equal(f.bloom, w.adsMin);
});

test('cadence moyenne, tir au clic, chargeur et rechargement', () => {
  const ar = WEAPONS[id('SR Reaper Mk3')];
  assert.ok(Math.abs(burst(ar, 2).length - 25) <= 1); // 750 tirs/min
  const pistol = WEAPONS[id('DP-9 Mk1')];
  assert.equal(burst(pistol, 2).length, 1); // un clic, une balle
  const pump = WEAPONS[id('Harris 500 Mk1')], f = newFire(pump);
  assert.equal(startReload(f, pump), false);
  f.ammo = 0; startReload(f, pump);
  for (let i = 0; i < 80; i++) stepFire(f, pump, 0.01, { range: [0, 0] });
  assert.equal(f.ammo, 1); // 0,4 s puis 0,35 s par cartouche
  for (let i = 0; i < 300; i++) stepFire(f, pump, 0.01, { range: [0, 0] });
  assert.equal(f.ammo, pump.mag);
});

test('le recul monte puis revient', () => {
  const w = WEAPONS[id('KL-545 Mk1')], r = newRecoil();
  kick(r, w, 0, () => 0.5);
  for (let i = 0; i < 6; i++) stepRecoil(r, w, 0.01);
  assert.ok(Math.abs(r.y - w.kicks[0][1]) < 1e-3);
  for (let i = 0; i < 300; i++) stepRecoil(r, w, 0.01);
  assert.ok(r.y < 0.01);
});

test('dégâts selon la distance, gilet et tête', () => {
  const w = WEAPONS[id('JP-7 Mk1')];
  assert.equal(damageAt(w, 27), 15);
  assert.equal(damageAt(w, 27 + 14), 11); // à mi-chemin entre 15 et 6 : 10,5, arrondi au point le plus proche
  assert.equal(damageAt(w, 55), 6);
  assert.equal(damageAt(w, 10, true), 22); // 22,5 : le demi-point va au nombre pair
  assert.equal(damageAt(w, 999), 0);
  const t = { hp: 100, ap: 25 };
  const shot = () => { const was = { ...t }; hurt(t, [15]); return hitInfo(was, t); };
  assert.deepEqual(shot(), { lost: 15, shield: true, broke: false }); assert.deepEqual(t, { hp: 100, ap: 10 });
  assert.deepEqual(shot(), { lost: 15, shield: true, broke: true }); assert.deepEqual(t, { hp: 95, ap: 0 }); // le tir qui casse reste bleu
  assert.deepEqual(hitInfo(t, { hp: 80, ap: 0 }), { lost: 15, shield: false, broke: false });
  assert.equal(hurt(t, [500]), true);
});

test('nombre de tirs pour tuer, comme dans le tableau de robrun.city', () => {
  // arme, distance, tête, puis les 6 gilets dans l'ordre d'ARMORS
  for (const [name, dist, head, ...want] of [
    ['CB45 Mk1', 25, false, 8, 9, 11, 13, 15, 17], ['KL-545 Mk1', 25, false, 7, 9, 10, 12, 14, 16],
    ['ORDR-12 Mk1', 25, false, 5, 6, 7, 8, 9, 9], ['Harris 500 Mk1', 25, true, 5, 6, 7, 8, 9, 9],
    ['JP-7 Mk1', 10, true, 5, 6, 7, 8, 10, 11], ['Star-H Mk1', 50, true, 4, 4, 5, 6, 7, 8],
    ['LBR44 Mk1', 100, true, 7, 9, 10, 12, 14, 16], ['AP Scalar Mk1', 100, true, 17, 21, 25, 30, 34, 37],
  ]) {
    const w = WEAPONS[id(name)], hits = Array(w.pellets).fill(damageAt(w, dist, head));
    const got = ARMORS.map(([, ap, block]) => { const t = { hp: 100, ap, block }; let n = 1; while (!hurt(t, hits)) n++; return n; });
    assert.deepEqual(got, want, `${name} à ${dist} m`);
  }
});

test('coup par coup : le recul restant s’ajoute au suivant, comme au stand de robrun.city', () => {
  // part du recul encore là au tir d'après, relevée sur le site (Harris : calculée, le site arrondit à une décimale et n'en montre rien)
  for (const [name, keep] of [['DP-9 Mk1', 0.5], ['LBR44 Mk1', 0.44], ['Vulture 50 Mk1', 0.34], ['DRM-14 Mk1', 0.41], ['ORDR-12 Mk1', 0.13], ['Harris 500 Mk1', 0.03]]) for (const fps of [60, 240]) {
    const w = WEAPONS[id(name)], r = newRecoil(), dt = 60 / w.rpm / Math.round(fps * 60 / w.rpm);
    kick(r, w, 0, () => 0.5);
    for (let t = 0; t < 60 / w.rpm - 1e-9; t += dt) stepRecoil(r, w, dt);
    assert.ok(Math.abs(r.y / w.kicks[0][1] / w.recoil - keep) < 0.03, `${name} : ${r.y / w.kicks[0][1] / w.recoil} au lieu de ${keep}`);
  }
});

test('les réglages reçus sont nettoyés', () => {
  const k = id('CB45 Mk1');
  const s = sanitizeWeapons({ [k]: { dmg: 1e9, rpm: 'x', mag: NaN, name: '<b>', adsMin: 90, adsMax: 1 }, intrus: {} });
  assert.equal(s[k].dmg, 200);
  assert.equal(s[k].rpm, WEAPONS[k].rpm);
  assert.equal(s[k].mag, WEAPONS[k].mag);
  assert.equal(s[k].name, 'CB45 Mk1');
  assert.equal(s[k].adsMax, 90);
  assert.equal(s.intrus, undefined);
  assert.deepEqual(sanitizeWeapons(null), WEAPONS);
});

test('une balle s’arrête sur la première boîte, ou au sol', () => {
  const boxes = [{ x: 0, z: -10, w: 2, d: 2, h: 2 }, { x: 0, z: -5, w: 2, d: 2, h: 1 }];
  const o = { x: 0, y: 1.5, z: 0 };
  assert.equal(rayBoxes(o, { x: 0, y: 0, z: -1 }, boxes), 9);
  assert.equal(rayBoxes({ ...o, y: 0.5 }, { x: 0, y: 0, z: -1 }, boxes), 4);
  assert.equal(rayBoxes(o, { x: 0, y: -1, z: 0 }, boxes), 1.5);
  assert.equal(rayBoxes(o, { x: 0, y: 0, z: 1 }, boxes), Infinity);
});

test('on ne traverse pas les murs et on peut monter sur un bloc', () => {
  const { boxes, w, d } = WORLDS.arena;
  for (let a = 0; a < 12; a++) {
    const p = newBody(-13, 12.5);
    for (let i = 0; i < 900; i++) stepBody(p, { f: 1, r: 0, sprint: true, jump: i % 50 === 0 }, a * 0.52, 1 / 30, boxes);
    assert.ok(Math.abs(p.x) <= w / 2 - RADIUS + 1e-3 && Math.abs(p.z) <= d / 2 - RADIUS + 1e-3);
  }
  const p = newBody(0, 0); p.y = 3;
  for (let i = 0; i < 90; i++) stepBody(p, still, 0, 1 / 60, boxes);
  assert.equal(p.y, 1);
  assert.equal(p.ground, true);
});

test('les points de départ sont libres et on revient loin de l’adversaire', () => {
  for (const [x, z] of WORLDS.arena.spawns) {
    const p = newBody(x, z);
    stepBody(p, still, 0, 1 / 60, WORLDS.arena.boxes);
    assert.deepEqual([p.x, p.z], [x, z]);
  }
  assert.equal(farSpawn({ x: -13, z: 12.5 }), 1);
});

test('le bloom en mouvement s’applique dès 0,02 m/s et disparaît à l’arrêt', () => {
  const w = WEAPONS[id('RC 5.56 Mk3')];
  assert.deepEqual(spreadRange(w, { speed: 0.03 }), spreadRange(w, { speed: 4.4 }));
  assert.notDeepEqual(spreadRange(w, { speed: 0.03 }), spreadRange(w, { speed: 0 }));
  const p = newBody(0, 5); p.vx = 4.4;
  for (let i = 0; i < 12; i++) stepBody(p, { f: 0, r: 0 }, 0, 1 / 60, []);
  assert.equal(p.vx, 0); // arrêt net en moins de 0,2 s : sinon le bloom resterait ouvert
});

test('vitesses de Rob Run : sprint, marche, côté, arrière, visée, accroupi', () => {
  const run = (i) => { const p = newBody(); for (let n = 0; n < 60; n++) stepBody(p, { f: 1, r: 0, ...i }, 0.7, 1 / 60, []); return Math.hypot(p.vx, p.vz); };
  const near = (i, v) => assert.ok(Math.abs(run(i) - v) < 1e-6, `${run(i)} au lieu de ${v}`);
  near({ sprint: true }, 5.7); near({}, 4); near({ aim: true }, 2.1); near({ crouch: true }, 2.1); near({ crouch: true, aim: true }, 1.3);
  near({ f: 0, r: 1 }, 3.7); near({ f: 0, r: -1, sprint: true }, 4.85); near({ f: -1, sprint: true }, 3.45); // pas de sprint en reculant
  assert.ok(run({ r: 1 }) < 4 && run({ r: 1 }) > 3.7); // pas de bonus en diagonale
});

test('voitures : elles restent hors du cercle, se cognent sans créer d’énergie et ne se traversent pas', () => {
  const cars = CAR_IDS.slice(0, 6).map((k) => newCar(k, true));
  let bumps = 0, near = 99, far = 0;
  for (let i = 0; i < 120 * 60; i++) {
    bumps += stepTraffic(cars, 1 / 60).length;
    for (const c of cars) { const d = Math.hypot(c.x, c.z); near = Math.min(near, d); far = Math.max(far, d); assert.ok(Math.hypot(c.vx, c.vz) < 40); }
  }
  assert.ok(near > WORLDS.traffic.ring, `une voiture est entrée dans le cercle : ${near}`);
  assert.ok(far < 70, `une voiture s’est perdue : ${far}`);
  assert.ok(bumps > 5, 'elles ne se tamponnent jamais');
});

test('voitures : 0 à 60 km/h dans les temps publiés pour Rob Run', () => {
  const real = { comet: 1.5, brute: 1.37, regent: 1.8, arrow: 2.33, crest: 1.63, ridge: 2.03, hauler: 2.59, pip: 2.49, sentry: 2.03, warden: 1.82, patrol: 1.67 };
  assert.deepEqual(Object.keys(real).sort(), [...CAR_IDS].sort());
  for (const kind of CAR_IDS) {
    const c = newCar(kind); let v = 0, t = 0;
    while (v < 60 / 3.6 && t < 9) { v += engine(c, v, 0.005) * 0.005; t += 0.005; }
    assert.ok(Math.abs(t - real[kind]) < 0.15, `${kind} : ${t.toFixed(2)} s au lieu de ${real[kind]}`);
  }
});

test('voitures : la portière arrête la balle, la vitre la laisse passer', () => {
  for (const kind of CAR_IDS) {
    const { shell, belt, seatZ } = CARS[kind], c = { ...newCar(kind), x: -seatZ, z: -10, yaw: Math.PI / 2 }; // vue de côté, face au siège
    const cross = (y) => { const o = { x: 0, y, z: 0 }, d = { x: 0, y: 0, z: -1 }; return rayBoxes(toCar(c, o), toCar(c, d, true), shell); };
    assert.ok(cross(0.6) < 10, `${kind} : la portière ne bloque pas`);
    assert.ok(cross(belt + 0.12) > 100, `${kind} : la vitre bloque`);
  }
});

test('le joueur reste dans le cercle, chaque arme a son propre son', () => {
  const p = { ...newBody(0, 0), x: 9, z: 0, vx: 5, vz: 1 };
  keepIn(p, 4);
  assert.ok(Math.hypot(p.x, p.z) <= 4 + 1e-9 && p.vx < 1e-9 && p.vz === 1);
  const bases = [...new Set(Object.values(WEAPONS).map((w) => w.base))];
  assert.deepEqual(bases.filter((b) => !SHOTS[b]), []);
  assert.equal(new Set(bases.map((b) => SHOTS[b].join())).size, bases.length);
});
