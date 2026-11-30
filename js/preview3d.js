// Велике 3D-превʼю в редакторі: прикраса на нитці, яку можна крутити й розмальовувати.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildOrnament, gold, TEX_W, TEX_H } from './shapes.js';

const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

/**
 * texCanvas — готова текстура прикраси.
 * on.strokeStart(point), on.strokeMove(point), on.strokeEnd(), on.place(point)
 * point = { x, y } у пікселях текстури; start: true — мазок починається заново.
 */
export function createPreview(canvas, texCanvas, on) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const hemi = new THREE.HemisphereLight(0xfff1dd, 0x3a1f4a, 0.35);
  const sun = new THREE.DirectionalLight(0xfff3e0, 0.9);
  sun.position.set(-3, 4, 5);
  const rim = new THREE.DirectionalLight(0x8a6bff, 1.4);
  rim.position.set(4, 1, -3);
  scene.add(hemi, sun, rim);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);

  const texture = new THREE.CanvasTexture(texCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const HANG = 6;                       // висота точки підвісу
  const swing = new THREE.Group();      // нитка + прикраса, гойдаються разом
  const spin = new THREE.Group();       // обертання користувачем
  swing.position.y = HANG;
  spin.position.y = -HANG;
  const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 6), gold);
  swing.add(spin, thread);
  scene.add(swing);

  let model = null, material = null, mode = 'rotate';
  let yaw = 0, pitch = 0.08;
  let running = false, swayStart = 0, dirty = true;

  function setShape(id) {
    if (model) {
      spin.remove(model.group);
      model.group.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
      material.dispose();
    }
    material = new THREE.MeshStandardMaterial({ map: texture, metalness: 0.25, roughness: 0.28, envMapIntensity: 0.4 });
    model = buildOrnament(id, 1, material);
    spin.add(model.group);
    const len = HANG - model.top + 0.04;
    thread.scale.y = len;
    thread.position.y = -len / 2;
    faceFront();
  }

  function faceFront() { yaw = 0; pitch = 0.08; dirty = true; }
  function refresh() { texture.needsUpdate = true; dirty = true; }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // прикраса з запасом для обертання має вміщатися і на вузькому, і на низькому екрані
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.position.set(0, 0.25, Math.max(4 / (2 * tan), 3.5 / (2 * tan * camera.aspect)));
    camera.lookAt(0, 0.25, 0);
    camera.updateProjectionMatrix();
    dirty = true;
  }
  new ResizeObserver(resize).observe(canvas);

  function frame(now) {
    const t = (now - swayStart) / 1000;
    const sway = calm.matches || t > 3.5 ? 0 : 0.045 * Math.exp(-t * 1.3) * Math.sin(t * 5);
    if (sway !== swing.rotation.z) { swing.rotation.z = sway; dirty = true; }
    if (!dirty) return;
    model.group.rotation.set(pitch, yaw, 0, 'XYZ');
    renderer.render(scene, camera);
    dirty = false;
  }

  function start() {
    if (running) return;
    running = true;
    swayStart = performance.now();
    resize();
    renderer.setAnimationLoop(frame);
  }
  function stop() {
    running = false;
    renderer.setAnimationLoop(null);
  }

  // ---------- Влучання по поверхні ----------
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function hitAt(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    model.group.rotation.set(pitch, yaw, 0, 'XYZ');
    scene.updateMatrixWorld(true);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(model.group, true)[0];
    if (!hit || hit.object !== model.body || !hit.uv) return null;   // кріплення не фарбуємо
    return { x: hit.uv.x * TEX_W, y: (1 - hit.uv.y) * TEX_H };
  }

  /** Точка поверхні, що зараз дивиться на глядача (для нового напису). */
  function centerPoint() {
    const r = canvas.getBoundingClientRect();
    if (!r.width) return null;
    const v = new THREE.Vector3(0, -0.1, 0).project(camera);
    return hitAt(r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height);
  }

  // ---------- Жести ----------
  let drag = null;
  canvas.addEventListener('pointerdown', e => {
    if (drag || e.button > 0) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const hit = mode === 'rotate' ? null : hitAt(e.clientX, e.clientY);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, kind: hit ? mode : 'rotate', lost: false };
    if (drag.kind === 'paint') on.strokeStart({ ...hit, start: true });
    if (drag.kind === 'text') on.place(hit);
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (drag.kind === 'rotate') {
      yaw += dx * 0.011;
      pitch = THREE.MathUtils.clamp(pitch + dy * 0.008, -1.2, 1.2);
      dirty = true;
    } else if (drag.kind === 'paint') {
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 4));
      for (let i = 1; i <= steps; i++) {
        const p = hitAt(drag.x + (dx * i) / steps, drag.y + (dy * i) / steps);
        if (!p) { drag.lost = true; continue; }
        on.strokeMove(drag.lost ? { ...p, start: true } : p);
        drag.lost = false;
      }
    } else {
      const p = hitAt(e.clientX, e.clientY);
      if (p) on.place(p);
    }
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.kind === 'paint') on.strokeEnd();
    drag = null;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  canvas.addEventListener('keydown', e => {
    const step = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15] }[e.key];
    if (!step) return;
    e.preventDefault();
    yaw += step[0];
    pitch = THREE.MathUtils.clamp(pitch + step[1], -1.2, 1.2);
    dirty = true;
  });

  return {
    setShape, refresh, start, stop, faceFront, centerPoint,
    setMode: m => { mode = m; canvas.dataset.mode = m; },
  };
}
