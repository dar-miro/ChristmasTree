// Форми прикрас: 3D-модель + розкладка текстури 1024×512 для кожної форми.
// id збігаються з дозволеними значеннями колонки shape в базі.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

export const TEX_W = 1024, TEX_H = 512;

export const gold = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.8, roughness: 0.3 });

// Профіль дзвіночка знизу вгору (в одиницях радіуса)
const BELL = new THREE.SplineCurve([
  [1.15, -1.0], [1.12, -0.9], [0.93, -0.72], [0.81, -0.45], [0.75, 0], [0.69, 0.4], [0.57, 0.7], [0.36, 0.92], [0.02, 1.02],
].map(([x, y]) => new THREE.Vector2(x, y)));
const BELL_PTS = BELL.getSpacedPoints(48);
const BELL_LEN = BELL.getLength();

// Клітинки атласу подарунка по 256 px у порядку граней BoxGeometry: +x, -x, +y, -y, +z, -z
const GIFT_CELLS = [[1, 0], [3, 0], [0, 1], [1, 1], [0, 0], [2, 0]];

const full = () => ({ x: 0, y: 0, w: TEX_W, h: TEX_H });
const halves = x => ({ x: x < TEX_W / 2 ? 0 : TEX_W / 2, y: 0, w: TEX_W / 2, h: TEX_H });

/**
 * wrap    — текстура замикається по колу;
 * region  — ділянка, за межі якої не виходить мазок;
 * stretch — у скільки разів розтягнути по горизонталі, щоб на поверхні коло лишалося колом;
 * textMax — найбільша ширина напису в пікселях текстури.
 */
export const SHAPES = {
  ball: {
    name: 'Кулька', wrap: true, textMax: 330, region: full,
    stretch: y => 1 / Math.max(0.12, Math.sin((Math.PI * y) / TEX_H)),
  },
  star: { name: 'Зірка', wrap: false, textMax: 230, region: halves, stretch: () => 1 },
  heart: { name: 'Серце', wrap: false, textMax: 330, region: halves, stretch: () => 1 },
  bell: {
    name: 'Дзвіночок', wrap: true, textMax: 300, region: full,
    stretch: y => {
      const i = Math.round(THREE.MathUtils.clamp(1 - y / TEX_H, 0, 1) * (BELL_PTS.length - 1));
      return BELL_LEN / (Math.PI * Math.max(0.12, BELL_PTS[i].x));
    },
  },
  gift: {
    name: 'Подарунок', wrap: false, textMax: 220, stretch: () => 1,
    region: (x, y) => ({ x: Math.floor(Math.min(x, TEX_W - 1) / 256) * 256, y: y < 256 ? 0 : 256, w: 256, h: 256 }),
  },
};

export const SHAPE_IDS = Object.keys(SHAPES);
export const shapeId = id => (Object.hasOwn(SHAPES, id) ? id : 'ball');

// ---------- Геометрія ----------

/** Зірка й серце: ліва половина текстури — лице, права — зворот (не дзеркальний). */
function flatShape(outline, r) {
  const depth = 0.34 * r, bevel = 0.09 * r;
  let geo = new THREE.ExtrudeGeometry(outline, {
    depth, curveSegments: 24, bevelEnabled: true,
    bevelThickness: 0.2 * r, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 6,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox;
  const size = Math.max(max.x - min.x, max.y - min.y) * 1.02;
  const cx = (min.x + max.x) / 2, cy = (min.y + max.y) / 2;
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i += 3) {
    const front = pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2) >= 0;
    for (let k = i; k < i + 3; k++) {
      const u = ((pos.getX(k) - cx) / size) * (front ? 1 : -1) + 0.5;
      uv.setXY(k, u / 2 + (front ? 0 : 0.5), (pos.getY(k) - cy) / size + 0.5);
    }
  }
  return toCreasedNormals(geo, Math.PI / 4);
}

function starOutline(r) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5, rad = (i % 2 ? 0.66 : 1.38) * r;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rad, Math.sin(a) * rad);
  }
  s.closePath();
  return s;
}

function heartOutline(r) {
  const s = new THREE.Shape();
  s.moveTo(0, -1.15 * r);
  s.bezierCurveTo(-0.2 * r, -0.9 * r, -1.25 * r, -0.3 * r, -1.25 * r, 0.35 * r);
  s.bezierCurveTo(-1.25 * r, 1.18 * r, -0.28 * r, 1.28 * r, 0, 0.66 * r);
  s.bezierCurveTo(0.28 * r, 1.28 * r, 1.25 * r, 1.18 * r, 1.25 * r, 0.35 * r);
  s.bezierCurveTo(1.25 * r, -0.3 * r, 0.2 * r, -0.9 * r, 0, -1.15 * r);
  return s;
}

function giftGeometry(r) {
  const a = 1.7 * r;
  const geo = new THREE.BoxGeometry(a, a, a);
  const uv = geo.attributes.uv;
  GIFT_CELLS.forEach(([cx, cy], face) => {
    for (let k = face * 4; k < face * 4 + 4; k++) {
      uv.setXY(k, (cx + uv.getX(k)) / 4, (1 - cy + uv.getY(k)) / 2);
    }
  });
  return geo;
}

/**
 * Готова прикраса: тіло (з матеріалом material) + кріплення.
 * Повертає { group, body, top }, де top — висота верхнього краю петельки.
 */
export function buildOrnament(id, r, material) {
  const shape = shapeId(id);
  const group = new THREE.Group();
  let geo, capY = r, capScale = 1;          // capScale: менше кріплення для вузьких вершин
  if (shape === 'star') { geo = flatShape(starOutline(r), r); capY = 1.27 * r; capScale = 0.5; }
  else if (shape === 'heart') { geo = flatShape(heartOutline(r), r); capY = 0.7 * r; capScale = 0.65; }
  else if (shape === 'bell') {
    geo = new THREE.LatheGeometry(BELL_PTS.map(p => p.clone().multiplyScalar(r)), 64, -Math.PI / 2);
    material.side = THREE.DoubleSide;
    const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.24 * r, 20, 14), gold);
    clapper.position.y = -1.02 * r;
    group.add(clapper);
  } else if (shape === 'gift') { geo = giftGeometry(r); capY = 0.85 * r; capScale = 0.55; }
  else geo = new THREE.SphereGeometry(r, 64, 48);

  const body = new THREE.Mesh(geo, material);
  group.add(body);

  if (shape === 'gift') {
    // стрічка біля кришки та бант; лице коробки лишається вільним для напису
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.74 * r, 0.13 * r, 1.74 * r), gold);
    band.position.y = 0.6 * r;
    group.add(band);
    for (const side of [-1, 1]) {
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.25 * r, 0.07 * r, 10, 24), gold);
      bow.position.set(side * 0.24 * r, capY + 0.17 * r, 0);
      bow.rotation.z = -side * 0.5;
      bow.scale.y = 0.65;
      group.add(bow);
    }
  }

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * r, 0.3 * r, 0.3 * r, 20), gold);
  cap.position.y = capY + 0.1 * r * capScale;
  cap.scale.setScalar(capScale);
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.2 * r, 0.045 * r, 8, 24), gold);
  loop.position.y = capY + (shape === 'gift' ? 0.45 : 0.43 * capScale) * r;
  loop.scale.setScalar(Math.max(0.7, capScale));
  group.add(cap, loop);
  return { group, body, top: loop.position.y + 0.24 * r * loop.scale.y };
}
