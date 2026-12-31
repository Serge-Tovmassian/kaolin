// Le jeu : menu, vue à l'épaule, entraînement et duel. Les règles de tir sont dans sim.js, la liaison dans net.js.
import * as THREE from 'three';
import { FIELDS, KINDS, WEAPONS, WORLDS, ARMORS, PELLET_RING, clamp, sanitizeWeapons, spreadRange, slope, newFire, startReload, stepFire, newRecoil, kick, stepRecoil, damageAt, hurt, hitInfo, rayBoxes, SPEED, RADIUS, newBody, stepBody, keepIn, farSpawn } from './sim.js';
import { MAT, makeWorld } from './models.js';
import { BODIES, OUTFITS, isBody, makeArms, makePerson } from './people.js';
import { hasHolo, makeGun, shineGuns } from './guns.js';
import { CARS, newCar, stepTraffic, toCar } from './traffic.js';
import { CAR_KINDS, PAINTS, makeCar, shineCars } from './cars.js';
import { playShot } from './shots.js';
import { openRoom, cleanCode } from './net.js';
import { COLORS, parseCross, crossSvg } from './crosshair.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const fr = (n, digits = 2) => n.toLocaleString('fr-FR', { maximumFractionDigits: digits });
const unit = (n, u) => (u ? `${fr(n)}\u00a0${u}` : fr(n));
const DEG = Math.PI / 180, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const lerp = THREE.MathUtils.lerp;

// ---------- Réglages gardés dans le navigateur ----------
const ACTIONS = { f: ['Avancer', 'KeyW'], b: ['Reculer', 'KeyS'], l: ['Gauche', 'KeyA'], r: ['Droite', 'KeyD'], jump: ['Sauter', 'Space'], crouch: ["S'accroupir", 'KeyC'], sprint: ['Courir', 'ShiftLeft'], reload: ['Recharger', 'KeyR'], side: ["Changer d'épaule", 'KeyX'], sight: ['Viser dans le viseur', 'KeyV'], g1: ['Arme 1', 'Digit1'], g2: ['Arme 2', 'Digit2'], menu: ['Menu', 'KeyF'] };
const ids = Object.keys(WEAPONS), first = (base) => ids.find((id) => WEAPONS[id].base === base);
const DEFAULTS = { slots: [first('KL-545'), first('DP-9')], tune: {}, body: 'm', foeBody: 'f', target: 'still', dist: 20, armor: 0, bloom: true, endless: false, zone: 'range', cars: 5, carSpeed: 100, duelArmor: 2, duelEndless: false, sens: 1.5, aimSens: 1, fov: 60, v: 2, vol: 0.5, cross: '', hitColor: 0, headColor: 9, hitAlpha: 1, keys: Object.fromEntries(Object.entries(ACTIONS).map(([k, a]) => [k, a[1]])) };
let st = structuredClone(DEFAULTS);
try {
  const saved = JSON.parse(localStorage.getItem('kaolin')) ?? {};
  for (const k of Object.keys(DEFAULTS)) if (typeof saved[k] === typeof DEFAULTS[k] && saved[k] !== null) st[k] = saved[k];
  if (!saved.v && st.fov === 65) st.fov = DEFAULTS.fov; // ancien champ de vision par défaut
  st.slots = DEFAULTS.slots.map((d, i) => (WEAPONS[st.slots[i]] ? st.slots[i] : d));
  for (const k of ['body', 'foeBody']) if (!isBody(st[k])) st[k] = DEFAULTS[k];
  st.keys = { ...DEFAULTS.keys, ...st.keys };
  const old = saved.hitColor === undefined && parseCross(st.cross); // viseur enregistré avant ce réglage : on garde sa couleur
  if (old) { st.hitColor = COLORS.indexOf(old.hitColor); st.hitAlpha = old.hitAlpha; }
  for (const k of ['hitColor', 'headColor']) if (!COLORS[st[k]]) st[k] = DEFAULTS[k];
  st.hitAlpha = clamp(st.hitAlpha, 0, 1);
  if (st.zone !== 'cars') st.zone = 'range';
  st.cars = clamp(Math.round(st.cars), 1, 8); st.carSpeed = clamp(st.carSpeed, 30, 150);
  st.armor = ARMORS[st.armor] ? st.armor : 0; st.duelArmor = ARMORS[st.duelArmor] ? st.duelArmor : 2;
} catch { /* réglages illisibles : on repart de zéro */ }
const save = () => { try { localStorage.setItem('kaolin', JSON.stringify(st)); } catch { /* stockage bloqué : la partie marche quand même */ } };
let guns = sanitizeWeapons(st.tune);

// ---------- Scène ----------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
shineCars(shineGuns(renderer));
const scene = new THREE.Scene();
scene.background = new THREE.Color('#dfe7f3');
scene.fog = new THREE.Fog('#dfe7f3', 50, 110);
scene.add(new THREE.HemisphereLight('#ffffff', '#b9c6e4', 1.9));
const sun = new THREE.DirectionalLight('#fff6e6', 2.4);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { far: 80 });
scene.add(sun, sun.target);
const camera = new THREE.PerspectiveCamera(65, 1, 0.05, 160);
const worlds = {};
let world = WORLDS.range;
function setWorld(name) {
  world = WORLDS[name];
  worlds[name] ??= scene.add(makeWorld(world)).children.at(-1);
  for (const [k, g] of Object.entries(worlds)) g.visible = k === name;
  const s = world.ring ? 40 : 26; // les voitures roulent plus loin : les ombres couvrent une plus grande zone
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s }).updateProjectionMatrix();
}
const mine = makePerson(OUTFITS.me, st.body), foe = makePerson(OUTFITS.foe, st.foeBody);
// Vue dans le viseur : l'arme et les bras ont leur propre scène, dessinée par-dessus le jeu.
const fpScene = new THREE.Scene(), fpCam = new THREE.PerspectiveCamera(50, 1, 0.01, 10), fpArms = makeArms(OUTFITS.me), fpR = V(), fpL = V();
fpArms.setBody(st.body);
{ const key = new THREE.DirectionalLight('#fff6e6', 2.2); key.position.set(1.5, 3, 1); fpScene.add(new THREE.HemisphereLight('#eef3ff', '#8d97b8', 1.6), key, fpArms.g); }
function drawSight() {
  const { eye: at } = fpArms.gun.userData;
  fpArms.hand.position.set(-at.x, -at.y - (1 - me.fp) * 0.3, -at.z + me.kick * 0.018);
  fpArms.pose(fpR.set(0.2, -0.22, 0.12), fpL.set(-0.2, -0.24, 0.02), me.kick, 0.45);
  renderer.autoClear = false; renderer.clearDepth(); renderer.render(fpScene, fpCam); renderer.autoClear = true;
}
// Panneau de tir : une surface plane pour voir la dispersion, un carré tous les 50 cm.
const panel = new THREE.Group();
{
  const c = el('canvas', { width: 512, height: 512 }), x = c.getContext('2d');
  x.fillStyle = '#f7f8f5'; x.fillRect(0, 0, 512, 512); x.strokeStyle = '#9fb0dc'; x.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) { x.strokeRect(i, 0, 0, 512); x.strokeRect(0, i, 512, 0); }
  x.fillStyle = '#1c3fae'; x.beginPath(); x.arc(256, 256, 7, 0, 7); x.fill();
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.1), new THREE.MeshStandardMaterial({ map, roughness: 0.6 }));
  m.position.y = 2; m.userData.part = 'panel'; panel.add(m);
}
scene.add(mine.g, foe.g, panel);

function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = fpCam.aspect = innerWidth / innerHeight; fpCam.updateProjectionMatrix(); }
addEventListener('resize', resize);

// Petits objets répétés (impacts, éclats) : un seul appel de dessin par sorte.
function pool(geo, material, n, step) {
  const mesh = new THREE.InstancedMesh(geo, material, n), M = new THREE.Matrix4();
  const items = Array.from({ length: n }, () => ({ life: 0, pos: V(), q: new THREE.Quaternion(), scale: V(), vel: V() }));
  let at = 0;
  mesh.frustumCulled = false; scene.add(mesh);
  return {
    next: () => items[at++ % n],
    clear: () => items.forEach((i) => { i.life = 0; }),
    update(dt) {
      items.forEach((it, i) => { it.life -= dt; if (it.life > 0) step(it, dt); else it.scale.setScalar(0); mesh.setMatrixAt(i, M.compose(it.pos, it.q, it.scale)); });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
const marks = pool(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: '#141d3d' }), 400, () => {});
const shards = pool(new THREE.TetrahedronGeometry(0.09), OUTFITS.foe.m.hood, 90, (it, dt) => {
  it.vel.y -= 14 * dt; it.pos.addScaledVector(it.vel, dt);
  if (it.pos.y < 0.04) { it.pos.y = 0.04; it.vel.multiplyScalar(0.4); it.vel.y *= -1; }
  it.scale.setScalar(Math.min(1, it.life * 2));
});
function mark(p) { const m = marks.next(); m.life = 20; m.pos.copy(p); m.scale.setScalar(1); }
function shatter(p) {
  for (let i = 0; i < 26; i++) {
    const s = shards.next(), r = () => Math.random() * 2 - 1;
    s.life = 1.6 + Math.random() * 0.6; s.pos.set(p.x + r() * 0.25, p.y + 0.4 + Math.random() * 1.3, p.z + r() * 0.25);
    s.vel.set(r() * 3.2, Math.random() * 3.5, r() * 3.2); s.q.random();
  }
}

// ---------- Sons fabriqués sur place ----------
let audio, noise, master;
// Coup de feu : chaque arme a le sien, voir shots.js.
const bang = (w, gain = 1) => { if (audio && st.vol) playShot(audio, master, noise, w.base, gain * st.vol); };
function sound(kind, gain = 1) {
  if (!audio || !st.vol) return;
  const t = audio.currentTime, out = audio.createGain(); out.connect(master);
  const env = (v, len) => { out.gain.setValueAtTime(v * gain * st.vol, t); out.gain.exponentialRampToValueAtTime(0.0001, t + len); };
  const tone = (f, to, len, type = 'sine') => { const o = audio.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len); o.connect(out); o.start(t); o.stop(t + len); };
  const hiss = (f, len) => { const s = audio.createBufferSource(), b = audio.createBiquadFilter(); s.buffer = noise; b.type = 'lowpass'; b.frequency.value = f; s.connect(b).connect(out); s.start(t, Math.random() * 0.5, len); };
  if (kind === 'hit') { env(0.18, 0.06); tone(1500, 1300, 0.06, 'triangle'); }
  else if (kind === 'head') { env(0.26, 0.12); tone(2500, 2100, 0.12, 'triangle'); }
  else if (kind === 'break') { env(0.4, 0.3); hiss(5000, 0.12); tone(1100, 260, 0.3, 'sawtooth'); }
  else if (kind === 'crash') { env(0.5, 0.35); hiss(1400, 0.3); tone(150, 45, 0.3, 'triangle'); }
  else if (kind === 'kill') { env(0.35, 0.45); hiss(6000, 0.2); tone(2900, 1700, 0.4, 'triangle'); }
  else { env(0.12, 0.05); tone(700, 400, 0.05, 'square'); }
}
function wakeAudio() {
  if (audio) return void audio.resume();
  try {
    audio = new AudioContext(); master = audio.createDynamicsCompressor(); master.connect(audio.destination); // évite que les tirs rapides saturent
    noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch { audio = null; }
}

// ---------- État de la partie ----------
let mode = 'menu', locked = false, time = 0;
const me = { body: newBody(), yaw: 0, pitch: 0, slot: 0, fires: [], rec: newRecoil(), aim: 0, side: 1, sideAt: 1, alive: true, kick: 0, sight: false, fp: 0 };
const other = { body: newBody(), to: newBody(), yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, alive: false, kick: 0, gun: st.slots[0], life: { hp: 100, ap: 0, block: 0 } };
const input = { keys: new Set(), fire: false, aim: false };
const held = (a) => input.keys.has(st.keys[a]);
const gun = () => guns[st.slots[me.slot]];
const life = (n) => ({ hp: 100, ap: ARMORS[n][1], block: ARMORS[n][2] });
const loadGuns = () => { me.fires = st.slots.map((id) => newFire(guns[id])); me.rec = newRecoil(); me.aim = 0; };
let hud = life(0);

function place(x, z, yaw) { me.body = newBody(x, z); me.yaw = yaw; me.pitch = 0; me.alive = true; loadGuns(); }
function swap(n) {
  if (me.slot === n || !me.alive) return;
  me.fires[me.slot].reload = 0; me.slot = n; me.fires[n].busy = gun().equip; me.rec = newRecoil(); me.aim = 0; sound('click');
}

// ---------- Entraînement ----------
let solo;
function startSolo() {
  const cars = st.zone === 'cars';
  mode = 'solo'; guns = sanitizeWeapons(st.tune); setWorld(cars ? 'traffic' : 'range'); marks.clear(); clearRoad();
  solo = { shots: 0, hits: 0, heads: 0, kills: 0, react: [], ttk: [], born: time, touched: 0, back: 0, x: 0, queue: [] };
  if (cars) { place(0, 0, 0); other.alive = false; while (road.length < st.cars) enter(true); } else { place(0, 29, 0); spawnTarget(); }
}
function spawnTarget() {
  foe.setBody(st.foeBody); // après un duel, la cible reprend son personnage
  solo.x = st.target === 'still' && solo.kills ? (Math.random() * 2 - 1) * 5 : 0;
  other.body = newBody(solo.x, 29 - st.dist); other.yaw = Math.PI; other.pitch = 0; other.gun = st.slots[0];
  other.life = life(st.armor); other.alive = st.target !== 'panel'; solo.born = time; solo.touched = 0;
  panel.position.set(0, 0, 29 - st.dist);
}
function stepSolo(dt) {
  if (st.zone === 'cars') return stepRoad(dt);
  if (!other.alive) { if (st.target !== 'panel' && time > solo.back) spawnTarget(); return; }
  if (st.target !== 'moving') return;
  const x = 4.5 * Math.sin((time - solo.born) * SPEED.side / 4.5);
  other.body.vx = dt ? (x - other.body.x) / dt : 0; other.body.x = x;
}

// ---------- Voitures : elles tournent autour du cercle, on vise les conducteurs ----------
const road = [], garage = [], traffic = new THREE.Group(); // road : en piste ; garage : modèles rangés, réutilisés à la prochaine arrivée
scene.add(traffic);
const any = (list) => list[Math.floor(Math.random() * list.length)];
function build(kind) {
  const car = makeCar(kind, any(PAINTS[kind])), who = makePerson(OUTFITS.foe, any(BODIES)[0]);
  who.g.position.set(car.seat.x, car.seat.y - 0.86, car.seat.z); car.g.add(who.g);
  who.sit(0, 0); who.g.traverse((m) => { m.castShadow = false; });
  return { car, who };
}
// Sculpter les voitures prend quelques secondes : on le fait depuis le menu, une à la fois, pour ne pas figer la page.
const todo = [...CAR_KINDS]; let making = false;
function prepareCars() {
  if (making || !todo.length || st.zone !== 'cars') return screenState();
  making = true; screenState();
  setTimeout(() => { garage.push(build(todo.shift())); making = false; prepareCars(); }, 30);
}
function enter(first = false) {
  const kind = garage.length > 7 ? any(garage).car.kind : any(CAR_KINDS), at = garage.findIndex((v) => v.car.kind === kind);
  const view = at >= 0 ? garage.splice(at, 1)[0] : build(kind), { car, who } = view;
  who.g.visible = true; traffic.add(car.g);
  const c = { ...newCar(kind, first), view, life: life(st.armor), touched: 0, gone: 0 };
  if (first) for (let i = 0; i < 40 && road.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 7); i++) Object.assign(c, newCar(kind, true));
  who.g.userData.rider = c; road.push(c);
}
function exit(c) { road.splice(road.indexOf(c), 1); traffic.remove(c.view.car.g); c.view.car.g.scale.setScalar(1); garage.push(c.view); }
function clearRoad() { for (const c of [...road]) exit(c); }
function stepRoad(dt) {
  for (const c of road.filter((o) => o.gone && time > o.gone)) { exit(c); solo.queue.push(time + 0.6 + Math.random() * 1.2); }
  while (road.length + solo.queue.length > st.cars) if (!solo.queue.pop()) exit(road.at(-1)); // moins de voitures demandées dans le menu
  while (road.length + solo.queue.length < st.cars) solo.queue.push(time);
  solo.queue = solo.queue.filter((t) => time < t || enter());
  for (const b of stepTraffic(road, dt, st.carSpeed / 100)) if (b.force > 2) sound('crash', clamp(b.force / 14, 0.1, 1) * clamp(1.1 - Math.hypot(b.x - me.body.x, b.z - me.body.z) / 60, 0.2, 1));
  for (const c of road) {
    const { car, who } = c.view;
    car.pose(c, time); if (c.driven) who.sit(c.steer, 0);
    if (c.gone) car.g.scale.setScalar(clamp((c.gone - time) / 0.25, 0.01, 1)); // la voiture vide s'efface à la fin de sa course
    car.g.updateMatrixWorld(true);
  }
}
function killDriver(c) {
  const at = c.view.car.seat, p = c.view.car.g.localToWorld(V(at.x, 0, at.z));
  c.driven = false; c.gone = time + 1.4; c.view.who.g.visible = false; shatter(p);
}
const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

// ---------- Tir ----------
const eye = V(), look = V(), right = V(), up = V(), ray = new THREE.Raycaster();
const setEye = () => eye.set(me.body.x, me.body.y + 1.62 - 0.5 * me.body.crouch, me.body.z);
const onRoad = () => mode === 'solo' && st.zone === 'cars';
const targets = () => (onRoad() ? road.filter((c) => c.driven).map((c) => c.view.who.g) : mode === 'solo' && st.target === 'panel' ? [panel] : other.alive ? [foe.g] : []);
const riderOf = (o) => { while (o && !o.userData.rider) o = o.parent; return o?.userData.rider ?? null; };
// Premier obstacle sur le chemin : décor, puis tôle des voitures. Les vitres laissent passer.
const blocked = (o, d) => (onRoad() ? road : []).reduce((best, c) => Math.min(best, rayBoxes(toCar(c, o), toCar(c, d, true), CARS[c.kind].shell)), rayBoxes(o, d, world.boxes));

// comme dans Rob Run, la tête passe avant le corps quand les deux zones se chevauchent
const firstHit = (hits) => { const who = hits[0] && riderOf(hits[0].object); return hits.find((h) => h.object.userData.part === 'head' && riderOf(h.object) === who) ?? hits[0]; };

function trace(dir) {
  const from = camera.position, wall = Math.min(blocked(from, dir), 200);
  ray.set(from, dir); ray.near = from.distanceTo(eye) * 0.9; ray.far = wall;
  const hit = firstHit(ray.intersectObjects(targets(), true));
  const end = from.clone().addScaledVector(dir, hit ? hit.distance : wall);
  // la caméra voit par-dessus les obstacles : on vérifie que le joueur, lui, a la voie libre
  const way = end.clone().sub(eye), len = way.length(), stop = blocked(eye, way.divideScalar(len));
  if (stop < len - 0.05) return { end: eye.clone().addScaledVector(way, stop), part: null, dist: stop };
  return { end, part: hit?.object.userData.part ?? null, dist: len, who: hit && riderOf(hit.object) };
}
function shoot(w, shot) {
  const s = slope(shot.spread), ox = (Math.random() * 2 - 1) * s, oy = (Math.random() * 2 - 1) * s;
  const ring = w.pellets > 1 ? PELLET_RING[me.aim >= 1 ? 'ads' : 'hip'] : 0, ends = [];
  const hurtBy = new Map(); // dégâts de chaque plomb, par cible : une décharge de fusil à pompe peut toucher deux conducteurs
  let body = 0, head = 0;
  for (let i = 0; i < w.pellets; i++) {
    const a = (i / w.pellets) * Math.PI * 2;
    const dir = look.clone().addScaledVector(right, ox + Math.cos(a) * ring).addScaledVector(up, oy + Math.sin(a) * ring).normalize();
    const { end, part, dist, who } = trace(dir);
    ends.push(end);
    if (part === 'head') head++; else if (part === 'body') body++; else if (!onRoad() || end.y < 0.05) mark(end); // pas d'impact figé en l'air quand la voiture est repartie
    if (part === 'head' || part === 'body') hurtBy.set(who ?? other, [...(hurtBy.get(who ?? other) ?? []), damageAt(w, dist, part === 'head')]);
  }
  bang(w); me.kick = 1; kick(me.rec, w, shot.n);
  if (head || body) { flash(head > 0); sound(head ? 'head' : 'hit'); }
  if (mode === 'duel') {
    net.send({ t: 'shot', e: ends.map((p) => p.toArray().map((v) => +v.toFixed(2))) });
    if (head || body) { if (host) judge(0, { g: st.slots[me.slot], n: [body, head] }); else net.send({ t: 'hit', g: st.slots[me.slot], n: [body, head] }); }
    return;
  }
  solo.shots++;
  if (!(head || body)) return;
  solo.hits++; if (head) solo.heads++;
  for (const [it, hits] of hurtBy) {
    const since = it === other ? solo : it, b = other.body;
    if (!since.touched) { since.touched = time; if (it === other) solo.react.push(time - solo.born); }
    const was = { ...it.life }, dead = hurt(it.life, hits);
    showHit(was, it.life, it === other ? undefined : V(it.x, CARS[it.kind].shell.reduce((h, s) => Math.max(h, s.h), 0) + 0.15, it.z));
    if (!dead) continue;
    solo.kills++; solo.ttk.push(time - since.touched); sound('kill');
    if (it === other) { solo.back = time + 1; other.alive = false; shatter(b); } else killDriver(it);
  }
}
let flashAnim;
function flash(head) { const h = $('hit'); h.className = head ? 'head' : ''; flashAnim?.cancel(); flashAnim = h.animate([{ opacity: st.hitAlpha }, { opacity: 0 }], 180); }

// Dégâts et bouclier brisé : du texte posé sur l'écran, à l'endroit où se trouvait la tête de la cible.
// Dessin original de KAOLIN : deux moitiés de bouclier séparées par une fissure.
const BROKEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 4 5v6c0 5.5 3.5 9.3 8 11l-1.5-6.5 3-4L10 8z"/><path d="M12 2l8 3v6c0 5.5-3.5 9.3-8 11l-1.5-6.5 3-4L10 8z"/></svg>';
const pops = []; let popN = 0;
const headOf = (b) => V(b.x, b.y + 1.8 - 0.5 * b.crouch, b.z);
function pop(e, x, rise, life, at) {
  $('pops').append(e); pops.push({ e, x, rise, life, born: time, at });
}
function showHit(was, now, at = headOf(other.body)) {
  const { lost, shield, broke } = hitInfo(was, now);
  // trois colonnes à tour de rôle et une montée rapide : pas de chevauchement jusqu'à 1 000 tirs/min
  if (lost) pop(el('b', { textContent: fr(lost, 0), className: shield ? 'shield' : '' }), [0, 48, -48][popN++ % 3], 130, 0.8, at);
  if (broke) { pop(el('b', { innerHTML: BROKEN, className: 'broke' }), 104, 0, 1, at); sound('break'); }
}
function drawPops() {
  for (const p of [...pops]) {
    const age = (time - p.born) / p.life;
    if (age >= 1) { p.e.remove(); pops.splice(pops.indexOf(p), 1); continue; }
    const s = p.at.clone().project(camera);
    p.e.hidden = s.z > 1; // la cible est passée derrière la caméra
    p.e.style.transform = `translate(${(s.x + 1) / 2 * innerWidth + p.x}px, ${(1 - s.y) / 2 * innerHeight - 20 - p.rise * age}px) translate(-50%, -100%)`;
    p.e.style.opacity = Math.min(1, (1 - age) * 2.5);
  }
}

// ---------- Une image du jeu ----------
const back = V();
function tick(dt) {
  time += dt;
  const menuPause = mode === 'solo' && !locked;
  if (mode !== 'menu' && !menuPause) step(dt);
  if (mode === 'menu') menuView();
  marks.update(menuPause ? 0 : dt); shards.update(menuPause ? 0 : dt);
  foe.g.visible = mode !== 'menu' && other.alive; panel.visible = mode === 'solo' && !onRoad() && st.target === 'panel'; traffic.visible = onRoad();
  renderer.render(scene, camera);
  if (mode !== 'menu' && me.fp > 0.3) drawSight();
  drawPops();
}
function menuView() {
  const p = newBody(0, 20);
  mine.g.visible = true; mine.setGun(WEAPONS[st.slots[me.slot]]); mine.pose(p, 0, 0, time);
  const w = Math.min($('menu').offsetWidth, innerWidth * 0.6);
  camera.fov = 40; camera.setViewOffset(innerWidth, innerHeight, -w / 2, 0, innerWidth, innerHeight);
  camera.position.set(2.7, 1.45, 17.4); camera.lookAt(0.05, 1.12, 19.8); camera.updateProjectionMatrix();
  light(p);
}
function light(p) { sun.position.set(p.x + 12, 26, p.z + 9); sun.target.position.set(p.x, 0, p.z); }

function step(dt) {
  const w = gun(), f = me.fires[me.slot], can = me.alive && !(mode === 'duel' && !duel.go), live = can && locked;
  const aiming = live && input.aim && !f.busy, trigger = live && input.fire;
  me.aim = clamp(me.aim + (aiming ? dt / Math.max(w.adsIn, 0.01) : -dt / Math.max(w.adsOut, 0.01)), 0, 1);
  if (!aiming) me.sight = false; // relâcher la visée, recharger ou changer d'arme ramène à l'épaule
  me.fp = clamp(me.fp + (me.sight ? dt : -dt) / 0.15, 0, 1);
  if (me.alive) stepBody(me.body, live ? { f: held('f') - held('b'), r: held('r') - held('l'), jump: held('jump'), crouch: held('crouch'), sprint: held('sprint') && !input.aim && !input.fire, aim: aiming } : { f: 0, r: 0 }, me.yaw, dt, world.boxes);
  if (world.ring) keepIn(me.body, world.ring - RADIUS);
  stepRecoil(me.rec, w, dt);
  if (mode === 'solo') stepSolo(dt); else follow(dt);
  me.kick = Math.max(0, me.kick - dt * 12); other.kick = Math.max(0, other.kick - dt * 12);

  // caméra à l'épaule, rapprochée en visée, jamais derrière un mur
  const yaw = me.yaw - me.rec.x * DEG, pitch = clamp(me.pitch + me.rec.y * DEG, -1.45, 1.45), ease = me.aim * me.aim * (3 - 2 * me.aim);
  me.sideAt += (me.side - me.sideAt) * Math.min(1, dt * 14);
  setEye();
  camera.rotation.set(pitch, yaw, 0, 'YXZ'); camera.clearViewOffset(); camera.fov = lerp(st.fov, w.fov, ease);
  right.set(1, 0, 0).applyQuaternion(camera.quaternion); up.set(0, 1, 0).applyQuaternion(camera.quaternion); look.set(0, 0, -1).applyQuaternion(camera.quaternion);
  back.copy(right).multiplyScalar(lerp(0.45, 0.33, ease) * me.sideAt).addScaledVector(look, -lerp(1.95, 0.8, ease));
  back.y += 0.08;
  const far = back.length(); back.divideScalar(far);
  camera.position.copy(eye).addScaledVector(back, Math.max(0.1, Math.min(far, rayBoxes(eye, back, world.boxes) - 0.2)) * (1 - me.fp));
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  mine.g.visible = me.alive && me.fp < 0.3 && camera.position.distanceTo(eye) > 0.6; // collé au mur : on ne regarde pas dans sa propre tête
  mine.setGun(w); fpArms.setGun(w); mine.pose(me.body, yaw, pitch, time, me.kick); mine.g.updateMatrixWorld(true);
  foe.setGun(guns[other.gun]); foe.pose(other.body, other.yaw, other.pitch, time, other.kick); foe.g.updateMatrixWorld(true);
  panel.updateMatrixWorld(true); light(me.body);

  const range = spreadRange(w, { aim: me.aim >= 1, speed: Math.hypot(me.body.vx, me.body.vz), air: !me.body.ground, crouch: me.body.crouch > 0.5 });
  const bloomOn = mode === 'duel' || st.bloom;
  if (endless()) { f.reload = 0; f.ammo = w.mag; } // munitions infinies : chargeur toujours plein, jamais de rechargement
  if (live && !endless() && (held('reload') || (trigger && !f.ammo)) && startReload(f, w)) sound('click');
  for (const s of stepFire(f, w, dt, { trigger, range, bloomOn, ready: can })) shoot(w, s);
  drawHud(w, f, bloomOn ? clamp(f.bloom, ...range) : range[0], range[0]);
}

// ---------- Affichage en jeu ----------
const [cx1, cx2, cy1, cy2] = $('cross').querySelectorAll('i'), crossArt = $('cross').querySelector('svg');
let cross = null, crossDrawn = ''; // viseur lu depuis un code Rob Run, sinon celui de KAOLIN
function setCross(code) {
  cross = parseCross(code); st.cross = cross ? code.trim() : ''; crossDrawn = '';
  $('cross').classList.toggle('coded', !!cross);
  $('cross-view').hidden = $('cross-reset').hidden = !cross;
  if (cross) $('cross-view').firstElementChild.innerHTML = crossSvg(cross);
}
let statsAt = 0;
function drawHud(w, f, spread, rest) {
  const ring = w.pellets > 1 ? PELLET_RING[me.aim >= 1 ? 'ads' : 'hip'] : 0;
  const toPx = (cm) => ((slope(cm) + ring) * (innerHeight / 2)) / Math.tan((camera.fov * DEG) / 2), px = toPx(spread);
  const speed = Math.hypot(me.body.vx, me.body.vz), running = held('sprint') && speed > 1 && !input.aim && !input.fire;
  $('cross').hidden = me.fp > 0.5 || !!(cross?.hideRun && running); // dans le viseur, c'est le réticule de l'arme qui compte
  if (cross && !$('cross').hidden) {
    // le code choisit ce qui écarte le dessin ; la dispersion des balles, elle, ne change pas
    const calm = cross.moves ? rest : spreadRange(w, { aim: me.aim >= 1, crouch: me.body.crouch > 0.5 })[0];
    const gap = cross.dynamic ? Math.max(cross.gap, toPx(calm + (cross.fires ? spread - rest : 0))) : cross.gap;
    const art = crossSvg(cross, +gap.toFixed(1), cross.onTarget && !!trace(look).part);
    if (art !== crossDrawn) crossArt.innerHTML = crossDrawn = art;
  }
  cx1.style.transform = `translate(${-px - 11}px, -1px)`; cx2.style.transform = `translate(${px + 3}px, -1px)`;
  cy1.style.transform = `translate(-1px, ${-px - 11}px)`; cy2.style.transform = `translate(-1px, ${px + 3}px)`;
  const set = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
  set('gun', w.name); set('mag', endless() ? '∞' : f.reload ? 'Recharge' : `${f.ammo}\u00a0/\u00a0${w.mag}`);
  $('life').hidden = mode !== 'duel';
  if (mode === 'duel') { set('hp', String(Math.ceil(hud.hp))); set('armor', hud.ap > 0 ? `Gilet ${Math.ceil(hud.ap)}` : 'Sans gilet'); }
  if (time < statsAt) return;
  statsAt = time + 0.1;
  const rows = [['Dispersion à 50\u00a0m', unit(+spread.toFixed(1), 'cm')]];
  if (mode === 'solo') {
    const pct = (a, b) => (b ? unit(Math.round((a / b) * 100), '%') : '–'), ms = (l) => (l.length ? unit(Math.round(mean(l) * 1000), 'ms') : '–');
    rows.push(['Tirs', fr(solo.shots)]);
    if (onRoad() || st.target !== 'panel') rows.push(['Précision', pct(solo.hits, solo.shots)], ['Tirs à la tête', pct(solo.heads, solo.hits)], ['Éliminations', fr(solo.kills)], ...(onRoad() ? [] : [['Première touche', ms(solo.react)]]), ['Temps pour éliminer', ms(solo.ttk)]);
  }
  $('stats').replaceChildren(...rows.flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b })]));
}
const big = (text = '') => { $('big').textContent = text; };

// ---------- Duel : la personne qui crée la partie arbitre ----------
let net = null, host = false, ref = null, timers = [];
const endless = () => (mode === 'duel' ? duel.endless === true : st.endless);
let duel = { on: false, go: false, score: [0, 0], said: '' };
const WIN = 10, me01 = () => (host ? 0 : 1);
const later = (fn, ms) => timers.push(setTimeout(fn, ms));
const both = (m) => { net?.send(m); apply(m); };
const num = (v, a, b) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : null);
const duelMsg = (text = '', bad = false) => { $('duel-msg').textContent = text; $('duel-msg').classList.toggle('bad', bad); };

function room(code) {
  host = !code; ref = { ready: [false, false], life: [], score: [0, 0], next: [0, 0] };
  $('duel-home').hidden = true; $('duel-room').hidden = false; $('ready').hidden = $('copy').hidden = true; $('room-code').textContent = code ?? '';
  duelMsg(host ? 'Création de la partie…' : 'Connexion à la partie…');
  net = openRoom(code, {
    code(c) { $('room-code').textContent = c; $('copy').hidden = false; duelMsg('En attente de ton ami. Donne-lui ce code ou le lien.'); },
    open() { $('copy').hidden = true; $('ready').hidden = false; $('ready').disabled = false; $('ready').textContent = 'Je suis prêt'; duelMsg('Ton ami est là. La partie démarre quand vous êtes prêts tous les deux.'); sound('head'); },
    data: receive,
    fail(text) { leave(text, true); },
    lost() { leave('La liaison avec ton ami est coupée. Crée une nouvelle partie pour rejouer.', true); },
  });
}
function leave(text = '', bad = false) {
  timers.forEach(clearTimeout); timers = [];
  const n = net; net = null; n?.close();
  duel = { on: false, go: false, score: [0, 0], said: '' }; other.alive = false;
  $('duel-home').hidden = false; $('duel-room').hidden = true; $('score').textContent = ''; big(); duelMsg(text, bad);
  if (mode === 'duel') { toMenu(); tab('duel'); }
}
function toMenu() {
  mode = 'menu'; guns = sanitizeWeapons(st.tune); setWorld('range'); marks.clear(); me.fires = []; $('score').textContent = ''; big();
  if (document.pointerLockElement) document.exitPointerLock();
  screenState();
}
function readyUp() {
  if (duel.on) return void lock();
  $('ready').disabled = true; duelMsg('Prêt. On attend ton ami.');
  if (host) setReady(0); else net.send({ t: 'ready', body: st.body });
}
function setReady(who) {
  ref.ready[who] = true;
  if (who === 1 && !ref.ready[0]) duelMsg('Ton ami est prêt. À toi.');
  if (!ref.ready[0] || !ref.ready[1] || duel.on) return;
  ref.ready = [false, false]; ref.score = [0, 0]; ref.next = [0, 0]; ref.life = [life(st.duelArmor), life(st.duelArmor)];
  both({ t: 'start', tune: st.tune, armor: st.duelArmor, endless: st.duelEndless, bodies: [st.body, ref.body] });
  both({ t: 'spawn', who: 0, i: 0 }); both({ t: 'spawn', who: 1, i: 1 });
  later(() => both({ t: 'go' }), 3000);
}
// L'arbitre recalcule les dégâts avec ses propres réglages et refuse les tirs plus rapides que l'arme.
function judge(who, m) {
  const w = Object.hasOwn(guns, m.g) ? guns[m.g] : null, foe01 = 1 - who, now = performance.now();
  const n = Array.isArray(m.n) ? m.n.map((v) => (Number.isInteger(v) && v >= 0 ? v : 0)) : [];
  if (!w || !duel.go || n.length !== 2 || !(n[0] + n[1]) || n[0] + n[1] > w.pellets || ref.life[who].hp <= 0 || ref.life[foe01].hp <= 0) return;
  if (now < ref.next[who] - 150) return;
  ref.next[who] = Math.max(ref.next[who], now) + 60000 / w.rpm;
  const d = Math.hypot(me.body.x - other.to.x, me.body.y - other.to.y, me.body.z - other.to.z);
  const dead = hurt(ref.life[foe01], [...Array(n[0]).fill(damageAt(w, d)), ...Array(n[1]).fill(damageAt(w, d, true))]);
  both({ t: 'hp', who: foe01, hp: ref.life[foe01].hp, ap: ref.life[foe01].ap });
  if (!dead) return;
  ref.score[who]++; both({ t: 'kill', who: foe01, score: [...ref.score] });
  if (ref.score[who] >= WIN) return later(() => both({ t: 'end', score: [...ref.score] }), 1200);
  later(() => {
    ref.life[foe01] = life(st.duelArmor);
    both({ t: 'spawn', who: foe01, i: farSpawn(foe01 === 0 ? other.to : me.body) });
  }, 2000);
}
// Événements décidés par l'arbitre, joués chez les deux joueurs.
function apply(m) {
  const mineToo = m.who === me01();
  if (m.t === 'start') {
    guns = sanitizeWeapons(m.tune); duel = { on: true, go: false, score: [0, 0], armor: ARMORS[m.armor] ? m.armor : 0, endless: m.endless === true, said: '' };
    const b = m.bodies?.[1 - me01()]; foe.setBody(isBody(b) ? b : 'm'); // le personnage choisi par l'ami
    mode = 'duel'; setWorld('arena'); marks.clear(); $('ready').disabled = false; $('ready').textContent = 'Reprendre'; duelMsg('Partie en cours.');
    drawGuns(); tab('duel'); // les armes se verrouillent même si leur onglet était ouvert
    showScore(); screenState(); lock();
    [3, 2, 1].forEach((n, i) => later(() => { if (duel.on && !duel.go) { big(String(n)); sound('click'); } }, i * 1000));
  } else if (!duel.on) return;
  else if (m.t === 'spawn') {
    const s = world.spawns[m.i]; if (!s) return;
    const yaw = Math.atan2(s[0], s[1]); // regarde vers le centre
    if (mineToo) { place(...s, yaw); hud = life(duel.armor); if (duel.go) big(); } else { other.body = newBody(...s); other.to = newBody(...s); other.yaw = other.toYaw = yaw; other.alive = true; other.life = life(duel.armor); }
  } else if (m.t === 'go') { duel.go = true; big('À toi de jouer'); sound('head'); later(() => { if (me.alive) big(locked ? '' : 'Clique pour jouer'); }, 700); }
  else if (m.t === 'hp') {
    const was = mineToo ? hud : other.life, now = { hp: num(m.hp, 0, 100) ?? was.hp, ap: num(m.ap, 0, 100) ?? 0 };
    if (!mineToo) { showHit(was, now); other.life = now; return; }
    hud = now;
    document.body.classList.add('hurt'); setTimeout(() => document.body.classList.remove('hurt'), 140); // pas « later » : quitter annulerait l'effacement
  } else if (m.t === 'kill') {
    duel.score = m.score.map((v) => num(v, 0, WIN) ?? 0); showScore(); sound('kill');
    if (mineToo) { me.alive = false; shatter(me.body); big('Touché, retour dans 2\u00a0s'); } else { other.alive = false; shatter(other.body); }
  } else if (m.t === 'end') {
    const [a, b] = [duel.score[me01()], duel.score[1 - me01()]];
    duel.on = duel.go = false; $('ready').textContent = 'Revanche'; $('ready').disabled = false;
    toMenu(); tab('duel'); duelMsg(`${a > b ? 'Gagné' : 'Perdu'}, ${a} à ${b}.`);
  }
}
const showScore = () => { $('score').textContent = `Toi ${duel.score[me01()]}, ami ${duel.score[1 - me01()]}`; };
function receive(m) {
  if (m.t === 's' && Array.isArray(m.v) && m.v.length === 8) {
    const v = m.v.map((n) => num(n, -50, 50)); if (v.includes(null)) return;
    [other.to.x, other.to.y, other.to.z, other.to.vx, other.to.vz, other.to.crouch, other.toYaw, other.toPitch] = v;
    if (Object.hasOwn(guns, m.g)) other.gun = m.g;
  } else if (m.t === 'shot' && Array.isArray(m.e) && duel.on) {
    const w = guns[other.gun];
    for (const e of m.e.slice(0, 12)) if (Array.isArray(e) && e.length === 3 && e.every(Number.isFinite)) { const p = V(...e); if (p.distanceTo(me.body) > 2) mark(p); }
    other.kick = 1; bang(w, clamp(1.1 - foe.g.position.distanceTo(me.body) / 45, 0.25, 0.8));
  } else if (host && m.t === 'hit') judge(1, m);
  else if (host && m.t === 'ready') { ref.body = m.body; setReady(1); }
  else if (!host && ['start', 'spawn', 'go', 'hp', 'kill', 'end'].includes(m.t) && (m.t !== 'kill' || Array.isArray(m.score))) apply(m);
}
let sentAt = 0;
function follow(dt) {
  // ponytail: on rattrape la dernière position reçue — limite : l'adversaire paraît en retard de ~50 ms plus le réseau — revoir si : les duels saccadent au-delà de 100 ms de latence
  const k = 1 - Math.exp(-22 * dt), o = other;
  for (const a of ['x', 'y', 'z', 'crouch']) o.body[a] += (o.to[a] - o.body[a]) * k;
  o.body.vx = o.to.vx; o.body.vz = o.to.vz;
  o.yaw += Math.atan2(Math.sin(o.toYaw - o.yaw), Math.cos(o.toYaw - o.yaw)) * k; o.pitch += (o.toPitch - o.pitch) * k;
  if (time < sentAt) return;
  sentAt = time + 1 / 30;
  const b = me.body, yaw = Math.atan2(Math.sin(me.yaw), Math.cos(me.yaw));
  net?.send({ t: 's', v: [b.x, b.y, b.z, b.vx, b.vz, b.crouch, yaw, me.pitch].map((n) => +n.toFixed(3)), g: st.slots[me.slot] });
}

// ---------- Souris et clavier ----------
function screenState() {
  const playing = mode !== 'menu' && (locked || (mode === 'duel' && duel.on && !menuAsked));
  $('menu').hidden = playing; $('hud').hidden = !playing;
  const wait = st.zone === 'cars' && todo.length; $('play').disabled = !!wait;
  $('play').textContent = wait ? `Préparation des voitures, ${CAR_KINDS.length - todo.length + 1} sur ${CAR_KINDS.length}` : mode === 'solo' ? 'Reprendre' : 'Commencer'; $('restart').hidden = mode !== 'solo';
}
let menuAsked = false;
async function lock() {
  wakeAudio(); $('lock-msg').textContent = ''; menuAsked = false; screenState();
  try {
    // sans accélération de la souris si le navigateur sait le faire
    try { await canvas.requestPointerLock({ unadjustedMovement: true }); } catch (e) { if (e.name !== 'NotSupportedError') throw e; await canvas.requestPointerLock(); }
  } catch { lockFailed(); }
}
function lockFailed() {
  if (locked) return;
  if (mode === 'duel') { if (duel.go) big('Clique pour jouer'); } else $('lock-msg').textContent = 'Le navigateur garde la souris. Attends une seconde, puis réessaie.';
}
function setLocked(v) {
  locked = v; input.keys.clear(); input.fire = input.aim = false;
  if (v) { $('lock-msg').textContent = ''; if (mode === 'duel' && duel.go && me.alive) big(); } else menuAsked = true;
  screenState();
}
document.addEventListener('pointerlockchange', () => setLocked(document.pointerLockElement === canvas));
document.addEventListener('pointerlockerror', lockFailed);
canvas.addEventListener('click', () => { if (!locked && mode === 'duel' && duel.on) lock(); });
addEventListener('mousemove', (e) => {
  if (!locked) return;
  const s = st.sens * 0.022 * lerp(1, st.aimSens, me.aim);
  me.yaw -= e.movementX * s * DEG;
  let down = e.movementY * s;
  if (down > 0 && me.rec.y > 0) { const used = Math.min(down, me.rec.y); me.rec.y -= used; down -= used; } // retenir l'arme annule d'abord le recul
  me.pitch = clamp(me.pitch - down * DEG, -1.4, 1.4);
});
const button = (on) => (e) => { if (!locked) return; if (e.button === 0) input.fire = on; if (e.button === 2) input.aim = on; };
addEventListener('mousedown', button(true)); addEventListener('mouseup', button(false));
addEventListener('contextmenu', (e) => { if (e.target === canvas) e.preventDefault(); });
addEventListener('wheel', () => { if (locked) swap(1 - me.slot); }, { passive: true });
let rebinding = null;
addEventListener('keydown', (e) => {
  if (rebinding) {
    e.preventDefault();
    if (e.code !== 'Escape') {
      const taken = Object.keys(st.keys).find((k) => st.keys[k] === e.code);
      if (taken) st.keys[taken] = st.keys[rebinding]; // touche déjà prise : on échange
      st.keys[rebinding] = e.code; save();
    }
    rebinding = null; drawKeys(); return;
  }
  if (!locked) return;
  e.preventDefault(); if (e.repeat) return;
  input.keys.add(e.code);
  if (e.code === st.keys.menu) document.exitPointerLock();
  if (e.code === st.keys.side) me.side *= -1;
  if (e.code === st.keys.sight && input.aim && gun().kind !== 'Pistol') me.sight = !me.sight;
  if (e.code === st.keys.g1) swap(0);
  if (e.code === st.keys.g2) swap(1);
});
addEventListener('keyup', (e) => input.keys.delete(e.code));
addEventListener('blur', () => { input.keys.clear(); input.fire = input.aim = false; });

// ---------- Menu ----------
function tab(name) {
  for (const b of document.querySelectorAll('nav button')) { const on = b.dataset.tab === name; if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); $(`tab-${b.dataset.tab}`).hidden = !on; }
}
let uid = 0;
function field(parent, { label, min, max, step, options, get, set, show = fr }) {
  const id = `f${uid++}`, out = el('output', { htmlFor: id });
  let i;
  if (options) { i = el('select', { id }, ...options.map(([v, t]) => new Option(t, v))); i.value = String(get()); }
  else if (typeof get() === 'boolean') i = el('input', { id, type: 'checkbox', checked: get() });
  else { i = el('input', { id, type: 'range', min, max, step }); i.value = get(); out.value = show(get()); }
  i.addEventListener('input', () => { set(options ? i.value : i.type === 'checkbox' ? i.checked : +i.value); if (i.type === 'range') out.value = show(+i.value); save(); });
  parent.append(el('div', { className: 'field' }, el('label', { htmlFor: id, textContent: label }), ...(i.type === 'range' ? [out] : []), i));
}
const armors = ARMORS.map(([t], i) => [i, t]), again = () => { if (mode !== 'solo') return; if (onRoad()) for (const c of road) { if (c.driven) c.life = life(st.armor); } else spawnTarget(); };
function drawZone() {
  $('solo-range').hidden = st.zone === 'cars'; $('solo-cars').hidden = st.zone !== 'cars';
  $('solo-zone').replaceChildren(...[['range', 'Stand de tir', 'Une cible à la distance de ton choix'], ['cars', 'Voitures', 'Au centre du cercle, vise les conducteurs']].map(([z, t, sub]) => {
    const b = el('button', { type: 'button', onclick: () => { if (st.zone === z) return; if (mode === 'solo') toMenu(); st.zone = z; save(); drawZone(); prepareCars(); $('solo-zone').children[z === 'cars' ? 1 : 0].focus(); } }, el('strong', { textContent: t }), el('span', { textContent: sub }));
    b.setAttribute('aria-pressed', st.zone === z); return b;
  }));
}
drawZone();
field($('solo-cars'), { label: 'Nombre de voitures', min: 1, max: 8, step: 1, get: () => st.cars, set: (v) => { st.cars = v; } });
field($('solo-cars'), { label: 'Vitesse des voitures', min: 30, max: 150, step: 10, get: () => st.carSpeed, set: (v) => { st.carSpeed = v; }, show: (v) => unit(v, '%') });
field($('solo-range'), { label: 'Cible', options: [['still', 'Cible immobile'], ['moving', 'Cible en mouvement'], ['panel', 'Panneau, pour voir la dispersion']], get: () => st.target, set: (v) => { st.target = v; again(); } });
field($('solo-range'), { label: 'Distance', min: 5, max: 50, step: 1, get: () => st.dist, set: (v) => { st.dist = v; again(); }, show: (v) => unit(v, 'm') });
field($('solo-opts'), { label: 'Gilet de la cible', options: armors, get: () => st.armor, set: (v) => { st.armor = +v; again(); } });
field($('solo-range'), { label: 'Personnage de la cible', options: BODIES, get: () => st.foeBody, set: (v) => { st.foeBody = v; again(); } });
field($('solo-opts'), { label: 'Bloom activé', get: () => st.bloom, set: (v) => { st.bloom = v; } });
field($('solo-opts'), { label: 'Munitions infinies', get: () => st.endless, set: (v) => { st.endless = v; } });
field($('duel-opts'), { label: 'Gilet des deux joueurs', options: armors, get: () => st.duelArmor, set: (v) => { st.duelArmor = +v; } });
field($('duel-opts'), { label: 'Munitions infinies pour les deux joueurs', get: () => st.duelEndless, set: (v) => { st.duelEndless = v; } });
field($('opts'), { label: 'Ton personnage', options: BODIES, get: () => st.body, set: (v) => { st.body = v; mine.setBody(v); fpArms.setBody(v); } });
field($('opts'), { label: 'Sensibilité', min: 0.1, max: 8, step: 0.05, get: () => st.sens, set: (v) => { st.sens = v; }, show: (v) => `${fr(v)}, soit ${unit(Math.round((360 / (v * 0.022) / 800) * 2.54), 'cm')} par tour à 800\u00a0DPI` });
field($('opts'), { label: 'Sensibilité en visée', min: 0.2, max: 2, step: 0.05, get: () => st.aimSens, set: (v) => { st.aimSens = v; }, show: (v) => unit(v, '×') });
field($('opts'), { label: 'Champ de vision', min: 50, max: 90, step: 1, get: () => st.fov, set: (v) => { st.fov = v; }, show: (v) => `${v}°` });
field($('opts'), { label: 'Volume', min: 0, max: 1, step: 0.05, get: () => st.vol, set: (v) => { st.vol = v; }, show: (v) => unit(Math.round(v * 100), '%') });

// Hitmarker : les dix couleurs de Rob Run. Appliquer un code de viseur reprend aussi sa couleur et son opacité.
const COLOR_NAMES = ['Blanc', 'Citron', 'Jaune', 'Corail', 'Orange', 'Turquoise', 'Rose', 'Bleu', 'Vert', 'Rouge'];
function paintHit() { $('hit').style.setProperty('--body', `rgb(${COLORS[st.hitColor]})`); $('hit').style.setProperty('--head', `rgb(${COLORS[st.headColor]})`); }
function swatches(key, text) {
  return el('fieldset', { className: 'swatches' }, el('legend', { textContent: text }), ...COLORS.map((c, i) => {
    const r = el('input', { type: 'radio', name: key, checked: st[key] === i, title: COLOR_NAMES[i], ariaLabel: COLOR_NAMES[i], oninput() { st[key] = i; paintHit(); save(); } });
    r.style.backgroundColor = `rgb(${c})`; return r;
  }));
}
function drawHitOpts() {
  $('hit-opts').replaceChildren(swatches('hitColor', 'Couleur au corps'), swatches('headColor', 'Couleur à la tête'));
  field($('hit-opts'), { label: 'Opacité', min: 0, max: 1, step: 0.05, get: () => st.hitAlpha, set: (v) => { st.hitAlpha = v; }, show: (v) => unit(Math.round(v * 100), '%') });
  paintHit();
}
drawHitOpts();

$('cross-form').onsubmit = (e) => {
  e.preventDefault();
  const ok = !!parseCross($('cross-code').value);
  $('cross-msg').textContent = ok ? 'Viseur appliqué.' : 'Ce code ne marche pas. Copie-le en entier depuis Rob Run : il commence par TPC1- et fait 33 caractères.';
  $('cross-msg').classList.toggle('bad', !ok);
  if (ok) { setCross($('cross-code').value); st.hitColor = COLORS.indexOf(cross.hitColor); st.hitAlpha = cross.hitAlpha; drawHitOpts(); save(); }
};
$('cross-reset').onclick = () => { setCross(''); save(); $('cross-code').value = ''; $('cross-msg').textContent = 'Viseur KAOLIN remis.'; $('cross-msg').classList.remove('bad'); };
setCross(st.cross); $('cross-code').value = st.cross;

// nom de la touche tel qu'il est gravé sur le clavier de la personne (AZERTY compris) quand le navigateur le sait
let layout = null;
navigator.keyboard?.getLayoutMap?.().then((m) => { layout = m; drawKeys(); }).catch(() => {});
const KEYNAMES = { Space: 'Espace', ShiftLeft: 'Maj gauche', ShiftRight: 'Maj droite', ControlLeft: 'Ctrl gauche', ControlRight: 'Ctrl droite', AltLeft: 'Alt', Tab: 'Tab', CapsLock: 'Verr. maj', ArrowUp: 'Haut', ArrowDown: 'Bas', ArrowLeft: 'Gauche', ArrowRight: 'Droite' };
const keyName = (c) => KEYNAMES[c] ?? layout?.get(c)?.toUpperCase() ?? c.replace(/^(Key|Digit)/, '');
function drawKeys() {
  $('keys').replaceChildren(...Object.entries(ACTIONS).map(([k, [text]]) => {
    const b = el('button', { type: 'button', textContent: rebinding === k ? 'Appuie…' : keyName(st.keys[k]) });
    b.onclick = () => { rebinding = k; drawKeys(); };
    return el('div', { className: 'key' }, el('span', { textContent: text }), b);
  }));
  for (const [i, b] of $('keys').querySelectorAll('button').entries()) b.setAttribute('aria-label', `${Object.values(ACTIONS)[i][0]} : ${b.textContent}`);
}

// Photo d'une arme pour l'écran de choix : son modèle 3D, vu de côté, dessiné une seule fois puis gardé.
const PIC = [320, 112], pics = {}, picScene = new THREE.Scene(), picCam = new THREE.OrthographicCamera();
picScene.background = new THREE.Color('#e8ecf5');
const picSun = new THREE.DirectionalLight('#fff', 2.5); picSun.position.set(2, 3, 1); picScene.add(new THREE.HemisphereLight('#fff', '#8d97a8', 1.6), picSun);
function gunPic(w) {
  return pics[w.base + hasHolo(w)] ??= (() => {
    const g = makeGun(w); g.remove(g.userData.flash); picScene.add(g);
    const box = new THREE.Box3().setFromObject(g), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const h = Math.max(size.y, size.z * PIC[1] / PIC[0]) * 0.54, half = h * PIC[0] / PIC[1];
    Object.assign(picCam, { left: -half, right: half, top: h, bottom: -h, near: 0.1, far: 10 }).updateProjectionMatrix();
    picCam.position.set(5, mid.y, mid.z); picCam.lookAt(0, mid.y, mid.z);
    // dessinée dans un coin de l'écran de jeu et copiée aussitôt : l'image suivante du jeu la recouvre
    const full = renderer.getViewport(new THREE.Vector4()), r = renderer.getPixelRatio(), c = el('canvas', { width: PIC[0] * r, height: PIC[1] * r });
    renderer.setViewport(0, 0, ...PIC); renderer.render(picScene, picCam); renderer.setViewport(full);
    c.getContext('2d').drawImage(canvas, 0, canvas.height - c.height, c.width, c.height, 0, 0, c.width, c.height);
    picScene.remove(g);
    return c.toDataURL();
  })();
}
function pick(id) { st.slots[me.slot] = id; save(); if (mode === 'solo') loadGuns(); drawGuns(); }
function drawGuns() {
  if ($('tab-guns').hidden) return;
  const id = st.slots[me.slot], w = guns[id], busy = mode === 'duel';
  const toggle = (text, on, fn, sub, pic) => { const b = el('button', { type: 'button', disabled: busy, onclick: fn }, ...(pic ? [el('img', { src: gunPic(pic), alt: '', width: PIC[0], height: PIC[1] })] : []), el('strong', { textContent: text }), ...(sub ? [el('span', { textContent: sub })] : [])); b.setAttribute('aria-pressed', on); return b; };
  $('gun-slot').replaceChildren(...st.slots.map((s, i) => toggle(`Arme ${i + 1}`, i === me.slot, () => { me.slot = i; drawGuns(); }, WEAPONS[s].name, WEAPONS[s])));
  const scroll = $('gun-list').scrollTop;
  $('gun-list').replaceChildren(...Object.keys(KINDS).flatMap((kind) => [...new Set(ids.filter((k) => WEAPONS[k].kind === kind).map((k) => WEAPONS[k].base))].map((base) => toggle(base, base === w.base, () => pick(first(base)), KINDS[kind], WEAPONS[first(base)]))));
  $('gun-list').scrollTop = scroll;
  $('gun-title').textContent = w.name;
  $('gun-mk').replaceChildren(...ids.filter((k) => WEAPONS[k].base === w.base).map((k) => toggle(`Mk${WEAPONS[k].mk}`.replace('MkMk', 'Mk'), k === id, () => pick(k))));
  $('gun-opts').replaceChildren();
  $('gun-opts').inert = busy;
  for (const [key, label, min, max, step, u] of FIELDS) field($('gun-opts'), { label, min, max, step: 'any', get: () => guns[id][key], show: (v) => unit(v, u), set: (v) => {
    (st.tune[id] ??= {})[key] = Math.round(v / step) * step; guns = sanitizeWeapons(st.tune); if (mode === 'solo') loadGuns(); $('gun-reset').disabled = false;
  } });
  $('gun-reset').disabled = busy || !st.tune[id];
}
$('gun-reset').onclick = () => { delete st.tune[st.slots[me.slot]]; guns = sanitizeWeapons(st.tune); save(); if (mode === 'solo') loadGuns(); drawGuns(); };
for (const b of document.querySelectorAll('nav button')) b.onclick = () => { tab(b.dataset.tab); if (b.dataset.tab === 'guns') drawGuns(); };
$('play').onclick = () => { if (net) { tab('duel'); return duelMsg('Quitte d’abord la partie en ligne pour t’entraîner.', true); } if (mode !== 'solo') startSolo(); lock(); };
$('restart').onclick = () => { startSolo(); lock(); };
$('create').onclick = () => { wakeAudio(); if (mode === 'solo') toMenu(); room(null); };
$('join').onsubmit = (e) => {
  e.preventDefault(); wakeAudio();
  const code = cleanCode($('code').value);
  if (code.length !== 5) return duelMsg('Le code fait 5 caractères.', true);
  if (mode === 'solo') toMenu();
  room(code);
};
$('ready').onclick = readyUp;
$('leave').onclick = () => leave('Tu as quitté la partie.');
$('copy').onclick = async () => {
  const link = `${location.origin}${location.pathname}?code=${$('room-code').textContent}`;
  try { await navigator.clipboard.writeText(link); duelMsg('Lien copié. Envoie-le à ton ami, puis garde cette page ouverte.'); } catch { duelMsg(`Copie bloquée par le navigateur. Voici le lien : ${link}`); }
};

const invited = cleanCode(new URLSearchParams(location.search).get('code'));
tab(invited ? 'duel' : 'solo');
if (invited) { $('code').value = invited; duelMsg('Ton ami t’invite. Appuie sur Rejoindre.'); }
resize(); setWorld('range'); drawKeys(); prepareCars();
let before = performance.now();
renderer.setAnimationLoop((now) => { const dt = Math.min(0.05, Math.max(0, (now - before) / 1000)); before = now; tick(dt); });

// Pour les essais automatiques, absent de la version publiée.
if (import.meta.env.DEV) window.__kaolin = { road, garage, renderer, me, other, input, st, tick, setLocked, camera, get mode() { return mode; }, get duel() { return duel; }, get solo() { return solo; }, get guns() { return guns; } };
