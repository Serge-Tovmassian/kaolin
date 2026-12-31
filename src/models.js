// Décor et matières communes. Les armes sont dans guns.js, les personnages dans people.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const mat = (color, roughness = 0.35, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
export const MAT = { white: mat('#f3f4ef', 0.25), blue: mat('#1c3fae', 0.3), ink: mat('#141d3d', 0.5), brass: mat('#c79a3c', 0.35, 0.7) };

// Carreau dessiné pour KAOLIN : un quart de cercle et un losange qui se répondent d'un carreau à l'autre.
function tile(line, motif) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#f1f3f1'; x.fillRect(0, 0, 256, 256);
  if (motif) {
    x.strokeStyle = x.fillStyle = '#2b50bd'; x.lineWidth = 9;
    for (const [a, b] of [[0, 0], [256, 0], [0, 256], [256, 256]]) { x.beginPath(); x.arc(a, b, 92, 0, 7); x.stroke(); }
    x.beginPath(); x.moveTo(128, 88); x.lineTo(168, 128); x.lineTo(128, 168); x.lineTo(88, 128); x.fill();
  }
  x.strokeStyle = line; x.lineWidth = 5; x.strokeRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function makeWorld({ w, d, boxes, ring, curb }) {
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tile('#c3ccdc', false), roughness: .55 }));
  floor.material.map.repeat.set(w / 2, d / 2);
  if (ring) { // terrain plat : un cercle peint pour le joueur, une bordure basse pour les voitures
    const paint = new THREE.Mesh(new THREE.RingGeometry(ring - 0.12, ring, 96).rotateX(-Math.PI / 2).translate(0, 0.01, 0), new THREE.MeshStandardMaterial({ color: '#2348c4', roughness: 0.6 }));
    const edge = new THREE.Mesh(new THREE.LatheGeometry([[curb - 0.3, 0], [curb - 0.3, 0.16], [curb - 0.26, 0.2], [curb - 0.04, 0.2], [curb, 0.16], [curb, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 96), new THREE.MeshStandardMaterial({ color: '#f1f3f1', roughness: 0.6, side: THREE.DoubleSide }));
    for (const m of [floor, paint, edge]) { m.receiveShadow = true; g.add(m); }
    return g;
  }
  const parts = boxes.map((b) => {
    const geo = new THREE.BoxGeometry(b.w, b.h, b.d), uv = geo.attributes.uv;
    // un carreau fait 1 m : on étire les coordonnées de texture selon la taille de chaque face
    [[b.d, b.h], [b.d, b.h], [b.w, b.d], [b.w, b.d], [b.w, b.h], [b.w, b.h]].forEach(([u, v], f) => { for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v); });
    return geo.translate(b.x, b.h / 2, b.z);
  });
  const isWall = (b) => b.w >= w || b.d >= d;
  const mesh = (list, map) => new THREE.Mesh(mergeGeometries(list), new THREE.MeshStandardMaterial({ map, roughness: .4 }));
  const outer = mesh(parts.filter((_, i) => isWall(boxes[i])), tile('#ccd4e2', false));
  const inner = mesh(parts.filter((_, i) => !isWall(boxes[i])), tile('#8ea2d4', true));
  inner.castShadow = true;
  for (const m of [floor, outer, inner]) { m.receiveShadow = true; g.add(m); }
  return g;
}
