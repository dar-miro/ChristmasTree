// Експорт прикрас у PNG: лицьова сторона, прозорий фон, без ялинки.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildOrnament, shapeId } from './shapes.js';
import { makePatternTexture } from './ornaments.js';
import { TEXTURE_PREFIX } from './supabase.js';

const SIZE = 1024;   // розмір картинки, px

/** «Ім'я Прізвище Група.png»; дублікати отримують (2), (3)… */
function fileName(row, used) {
  const base = `${row.first_name} ${row.last_name} ${row.group_name}`
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/, '')
    .trim() || 'Прикраса';
  let name = base, n = 2;
  while (used.has(name.toLowerCase())) name = `${base} (${n++})`;
  used.add(name.toLowerCase());
  return name + '.png';
}

async function loadTexture(row) {
  if (typeof row.texture_url === 'string' && row.texture_url.startsWith(TEXTURE_PREFIX)) {
    try {
      const tex = await new THREE.TextureLoader().loadAsync(row.texture_url);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      return tex;
    } catch (err) {
      console.warn('Не вдалося завантажити малюнок', row.texture_url, err);
    }
  }
  return makePatternTexture(row);   // null, якщо орнаменту немає
}

const toBlob = canvas => new Promise((ok, fail) =>
  canvas.toBlob(b => (b ? ok(b) : fail(new Error('Не вдалося створити PNG'))), 'image/png'));

/**
 * rows — прикраси з бази, dir — FileSystemDirectoryHandle (вибрана папка).
 * Повертає { saved, failed: [назви] }.
 */
export async function exportOrnaments(rows, dir, onProgress) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  renderer.setClearColor(0x000000, 0);   // прозорий фон

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  const sun = new THREE.DirectionalLight(0xfff3e0, 0.9);
  sun.position.set(-3, 4, 5);
  const rim = new THREE.DirectionalLight(0x8a6bff, 1.4);
  rim.position.set(4, 1, -3);
  scene.add(new THREE.HemisphereLight(0xfff1dd, 0x3a1f4a, 0.35), sun, rim);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  const used = new Set();
  const failed = [];
  let saved = 0;

  try {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      onProgress?.(i, rows.length);
      let group = null, material = null;
      try {
        const map = await loadTexture(row);
        material = new THREE.MeshStandardMaterial(map
          ? { map, color: 0xffffff, metalness: 0.3, roughness: 0.25, envMapIntensity: 0.4 }
          : { color: row.background_color, metalness: 0.3, roughness: 0.25, envMapIntensity: 0.4 });
        group = buildOrnament(shapeId(row.shape), 1, material).group;
        group.rotation.set(0.08, 0, 0);   // як кнопка «Повернути лицем» в редакторі
        scene.add(group);
        group.updateMatrixWorld(true);

        // Камера вписує прикрасу в кадр
        const box = new THREE.Box3().setFromObject(group);
        const c = box.getCenter(new THREE.Vector3());
        const s = box.getSize(new THREE.Vector3());
        const dist = (Math.max(s.x, s.y) / 2) * 1.1 / Math.tan(THREE.MathUtils.degToRad(14)) + s.z / 2;
        camera.position.set(c.x, c.y, c.z + dist);
        camera.lookAt(c);
        renderer.render(scene, camera);

        const blob = await toBlob(renderer.domElement);
        const handle = await dir.getFileHandle(fileName(row, used), { create: true });
        const w = await handle.createWritable();
        await w.write(blob);
        await w.close();
        saved++;
      } catch (err) {
        console.error(err);
        failed.push(`${row.first_name} ${row.last_name} ${row.group_name}`);
      } finally {
        if (group) {
          scene.remove(group);
          group.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
        }
        if (material) { material.map?.dispose(); material.dispose(); }
      }
    }
  } finally {
    env.dispose();
    pmrem.dispose();
    renderer.dispose();
  }
  onProgress?.(rows.length, rows.length);
  return { saved, failed };
}