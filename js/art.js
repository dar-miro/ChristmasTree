// Малювання текстури прикраси: фон + орнамент → мазки пензля → написи.
import { drawPattern } from './patterns.js';
import { TEX_W, TEX_H } from './shapes.js';

export const TEX_CELL = 64;   // 16 клітинок по колу кульки

export const FONTS = [
  { id: 'hand',  name: 'Від руки', family: 'Marck Script', weight: 400 },
  { id: 'serif', name: 'Святковий', family: 'Yeseva One', weight: 400 },
  { id: 'round', name: 'Простий', family: 'Nunito', weight: 800 },
];
const fontOf = id => FONTS.find(f => f.id === id) || FONTS[0];
const fontCss = (id, size) => {
  const f = fontOf(id);
  return `${f.weight} ${size}px "${f.family}", cursive`;
};

/** Чекає на шрифти, щоб напис не намалювався запасним. */
export function loadFonts(texts) {
  if (!document.fonts) return Promise.resolve();
  return Promise.all(texts.map(t => document.fonts.load(fontCss(t.font, 48), t.text))).catch(() => {});
}

export function paintBase(g, bg, pattern, pcolor) {
  if (pattern) drawPattern(g, TEX_W, TEX_H, pattern, bg, pcolor, TEX_CELL);
  else { g.fillStyle = bg; g.fillRect(0, 0, TEX_W, TEX_H); }
}

/** Виконує draw у межах дозволеної ділянки; на замкнених формах повторює через шов. */
function placed(g, meta, x, y, draw) {
  if (meta.wrap) {
    for (const shift of [-TEX_W, 0, TEX_W]) draw(x + shift);
    return;
  }
  const r = meta.region(x, y);
  g.save();
  g.beginPath();
  g.rect(r.x, r.y, r.w, r.h);
  g.clip();
  draw(x);
  g.restore();
}

function dab(g, meta, x, y, radius) {
  const sx = Math.min(meta.stretch(y), 10);
  placed(g, meta, x, y, px => {
    g.beginPath();
    g.ellipse(px, y, radius * sx, radius, 0, 0, Math.PI * 2);
    g.fill();
  });
}

/** Відрізок мазка від точки a до b. a = null — окрема крапка. */
export function paintSegment(g, meta, stroke, a, b) {
  const radius = stroke.size / 2;
  g.save();
  g.fillStyle = stroke.erase ? '#000' : stroke.color;
  if (stroke.erase) g.globalCompositeOperation = 'destination-out';
  let joined = false;
  if (a) {
    let dx = b.x - a.x;
    const dy = b.y - a.y;
    if (meta.wrap && Math.abs(dx) > TEX_W / 2) dx -= Math.sign(dx) * TEX_W;
    const dist = Math.hypot(dx / meta.stretch((a.y + b.y) / 2), dy);
    const ra = meta.region(a.x, a.y), rb = meta.region(b.x, b.y);
    if (dist < 80 && ra.x === rb.x && ra.y === rb.y) {
      const steps = Math.max(1, Math.ceil(dist / Math.max(1, radius * 0.3)));
      for (let i = 1; i <= steps; i++) dab(g, meta, a.x + (dx * i) / steps, a.y + (dy * i) / steps, radius);
      joined = true;
    }
  }
  if (!joined) dab(g, meta, b.x, b.y, radius);
  g.restore();
}

/** Перемальовує шар малюнка з історії (після «Крок назад»). */
export function replayStrokes(layer, meta, strokes) {
  const g = layer.getContext('2d');
  g.clearRect(0, 0, TEX_W, TEX_H);
  for (const s of strokes) {
    s.points.forEach((p, i) => paintSegment(g, meta, s, p.start ? null : s.points[i - 1], p));
  }
}

const bitmap = document.createElement('canvas');

function isLight(hex) {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 140;
}

/** Напис малюється рядками пікселів, щоб його не стискало до полюсів кульки. */
function paintText(g, meta, t) {
  const text = t.text.trim();
  if (!text) return;
  const b = bitmap.getContext('2d');
  b.font = fontCss(t.font, t.size);
  const max = meta.textMax;
  const size = Math.min(t.size, (t.size * max) / Math.max(1, b.measureText(text).width));
  b.font = fontCss(t.font, size);
  const w = Math.ceil(b.measureText(text).width + size);
  const h = Math.ceil(size * 0.9) * 2;
  bitmap.width = w;
  bitmap.height = h;
  b.font = fontCss(t.font, size);
  b.fillStyle = t.color;
  b.textAlign = 'center';
  b.textBaseline = 'middle';
  // тонка контрастна облямівка, щоб напис читався на будь-якому орнаменті
  b.lineWidth = size * 0.13;
  b.lineJoin = 'round';
  b.strokeStyle = isLight(t.color) ? 'rgba(45,12,30,.6)' : 'rgba(255,255,255,.75)';
  b.strokeText(text, w / 2, h / 2);
  b.fillText(text, w / 2, h / 2);
  const top = Math.round(t.y - h / 2);
  placed(g, meta, t.x, t.y, px => {
    for (let row = 0; row < h; row += 2) {
      const dw = w * Math.min(meta.stretch(top + row), 4);
      g.drawImage(bitmap, 0, row, w, 2, px - dw / 2, top + row, dw, 2);
    }
  });
}

export function compose(target, meta, base, layer, texts) {
  const g = target.getContext('2d');
  g.drawImage(base, 0, 0);
  g.drawImage(layer, 0, 0);
  texts.forEach(t => paintText(g, meta, t));
}

/** Картинка для сховища: WebP/PNG, а якщо вийшла завеликою — JPEG. */
export async function canvasToBlob(canvas) {
  const make = (type, q) => new Promise((ok, fail) =>
    canvas.toBlob(b => (b ? ok(b) : fail(new Error('Не вдалося зберегти малюнок'))), type, q));
  const blob = await make('image/webp', 0.92);
  return blob.size <= 900_000 ? blob : make('image/jpeg', 0.9);
}
